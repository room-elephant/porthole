package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.List;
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

    /** Reads what the manifest with this digest holds. */
    RegistryLookup<ManifestContents> readContents(ImageReference image, String digest);

    void invalidateCache();
}
