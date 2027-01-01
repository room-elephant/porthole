package com.roomelephant.porthole.versions.registry.distribution;

import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.ImageMetadata;
import com.roomelephant.porthole.versions.ManifestContents;
import com.roomelephant.porthole.versions.ManifestMetadata;
import com.roomelephant.porthole.versions.RegistryLookup;
import com.roomelephant.porthole.versions.registry.RegistryClient;
import org.jspecify.annotations.NullMarked;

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
    public final RegistryLookup<ManifestContents> readContents(ImageReference image, String digest) {
        return distribution.readContents(image, digest);
    }

    @Override
    public final RegistryLookup<ImageMetadata> readConfig(ImageReference image, String configDigest) {
        return distribution.readConfig(image, configDigest);
    }
}
