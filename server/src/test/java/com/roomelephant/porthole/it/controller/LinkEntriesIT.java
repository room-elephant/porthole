package com.roomelephant.porthole.it.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.roomelephant.porthole.it.infra.FakeDockerPorthole;
import com.roomelephant.porthole.it.infra.NoNewHints;
import com.roomelephant.porthole.it.infra.PortholeClient;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.*;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class LinkEntriesIT {
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3};
    private static final String ROUTER = "{\"name\":\"Router\",\"url\":\"http://192.168.50.1/\",\"stack\":\"base\"}";
    private static final MediaType MERGE_PATCH = MediaType.parseMediaType("application/merge-patch+json");

    private static FakeDockerPorthole shared;

    /** The shared app, unless the test starts its own. */
    private FakeDockerPorthole porthole;

    private final RestClient http = PortholeClient.create();
    private final JsonMapper mapper = JsonMapper.builder().build();

    @BeforeAll
    static void startSharedApp() {
        shared = new FakeDockerPorthole("[]", "walker");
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
    void removeLinks() {
        if (porthole != shared) porthole.close();
        porthole = shared;
        for (JsonNode link : links()) delete(link.path("id").asString());
    }

    private String url(String path) {
        return porthole.url() + path;
    }

    private ResponseEntity<String> post(String path, Object body, MediaType type) {
        return http.post()
                .uri(url(path))
                .contentType(type)
                .body(body)
                .retrieve()
                .toEntity(String.class);
    }

    /** The link entries, in the shape the old links list had. */
    private JsonNode links() {
        var links = mapper.createArrayNode();
        for (JsonNode entry : mapper.readTree(
                        http.get().uri(url("/api/dashboard")).retrieve().body(String.class))
                .path("entries")) {
            if (!entry.path("kind").asString().equals("link")) continue;
            var link = links.addObject();
            link.put("id", entry.path("id").asString());
            link.put("name", entry.path("name").asString());
            link.put("url", entry.path("endpoints").get(0).path("url").asString());
            link.set("stack", entry.path("stack"));
            link.set("iconUrl", entry.path("icon").path("url"));
        }
        return links;
    }

    private String create() {
        var response = post("/api/entries", ROUTER, MediaType.APPLICATION_JSON);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return mapper.readTree(response.getBody()).path("id").asString();
    }

    private ResponseEntity<String> patch(String id, String patch) {
        return http.patch()
                .uri(url("/api/entries/" + id))
                .contentType(MERGE_PATCH)
                .body(patch)
                .retrieve()
                .toEntity(String.class);
    }

    private void delete(String id) {
        http.delete().uri(url("/api/entries/" + id)).retrieve().toBodilessEntity();
    }

    private String upload() {
        var response = post("/api/icons", PNG, MediaType.IMAGE_PNG);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return mapper.readTree(response.getBody()).path("id").asString();
    }

    @Test
    void createListUpdateDelete() {
        assertThat(links()).isEmpty();

        String id = create();
        assertThat(id).matches("link:[0-9a-f]{32}");
        JsonNode created = links().get(0);
        assertThat(created.path("id").asString()).isEqualTo(id);
        assertThat(created.path("name").asString()).isEqualTo("Router");
        assertThat(created.path("url").asString()).isEqualTo("http://192.168.50.1/");
        assertThat(created.path("stack").asString()).isEqualTo("base");
        assertThat(created.path("iconUrl").isNull()).isTrue();

        var updated = patch(id, "{\"name\":\"Gateway\",\"endpoint\":{\"url\":\"https://gw/\"},\"stack\":null}");
        assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(updated.getBody()).contains("\"name\":\"Gateway\"");
        assertThat(links().get(0).path("name").asString()).isEqualTo("Gateway");
        assertThat(links().get(0).path("url").asString()).isEqualTo("https://gw/");
        assertThat(links().get(0).path("stack").isNull()).isTrue();

        delete(id);
        assertThat(links()).isEmpty();
    }

    @Test
    void createWithIconInOneRequest() {
        String icon = upload();
        String request = "{\"name\":\"NAS\",\"url\":\"http://nas/\",\"icon\":{\"upload\":\"" + icon + "\"}}";

        post("/api/entries", request, MediaType.APPLICATION_JSON);

        assertThat(links().get(0).path("iconUrl").asString()).isEqualTo("/api/icons/" + icon);
    }

    @Test
    void rejectsJavascriptUrl() {
        String request = "{\"name\":\"Bad\",\"url\":\"javascript:alert(1)\"}";

        assertThatThrownBy(() -> post("/api/entries", request, MediaType.APPLICATION_JSON))
                .isInstanceOf(HttpClientErrorException.BadRequest.class);

        assertThat(links()).isEmpty();
    }

    @Test
    void removingALinksNameOrUrlIsRejected() {
        String id = create();

        assertThatThrownBy(() -> patch(id, "{\"name\":null}")).isInstanceOf(HttpClientErrorException.BadRequest.class);
        assertThatThrownBy(() -> patch(id, "{\"endpoint\":null}"))
                .isInstanceOf(HttpClientErrorException.BadRequest.class);
        assertThat(links().get(0).path("name").asString()).isEqualTo("Router");
    }

    @Test
    void unknownLinkIs404() {
        String missing = "link:0123456789abcdef0123456789abcdef";

        assertThatThrownBy(() -> delete(missing)).isInstanceOf(HttpClientErrorException.NotFound.class);
        assertThatThrownBy(() -> patch(missing, "{\"name\":\"x\"}"))
                .isInstanceOf(HttpClientErrorException.NotFound.class);
    }

    @Test
    void containerEntriesCannotBeDeleted() {
        assertThatThrownBy(() -> delete("container:walker:app"))
                .isInstanceOfSatisfying(HttpClientErrorException.class, error -> {
                    assertThat(error.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
                    assertThat(error.getResponseHeaders().getFirst("Allow")).isEqualTo("PATCH");
                });
    }

    @Test
    void libraryAndUploadedIconsResolve() {
        String id = create();

        patch(id, "{\"icon\":{\"library\":\"router\"}}");
        assertThat(links().get(0).path("iconUrl").asString()).endsWith("/router.webp");

        String icon = upload();
        patch(id, "{\"icon\":{\"upload\":\"" + icon + "\"}}");
        String iconUrl = links().get(0).path("iconUrl").asString();
        assertThat(iconUrl).isEqualTo("/api/icons/" + icon).matches("/api/icons/[0-9a-f]{64}\\.png");
        var image = http.get().uri(url(iconUrl)).retrieve().toEntity(byte[].class);
        assertThat(image.getBody()).isEqualTo(PNG);
        assertThat(image.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_PNG);

        patch(id, "{\"icon\":null}");
        assertThat(links().get(0).path("iconUrl").isNull()).isTrue();
    }

    @Test
    @NoNewHints
    void linksServedWhileDockerUnreachable() {
        porthole = new FakeDockerPorthole("[]", "walker");
        String id = create();

        porthole.stopDocker();

        assertThat(links().get(0).path("id").asString()).isEqualTo(id);
    }

    @Test
    void linksDontAppearAsSources() {
        create();

        JsonNode inventory =
                mapper.readTree(http.get().uri(url("/api/dashboard")).retrieve().body(String.class));

        assertThat(inventory.path("sources")).hasSize(1);
        assertThat(inventory.path("sources").get(0).path("id").asString()).isEqualTo("walker");
    }
}
