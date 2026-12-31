package com.roomelephant.porthole.it.controller;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.github.tomakehurst.wiremock.extension.Parameters;
import com.github.tomakehurst.wiremock.extension.ServeEventListener;
import com.github.tomakehurst.wiremock.stubbing.ServeEvent;
import com.roomelephant.porthole.it.infra.DashboardView.ContainerView;
import com.roomelephant.porthole.it.infra.IntegrationTestBase;
import com.roomelephant.porthole.it.infra.NoNewHints;
import com.roomelephant.porthole.it.infra.PortholeClient;
import com.roomelephant.porthole.versions.UpdateKind;
import com.roomelephant.porthole.versions.VersionInfos;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.*;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;

@NoNewHints
class AsyncVersionRefreshIT extends IntegrationTestBase {
    private static final String TAGS = "/v2/library/busybox/tags/list?n=1000";
    private final CountDownLatch entered = new CountDownLatch(1);
    private final CountDownLatch release = new CountDownLatch(1);
    private final CountDownLatch completed = new CountDownLatch(1);
    private volatile boolean block;
    private GenericContainer<?> fixture;

    @Override
    protected WireMockConfiguration registryConfiguration() {
        return super.registryConfiguration().extensions(new ServeEventListener() {
            @Override
            public String getName() {
                return "version-check-gate";
            }

            @Override
            public void afterMatch(ServeEvent event, Parameters parameters) {
                if (!event.getRequest().getUrl().equals(TAGS)) return;
                entered.countDown();
                if (block) {
                    try {
                        if (!release.await(30, TimeUnit.SECONDS))
                            throw new IllegalStateException("Test did not release registry response");
                    } catch (InterruptedException _) {
                        Thread.currentThread().interrupt();
                    }
                }
            }

            @Override
            public void afterComplete(ServeEvent event, Parameters parameters) {
                if (event.getRequest().getUrl().equals(TAGS)) completed.countDown();
            }
        });
    }

    @BeforeEach
    void createFixture() {
        fixture = new GenericContainer<>("docker.io/library/busybox:1.36.1")
                .withCommand("sh", "-c", "echo ready; sleep 3600")
                .waitingFor(Wait.forLogMessage(".*ready.*", 1));
        fixture.start();
        wireMockClient().stubFor(get(urlEqualTo(TAGS)).willReturn(okJson("{\"tags\":[\"2.0.0\"]}")));
    }

    @AfterEach
    void stopFixture() {
        release.countDown();
        stopPorthole();
        fixture.stop();
    }

    @Test
    void bootChecksVersionsBeforeAnyContainerRequest() throws Exception {
        startPorthole();
        assertThat(completed.await(20, TimeUnit.SECONDS)).isTrue();
        assertThat(VersionInfos.only(fetchCachedVersion(fixture.getContainerId()))
                        .version())
                .isEqualTo("2.0.0");
    }

    @Test
    void listingReturnsWhileRegistryCheckIsBlocked() throws Exception {
        block = true;
        porthole.withEnv("PORTHOLE_REGISTRY_TIMEOUT_READ", "30s");
        startPorthole();
        try {
            assertThat(entered.await(20, TimeUnit.SECONDS)).isTrue();
            var response = postVersionCheck();
            assertThat(response.getStatusCode()).isEqualTo(org.springframework.http.HttpStatus.ACCEPTED);
            ContainerView container = listedFixture();
            assertThat(container.version()).isNull();
            assertThat(completed.getCount()).isEqualTo(1);
        } finally {
            release.countDown();
        }
        assertThat(VersionInfos.only(fetchCachedVersion(fixture.getContainerId()))
                        .kind())
                .isEqualTo(UpdateKind.NEW_MAJOR_VERSION);
    }

    @Test
    void manualRefreshBypassesIntervalAndRegistryCache() {
        porthole.withEnv("PORTHOLE_VERSIONS_REFRESHINTERVAL", "1h")
                .withEnv("PORTHOLE_REGISTRY_CACHE_TTL", "1h")
                .withEnv("PORTHOLE_REGISTRY_CACHE_VERSIONMAXSIZE", "1000");
        assertThat(VersionInfos.only(fetchCachedVersion(fixture.getContainerId()))
                        .version())
                .isEqualTo("2.0.0");
        wireMockClient().stubFor(get(urlEqualTo(TAGS)).atPriority(1).willReturn(okJson("{\"tags\":[\"3.0.0\"]}")));
        var response = postVersionCheck();
        assertThat(response.getStatusCode()).isEqualTo(org.springframework.http.HttpStatus.ACCEPTED);
        await().atMost(Duration.ofSeconds(10))
                .untilAsserted(() -> assertThat(
                                VersionInfos.only(listedFixture().version()).version())
                        .isEqualTo("3.0.0"));
    }

    @Test
    void configuredScheduleRefreshesAndKeepsSuccessDuringRegistryOutage() {
        porthole.withEnv("PORTHOLE_VERSIONS_REFRESHINTERVAL", "250ms");
        assertThat(VersionInfos.only(fetchCachedVersion(fixture.getContainerId()))
                        .version())
                .isEqualTo("2.0.0");
        var newer = wireMockClient()
                .stubFor(get(urlEqualTo(TAGS)).atPriority(1).willReturn(okJson("{\"tags\":[\"3.0.0\"]}")));
        await().atMost(Duration.ofSeconds(10))
                .untilAsserted(() -> assertThat(
                                VersionInfos.only(listedFixture().version()).version())
                        .isEqualTo("3.0.0"));
        wireMockClient().removeStub(newer);
        var failed =
                wireMockClient().stubFor(get(urlEqualTo(TAGS)).atPriority(1).willReturn(serverError()));
        await().atMost(Duration.ofSeconds(10))
                .untilAsserted(() -> assertThat(wireMockClient().getAllServeEvents().stream()
                                .anyMatch(e -> e.getStubMapping() != null
                                        && e.getStubMapping().getId().equals(failed.getId())))
                        .isTrue());
        assertThat(VersionInfos.only(listedFixture().version()).version()).isEqualTo("3.0.0");
        assertThat(VersionInfos.only(listedFixture().version()).kind()).isEqualTo(UpdateKind.NEW_MAJOR_VERSION);
    }

    private ContainerView listedFixture() {
        String name = fixture.getContainerInfo().getName().substring(1);
        return dashboard().containers().stream()
                .filter(c -> c.name().equals(name))
                .findFirst()
                .orElseThrow();
    }

    private org.springframework.http.ResponseEntity<Void> postVersionCheck() {
        return PortholeClient.create()
                .post()
                .uri(porthole.baseUrl() + "/api/version-checks")
                .retrieve()
                .toBodilessEntity();
    }
}
