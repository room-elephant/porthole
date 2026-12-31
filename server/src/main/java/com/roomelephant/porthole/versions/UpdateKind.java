package com.roomelephant.porthole.versions;

import org.jspecify.annotations.NullMarked;

/** What an available update is. */
@NullMarked
public enum UpdateKind {
    /** A higher version is available. */
    NEWER_VERSION,
    /** A version with a higher first number, which may need more than a new image. */
    NEW_MAJOR_VERSION,
    /** The image behind the tag was replaced by another one of the same version. */
    REBUILT,
    /** The image behind the tag was replaced, and its version is unknown, lower, or not comparable. */
    CHANGED
}
