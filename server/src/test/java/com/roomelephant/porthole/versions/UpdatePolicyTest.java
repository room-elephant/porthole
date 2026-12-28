package com.roomelephant.porthole.versions;

import static com.roomelephant.porthole.versions.UpdatePolicy.Evidence.*;
import static org.junit.jupiter.api.Assertions.*;

import com.roomelephant.porthole.shared.ImageReference;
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

    @Test
    void independentPositiveEvidenceWins() {
        assertEquals(UpdateKind.NEWER_VERSION, policy.kind(POSITIVE, INCONCLUSIVE, null, null));
        assertEquals(UpdateKind.CHANGED, policy.kind(INCONCLUSIVE, POSITIVE, null, null));
        assertNull(policy.kind(NEGATIVE, INCONCLUSIVE, null, null));
        assertNull(policy.kind(INAPPLICABLE, NEGATIVE, null, null));
    }

    @ParameterizedTest
    @CsvSource({
        "1.25.3, 1.25.5, NEWER_VERSION",
        "4.1.5, 4.1.5, REBUILT",
        "4.1, 4.1.0, REBUILT",
        "1.25.5, 1.25.3, CHANGED",
        "1.25.3, , CHANGED",
        ", 1.25.3, CHANGED",
        ", , CHANGED"
    })
    void aChangedImageIsClassifiedByWhatBothImagesDeclare(String running, String replacement, UpdateKind expected) {
        assertEquals(expected, policy.kind(NEGATIVE, POSITIVE, number(running), number(replacement)));
        assertEquals(expected, policy.kind(INAPPLICABLE, POSITIVE, number(running), number(replacement)));
        assertEquals(UpdateKind.NEWER_VERSION, policy.kind(POSITIVE, POSITIVE, number(running), number(replacement)));
        assertNull(policy.kind(NEGATIVE, NEGATIVE, number(running), number(replacement)));
    }

    private static NumericVersion number(String value) {
        return NumericVersion.tryParse(value).orElse(null);
    }

    @Test
    void releasePolicyPreservesNumericEligibility() {
        var catalogue = new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0")));
        assertEquals(
                POSITIVE, policy.release(ImageReference.tryParse("nginx:1.0").orElseThrow(), "1.0", catalogue));
        assertEquals(
                NEGATIVE, policy.release(ImageReference.tryParse("nginx:1.0").orElseThrow(), "2.0", catalogue));
        assertEquals(
                INAPPLICABLE,
                policy.release(ImageReference.tryParse("nginx:latest").orElseThrow(), "1.0", catalogue));
        assertEquals(
                INCONCLUSIVE,
                policy.release(
                        ImageReference.tryParse("nginx:1.0").orElseThrow(), "1.0", new RegistryLookup.Missing<>()));
    }
}
