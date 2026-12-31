package com.roomelephant.porthole.it.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.roomelephant.porthole.it.infra.DashboardView;
import com.roomelephant.porthole.it.infra.DashboardView.ContainerView;
import com.roomelephant.porthole.it.infra.DashboardView.EndpointView;
import com.roomelephant.porthole.it.infra.FakeDockerPorthole;
import com.roomelephant.porthole.it.infra.NoNewHints;
import com.roomelephant.porthole.it.infra.PortholeClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.*;
import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

class ContainerEntriesIT {
    private static FakeDockerPorthole shared;

    /** The shared app, unless the test starts its own. */
    private FakeDockerPorthole porthole;

    private final RestClient http = PortholeClient.create();

    @BeforeAll
    static void startSharedApp() {
        shared = new FakeDockerPorthole(containers("original-id"), "walker", "mike");
    }

    @AfterAll
    static void stopSharedApp() {
        if (shared != null) shared.close();
    }

    @BeforeEach
    void useSharedApp() {
        porthole = shared;
    }

    @AfterEach
    void resetEntries(TestInfo info) throws Exception {
        Files.writeString(
                Path.of("target", info.getTestMethod().orElseThrow().getName() + "-entries.log"),
                porthole.app().getLogs());
        if (porthole != shared) porthole.close();
        porthole = shared;
        porthole.list(containers("original-id"));
        for (String source : List.of("walker", "mike")) patch(source, "{\"name\":null,\"endpoint\":null}");
    }

    private static String containers(String id) {
        return containers(id, "{}", "[]");
    }

    private static String containers(String id, String labels, String ports) {
        return """
                [{"Id":"%s","Names":["/shared-app"],"Image":"local-app:latest",
                "ImageID":"local-image","State":"running","Status":"Up","Labels":%s,"Ports":%s}]
                """.formatted(id, labels, ports);
    }

    private void select(String source, String endpoint) {
        patch(source, "{\"endpoint\":" + endpoint + "}");
    }

    private void patch(String source, String body) {
        var response = sendPatch(source, body);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).contains("\"id\":\"container:" + source + ":shared-app\"");
    }

    private ResponseEntity<String> sendPatch(String source, String body) {
        return http.patch()
                .uri(appUrl() + "/api/entries/container:" + source + ":shared-app")
                .contentType(MediaType.parseMediaType("application/merge-patch+json"))
                .body(body)
                .retrieve()
                .toEntity(String.class);
    }

    private ContainerView container(String source) {
        return inventory(true).containers().stream()
                .filter(c -> c.sourceId().equals(source))
                .findFirst()
                .orElseThrow();
    }

    @Test
    void renamingSavesTheNameAndNullRestoresTheDefault() {
        ContainerView before = container("walker");
        String original = before.displayName();

        patch("walker", "{\"name\":\"  Shared App  \"}");
        assertThat(container("walker").displayName()).isEqualTo("Shared App");
        assertThat(container("walker").defaultName()).isEqualTo(before.defaultName());
        assertThat(container("mike").displayName()).isEqualTo(original);

        patch("walker", "{\"name\":\"" + original + "\"}");
        assertThat(container("walker").displayName()).isEqualTo(original);

        assertThatThrownBy(() -> sendPatch("walker", "{\"name\":\"\"}"))
                .isInstanceOf(HttpClientErrorException.BadRequest.class);

        patch("walker", "{\"name\":null}");
        assertThat(container("walker").displayName()).isEqualTo(before.defaultName());
    }

    private String appUrl() {
        return porthole.url();
    }

    private DashboardView.Filtered inventory(boolean includeWithoutEndpoints) {
        String response =
                http.get().uri(appUrl() + DashboardView.PATH).retrieve().body(String.class);
        return new DashboardView.Filtered(DashboardView.parse(response).containers(includeWithoutEndpoints, false));
    }

    private static final String CUSTOM = "{\"url\":\"https://shared.example.com/app\"}";

    @Test
    @NoNewHints
    void emptyNamedVolumeSupportsNonrootSaveAndCustomOnlyInventoryWithoutMixingSources() throws Exception {
        porthole = new FakeDockerPorthole(containers("original-id"), "walker", "mike");
        assertThat(porthole.app().execInContainer("cat", "/proc/1/status").getStdout())
                .containsPattern("Uid:\\s+65532\\s+65532\\s+65532\\s+65532");
        assertThat(inventory(false).containers()).isEmpty();
        assertThat(inventory(true).containers())
                .allSatisfy(container -> assertThat(container.hasWebUi()).isFalse());
        select("mike", "\"none\"");
        select("walker", CUSTOM);
        assertThat(inventory(false).containers()).singleElement().satisfies(container -> {
            assertThat(container.sourceId()).isEqualTo("walker");
            assertThat(container.endpoints())
                    .containsExactly(
                            new EndpointView("custom", "custom", "https://shared.example.com/app", true, null));
            assertThat(container.hasEndpoints()).isTrue();
            assertThat(container.hasWebUi()).isTrue();
        });
        assertThat(inventory(true).containers())
                .filteredOn(c -> c.sourceId().equals("mike"))
                .singleElement()
                .satisfies(c -> assertThat(c.hasWebUi()).isFalse());
        select("walker", CUSTOM);
        assertThat(inventory(false).containers())
                .singleElement()
                .satisfies(c -> assertThat(c.endpoints())
                        .containsExactly(
                                new EndpointView("custom", "custom", "https://shared.example.com/app", true, null)));
    }

    @ParameterizedTest
    @ValueSource(strings = {"null", "\"none\"", "{\"id\":\"published-port:8080\"}"})
    void replacingCustomDiscardsItsUrlAndRestoresNormalFiltering(String replacement) throws Exception {
        select("walker", CUSTOM);
        select("walker", replacement);
        assertThat(inventory(false).containers()).isEmpty();
        assertThat(inventory(true).containers())
                .filteredOn(c -> c.sourceId().equals("walker"))
                .singleElement()
                .satisfies(c -> {
                    assertThat(c.hasWebUi()).isFalse();
                    assertThat(c.endpoints()).isEmpty();
                    assertThat(c.hasEndpoints()).isFalse();
                });
        var file = porthole.app().execInContainer("cat", "/app/data/state.json");
        assertThat(file.getExitCode()).isZero();
        assertThat(file.getStdout()).doesNotContain("https://shared.example.com/app");
    }

    @Test
    @NoNewHints
    void replacingApplicationAndRecreatingContainerRetainsEntriesInReusedVolume() {
        porthole = new FakeDockerPorthole(containers("original-id"), "walker", "mike");
        select("walker", CUSTOM);
        String previousContainer = porthole.app().getContainerId();
        porthole.restart(containers("recreated-id"), Map.of());
        assertThat(porthole.app().getContainerId()).isNotEqualTo(previousContainer);
        assertThat(inventory(false).containers()).singleElement().satisfies(container -> {
            assertThat(container.endpoints())
                    .containsExactly(
                            new EndpointView("custom", "custom", "https://shared.example.com/app", true, null));
            assertThat(container.hasEndpoints()).isTrue();
            assertThat(container.sourceId()).isEqualTo("walker");
            assertThat(container.hasWebUi()).isTrue();
        });
    }

    private static final String PUBLISHED_PORT = "[{\"PrivatePort\":8080,\"PublicPort\":8080,\"Type\":\"tcp\"}]";

    @Test
    void resolvedCandidatesRetainDiscoveredChoicesAcrossCustomNoneAndAutomaticSelection() {
        porthole.list(containers("original-id", "{}", PUBLISHED_PORT));
        assertThat(inventory(false).containers()).hasSize(2).allSatisfy(container -> {
            assertThat(container.endpoints())
                    .containsExactly(new EndpointView(
                            "published-port:8080", "published-port", "http://127.0.0.1:8080/", true, "http"));
            assertThat(container.hasWebUi()).isTrue();
        });
        select("walker", CUSTOM);
        assertThat(inventory(false).containers())
                .filteredOn(c -> c.sourceId().equals("walker"))
                .singleElement()
                .satisfies(container -> assertThat(container.endpoints())
                        .containsExactly(
                                new EndpointView(
                                        "published-port:8080",
                                        "published-port",
                                        "http://127.0.0.1:8080/",
                                        false,
                                        "http"),
                                new EndpointView("custom", "custom", "https://shared.example.com/app", true, null)));
        select("walker", "\"none\"");
        assertThat(inventory(false).containers())
                .filteredOn(c -> c.sourceId().equals("walker"))
                .singleElement()
                .satisfies(container -> {
                    assertThat(container.endpoints())
                            .containsExactly(new EndpointView(
                                    "published-port:8080", "published-port", "http://127.0.0.1:8080/", false, "http"));
                    assertThat(container.hasEndpoints()).isTrue();
                    assertThat(container.hasWebUi()).isFalse();
                });
        select("walker", "null");
        assertThat(inventory(false).containers()).hasSize(2).allSatisfy(container -> {
            assertThat(container.endpoints())
                    .containsExactly(new EndpointView(
                            "published-port:8080", "published-port", "http://127.0.0.1:8080/", true, "http"));
            assertThat(container.hasWebUi()).isTrue();
        });
    }

    @Test
    void aSavedSchemeSwitchesThePublishedPortAndIsForgottenWithTheNextChoice() throws Exception {
        porthole.list(containers("original-id", "{}", PUBLISHED_PORT));

        select("walker", "{\"id\":\"published-port:8080\",\"scheme\":\"https\"}");

        assertThat(walkerEndpoints())
                .containsExactly(new EndpointView(
                        "published-port:8080", "published-port", "https://127.0.0.1:8080/", true, "http"));
        assertThat(stateFile()).contains("\"scheme\":\"https\"");

        select("walker", "{\"id\":\"published-port:8080\"}");

        assertThat(walkerEndpoints())
                .containsExactly(new EndpointView(
                        "published-port:8080", "published-port", "http://127.0.0.1:8080/", true, "http"));
        assertThat(stateFile()).doesNotContain("\"scheme\"");
    }

    private List<EndpointView> walkerEndpoints() {
        return inventory(false).containers().stream()
                .filter(container -> container.sourceId().equals("walker"))
                .findFirst()
                .orElseThrow()
                .endpoints();
    }

    @ParameterizedTest
    @ValueSource(strings = {"published", "roots", "paths"})
    void unavailableSavedChoiceFallsBackWithoutRewritingEntries(String fallback) throws Exception {
        porthole.list(containers("original-id", "{}", PUBLISHED_PORT));
        select("walker", "{\"id\":\"published-port:8080\"}");
        assertThat(inventory(false).containers())
                .filteredOn(c -> c.sourceId().equals("walker"))
                .singleElement()
                .satisfies(container -> assertThat(container.endpoints())
                        .containsExactly(new EndpointView(
                                "published-port:8080", "published-port", "http://127.0.0.1:8080/", true, "http")));
        String before = stateFile();
        if (fallback.equals("published")) {
            porthole.list(containers("original-id", "{}", PUBLISHED_PORT.replace("8080", "9090")));
        } else {
            String first = fallback.equals("roots") ? "" : " && PathPrefix(`/one`)";
            String second = fallback.equals("roots") ? "" : " && PathPrefix(`/two`)";
            String labels = """
                    {"traefik.http.routers.one.rule":"Host(`one.example.com`)%s",
                     "traefik.http.routers.two.rule":"Host(`two.example.com`)%s"}
                    """.formatted(first, second);
            porthole.list(containers("original-id", labels, "[]"));
        }
        assertThat(inventory(false).containers())
                .filteredOn(c -> c.sourceId().equals("walker"))
                .singleElement()
                .satisfies(container -> {
                    assertThat(container.hasWebUi()).isTrue();
                    assertThat(container.endpoints())
                            .noneMatch(endpoint -> endpoint.id().equals("published-port:8080"));
                    if (fallback.equals("published")) {
                        assertThat(container.endpoints())
                                .containsExactly(new EndpointView(
                                        "published-port:9090",
                                        "published-port",
                                        "http://127.0.0.1:9090/",
                                        true,
                                        "http"));
                    } else {
                        assertThat(container.endpoints()).hasSize(2).allMatch(endpoint -> !endpoint.selected());
                    }
                });
        assertThat(stateFile()).isEqualTo(before);
        assertThat(before).doesNotContain("\"selected\"", "\"endpoints\"", "http://127.0.0.1");
    }

    private String stateFile() throws Exception {
        var file = porthole.app().execInContainer("cat", "/app/data/state.json");
        assertThat(file.getExitCode()).isZero();
        return file.getStdout();
    }
}
