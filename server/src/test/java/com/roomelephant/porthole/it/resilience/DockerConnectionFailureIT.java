package com.roomelephant.porthole.it.resilience;

import static org.assertj.core.api.Assertions.assertThat;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.roomelephant.porthole.it.infra.PortholeContainer;
import java.net.StandardProtocolFamily;
import java.net.UnixDomainSocketAddress;
import java.nio.channels.SocketChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestTemplate;
import org.testcontainers.containers.BindMode;
import org.testcontainers.containers.GenericContainer;

class DockerConnectionFailureIT {

    private static final WireMockServer wireMockServer;

    static {
        wireMockServer = new WireMockServer(WireMockConfiguration.options().dynamicPort());
        wireMockServer.start();
    }

    @AfterAll
    static void stopWireMock() {
        wireMockServer.stop();
    }

    private static GenericContainer<?> porthole;
    private static String portholeBaseUrl;
    private RestTemplate restTemplate;

    @BeforeEach
    void setup() {
        restTemplate = new RestTemplate();
        restTemplate.setErrorHandler(response -> false);
    }

    private static void start(GenericContainer<?> app) {
        porthole = app;
        porthole.start();
        portholeBaseUrl = "http://localhost:" + porthole.getMappedPort(PortholeContainer.PORTHOLE_PORT);
    }

    private static void stopPorthole() {
        if (porthole != null) porthole.stop();
        porthole = null;
        portholeBaseUrl = null;
    }

    @Nested
    class WhenSocketMissing {

        @BeforeAll
        static void startBrokenPorthole() {
            start(PortholeContainer.withCustomSocket("/tmp/missing-docker.sock", wireMockServer.port()));
        }

        @AfterAll
        static void stopBrokenPorthole() {
            stopPorthole();
        }

        @Test
        void shouldStayHealthyAndReportSourceDownWhenSocketMissing() {
            assertPortholeHealthyWithSourceDown();
        }

        @Test
        void shouldReturnSourceDownWhenSocketMissingOnContainers() {
            ResponseEntity<String> response =
                    restTemplate.getForEntity(portholeBaseUrl + "/api/dashboard", String.class);

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(response.getBody()).contains("\"status\":\"DOWN\"", "\"entries\":[]");
        }
    }

    @Nested
    class WhenPermissionDenied {

        private static Path lockedSocketDir;

        @BeforeAll
        static void startBrokenPorthole() throws Exception {
            lockedSocketDir = Files.createTempDirectory(Path.of("/tmp"), "locked-docker");
            Path lockedFile = lockedSocketDir.resolve("locked.sock");
            Files.createFile(lockedFile);
            Files.setPosixFilePermissions(lockedFile, Set.of());

            start(PortholeContainer.withCustomSocket("/docker-sockets/locked.sock", wireMockServer.port())
                    .withFileSystemBind(lockedSocketDir.toString(), "/docker-sockets", BindMode.READ_WRITE));
        }

        @AfterAll
        static void deleteLocked() throws Exception {
            stopPorthole();
            if (lockedSocketDir != null) {
                Files.deleteIfExists(lockedSocketDir.resolve("locked.sock"));
                Files.deleteIfExists(lockedSocketDir);
                lockedSocketDir = null;
            }
        }

        @Test
        void shouldStayHealthyAndReportSourceDownWhenPermissionDenied() {
            assertPortholeHealthyWithSourceDown();
        }

        @Test
        void shouldReturnSourceDownWhenPermissionDeniedOnContainers() {
            ResponseEntity<String> response =
                    restTemplate.getForEntity(portholeBaseUrl + "/api/dashboard", String.class);

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(response.getBody()).contains("\"status\":\"DOWN\"", "\"entries\":[]");
        }
    }

    @Nested
    class WhenConnectionRefused {

        private static Path socketDir;
        // Kept open intentionally: a bound-but-not-listening client socket gives ECONNREFUSED on connect.
        // Closing it would unlink the socket file, losing the scenario entirely.
        private static SocketChannel orphanChannel;

        @BeforeAll
        static void startBrokenPorthole() throws Exception {
            socketDir = Files.createTempDirectory(Path.of("/tmp"), "orphan-docker");
            Path socketPath = socketDir.resolve("orphan.sock");

            orphanChannel = SocketChannel.open(StandardProtocolFamily.UNIX);
            orphanChannel.bind(UnixDomainSocketAddress.of(socketPath));

            start(PortholeContainer.withCustomSocket("/docker-sockets/orphan.sock", wireMockServer.port())
                    .withFileSystemBind(socketDir.toString(), "/docker-sockets", BindMode.READ_WRITE));
        }

        @AfterAll
        static void deleteOrphanSocket() throws Exception {
            stopPorthole();
            if (orphanChannel != null) {
                orphanChannel.close();
                orphanChannel = null;
            }
            if (socketDir != null) {
                Files.deleteIfExists(socketDir.resolve("orphan.sock"));
                Files.deleteIfExists(socketDir);
                socketDir = null;
            }
        }

        @Test
        void shouldStayHealthyAndReportSourceDownWhenConnectionRefused() {
            assertPortholeHealthyWithSourceDown();
        }

        @Test
        void shouldReturnSourceDownWhenConnectionRefusedOnContainers() {
            ResponseEntity<String> response =
                    restTemplate.getForEntity(portholeBaseUrl + "/api/dashboard", String.class);

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(response.getBody()).contains("\"status\":\"DOWN\"", "\"entries\":[]");
        }
    }

    private void assertPortholeHealthyWithSourceDown() {
        ResponseEntity<String> health = restTemplate.getForEntity(portholeBaseUrl + "/actuator/health", String.class);
        assertThat(health.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(new tools.jackson.databind.json.JsonMapper()
                        .readTree(health.getBody())
                        .path("status")
                        .asText())
                .isEqualTo("UP");
        ResponseEntity<String> sources = restTemplate.getForEntity(portholeBaseUrl + "/api/sources", String.class);
        assertThat(sources.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(sources.getBody()).contains("\"id\":\"local\"", "\"status\":\"DOWN\"");
    }
}
