package com.roomelephant.porthole.versions;

import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.springframework.aot.hint.annotation.RegisterReflectionForBinding;

@NullMarked
@RegisterReflectionForBinding(VersionInfo.class)
public record VersionInfo(
        @Nullable String currentVersion,

        @Schema(
                description =
                        "Version to update to, or the highest known one when there is no update; null when unknown,"
                                + " and for an update other than NEWER_VERSION")
        @Nullable
        String latestVersion,

        @Schema(
                description = "What the available update is: a newer version, the same version rebuilt, or a changed"
                        + " image whose version is unknown, lower or not comparable; null when there is none")
        @Nullable
        UpdateKind update,

        @Schema(
                description =
                        "Where the image's GitHub repository describes the update; null when there is no update or"
                                + " its repository isn't known")
        @Nullable
        ReleaseLink releases) {}
