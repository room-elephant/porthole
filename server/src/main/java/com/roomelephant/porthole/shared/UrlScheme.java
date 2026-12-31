package com.roomelephant.porthole.shared;

import org.jspecify.annotations.NullMarked;

/** The protocol of a web address. */
@NullMarked
public enum UrlScheme {
    HTTP("http", 80),
    HTTPS("https", 443);

    private final String value;
    private final int defaultPort;

    UrlScheme(String value, int defaultPort) {
        this.value = value;
        this.defaultPort = defaultPort;
    }

    /** As written in a URL, in the API and in saved entries. */
    public String value() {
        return value;
    }

    public int defaultPort() {
        return defaultPort;
    }

    public static UrlScheme parse(String value) {
        return switch (value) {
            case "http" -> HTTP;
            case "https" -> HTTPS;
            default -> throw new IllegalArgumentException("scheme must be http or https");
        };
    }
}
