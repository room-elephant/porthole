package com.roomelephant.porthole.fleet;

import java.util.List;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** Facts about an image stored on a Docker source. */
@NullMarked
public record ImageInspection(
        List<String> repoDigests,
        @Nullable String os,
        @Nullable String architecture) {
    public ImageInspection {
        repoDigests = List.copyOf(repoDigests);
    }
}
