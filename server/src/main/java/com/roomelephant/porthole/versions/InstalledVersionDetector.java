package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.fleet.*;
import com.roomelephant.porthole.shared.ImageReference;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import org.jspecify.annotations.*;

@NullMarked
public final class InstalledVersionDetector {
    private static final String LABEL_OCI_IMAGE_VERSION = "org.opencontainers.image.version";
    private static final String LABEL_IMAGE_VERSION = "version";
    /** A tag of this many numbers, such as 1.25, moves from patch to patch. */
    private static final int SHORT_TAG = 2;

    /**
     * Prefers what the image says about itself, unless its tag is a version and the image says something else: images
     * inherit version metadata from their base image. A build of a more precise version than the tag, such as 1.25.3-r1
     * for 1.25, gives that version without the build.
     */
    public @Nullable String detect(ContainerInspection inspection) {
        String imageFull = inspection.image();
        if (imageFull == null) return null;
        Optional<ImageReference> reference = ImageReference.tryParse(imageFull);
        String imageName = reference.map(ImageReference::leafName).orElse("Unknown");
        String tag = reference
                .map(ref -> ref.tag() != null ? ref.tag() : ref.lookupTag())
                .orElse(null);

        String envVersion = getVersionFromEnvVars(inspection.environment(), imageName);
        if (envVersion != null && agrees(envVersion, tag)) return envVersion;

        String labelVersion = getVersionFromLabels(inspection.labels());
        if (labelVersion != null && agrees(labelVersion, tag)) return labelVersion;

        Optional<NumericVersion> tagged = NumericVersion.tryParse(tag);
        return declared(inspection)
                .filter(version -> !tagged.equals(Optional.of(version.number())))
                .map(DeclaredVersion::display)
                .orElse(tag);
    }

    /**
     * The version the image states about itself, which may carry a suffix. Empty when it states none, or only repeats a
     * tag such as 1.25: neither says which patch is behind the tag.
     */
    public Optional<DeclaredVersion> declared(ContainerInspection inspection) {
        Optional<ImageReference> reference = ImageReference.tryParse(inspection.image());
        if (reference.isEmpty()) return Optional.empty();
        Optional<NumericVersion> tagged =
                NumericVersion.tryParse(reference.get().tag());
        // A tag such as 1.25-alpine is as short as 1.25.
        Optional<NumericVersion> started =
                NumericVersion.leading(reference.get().tag());
        return Stream.of(
                        DeclaredVersion.tryParse(getVersionFromEnvVars(
                                inspection.environment(), reference.get().leafName())),
                        DeclaredVersion.tryParse(getVersionFromLabels(inspection.labels())))
                .flatMap(Optional::stream)
                .filter(version -> tagged.isEmpty() || version.number().refines(tagged.get()))
                .filter(version -> started.isEmpty() || !repeatsShortTag(version.number(), started.get()))
                .findFirst();
    }

    private static boolean repeatsShortTag(NumericVersion version, NumericVersion tagged) {
        return tagged.components().size() <= SHORT_TAG && version.equals(tagged);
    }

    private static boolean agrees(String version, @Nullable String tag) {
        Optional<NumericVersion> tagged = NumericVersion.tryParse(tag);
        return tagged.isEmpty()
                || NumericVersion.tryParse(version)
                        .filter(candidate -> candidate.refines(tagged.get()))
                        .isPresent();
    }

    private @Nullable String getVersionFromEnvVars(List<String> envs, String imageName) {

        String targetEnv = imageName.toUpperCase(java.util.Locale.ROOT).replaceAll("[^A-Z0-9]", "_") + "_VERSION=";
        String generic = null;
        for (String env : envs) {
            if (env.startsWith(targetEnv)) {
                String value = nonBlank(env.substring(targetEnv.length()));
                if (value != null) return value;
            }
            if (env.startsWith("VERSION=") && generic == null) generic = nonBlank(env.substring("VERSION=".length()));
        }
        return generic;
    }

    /**
     * The versions an image states, most exact first: its standard label as written, then the declared one. Either may
     * be the base image's.
     */
    List<String> statedVersions(ContainerInspection inspection) {
        return Stream.concat(
                        stated(inspection.labels()).stream(),
                        declared(inspection).map(DeclaredVersion::display).stream())
                .distinct()
                .toList();
    }

    /** The version an image states in the standard label, exactly as it is. */
    private static Optional<String> stated(Map<String, String> labels) {
        return Optional.ofNullable(nonBlank(labels.get(LABEL_OCI_IMAGE_VERSION)));
    }

    private static @Nullable String nonBlank(@Nullable String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private @Nullable String getVersionFromLabels(@Nullable Map<String, String> labels) {
        if (labels == null) {
            return null;
        }
        String ociVersion = stated(labels).orElse(null);
        return ociVersion != null ? ociVersion : nonBlank(labels.get(LABEL_IMAGE_VERSION));
    }
}
