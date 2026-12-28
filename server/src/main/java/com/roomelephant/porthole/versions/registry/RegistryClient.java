package com.roomelephant.porthole.versions.registry;

import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.*;
import java.util.Optional;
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

    RegistryLookup<ImageMetadata> readConfig(ImageReference image, String configDigest);
}
