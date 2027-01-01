package com.roomelephant.porthole.versions.registry;

import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.*;
import java.util.Optional;
import java.util.Set;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** Provider contract internal to the registry adapter. */
@NullMarked
public interface RegistryClient {
    boolean supports(ImageReference image);

    RegistryLookup<TagCatalogue> listTags(ImageReference image);

    RegistryLookup<ManifestMetadata> readManifest(ImageReference image, String reference);

    /** The digest of the image config for the platform; empty when an index has no entry for it. */
    RegistryLookup<Optional<String>> readConfigDigest(
            ImageReference image, String digest, @Nullable String os, @Nullable String architecture);

    /**
     * The digests of the images that an index holds for the platform: several when it has variants, such as ARM v6 and
     * v7, and none when it has no image for it or the digest names a single image.
     */
    RegistryLookup<Set<String>> readPlatformImages(ImageReference image, String digest, String os, String architecture);

    RegistryLookup<ImageMetadata> readConfig(ImageReference image, String configDigest);
}
