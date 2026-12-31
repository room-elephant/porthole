package com.roomelephant.porthole.versions;

import java.util.List;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/** Version results for tests. */
public final class VersionInfos {
    private VersionInfos() {}

    /** An update to a plain tag within the major version. */
    public static VersionInfo newer(String current, String version) {
        return new VersionInfo(
                current,
                true,
                List.of(new VersionUpdate(UpdateKind.NEWER_VERSION, version, version, false, null, null)));
    }

    /** An update to a plain tag with a higher major version. */
    public static VersionInfo newMajor(String current, String version) {
        return new VersionInfo(
                current,
                true,
                List.of(new VersionUpdate(UpdateKind.NEW_MAJOR_VERSION, version, version, false, null, null)));
    }

    public static VersionInfo upToDate(@Nullable String current) {
        return new VersionInfo(current, true, List.of());
    }

    public static VersionInfo unknown(@Nullable String current) {
        return new VersionInfo(current, false, List.of());
    }

    /** Each update's kind, version and tag, such as "NEWER_VERSION 17.12 17.12-alpine". */
    static String summary(VersionInfo info) {
        return info.updates().stream()
                .map(update -> update.kind() + " " + update.version() + " " + update.tag())
                .collect(Collectors.joining("; "));
    }

    public static VersionUpdate only(VersionInfo info) {
        if (info.updates().size() != 1) throw new AssertionError("Expected one update: " + info);
        return info.updates().getFirst();
    }
}
