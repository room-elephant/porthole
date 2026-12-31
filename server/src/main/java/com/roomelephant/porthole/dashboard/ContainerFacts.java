package com.roomelephant.porthole.dashboard;

import com.roomelephant.porthole.entries.UpdateBadge;
import com.roomelephant.porthole.versions.VersionInfo;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/**
 * @param name the Docker container name
 * @param defaultName the name shown when the user saved none, after Compose prefixes and collisions
 * @param updateBadge which updates the user wants a badge for; {@code version} reports them all either way
 */
@NullMarked
public record ContainerFacts(
        String sourceId,
        String name,
        String defaultName,
        String image,
        @Nullable String state,
        @Nullable String status,
        boolean self,
        @Nullable VersionInfo version,
        UpdateBadge updateBadge) {}
