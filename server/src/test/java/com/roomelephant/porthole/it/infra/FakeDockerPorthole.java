package com.roomelephant.porthole.it.infra;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.awaitility.Awaitility.await;

import com.github.dockerjava.api.model.Bind;
import com.github.dockerjava.api.model.Volume;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.GenericContainer;

/**
 * An app whose sources all read a WireMock server instead of Docker, so tests decide which containers it lists. Its
 * data is in a named volume that outlives {@link #restart}.
 */
public final class FakeDockerPorthole implements AutoCloseable {
    private static final String CONTAINER_LIST = "/(?:v[0-9.]+/)?containers/json";

    private final WireMockServer docker =
            new WireMockServer(WireMockConfiguration.options().dynamicPort());
    private final String volume = "porthole-it-" + UUID.randomUUID();
    private final List<String> sources;
    private String listing;
    private GenericContainer<?> app;

    /** Starts an app with one connection per source ID, each listing {@code containers}, a Docker API response. */
    public FakeDockerPorthole(String containers, String... sources) {
        this.sources = List.of(sources);
        docker.start();
        docker.stubFor(get(urlPathMatching("/(?:v[0-9.]+/)?_ping")).willReturn(ok("OK")));
        list(containers);
        DockerClientFactory.instance()
                .client()
                .createVolumeCmd()
                .withName(volume)
                .exec();
        try {
            start(Map.of());
        } catch (RuntimeException e) {
            close();
            throw e;
        }
    }

    /** Changes the containers that every source lists, and waits until the app shows them. */
    public void list(String containers) {
        if (containers.equals(listing)) return;
        listing = containers;
        docker.stubFor(get(urlPathMatching(CONTAINER_LIST)).willReturn(okJson(containers)));
        if (app == null || !app.isRunning()) return;
        // Inventory is served from background snapshots; a second list call per source after the stub change means the
        // poll that read the new listing has already been published.
        int before = listCalls();
        await().atMost(Duration.ofSeconds(5)).until(() -> listCalls() >= before + 2 * sources.size());
    }

    private int listCalls() {
        return docker.countRequestsMatching(
                        getRequestedFor(urlPathMatching(CONTAINER_LIST)).build())
                .getCount();
    }

    /** Replaces the app with a new one that has the same data, lists {@code containers} and gets extra settings. */
    public void restart(String containers, Map<String, String> settings) {
        app.stop();
        list(containers);
        start(settings);
    }

    private void start(Map<String, String> settings) {
        app = PortholeContainer.withCustomSocket("/tmp/unused.sock", docker.port());
        for (int index = 0; index < sources.size(); index++) {
            String prefix = "PORTHOLE_DOCKER_CONNECTIONS_" + index + "_";
            String id = sources.get(index);
            app.withEnv(prefix + "ID", id)
                    .withEnv(prefix + "NAME", id.substring(0, 1).toUpperCase() + id.substring(1))
                    .withEnv(prefix + "HOST", "tcp://host.docker.internal:" + docker.port());
        }
        settings.forEach(app::withEnv);
        app.withCreateContainerCmdModifier(cmd -> {
            List<Bind> binds = new ArrayList<>();
            if (cmd.getHostConfig().getBinds() != null)
                binds.addAll(Arrays.asList(cmd.getHostConfig().getBinds()));
            binds.add(new Bind(volume, new Volume("/app/data")));
            cmd.getHostConfig().withBinds(binds);
        });
        app.start();
    }

    public GenericContainer<?> app() {
        return app;
    }

    public String url() {
        return "http://localhost:" + app.getMappedPort(PortholeContainer.PORTHOLE_PORT);
    }

    /** Makes every source unreachable. */
    public void stopDocker() {
        docker.stop();
    }

    @Override
    public void close() {
        if (app != null) app.stop();
        DockerClientFactory.instance().client().removeVolumeCmd(volume).exec();
        docker.stop();
    }
}
