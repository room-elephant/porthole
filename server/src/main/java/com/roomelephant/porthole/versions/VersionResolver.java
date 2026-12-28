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
    private final InstalledVersionDetector detector = new InstalledVersionDetector();
    private final UpdatePolicy policy = new UpdatePolicy();

    public VersionResolver(DockerOperations docker, RegistryOperations registry) {
        this.docker = docker;
        this.registry = registry;
    }

    public void invalidateRegistryCache() {
        registry.invalidateCache();
    }

    public VersionObservation resolve(ContainerKey key, @Nullable VersionObservation previous) {
        ContainerInspection inspection = docker.inspectContainer(key);
        String image = inspection.image();
        String current = detector.detect(inspection);
        Optional<ImageReference> reference = ImageReference.tryParse(image).filter(ImageReference::isMutable);
        if (reference.isEmpty())
            return new VersionObservation(image, inspection.imageId(), current, List.of(), null, null, null, null);
        ImageInspection installed = docker.inspectImage(key.sourceId(), inspection.imageId());
        List<String> matching = reference.get().matchingDigests(installed.repoDigests());
        if (matching.isEmpty())
            return new VersionObservation(image, inspection.imageId(), current, matching, null, null, null, null);
        TagCatalogue catalogue = null;
        ManifestEvidence conclusive = null;
        if (previous != null && previous.belongsTo(image, inspection.imageId())) {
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
                inspection.imageId(),
                current,
                matching,
                catalogue,
                conclusive,
                // Not the container's own settings: the replacement is read without them.
                detector.declared(new ContainerInspection(
                                image, inspection.imageId(), installed.environment(), installed.labels()))
                        .orElse(null),
                null);
        Optional<String> replacement = observation.undescribedReplacement();
        if (replacement.isPresent()
                && registry.readImage(reference.get(), replacement.get(), installed.os(), installed.architecture())
                        instanceof RegistryLookup.Available<ImageMetadata>(ImageMetadata metadata))
            return observation.withReplacement(metadata);
        return observation;
    }
}
