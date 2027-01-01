package com.roomelephant.porthole.versions;

import java.util.List;
import org.jspecify.annotations.*;

@NullMarked
public final class UpdatePolicy {
    public enum Evidence {
        POSITIVE,
        NEGATIVE,
        INCONCLUSIVE
    }

    public Evidence manifest(List<String> installedDigests, ManifestEvidence evidence) {
        if (!(evidence.tagged() instanceof RegistryLookup.Available<ManifestMetadata>(ManifestMetadata remote)))
            return Evidence.INCONCLUSIVE;
        if (remote.kind() == ManifestMetadata.Kind.UNKNOWN) return Evidence.INCONCLUSIVE;
        if (evidence.samePlatformImage() || installedDigests.contains(remote.digest())) return Evidence.NEGATIVE;
        for (String digest : installedDigests) {
            if (!digest.split(":", 2)[0].equals(remote.digest().split(":", 2)[0])) continue;
            if (evidence.installed().get(digest)
                            instanceof RegistryLookup.Available<ManifestMetadata>(ManifestMetadata local)
                    && local.digest().equals(digest)
                    && local.kind() == remote.kind()) return Evidence.POSITIVE;
        }
        return Evidence.INCONCLUSIVE;
    }

    /**
     * What a changed image is, or null when it didn't change: compared by the versions that the installed image and its
     * replacement declare.
     */
    public @Nullable UpdateKind kind(
            Evidence manifest, @Nullable DeclaredVersion installed, @Nullable DeclaredVersion replacement) {
        if (manifest != Evidence.POSITIVE) return null;
        if (installed == null || replacement == null) return UpdateKind.CHANGED;
        if (replacement.number().isMajorUpdateOf(installed.number())) return UpdateKind.NEW_MAJOR_VERSION;
        if (replacement.number().compareTo(installed.number()) > 0) return UpdateKind.NEWER_VERSION;
        return replacement.sameVersionAs(installed) ? UpdateKind.REBUILT : UpdateKind.CHANGED;
    }
}
