package com.roomelephant.porthole.it.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.github.dockerjava.api.DockerClient;
import com.github.dockerjava.api.model.ExposedPort;
import com.github.dockerjava.api.model.HostConfig;
import com.github.dockerjava.api.model.PortBinding;
import com.github.dockerjava.api.model.Ports;
import com.roomelephant.porthole.it.infra.DashboardView;
import com.roomelephant.porthole.it.infra.DashboardView.ContainerView;
import com.roomelephant.porthole.it.infra.DashboardView.EndpointView;
import com.roomelephant.porthole.it.infra.PortholeClient;
import com.roomelephant.porthole.it.infra.SharedPortholeTestBase;
import java.io.IOException;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.Arrays;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.jetbrains.annotations.NotNull;
import org.junit.jupiter.api.Test;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.GenericContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class ContainersEndpointIT extends SharedPortholeTestBase {
    @Test
    void shouldShortenUniqueComposeNamesAndKeepCollidingReplicaSuffixes() {
        String project = "porthole-names-" + UUID.randomUUID();
        String uniqueName = project + "-sonarr-1";
        String replicaOneName = project + "-web-1";
        String replicaTwoName = project + "-web-2";
        Map<String, String> labels = Map.of("com.docker.compose.project", project);
        try (GenericContainer<?> unique = new GenericContainer<>(PAUSE_IMAGE)
                        .withCreateContainerCmdModifier(cmd -> cmd.withName(uniqueName))
                        .withLabels(labels)
                        .withExposedPorts(8080);
                GenericContainer<?> replicaOne = new GenericContainer<>(PAUSE_IMAGE)
                        .withCreateContainerCmdModifier(cmd -> cmd.withName(replicaOneName))
                        .withLabels(labels)
                        .withExposedPorts(8080);
                GenericContainer<?> replicaTwo = new GenericContainer<>(PAUSE_IMAGE)
                        .withCreateContainerCmdModifier(cmd -> cmd.withName(replicaTwoName))
                        .withLabels(labels)
                        .withExposedPorts(8080)) {
            unique.start();
            replicaOne.start();
            replicaTwo.start();

            await().atMost(Duration.ofSeconds(5))
                    .until(() -> fetchContainers(false, false)
                            .keySet()
                            .containsAll(Set.of(uniqueName, replicaOneName, replicaTwoName)));
            Map<String, ContainerView> containers = fetchContainers(false, false);
            assertThat(containers.get(uniqueName).displayName()).isEqualTo("sonarr");
            assertThat(containers.get(replicaOneName).displayName()).isEqualTo("web-1");
            assertThat(containers.get(replicaTwoName).displayName()).isEqualTo("web-2");
            assertThat(containers.get(uniqueName).project()).isEqualTo(project);
        }
    }

    @Test
    void shouldReturnRunningContainers() {
        Map<String, ContainerView> containersByName = fetchContainers(false, false);

        assertThat(containersByName)
                .doesNotContainKey(TEST_NO_PORTS_CONTAINER_NAME)
                .doesNotContainKey(TEST_STOPPED_CONTAINER_NAME);

        ContainerView container = containersByName.get(TEST_APP_CONTAINER_NAME);
        assertThat(container).isNotNull();
        assertThat(container.displayName()).isEqualTo(TEST_APP_CONTAINER_NAME);
        assertThat(container.image()).isEqualTo(PAUSE_IMAGE);
        assertThat(container.endpoints()).size().isEqualTo(1);
        assertThat(container.endpoints())
                .extracting(endpoint -> Integer.parseInt(endpoint.id().substring("published-port:".length())))
                .first()
                .isEqualTo(testAppContainer.getMappedPort(
                        testAppContainer.getExposedPorts().getFirst()));
        assertThat(container.iconUrl()).contains("/pause.");
        assertThat(container.state()).isIn("running", "created");
        assertThat(container.status()).contains("Up");
        assertThat(container.project()).isNull();
        assertThat(container.hasEndpoints()).isTrue();

        container = containersByName.get(TEST_LOCAL_CONTAINER_NAME);
        assertThat(container).isNotNull();
        assertThat(container.displayName()).isEqualTo(TEST_LOCAL_CONTAINER_NAME);
        assertThat(container.image()).isEqualTo("my-local-image:1.0");
        assertThat(container.endpoints()).size().isEqualTo(1);
        assertThat(container.endpoints())
                .extracting(endpoint -> Integer.parseInt(endpoint.id().substring("published-port:".length())))
                .first()
                .isEqualTo(localContainer.getMappedPort(
                        localContainer.getExposedPorts().getFirst()));
        assertThat(container.iconUrl()).contains("/my-local-image.");
        assertThat(container.state()).isIn("running", "created");
        assertThat(container.status()).contains("Up");
        assertThat(container.project()).isNull();
        assertThat(container.hasEndpoints()).isTrue();
    }

    @Test
    void shouldKeepPublishedPortEndpointsOfAStoppedContainer() throws Exception {
        String name = "porthole-stops-" + UUID.randomUUID();
        String hostNetworkName = name + "-host";
        int port = freePort();
        DockerClient docker = DockerClientFactory.instance().client();
        String id = createPublishing(docker, name, port, "bridge", ExposedPort.tcp(8080));
        String hostNetworkId = createPublishing(docker, hostNetworkName, port, "host", ExposedPort.tcp(8080));
        try {
            String url = "http://127.0.0.1:" + port + "/";
            startPorthole();
            // Never started, so only the configuration knows the port.
            awaitEndpoints(name, "created", url);

            docker.startContainerCmd(id).exec();
            awaitEndpoints(name, "running", url);

            docker.stopContainerCmd(id).withTimeout(1).exec();
            awaitEndpoints(name, "exited", url);

            // Docker keeps the binding in the configuration but never publishes it.
            awaitEndpoints(hostNetworkName, "created");
        } finally {
            docker.removeContainerCmd(id).withForce(true).exec();
            docker.removeContainerCmd(hostNetworkId).withForce(true).exec();
        }
    }

    @Test
    void shouldLinkToContainerPort443WithHttpsWhetherOrNotTheContainerRuns() throws Exception {
        String name = "porthole-https-" + UUID.randomUUID();
        int port = freePort();
        DockerClient docker = DockerClientFactory.instance().client();
        String id = createPublishing(docker, name, port, "bridge", ExposedPort.tcp(443));
        try {
            String url = "https://127.0.0.1:" + port + "/";
            startPorthole();
            awaitEndpoints(name, "created", url);

            docker.startContainerCmd(id).exec();
            awaitEndpoints(name, "running", url);
        } finally {
            docker.removeContainerCmd(id).withForce(true).exec();
        }
    }

    @Test
    void shouldNotOfferUdpPorts() throws Exception {
        String udpOnlyName = "porthole-udp-" + UUID.randomUUID();
        String bothName = udpOnlyName + "-tcp";
        int udpPort = freePort();
        int sharedPort = freePort();
        DockerClient docker = DockerClientFactory.instance().client();
        String udpOnlyId = createPublishing(docker, udpOnlyName, udpPort, "bridge", ExposedPort.udp(51820));
        String bothId =
                createPublishing(docker, bothName, sharedPort, "bridge", ExposedPort.udp(53), ExposedPort.tcp(53));
        try {
            String url = "http://127.0.0.1:" + sharedPort + "/";
            startPorthole();
            awaitEndpoints(udpOnlyName, "created");
            awaitEndpoints(bothName, "created", url);

            docker.startContainerCmd(udpOnlyId).exec();
            docker.startContainerCmd(bothId).exec();
            awaitEndpoints(udpOnlyName, "running");
            awaitEndpoints(bothName, "running", url);
        } finally {
            docker.removeContainerCmd(udpOnlyId).withForce(true).exec();
            docker.removeContainerCmd(bothId).withForce(true).exec();
        }
    }

    private static String createPublishing(
            DockerClient docker, String name, int port, String network, ExposedPort... exposed) {
        return docker.createContainerCmd(PAUSE_IMAGE)
                .withName(name)
                .withExposedPorts(exposed)
                .withHostConfig(HostConfig.newHostConfig()
                        .withNetworkMode(network)
                        .withPortBindings(Arrays.stream(exposed)
                                .map(container -> new PortBinding(Ports.Binding.bindPort(port), container))
                                .toList()))
                .exec()
                .getId();
    }

    private static int freePort() throws IOException {
        try (ServerSocket socket = new ServerSocket(0)) {
            return socket.getLocalPort();
        }
    }

    private void awaitEndpoints(String name, String state, String... urls) {
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> {
            ContainerView container = fetchContainers(true, true).get(name);
            assertThat(container).isNotNull();
            assertThat(container.state()).isEqualTo(state);
            assertThat(container.endpoints()).extracting(EndpointView::url).containsExactly(urls);
            assertThat(container.hasWebUi()).isEqualTo(urls.length > 0);
        });
    }

    @Test
    void shouldShowContainersWithoutPorts() {
        Map<String, ContainerView> containersByName = fetchContainers(true, false);

        assertThat(containersByName)
                .containsKey(TEST_APP_CONTAINER_NAME)
                .containsKey(TEST_LOCAL_CONTAINER_NAME)
                .doesNotContainKey(TEST_STOPPED_CONTAINER_NAME);

        ContainerView container = containersByName.get(TEST_NO_PORTS_CONTAINER_NAME);
        assertThat(container).isNotNull();
        assertThat(container.displayName()).isEqualTo(TEST_NO_PORTS_CONTAINER_NAME);
        assertThat(container.image()).isEqualTo(PAUSE_LATEST_IMAGE);
        assertThat(container.endpoints()).isEmpty();
        assertThat(container.iconUrl()).contains("/pause.");
        assertThat(container.state()).isEqualTo("running");
        assertThat(container.status()).contains("Up");
        assertThat(container.project()).isNull();
        assertThat(container.hasEndpoints()).isFalse();
    }

    @Test
    void shouldShowStoppedContainers() {
        // stopped container has no ports, so includeWithoutEndpoints must also be true for it to appear
        Map<String, ContainerView> containersByName = fetchContainers(true, true);

        assertThat(containersByName)
                .containsKey(TEST_APP_CONTAINER_NAME)
                .containsKey(TEST_LOCAL_CONTAINER_NAME)
                .containsKey(TEST_NO_PORTS_CONTAINER_NAME);

        ContainerView container = containersByName.get(TEST_STOPPED_CONTAINER_NAME);
        assertThat(container).isNotNull();
        assertThat(container.displayName()).isEqualTo(TEST_STOPPED_CONTAINER_NAME);
        assertThat(container.image()).isEqualTo(PAUSE_IMAGE);
        assertThat(container.endpoints()).isEmpty();
        assertThat(container.iconUrl()).contains("/pause.");
        assertThat(container.state()).isIn("running", "created");
        assertThat(container.status()).isEqualTo("Created");
        assertThat(container.project()).isNull();
        assertThat(container.hasEndpoints()).isFalse();
    }

    @Test
    void shouldShowAllContainersWhenBothFlagsEnabled() {
        Map<String, ContainerView> containersByName = fetchContainers(true, true);

        assertThat(containersByName)
                .containsKey(TEST_APP_CONTAINER_NAME)
                .containsKey(TEST_LOCAL_CONTAINER_NAME)
                .containsKey(TEST_NO_PORTS_CONTAINER_NAME)
                .containsKey(TEST_STOPPED_CONTAINER_NAME);
    }

    @Test
    void shouldFlagOnlyPortholesOwnContainerAsSelf() {
        Map<String, ContainerView> containersByName = fetchContainers(true, true);

        assertThat(containersByName.values())
                .filteredOn(ContainerView::self)
                .extracting(ContainerView::name)
                .containsExactly(porthole.getContainerInfo().getName().substring(1));
    }

    @Test
    void shouldIncludeTraefikContainerWithoutPublishedPorts() {
        ContainerView container = fetchContainers(false, false).get(TEST_PROXY_CONTAINER_NAME);
        assertThat(container).isNotNull();
        assertThat(container.endpoints())
                .containsExactly(new EndpointView(
                        "traefik:https://jellyfin.example.com/",
                        "traefik",
                        "https://jellyfin.example.com/",
                        true,
                        null));
    }

    @Test
    void shouldIgnoreRequestHostForDefaultPublishedPortUrls() {
        startPorthole();
        for (String hostname : java.util.List.of("localhost", "127.0.0.1")) {
            String body = PortholeClient.create()
                    .get()
                    .uri("http://" + hostname + ":" + porthole.getMappedPort(9753) + DashboardView.PATH)
                    .header("X-Forwarded-Host", "forwarded.example.com")
                    .retrieve()
                    .body(String.class);
            assertThat(body).isNotNull();
            var container = DashboardView.parse(body).containers().stream()
                    .filter(candidate -> candidate.name().equals(TEST_APP_CONTAINER_NAME))
                    .findFirst()
                    .orElseThrow();
            int port = testAppContainer.getMappedPort(8080);
            assertThat(container.endpoints())
                    .containsExactly(new EndpointView(
                            "published-port:" + port,
                            "published-port",
                            "http://127.0.0.1:" + port + "/",
                            true,
                            "http"));
        }
    }

    @Test
    void shouldReturnProxyAndPublishedPortCandidates() {
        ContainerView container = fetchContainers(false, false).get(TEST_MIXED_CONTAINER_NAME);
        int port = mixedContainer.getMappedPort(51413);
        assertThat(container.endpoints())
                .contains(new EndpointView(
                        "published-port:" + port, "published-port", "http://127.0.0.1:" + port + "/", false, "http"));
        assertThat(container.endpoints()).extracting(EndpointView::source).contains("traefik", "published-port");
    }

    @Test
    void shouldKeepDistinctRoutesAndDeduplicateEquivalentRouters() {
        ContainerView container = fetchContainers(false, false).get(TEST_MIXED_CONTAINER_NAME);
        assertThat(container.endpoints().stream()
                        .filter(endpoint -> endpoint.source().equals("traefik"))
                        .toList())
                .containsExactly(
                        new EndpointView(
                                "traefik:https://transmission.example.com/",
                                "traefik",
                                "https://transmission.example.com/",
                                true,
                                null),
                        new EndpointView(
                                "traefik:https://transmission.example.com/dl/",
                                "traefik",
                                "https://transmission.example.com/dl/",
                                false,
                                null));
    }

    @Test
    void shouldSkipDisabledAndUnsupportedRoutersWithoutLosingOtherCandidates() {
        Map<String, ContainerView> containers = fetchContainers(false, false);
        assertThat(containers).doesNotContainKey(TEST_UNSUPPORTED_CONTAINER_NAME);
        ContainerView disabled = containers.get(TEST_DISABLED_CONTAINER_NAME);
        assertThat(disabled.endpoints()).hasSize(1);
        assertThat(disabled.endpoints().getFirst().source()).isEqualTo("published-port");
        assertThat(containers.get(TEST_MIXED_CONTAINER_NAME).endpoints()).hasSize(3);
    }

    @Test
    void shouldFilterContainersWithoutEndpointsAndRespectStoppedFlag() {
        assertThat(fetchContainers(false, true))
                .doesNotContainKey(TEST_STOPPED_CONTAINER_NAME)
                .containsKey(TEST_PROXY_CONTAINER_NAME);
        assertThat(fetchContainers(true, false))
                .containsKeys(TEST_NO_PORTS_CONTAINER_NAME, TEST_UNSUPPORTED_CONTAINER_NAME)
                .doesNotContainKey(TEST_STOPPED_CONTAINER_NAME);
        assertThat(fetchContainers(true, true)).containsKey(TEST_STOPPED_CONTAINER_NAME);
    }

    @Test
    void dashboardReturnsEveryContainerUnfiltered() {
        assertThat(dashboard().containers())
                .extracting(ContainerView::name)
                .contains(
                        TEST_APP_CONTAINER_NAME,
                        TEST_NO_PORTS_CONTAINER_NAME,
                        TEST_STOPPED_CONTAINER_NAME,
                        TEST_UNSUPPORTED_CONTAINER_NAME);
    }

    @Test
    void shouldSerializeOnlyEndpointContract() throws Exception {
        JsonNode body = new JsonMapper().readTree(fetch(DashboardView.PATH).getBody());
        boolean found = false;
        for (JsonNode entry : body.path("entries")) {
            if (!entry.path("kind").asText().equals("container")) continue;
            assertThat(entry.properties().stream().map(Map.Entry::getKey).toList())
                    .containsExactlyInAnyOrder(
                            "id",
                            "kind",
                            "name",
                            "stack",
                            "icon",
                            "endpoints",
                            "hasWebUi",
                            "hidden",
                            "favorite",
                            "container");
            assertThat(entry.path("container").properties().stream()
                            .map(Map.Entry::getKey)
                            .toList())
                    .containsExactlyInAnyOrder(
                            "sourceId",
                            "name",
                            "defaultName",
                            "image",
                            "state",
                            "status",
                            "self",
                            "version",
                            "updateBadge");
            assertThat(entry.path("hasWebUi").isBoolean()).isTrue();
            long selected = entry.path("endpoints")
                    .valueStream()
                    .filter(endpoint -> endpoint.path("selected").asBoolean())
                    .count();
            assertThat(selected).isLessThanOrEqualTo(1);
            for (JsonNode endpoint : entry.path("endpoints")) {
                assertThat(endpoint.properties().stream().map(Map.Entry::getKey).toList())
                        .containsExactlyInAnyOrder("id", "source", "url", "selected", "suggestedScheme");
                assertThat(endpoint.path("selected").isBoolean()).isTrue();
                assertThat(endpoint.path("url").asText()).startsWith("http");
            }
            if (entry.path("container").path("name").asText().equals(TEST_PROXY_CONTAINER_NAME)) {
                found = true;
                assertThat(entry.path("endpoints").get(0).path("url").asText())
                        .isEqualTo("https://jellyfin.example.com/");
            }
        }
        assertThat(found).isTrue();
    }

    private @NotNull Map<String, ContainerView> fetchContainers(
            boolean includeWithoutEndpoints, boolean includeStopped) {
        return dashboard().containers(includeWithoutEndpoints, includeStopped).stream()
                .collect(Collectors.toMap(ContainerView::name, Function.identity()));
    }
}
