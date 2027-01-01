package com.roomelephant.porthole.versions.registry.ghcr;

import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.*;
import com.roomelephant.porthole.versions.registry.*;
import com.roomelephant.porthole.versions.registry.RegistryProperties;
import com.roomelephant.porthole.versions.registry.distribution.DistributionClient;
import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.Set;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

@NullMarked
public final class GhcrClient implements RegistryClient {
    private final RegistryProperties.Ghcr properties;
    private final Duration readTimeout;
    private final DistributionClient distribution;

    public GhcrClient(RegistryProperties.Ghcr properties, Duration readTimeout, DistributionClient distribution) {
        this.properties = properties;
        this.readTimeout = readTimeout;
        this.distribution = distribution;
    }

    @Override
    public boolean supports(ImageReference image) {
        return image.isMutable()
                && image.registry().equals("ghcr.io")
                && image.repository().contains("/");
    }

    @Override
    public RegistryLookup<TagCatalogue> listTags(ImageReference image) {
        URI first = URI.create(properties.registryUrl() + image.repository() + "/tags/list?n=100");
        return RegistryRequests.read(
                "tags of ghcr.io/" + image.repository(),
                () -> TagPagination.read(first, readTimeout, page -> distribution.readTagPage(image, page)));
    }

    @Override
    public RegistryLookup<ManifestMetadata> readManifest(ImageReference image, String reference) {
        return distribution.readManifest(image, reference);
    }

    @Override
    public RegistryLookup<Optional<String>> readConfigDigest(
            ImageReference image, String digest, @Nullable String os, @Nullable String architecture) {
        return distribution.readConfigDigest(image, digest, os, architecture);
    }

    @Override
    public RegistryLookup<Set<String>> readPlatformImages(
            ImageReference image, String digest, String os, String architecture) {
        return distribution.readPlatformImages(image, digest, os, architecture);
    }

    @Override
    public RegistryLookup<ImageMetadata> readConfig(ImageReference image, String configDigest) {
        return distribution.readConfig(image, configDigest);
    }
}
