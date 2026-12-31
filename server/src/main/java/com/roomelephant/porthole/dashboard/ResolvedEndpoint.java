package com.roomelephant.porthole.dashboard;

import com.roomelephant.porthole.shared.UrlScheme;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** An address the tile can open. Only a published port has a suggested scheme, which the user can override. */
@NullMarked
public record ResolvedEndpoint(
        String id,
        String source,
        String url,
        boolean selected,
        @Nullable UrlScheme suggestedScheme) {}
