package com.roomelephant.porthole.versions;

import java.util.List;
import java.util.Objects;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/**
 * What a manifest holds: one image, or an index of images for several platforms.
 *
 * @param config the digest of the image's config, or null for an index
 * @param images the index's images; empty for one image
 */
@NullMarked
public record ManifestContents(@Nullable String config, List<PlatformImage> images) {
    public ManifestContents {
        images = List.copyOf(images);
    }

    public record PlatformImage(
            String digest,
            String os,
            String architecture,
            @Nullable String variant) {}

    public static ManifestContents image(String config) {
        return new ManifestContents(config, List.of());
    }

    public static ManifestContents index(List<PlatformImage> images) {
        return new ManifestContents(null, images);
    }

    boolean holds(String digest) {
        return images.stream().anyMatch(image -> image.digest().equals(digest));
    }

    /** The images for a platform: only the variant's when it is known, such as v7 for ARM, and otherwise every one. */
    public List<PlatformImage> imagesFor(@Nullable String os, @Nullable String architecture, @Nullable String variant) {
        List<PlatformImage> platform = images.stream()
                .filter(image -> image.os().equals(os) && image.architecture().equals(architecture))
                .toList();
        List<PlatformImage> exact = platform.stream()
                .filter(image -> variant != null && Objects.equals(image.variant(), variant))
                .toList();
        return exact.isEmpty() ? platform : exact;
    }
}
