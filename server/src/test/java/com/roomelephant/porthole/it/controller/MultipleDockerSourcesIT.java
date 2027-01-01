package com.roomelephant.porthole.it.controller;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.github.tomakehurst.wiremock.http.Fault;
import com.roomelephant.porthole.it.infra.DashboardView;
import com.roomelephant.porthole.it.infra.DashboardView.ContainerView;
import com.roomelephant.porthole.it.infra.DashboardView.SourceView;
import com.roomelephant.porthole.it.infra.NoNewHints;
import com.roomelephant.porthole.it.infra.PortholeClient;
import com.roomelephant.porthole.it.infra.PortholeContainer;
import com.roomelephant.porthole.versions.ReleaseLink;
import com.roomelephant.porthole.versions.UpdateKind;
import com.roomelephant.porthole.versions.VersionInfo;
import com.roomelephant.porthole.versions.VersionInfos;
import com.roomelephant.porthole.versions.VersionUpdate;
import java.time.Duration;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.web.client.RestClient;

class MultipleDockerSourcesIT {
    private WireMockServer walker, mike, registry;
    private PortholeContainer app;
    private final RestClient http = PortholeClient.create();
    private static final String A = "sha256:" + "a".repeat(64), B = "sha256:" + "b".repeat(64);
    private static final String LIST = "/(?:v[0-9.]+/)?containers/json";

    @BeforeEach
    void start() {
        walker = new WireMockServer(WireMockConfiguration.options().dynamicPort());
        mike = new WireMockServer(WireMockConfiguration.options().dynamicPort());
        registry = new WireMockServer(WireMockConfiguration.options().dynamicPort());
        walker.start();
        mike.start();
        registry.start();
        docker(walker, "walker", "1.0", A);
        docker(mike, "mike", "2.0", B);
        registry.stubFor(get(urlPathEqualTo("/auth")).willReturn(okJson("{\"token\":\"test\"}")));
        registry.stubFor(get(urlPathEqualTo("/v2/library/nginx/tags/list")).willReturn(okJson("{\"tags\":[\"2.0\"]}")));
        for (String ref : List.of("latest", A, B))
            registry.stubFor(head(urlEqualTo("/v2/library/nginx/manifests/" + ref))
                    .willReturn(aResponse()
                            .withStatus(200)
                            .withHeader("Content-Type", "application/vnd.oci.image.manifest.v1+json")
                            .withHeader("Docker-Content-Digest", ref.equals(A) ? A : B)));
        app = new PortholeContainer(registry.port());
        connection(0, "walker", walker.port(), "192.168.50.6");
        connection(1, "mike", mike.port(), "192.168.50.5");
        app.withEnv("PORTHOLE_REGISTRY_CACHE_TTL", "1h");
        app.start();
    }

    private void connection(int index, String id, int port, String host) {
        String prefix = "PORTHOLE_DOCKER_CONNECTIONS_" + index + "_";
        app.withEnv(prefix + "ID", id)
                .withEnv(prefix + "NAME", id.equals("walker") ? "Walker" : "Mike")
                .withEnv(prefix + "HOST", "tcp://host.docker.internal:" + port)
                .withEnv(prefix + "PUBLISHEDHOST", host)
                // Failures here are connection resets, so no test waits this long. The first request is slow while
                // native hints are recorded.
                .withEnv(prefix + "CONNECTIONTIMEOUT", "5s")
                .withEnv(prefix + "RESPONSETIMEOUT", "5s");
    }

    private void docker(WireMockServer docker, String source, String version, String digest) {
        docker.stubFor(get(urlPathMatching("/(?:v[0-9.]+/)?_ping")).willReturn(ok("OK")));
        docker.stubFor(
                get(urlPathMatching(LIST))
                        .willReturn(
                                okJson(
                                        "[{\"Id\":\"same-id\",\"Names\":[\"/shared-app-1\"],\"Image\":\"nginx:latest\",\"ImageID\":\"image-"
                                                + source
                                                + "\",\"State\":\"running\",\"Status\":\"Up\",\"Labels\":{\"com.docker.compose.project\":\"shared\"},\"Ports\":[{\"PrivatePort\":80,\"PublicPort\":8080,\"Type\":\"tcp\"}]}]")));
        docker.stubFor(get(urlPathMatching("/(?:v[0-9.]+/)?containers/same-id/json"))
                .willReturn(okJson("{\"Id\":\"same-id\",\"Image\":\"image-" + source
                        + "\",\"Config\":{\"Image\":\"nginx:latest\",\"Env\":[\"NGINX_VERSION=" + version + "\"]}}")));
        docker.stubFor(get(urlPathMatching("/(?:v[0-9.]+/)?images/image-" + source + "/json"))
                .willReturn(okJson("{\"Id\":\"image-" + source + "\",\"RepoDigests\":[\"nginx@" + digest
                        + "\"],\"Os\":\"linux\",\"Architecture\":\"arm64\",\"Config\":{\"Env\":[\"NGINX_VERSION="
                        + version
                        + "\"]}}")));
    }

    private DashboardView inventory() {
        return DashboardView.parse(
                http.get().uri(app.baseUrl() + DashboardView.PATH).retrieve().body(String.class));
    }

    /**
     * Porthole checks versions by itself when it starts, and a check requested meanwhile joins that one instead of
     * reading the registry again. Tests that change the registry's replies must let it finish first.
     */
    private void awaitStartupVersionCheck() {
        await().atMost(Duration.ofSeconds(20))
                .untilAsserted(() -> assertThat(inventory().containers())
                        .extracting(ContainerView::version)
                        .hasSize(2)
                        .doesNotContainNull());
    }

    @AfterEach
    void stop(org.junit.jupiter.api.TestInfo info) throws Exception {
        if (app != null && app.isRunning())
            java.nio.file.Files.writeString(
                    java.nio.file.Path.of(
                            "target",
                            info.getTestMethod()
                                            .map(java.lang.reflect.Method::getName)
                                            .orElse("multi-source") + "-container.log"),
                    app.getLogs());
        if (app != null) app.stop();
        if (walker != null) walker.stop();
        if (mike != null) mike.stop();
        if (registry != null) registry.stop();
    }

    @Test
    @NoNewHints
    void oneRequestCombinesMatchingIdsAndKeepsInstalledVersionsSeparate() {
        var result = inventory();
        assertThat(result.sources()).extracting(SourceView::id).containsExactly("walker", "mike");
        assertThat(result.containers()).extracting(ContainerView::sourceId).containsExactly("walker", "mike");
        assertThat(result.containers()).extracting(ContainerView::name).containsExactly("shared-app-1", "shared-app-1");
        assertThat(result.containers().get(0).endpoints().getFirst().url()).isEqualTo("http://192.168.50.6:8080/");
        assertThat(result.containers().get(1).endpoints().getFirst().url()).isEqualTo("http://192.168.50.5:8080/");
        await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> {
            var containers = inventory().containers();
            assertThat(containers).allSatisfy(c -> assertThat(c.version()).isNotNull());
            assertThat(containers.get(0).version().currentVersion()).isEqualTo("1.0");
            assertThat(VersionInfos.only(containers.get(0).version()).kind()).isEqualTo(UpdateKind.CHANGED);
            assertThat(containers.get(1).version().currentVersion()).isEqualTo("2.0");
            assertThat(containers.get(1).version().updates()).isEmpty();
        });
        walker.verify(getRequestedFor(urlPathMatching("/(?:v[0-9.]+/)?images/image-walker/json")));
        mike.verify(getRequestedFor(urlPathMatching("/(?:v[0-9.]+/)?images/image-mike/json")));
        registry.verify(1, getRequestedFor(urlPathEqualTo("/v2/library/nginx/tags/list")));
    }

    @ParameterizedTest
    @CsvSource({"1.0, , REBUILT", "2.0, 2.0, NEW_MAJOR_VERSION", ", , CHANGED"})
    @NoNewHints
    void aMovedTagSaysWhatIsBehindIt(String replacement, String latest, UpdateKind expected) {
        String child = "sha256:" + "c".repeat(64);
        String config = "sha256:" + "d".repeat(64);
        awaitStartupVersionCheck();
        registry.stubFor(
                get(urlPathEqualTo("/v2/library/nginx/tags/list")).willReturn(okJson("{\"tags\":[\"1.0\",\"2.0\"]}")));
        registry.stubFor(get(urlEqualTo("/v2/library/nginx/manifests/" + B))
                .withHeader("Authorization", equalTo("Bearer test"))
                .willReturn(okJson("{\"manifests\":[{\"digest\":\"" + child
                        + "\",\"platform\":{\"os\":\"linux\",\"architecture\":\"arm64\"}}]}")));
        registry.stubFor(get(urlEqualTo("/v2/library/nginx/manifests/" + child))
                .willReturn(okJson("{\"config\":{\"digest\":\"" + config + "\"}}")));
        registry.stubFor(get(urlEqualTo("/v2/library/nginx/blobs/" + config))
                .willReturn(replacement == null ? serverError() : temporaryRedirect("/storage/config")));
        registry.stubFor(get(urlEqualTo("/storage/config"))
                .willReturn(okJson("{\"config\":{\"Env\":[\"NGINX_VERSION=" + replacement + "\"]}}")));

        http.post().uri(app.baseUrl() + "/api/version-checks").retrieve().toBodilessEntity();

        await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> {
            registry.verify(moreThanOrExactly(1), getRequestedFor(urlEqualTo("/v2/library/nginx/blobs/" + config)));
            assertThat(inventory().containers().getFirst().version())
                    .isEqualTo(new VersionInfo(
                            "1.0",
                            true,
                            List.of(new VersionUpdate(
                                    expected,
                                    latest,
                                    "latest",
                                    false,
                                    null,
                                    new ReleaseLink("https://github.com/nginx/nginx/releases", false)))));
        });
    }

    @Test
    void partialOutageKeepsRetainedContainersAndRecoveryRestoresSource() {
        var failure = mike.stubFor(get(urlPathMatching(LIST))
                .atPriority(1)
                .willReturn(aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER)));
        await().atMost(Duration.ofSeconds(10))
                .until(() -> inventory().sources().get(1).status().equals("DOWN"));
        var result = inventory();
        assertThat(result.sources()).extracting(SourceView::status).containsExactly("UP", "DOWN");
        assertThat(result.sources().get(1).lastSuccessAt()).isNotNull();
        assertThat(result.containers()).extracting(ContainerView::sourceId).containsExactly("walker", "mike");
        mike.removeStub(failure);
        await().atMost(Duration.ofSeconds(10))
                .until(() -> inventory().sources().get(1).status().equals("UP"));
    }

    @Test
    void connectedEmptySourceIsUpAndUnreachableSourcesAreDown() {
        var empty = mike.stubFor(get(urlPathMatching(LIST)).atPriority(1).willReturn(okJson("[]")));
        await().atMost(Duration.ofSeconds(10))
                .until(() -> inventory().containers().stream()
                        .noneMatch(c -> c.sourceId().equals("mike")));
        assertThat(inventory().sources().get(1).status()).isEqualTo("UP");
        mike.removeStub(empty);
        for (var docker : List.of(walker, mike))
            docker.stubFor(get(urlPathMatching(LIST))
                    .atPriority(1)
                    .willReturn(aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER)));
        await().atMost(Duration.ofSeconds(10))
                .until(() -> inventory().sources().stream()
                        .allMatch(source -> source.status().equals("DOWN")));
        assertThat(inventory().containers()).extracting(ContainerView::sourceId).containsExactly("walker");
    }
}
