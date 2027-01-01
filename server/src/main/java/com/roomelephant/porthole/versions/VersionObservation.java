package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.fleet.ContainerInspection;
import com.roomelephant.porthole.shared.ImageReference;
import java.util.*;
import java.util.stream.Stream;
import org.jspecify.annotations.*;

/**
 * Retained remote facts scoped to one installed image identity. {@code declaredVersion} is what the
 * installed image itself declares, and {@code replacement} describes the image its tag now names, when that was read.
 * {@code latest} is what the repository's {@code latest} image states, when only that can tell whether there is a newer
 * version. {@code releases} is where to read about each update.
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
        @Nullable RegistryLookup<ImageMetadata> latest,
        Map<UpdateKind, ReleaseLink> releases) {
    static final String LATEST_TAG = "latest";

    private static final UpdatePolicy POLICY = new UpdatePolicy();
    private static final InstalledVersionDetector DETECTOR = new InstalledVersionDetector();

    public VersionObservation {
        installedDigests = List.copyOf(installedDigests);
        releases = Map.copyOf(releases);
    }

    boolean belongsTo(@Nullable String reference, String id) {
        return !id.isBlank() && id.equals(imageId) && Objects.equals(reference, image);
    }

    /** Only the image of another platform changed behind the tag. */
    VersionObservation withSamePlatformImage() {
        return new VersionObservation(
                image,
                imageId,
                currentVersion,
                installedDigests,
                catalogue,
                manifests == null ? null : manifests.withSamePlatformImage(),
                declaredVersion,
                replacement,
                latest,
                releases);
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
                latest,
                releases);
    }

    VersionObservation withLatest(RegistryLookup<ImageMetadata> stated) {
        return new VersionObservation(
                image,
                imageId,
                currentVersion,
                installedDigests,
                catalogue,
                manifests,
                declaredVersion,
                replacement,
                stated,
                releases);
    }

    VersionObservation withReleases(Map<UpdateKind, ReleaseLink> links) {
        return new VersionObservation(
                image,
                imageId,
                currentVersion,
                installedDigests,
                catalogue,
                manifests,
                declaredVersion,
                replacement,
                latest,
                links);
    }

    /** The digest of the image that replaced the installed one, when no tag to change to explains the update already. */
    Optional<String> undescribedReplacement() {
        Optional<ImageReference> reference = checkedReference();
        if (reference.isEmpty()
                || manifests == null
                || hasTag(offered(reference.get()).minor())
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
    boolean isSameUpdateAs(VersionObservation other, VersionUpdate update) {
        return Objects.equals(image, other.image)
                && Objects.equals(imageId, other.imageId)
                && Objects.equals(replacement, other.replacement)
                && other.toVersionInfo().updates().stream()
                        .anyMatch(theirs -> theirs.kind() == update.kind()
                                && Objects.equals(theirs.version(), update.version())
                                && Objects.equals(theirs.tag(), update.tag()));
    }

    public VersionInfo toVersionInfo() {
        Optional<ImageReference> reference = checkedReference();
        if (reference.isEmpty()) return new VersionInfo(currentVersion, false, List.of());
        TagUpdates offered = offered(reference.get());
        VersionUpdate changed = hasTag(offered.minor()) ? null : changedImage(reference.get(), offered);
        boolean changedMajor = changed != null && changed.kind() == UpdateKind.NEW_MAJOR_VERSION;
        VersionUpdate minor =
                changed != null && !changedMajor ? changed : update(UpdateKind.NEWER_VERSION, offered.minor());
        // The tags know the newest major version, but one that can be pulled wins over one that can't.
        VersionUpdate major = changedMajor && !hasTag(offered.major())
                ? changed
                : update(UpdateKind.NEW_MAJOR_VERSION, offered.major());
        return new VersionInfo(
                currentVersion,
                isChecked(reference.get()),
                Stream.of(minor, major).filter(Objects::nonNull).toList());
    }

    /** The update behind the tag itself. It also names a higher version that has no tag to change to. */
    private @Nullable VersionUpdate changedImage(ImageReference reference, TagUpdates offered) {
        ContainerInspection replaced = replacement == null
                ? null
                : new ContainerInspection(image, null, replacement.environment(), replacement.labels());
        DeclaredVersion version = replaced == null
                ? null
                : confirmed(reference, DETECTOR.declared(replaced).orElse(null));
        UpdateKind kind = POLICY.kind(manifest(), confirmed(reference, declaredVersion), version);
        if (kind == null) return null;
        boolean major = kind == UpdateKind.NEW_MAJOR_VERSION;
        boolean newer = major || kind == UpdateKind.NEWER_VERSION;
        return new VersionUpdate(
                kind,
                newer && replaced != null && version != null ? displayed(replaced, version) : null,
                reference.lookupTag(),
                false,
                newest(major ? offered.major() : offered.minor(), newer ? version : null),
                releases.get(kind));
    }

    private static @Nullable String newest(TagUpdates.@Nullable Found offered, @Nullable DeclaredVersion than) {
        if (offered == null) return null;
        boolean higher = than == null
                || TagShape.tryParse(offered.version())
                        .filter(shape -> shape.version().compareTo(than.number()) > 0)
                        .isPresent();
        return higher ? offered.version() : null;
    }

    private @Nullable VersionUpdate update(UpdateKind kind, TagUpdates.@Nullable Found found) {
        if (found == null) return null;
        return new VersionUpdate(
                kind, found.version(), found.tag(), found.variantChanged(), found.newestVersion(), releases.get(kind));
    }

    private static boolean hasTag(TagUpdates.@Nullable Found found) {
        return found != null && found.tag() != null;
    }

    private TagUpdates offered(ImageReference reference) {
        Optional<TagShape> pinned = TagShape.tryParse(reference.lookupTag());
        if (pinned.isEmpty() || catalogue == null) return TagUpdates.NONE;
        TagUpdates found = TagUpdates.find(pinned.get(), currentVersion, catalogue);
        return latest == null ? found : found.withLatest(pinned.get(), currentVersion, statedByLatest(), catalogue);
    }

    /** Whether only what {@code latest} states can tell if there is a newer version. */
    boolean asksLatest() {
        Optional<TagShape> pinned =
                checkedReference().map(ImageReference::lookupTag).flatMap(TagShape::tryParse);
        return pinned.isPresent()
                && catalogue != null
                && TagUpdates.find(pinned.get(), currentVersion, catalogue)
                        .asksLatest(pinned.get(), currentVersion, catalogue);
    }

    /** The versions that {@code latest} states, or none when it wasn't read. */
    List<String> statedByLatest() {
        if (image == null || !(latest instanceof RegistryLookup.Available<ImageMetadata>(ImageMetadata metadata)))
            return List.of();
        String repository = ImageReference.tryParse(image).orElseThrow().canonicalRepository();
        return DETECTOR.statedVersions(new ContainerInspection(
                repository + ":" + LATEST_TAG, null, metadata.environment(), metadata.labels()));
    }

    /** A tag with a version is compared with the other tags, and any other one with the image it now names. */
    private boolean isChecked(ImageReference reference) {
        Optional<TagShape> pinned = TagShape.tryParse(reference.lookupTag());
        boolean digestsCompared = manifest() != UpdatePolicy.Evidence.INCONCLUSIVE;
        if (pinned.isEmpty()) return digestsCompared;
        return catalogue != null
                && (digestsCompared || !pinned.get().isSingleNumber())
                // One that doesn't exist, or states no version, is an answer too.
                && !(latest instanceof RegistryLookup.Unavailable<ImageMetadata>);
    }

    private Optional<ImageReference> checkedReference() {
        return ImageReference.tryParse(image).filter(reference -> reference.isMutable() && !installedDigests.isEmpty());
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
