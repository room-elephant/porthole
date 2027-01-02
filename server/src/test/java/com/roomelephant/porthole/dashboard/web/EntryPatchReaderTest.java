package com.roomelephant.porthole.dashboard.web;

import static com.roomelephant.porthole.entries.PatchField.absent;
import static com.roomelephant.porthole.entries.PatchField.removed;
import static com.roomelephant.porthole.entries.PatchField.set;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.roomelephant.porthole.entries.EndpointChoice;
import com.roomelephant.porthole.entries.EntryPatch;
import com.roomelephant.porthole.entries.Icon;
import com.roomelephant.porthole.entries.UpdateBadge;
import com.roomelephant.porthole.shared.UrlScheme;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class EntryPatchReaderTest {
    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final String UPLOAD = "a".repeat(64) + ".png";

    private static EntryPatch read(String json) {
        return EntryPatchReader.read(MAPPER.readTree(json));
    }

    @Test
    void absentMeansAbsent() {
        assertThat(read("{}"))
                .isEqualTo(new EntryPatch(absent(), absent(), absent(), absent(), absent(), absent(), absent()));
    }

    @Test
    void nullMeansRemoved() {
        assertThat(
                        read(
                                "{\"name\":null,\"icon\":null,\"endpoint\":null,\"stack\":null,\"hidden\":null,\"favorite\":null,\"updateBadge\":null}"))
                .isEqualTo(new EntryPatch(removed(), removed(), removed(), removed(), removed(), removed(), removed()));
    }

    @Test
    void readsNameAndStack() {
        assertThat(read("{\"name\":\"App\",\"stack\":\"base\"}"))
                .isEqualTo(new EntryPatch(set("App"), absent(), absent(), set("base"), absent(), absent(), absent()));
    }

    @Test
    void readsEveryEndpointShape() {
        assertThat(read("{\"endpoint\":{\"id\":\"traefik:https://a/\"}}").endpoint())
                .isEqualTo(set(new EndpointChoice.Discovered("traefik:https://a/")));
        assertThat(read("{\"endpoint\":{\"id\":\"published-port:9443\",\"scheme\":\"https\"}}")
                        .endpoint())
                .isEqualTo(set(new EndpointChoice.Discovered("published-port:9443", UrlScheme.HTTPS)));
        assertThat(read("{\"endpoint\":{\"url\":\"https://a.example/\"}}").endpoint())
                .isEqualTo(set(new EndpointChoice.Custom("https://a.example/")));
        assertThat(read("{\"endpoint\":\"none\"}").endpoint()).isEqualTo(set(EndpointChoice.NONE));
    }

    @Test
    void readsEveryIconShape() {
        assertThat(read("{\"icon\":{\"library\":\"coredns\"}}").icon()).isEqualTo(set(new Icon.Library("coredns")));
        assertThat(read("{\"icon\":{\"upload\":\"" + UPLOAD + "\"}}").icon()).isEqualTo(set(new Icon.Upload(UPLOAD)));
    }

    @Test
    void rejectsUnknownField() {
        assertThatThrownBy(() -> read("{\"colour\":\"red\"}"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Unknown field: colour");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "[]",
                "\"x\"",
                "{\"icon\":{\"library\":\"a\",\"upload\":\"b\"}}",
                "{\"icon\":{\"emoji\":\"x\"}}",
                "{\"icon\":\"coredns\"}",
                "{\"icon\":{\"library\":3}}",
                "{\"endpoint\":\"auto\"}",
                "{\"endpoint\":{\"id\":\"a\",\"url\":\"b\"}}",
                "{\"endpoint\":{\"source\":\"traefik\"}}",
                "{\"endpoint\":3}",
                "{\"endpoint\":{\"id\":\"published-port:1\",\"scheme\":\"HTTPS\"}}",
                "{\"endpoint\":{\"id\":\"published-port:1\",\"scheme\":null}}",
                "{\"endpoint\":{\"id\":\"published-port:1\",\"scheme\":3}}",
                "{\"endpoint\":{\"id\":\"published-port:1\",\"scheme\":\"https\",\"url\":\"http://a/\"}}",
                "{\"endpoint\":{\"id\":\"traefik:http://a/\",\"scheme\":\"https\"}}",
                "{\"endpoint\":{\"url\":\"http://a/\",\"scheme\":\"https\"}}",
                "{\"endpoint\":{\"scheme\":\"https\"}}",
                "{\"name\":3}",
                "{\"stack\":true}",
                "{\"hidden\":\"yes\"}",
                "{\"hidden\":1}",
                "{\"updateBadge\":\"major\"}",
                "{\"updateBadge\":true}",
                "{\"showUpdateBadge\":false}"
            })
    void rejectsMalformedValues(String json) {
        assertThatThrownBy(() -> read(json)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsIconWithTwoKeys() {
        assertThatThrownBy(() -> read("{\"icon\":{\"library\":\"a\",\"upload\":\"b\"}}"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("icon must be {\"library\": name} or {\"upload\": id}");
    }

    @Test
    void rejectsNumericName() {
        assertThatThrownBy(() -> read("{\"name\":3}"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("name must be a string or null");
    }

    @Test
    void readsIconForLinkCreation() {
        JsonNode icon = MAPPER.readTree("{\"library\":\"router\"}");

        assertThat(EntryPatchReader.icon(icon)).isEqualTo(new Icon.Library("router"));
    }

    @Test
    void readsHidden() {
        assertThat(read("{\"hidden\":true}").hidden()).isEqualTo(set(true));
        assertThat(read("{\"hidden\":false}").hidden()).isEqualTo(set(false));
    }

    @Test
    void readsFavorite() {
        assertThat(read("{\"favorite\":true}").favorite()).isEqualTo(set(true));
        assertThat(read("{\"favorite\":false}").favorite()).isEqualTo(set(false));
        assertThat(read("{\"favorite\":null}").favorite()).isEqualTo(removed());
    }

    @Test
    void readsUpdateBadge() {
        assertThat(read("{\"updateBadge\":\"all\"}").updateBadge()).isEqualTo(set(UpdateBadge.ALL));
        assertThat(read("{\"updateBadge\":\"minor\"}").updateBadge()).isEqualTo(set(UpdateBadge.MINOR));
        assertThat(read("{\"updateBadge\":\"none\"}").updateBadge()).isEqualTo(set(UpdateBadge.NONE));
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"major\"", "true"})
    void namesTheUpdateBadgeChoices(String value) {
        assertThatThrownBy(() -> read("{\"updateBadge\":" + value + "}"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("updateBadge must be \"all\", \"minor\", \"none\" or null");
    }

    @Test
    void namesTheBooleanFieldThatIsWrong() {
        assertThatThrownBy(() -> read("{\"hidden\":1}"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("hidden must be true, false or null");
        assertThatThrownBy(() -> read("{\"favorite\":\"yes\"}"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("favorite must be true, false or null");
    }
}
