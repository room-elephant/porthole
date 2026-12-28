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
        return declaredNumber(inspection)
                .filter(number -> !tagged.equals(Optional.of(number)))
                .map(NumericVersion::toString)
                .orElse(tag);
    }

    /**
     * The version number the image states about itself, without suffixes such as a build number. Empty when it states
     * none, since a tag does not say which version is behind it.
     */
    public Optional<NumericVersion> declaredNumber(ContainerInspection inspection) {
        Optional<ImageReference> reference = ImageReference.tryParse(inspection.image());
        if (reference.isEmpty()) return Optional.empty();
        Optional<NumericVersion> tagged =
                NumericVersion.tryParse(reference.get().tag());
        return Stream.of(
                        NumericVersion.leading(getVersionFromEnvVars(
                                inspection.environment(), reference.get().leafName())),
                        NumericVersion.leading(getVersionFromLabels(inspection.labels())))
                .flatMap(Optional::stream)
                .filter(number -> tagged.isEmpty() || number.refines(tagged.get()))
                .findFirst();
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

    private @Nullable String nonBlank(@Nullable String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private @Nullable String getVersionFromLabels(@Nullable Map<String, String> labels) {
        if (labels == null) {
            return null;
        }
        String ociVersion = nonBlank(labels.get(LABEL_OCI_IMAGE_VERSION));
        return ociVersion != null ? ociVersion : nonBlank(labels.get(LABEL_IMAGE_VERSION));
    }
}
