package com.roomelephant.porthole.versions;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.roomelephant.porthole.fleet.*;
import com.roomelephant.porthole.shared.ImageReference;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.json.JsonMapper;

class VersionObservationTest {
    private static final ContainerKey KEY = new ContainerKey("local", "app");
    private static final ImageReference IMAGE =
            ImageReference.tryParse("nginx:1.0").orElseThrow();
    private static final String A = "sha256:" + "a".repeat(64), B = "sha256:" + "b".repeat(64);
    private final DockerOperations docker = mock(DockerOperations.class);
    private final RegistryOperations registry = mock(RegistryOperations.class);
    private final VersionResolver service = new VersionResolver(docker, registry);

    @BeforeEach
    void setUp() {
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection("nginx:1.0", A, List.of(), Map.of()));
        when(docker.inspectImage("local", A)).thenReturn(new ImageInspection(List.of("nginx@" + A), "linux", "arm64"));
    }

    private ManifestEvidence manifest(boolean changed) {
        return new ManifestEvidence(
                new RegistryLookup.Available<>(new ManifestMetadata(changed ? B : A, ManifestMetadata.Kind.INDEX)),
                Map.of(A, new RegistryLookup.Available<>(new ManifestMetadata(A, ManifestMetadata.Kind.INDEX))));
    }

    private ManifestEvidence unavailable() {
        return new ManifestEvidence(new RegistryLookup.Unavailable<>("offline"), Map.of());
    }

    @ParameterizedTest
    @CsvSource({
        "lscr.io/linuxserver/transmission:4.0.5, 4.0.5, 4.0.5 4.1.5 2021.11.18, 4.1.5, true",
        "lscr.io/linuxserver/sonarr:4.0.20, 4.0.20, 4.0.19 4.0.20 5.14, 4.0.20, false",
        "acme/app:latest, 4.0.5, 4.1.5 5.14 2021.11.18, 4.1.5, false",
        "nginx:1.25, 1.25.3, 1.25 1.26 1.27.1, 1.26, true",
        "cloudflare/cloudflared:2026.12.1, 2026.12.1, 2026.12.2 9.9.9, 2026.12.2, true",
        "acme/app:1.0.0, 1.0.0, 2.0, , false",
        "lscr.io/linuxserver/jellyfin:version-12.4ubu2604, 12.4ubu2604-ls64, 2021.12.16, , false",
        "acme/app:latest, 0.9.0-amd64, 0.10.0 2021.12.16, 0.10.0, false"
    })
    void latestReleaseIsNumberedLikeTheInstalledOne(
            String image, String current, String tags, String latest, boolean update) {
        var observation = new VersionObservation(
                image, A, current, List.of(A), new TagCatalogue(List.of(tags.split(" "))), manifest(false));
        assertEquals(new VersionInfo(current, latest, update), observation.toVersionInfo());
    }

    @Test
    void catalogueFailureDoesNotBlockChangedImage() {
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Unavailable<>("offline"));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        assertTrue(service.resolve(KEY, null).toVersionInfo().updateAvailable());
    }

    @Test
    void manifestFailureDoesNotDiscardNewerRelease() {
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(unavailable());
        assertEquals(
                new VersionInfo("1.0", "2.0", true), service.resolve(KEY, null).toVersionInfo());
    }

    @Test
    void failuresRetainEachChannelAndSuccessfulNegativesClearIt() {
        when(registry.listTags(IMAGE))
                .thenReturn(
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))),
                        new RegistryLookup.Unavailable<>("offline"),
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true), manifest(false), unavailable());
        var first = service.resolve(KEY, null);
        var second = service.resolve(KEY, first);
        var third = service.resolve(KEY, second);
        assertTrue(second.toVersionInfo().updateAvailable());
        assertEquals(new VersionInfo("1.0", "1.0", false), third.toVersionInfo());
    }

    @Test
    void manifestPositiveSurvivesFailureWhileReleaseBecomesNegative() {
        when(registry.listTags(IMAGE))
                .thenReturn(
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))),
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true), unavailable());
        var first = service.resolve(KEY, null);
        assertTrue(service.resolve(KEY, first).toVersionInfo().updateAvailable());
    }

    @Test
    void installedImageChangeDiscardsPreviousEvidence() {
        when(registry.listTags(IMAGE))
                .thenReturn(
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))),
                        new RegistryLookup.Unavailable<>("offline"));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true), unavailable());
        var first = service.resolve(KEY, null);
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection("nginx:1.0", B, List.of(), Map.of()));
        when(docker.inspectImage("local", B)).thenReturn(new ImageInspection(List.of("nginx@" + A), "linux", "arm64"));
        assertEquals(
                new VersionInfo("1.0", null, false), service.resolve(KEY, first).toVersionInfo());
    }

    @Test
    void missingIdentityCannotCarryEvidence() {
        when(registry.listTags(IMAGE))
                .thenReturn(
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))),
                        new RegistryLookup.Unavailable<>("offline"));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true), unavailable());
        var first = service.resolve(KEY, null);
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection("nginx:1.0", null, List.of(), Map.of()));
        when(docker.inspectImage("local", null))
                .thenReturn(new ImageInspection(List.of("nginx@" + A), "linux", "arm64"));
        assertFalse(service.resolve(KEY, first).toVersionInfo().updateAvailable());
    }

    @Test
    void malformedManifestHeaderDoesNotDiscardSuccessfulCatalogue() {
        var builder = org.springframework.web.client.RestClient.builder();
        var server = org.springframework.test.web.client.MockRestServiceServer.bindTo(builder)
                .build();
        var http = builder.build();
        var config = new com.roomelephant.porthole.versions.registry.RegistryConfiguration();
        var props = new com.roomelephant.porthole.versions.registry.RegistryProperties(
                new com.roomelephant.porthole.versions.registry.RegistryProperties.Timeout(
                        java.time.Duration.ofSeconds(1), java.time.Duration.ofSeconds(10)),
                new com.roomelephant.porthole.versions.registry.RegistryProperties.Cache(
                        java.time.Duration.ofMinutes(1), 100),
                new com.roomelephant.porthole.versions.registry.RegistryProperties.DockerHub(
                        "https://registry/", "https://auth/"),
                new com.roomelephant.porthole.versions.registry.RegistryProperties.Ghcr(
                        "https://ghcr/", "https://ghcr-auth/"));
        var adapter = new com.roomelephant.porthole.versions.registry.RegistryOperationsAdapter(
                List.of(config.dockerHubClient(http, JsonMapper.builder().build(), props)), props.cache());
        server.expect(org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo(
                        "https://auth/library/nginx:pull"))
                .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess(
                        "{\"token\":\"test\"}", org.springframework.http.MediaType.APPLICATION_JSON));
        server.expect(org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo(
                        "https://registry/library/nginx/tags/list?n=1000"))
                .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess(
                        "{\"tags\":[\"2.0\"]}", org.springframework.http.MediaType.APPLICATION_JSON));
        server.expect(org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo(
                        "https://registry/library/nginx/manifests/1.0"))
                .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess()
                        .header("Content-Type", "bad-type")
                        .header("Docker-Content-Digest", A));
        assertEquals(
                new VersionInfo("1.0", "2.0", true),
                new VersionResolver(docker, adapter).resolve(KEY, null).toVersionInfo());
        server.verify();
    }
}
