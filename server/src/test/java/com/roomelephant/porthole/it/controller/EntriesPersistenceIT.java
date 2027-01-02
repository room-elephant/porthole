package com.roomelephant.porthole.it.controller;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import com.github.dockerjava.api.model.Bind;
import com.github.dockerjava.api.model.Volume;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.roomelephant.porthole.it.infra.NoNewHints;
import com.roomelephant.porthole.it.infra.PortholeClient;
import com.roomelephant.porthole.it.infra.PortholeContainer;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.*;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.output.ToStringConsumer;
import org.testcontainers.containers.startupcheck.OneShotStartupCheckStrategy;
import org.testcontainers.images.builder.Transferable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class EntriesPersistenceIT {
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 4, 5, 6};
    private static final MediaType MERGE_PATCH = MediaType.parseMediaType("application/merge-patch+json");

    private WireMockServer docker;
    private GenericContainer<?> app;
    private String volume;
    private final RestClient http = PortholeClient.create();
    private final JsonMapper mapper = JsonMapper.builder().build();

    @BeforeEach
    void start() {
        docker = new WireMockServer(WireMockConfiguration.options().dynamicPort());
        docker.start();
        docker.stubFor(get(urlPathMatching("/(?:v[0-9.]+/)?_ping")).willReturn(ok("OK")));
        docker.stubFor(get(urlPathMatching("/(?:v[0-9.]+/)?containers/json")).willReturn(okJson("""
                        [{"Id":"app-id","Names":["/shared-app"],"Image":"local-app:latest",
                        "ImageID":"local-image","State":"running","Status":"Up","Labels":{},"Ports":[]}]
                        """)));
        volume = "porthole-state-it-" + UUID.randomUUID();
        DockerClientFactory.instance()
                .client()
                .createVolumeCmd()
                .withName(volume)
                .exec();
        app = application();
        app.start();
    }

    @AfterEach
    void stop() {
        if (app != null) app.stop();
        if (volume != null)
            DockerClientFactory.instance().client().removeVolumeCmd(volume).exec();
        if (docker != null) docker.stop();
    }

    private GenericContainer<?> application() {
        GenericContainer<?> container = PortholeContainer.withCustomSocket("/tmp/unused.sock", docker.port());
        container
                .withEnv("PORTHOLE_DOCKER_CONNECTIONS_0_ID", "walker")
                .withEnv("PORTHOLE_DOCKER_CONNECTIONS_0_NAME", "Walker")
                .withEnv("PORTHOLE_DOCKER_CONNECTIONS_0_HOST", "tcp://host.docker.internal:" + docker.port());
        container.withCreateContainerCmdModifier(cmd -> {
            var binds = new ArrayList<Bind>();
            if (cmd.getHostConfig().getBinds() != null)
                binds.addAll(Arrays.asList(cmd.getHostConfig().getBinds()));
            binds.add(new Bind(volume, new Volume("/app/data")));
            cmd.getHostConfig().withBinds(binds);
        });
        return container;
    }

    private String url(String path) {
        return "http://localhost:" + app.getMappedPort(PortholeContainer.PORTHOLE_PORT) + path;
    }

    private ResponseEntity<String> post(String path, Object body, MediaType type) {
        return http.post()
                .uri(url(path))
                .contentType(type)
                .body(body)
                .retrieve()
                .toEntity(String.class);
    }

    private ResponseEntity<String> patch(String id, String body) {
        return http.patch()
                .uri(url("/api/entries/" + id))
                .contentType(MERGE_PATCH)
                .body(body)
                .retrieve()
                .toEntity(String.class);
    }

    private String id(ResponseEntity<String> response) {
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return mapper.readTree(response.getBody()).path("id").asString();
    }

    private JsonNode container() {
        return mapper.readTree(http.get().uri(url("/api/dashboard")).retrieve().body(String.class))
                .path("entries")
                .get(0);
    }

    @Test
    @NoNewHints
    void entriesAndIconsSurviveRestart() throws Exception {
        String icon = id(post("/api/icons", PNG, MediaType.IMAGE_PNG));
        String patch = "{\"icon\":{\"upload\":\"" + icon
                + "\"},\"endpoint\":{\"url\":\"https://app.example/\"},\"hidden\":true,\"favorite\":true,\"updateBadge\":\"minor\"}";
        patch("container:walker:shared-app", patch);
        String link = id(post(
                "/api/entries",
                "{\"name\":\"Router\",\"url\":\"http://192.168.50.1/\",\"stack\":\"base\"}",
                MediaType.APPLICATION_JSON));
        patch(link, "{\"favorite\":true}");

        app.stop();
        app = application();
        app.start();

        assertThat(container().path("id").asString()).isEqualTo("container:walker:shared-app");
        assertThat(container().path("icon").path("url").asString()).isEqualTo("/api/icons/" + icon);
        assertThat(container().path("endpoints").get(0).path("url").asString()).isEqualTo("https://app.example/");
        JsonNode linkEntry = mapper.readTree(
                        http.get().uri(url("/api/dashboard")).retrieve().body(String.class))
                .path("entries")
                .get(1);
        assertThat(linkEntry.path("id").asString()).isEqualTo(link);
        assertThat(linkEntry.path("stack").asString()).isEqualTo("base");
        assertThat(http.get()
                        .uri(url("/api/icons/" + icon))
                        .retrieve()
                        .toEntity(byte[].class)
                        .getBody())
                .isEqualTo(PNG);
        String state = app.execInContainer("cat", "/app/data/state.json").getStdout();
        assertThat(mapper.readTree(state).path("schemaVersion").asInt()).isEqualTo(3);

        assertThat(container().path("hidden").asBoolean()).isTrue();
        assertThat(linkEntry.path("hidden").asBoolean()).isFalse();
        patch("container:walker:shared-app", "{\"hidden\":null}");
        assertThat(container().path("hidden").asBoolean()).isFalse();
        assertThatThrownBy(() -> patch(link, "{\"hidden\":true}"))
                .isInstanceOf(HttpClientErrorException.BadRequest.class);

        assertThat(container().path("favorite").asBoolean()).isTrue();
        assertThat(linkEntry.path("favorite").asBoolean()).isTrue();

        assertThat(container().path("container").path("updateBadge").asString()).isEqualTo("minor");
        patch("container:walker:shared-app", "{\"updateBadge\":null}");
        assertThat(container().path("container").path("updateBadge").asString()).isEqualTo("all");
        assertThatThrownBy(() -> patch(link, "{\"updateBadge\":\"none\"}"))
                .isInstanceOf(HttpClientErrorException.BadRequest.class);
    }

    /** The only test whose app fails to start, so hints for reporting startup failures are recorded only here. */
    @Test
    void newerSchemaVersionFailsStartup() {
        app.copyFileToContainer(Transferable.of("{\"schemaVersion\":4,\"entries\":[]}"), "/app/data/state.json");
        app.stop();

        ToStringConsumer logs = new ToStringConsumer();
        app = application();
        // Fails as soon as the app exits, rather than waiting for it to become healthy.
        app.withLogConsumer(logs)
                .withStartupCheckStrategy(new OneShotStartupCheckStrategy().withTimeout(Duration.ofSeconds(20)));

        assertThatThrownBy(app::start).isInstanceOf(RuntimeException.class);
        await().atMost(Duration.ofSeconds(5))
                .untilAsserted(() -> assertThat(logs.toUtf8String()).contains("schemaVersion 4"));
        assertThat(logs.toUtf8String()).doesNotContain("Started PortholeApplication");
    }
}
