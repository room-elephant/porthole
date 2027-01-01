package com.roomelephant.porthole.versions;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.springframework.aot.hint.annotation.RegisterReflectionForBinding;

@NullMarked
@RegisterReflectionForBinding({VersionInfo.class, VersionUpdate.class})
public record VersionInfo(
        @Nullable String currentVersion,

        @Schema(
                description = "Whether the registry's answer is known, so that no updates means the container is up to"
                        + " date")
        boolean checked,

        @Schema(
                description = "The available updates: at most one within the major version, then at most one with a"
                        + " higher major version. A version that starts with a year has no major version")
        List<VersionUpdate> updates) {
    public VersionInfo {
        updates = List.copyOf(updates);
    }
}
