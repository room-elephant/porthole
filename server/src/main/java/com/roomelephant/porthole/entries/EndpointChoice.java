package com.roomelephant.porthole.entries;

import com.roomelephant.porthole.shared.HttpUrls;
import com.roomelephant.porthole.shared.UrlScheme;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** Which address an entry opens: a discovered candidate by ID, a URL the user typed, or none. */
@NullMarked
public sealed interface EndpointChoice permits EndpointChoice.Discovered, EndpointChoice.Custom, EndpointChoice.None {
    int MAX_ID_LENGTH = 255;

    EndpointChoice NONE = new None();

    /** The scheme replaces the one suggested for a published port; null follows the suggestion. */
    record Discovered(String id, @Nullable UrlScheme scheme) implements EndpointChoice {
        /** How {@code PublishedPortEndpointProvider} starts its IDs; this slice can't use that one. */
        private static final String PUBLISHED_PORT = "published-port:";

        public Discovered {
            if (id.isBlank()) throw new IllegalArgumentException("endpoint.id must not be blank");
            if (id.length() > MAX_ID_LENGTH)
                throw new IllegalArgumentException("endpoint.id must be at most " + MAX_ID_LENGTH + " characters");
            if (scheme != null && !id.startsWith(PUBLISHED_PORT))
                throw new IllegalArgumentException("endpoint.scheme is only for published ports");
        }

        public Discovered(String id) {
            this(id, null);
        }
    }

    record Custom(String url) implements EndpointChoice {
        public Custom {
            if (!HttpUrls.isValid(url))
                throw new IllegalArgumentException("endpoint.url must be an absolute HTTP(S) URL without credentials,"
                        + " at most " + HttpUrls.MAX_LENGTH + " characters");
        }
    }

    record None() implements EndpointChoice {}
}
