package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.List;
import java.util.Set;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

@NullMarked
public interface RegistryOperations {
    RegistryLookup<TagCatalogue> listTags(ImageReference image);

    ManifestEvidence readManifests(ImageReference image, List<String> installedDigests);

    /**
     * Reads what the image behind {@code digest} states about itself on the given platform. An index without that
     * platform states nothing.
     */
    RegistryLookup<ImageMetadata> readImage(
            ImageReference image, String digest, @Nullable String os, @Nullable String architecture);

    /**
     * The digests of the images that an index holds for the platform: several when it has variants, such as ARM v6 and
     * v7, and none when it has no image for it or the digest names a single image.
     */
    RegistryLookup<Set<String>> readPlatformImages(ImageReference image, String digest, String os, String architecture);

    void invalidateCache();
}
