package com.roomelephant.porthole.versions.registry;

import com.github.benmanes.caffeine.cache.*;
import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.*;
import com.roomelephant.porthole.versions.RegistryOperations;
import java.time.Duration;
import java.util.*;
import org.jspecify.annotations.*;

@NullMarked
public final class RegistryOperationsAdapter implements RegistryOperations {
    private static final int MANIFEST_ENTRIES = 1_000;
    private static final int IMAGE_ENTRIES = 1_000;

    private final List<RegistryClient> clients;
    /**
     * How long failed catalogue and image reads, and all manifest reads, are shared. Long enough that containers checked in one run
     * (often replicas of one image) share a lookup; short enough that a failure is retried on the next run.
     */
    static final Duration SHARED_LOOKUP = Duration.ofMinutes(1);

    private final Cache<String, RegistryLookup<TagCatalogue>> catalogues;
    private final Cache<ManifestKey, RegistryLookup<ManifestMetadata>> manifests;
    private final Cache<DigestKey, RegistryLookup<ManifestContents>> contents;
    private final Cache<DigestKey, RegistryLookup<ImageMetadata>> configs;

    public RegistryOperationsAdapter(List<RegistryClient> clients, RegistryProperties.Cache cache) {
        this(clients, cache, Ticker.systemTicker());
    }

    RegistryOperationsAdapter(List<RegistryClient> clients, RegistryProperties.Cache cache, Ticker ticker) {
        this.clients = List.copyOf(clients);
        long complete = cache.ttl().toNanos();
        long shared = Math.min(complete, SHARED_LOOKUP.toNanos());
        this.catalogues = Caffeine.newBuilder()
                .ticker(ticker)
                .maximumSize(cache.versionMaxSize())
                .expireAfter(Expiry.<String, RegistryLookup<TagCatalogue>>writing((_, lookup) ->
                        Duration.ofNanos(lookup instanceof RegistryLookup.Available<TagCatalogue> ? complete : shared)))
                .build();
        this.manifests = Caffeine.newBuilder()
                .ticker(ticker)
                .maximumSize(MANIFEST_ENTRIES)
                .expireAfterWrite(Duration.ofNanos(shared))
                .build();
        this.contents = immutableCache(ticker, shared);
        this.configs = immutableCache(ticker, shared);
    }

    // What a digest names never changes, so a successful read is kept, even when the cache is invalidated: manifest
    // reads count towards Docker Hub's anonymous pull limit.
    private static <K, T> Cache<K, RegistryLookup<T>> immutableCache(Ticker ticker, long failureNanos) {
        return Caffeine.newBuilder()
                .ticker(ticker)
                .maximumSize(IMAGE_ENTRIES)
                .expireAfter(Expiry.<K, RegistryLookup<T>>writing((_, lookup) -> Duration.ofNanos(
                        lookup instanceof RegistryLookup.Available<T> ? Long.MAX_VALUE : failureNanos)))
                .build();
    }

    private static <K, T> void dropFailures(Cache<K, RegistryLookup<T>> cache) {
        cache.asMap().values().removeIf(lookup -> !(lookup instanceof RegistryLookup.Available<T>));
    }

    // A complete catalogue is kept for the cache TTL; a failed one only briefly, so concurrent checks of one
    // repository wait for a single fetch instead of each repeating it.
    @Override
    public RegistryLookup<TagCatalogue> listTags(ImageReference image) {
        RegistryClient client = clientFor(image);
        if (client == null) return new RegistryLookup.Unsupported<>();
        return catalogues.get(image.canonicalRepository(), _ -> client.listTags(image));
    }

    @Override
    public ManifestEvidence readManifests(ImageReference image, List<String> installedDigests) {
        RegistryClient client = clientFor(image);
        if (client == null) return new ManifestEvidence(new RegistryLookup.Unsupported<>(), Map.of());
        if (installedDigests.isEmpty())
            return new ManifestEvidence(new RegistryLookup.Unavailable<>("No installed repository digest"), Map.of());
        RegistryLookup<ManifestMetadata> tagged =
                readManifest(client, image, Objects.requireNonNull(image.lookupTag()));
        if (!(tagged instanceof RegistryLookup.Available<ManifestMetadata>(ManifestMetadata remote))
                || remote.kind() == ManifestMetadata.Kind.UNKNOWN
                || installedDigests.contains(remote.digest())) return new ManifestEvidence(tagged, Map.of());
        Map<String, RegistryLookup<ManifestMetadata>> installed = new LinkedHashMap<>();
        String algorithm = remote.digest().split(":", 2)[0];
        for (String digest : installedDigests) {
            if (ImageReference.tryParse("image@" + digest).isPresent() && digest.split(":", 2)[0].equals(algorithm))
                installed.put(digest, readManifest(client, image, digest));
        }
        return new ManifestEvidence(tagged, installed);
    }

    // Each step is cached apart, so a failing one doesn't repeat those before it.
    @Override
    public RegistryLookup<ImageMetadata> readImage(
            ImageReference image, String digest, @Nullable String os, @Nullable String architecture) {
        return switch (readContents(image, digest)) {
            case RegistryLookup.Available<ManifestContents>(ManifestContents found) -> {
                String config = found.config();
                if (config != null) yield readConfig(image, config);
                List<ManifestContents.PlatformImage> images = found.imagesFor(os, architecture, null);
                yield images.isEmpty()
                        ? new RegistryLookup.Available<>(new ImageMetadata(List.of(), Map.of()))
                        : readSingleImage(image, images.getFirst().digest());
            }
            case RegistryLookup.Missing<ManifestContents> _ -> new RegistryLookup.Missing<>();
            case RegistryLookup.Unsupported<ManifestContents> _ -> new RegistryLookup.Unsupported<>();
            case RegistryLookup.Unavailable<ManifestContents>(String reason) ->
                new RegistryLookup.Unavailable<>(reason);
        };
    }

    private RegistryLookup<ImageMetadata> readSingleImage(ImageReference image, String digest) {
        return switch (readContents(image, digest)) {
            case RegistryLookup.Available<ManifestContents>(ManifestContents found) -> {
                String config = found.config();
                yield config == null
                        ? new RegistryLookup.Unavailable<>("An index inside an index")
                        : readConfig(image, config);
            }
            case RegistryLookup.Missing<ManifestContents> _ -> new RegistryLookup.Missing<>();
            case RegistryLookup.Unsupported<ManifestContents> _ -> new RegistryLookup.Unsupported<>();
            case RegistryLookup.Unavailable<ManifestContents>(String reason) ->
                new RegistryLookup.Unavailable<>(reason);
        };
    }

    private RegistryLookup<ImageMetadata> readConfig(ImageReference image, String digest) {
        RegistryClient client = clientFor(image);
        if (client == null) return new RegistryLookup.Unsupported<>();
        return configs.get(new DigestKey(image.canonicalRepository(), digest), _ -> client.readConfig(image, digest));
    }

    @Override
    public RegistryLookup<ManifestContents> readContents(ImageReference image, String digest) {
        RegistryClient client = clientFor(image);
        if (client == null) return new RegistryLookup.Unsupported<>();
        return contents.get(
                new DigestKey(image.canonicalRepository(), digest), _ -> client.readContents(image, digest));
    }

    private RegistryLookup<ManifestMetadata> readManifest(
            RegistryClient client, ImageReference image, String reference) {
        return manifests.get(
                new ManifestKey(image.canonicalRepository(), reference), _ -> client.readManifest(image, reference));
    }

    @Override
    public void invalidateCache() {
        catalogues.invalidateAll();
        manifests.invalidateAll();
        dropFailures(contents);
        dropFailures(configs);
    }

    private record ManifestKey(String repository, String reference) {}

    private record DigestKey(String repository, String digest) {}

    private @Nullable RegistryClient clientFor(ImageReference image) {
        if (!image.isMutable()) return null;
        List<RegistryClient> matching =
                clients.stream().filter(client -> client.supports(image)).toList();
        if (matching.size() > 1)
            throw new IllegalStateException("Multiple registry providers handle " + image.registry());
        return matching.isEmpty() ? null : matching.getFirst();
    }
}
