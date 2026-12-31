package com.roomelephant.porthole.versions;

import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.NullMarked;

/** Where to read about an update. */
@NullMarked
public record ReleaseLink(
        String url,

        @Schema(
                description = "Whether the URL is the page of the latest version's release, rather than the list of all"
                        + " the repository's releases")
        boolean exact) {}
