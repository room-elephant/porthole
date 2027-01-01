package com.roomelephant.porthole.versions;

import static org.junit.jupiter.api.Assertions.*;

import com.roomelephant.porthole.versions.TagUpdates.Found;
import java.util.List;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

class TagUpdatesTest {
    private static final String JELLYFIN = "10.11.11 12.0 12.4 latest";
    private static final String LINUXSERVER_JELLYFIN =
            "10.11.11 version-12.4ubu2604 12.4ubu2604-ls66 2021.12.16 latest";

    private static TagShape shape(String tag) {
        return TagShape.tryParse(tag).orElseThrow();
    }

    private static TagCatalogue tags(String tags) {
        return new TagCatalogue(List.of(tags.split(" ")));
    }

    private static Found tag(String version, String tag) {
        return new Found(version, tag, false, null);
    }

    private static Found changed(String version, String tag) {
        return new Found(version, tag, true, null);
    }

    private static Found unavailable(String version) {
        return new Found(version, null, false, null);
    }

    private static Arguments row(
            String pinned, @Nullable String running, String tags, @Nullable Found minor, @Nullable Found major) {
        return Arguments.of(pinned, running, tags, minor, major);
    }

    static Stream<Arguments> updates() {
        return Stream.of(
                row(
                        "2.11.8-alpine",
                        "v2.11.8",
                        "2.11.9 2.11.9-alpine 2.11.9-windowsservercore",
                        tag("2.11.9", "2.11.9-alpine"),
                        null),
                row(
                        "3.13.17-alpine",
                        "3.13.17",
                        "3.13.18-alpine 3.15.3-alpine 3.15.3",
                        tag("3.15.3", "3.15.3-alpine"),
                        null),
                row(
                        "17.2-alpine",
                        "17.2",
                        "17.2-alpine 17.12-alpine 19.0-alpine 17.12 19.0",
                        tag("17.12", "17.12-alpine"),
                        tag("19.0", "19.0-alpine")),
                row("17", "17.2", "16 17 17.12 18 18.7 19 19.0 2026122112", null, tag("19", "19")),
                row(
                        "17-alpine3.20",
                        null,
                        "17-alpine3.25 19-alpine3.23 19-alpine3.25",
                        null,
                        changed("19", "19-alpine3.23")),
                row(
                        "7.4.1-bookworm",
                        "7.4.1",
                        "7.4.12-bookworm 8.4.0-bookworm 7.4.12 8.12.2",
                        tag("7.4.12", "7.4.12-bookworm"),
                        new Found("8.4.0", "8.4.0-bookworm", false, "8.12.2")),
                row("7.0.50-jammy", "7.0.50", "7.0.50 7.0.50-jammy 9.0.2-noble 9.0.9", null, unavailable("9.0.9")),
                row(
                        "0.8.7-pg17-bookworm",
                        null,
                        "1.0.0-pg17-bookworm 1.0.0-pg18-bookworm",
                        null,
                        tag("1.0.0", "1.0.0-pg17-bookworm")),
                row("0.7.4-pg12", null, "0.8.7-pg13 0.8.7-pg19", changed("0.8.7", "0.8.7-pg13"), null),
                row(
                        "version-12.3ubu2604",
                        "12.3ubu2604-ls56",
                        "version-12.4ubu2604 2021.12.16",
                        tag("12.4", "version-12.4ubu2604"),
                        null),
                row("4.0.20.3014-ls11", "4.0.20.3014-ls11", "5.14 4.0.20", null, null),
                row("4.1.5-r0-ls377", "4.1.5-r0-ls377", "2021.11.18", null, null),
                row("2026.12.3", "2026.12.3", "2026.12.4 2027.1.0", tag("2027.1.0", "2027.1.0"), null),
                row("2024.01.05", null, "2024.02.06", tag("2024.02.06", "2024.02.06"), null),
                row("1.25", "1.25.3", "1.25 1.26 1.27.1", tag("1.26", "1.26"), null),
                row("v1.0.2", "v1.0.2", "v1.0.3", tag("1.0.3", "v1.0.3"), null),
                // A pre-release leads to the release of its version, and to later ones, in its own variant.
                row("2.0.0-rc1", "2.0.0-rc1", "2.0.0-rc1 2.0.0", tag("2.0.0", "2.0.0"), null),
                row("2.0.0-rc1", null, "2.0.0 2.0.1 3.0.0", tag("2.0.1", "2.0.1"), tag("3.0.0", "3.0.0")),
                row("2.0.0-rc1", null, "2.1.0-rc3 2.1.0 2.1.0-rc4", tag("2.1.0", "2.1.0"), null),
                row("2.0.0-rc1", null, "2.0.0 2.1.0-rc1", tag("2.1.0", "2.1.0-rc1"), null),
                row("v3.17.0-rc.1-busybox", null, "v3.17.0 v3.17.0-busybox", tag("3.17.0", "v3.17.0-busybox"), null),
                row("21.0.0beta7-fpm", "21.0.0", "21.0.0 21.0.0-fpm", tag("21.0.0", "21.0.0-fpm"), null),
                row(
                        "3.16.0rc1-alpine3.24",
                        null,
                        "3.16.0-alpine3.25 3.16.0-alpine3.24",
                        tag("3.16.0", "3.16.0-alpine3.24"),
                        null),
                row("2.0.0-rc1-alpine", null, "2.0.0 2.0.1", unavailable("2.0.1"), null),
                // A moving tag may be ahead of the release, unless the image says otherwise.
                row("8.4-rc", "8.4.13RC1", "8.4-rc 8.4", null, null),
                row("8.4-rc", null, "8.4-rc 8.4", null, null),
                row("8.4-rc", "8.4", "8.4-rc 8.4", null, null),
                row("3-beta", null, "3-beta 3 3.0", null, null),
                row("8.4-rc", null, "8.4-rc 8.4 8.5", tag("8.5", "8.5"), null),
                row("4.3-rc", "4.3.0", "4.3-rc 4.3", tag("4.3", "4.3"), null),
                row("12.0-rc7", null, "12.0-rc7 12.0", tag("12.0", "12.0"), null),
                row("2.0.0-beta", null, "2.0.0-beta 2.0.0", tag("2.0.0", "2.0.0"), null),
                row(
                        "2.0.0-RC1-alpine3.20",
                        null,
                        "2.0.0-alpine3.19 2.0.0-alpine3.20",
                        tag("2.0.0", "2.0.0-alpine3.20"),
                        null),
                row("2.0.0-rc1-dev", null, "2.1.0-rc3-dev 2.1.0-dev", tag("2.1.0", "2.1.0-dev"), null),
                row(
                        "2.0.0-rc1-alpine",
                        null,
                        "2.1.0-rc1-alpine 2.1.0",
                        new Found("2.1.0", "2.1.0-rc1-alpine", false, "2.1.0"),
                        null),
                row("2.0.0-dev", null, "2.1.0-dev 2.1.0", tag("2.1.0", "2.1.0-dev"), null),
                // These may name a variant or a channel, which the release isn't part of.
                row("3.13.1-dev", null, "3.13.1-dev 3.13.1", null, null),
                row("3.13.1-dev", null, "3.13.2 3.13.2-dev", tag("3.13.2", "3.13.2-dev"), null),
                row("2.0.0-nightly", null, "2.0.0 2.0.1", unavailable("2.0.1"), null),
                // A release never leads to a pre-release.
                row("2.0.0", null, "2.0.0 2.1.0-rc1", null, null),
                row("2.0.0-rc1", null, "2.1.0-rc1 2.1.0-rc3 2.1.0-rc2", tag("2.1.0", "2.1.0-rc3"), null),
                row("2.4.0-1", null, "2.5.0-1 2.5.0-10 2.5.0-3", tag("2.5.0", "2.5.0-10"), null),
                row("release-1.4.0", null, "release-1.4.0 1.5.0", unavailable("1.5.0"), null),
                // Numbers that no release confirms: an abandoned rewrite, and builds of pull requests.
                row("2", "2.17.1", "2 2.17.1 v3 3-nightly", null, null),
                row("11", null, "11 11.4.8 12.3.2-ls1 12 158", null, tag("12", "12")),
                row("11-alpine", null, "11-alpine 11.4-alpine 158", null, null),
                // Nothing confirms the pinned one either, so the project may only use whole numbers.
                row("7", null, "7 8", null, tag("8", "8")),
                // The tag moved on, or the image states its base image's version.
                row("4.0", "4.2.0", "4.1", tag("4.1", "4.1"), null),
                row("4.1.5", "26.04", "4.1.5 4.1.6", tag("4.1.6", "4.1.6"), null));
    }

    @ParameterizedTest
    @MethodSource("updates")
    void findsTheNewestVersionWithinAndAboveTheMajorOne(
            String pinned, @Nullable String running, String tags, @Nullable Found minor, @Nullable Found major) {
        assertEquals(new TagUpdates(minor, major), TagUpdates.find(shape(pinned), running, tags(tags)));
    }

    @ParameterizedTest
    @CsvSource({
        "10.11.11, " + JELLYFIN + ", true",
        "10.11.11, " + LINUXSERVER_JELLYFIN + ", true",
        "13.4.1, 13.4.1 13.4 latest, false",
        "4.0.20, 4.0.20 2021.11.18, false",
        "4.0.20, 4.0.20 4.0.20.3014-ls9, false",
        "10.11.11, 10.11.11 12, false",
        "2.11.8-alpine, 3.0, false",
        "17, 17 17.12 19 19.0, false",
        "17, 17 19.1, true"
    })
    void latestIsAskedOnlyWhenAHigherVersionIsNumberedDifferently(String pinned, String tags, boolean asked) {
        TagCatalogue catalogue = tags(tags);
        TagUpdates found = TagUpdates.find(shape(pinned), pinned, catalogue);
        assertEquals(asked, found.asksLatest(shape(pinned), pinned, catalogue));
    }

    private static TagUpdates withLatest(String pinned, String tags, String... stated) {
        TagCatalogue catalogue = tags(tags);
        return TagUpdates.find(shape(pinned), pinned, catalogue)
                .withLatest(shape(pinned), pinned, List.of(stated), catalogue);
    }

    @Test
    void latestLeadsToThePlainTagOfItsVersion() {
        assertEquals(new TagUpdates(null, tag("12.4", "12.4")), withLatest("10.11.11", JELLYFIN, "12.4"));
    }

    @Test
    void latestsVersionMayHaveNoTagLikeThePinnedOne() {
        assertEquals(
                new TagUpdates(null, unavailable("12.4")),
                withLatest("10.11.11", LINUXSERVER_JELLYFIN, "nightly", "12.4ubu2604-ls66"));
    }

    @Test
    void latestCanBeWithinTheMajorVersion() {
        assertEquals(new TagUpdates(tag("4.1", "4.1"), null), withLatest("4.0.5", "4.0.5 4.0.6 4.1", "4.1"));
        assertEquals(
                new TagUpdates(tag("2027.1", "2027.1"), null), withLatest("2026.12.3", "2026.12.3 2027.1", "2027.1"));
    }

    @Test
    void latestDoesNotHideATagThatCanBePulled() {
        assertEquals(
                new TagUpdates(new Found("4.0.6", "4.0.6", false, "4.1"), null),
                withLatest("4.0.5", "4.0.5 4.0.6 4.1-ls5 latest", "4.1"));
    }

    @ParameterizedTest
    @CsvSource({
        "10.11.11 12.4 latest, 12.4.0",
        "10.11.11 12.3 12.4 latest, 12.4.1",
        "10.11.11 12.4 v12.4 latest, v12.4.0",
        // The bare number may be a build's.
        "10.11.11 12 12.4 latest, 12.4.1"
    })
    void latestsVersionMayBeWrittenMorePreciselyThanItsTag(String tags, String stated) {
        assertEquals(new TagUpdates(null, tag("12.4", "12.4")), withLatest("10.11.11", tags, stated));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {"2.1.0-dev", "2.1.0-beta.2", "2.1.0-rc1", "2.1.0-SNAPSHOT", "2.1.0-nightly-2026", "2.1.0-develop"
            })
    void aPreReleaseBehindLatestIsNotAVersionToUpdateTo(String stated) {
        assertEquals(TagUpdates.NONE, withLatest("2.0.0", "2.0.0 2.1.0-beta.1 latest", stated));
    }

    // As Pi-hole did.
    @Test
    void latestCanMoveToVersionsThatStartWithAYear() {
        assertEquals(
                new TagUpdates(null, tag("2026.12.0", "2026.12.0")),
                withLatest("5.8.1", "5.8.1 2025.08.0 2026.12.0", "2026.12.0"));
    }

    @ParameterizedTest
    @CsvSource({
        "4.0.20, 4.0.20 4.0.20.3014-ls9 5.14, 4.0.20.3014-ls9",
        "4.0.19, 4.0.19 4.0.20 4.0.20.3014-ls9 5.14, 4.0.20.3014-ls9",
        "10.11.11, 10.11.11 12.4, 24.04",
        "10.11.11, 10.11.11 12.4, nightly",
        "10.11.11, 10.11.11 12.4, 1",
        "10.11.11, 10.11.11 12.4 9.0, 9.0"
    })
    void latestCountsOnlyForAConfirmedHigherVersion(String pinned, String tags, String stated) {
        assertEquals(TagUpdates.find(shape(pinned), pinned, tags(tags)), withLatest(pinned, tags, stated));
    }
}
