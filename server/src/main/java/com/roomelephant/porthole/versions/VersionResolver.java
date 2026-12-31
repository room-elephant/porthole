package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.fleet.*;
import com.roomelephant.porthole.shared.ImageReference;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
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
        if (replacement.isPresent()
                && registry.readImage(reference.get(), replacement.get(), installed.os(), installed.architecture())
                        instanceof RegistryLookup.Available<ImageMetadata>(ImageMetadata metadata))
            observation = observation.withReplacement(metadata);
        VersionObservation result = observation;
        VersionInfo info = result.toVersionInfo();
        if (info.updates().isEmpty()) return result;
        VersionUpdate update = info.updates().getFirst();
        AtomicBoolean unknownImage = new AtomicBoolean();
        ReleaseLink link = releaseLinks.find(
                reference.get(),
                inspection.labels(),
                installed.labels(),
                update.version(),
                () -> statedByUpdate(reference.get(), installed, matching, result, update.version(), unknownImage));
        // Only when the registry didn't say which image the update is: if it did, the link is already right for it.
        ReleaseLink before = previous == null ? null : previous.releases().get(update.kind());
        boolean keepPrevious = unknownImage.get()
                && link != null
                && !link.exact()
                && before != null
                && before.exact()
                && result.isSameUpdateAs(previous, update);
        ReleaseLink chosen = keepPrevious ? before : link;
        return chosen == null ? result : result.withReleases(Map.of(update.kind(), chosen));
    }

    /** The versions that the image to update to states, without those that can't be the update's. */
    private List<String> statedByUpdate(
            ImageReference reference,
            ImageInspection installed,
            List<String> installedDigests,
            VersionObservation observation,
            @Nullable String latest,
            AtomicBoolean unknownImage) {
        List<String> stated;
        if (observation.replacement() == null) {
            stated = statedByRelease(reference, installed, installedDigests, latest, unknownImage);
        } else {
            // The same version as before names the release that is already running.
            List<String> running = detector.statedVersions(new ContainerInspection(
                    observation.image(), observation.imageId(), installed.environment(), installed.labels()));
            stated = observation.statedByReplacement().stream()
                    .filter(version -> !running.contains(version))
                    .toList();
        }
        Optional<NumericVersion> release = NumericVersion.leading(latest);
        // Images inherit labels, so another version may be the base image's.
        return stated.stream()
                .filter(version -> release.isEmpty()
                        || NumericVersion.leading(version)
                                .filter(number -> number.refines(release.get()))
                                .isPresent())
                .toList();
    }

    /** What the image tagged with the version to update to states. */
    private List<String> statedByRelease(
            ImageReference reference,
            ImageInspection installed,
            List<String> installedDigests,
            @Nullable String latest,
            AtomicBoolean unknownImage) {
        if (latest == null) return List.of();
        ImageReference updated = new ImageReference(reference.registry(), reference.repository(), latest, null);
        RegistryLookup<ManifestMetadata> tagged =
                registry.readManifests(updated, installedDigests).tagged();
        if (!(tagged instanceof RegistryLookup.Available<ManifestMetadata>(ManifestMetadata manifest))) {
            unknownImage.set(true);
            return List.of();
        }
        if (registry.readImage(updated, manifest.digest(), installed.os(), installed.architecture())
                instanceof RegistryLookup.Available<ImageMetadata>(ImageMetadata metadata))
            return detector.statedVersions(new ContainerInspection(
                    updated.canonicalRepository() + ":" + latest, null, metadata.environment(), metadata.labels()));
        return List.of();
    }
}
