package com.roomelephant.porthole.versions.registry.distribution;

import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.ImageMetadata;
import com.roomelephant.porthole.versions.ManifestMetadata;
import com.roomelephant.porthole.versions.RegistryLookup;
import com.roomelephant.porthole.versions.registry.RegistryClient;
import java.util.Optional;
import java.util.Set;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** A provider whose images are read through the Distribution protocol, as every registry's are. */
@NullMarked
public abstract class DistributionRegistryClient implements RegistryClient {
    protected final DistributionClient distribution;

    protected DistributionRegistryClient(DistributionClient distribution) {
        this.distribution = distribution;
    }

    @Override
    public final RegistryLookup<ManifestMetadata> readManifest(ImageReference image, String reference) {
        return distribution.readManifest(image, reference);
    }

    @Override
    public final RegistryLookup<Optional<String>> readConfigDigest(
            ImageReference image, String digest, @Nullable String os, @Nullable String architecture) {
        return distribution.readConfigDigest(image, digest, os, architecture);
    }

    @Override
    public final RegistryLookup<Set<String>> readPlatformImages(
            ImageReference image, String digest, String os, String architecture) {
        return distribution.readPlatformImages(image, digest, os, architecture);
    }

    @Override
    public final RegistryLookup<ImageMetadata> readConfig(ImageReference image, String configDigest) {
        return distribution.readConfig(image, configDigest);
    }
}
