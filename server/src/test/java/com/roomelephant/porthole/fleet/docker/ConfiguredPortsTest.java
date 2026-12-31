package com.roomelephant.porthole.fleet.docker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.github.dockerjava.api.DockerClient;
import com.github.dockerjava.api.command.InspectContainerCmd;
import com.github.dockerjava.api.command.InspectContainerResponse;
import com.github.dockerjava.api.exception.NotFoundException;
import com.github.dockerjava.api.model.Container;
import com.github.dockerjava.api.model.ExposedPort;
import com.github.dockerjava.api.model.HostConfig;
import com.github.dockerjava.api.model.Ports;
import com.github.dockerjava.api.model.Ports.Binding;
import com.roomelephant.porthole.fleet.PublishedPort;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class ConfiguredPortsTest {
    private final DockerClient client = mock(DockerClient.class);
    private final DockerConnection connection = new DockerConnection("one", client);
    private final ConfiguredPorts ports = new ConfiguredPorts();

    @ParameterizedTest
    @ValueSource(strings = {"created", "restarting", "exited", "dead"})
    void readsTheBindingsOfAContainerThatIsNotRunning(String state) {
        inspects("id", bridge(Binding.bindPort(18115), Binding.bindIpAndPort("127.0.0.1", 18116)));
        Container container = container("id", state);

        refresh(connection, List.of(container));

        assertThat(ports.of("one", container))
                .containsExactlyInAnyOrder(new PublishedPort(18115, 80), new PublishedPort(18116, 80));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"running", "paused", "removing"})
    void neverInspectsOtherContainers(String state) {
        Container container = container("id", state);

        refresh(connection, List.of(container));

        assertThat(ports.of("one", container)).isEmpty();
        verify(client, never()).inspectContainerCmd(anyString());
    }

    @Test
    void ignoresAContainerWithoutAnId() {
        Container container = container(null, "exited");

        refresh(connection, List.of(container));

        assertThat(ports.of("one", container)).isEmpty();
    }

    @Test
    void leavesOutBindingsThatDoNotNameOnePort() {
        inspects(
                "id",
                bridge(
                        Binding.empty(),
                        new Binding("", ""),
                        Binding.bindPort(0),
                        Binding.bindPortRange(8000, 8010),
                        Binding.bindPort(80)));
        Container container = container("id", "exited");

        refresh(connection, List.of(container));

        assertThat(ports.of("one", container)).containsExactly(new PublishedPort(80, 80));
    }

    @Test
    void leavesOutPortsABrowserCannotOpen() {
        Ports bindings = new Ports();
        bindings.bind(ExposedPort.udp(53), Binding.bindPort(53));
        bindings.bind(ExposedPort.tcp(53), Binding.bindPort(53));
        bindings.bind(ExposedPort.udp(51820), Binding.bindPort(51820));
        bindings.bind(ExposedPort.sctp(9899), Binding.bindPort(9899));
        bindings.bind(ExposedPort.tcp(80), Binding.bindPort(8080));
        inspects("id", new HostConfig().withNetworkMode("bridge").withPortBindings(bindings));
        Container container = container("id", "exited");

        refresh(connection, List.of(container));

        assertThat(ports.of("one", container))
                .containsExactlyInAnyOrder(new PublishedPort(53, 53), new PublishedPort(8080, 80));
    }

    @ParameterizedTest
    @ValueSource(strings = {"host", "none", "container:abc"})
    void ignoresBindingsDockerDiscardsBecauseOfTheNetworkMode(String network) {
        inspects("id", bridge(Binding.bindPort(80)).withNetworkMode(network));
        Container container = container("id", "exited");

        refresh(connection, List.of(container));

        assertThat(ports.of("one", container)).isEmpty();
    }

    @Test
    void acceptsMissingConfiguration() {
        Ports exposedOnly = new Ports();
        exposedOnly.getBindings().put(ExposedPort.tcp(80), null);
        inspects("no-config", null);
        inspects("no-bindings", new HostConfig());
        inspects("null-binding", new HostConfig().withPortBindings(exposedOnly));
        List<Container> listed = List.of(
                container("no-config", "exited"),
                container("no-bindings", "exited"),
                container("null-binding", "exited"));

        refresh(connection, listed);

        assertThat(listed)
                .allSatisfy(container -> assertThat(ports.of("one", container)).isEmpty());
        refresh(connection, listed);
        verify(client, times(1)).inspectContainerCmd("no-bindings");
    }

    @Test
    void inspectsAContainerOnceUntilItLeavesTheListing() {
        inspects("id", bridge(Binding.bindPort(80)));
        Container stopped = container("id", "exited");

        refresh(connection, List.of(stopped));
        refresh(connection, List.of(container("id", "running")));
        refresh(connection, List.of(stopped));
        verify(client, times(1)).inspectContainerCmd("id");

        refresh(connection, List.of());
        assertThat(ports.of("one", stopped)).isEmpty();
        refresh(connection, List.of(stopped));
        verify(client, times(2)).inspectContainerCmd("id");
    }

    @Test
    void keepsSourcesApart() {
        DockerClient otherClient = mock(DockerClient.class);
        inspects(client, "id", bridge(Binding.bindPort(80)));
        inspects(otherClient, "id", bridge(Binding.bindPort(90)));
        Container stopped = container("id", "exited");

        refresh(connection, List.of(stopped));
        refresh(new DockerConnection("two", otherClient), List.of(stopped));
        refresh(new DockerConnection("two", otherClient), List.of());

        assertThat(ports.of("one", stopped)).containsExactly(new PublishedPort(80, 80));
        assertThat(ports.of("two", stopped)).isEmpty();
    }

    @Test
    void aFailedInspectionLeavesNoPortsAndIsTriedAgain() {
        InspectContainerCmd gone = inspects("gone", bridge(Binding.bindPort(80)));
        inspects("fine", bridge(Binding.bindPort(90)));
        doThrow(new NotFoundException("gone")).when(gone).exec();
        Container failing = container("gone", "exited");
        Container fine = container("fine", "exited");

        refresh(connection, List.of(failing, fine));

        assertThat(ports.of("one", failing)).isEmpty();
        assertThat(ports.of("one", fine)).containsExactly(new PublishedPort(90, 80));

        inspects("gone", bridge(Binding.bindPort(80)));
        refresh(connection, List.of(failing, fine));
        assertThat(ports.of("one", failing)).containsExactly(new PublishedPort(80, 80));
    }

    @Test
    @Timeout(10)
    void aHangingInspectionCostsAtMostTheBudget() {
        InspectContainerCmd hanging = inspects("hangs", bridge(Binding.bindPort(80)));
        inspects("fine", bridge(Binding.bindPort(90)));
        hangs(hanging);
        Container stuck = container("hangs", "dead");
        Container fine = container("fine", "exited");

        ports.refresh(connection, List.of(stuck, fine), Duration.ofMillis(300));

        assertThat(ports.of("one", stuck)).isEmpty();
        assertThat(ports.of("one", fine)).containsExactly(new PublishedPort(90, 80));
    }

    @Test
    @Timeout(10)
    void hangingInspectionsDoNotKeepOtherContainersFromTheirTurn() {
        List<Container> listed = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            hangs(inspects("hangs" + i, bridge(Binding.bindPort(80))));
            listed.add(container("hangs" + i, "dead"));
        }
        inspects("fine", bridge(Binding.bindPort(90)));
        Container fine = container("fine", "exited");
        listed.add(fine);

        ports.refresh(connection, listed, Duration.ofMillis(300));
        ports.refresh(connection, listed, Duration.ofMillis(300));

        assertThat(ports.of("one", fine)).containsExactly(new PublishedPort(90, 80));
    }

    @Test
    @Timeout(10)
    void aFailedInspectionGetsAnotherTurnBeforeOnesThatHungSince() {
        List<Container> listed = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            hangs(inspects("hangs" + i, bridge(Binding.bindPort(80))));
            listed.add(container("hangs" + i, "dead"));
        }
        InspectContainerCmd flaky = inspects("flaky", bridge(Binding.bindPort(90)));
        doThrow(new NotFoundException("flaky")).when(flaky).exec();
        Container recovering = container("flaky", "exited");
        listed.add(recovering);
        ports.refresh(connection, List.of(recovering), Duration.ofMillis(300));
        inspects("flaky", bridge(Binding.bindPort(90)));

        ports.refresh(connection, listed, Duration.ofMillis(300));
        ports.refresh(connection, listed, Duration.ofMillis(300));

        assertThat(ports.of("one", recovering)).containsExactly(new PublishedPort(90, 80));
    }

    @Test
    void inspectsMoreContainersThanItRunsAtOnce() {
        List<Container> listed = IntStream.rangeClosed(1, 50)
                .mapToObj(port -> {
                    inspects("id" + port, bridge(Binding.bindPort(port)));
                    return container("id" + port, "exited");
                })
                .toList();

        refresh(connection, listed);

        assertThat(listed)
                .flatExtracting(container -> ports.of("one", container))
                .hasSize(50);
    }

    @Test
    void anInterruptedListingStaysInterrupted() {
        inspects("id", bridge(Binding.bindPort(80)));
        List<Container> listed = List.of(container("id", "exited"));

        Thread.currentThread().interrupt();
        assertThatCode(() -> refresh(connection, listed)).doesNotThrowAnyException();

        assertThat(Thread.interrupted()).isTrue();
    }

    @Test
    void inspectsNothingWithoutABudget() {
        Container stopped = container("id", "exited");

        ports.refresh(connection, List.of(stopped), Duration.ZERO);

        assertThat(ports.of("one", stopped)).isEmpty();
        verify(client, never()).inspectContainerCmd(anyString());
    }

    @Test
    void theBudgetIsAtMostHalfOfWhatTheListingLeft() {
        DockerConnection patient = new DockerConnection("one", client, client, Duration.ofSeconds(60));
        DockerConnection hurried = new DockerConnection("one", client, client, Duration.ofSeconds(2));

        assertThat(patient.inspectionBudget(Duration.ofSeconds(1))).isEqualTo(Duration.ofSeconds(2));
        assertThat(hurried.inspectionBudget(Duration.ZERO)).isEqualTo(Duration.ofSeconds(1));
        assertThat(hurried.inspectionBudget(Duration.ofMillis(1500))).isEqualTo(Duration.ofMillis(250));
        assertThat(hurried.inspectionBudget(Duration.ofSeconds(2))).isZero();
        assertThat(hurried.inspectionBudget(Duration.ofSeconds(3))).isNegative();
    }

    private void refresh(DockerConnection connection, List<Container> listed) {
        ports.refresh(connection, listed, Duration.ofSeconds(2));
    }

    private InspectContainerCmd inspects(String id, HostConfig config) {
        return inspects(client, id, config);
    }

    private static InspectContainerCmd inspects(DockerClient client, String id, HostConfig config) {
        InspectContainerCmd cmd = mock(InspectContainerCmd.class);
        InspectContainerResponse response = mock(InspectContainerResponse.class);
        when(response.getHostConfig()).thenReturn(config);
        when(cmd.exec()).thenReturn(response);
        when(client.inspectContainerCmd(id)).thenReturn(cmd);
        return cmd;
    }

    private static void hangs(InspectContainerCmd cmd) {
        doAnswer(_ -> {
                    new CountDownLatch(1).await();
                    return null;
                })
                .when(cmd)
                .exec();
    }

    private static HostConfig bridge(Binding... bindings) {
        Ports ports = new Ports();
        for (Binding binding : bindings) ports.bind(ExposedPort.tcp(80), binding);
        return new HostConfig().withNetworkMode("bridge").withPortBindings(ports);
    }

    private static Container container(String id, String state) {
        Container container = mock(Container.class);
        when(container.getId()).thenReturn(id);
        when(container.getState()).thenReturn(state);
        return container;
    }
}
