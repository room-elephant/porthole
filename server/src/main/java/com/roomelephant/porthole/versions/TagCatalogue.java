package com.roomelephant.porthole.versions;

import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.NullMarked;

@NullMarked
public record TagCatalogue(List<String> tags) {
    public TagCatalogue {
        tags = List.copyOf(tags);
    }

    /** Whether a tag starts with this version, or with a shorter or more precise form of it. */
    boolean mentions(NumericVersion version) {
        return tags.stream()
                .map(NumericVersion::leading)
                .flatMap(Optional::stream)
                .anyMatch(tagged -> version.refines(tagged) || tagged.refines(version));
    }
}
