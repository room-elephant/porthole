package com.roomelephant.porthole.fleet;

import java.util.List;
import java.util.Map;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** Facts about an image stored on a Docker source, without what a container adds to it. */
@NullMarked
public record ImageInspection(
        List<String> repoDigests,
        @Nullable String os,
        @Nullable String architecture,
        List<String> environment,
        Map<String, String> labels) {
    public ImageInspection {
        repoDigests = List.copyOf(repoDigests);
        environment = List.copyOf(environment);
        labels = Map.copyOf(labels);
    }
}
