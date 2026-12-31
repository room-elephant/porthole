package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.fleet.ContainerInspection;
import com.roomelephant.porthole.shared.ImageReference;
import java.util.*;
import org.jspecify.annotations.*;

/**
 * Retained remote facts scoped to one installed image identity. {@code declaredVersion} is what the
 * installed image itself declares, and {@code replacement} describes the image its tag now names, when that was read.
 * {@code releases} is where to read about the update, if there is one.
 */
@NullMarked
public record VersionObservation(
        @Nullable String image,
        @Nullable String imageId,
        @Nullable String currentVersion,
        List<String> installedDigests,
        @Nullable TagCatalogue catalogue,
        @Nullable ManifestEvidence manifests,
        @Nullable DeclaredVersion declaredVersion,
        @Nullable ImageMetadata replacement,
        @Nullable ReleaseLink releases) {
    private static final UpdatePolicy POLICY = new UpdatePolicy();
    private static final InstalledVersionDetector DETECTOR = new InstalledVersionDetector();

    public VersionObservation {
        installedDigests = List.copyOf(installedDigests);
    }

    boolean belongsTo(@Nullable String reference, String id) {
        return !id.isBlank() && id.equals(imageId) && Objects.equals(reference, image);
    }

    VersionObservation withReplacement(ImageMetadata metadata) {
        return new VersionObservation(
                image,
                imageId,
                currentVersion,
                installedDigests,
                catalogue,
                manifests,
                declaredVersion,
                metadata,
                releases);
    }

    VersionObservation withReleases(@Nullable ReleaseLink link) {
        return new VersionObservation(
                image,
                imageId,
                currentVersion,
                installedDigests,
                catalogue,
                manifests,
                declaredVersion,
                replacement,
                link);
    }

    /** The digest of the image that replaced the installed one, when no higher release explains the update already. */
    Optional<String> undescribedReplacement() {
        Optional<ImageReference> reference = checkedReference();
        if (reference.isEmpty()
                || manifests == null
                || release(reference.get()) == UpdatePolicy.Evidence.POSITIVE
                || manifest() != UpdatePolicy.Evidence.POSITIVE
                || !(manifests.tagged() instanceof RegistryLookup.Available<ManifestMetadata>(ManifestMetadata tagged)))
            return Optional.empty();
        return Optional.of(tagged.digest());
    }

    /**
     * The versions that the image behind the tag states, without those that may be the base image's: they must agree
     * with a numeric tag, and behind any other tag the repository must have a tag for them.
     */
    List<String> statedByReplacement() {
        Optional<ImageReference> reference = checkedReference();
        if (reference.isEmpty() || replacement == null) return List.of();
        Optional<NumericVersion> tagged =
                NumericVersion.tryParse(reference.get().lookupTag());
        return DETECTOR
                .statedVersions(new ContainerInspection(image, null, replacement.environment(), replacement.labels()))
                .stream()
                .filter(version -> NumericVersion.leading(version)
                        .filter(number -> tagged.map(number::refines)
                                .orElseGet(() -> catalogue != null && catalogue.mentions(number)))
                        .isPresent())
                .toList();
    }

    /** Whether both checks found the same update, as far as they know: a tag may have moved to another image. */
    boolean isSameUpdateAs(VersionObservation other) {
        VersionInfo mine = toVersionInfo();
        VersionInfo theirs = other.toVersionInfo();
        return Objects.equals(image, other.image)
                && Objects.equals(imageId, other.imageId)
                && mine.update() == theirs.update()
                && Objects.equals(mine.latestVersion(), theirs.latestVersion())
                && Objects.equals(replacement, other.replacement);
    }

    public VersionInfo toVersionInfo() {
        Optional<ImageReference> reference = checkedReference();
        if (reference.isEmpty()) return new VersionInfo(currentVersion, null, null, null);
        UpdatePolicy.Evidence release = release(reference.get());
        ContainerInspection replaced = replacement == null
                ? null
                : new ContainerInspection(image, null, replacement.environment(), replacement.labels());
        DeclaredVersion version = replaced == null
                ? null
                : confirmed(reference.get(), DETECTOR.declared(replaced).orElse(null));
        UpdateKind kind = POLICY.kind(release, manifest(), confirmed(reference.get(), declaredVersion), version);
        String latest;
        if (kind == null || release == UpdatePolicy.Evidence.POSITIVE) {
            latest = catalogue == null ? null : new ReleasePolicy().latest(reference.get(), currentVersion, catalogue);
        } else if (kind == UpdateKind.NEWER_VERSION && replaced != null && version != null) {
            latest = displayed(replaced, version);
        } else {
            latest = null;
        }
        return new VersionInfo(currentVersion, latest, kind, kind == null ? null : releases);
    }

    private Optional<ImageReference> checkedReference() {
        return ImageReference.tryParse(image).filter(reference -> reference.isMutable() && !installedDigests.isEmpty());
    }

    private UpdatePolicy.Evidence release(ImageReference reference) {
        RegistryLookup<TagCatalogue> releases = catalogue == null
                ? new RegistryLookup.Unavailable<>("No catalogue evidence")
                : new RegistryLookup.Available<>(catalogue);
        return POLICY.release(reference, currentVersion, releases);
    }

    private UpdatePolicy.Evidence manifest() {
        return manifests == null ? UpdatePolicy.Evidence.INCONCLUSIVE : POLICY.manifest(installedDigests, manifests);
    }

    // Behind a tag without a number, a version may be inherited from the base image, such as Ubuntu's 24.04. The app's
    // own versions are among its repository's tags.
    private @Nullable DeclaredVersion confirmed(ImageReference reference, @Nullable DeclaredVersion version) {
        if (version == null || NumericVersion.tryParse(reference.lookupTag()).isPresent()) return version;
        return catalogue != null && catalogue.mentions(version.number()) ? version : null;
    }

    // The detector may prefer a variable that names no version, such as VERSION=docker, which both images can share.
    private static String displayed(ContainerInspection replaced, DeclaredVersion version) {
        String detected = DETECTOR.detect(replaced);
        return detected != null
                        && NumericVersion.leading(detected)
                                .filter(version.number()::equals)
                                .isPresent()
                ? detected
                : version.display();
    }
}
