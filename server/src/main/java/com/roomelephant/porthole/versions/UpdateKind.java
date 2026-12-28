package com.roomelephant.porthole.versions;

import org.jspecify.annotations.NullMarked;

/** What an available update is. */
@NullMarked
public enum UpdateKind {
    /** A higher version is available. */
    NEWER_VERSION,
    /** The image behind the tag was replaced by another one of the same version. */
    REBUILT,
    /** The image behind the tag was replaced, and the versions can't tell what changed. */
    CHANGED
}
