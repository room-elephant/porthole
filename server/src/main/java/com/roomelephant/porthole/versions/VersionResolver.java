package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.fleet.*;
import com.roomelephant.porthole.shared.ImageReference;
import java.util.*;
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
            return new VersionObservation(image, imageId, current, List.of(), null, null, null, null, null);
        ImageInspection installed = docker.inspectImage(key.sourceId(), imageId);
        List<String> matching = reference.get().matchingDigests(installed.repoDigests());
        if (matching.isEmpty())
            return new VersionObservation(image, imageId, current, matching, null, null, null, null, null);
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
                null);
        Optional<String> replacement = observation.undescribedReplacement();
        if (replacement.isPresent()
                && registry.readImage(reference.get(), replacement.get(), installed.os(), installed.architecture())
                        instanceof RegistryLookup.Available<ImageMetadata>(ImageMetadata metadata))
            observation = observation.withReplacement(metadata);
        VersionObservation result = observation;
        VersionInfo info = result.toVersionInfo();
        if (info.update() == null) return result;
        ReleaseLink link = releaseLinks.find(
                reference.get(),
                inspection.labels(),
                installed.labels(),
                info.latestVersion(),
                () -> statedByUpdate(reference.get(), installed, matching, result, info.latestVersion()));
        // GitHub or the registry may just be unreachable, and a release that was found is hardly ever deleted.
        boolean keepPrevious = link != null
                && !link.exact()
                && previous != null
                && previous.releases() != null
                && previous.releases().exact()
                && result.isSameUpdateAs(previous);
        return result.withReleases(keepPrevious ? previous.releases() : link);
    }

    /** The full version that the image to update to states, unless it can't be the update's. */
    private Optional<String> statedByUpdate(
            ImageReference reference,
            ImageInspection installed,
            List<String> installedDigests,
            VersionObservation observation,
            @Nullable String latest) {
        // The same version as before names the release that is already running.
        Optional<String> stated = observation.replacement() == null
                ? statedByRelease(reference, installed, installedDigests, latest)
                : observation
                        .statedByReplacement()
                        .filter(version ->
                                !Optional.of(version).equals(InstalledVersionDetector.stated(installed.labels())));
        Optional<NumericVersion> release = NumericVersion.leading(latest);
        // Images inherit labels, so another version may be the base image's.
        return stated.filter(version -> release.isEmpty()
                || NumericVersion.leading(version)
                        .filter(number -> number.refines(release.get()))
                        .isPresent());
    }

    /** What the image tagged with the version to update to states. */
    private Optional<String> statedByRelease(
            ImageReference reference,
            ImageInspection installed,
            List<String> installedDigests,
            @Nullable String latest) {
        if (latest == null) return Optional.empty();
        ImageReference updated = new ImageReference(reference.registry(), reference.repository(), latest, null);
        if (registry.readManifests(updated, installedDigests).tagged()
                        instanceof RegistryLookup.Available<ManifestMetadata>(ManifestMetadata manifest)
                && registry.readImage(updated, manifest.digest(), installed.os(), installed.architecture())
                        instanceof RegistryLookup.Available<ImageMetadata>(ImageMetadata metadata))
            return InstalledVersionDetector.stated(metadata.labels());
        return Optional.empty();
    }
}
