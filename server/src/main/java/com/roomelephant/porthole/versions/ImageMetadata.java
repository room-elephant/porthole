package com.roomelephant.porthole.versions;

import java.util.List;
import java.util.Map;
import org.jspecify.annotations.NullMarked;

/** What an image in a registry states about itself. Empty when it states nothing. */
@NullMarked
public record ImageMetadata(List<String> environment, Map<String, String> labels) {
    public ImageMetadata {
        environment = List.copyOf(environment);
        labels = Map.copyOf(labels);
    }
}
