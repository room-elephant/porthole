package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.fleet.*;
import com.roomelephant.porthole.shared.ImageReference;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.Collectors;
import org.jspecify.annotations.*;
import org.springframework.stereotype.Service;

@Service
@NullMarked
public class VersionResolver {
    private final DockerOperations docker;
    private final RegistryOperations registry;
    private final ReleaseLinks releaseLinks;
    private final InstalledVersionDetector detector = new InstalledVersionDetector();
    private final UpdatePolicy policy = new UpdatePolicy();

    public VersionResolver(DockerOperations docker, RegistryOperations registry, ReleaseLinks releaseLinks) {
        this.docker = docker;
        this.registry = registry;
        this.releaseLinks = releaseLinks;
    }

    public void invalidateRegistryCache() {
        registry.invalidateCache();
        releaseLinks.invalidateCache();
    }

    public VersionObservation resolve(ContainerKey key, @Nullable VersionObservation previous) {
        ContainerInspection inspection = docker.inspectContainer(key);
        String image = inspection.image();
        String imageId = inspection.imageId();
        String current = detector.detect(inspection);
        Optional<ImageReference> reference = ImageReference.tryParse(image).filter(ImageReference::isMutable);
        if (reference.isEmpty() || imageId == null)
            return new VersionObservation(image, imageId, current, List.of(), null, null, null, null, null, Map.of());
        ImageInspection installed = docker.inspectImage(key.sourceId(), imageId);
        List<String> matching = reference.get().matchingDigests(installed.repoDigests());
        if (matching.isEmpty())
            return new VersionObservation(image, imageId, current, matching, null, null, null, null, null, Map.of());
        TagCatalogue catalogue = null;
        ManifestEvidence conclusive = null;
        if (previous != null && previous.belongsTo(image, imageId)) {
            catalogue = previous.catalogue();
            conclusive = previous.manifests();
        }
        RegistryLookup<TagCatalogue> releases = registry.listTags(reference.get());
        ManifestEvidence manifest = registry.readManifests(reference.get(), matching);
        if (releases instanceof RegistryLookup.Available<TagCatalogue>(TagCatalogue freshCatalogue)) {
            catalogue = freshCatalogue;
        }
        UpdatePolicy.Evidence change = policy.manifest(matching, manifest);
        if (change == UpdatePolicy.Evidence.POSITIVE || change == UpdatePolicy.Evidence.NEGATIVE) {
            conclusive = manifest;
        }
        VersionObservation observation = new VersionObservation(
                image,
                imageId,
                current,
                matching,
                catalogue,
                conclusive,
                // Not the container's own settings: the replacement is read without them.
                detector.declared(new ContainerInspection(image, imageId, installed.environment(), installed.labels()))
                        .orElse(null),
                null,
                null,
                Map.of());
        Optional<String> replacement = observation.undescribedReplacement();
        if (replacement.isPresent()) {
            if (isSameForHost(reference.get(), replacement.get(), inspection, installed, matching))
                observation = observation.withSamePlatformImage();
            else if (registry.readImage(reference.get(), replacement.get(), installed.os(), installed.architecture())
                    instanceof RegistryLookup.Available<ImageMetadata>(ImageMetadata metadata))
                observation = observation.withReplacement(metadata);
        }
        observation = withLatest(observation, reference.get(), matching, installed, previous);
        Map<UpdateKind, ReleaseLink> links = new EnumMap<>(UpdateKind.class);
        for (VersionUpdate update : observation.toVersionInfo().updates()) {
            ReleaseLink link = findRelease(
                    reference.get(), inspection.labels(), installed, matching, observation, update, previous);
            if (link != null) links.put(update.kind(), link);
        }
        return observation.withReleases(links);
    }

    /**
     * Whether the index that the tag now names holds the image that the container runs, so that only another platform's
     * changed. When Docker doesn't name that image, the old index must hold the same ones for the host's platform.
     */
    private boolean isSameForHost(
            ImageReference reference,
            String replacement,
            ContainerInspection container,
            ImageInspection installed,
            List<String> installedDigests) {
        if (!(registry.readContents(reference, replacement)
                instanceof RegistryLookup.Available<ManifestContents>(ManifestContents current))) return false;
        String running = container.manifestDigest();
        if (running != null) return current.holds(running);
        // The image is then the whole index, which may have been pulled for several platforms.
        if (installedDigests.contains(container.imageId())) return false;
        Set<String> images = imagesForHost(current, installed);
        return !images.isEmpty()
                && installedDigests.stream()
                        .anyMatch(digest -> registry.readContents(reference, digest)
                                        instanceof RegistryLookup.Available<ManifestContents>(ManifestContents before)
                                && images.equals(imagesForHost(before, installed)));
    }

    private static Set<String> imagesForHost(ManifestContents index, ImageInspection host) {
        return index.imagesFor(host.os(), host.architecture(), host.variant()).stream()
                .map(ManifestContents.PlatformImage::digest)
                .collect(Collectors.toSet());
    }

    /** Adds what {@code latest} states, when only that can tell whether there is a newer version. */
    private VersionObservation withLatest(
            VersionObservation observation,
            ImageReference reference,
            List<String> installedDigests,
            ImageInspection installed,
            @Nullable VersionObservation previous) {
        if (!observation.asksLatest()) return observation;
        RegistryLookup<ImageMetadata> latest = readLatest(reference, installedDigests, installed);
        // A failed read doesn't take back what an earlier one said.
        if (previous != null
                && latest instanceof RegistryLookup.Unavailable<ImageMetadata>
                && previous.belongsTo(observation.image(), Objects.requireNonNull(observation.imageId()))) {
            RegistryLookup<ImageMetadata> before = previous.latest();
            if (before != null) return observation.withLatest(before);
        }
        return observation.withLatest(latest);
    }

    private RegistryLookup<ImageMetadata> readLatest(
            ImageReference reference, List<String> installedDigests, ImageInspection installed) {
        ImageReference latest =
                new ImageReference(reference.registry(), reference.repository(), VersionObservation.LATEST_TAG, null);
        return switch (registry.readManifests(latest, installedDigests).tagged()) {
            case RegistryLookup.Available<ManifestMetadata>(ManifestMetadata manifest) ->
                registry.readImage(latest, manifest.digest(), installed.os(), installed.architecture());
            case RegistryLookup.Missing<ManifestMetadata> _ -> new RegistryLookup.Missing<>();
            case RegistryLookup.Unsupported<ManifestMetadata> _ -> new RegistryLookup.Unsupported<>();
            case RegistryLookup.Unavailable<ManifestMetadata>(String reason) ->
                new RegistryLookup.Unavailable<>(reason);
        };
    }

    private @Nullable ReleaseLink findRelease(
            ImageReference reference,
            Map<String, String> containerLabels,
            ImageInspection installed,
            List<String> installedDigests,
            VersionObservation observation,
            VersionUpdate update,
            @Nullable VersionObservation previous) {
        AtomicBoolean unknownImage = new AtomicBoolean();
        ReleaseLink link = releaseLinks.find(
                reference,
                containerLabels,
                installed.labels(),
                releaseName(reference, update),
                () -> statedByUpdate(reference, installed, installedDigests, observation, update, unknownImage));
        if (previous == null || link == null || link.exact() || !unknownImage.get()) return link;
        // Only when the registry didn't say which image the update is: if it did, the link is already right for it.
        ReleaseLink before = previous.releases().get(update.kind());
        return before != null && before.exact() && observation.isSameUpdateAs(previous, update) ? before : link;
    }

    /** The version as its release is most likely tagged: as the image's tag, when that is only a version. */
    private static @Nullable String releaseName(ImageReference reference, VersionUpdate update) {
        return !changesTheTagsImage(reference, update)
                        && TagShape.tryParse(update.tag())
                                .filter(TagShape::isPlain)
                                .isPresent()
                ? update.tag()
                : update.version();
    }

    /** Whether the update is what the container's own tag now names. */
    private static boolean changesTheTagsImage(ImageReference reference, VersionUpdate update) {
        return Objects.equals(update.tag(), reference.lookupTag());
    }

    /** The versions that the image to update to states, without those that can't be the update's. */
    private List<String> statedByUpdate(
            ImageReference reference,
            ImageInspection installed,
            List<String> installedDigests,
            VersionObservation observation,
            VersionUpdate update,
            AtomicBoolean unknownImage) {
        String tag = update.tag();
        List<String> stated;
        if (changesTheTagsImage(reference, update)) {
            // The same version as before names the release that is already running.
            List<String> running = detector.statedVersions(new ContainerInspection(
                    observation.image(), observation.imageId(), installed.environment(), installed.labels()));
            stated = observation.statedByReplacement().stream()
                    .filter(version -> !running.contains(version))
                    .toList();
        } else if (tag == null) {
            stated = observation.statedByLatest();
        } else {
            stated = statedByRelease(reference, installed, installedDigests, tag, unknownImage);
        }
        Optional<NumericVersion> release = TagShape.tryParse(update.version()).map(TagShape::version);
        // Images inherit labels, so another version may be the base image's.
        return stated.stream()
                .filter(version -> release.isEmpty()
                        || NumericVersion.leading(version)
                                .filter(number -> number.refines(release.get()))
                                .isPresent())
                .toList();
    }

    /** What the image to change to states. */
    private List<String> statedByRelease(
            ImageReference reference,
            ImageInspection installed,
            List<String> installedDigests,
            String tag,
            AtomicBoolean unknownImage) {
        ImageReference updated = new ImageReference(reference.registry(), reference.repository(), tag, null);
        RegistryLookup<ManifestMetadata> tagged =
                registry.readManifests(updated, installedDigests).tagged();
        if (!(tagged instanceof RegistryLookup.Available<ManifestMetadata>(ManifestMetadata manifest))) {
            unknownImage.set(true);
            return List.of();
        }
        if (registry.readImage(updated, manifest.digest(), installed.os(), installed.architecture())
                instanceof RegistryLookup.Available<ImageMetadata>(ImageMetadata metadata))
            return detector.statedVersions(new ContainerInspection(
                    updated.canonicalRepository() + ":" + tag, null, metadata.environment(), metadata.labels()));
        return List.of();
    }
}
