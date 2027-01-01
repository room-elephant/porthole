package com.roomelephant.porthole.entries;

import java.util.Arrays;
import java.util.Optional;
import org.jspecify.annotations.NullMarked;

/** Which updates of a container show the badge. All of them are listed in its settings either way. */
@NullMarked
public enum UpdateBadge {
    ALL("all"),
    /** Every update but a new major version. */
    MINOR("minor"),
    NONE("none");

    private final String value;

    UpdateBadge(String value) {
        this.value = value;
    }

    /** As written in the API and in saved entries. */
    public String value() {
        return value;
    }

    public static Optional<UpdateBadge> tryParse(String value) {
        return Arrays.stream(values())
                .filter(badge -> badge.value.equals(value))
                .findFirst();
    }
}
