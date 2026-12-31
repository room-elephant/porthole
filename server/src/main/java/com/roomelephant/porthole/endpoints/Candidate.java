package com.roomelephant.porthole.endpoints;

import com.roomelephant.porthole.shared.UrlScheme;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/**
 * An address discovered for a container. The ID names its provider, so it stays stable across hosts. Only a published
 * port has an {@code address}, from which its URL can be built with another scheme.
 */
@NullMarked
public record Candidate(
        String id,
        String source,
        String url,
        CandidateKind kind,
        @Nullable PortAddress address) {
    static Candidate routed(String id, String source, String url) {
        return new Candidate(id, source, url, CandidateKind.ROUTED, null);
    }

    static Candidate published(String id, String source, PortAddress address) {
        return new Candidate(id, source, address.url(address.suggestedScheme()), CandidateKind.DIRECT, address);
    }

    /** The scheme guessed for a published port, or null where the scheme can't be changed. */
    public @Nullable UrlScheme suggestedScheme() {
        return address == null ? null : address.suggestedScheme();
    }

    /** The URL with this scheme, or as discovered when there is none or it can't be changed. */
    public String urlWith(@Nullable UrlScheme scheme) {
        return scheme == null || address == null ? url : address.url(scheme);
    }
}
