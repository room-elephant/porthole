package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.*;

@NullMarked
public final class UpdatePolicy {
    public enum Evidence {
        POSITIVE,
        NEGATIVE,
        INCONCLUSIVE,
        INAPPLICABLE
    }

    public Evidence release(ImageReference image, @Nullable String current, RegistryLookup<TagCatalogue> catalogue) {
        if (NumericVersion.tryParse(image.lookupTag()).isEmpty()) return Evidence.INAPPLICABLE;
        if (!(catalogue instanceof RegistryLookup.Available<TagCatalogue>(TagCatalogue tags)))
            return Evidence.INCONCLUSIVE;
        String latest = new ReleasePolicy().latest(image, current, tags);
        if (latest == null) return Evidence.NEGATIVE;
        Optional<NumericVersion> installed = NumericVersion.tryParse(current);
        if (installed.isEmpty()) return Evidence.INCONCLUSIVE;
        return NumericVersion.tryParse(latest).orElseThrow().compareTo(installed.get()) > 0
                ? Evidence.POSITIVE
                : Evidence.NEGATIVE;
    }

    public Evidence manifest(List<String> installedDigests, ManifestEvidence evidence) {
        if (!(evidence.tagged() instanceof RegistryLookup.Available<ManifestMetadata>(ManifestMetadata remote)))
            return Evidence.INCONCLUSIVE;
        if (remote.kind() == ManifestMetadata.Kind.UNKNOWN) return Evidence.INCONCLUSIVE;
        if (installedDigests.contains(remote.digest())) return Evidence.NEGATIVE;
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
     * What the update is, or null when there is none. A higher release wins over a changed image. A changed image is
     * compared by the versions that the installed image and its replacement declare.
     */
    public @Nullable UpdateKind kind(
            Evidence release,
            Evidence manifest,
            @Nullable DeclaredVersion installed,
            @Nullable DeclaredVersion replacement) {
        if (release == Evidence.POSITIVE) return UpdateKind.NEWER_VERSION;
        if (manifest != Evidence.POSITIVE) return null;
        if (installed == null || replacement == null) return UpdateKind.CHANGED;
        if (replacement.number().compareTo(installed.number()) > 0) return UpdateKind.NEWER_VERSION;
        return replacement.sameVersionAs(installed) ? UpdateKind.REBUILT : UpdateKind.CHANGED;
    }
}
