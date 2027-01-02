package com.roomelephant.porthole.entries.store;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.roomelephant.porthole.entries.EndpointChoice;
import com.roomelephant.porthole.entries.EndpointChoice.Custom;
import com.roomelephant.porthole.entries.EndpointChoice.Discovered;
import com.roomelephant.porthole.entries.EntryRecord;
import com.roomelephant.porthole.entries.EntryRef.ContainerRef;
import com.roomelephant.porthole.entries.EntryRef.LinkRef;
import com.roomelephant.porthole.entries.EntryState;
import com.roomelephant.porthole.entries.Icon.Library;
import com.roomelephant.porthole.entries.Icon.Upload;
import com.roomelephant.porthole.entries.UpdateBadge;
import com.roomelephant.porthole.shared.UrlScheme;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.assertj.core.api.AbstractThrowableAssert;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

class JsonStateStoreTest {
    private static final LinkRef ROUTER = new LinkRef("3f2a9c1e5b7d4e8a9c217d4e5f6a8b90");
    private static final String UPLOAD = "c".repeat(64) + ".png";

    @TempDir
    Path directory;

    private Path file() {
        return directory.resolve("state.json");
    }

    private JsonStateStore store() {
        return new JsonStateStore(file(), JsonMapper.builder().build());
    }

    private AbstractThrowableAssert<?, ? extends Throwable> assertLoadFails() {
        JsonStateStore store = store();
        return assertThatThrownBy(store::load).isInstanceOf(IllegalStateException.class);
    }

    private void write(String json) throws IOException {
        Files.writeString(file(), json);
    }

    @Test
    void missingFileLoadsEmpty() {
        assertThat(store().load()).isEqualTo(EntryState.EMPTY);
    }

    @Test
    void savesThenLoadsEveryFieldShape() {
        EntryState state = EntryState.EMPTY
                .with(new EntryRecord(
                        new ContainerRef("walker", "app"),
                        "App",
                        new Library("coredns"),
                        new Discovered("traefik:https://app/"),
                        null,
                        false,
                        false,
                        UpdateBadge.ALL))
                .with(new EntryRecord(
                        new ContainerRef("walker", "db"),
                        null,
                        null,
                        EndpointChoice.NONE,
                        null,
                        false,
                        false,
                        UpdateBadge.ALL))
                .with(new EntryRecord(
                        new ContainerRef("mike", "web"),
                        null,
                        null,
                        new Custom("https://web.example/"),
                        null,
                        false,
                        false,
                        UpdateBadge.ALL))
                .with(new EntryRecord(
                        ROUTER,
                        "Router",
                        new Upload(UPLOAD),
                        new Custom("http://192.168.50.1/"),
                        "base",
                        false,
                        false,
                        UpdateBadge.ALL));

        store().save(state);

        assertThat(store().load()).isEqualTo(state);
    }

    @Test
    void omitsNullFields() throws IOException {
        store().save(EntryState.EMPTY.with(new EntryRecord(
                ROUTER, "Router", null, new Custom("http://192.168.50.1/"), null, false, false, UpdateBadge.ALL)));

        String text = Files.readString(file());
        assertThat(text)
                .doesNotContain("\"icon\"", "\"stack\"", "null")
                .contains("\"endpoint\":{\"url\":\"http://192.168.50.1/\"}");
    }

    @Test
    void writesTheSchemaVersion() throws IOException {
        store().save(EntryState.EMPTY);

        assertThat(Files.readString(file())).isEqualTo("{\"schemaVersion\":3,\"entries\":[]}");
    }

    @Test
    void writesNoneEndpointAsString() throws IOException {
        store().save(EntryState.EMPTY.with(new EntryRecord(
                new ContainerRef("walker", "db"),
                null,
                null,
                EndpointChoice.NONE,
                null,
                false,
                false,
                UpdateBadge.ALL)));

        assertThat(Files.readString(file())).contains("\"endpoint\":\"none\"");
    }

    @Test
    void keepsTheSchemeOfAPublishedPort() throws IOException {
        EntryState state = EntryState.EMPTY.with(portainer(new Discovered("published-port:9443", UrlScheme.HTTPS)));

        store().save(state);

        assertThat(Files.readString(file()))
                .contains("\"endpoint\":{\"id\":\"published-port:9443\",\"scheme\":\"https\"}");
        assertThat(store().load()).isEqualTo(state);
    }

    @Test
    void leavesOutAMissingScheme() throws IOException {
        store().save(EntryState.EMPTY.with(portainer(new Discovered("published-port:9443"))));

        assertThat(Files.readString(file())).contains("\"endpoint\":{\"id\":\"published-port:9443\"}");
    }

    private static EntryRecord portainer(EndpointChoice choice) {
        return new EntryRecord(
                new ContainerRef("walker", "portainer"), null, null, choice, null, false, false, UpdateBadge.ALL);
    }

    @Test
    void failsOnSchemaVersionAboveBuild() throws IOException {
        write("{\"schemaVersion\":4,\"entries\":[]}");

        assertLoadFails().hasMessageContaining("schemaVersion 4");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            missing schemaVersion       | {"entries":[]}
            unsupported schemaVersion 0 | {"schemaVersion":0,"entries":[]}
            missing entries array       | {"schemaVersion":1}
            Unexpected end-of-input     | {"schemaVersion":1,
            expected a JSON object      | ''
            expected a JSON object      | []
            invalid entry id thing:x    | {"schemaVersion":1,"entries":[{"id":"thing:x","name":"x"}]}
            unknown endpoint kind foo   | {"schemaVersion":1,"entries":[{"id":"container:walker:a","endpoint":{"foo":"x"}}]}
            scheme must be http or https | {"schemaVersion":1,"entries":[{"id":"container:walker:a","endpoint":{"id":"published-port:1","scheme":"ftp"}}]}
            only for published ports    | {"schemaVersion":1,"entries":[{"id":"container:walker:a","endpoint":{"id":"traefik:http://a/","scheme":"https"}}]}
            unknown icon kind emoji     | {"schemaVersion":1,"entries":[{"id":"container:walker:a","icon":{"emoji":"x"}}]}
            name must be a string       | {"schemaVersion":1,"entries":[{"id":"container:walker:a","name":3}]}
            """)
    void failsOnAnInvalidFile(String reason, String contents) throws IOException {
        write(contents);

        assertLoadFails().hasMessageContaining(reason);
    }

    @Test
    void failsOnInvalidRecord() throws IOException {
        write("{\"schemaVersion\":1,\"entries\":[{\"id\":\"" + ROUTER.id()
                + "\",\"endpoint\":{\"url\":\"http://x/\"}}]}");

        assertLoadFails().hasMessageContaining("A link needs a name");
    }

    @Test
    void failsOnDuplicateIds() throws IOException {
        write("{\"schemaVersion\":1,\"entries\":[{\"id\":\"container:walker:a\",\"name\":\"x\"},"
                + "{\"id\":\"container:walker:a\",\"name\":\"y\"}]}");

        assertLoadFails().hasMessageContaining("Duplicate entry id");
    }

    @Test
    void loadsContainerEntriesForAnySourceId() throws IOException {
        write("{\"schemaVersion\":1,\"entries\":[{\"id\":\"container:gone:app\",\"name\":\"App\"}]}");

        assertThat(store().load().find(new ContainerRef("gone", "app")))
                .map(EntryRecord::name)
                .contains("App");
    }

    @Test
    void saveReplacesFileAtomically() throws IOException {
        store().save(EntryState.EMPTY);
        store().save(EntryState.EMPTY.with(new EntryRecord(
                new ContainerRef("walker", "a"), "A", null, null, null, false, false, UpdateBadge.ALL)));

        try (Stream<Path> files = Files.list(directory)) {
            assertThat(files.map(path -> path.getFileName().toString())).containsExactly("state.json");
        }
    }

    @Test
    void saveCreatesMissingDirectory() {
        JsonStateStore nested = new JsonStateStore(
                directory.resolve("nested/state.json"), JsonMapper.builder().build());

        nested.save(EntryState.EMPTY);

        assertThat(directory.resolve("nested/state.json")).exists();
    }

    @Test
    void saveFailureThrowsWithoutPath() throws IOException {
        Path blocker = directory.resolve("blocker");
        Files.writeString(blocker, "not a directory");
        JsonStateStore broken = new JsonStateStore(
                blocker.resolve("state.json"), JsonMapper.builder().build());

        assertThatThrownBy(() -> broken.save(EntryState.EMPTY))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Failed to save entries");
    }

    @Test
    void savesThenLoadsAHiddenContainer() {
        EntryState state = EntryState.EMPTY.with(new EntryRecord(
                new ContainerRef("walker", "db"), null, null, null, null, true, false, UpdateBadge.ALL));

        store().save(state);

        assertThat(store().load()).isEqualTo(state);
    }

    @Test
    void writesHiddenOnlyWhenSet() throws IOException {
        store().save(EntryState.EMPTY.with(new EntryRecord(
                new ContainerRef("walker", "db"), "Db", null, null, null, false, false, UpdateBadge.ALL)));

        assertThat(Files.readString(file())).doesNotContain("hidden");
        assertThat(store().load().entries()).extracting(EntryRecord::hidden).containsExactly(false);
    }

    @Test
    void failsOnHiddenThatIsNotABoolean() throws IOException {
        write("{\"schemaVersion\":1,\"entries\":[{\"id\":\"container:walker:db\",\"hidden\":\"yes\"}]}");

        assertLoadFails().hasMessageContaining("hidden must be a boolean");
    }

    @Test
    void savesThenLoadsFavorites() {
        EntryState state = EntryState.EMPTY
                .with(new EntryRecord(
                        new ContainerRef("walker", "db"), null, null, null, null, false, true, UpdateBadge.ALL))
                .with(new EntryRecord(
                        ROUTER,
                        "Router",
                        null,
                        new Custom("http://192.168.50.1/"),
                        null,
                        false,
                        true,
                        UpdateBadge.ALL));

        store().save(state);

        assertThat(store().load()).isEqualTo(state);
    }

    @Test
    void writesFavoriteOnlyWhenSet() throws IOException {
        store().save(EntryState.EMPTY.with(new EntryRecord(
                new ContainerRef("walker", "db"), "Db", null, null, null, false, false, UpdateBadge.ALL)));

        assertThat(Files.readString(file())).doesNotContain("favorite");
    }

    @Test
    void readsFilesFromBeforeFavorites() throws IOException {
        write("{\"schemaVersion\":2,\"entries\":[{\"id\":\"container:walker:db\",\"name\":\"Db\"}]}");

        assertThat(store().load().entries()).extracting(EntryRecord::favorite).containsExactly(false);
    }

    @Test
    void failsOnFavoriteThatIsNotABoolean() throws IOException {
        write("{\"schemaVersion\":3,\"entries\":[{\"id\":\"container:walker:db\",\"favorite\":\"yes\"}]}");

        assertLoadFails().hasMessageContaining("favorite must be a boolean");
    }

    @Test
    void savesThenLoadsAContainerWithItsBadgeOff() {
        EntryState state = EntryState.EMPTY.with(new EntryRecord(
                new ContainerRef("walker", "db"), null, null, null, null, false, false, UpdateBadge.NONE));

        store().save(state);

        assertThat(store().load()).isEqualTo(state);
    }

    @Test
    void writesUpdateBadgeOnlyWhenChosen() throws IOException {
        store().save(EntryState.EMPTY
                .with(new EntryRecord(
                        new ContainerRef("walker", "db"), "Db", null, null, null, false, false, UpdateBadge.ALL))
                .with(new EntryRecord(
                        new ContainerRef("walker", "app"), null, null, null, null, false, false, UpdateBadge.MINOR)));

        assertThat(Files.readString(file())).containsOnlyOnce("updateBadge").contains("\"updateBadge\":\"minor\"");
        assertThat(store().load().entries())
                .extracting(EntryRecord::updateBadge)
                .containsExactlyInAnyOrder(UpdateBadge.ALL, UpdateBadge.MINOR);
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"sometimes\"", "\"ALL\"", "false", "null"})
    void failsOnAnUnknownUpdateBadge(String value) throws IOException {
        write("{\"schemaVersion\":1,\"entries\":[{\"id\":\"container:walker:db\",\"updateBadge\":" + value + "}]}");

        assertLoadFails()
                .hasMessageContaining("updateBadge must be \"all\", \"minor\" or \"none\"")
                .hasMessageNotContaining("or null");
    }

    // Written by v0.13.0. The release notes tell users to choose again.
    @Test
    void ignoresTheOldBadgeSetting() throws IOException {
        write("{\"schemaVersion\":1,\"entries\":[{\"id\":\"container:walker:db\",\"showUpdateBadge\":false}]}");

        assertThat(store().load().entries())
                .extracting(EntryRecord::updateBadge)
                .containsExactly(UpdateBadge.ALL);
    }
}
