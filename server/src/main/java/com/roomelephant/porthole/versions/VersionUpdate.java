package com.roomelephant.porthole.versions;

import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** One update that a container could take. */
@NullMarked
public record VersionUpdate(
        @Schema(
                description = "What the update is: a newer version, a new major version, the same version rebuilt, or a"
                        + " changed image whose version is unknown, lower or not comparable")
        UpdateKind kind,

        @Schema(description = "Version to update to; null for REBUILT and CHANGED") @Nullable
        String version,

        @Schema(
                description =
                        "Tag to use: the container's own when only its image changed, and null when no tag like it"
                                + " has this version")
        @Nullable
        String tag,

        @Schema(
                description = "Whether the tag changes more than the version, as from pg17 to pg18; build numbers don't"
                        + " count")
        boolean variantChanged,

        @Schema(
                description =
                        "A higher version, or the release of this pre-release, within the major version or above it"
                                + " like this update, that has no tag like the container's; null when there is none")
        @Nullable
        String newestVersion,

        @Schema(
                description = "Where the image's GitHub repository describes the update; null when its repository isn't"
                        + " known")
        @Nullable
        ReleaseLink releases) {}
