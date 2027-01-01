package com.roomelephant.porthole.versions;

import java.util.Map;
import java.util.Objects;
import org.jspecify.annotations.NullMarked;

/**
 * What the registry says about the image behind a tag and the installed one.
 *
 * @param samePlatformImage whether both hold the same image for the host's platform, so that only another platform's
 *     image or a build record differs
 */
@NullMarked
public record ManifestEvidence(
        RegistryLookup<ManifestMetadata> tagged,
        Map<String, RegistryLookup<ManifestMetadata>> installed,
        boolean samePlatformImage) {
    public ManifestEvidence {
        Objects.requireNonNull(tagged);
        installed = Map.copyOf(installed);
    }

    public ManifestEvidence(
            RegistryLookup<ManifestMetadata> tagged, Map<String, RegistryLookup<ManifestMetadata>> installed) {
        this(tagged, installed, false);
    }

    ManifestEvidence withSamePlatformImage() {
        return new ManifestEvidence(tagged, installed, true);
    }
}
