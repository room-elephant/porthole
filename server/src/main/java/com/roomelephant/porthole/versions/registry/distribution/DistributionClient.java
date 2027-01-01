package com.roomelephant.porthole.versions.registry.distribution;

import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.*;
import com.roomelephant.porthole.versions.registry.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.jspecify.annotations.*;
import org.springframework.http.*;
import org.springframework.web.client.RestClient;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.*;

@NullMarked
public final class DistributionClient {
    private static final String MANIFESTS = "manifests";
    private static final Set<String> INDEX_TYPES = Set.of(
            "application/vnd.oci.image.index.v1+json", "application/vnd.docker.distribution.manifest.list.v2+json");
    private static final Set<String> IMAGE_TYPES = Set.of(
            "application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json");
    private static final String ACCEPT = java.util.stream.Stream.concat(INDEX_TYPES.stream(), IMAGE_TYPES.stream())
            .sorted()
            .collect(java.util.stream.Collectors.joining(", "));
    private final RestClient http;
    private final ObjectMapper json;
    private final String registryUrl;
    private final BearerTokenClient tokens;

    public DistributionClient(RestClient http, ObjectMapper json, String registryUrl, BearerTokenClient tokens) {
        this.http = http;
        this.json = json;
        this.registryUrl = registryUrl;
        this.tokens = tokens;
    }

    public TagPage readTagPage(ImageReference image, URI page) {
        ResponseEntity<String> response = tokens.execute(
                image,
                token -> http.get()
                        .uri(page)
                        .headers(headers -> headers.setBearerAuth(token))
                        .retrieve()
                        .toEntity(String.class));
        JsonNode body = decode(response.getBody());
        JsonNode values = body.path("tags");
        if (!values.isArray()) throw new RegistryProtocolException("Missing registry tag list");
        List<String> tags = new ArrayList<>();
        for (JsonNode value : values) {
            if (!value.isString()) throw new RegistryProtocolException("Invalid registry tag entry");
            tags.add(value.asString());
        }
        String next = LinkHeaderParser.next(response.getHeaders().getOrEmpty(HttpHeaders.LINK));
        return new TagPage(tags, next == null ? null : TagPagination.resolve(page, next));
    }

    public RegistryLookup<ManifestMetadata> readManifest(ImageReference image, String reference) {
        return RegistryRequests.read(image.registry() + "/" + image.repository() + " manifest " + reference, () -> {
            ResponseEntity<Void> response = tokens.execute(
                    image,
                    token -> http.head()
                            .uri(registryUrl + image.repository() + "/manifests/" + reference)
                            .headers(headers -> headers.setBearerAuth(token))
                            .header(HttpHeaders.ACCEPT, ACCEPT)
                            .retrieve()
                            .toBodilessEntity());
            String digest = response.getHeaders().getFirst("Docker-Content-Digest");
            if (digest == null || ImageReference.tryParse("image@" + digest).isEmpty())
                throw new RegistryProtocolException("Missing or invalid manifest digest");
            MediaType type = response.getHeaders().getContentType();
            String mime = type == null ? "" : type.getType() + "/" + type.getSubtype();
            ManifestMetadata.Kind kind = ManifestMetadata.Kind.UNKNOWN;
            if (INDEX_TYPES.contains(mime)) {
                kind = ManifestMetadata.Kind.INDEX;
            } else if (IMAGE_TYPES.contains(mime)) {
                kind = ManifestMetadata.Kind.IMAGE;
            }
            return new ManifestMetadata(digest, kind);
        });
    }

    /** Finds the image config, through the index entry of the given platform when the digest names an index. */
    public RegistryLookup<Optional<String>> readConfigDigest(
            ImageReference image, String digest, @Nullable String os, @Nullable String architecture) {
        return RegistryRequests.read(image.registry() + "/" + image.repository() + " image " + digest, () -> {
            JsonNode manifest = readManifestBody(image, digest);
            if (manifest.path(MANIFESTS).isArray()) {
                List<String> entries = platformEntries(manifest.path(MANIFESTS), os, architecture);
                if (entries.isEmpty()) return Optional.empty();
                manifest = readManifestBody(image, entries.getFirst());
            }
            return Optional.of(requireDigest(manifest.path("config").path("digest")));
        });
    }

    public RegistryLookup<Set<String>> readPlatformImages(
            ImageReference image, String digest, String os, String architecture) {
        return RegistryRequests.read(
                image.registry() + "/" + image.repository() + " index " + digest,
                () -> Set.copyOf(platformEntries(readManifestBody(image, digest).path(MANIFESTS), os, architecture)));
    }

    public RegistryLookup<ImageMetadata> readConfig(ImageReference image, String configDigest) {
        return RegistryRequests.read(
                image.registry() + "/" + image.repository() + " config " + configDigest,
                () -> metadata(decodeUtf8(readBlob(image, configDigest)).path("config")));
    }

    private JsonNode readManifestBody(ImageReference image, String digest) {
        URI uri = URI.create(registryUrl + image.repository() + "/manifests/" + digest);
        return decodeUtf8(tokens.execute(
                image,
                token -> http.get()
                        .uri(uri)
                        .headers(headers -> headers.setBearerAuth(token))
                        .header(HttpHeaders.ACCEPT, ACCEPT)
                        .retrieve()
                        .body(byte[].class)));
    }

    private static List<String> platformEntries(JsonNode entries, @Nullable String os, @Nullable String architecture) {
        List<String> digests = new ArrayList<>();
        for (JsonNode entry : entries) {
            JsonNode platform = entry.path("platform");
            if (platform.path("os").asString("").equals(os)
                    && platform.path("architecture").asString("").equals(architecture))
                digests.add(requireDigest(entry.path("digest")));
        }
        return digests;
    }

    private static String requireDigest(JsonNode value) {
        String digest = value.asString("");
        if (ImageReference.tryParse("image@" + digest).isEmpty())
            throw new RegistryProtocolException("Missing or invalid digest in registry manifest");
        return digest;
    }

    // Registries often redirect to a storage host, which must not receive the registry token.
    private byte @Nullable [] readBlob(ImageReference image, String digest) {
        URI uri = URI.create(registryUrl + image.repository() + "/blobs/" + digest);
        ResponseEntity<byte[]> response = tokens.execute(image, token -> getBlob(uri, token));
        if (response.getStatusCode().is3xxRedirection()) {
            URI target = redirectTarget(uri, response.getHeaders().getFirst(HttpHeaders.LOCATION));
            boolean sameHost = target.getScheme().equals(uri.getScheme())
                    && Objects.equals(target.getRawAuthority(), uri.getRawAuthority());
            response = sameHost ? tokens.execute(image, token -> getBlob(target, token)) : getBlob(target, null);
            if (response.getStatusCode().is3xxRedirection())
                throw new RegistryProtocolException("Too many registry redirects");
        }
        return response.getBody();
    }

    private ResponseEntity<byte[]> getBlob(URI uri, @Nullable String token) {
        return http.get()
                .uri(uri)
                .headers(headers -> {
                    if (token != null) headers.setBearerAuth(token);
                })
                .retrieve()
                .toEntity(byte[].class);
    }

    private static URI redirectTarget(URI source, @Nullable String location) {
        if (location == null) throw new RegistryProtocolException("Missing registry redirect target");
        try {
            URI target = source.resolve(location);
            boolean secure = "https".equals(target.getScheme());
            boolean allowed = secure || ("http".equals(target.getScheme()) && "http".equals(source.getScheme()));
            if (!allowed || target.getHost() == null)
                throw new RegistryProtocolException("Invalid registry redirect target");
            return target;
        } catch (IllegalArgumentException e) {
            throw new RegistryProtocolException("Invalid registry redirect target", e);
        }
    }

    private static ImageMetadata metadata(JsonNode config) {
        List<String> environment = new ArrayList<>();
        for (JsonNode variable : config.path("Env")) {
            if (variable.isString()) environment.add(variable.asString());
        }
        Map<String, String> labels = new HashMap<>();
        for (Map.Entry<String, JsonNode> label : config.path("Labels").properties()) {
            if (label.getValue().isString())
                labels.put(label.getKey(), label.getValue().asString());
        }
        return new ImageMetadata(environment, labels);
    }

    private JsonNode decodeUtf8(byte @Nullable [] body) {
        return decode(body == null ? null : new String(body, StandardCharsets.UTF_8));
    }

    private JsonNode decode(@Nullable String body) {
        if (body == null) throw new RegistryProtocolException("Missing registry response");
        try {
            JsonNode result = json.readTree(body);
            if (result == null) throw new RegistryProtocolException("Missing registry response");
            return result;
        } catch (JacksonException e) {
            throw new RegistryProtocolException("Invalid registry JSON", e);
        }
    }
}
