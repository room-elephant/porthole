package com.roomelephant.porthole.versions;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.roomelephant.porthole.fleet.*;
import com.roomelephant.porthole.shared.ImageReference;
import java.util.*;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

class VersionObservationTest {
    private static final ContainerKey KEY = new ContainerKey("local", "app");
    private static final ImageReference IMAGE =
            ImageReference.tryParse("nginx:1.0").orElseThrow();
    private static final String A = "sha256:" + "a".repeat(64), B = "sha256:" + "b".repeat(64);
    private final DockerOperations docker = mock(DockerOperations.class);
    private final RegistryOperations registry = mock(RegistryOperations.class);
    private final ReleasePages pages = mock(ReleasePages.class);
    private final ReleaseLinks links = new ReleaseLinks(pages, new SourceRepositories(Map.of()));
    private final VersionResolver service = new VersionResolver(docker, registry, links);

    @BeforeEach
    void setUp() {
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection("nginx:1.0", A, List.of(), Map.of()));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(List.of("nginx@" + A), "linux", "arm64", List.of(), Map.of()));
        when(registry.readImage(any(), any(), any(), any())).thenReturn(new RegistryLookup.Unavailable<>("offline"));
    }

    private ManifestEvidence manifest(boolean changed) {
        return new ManifestEvidence(
                new RegistryLookup.Available<>(new ManifestMetadata(changed ? B : A, ManifestMetadata.Kind.INDEX)),
                Map.of(A, new RegistryLookup.Available<>(new ManifestMetadata(A, ManifestMetadata.Kind.INDEX))));
    }

    private ManifestEvidence unavailable() {
        return new ManifestEvidence(new RegistryLookup.Unavailable<>("offline"), Map.of());
    }

    private static VersionObservation observed(
            String image, String current, @Nullable String tags, ManifestEvidence manifests) {
        return new VersionObservation(
                image,
                A,
                current,
                List.of(A),
                tags == null ? null : new TagCatalogue(List.of(tags.split(" "))),
                manifests,
                null,
                null,
                null,
                Map.of());
    }

    @ParameterizedTest
    @CsvSource({
        "lscr.io/linuxserver/transmission:4.0.5, 4.0.5, 4.0.5 4.1.5 2021.11.18, NEWER_VERSION 4.1.5 4.1.5",
        "postgres:17.2-alpine, 17.2, 17.12-alpine 19.0-alpine, NEWER_VERSION 17.12 17.12-alpine; NEW_MAJOR_VERSION 19.0 19.0-alpine",
        "mongo:7.0.50-jammy, 7.0.50, 7.0.50-jammy 9.0.9, NEW_MAJOR_VERSION 9.0.9 null",
        "cloudflare/cloudflared:2026.12.1, 2026.12.1, 2026.12.2 2027.1.0 9.9.9, NEWER_VERSION 2027.1.0 2027.1.0",
        // The digest says whether such a tag has an update.
        "acme/app:latest, 4.0.5, 4.1.5 5.14, ''"
    })
    void listsTheUpdatesThatTheTagsOffer(String image, String current, String tags, String updates) {
        VersionInfo info = observed(image, current, tags, manifest(false)).toVersionInfo();
        assertEquals(updates, VersionInfos.summary(info));
        assertTrue(info.checked());
    }

    @ParameterizedTest
    @CsvSource({
        "nginx:1.25, 1.25, true, true",
        "nginx:1.25, 1.25, false, true",
        "nginx:1.25, , true, false",
        "nginx:latest, , true, true",
        "nginx:latest, 1.25, false, false",
        // Only the digest shows updates within a single number.
        "postgres:17, 17, true, true",
        "postgres:17, 17, false, false",
        "postgres:17, , true, false",
        "'', 1.25, true, false"
    })
    void saysWhetherTheAnswerIsKnown(String image, @Nullable String tags, boolean digestsKnown, boolean checked) {
        assertEquals(
                new VersionInfo("1", checked, List.of()),
                observed(image, "1", tags, digestsKnown ? manifest(false) : unavailable())
                        .toVersionInfo());
    }

    @ParameterizedTest
    @CsvSource({
        // image, running label, new label, tags, shown as running, latest, kind
        "lscr.io/linuxserver/transmission:4.1.5, 4.1.5-r0-ls377, 4.1.5-r0-ls378, 4.1.5, 4.1.5, , REBUILT",
        "acme/app:latest, 1.25.3, 1.26.0, 1.25.3 1.26.0 1.27.0, 1.25.3, 1.26.0, NEWER_VERSION",
        "acme/app:latest, 1.9.0, 2.0.0, 1.9.0 2.0.0, 1.9.0, 2.0.0, NEW_MAJOR_VERSION",
        "acme/app:latest, 2026.12.1, 2027.1.0, 2026.12.1 2027.1.0, 2026.12.1, 2027.1.0, NEWER_VERSION",
        "acme/app:latest, 0.11.1-amd64, 0.11.1, 0.11.1, 0.11.1-amd64, , REBUILT",
        "nginx:1.25, 1.25.3, 1.25.5, 1.25, 1.25.3, 1.25.5, NEWER_VERSION",
        "nginx:1.25, 1.25.3-r1, 1.25.5-r0, 1.25, 1.25.3, 1.25.5, NEWER_VERSION",
        "nginx:1.25, , , 1.25, 1.25, , CHANGED",
        // Pre-releases and other unknown suffixes are different versions, not builds of one.
        "acme/app:latest, 2.0.0-beta.1, 2.0.0-beta.2, 2.0.0, 2.0.0-beta.1, , CHANGED",
        "acme/app:latest, 2.0.0-rc1, 2.0.0, 2.0.0, 2.0.0-rc1, , CHANGED",
        // The label describes the Ubuntu base image, which no tag of the repository is named after.
        "ollama/ollama:latest, 24.04, 24.04, 0.9.1 0.9.2-rocm, 24.04, , CHANGED",
        "ollama/ollama:latest, 24.04, 26.04, 0.9.1 0.9.2-rocm, 24.04, , CHANGED",
        // A label that only repeats a short tag doesn't say which patch it is.
        "nginx:1.25, 1.25, 1.25, 1.25, 1.25, , CHANGED",
        "nginx:1.25, 1.25-ls1, 1.25-ls2, 1.25, 1.25, , CHANGED",
        "nginx:1.25-alpine, 1.25, 1.25, 1.25, 1.25, , CHANGED",
        "nginx:1.25-alpine, 1.25.3, 1.25.5, 1.25.3 1.25.5, 1.25.3, 1.25.5, NEWER_VERSION",
        "acme/app:2.0, 2.0.1-rc1, 2.0.2-rc1, 2.0, 2.0.1-rc1, 2.0.2-rc1, NEWER_VERSION",
        // The installed image states Alpine's version and its replacement the app's own.
        "acme/app:latest, 3.21.3, 4.1.0, 4.0.0 4.1.0, 3.21.3, , CHANGED",
        "acme/app:latest, 2024.01.05-r1, 2024.02.06-r1, 2024.01.05 2024.02.06, 2024.01.05-r1, 2024.02.06-r1, NEWER_VERSION",
        "acme/app:2024.01, 2024.01.05-r1, 2024.01.07-r1, 2024.01, 2024.01.05, 2024.01.07, NEWER_VERSION",
        "nginx:1.25, 1.25.3, , 1.25, 1.25.3, , CHANGED",
        "acme/app:latest, 1.26.0, 1.25.3, 1.26.0, 1.26.0, , CHANGED",
        "acme/app:4.1.5, 26.04, 26.04, 4.1.5, 4.1.5, , CHANGED",
        "lscr.io/linuxserver/jellyfin:version-12.4ubu2604, 12.4ubu2604-ls64, 12.4ubu2604-ls66, 12.4ubu2604-ls64 2021.12.16, 12.4ubu2604-ls64, , REBUILT"
    })
    void aMovedTagSaysWhatIsBehindIt(
            String image,
            String label,
            String replacement,
            String tags,
            String current,
            String latest,
            UpdateKind kind) {
        var reference = ImageReference.tryParse(image).orElseThrow();
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection(image, A, List.of(), labels(label)));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(
                        List.of(reference.canonicalRepository() + "@" + A),
                        "linux",
                        "arm64",
                        List.of(),
                        labels(label)));
        when(registry.listTags(reference))
                .thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of(tags.split(" ")))));
        when(registry.readManifests(reference, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(reference, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), labels(replacement))));
        assertEquals(
                new VersionInfo(
                        current,
                        true,
                        List.of(new VersionUpdate(kind, latest, reference.lookupTag(), false, null, null))),
                service.resolve(KEY, null).toVersionInfo());
    }

    @ParameterizedTest
    @CsvSource({
        // A rebuild that can be pulled wins over a version that can't.
        "8.2.1-alpine, 8.2.1, 8.2.1, 8.2.1-alpine 9.0.0-alpine, REBUILT null 8.2.1-alpine; NEW_MAJOR_VERSION 9.0.0 9.0.0-alpine, ",
        "7.0.50-jammy, 7.0.50, 7.0.50, 7.0.50-jammy 7.0.51, REBUILT null 7.0.50-jammy, 7.0.51",
        "17.2-alpine, 17.2, 17.2, 17.2-alpine 17.12-alpine, NEWER_VERSION 17.12 17.12-alpine, ",
        // The tag itself moved to a new major version: one is enough, and one that can be pulled wins.
        "3, 3.9.0, 4.0.1, 3 3.9.0 4 4.0.1, NEW_MAJOR_VERSION 4 4, ",
        "3-slim, 3.9.0, 4.0.1, 3-slim 3.9.0 4 4.0.1, NEW_MAJOR_VERSION 4.0.1 3-slim, ",
        "3-slim, 3.9.0, 4.0.1, 3-slim 3.9.0 4 4.0.1 5 5.0.0, NEW_MAJOR_VERSION 4.0.1 3-slim, 5"
    })
    void aChangedImageShowsNextToWhatTheTagsOffer(
            String tag, String label, String replacement, String tags, String updates, @Nullable String newest) {
        var image = ImageReference.tryParse("acme/app:" + tag).orElseThrow();
        when(docker.inspectContainer(KEY))
                .thenReturn(new ContainerInspection("acme/app:" + tag, A, List.of(), labels(label)));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(List.of("acme/app@" + A), "linux", "arm64", List.of(), labels(label)));
        when(registry.listTags(image))
                .thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of(tags.split(" ")))));
        when(registry.readManifests(any(), any())).thenReturn(unavailable());
        when(registry.readManifests(image, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(image, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), labels(replacement))));

        VersionInfo info = service.resolve(KEY, null).toVersionInfo();

        assertEquals(updates, VersionInfos.summary(info));
        assertEquals(newest, info.updates().getFirst().newestVersion());
    }

    @Test
    void aVersionlessVariableIsNotShownAsTheNewerVersion() {
        var image = ImageReference.tryParse("linuxserver/plex:latest").orElseThrow();
        when(docker.inspectContainer(KEY))
                .thenReturn(new ContainerInspection(
                        "linuxserver/plex:latest", A, List.of("VERSION=docker"), labels("1.42.1-ls1")));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(
                        List.of("linuxserver/plex@" + A),
                        "linux",
                        "arm64",
                        List.of("VERSION=docker"),
                        labels("1.42.1-ls1")));
        when(registry.listTags(image))
                .thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("1.42.1", "1.42.2"))));
        when(registry.readManifests(image, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(image, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(
                        new ImageMetadata(List.of("VERSION=docker"), labels("1.42.2-ls2"))));
        assertEquals(
                new VersionInfo(
                        "docker",
                        true,
                        List.of(new VersionUpdate(UpdateKind.NEWER_VERSION, "1.42.2", "latest", false, null, null))),
                service.resolve(KEY, null).toVersionInfo());
    }

    @Test
    void theContainersOwnSettingsDoNotCountAsTheInstalledVersion() {
        when(docker.inspectContainer(KEY))
                .thenReturn(new ContainerInspection("nginx:1.0", A, List.of("VERSION=1.0.1"), labels("1.0.2")));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(List.of("nginx@" + A), "linux", "arm64", List.of(), labels("1.0.3")));
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(IMAGE, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), labels("1.0.3"))));
        assertEquals(
                UpdateKind.REBUILT,
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo()).kind());
    }

    @Test
    void anUnreadableCatalogueLeavesAMovingTagsVersionUnconfirmed() {
        var image = ImageReference.tryParse("acme/app:latest").orElseThrow();
        when(docker.inspectContainer(KEY))
                .thenReturn(new ContainerInspection("acme/app:latest", A, List.of(), labels("1.0")));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(List.of("acme/app@" + A), "linux", "arm64", List.of(), labels("1.0")));
        when(registry.listTags(image)).thenReturn(new RegistryLookup.Unavailable<>("offline"));
        when(registry.readManifests(image, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(image, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), labels("1.0"))));
        assertEquals(
                UpdateKind.CHANGED,
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo()).kind());
    }

    private static Map<String, String> labels(String version) {
        return version == null ? Map.of() : Map.of("version", version);
    }

    @Test
    void anUnreadableReplacementStillReportsTheUpdate() {
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(IMAGE, B, "linux", "arm64")).thenReturn(new RegistryLookup.Unavailable<>("offline"));
        assertEquals(
                new VersionInfo(
                        "1.0", true, List.of(new VersionUpdate(UpdateKind.CHANGED, null, "1.0", false, null, null))),
                service.resolve(KEY, null).toVersionInfo());
    }

    @Test
    void theReplacementIsReadOnlyWhenItDecidesTheKind() {
        when(registry.listTags(IMAGE))
                .thenReturn(
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("1.1"))),
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true), manifest(false));
        service.resolve(KEY, null);
        service.resolve(KEY, null);
        verify(registry, never()).readImage(any(), any(), any(), any());
    }

    @Test
    void catalogueFailureDoesNotBlockChangedImage() {
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Unavailable<>("offline"));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        assertFalse(service.resolve(KEY, null).toVersionInfo().updates().isEmpty());
    }

    @Test
    void manifestFailureDoesNotDiscardNewerRelease() {
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(unavailable());
        assertEquals(
                VersionInfos.newMajor("1.0", "2.0"), service.resolve(KEY, null).toVersionInfo());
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
        assertFalse(second.toVersionInfo().updates().isEmpty());
        assertEquals(VersionInfos.upToDate("1.0"), third.toVersionInfo());
    }

    @Test
    void manifestPositiveSurvivesFailureWhileReleaseBecomesNegative() {
        when(registry.listTags(IMAGE))
                .thenReturn(
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))),
                        new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true), unavailable());
        var first = service.resolve(KEY, null);
        assertFalse(service.resolve(KEY, first).toVersionInfo().updates().isEmpty());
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
        when(docker.inspectImage("local", B))
                .thenReturn(new ImageInspection(List.of("nginx@" + A), "linux", "arm64", List.of(), Map.of()));
        assertEquals(VersionInfos.unknown("1.0"), service.resolve(KEY, first).toVersionInfo());
    }

    @Test
    void missingIdentityCannotCarryEvidence() {
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        var first = service.resolve(KEY, null);
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection("nginx:1.0", null, List.of(), Map.of()));
        assertEquals(List.of(), service.resolve(KEY, first).toVersionInfo().updates());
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
                VersionInfos.newMajor("1.0", "2.0"),
                new VersionResolver(docker, adapter, links).resolve(KEY, null).toVersionInfo());
        server.verify();
    }

    private void labelledSource() {
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection("nginx:1.0", A, List.of(), SOURCE));
    }

    @Test
    void aNewerVersionLinksToItsRelease() {
        labelledSource();
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(false));
        when(pages.find(new GitHubRepository("acme", "app"), "2.0")).thenReturn(ReleasePages.Answer.FOUND);

        assertEquals(
                new ReleaseLink("https://github.com/acme/app/releases/tag/2.0", true),
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo()).releases());
    }

    @Test
    void anUpdateWithoutAVersionLinksToTheListOfReleases() {
        labelledSource();
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Unavailable<>("offline"));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));

        assertEquals(
                new ReleaseLink("https://github.com/acme/app/releases", false),
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo()).releases());
        verifyNoInteractions(pages);
    }

    @Test
    void anUpToDateImageHasNoLinkAndAsksNothing() {
        labelledSource();
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(false));

        assertEquals(List.of(), service.resolve(KEY, null).toVersionInfo().updates());
        verifyNoInteractions(pages);
    }

    @Test
    void invalidatingTheCacheAlsoForgetsMissingReleasePages() {
        service.invalidateRegistryCache();

        verify(registry).invalidateCache();
        verify(pages).invalidateCache();
    }

    private static final Map<String, String> SOURCE =
            Map.of("org.opencontainers.image.source", "https://github.com/acme/app");
    private static final ImageReference NEWER =
            ImageReference.tryParse("nginx:2.0").orElseThrow();

    private static Map<String, String> stated(String version) {
        return Map.of("org.opencontainers.image.version", version);
    }

    private void newerImageStates(String version) {
        labelledSource();
        when(pages.find(any(), any())).thenReturn(ReleasePages.Answer.MISSING);
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("2.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(false));
        when(registry.readManifests(NEWER, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(NEWER, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), stated(version))));
    }

    @Test
    void aNewerVersionLinksToTheReleaseItsImageNames() {
        newerImageStates("2.0.0.11-ls3");
        when(pages.find(new GitHubRepository("acme", "app"), "2.0.0.11-ls3")).thenReturn(ReleasePages.Answer.FOUND);

        assertEquals(
                new ReleaseLink("https://github.com/acme/app/releases/tag/2.0.0.11-ls3", true),
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo()).releases());
    }

    // Such as Ubuntu's 24.04, inherited from the base image.
    @Test
    void anotherVersionOnTheNewerImageIsIgnored() {
        newerImageStates("24.04");
        when(pages.find(new GitHubRepository("acme", "app"), "24.04")).thenReturn(ReleasePages.Answer.FOUND);

        assertFalse(VersionInfos.only(service.resolve(KEY, null).toVersionInfo())
                .releases()
                .exact());
    }

    @Test
    void aNewerImageThatCannotBeReadLinksToTheList() {
        newerImageStates("2.0.0");
        when(registry.readImage(NEWER, B, "linux", "arm64")).thenReturn(new RegistryLookup.Unavailable<>("offline"));
        assertFalse(VersionInfos.only(service.resolve(KEY, null).toVersionInfo())
                .releases()
                .exact());

        when(registry.readManifests(NEWER, List.of(A))).thenReturn(unavailable());
        assertFalse(VersionInfos.only(service.resolve(KEY, null).toVersionInfo())
                .releases()
                .exact());
    }

    @ParameterizedTest
    @CsvSource({"1.0-ls1, 1.0-ls2, true", "1.0-ls2, 1.0-ls2, false"})
    void aRebuildLinksToItsReleaseOnlyWhenItsImageNamesANewOne(String installed, String replacement, boolean exact) {
        labelledSource();
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(List.of("nginx@" + A), "linux", "arm64", List.of(), stated(installed)));
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(IMAGE, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), stated(replacement))));
        when(pages.find(any(), any())).thenReturn(ReleasePages.Answer.FOUND);

        assertEquals(
                exact,
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo())
                        .releases()
                        .exact());
    }

    private static final ReleaseLink BUILD_THREE =
            new ReleaseLink("https://github.com/acme/app/releases/tag/2.0.0-ls3", true);

    private VersionObservation linkedToBuildThree() {
        newerImageStates("2.0.0-ls3");
        when(pages.find(new GitHubRepository("acme", "app"), "2.0.0-ls3")).thenReturn(ReleasePages.Answer.FOUND);
        VersionObservation first = service.resolve(KEY, null);
        assertEquals(BUILD_THREE, VersionInfos.only(first.toVersionInfo()).releases());
        return first;
    }

    @Test
    void anExactLinkSurvivesARegistryThatDoesNotSayWhatTheUpdateIs() {
        VersionObservation first = linkedToBuildThree();
        when(registry.readManifests(NEWER, List.of(A))).thenReturn(unavailable());

        assertEquals(
                BUILD_THREE,
                VersionInfos.only(service.resolve(KEY, first).toVersionInfo()).releases());
    }

    // The tag moved to a build whose release isn't published yet.
    @Test
    void anExactLinkIsNotKeptWhenTheTagNamesAnotherImage() {
        VersionObservation first = linkedToBuildThree();
        when(registry.readImage(NEWER, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), stated("2.0.0-ls4"))));

        assertFalse(VersionInfos.only(service.resolve(KEY, first).toVersionInfo())
                .releases()
                .exact());
    }

    @Test
    void anExactLinkIsNotKeptForAnotherUpdate() {
        VersionObservation first = linkedToBuildThree();
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("3.0"))));
        when(registry.readManifests(ImageReference.tryParse("nginx:3.0").orElseThrow(), List.of(A)))
                .thenReturn(unavailable());

        assertFalse(VersionInfos.only(service.resolve(KEY, first).toVersionInfo())
                .releases()
                .exact());
    }

    // As official images do. Their label, if any, can be the base image's.
    @ParameterizedTest
    @ValueSource(strings = {"", "26.04"})
    void aNewerVersionLinksToTheReleaseItsVariableNames(String label) {
        newerImageStates("");
        when(registry.readImage(NEWER, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(
                        new ImageMetadata(List.of("NGINX_VERSION=2.0.7"), stated(label))));
        when(pages.find(new GitHubRepository("acme", "app"), "v2.0.7")).thenReturn(ReleasePages.Answer.FOUND);

        assertEquals(
                new ReleaseLink("https://github.com/acme/app/releases/tag/v2.0.7", true),
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo()).releases());
    }

    @Test
    void buildMetadataInTheLabelDoesNotHideTheRelease() {
        newerImageStates("2.0.7+abc");
        when(pages.find(new GitHubRepository("acme", "app"), "v2.0.7")).thenReturn(ReleasePages.Answer.FOUND);

        assertEquals(
                new ReleaseLink("https://github.com/acme/app/releases/tag/v2.0.7", true),
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo()).releases());
    }

    // The base version's notes don't describe a pre-release.
    @Test
    void aPreReleaseDoesNotLinkToTheFinalVersion() {
        newerImageStates("2.0.7-beta.1");
        when(pages.find(new GitHubRepository("acme", "app"), "v2.0.7")).thenReturn(ReleasePages.Answer.FOUND);

        assertFalse(VersionInfos.only(service.resolve(KEY, null).toVersionInfo())
                .releases()
                .exact());
    }

    @ParameterizedTest
    @CsvSource({
        // tag, tags in the registry, the new image's label, whether it leads to a release
        "latest, 1.5.0 1.5.1, 3.22.1, false",
        "latest, 1.5.0 1.5.1, 1.5.1-ls2, true",
        "1.5, 1.5, 3.22.1, false",
        "1.5, 1.5, 1.5.1-ls2, true",
        "1.5, 1.5, nightly, false"
    })
    void aChangedImagesLabelCountsOnlyWhenItIsNotTheBaseImages(String tag, String tags, String label, boolean exact) {
        String name = "acme/app:" + tag;
        ImageReference image = ImageReference.tryParse(name).orElseThrow();
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection(name, A, List.of(), SOURCE));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(List.of("acme/app@" + A), "linux", "arm64", List.of(), SOURCE));
        when(registry.listTags(image))
                .thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of(tags.split(" ")))));
        when(registry.readManifests(image, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(image, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), stated(label))));
        when(pages.find(any(), any())).thenReturn(ReleasePages.Answer.MISSING);
        when(pages.find(new GitHubRepository("acme", "app"), label)).thenReturn(ReleasePages.Answer.FOUND);

        assertEquals(
                exact,
                VersionInfos.only(service.resolve(KEY, null).toVersionInfo())
                        .releases()
                        .exact());
    }

    // The variable decides which version is shown, so a label with another one isn't about this update.
    @Test
    void aLabelThatDisagreesWithTheShownVersionIsIgnored() {
        labelledSource();
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(
                        List.of("nginx@" + A), "linux", "arm64", List.of("NGINX_VERSION=1.0.1"), Map.of()));
        when(registry.readImage(IMAGE, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(
                        new ImageMetadata(List.of("NGINX_VERSION=1.0.2"), stated("1.0.9"))));
        when(pages.find(any(), any())).thenReturn(ReleasePages.Answer.MISSING);
        when(pages.find(new GitHubRepository("acme", "app"), "1.0.9")).thenReturn(ReleasePages.Answer.FOUND);

        VersionInfo info = service.resolve(KEY, null).toVersionInfo();

        assertEquals("1.0.2", VersionInfos.only(info).version());
        assertFalse(VersionInfos.only(info).releases().exact());
    }

    private static final String CONFIG = "sha256:" + "c".repeat(64);

    /**
     * The tag of nginx:1.0 moved from index A to index B.
     *
     * @param running the exact image that runs, when Docker names it
     */
    private void movedIndex(@Nullable String running, String imageId, ManifestContents before, ManifestContents after) {
        when(docker.inspectContainer(KEY))
                .thenReturn(new ContainerInspection("nginx:1.0", imageId, List.of(), Map.of(), running));
        host("arm64", null, imageId);
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("1.0"))));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        when(registry.readContents(IMAGE, A)).thenReturn(new RegistryLookup.Available<>(before));
        when(registry.readContents(IMAGE, B)).thenReturn(new RegistryLookup.Available<>(after));
    }

    private void host(@Nullable String architecture, @Nullable String variant, String imageId) {
        when(docker.inspectImage("local", imageId))
                .thenReturn(new ImageInspection(
                        List.of("nginx@" + A), "linux", architecture, List.of(), Map.of(), variant));
    }

    /** Images written as digest:architecture or digest:architecture/variant. */
    private static ManifestContents images(String... images) {
        return ManifestContents.index(Arrays.stream(images)
                .map(image -> image.split("[:/]"))
                .map(parts -> new ManifestContents.PlatformImage(
                        parts[0], "linux", parts[1], parts.length > 2 ? parts[2] : null))
                .toList());
    }

    private List<UpdateKind> kinds() {
        return service.resolve(KEY, null).toVersionInfo().updates().stream()
                .map(VersionUpdate::kind)
                .toList();
    }

    @Test
    void aRebuildForAnotherPlatformIsNoUpdate() {
        movedIndex(null, CONFIG, images("one:arm64", "two:amd64"), images("three:amd64", "one:arm64"));

        assertEquals(VersionInfos.upToDate("1.0"), service.resolve(KEY, null).toVersionInfo());
        verify(registry, never()).readImage(any(), any(), any(), any());
    }

    @Test
    void theExactImageOfTheContainerDecides() {
        // An amd64 container on an arm64 host, whose own image stayed the same.
        movedIndex("amd", A, images("arm:arm64", "amd:amd64"), images("arm:arm64", "amd2:amd64"));
        assertEquals(List.of(UpdateKind.CHANGED), kinds());

        movedIndex("amd", A, images("arm:arm64", "amd:amd64"), images("arm2:arm64", "amd:amd64"));
        assertEquals(List.of(), kinds());
        verify(registry, never()).readContents(IMAGE, A);
    }

    // With containerd, the image is the whole index, and its platform may not be the container's.
    @Test
    void anImageOfSeveralPlatformsIsNotCompared() {
        movedIndex(null, A, images("one:arm64", "two:amd64"), images("one:arm64", "three:amd64"));
        assertEquals(List.of(UpdateKind.CHANGED), kinds());
    }

    @ParameterizedTest
    @CsvSource({
        // the host's variant, whether v6 or v7 changed, whether that is an update
        "v7, v6, false",
        "v7, v7, true",
        ", v6, true",
        ", v7, true"
    })
    void onlyTheHostsVariantCountsWhenDockerNamesIt(@Nullable String variant, String changed, boolean update) {
        movedIndex(null, CONFIG, images("six:arm/v6", "seven:arm/v7"), images("six:arm/v6", "seven:arm/v7"));
        host("arm", variant, CONFIG);
        ManifestContents after =
                changed.equals("v6") ? images("new:arm/v6", "seven:arm/v7") : images("six:arm/v6", "new:arm/v7");
        when(registry.readContents(IMAGE, B)).thenReturn(new RegistryLookup.Available<>(after));

        assertEquals(update ? List.of(UpdateKind.CHANGED) : List.of(), kinds());
    }

    @Test
    void anImageThatIsOnlyLabelledDifferentlyIsTheSame() {
        movedIndex(null, CONFIG, images("one:arm64"), images("one:arm64/v8"));
        assertEquals(List.of(), kinds());
    }

    static List<List<ManifestContents>> contentsThatMayHaveChanged() {
        return List.of(
                List.of(images("one:arm64"), images("two:arm64")),
                List.of(images("one:arm64"), images("one:arm64", "two:arm64")),
                List.of(images("one:amd64"), images("one:amd64")),
                List.of(ManifestContents.image("one"), ManifestContents.image("one")));
    }

    @ParameterizedTest
    @MethodSource("contentsThatMayHaveChanged")
    void contentsThatMayHaveChangedForTheHostAreAnUpdate(List<ManifestContents> contents) {
        movedIndex(null, CONFIG, contents.getFirst(), contents.getLast());
        assertEquals(List.of(UpdateKind.CHANGED), kinds());
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void anIndexThatCannotBeReadLeavesTheUpdate(boolean old) {
        movedIndex(null, CONFIG, images("one:arm64"), images("one:arm64"));
        when(registry.readContents(IMAGE, old ? A : B)).thenReturn(new RegistryLookup.Unavailable<>("offline"));
        assertEquals(List.of(UpdateKind.CHANGED), kinds());
    }

    @Test
    void indexesAreReadOnlyWhenTheChangeWouldShow() {
        movedIndex(null, CONFIG, images("one:arm64"), images("one:arm64"));
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(false));
        assertEquals(List.of(), kinds());

        // Another tag is the update, whatever happened to this one.
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(manifest(true));
        when(registry.readManifests(ImageReference.tryParse("nginx:1.1").orElseThrow(), List.of(A)))
                .thenReturn(unavailable());
        when(registry.listTags(IMAGE)).thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("1.1"))));
        assertEquals(List.of(UpdateKind.NEWER_VERSION), kinds());

        verify(registry, never()).readContents(any(), any());
    }

    // A failed check keeps the last answer, which was that nothing changed for the host.
    @Test
    void aFailedCheckDoesNotBringBackAnotherPlatformsRebuild() {
        movedIndex(null, CONFIG, images("one:arm64"), images("one:arm64"));
        VersionObservation first = service.resolve(KEY, null);
        when(registry.readManifests(IMAGE, List.of(A))).thenReturn(unavailable());

        assertEquals(VersionInfos.upToDate("1.0"), service.resolve(KEY, first).toVersionInfo());
    }

    private static final String TEN = "10.11.11";

    /** A container pinned to 10.11.11 in a repository whose newer releases have two numbers. */
    private ImageReference renumbered(String repository, String tags) {
        ImageReference image = ImageReference.tryParse(repository + ":" + TEN).orElseThrow();
        when(docker.inspectContainer(KEY))
                .thenReturn(new ContainerInspection(repository + ":" + TEN, A, List.of(), SOURCE));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(List.of(repository + "@" + A), "linux", "arm64", List.of(), Map.of()));
        when(registry.listTags(image))
                .thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of(tags.split(" ")))));
        when(registry.readManifests(any(), any())).thenReturn(unavailable());
        when(registry.readManifests(image, List.of(A))).thenReturn(manifest(false));
        when(pages.find(any(), any())).thenReturn(ReleasePages.Answer.MISSING);
        return ImageReference.tryParse(repository + ":latest").orElseThrow();
    }

    private void latestStates(ImageReference latest, String version) {
        when(registry.readManifests(latest, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(latest, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), stated(version))));
    }

    @Test
    void latestLeadsToTheTagOfARenumberedRelease() {
        latestStates(renumbered("jellyfin/jellyfin", "10.11.11 12 12.4 latest"), "12.4");
        when(registry.readManifests(
                        ImageReference.tryParse("jellyfin/jellyfin:12.4").orElseThrow(), List.of(A)))
                .thenReturn(unavailable());

        VersionInfo info = service.resolve(KEY, null).toVersionInfo();

        assertEquals("NEW_MAJOR_VERSION 12.4 12.4", VersionInfos.summary(info));
        assertTrue(info.checked());
    }

    @Test
    void aRenumberedReleaseWithoutAPlainTagLinksToWhatLatestStates() {
        latestStates(
                renumbered("lscr.io/linuxserver/jellyfin", "10.11.11 version-12.4ubu2604 12.4ubu2604-ls66 latest"),
                "12.4ubu2604-ls66");
        when(pages.find(new GitHubRepository("acme", "app"), "12.4ubu2604-ls66"))
                .thenReturn(ReleasePages.Answer.FOUND);

        VersionInfo info = service.resolve(KEY, null).toVersionInfo();

        assertEquals("NEW_MAJOR_VERSION 12.4 null", VersionInfos.summary(info));
        assertEquals(
                new ReleaseLink("https://github.com/acme/app/releases/tag/12.4ubu2604-ls66", true),
                VersionInfos.only(info).releases());
    }

    @Test
    void latestIsNotReadWithoutAReason() {
        ImageReference latest = renumbered("acme/app", "10.11.11 10.11.12 10.11 latest");
        service.resolve(KEY, null);
        verify(registry, never()).readManifests(eq(latest), any());
    }

    @Test
    void aLatestThatSaysNothingIsAnAnswer() {
        ImageReference latest = renumbered("acme/app", "10.11.11 12.4 latest");
        latestStates(latest, "nightly");
        assertEquals(VersionInfos.upToDate(TEN), service.resolve(KEY, null).toVersionInfo());

        when(registry.readManifests(latest, List.of(A)))
                .thenReturn(new ManifestEvidence(new RegistryLookup.Missing<>(), Map.of()));
        assertEquals(VersionInfos.upToDate(TEN), service.resolve(KEY, null).toVersionInfo());
    }

    @Test
    void aFailedReadOfLatestKeepsWhatItSaidBefore() {
        ImageReference latest = renumbered("acme/app", "10.11.11 12.4 latest");
        when(registry.readManifests(latest, List.of(A))).thenReturn(unavailable());
        assertEquals(VersionInfos.unknown(TEN), service.resolve(KEY, null).toVersionInfo());

        latestStates(latest, "12.4");
        when(registry.readManifests(ImageReference.tryParse("acme/app:12.4").orElseThrow(), List.of(A)))
                .thenReturn(unavailable());
        VersionObservation known = service.resolve(KEY, null);
        when(registry.readManifests(latest, List.of(A))).thenReturn(unavailable());

        assertEquals(known.toVersionInfo(), service.resolve(KEY, known).toVersionInfo());
        assertEquals(1, known.toVersionInfo().updates().size());
    }

    /** A container of acme/app:17.2-alpine with a newer minor and a newer major version. */
    private ImageReference twoUpdates() {
        String name = "acme/app:17.2-alpine";
        ImageReference image = ImageReference.tryParse(name).orElseThrow();
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection(name, A, List.of(), SOURCE));
        when(docker.inspectImage("local", A))
                .thenReturn(new ImageInspection(List.of("acme/app@" + A), "linux", "arm64", List.of(), Map.of()));
        when(registry.listTags(image))
                .thenReturn(new RegistryLookup.Available<>(
                        new TagCatalogue(List.of("17.2-alpine", "17.12-alpine", "19.0-alpine"))));
        when(registry.readManifests(any(), any())).thenReturn(unavailable());
        when(registry.readManifests(image, List.of(A))).thenReturn(manifest(false));
        when(pages.find(any(), any())).thenReturn(ReleasePages.Answer.MISSING);
        return image;
    }

    private static List<String> links(VersionInfo info) {
        return info.updates().stream()
                .map(update -> update.releases().url().replace("https://github.com/acme/app/releases", ""))
                .toList();
    }

    @Test
    void eachUpdateLinksToItsOwnRelease() {
        twoUpdates();
        when(pages.find(new GitHubRepository("acme", "app"), "v17.12")).thenReturn(ReleasePages.Answer.FOUND);
        when(pages.find(new GitHubRepository("acme", "app"), "v19.0")).thenReturn(ReleasePages.Answer.FOUND);

        assertEquals(
                List.of("/tag/v17.12", "/tag/v19.0"),
                links(service.resolve(KEY, null).toVersionInfo()));
    }

    @Test
    void aVariantsReleaseIsReadFromItsOwnImage() {
        twoUpdates();
        ImageReference variant =
                ImageReference.tryParse("acme/app:17.12-alpine").orElseThrow();
        when(registry.readManifests(variant, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(variant, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), stated("17.12.3-ls4"))));
        when(pages.find(new GitHubRepository("acme", "app"), "17.12.3-ls4")).thenReturn(ReleasePages.Answer.FOUND);

        assertEquals(
                List.of("/tag/17.12.3-ls4", ""),
                links(service.resolve(KEY, null).toVersionInfo()));
    }

    @Test
    void aFailedTagListKeepsBothUpdatesAndTheirLinks() {
        ImageReference image = twoUpdates();
        when(pages.find(new GitHubRepository("acme", "app"), "v17.12")).thenReturn(ReleasePages.Answer.FOUND);
        when(pages.find(new GitHubRepository("acme", "app"), "v19.0")).thenReturn(ReleasePages.Answer.FOUND);
        VersionObservation first = service.resolve(KEY, null);
        when(registry.listTags(image)).thenReturn(new RegistryLookup.Unavailable<>("offline"));

        VersionInfo second = service.resolve(KEY, first).toVersionInfo();

        assertEquals(first.toVersionInfo(), second);
        assertEquals(2, second.updates().size());
    }

    // Debian's, which says nothing about the app.
    @Test
    void aSingleNumbersReleaseIsNotTheBaseImages() {
        when(docker.inspectContainer(KEY)).thenReturn(new ContainerInspection("nginx:17", A, List.of(), SOURCE));
        ImageReference pinned = ImageReference.tryParse("nginx:17").orElseThrow();
        ImageReference newer = ImageReference.tryParse("nginx:19").orElseThrow();
        when(registry.listTags(pinned))
                .thenReturn(new RegistryLookup.Available<>(new TagCatalogue(List.of("17", "19"))));
        when(registry.readManifests(pinned, List.of(A))).thenReturn(manifest(false));
        when(registry.readManifests(newer, List.of(A))).thenReturn(manifest(true));
        when(registry.readImage(newer, B, "linux", "arm64"))
                .thenReturn(new RegistryLookup.Available<>(new ImageMetadata(List.of(), stated("13.2"))));
        when(pages.find(any(), any())).thenReturn(ReleasePages.Answer.MISSING);
        when(pages.find(new GitHubRepository("acme", "app"), "13.2")).thenReturn(ReleasePages.Answer.FOUND);

        assertFalse(VersionInfos.only(service.resolve(KEY, null).toVersionInfo())
                .releases()
                .exact());
    }
}
