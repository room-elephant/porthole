package com.roomelephant.porthole.it.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.roomelephant.porthole.it.infra.FakeDockerPorthole;
import com.roomelephant.porthole.it.infra.PortholeClient;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Browsers learn about dashboard changes from GET /api/events and start version checks with a POST. */
class LiveUpdatesIT {
    private static final String ROUTER = "{\"name\":\"Router\",\"url\":\"http://192.168.50.1/\"}";

    private static FakeDockerPorthole porthole;

    private Thread reader;
    private final BlockingQueue<String> lines = new LinkedBlockingQueue<>();
    private final RestClient http = PortholeClient.create();
    private final JsonMapper mapper = JsonMapper.builder().build();

    @BeforeAll
    static void startApp() {
        porthole = new FakeDockerPorthole("[]", "walker");
    }

    @AfterAll
    static void stopApp() {
        if (porthole != null) porthole.close();
    }

    @AfterEach
    void stopReader() {
        if (reader != null) reader.interrupt();
    }

    private String url(String path) {
        return porthole.url() + path;
    }

    private JsonNode dashboard() {
        return mapper.readTree(http.get().uri(url("/api/dashboard")).retrieve().body(String.class));
    }

    /** Opens the stream and copies its lines to {@link #lines} on a background thread. */
    private void listen() throws Exception {
        HttpClient client = HttpClient.newHttpClient();
        HttpRequest request = HttpRequest.newBuilder(URI.create(url("/api/events")))
                .header("Accept", "text/event-stream")
                .build();
        HttpResponse<Stream<String>> response = client.send(request, HttpResponse.BodyHandlers.ofLines());
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.headers().firstValue("Content-Type"))
                .hasValueSatisfying(type -> assertThat(type).startsWith("text/event-stream"));
        reader = Thread.ofVirtual().start(() -> {
            try {
                response.body().forEach(lines::add);
            } catch (java.io.UncheckedIOException _) {
                // The test ended and interrupted the read.
            }
        });
    }

    /**
     * The revision of the first {@code changed} event after {@code after} within the timeout. A stream can repeat a
     * revision: a change made just before it opened is counted in its first event and delivered again once coalesced.
     */
    private long revisionAfter(long after, Duration timeout) throws InterruptedException {
        long deadline = System.nanoTime() + timeout.toNanos();
        while (true) {
            long revision = nextRevision(Duration.ofNanos(deadline - System.nanoTime()));
            if (revision > after) return revision;
        }
    }

    /** The revision of the next {@code changed} event within the timeout. */
    private long nextRevision(Duration timeout) throws InterruptedException {
        long deadline = System.nanoTime() + timeout.toNanos();
        boolean changed = false;
        while (true) {
            String line = lines.poll(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
            assertThat(line).as("an event before the timeout").isNotNull();
            if (line.equals("event:changed")) changed = true;
            else if (changed && line.startsWith("data:"))
                return mapper.readTree(line.substring("data:".length()))
                        .path("revision")
                        .asLong();
        }
    }

    @Test
    void signalsEachSavedChange() throws Exception {
        listen();
        long opened = nextRevision(Duration.ofSeconds(5));
        await().atMost(Duration.ofSeconds(5)).until(() -> lines.contains("retry:5000"));

        assertThat(http.post()
                        .uri(url("/api/entries"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(ROUTER)
                        .retrieve()
                        .toBodilessEntity()
                        .getStatusCode())
                .isEqualTo(HttpStatus.CREATED);

        long changed = revisionAfter(opened, Duration.ofSeconds(5));
        assertThat(dashboard().path("revision").asLong()).isGreaterThanOrEqualTo(changed);
    }

    /** The only test here that may start a manual check: it expects that none has completed yet. */
    @Test
    void versionChecksRunInTheBackground() {
        assertThat(dashboard().path("versionChecks").path("lastCompletedAt").isNull())
                .isTrue();

        assertThat(http.post()
                        .uri(url("/api/version-checks"))
                        .retrieve()
                        .toBodilessEntity()
                        .getStatusCode())
                .isEqualTo(HttpStatus.ACCEPTED);

        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> {
            JsonNode checks = dashboard().path("versionChecks");
            assertThat(checks.path("running").isBoolean()).isTrue();
            assertThat(checks.path("running").asBoolean()).isFalse();
            assertThat(checks.path("lastCompletedAt").isString()).isTrue();
        });
    }
}
