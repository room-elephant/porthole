package com.roomelephant.porthole.versions.registry.distribution;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.*;
import java.net.URI;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.*;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

class DistributionClientTest {
    private static final ImageReference IMAGE =
            ImageReference.tryParse("ghcr.io/acme/app:latest").orElseThrow();
    private static final String DIGEST = "sha256:" + "a".repeat(64);
    private MockRestServiceServer server;
    private DistributionClient client;

    @BeforeEach
    void setUp() {
        var builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        var http = builder.build();
        var json = JsonMapper.builder().build();
        client = new DistributionClient(
                http, json, "https://registry/", new BearerTokenClient(http, json, "https://auth/", Clock.systemUTC()));
    }

    private void auth() {
        server.expect(requestTo("https://auth/acme/app:pull"))
                .andRespond(withSuccess("{\"token\":\"test\"}", MediaType.APPLICATION_JSON));
    }

    @ParameterizedTest
    @CsvSource({
        "application/vnd.oci.image.index.v1+json,INDEX",
        "application/vnd.docker.distribution.manifest.list.v2+json,INDEX",
        "application/vnd.oci.image.manifest.v1+json,IMAGE",
        "application/vnd.docker.distribution.manifest.v2+json,IMAGE",
        "text/plain,UNKNOWN"
    })
    void returnsManifestFacts(String type, ManifestMetadata.Kind kind) {
        auth();
        server.expect(requestTo("https://registry/acme/app/manifests/latest"))
                .andExpect(method(HttpMethod.HEAD))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test"))
                .andRespond(withSuccess("", MediaType.parseMediaType(type)).header("Docker-Content-Digest", DIGEST));
        assertEquals(
                new RegistryLookup.Available<>(new ManifestMetadata(DIGEST, kind)),
                client.readManifest(IMAGE, "latest"));
        server.verify();
    }

    @Test
    void resource404AndAuth404HaveDifferentMeaning() {
        auth();
        server.expect(requestTo("https://registry/acme/app/manifests/latest")).andRespond(withResourceNotFound());
        assertInstanceOf(RegistryLookup.Missing.class, client.readManifest(IMAGE, "latest"));
        server.verify();
        server.reset();
        server.expect(requestTo("https://auth/acme/app:pull")).andRespond(withResourceNotFound());
        var builder = RestClient.builder();
        var otherServer = MockRestServiceServer.bindTo(builder).build();
        var http = builder.build();
        var json = JsonMapper.builder().build();
        otherServer.expect(requestTo("https://auth/acme/app:pull")).andRespond(withResourceNotFound());
        var other = new DistributionClient(
                http, json, "https://registry/", new BearerTokenClient(http, json, "https://auth/", Clock.systemUTC()));
        assertInstanceOf(RegistryLookup.Unavailable.class, other.readManifest(IMAGE, "latest"));
        otherServer.verify();
    }

    @Test
    void invalidDigestIsUnavailable() {
        auth();
        server.expect(requestTo("https://registry/acme/app/manifests/latest"))
                .andRespond(withSuccess("", MediaType.APPLICATION_JSON).header("Docker-Content-Digest", "bad"));
        assertInstanceOf(RegistryLookup.Unavailable.class, client.readManifest(IMAGE, "latest"));
        server.verify();
    }

    @Test
    void invalidContentTypeIsUnavailable() {
        auth();
        server.expect(requestTo("https://registry/acme/app/manifests/latest"))
                .andRespond(withSuccess()
                        .header("Content-Type", "not-a-media-type")
                        .header("Docker-Content-Digest", DIGEST));
        assertInstanceOf(RegistryLookup.Unavailable.class, client.readManifest(IMAGE, "latest"));
        server.verify();
    }

    private static final String CHILD = "sha256:" + "c".repeat(64);
    private static final String CONFIG = "sha256:" + "d".repeat(64);
    private static final String MANIFEST = "{\"config\":{\"digest\":\"" + CONFIG + "\"}}";
    private static final String IMAGE_CONFIG =
            "{\"config\":{\"Env\":[\"APP_VERSION=2.0\"],\"Labels\":{\"version\":\"2.0\"}}}";
    private static final RegistryLookup<ImageMetadata> METADATA =
            new RegistryLookup.Available<>(new ImageMetadata(List.of("APP_VERSION=2.0"), Map.of("version", "2.0")));

    private static String index(String... entries) {
        return "{\"manifests\":[" + String.join(",", entries) + "]}";
    }

    private static String entry(String digest, String os, String architecture) {
        return "{\"digest\":\"%s\",\"platform\":{\"os\":\"%s\",\"architecture\":\"%s\"}}"
                .formatted(digest, os, architecture);
    }

    private void manifest(String digest, String body) {
        server.expect(requestTo("https://registry/acme/app/manifests/" + digest))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test"))
                .andRespond(withSuccess(body, MediaType.parseMediaType("application/vnd.oci.image.index.v1+json")));
    }

    private org.springframework.test.web.client.ResponseActions blob() {
        return server.expect(requestTo("https://registry/acme/app/blobs/" + CONFIG))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test"));
    }

    private RegistryLookup<ImageMetadata> readImage() {
        return switch (client.readConfigDigest(IMAGE, DIGEST, "linux", "arm64")) {
            case RegistryLookup.Available<Optional<String>>(Optional<String> config) ->
                client.readConfig(IMAGE, config.orElseThrow());
            default -> new RegistryLookup.Unavailable<>("no config digest");
        };
    }

    @Test
    void readsTheConfigOfTheMatchingPlatform() {
        auth();
        manifest(
                DIGEST,
                index(
                        entry("sha256:" + "e".repeat(64), "linux", "amd64"),
                        entry(CHILD, "linux", "arm64"),
                        entry("sha256:" + "f".repeat(64), "unknown", "unknown")));
        manifest(CHILD, MANIFEST);
        blob().andRespond(withSuccess(IMAGE_CONFIG, MediaType.APPLICATION_OCTET_STREAM));
        assertEquals(METADATA, readImage());
        server.verify();
    }

    // 32-bit ARM has several, such as v6 and v7. Build records have an unknown platform.
    @Test
    void readsEveryImageOfAPlatform() {
        String variant = "sha256:" + "b".repeat(64);
        auth();
        manifest(
                DIGEST,
                index(
                        entry("sha256:" + "e".repeat(64), "linux", "amd64"),
                        entry(CHILD, "linux", "arm"),
                        entry(variant, "linux", "arm"),
                        entry("sha256:" + "f".repeat(64), "unknown", "unknown")));
        assertEquals(
                new RegistryLookup.Available<>(Set.of(CHILD, variant)),
                client.readPlatformImages(IMAGE, DIGEST, "linux", "arm"));
        server.verify();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"manifests\":[]}", "{\"config\":{}}"})
    void aManifestWithoutThePlatformNamesNoImages(String body) {
        auth();
        manifest(DIGEST, body);
        assertEquals(
                new RegistryLookup.Available<>(Set.of()), client.readPlatformImages(IMAGE, DIGEST, "linux", "arm64"));
    }

    @Test
    void anInvalidImageDigestInAnIndexIsUnavailable() {
        auth();
        manifest(DIGEST, index(entry("../../secret", "linux", "arm64")));
        assertInstanceOf(RegistryLookup.Unavailable.class, client.readPlatformImages(IMAGE, DIGEST, "linux", "arm64"));
    }

    @Test
    void readsTheConfigOfASingleImage() {
        auth();
        manifest(DIGEST, MANIFEST);
        blob().andRespond(withSuccess(IMAGE_CONFIG, MediaType.APPLICATION_OCTET_STREAM));
        assertEquals(METADATA, readImage());
        server.verify();
    }

    @Test
    void anIndexWithoutTheInstalledPlatformHasNoConfig() {
        auth();
        manifest(DIGEST, index(entry(CHILD, "linux", "amd64"), "{\"digest\":\"" + CHILD + "\"}"));
        assertEquals(
                new RegistryLookup.Available<>(Optional.empty()),
                client.readConfigDigest(IMAGE, DIGEST, "linux", "arm64"));
        server.verify();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{}",
                "{\"config\":null}",
                "{\"config\":{\"Env\":null,\"Labels\":null}}",
                "{\"config\":{\"Env\":[1],\"Labels\":{\"version\":2}}}"
            })
    void aConfigWithoutMetadataStatesNothing(String config) {
        auth();
        manifest(DIGEST, MANIFEST);
        blob().andRespond(withSuccess(config, MediaType.APPLICATION_OCTET_STREAM));
        assertEquals(new RegistryLookup.Available<>(new ImageMetadata(List.of(), Map.of())), readImage());
    }

    @ParameterizedTest
    @ValueSource(strings = {"not json", "{}", "[]", "{\"config\":{\"digest\":\"../../secret\"}}"})
    void aMalformedManifestIsUnavailable(String body) {
        auth();
        manifest(DIGEST, body);
        assertInstanceOf(RegistryLookup.Unavailable.class, readImage());
    }

    @Test
    void aMalformedConfigIsUnavailable() {
        auth();
        manifest(DIGEST, MANIFEST);
        blob().andRespond(withSuccess("not json", MediaType.APPLICATION_OCTET_STREAM));
        assertInstanceOf(RegistryLookup.Unavailable.class, readImage());
    }

    @Test
    void aRedirectToAnotherHostDoesNotCarryTheToken() {
        auth();
        manifest(DIGEST, MANIFEST);
        blob().andRespond(withStatus(HttpStatus.TEMPORARY_REDIRECT)
                .location(URI.create("https://storage/blob?signature=a%2Fb")));
        server.expect(requestTo("https://storage/blob?signature=a%2Fb"))
                .andExpect(headerDoesNotExist(HttpHeaders.AUTHORIZATION))
                .andRespond(withSuccess(IMAGE_CONFIG, MediaType.APPLICATION_OCTET_STREAM));
        assertEquals(METADATA, readImage());
        server.verify();
    }

    @Test
    void aRedirectWithinTheRegistryKeepsTheToken() {
        auth();
        manifest(DIGEST, MANIFEST);
        blob().andRespond(withStatus(HttpStatus.TEMPORARY_REDIRECT).location(URI.create("/moved")));
        server.expect(requestTo("https://registry/moved"))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test"))
                .andRespond(withSuccess(IMAGE_CONFIG, MediaType.APPLICATION_OCTET_STREAM));
        assertEquals(METADATA, readImage());
        server.verify();
    }

    @Test
    void anInsecureOrMissingRedirectTargetIsUnavailable() {
        auth();
        manifest(DIGEST, MANIFEST);
        blob().andRespond(withStatus(HttpStatus.TEMPORARY_REDIRECT).location(URI.create("http://storage/blob")));
        manifest(DIGEST, MANIFEST);
        blob().andRespond(withStatus(HttpStatus.TEMPORARY_REDIRECT));
        assertInstanceOf(RegistryLookup.Unavailable.class, readImage());
        assertInstanceOf(RegistryLookup.Unavailable.class, readImage());
        server.verify();
    }

    @Test
    void aSecondRedirectIsUnavailable() {
        auth();
        manifest(DIGEST, MANIFEST);
        blob().andRespond(withStatus(HttpStatus.TEMPORARY_REDIRECT).location(URI.create("https://storage/blob")));
        server.expect(requestTo("https://storage/blob"))
                .andRespond(withStatus(HttpStatus.TEMPORARY_REDIRECT).location(URI.create("https://other/blob")));
        assertInstanceOf(RegistryLookup.Unavailable.class, readImage());
        server.verify();
    }
}
