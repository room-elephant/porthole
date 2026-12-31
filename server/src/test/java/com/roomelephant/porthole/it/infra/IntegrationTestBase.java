package com.roomelephant.porthole.it.infra;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.github.tomakehurst.wiremock.stubbing.ServeEvent;
import com.github.tomakehurst.wiremock.stubbing.StubMapping;
import com.roomelephant.porthole.versions.VersionInfo;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.*;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicReference;
import org.jetbrains.annotations.NotNull;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestClient;
import org.testcontainers.DockerClientFactory;

/**
 * Each test owns its app and registry so background checks cannot cross stub lifetimes. Tests that need neither their
 * own settings nor registry stubs share one app through {@link SharedPortholeTestBase}.
 */
public abstract class IntegrationTestBase {
    private WireMockServer wireMockServer;
    protected PortholeContainer porthole;
    private Set<UUID> inventoryDefaults = Set.of();
    // Tests check 4xx responses themselves.
    private final RestClient http = PortholeClient.builder()
            .defaultStatusHandler(HttpStatusCode::is4xxClientError, (_, _) -> {})
            .build();

    @BeforeEach
    protected void setUpApplication() {
        wireMockServer = new WireMockServer(registryConfiguration());
        wireMockServer.start();
        inventoryDefaults = stubInventoryDefaults(wireMockServer);
        porthole = new PortholeContainer(wireMockServer.port());
    }

    /**
     * Docker inventory includes unrelated host containers. Explicit low-priority defaults model unavailable metadata for
     * those repositories; test-specific stubs override them.
     */
    static Set<UUID> stubInventoryDefaults(WireMockServer registry) {
        return Set.of(
                registry.stubFor(get(urlPathMatching("/(auth|ghcr/token)"))
                                .atPriority(100)
                                .willReturn(okJson("{\"token\":\"inventory-token\"}")))
                        .getId(),
                registry.stubFor(get(urlPathMatching("/(ghcr/)?v2/.+/tags/list"))
                                .atPriority(100)
                                .willReturn(aResponse().withStatus(404)))
                        .getId(),
                registry.stubFor(get(urlPathMatching("/(v2|ghcr/v2)/.+/(manifests|blobs)/.+"))
                                .atPriority(100)
                                .willReturn(aResponse().withStatus(404)))
                        .getId(),
                registry.stubFor(head(urlPathMatching("/github/.+/releases/tag/.+"))
                                .atPriority(100)
                                .willReturn(aResponse().withStatus(404)))
                        .getId(),
                registry.stubFor(head(urlPathMatching("/(v2|ghcr/v2)/.+/manifests/.+"))
                                .atPriority(100)
                                .willReturn(aResponse().withStatus(404)))
                        .getId());
    }

    void useApplication(WireMockServer registry, PortholeContainer application) {
        wireMockServer = registry;
        porthole = application;
    }

    List<String> unmatchedRequests() {
        return wireMockServer.getAllServeEvents().stream()
                .filter(e -> !e.getWasMatched())
                .map(e -> e.getRequest().getMethod() + " " + e.getRequest().getUrl())
                .toList();
    }

    protected WireMockConfiguration registryConfiguration() {
        return WireMockConfiguration.options().dynamicPort();
    }

    protected void startPorthole() {
        if (!porthole.isRunning()) porthole.start();
    }

    protected void stopPorthole() {
        if (porthole == null || !porthole.isRunning()) return;
        try {
            Files.writeString(Path.of("target/porthole-" + getClass().getSimpleName() + ".log"), porthole.getLogs());
        } catch (Exception _) {
            // Log collection is best effort; cleanup must still stop the application.
        }
        porthole.stop();
    }

    @AfterEach
    protected void tearDown() {
        try {
            stopPorthole();
            List<ServeEvent> events = wireMockServer.getAllServeEvents();
            assertThat(unmatchedRequests()).as("Unmatched registry requests").isEmpty();
            List<StubMapping> unused = wireMockServer.listAllStubMappings().getMappings().stream()
                    .filter(stub -> !inventoryDefaults.contains(stub.getId()))
                    .filter(stub -> events.stream()
                            .noneMatch(event -> event.getStubMapping() != null
                                    && event.getStubMapping().getId().equals(stub.getId())))
                    .toList();
            assertThat(unused).as("Unused test-specific registry stubs").isEmpty();
        } finally {
            wireMockServer.stop();
        }
    }

    protected @NotNull WireMockServer wireMockClient() {
        return wireMockServer;
    }

    protected @NotNull ResponseEntity<String> fetch(String url) {
        return fetch(url, String.class);
    }

    protected <T> @NotNull ResponseEntity<T> fetch(String url, Class<T> responseType) {
        startPorthole();
        return http.get().uri(porthole.baseUrl() + url).retrieve().toEntity(responseType);
    }

    /** The whole dashboard, unfiltered. */
    protected DashboardView dashboard() {
        ResponseEntity<String> response = fetch(DashboardView.PATH);
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        return DashboardView.parse(Objects.requireNonNull(response.getBody()));
    }

    /** Looks a container up by its Docker ID, which the dashboard doesn't expose, through its name. */
    protected VersionInfo fetchCachedVersion(String containerId) {
        // Container startup has its own readiness timeout; this budget is for resolution only.
        startPorthole();
        String name = DockerClientFactory.instance()
                .client()
                .inspectContainerCmd(containerId)
                .exec()
                .getName()
                .substring(1);
        var result = new AtomicReference<VersionInfo>();
        await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> {
            VersionInfo version = dashboard().containers().stream()
                    .filter(c -> c.name().equals(name))
                    .findFirst()
                    .orElseThrow()
                    .version();
            assertThat(version).isNotNull();
            result.set(version);
        });
        return result.get();
    }
}
