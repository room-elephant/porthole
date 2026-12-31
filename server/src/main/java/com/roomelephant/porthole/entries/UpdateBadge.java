package com.roomelephant.porthole.entries;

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

    public static UpdateBadge parse(String value) {
        return switch (value) {
            case "all" -> ALL;
            case "minor" -> MINOR;
            case "none" -> NONE;
            default -> throw new IllegalArgumentException("updateBadge must be \"all\", \"minor\", \"none\" or null");
        };
    }
}
