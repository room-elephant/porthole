package com.roomelephant.porthole.versions;

import static com.roomelephant.porthole.versions.UpdatePolicy.Evidence.*;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class UpdatePolicyTest {
    private final UpdatePolicy policy = new UpdatePolicy();
    private static final String A = "sha256:" + "a".repeat(64);
    private static final String B = "sha256:" + "b".repeat(64);

    @Test
    void comparisonsDistinguishChangesFromMissingEvidence() {
        var remote = new RegistryLookup.Available<>(new ManifestMetadata(B, ManifestMetadata.Kind.INDEX));
        assertEquals(
                POSITIVE,
                policy.manifest(
                        List.of(A),
                        new ManifestEvidence(
                                remote,
                                Map.of(
                                        A,
                                        new RegistryLookup.Available<>(
                                                new ManifestMetadata(A, ManifestMetadata.Kind.INDEX))))));
        assertEquals(
                INCONCLUSIVE,
                policy.manifest(List.of(A), new ManifestEvidence(remote, Map.of(A, new RegistryLookup.Missing<>()))));
        assertEquals(
                INCONCLUSIVE,
                policy.manifest(
                        List.of(A),
                        new ManifestEvidence(
                                remote,
                                Map.of(
                                        A,
                                        new RegistryLookup.Available<>(
                                                new ManifestMetadata(A, ManifestMetadata.Kind.IMAGE))))));
        assertEquals(NEGATIVE, policy.manifest(List.of(B), new ManifestEvidence(remote, Map.of())));
        assertEquals(
                INCONCLUSIVE,
                policy.manifest(
                        List.of(A),
                        new ManifestEvidence(
                                new RegistryLookup.Available<>(new ManifestMetadata(B, ManifestMetadata.Kind.UNKNOWN)),
                                Map.of())));
    }

    @ParameterizedTest
    @CsvSource({
        "1.25.3, 1.25.5, NEWER_VERSION",
        "1.25.3, 2.0.0, NEW_MAJOR_VERSION",
        "2026.12.1, 2027.1.0, NEWER_VERSION",
        "4.1.5, 4.1.5, REBUILT",
        "4.1, 4.1.0, REBUILT",
        "4.1.5-r0-ls377, v4.1.5-r1-ls378, REBUILT",
        "0.11.1-amd64, 0.11.1, REBUILT",
        "2.0.0+build.5, 2.0.0+build.6, REBUILT",
        "2.0.0-beta.1, 2.0.0-beta.2, CHANGED",
        "2.0.0-rc1, 2.0.0, CHANGED",
        "2.0.0-beta.1, 2.1.0-beta.1, NEWER_VERSION",
        "1.25.5, 1.25.3, CHANGED",
        "1.25.3, , CHANGED",
        ", 1.25.3, CHANGED",
        ", , CHANGED"
    })
    void aChangedImageIsClassifiedByWhatBothImagesDeclare(String running, String replacement, UpdateKind expected) {
        assertEquals(expected, policy.kind(POSITIVE, version(running), version(replacement)));
        assertNull(policy.kind(NEGATIVE, version(running), version(replacement)));
        assertNull(policy.kind(INCONCLUSIVE, version(running), version(replacement)));
    }

    private static DeclaredVersion version(String value) {
        return DeclaredVersion.tryParse(value).orElse(null);
    }
}
