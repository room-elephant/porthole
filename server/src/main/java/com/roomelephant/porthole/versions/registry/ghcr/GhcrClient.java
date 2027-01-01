package com.roomelephant.porthole.versions.registry.ghcr;

import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.*;
import com.roomelephant.porthole.versions.registry.*;
import com.roomelephant.porthole.versions.registry.RegistryProperties;
import com.roomelephant.porthole.versions.registry.distribution.DistributionClient;
import com.roomelephant.porthole.versions.registry.distribution.DistributionRegistryClient;
import java.net.URI;
import java.time.Duration;
import org.jspecify.annotations.NullMarked;

@NullMarked
public final class GhcrClient extends DistributionRegistryClient {
    /** Large, because one time budget covers all the pages and some repositories have thousands of tags. */
    static final int PAGE_SIZE = 1000;

    private final RegistryProperties.Ghcr properties;
    private final Duration readTimeout;

    public GhcrClient(RegistryProperties.Ghcr properties, Duration readTimeout, DistributionClient distribution) {
        super(distribution);
        this.properties = properties;
        this.readTimeout = readTimeout;
    }

    @Override
    public boolean supports(ImageReference image) {
        return image.isMutable()
                && image.registry().equals("ghcr.io")
                && image.repository().contains("/");
    }

    @Override
    public RegistryLookup<TagCatalogue> listTags(ImageReference image) {
        URI first = URI.create(properties.registryUrl() + image.repository() + "/tags/list?n=" + PAGE_SIZE);
        return RegistryRequests.read(
                "tags of ghcr.io/" + image.repository(),
                () -> TagPagination.read(first, readTimeout, page -> distribution.readTagPage(image, page)));
    }
}
