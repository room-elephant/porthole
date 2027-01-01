package com.roomelephant.porthole.fleet;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.*;

/** @param manifestDigest the exact image that runs, for its platform; null when Docker doesn't say */
@NullMarked
public record ContainerInspection(
        @Nullable String image,
        @Nullable String imageId,
        List<String> environment,
        Map<String, String> labels,
        @Nullable String manifestDigest) {
    public ContainerInspection {
        environment = Collections.unmodifiableList(new ArrayList<>(environment));
        labels = Collections.unmodifiableMap(new HashMap<>(labels));
    }

    public ContainerInspection(
            @Nullable String image, @Nullable String imageId, List<String> environment, Map<String, String> labels) {
        this(image, imageId, environment, labels, null);
    }
}
