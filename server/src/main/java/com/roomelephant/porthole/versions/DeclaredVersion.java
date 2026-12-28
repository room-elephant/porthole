package com.roomelephant.porthole.versions;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/**
 * A version an image states about itself, such as 4.1.5-r0-ls377: its number, the number as written, and the suffix
 * without what only names a build.
 */
@NullMarked
public record DeclaredVersion(NumericVersion number, String text, String suffix) {
    // Alpine and LinuxServer.io build numbers, the architecture, and Semantic Versioning's build metadata.
    private static final Pattern BUILD = Pattern.compile("(?:-r\\d++|-ls\\d++|-(?:amd64|arm64|armv7|armhf)|\\+.*+)++$");

    static Optional<DeclaredVersion> tryParse(@Nullable String value) {
        if (value == null) return Optional.empty();
        Matcher start = NumericVersion.FORMAT.matcher(value);
        if (!start.lookingAt()) return Optional.empty();
        String text = start.group();
        String suffix = BUILD.matcher(value.substring(start.end())).replaceFirst("");
        return NumericVersion.tryParse(text).map(number -> new DeclaredVersion(number, text, suffix));
    }

    /** The version to show: as written, without what only names a build. */
    String display() {
        return text + suffix;
    }

    /** Whether both name one version, so only the build can differ. 2.0.0-beta.1 and 2.0.0 are different versions. */
    boolean sameVersionAs(DeclaredVersion other) {
        return number.compareTo(other.number) == 0 && suffix.equals(other.suffix);
    }
}
