package com.roomelephant.porthole.versions;

import org.jspecify.annotations.NullMarked;

/** Knows which release pages exist on GitHub. */
@NullMarked
public interface ReleasePages {
    enum Answer {
        FOUND,
        MISSING,
        UNAVAILABLE
    }

    Answer find(GitHubRepository repository, String tag);

    /** Forgets the pages that weren't found, so that the next lookup asks again. */
    void invalidateCache();
}
