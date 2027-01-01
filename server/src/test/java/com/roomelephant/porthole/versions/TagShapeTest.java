package com.roomelephant.porthole.versions;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Arrays;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class TagShapeTest {
    private static TagShape shape(String tag) {
        return TagShape.tryParse(tag).orElseThrow();
    }

    @ParameterizedTest
    @CsvSource({
        "17, '', 17, ''",
        "v3, '', 3, ''",
        "17-alpine, '', 17, -alpine",
        "17-alpine3.20, '', 17, -alpine3.20",
        "21-jre-alpine-3.20, '', 21, -jre-alpine-3.20",
        "2.11.8-alpine, '', 2.11.8, -alpine",
        "v1.0.2, '', 1.0.2, ''",
        "2024.01.05, '', 2024.01.05, ''",
        "version-12.3ubu2604, version-, 12.3, ubu2604",
        "release-v1.4.0, release-, 1.4.0, ''",
        "16-3.4, 16-, 3.4, ''",
        "1.99999999999999999999, '', 1.99999999999999999999, ''"
    })
    void readsTheVersion(String tag, String before, String number, String after) {
        TagShape shape = shape(tag);
        assertEquals(before, shape.before());
        assertEquals(number, shape.number());
        assertEquals(after, shape.after());
        assertEquals(tag, shape.tag());
    }

    // Alpine's number is not the app's, and a build date is no version.
    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"latest", "stable-alpine3.20", "stable-alpine3.20.1", "pg17", "2026122112", "nightly"})
    void otherTagsHaveNoVersion(String tag) {
        assertTrue(TagShape.tryParse(tag).isEmpty());
    }

    @ParameterizedTest
    @CsvSource({
        "17, true, true",
        "v1.0.2, true, false",
        "17-alpine, false, true",
        "version-12.3, false, false",
        "2.11.8-alpine, false, false"
    })
    void knowsPlainAndSingleNumberTags(String tag, boolean plain, boolean single) {
        assertEquals(plain, shape(tag).isPlain());
        assertEquals(single, shape(tag).isSingleNumber());
    }

    @ParameterizedTest
    @CsvSource({
        "17.2-alpine, 19.0-alpine, true",
        "4.0.20, 5.14, false",
        "4.1.5, 2021.11.18, false",
        "2026.12.3, 2027.1.0, true",
        "17-alpine, 17.12-alpine, false"
    })
    void comparesTagsNumberedTheSameWay(String pinned, String candidate, boolean alike) {
        assertEquals(alike, shape(candidate).isNumberedLike(shape(pinned)));
    }

    @ParameterizedTest
    @CsvSource({
        "17.2-alpine, 19.0-alpine, true",
        "17.2-alpine, 19.0, false",
        "2.11.8-alpine, 2.11.9-windowsservercore, false",
        "0.8.7-pg17-bookworm, 1.0.0-pg18-bookworm, true",
        "16-3.4, 18-3.6, false",
        "v1.0.2, 1.0.3, true",
        "4.0.5.1710-ls240, 4.0.20.3014-ls329, true",
        "version-1.41.2.9200-c6bbc1b53, version-1.43.6.11212-fa660d0cd, true",
        "version-1.40.4.8679-424562606, version-1.43.6.11212-fa660d0cd, true",
        "2.0-arm64v8, 2.1-arm32v7, false",
        "2.0-arm64v8, 2.1-arm64v8, true",
        "2.0-386, 2.1-amd64, false"
    })
    void aVariantKeepsTheWords(String pinned, String candidate, boolean variant) {
        assertEquals(variant, shape(candidate).isVariantOf(shape(pinned)));
    }

    @ParameterizedTest
    @CsvSource({
        "2.0.0-rc1, 2.0.0, true",
        "2.0.0-RC1, 2.0.0, true",
        "2.0.0-alpha, 2.0.0, true",
        "2.0.0-beta.4-slim, 2.0.1-slim, true",
        "9.0-preview-alpine3.23, 9.0-alpine3.24, true",
        "2.0.0-SNAPSHOT, 2.0.0, true",
        "1.4-rc-management-alpine, 1.4-management-alpine, true",
        "2.0.0-beta.4-slim, 2.0.0, false",
        "2.0.0-rc1, 2.0.0-alpine, false",
        "2.0.0-rc1, 2.1.0-rc2, false",
        "2.0.0-alpine, 2.0.0, false",
        "2.0.0-dev, 2.0.0, false",
        "2.0.0-canary, 2.0.0, false",
        "2.0.0, 2.0.1, false"
    })
    void aReleaseIsThePreReleasesVariantWithoutItsMarker(String pinned, String candidate, boolean release) {
        assertEquals(release, shape(candidate).isReleaseOf(shape(pinned)));
    }

    @ParameterizedTest
    @CsvSource({
        "17.2-alpine, 19.0-alpine, false",
        "0.8.7-pg17-bookworm, 1.0.0-pg18-bookworm, true",
        "17-alpine3.20, 19-alpine3.23, true",
        "4.0.5.1710-ls240, 4.0.20.3014-ls329, false",
        "4.1.5-r0-ls377, 4.1.6-r2-ls380, false",
        "21.0.5_11-jre-alpine, 21.0.6_7-jre-alpine, false",
        "2.0.0-rc1, 2.1.0-rc3, false",
        "2.0.0-beta.1, 2.1.0-beta.4, false",
        "2.0.0-RC1, 2.0.0, false",
        "2.0.0.rc1, 2.0.0, false",
        "2.0.0_beta2, 2.0.0, false",
        "2.0.0-rc.1.2, 2.0.0, false",
        "3.16.0rc1, 3.16.0, false",
        "2.4.0-1, 2.5.0-3, false",
        "9.0.1-17-slim, 9.0.2-21-slim, true",
        "version-1.41.2.9200-c6bbc1b53, version-1.43.6.11212-fa660d0cd, false"
    })
    void aBuildIsNotAChangedVariant(String pinned, String candidate, boolean changed) {
        assertEquals(changed, shape(candidate).changesVariantOf(shape(pinned)));
    }

    @ParameterizedTest
    @CsvSource({
        "17.2-alpine, 17.12-alpine 19.0-alpine, 19.0-alpine",
        "0.7.4-pg12, 0.8.7-pg13 0.8.7-pg19, 0.8.7-pg13",
        "17.2-alpine3.20, 17.12-alpine3.23 17.12-alpine3.25, 17.12-alpine3.23",
        "7.4.1-alpine3.20, 7.4.2-alpine3.21 7.4.2-alpine3.20 7.4.2-alpine3.19, 7.4.2-alpine3.20",
        "7.4.1-alpine3.20, 7.4.2-alpine3.18 7.4.2-alpine3.19, 7.4.2-alpine3.19",
        "4.0.5-ls240, 4.0.6-ls9 4.0.6-ls10 4.0.6-ls4, 4.0.6-ls10",
        "1.0.2, 1.0.3 v1.0.3, 1.0.3",
        "v1.0.2, 1.0.3 v1.0.3, v1.0.3",
        "2024.01.05, 2024.02.06 2024.2.6, 2024.2.6"
    })
    void picksTheClosestTag(String pinned, String tags, String best) {
        assertEquals(
                best,
                Arrays.stream(tags.split(" "))
                        .map(TagShapeTest::shape)
                        .max(TagShape.closestTo(shape(pinned)))
                        .orElseThrow()
                        .tag());
    }
}
