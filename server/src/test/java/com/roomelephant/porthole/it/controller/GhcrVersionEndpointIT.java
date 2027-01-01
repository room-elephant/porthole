package com.roomelephant.porthole.it.controller;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.assertj.core.api.Assertions.assertThat;

import com.roomelephant.porthole.it.infra.IntegrationTestBase;
import com.roomelephant.porthole.shared.ImageReference;
import com.roomelephant.porthole.versions.ReleaseLink;
import com.roomelephant.porthole.versions.UpdateKind;
import com.roomelephant.porthole.versions.VersionInfo;
import com.roomelephant.porthole.versions.VersionInfos;
import com.roomelephant.porthole.versions.VersionUpdate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;

class GhcrVersionEndpointIT extends IntegrationTestBase {
    private static final String REPOSITORY = "graalvm/native-image-community";
    // Fixed, because Porthole inspects this image while native hints are recorded.
    private static final String SOURCE = "ghcr.io/" + REPOSITORY + ":25.0.2";
    private static final String TAG = "0.0." + System.currentTimeMillis();
    private static final String INSTALLED = TAG + ".1";
    private static final String IMAGE = "ghcr.io/" + REPOSITORY + ":" + TAG;
    private static final String INDEX = "application/vnd.oci.image.index.v1+json";
    private static final String DIFFERENT = "sha256:" + "b".repeat(64);
    private GenericContainer<?> fixture;
    private GenericContainer<?> pinned;
    private static String digest;

    @BeforeAll
    static void startGhcrFixture() throws InterruptedException {
        var docker = DockerClientFactory.instance().client();
        docker.pullImageCmd(SOURCE).start().awaitCompletion();
        var image = ImageReference.tryParse(SOURCE).orElseThrow();
        List<String> digests = docker.inspectImageCmd(SOURCE).exec().getRepoDigests();
        digest = image.matchingDigests(digests).getFirst();
        docker.tagImageCmd(SOURCE, "ghcr.io/" + REPOSITORY, TAG).exec();
    }

    @org.junit.jupiter.api.BeforeEach
    void prepareContainers() {
        fixture = sleeper(IMAGE);
        pinned = sleeper("ghcr.io/" + REPOSITORY + "@" + digest);
    }

    private static GenericContainer<?> sleeper(String image) {
        return new GenericContainer<>(image)
                .withImagePullPolicy(name -> false)
                .withCreateContainerCmdModifier(cmd -> cmd.withEntrypoint("/bin/sh"))
                .withCommand("-c", "echo ready; sleep 3600")
                .withEnv("NATIVE_IMAGE_COMMUNITY_VERSION", INSTALLED)
                .withLabel("org.opencontainers.image.source", "https://github.com/acme/app")
                .waitingFor(Wait.forLogMessage(".*ready.*", 1));
    }

    @AfterAll
    static void stopGhcrFixture() {
        DockerClientFactory.instance().client().removeImageCmd(IMAGE).exec();
    }

    @Test
    void numericGhcrUpdateUsesEveryTagPageDespiteMissingManifest() {
        auth();
        wireMockClient()
                .stubFor(get(urlEqualTo("/ghcr/v2/" + REPOSITORY + "/tags/list?n=1000"))
                        .withHeader("Authorization", equalTo("Bearer ghcr-token"))
                        .willReturn(okJson("{\"tags\":[\"1.0.0\"]}")
                                .withHeader(
                                        "Link",
                                        "</ghcr/v2/" + REPOSITORY + "/tags/list?n=1000&last=1.0.0>; rel=\"next\"")));
        wireMockClient()
                .stubFor(get(urlEqualTo("/ghcr/v2/" + REPOSITORY + "/tags/list?n=1000&last=1.0.0"))
                        .withHeader("Authorization", equalTo("Bearer ghcr-token"))
                        .willReturn(okJson("{\"tags\":[\"2.0.0\"]}")));
        wireMockClient()
                .stubFor(head(urlEqualTo("/ghcr/v2/" + REPOSITORY + "/manifests/" + TAG))
                        .willReturn(aResponse().withStatus(404)));
        wireMockClient()
                .stubFor(
                        head(urlEqualTo("/github/acme/app/releases/tag/v2.0.0")).willReturn(ok()));
        wireMockClient()
                .stubFor(get(urlEqualTo("/github-api/repos/acme/app/releases/tags/v2.0.0"))
                        .willReturn(okJson("{}")));
        var version = fetchVersion(fixture);
        assertThat(version.currentVersion()).isEqualTo(INSTALLED);
        assertThat(VersionInfos.only(version).version()).isEqualTo("2.0.0");
        assertThat(VersionInfos.only(version).kind()).isEqualTo(UpdateKind.NEW_MAJOR_VERSION);
        assertThat(VersionInfos.only(version).releases())
                .isEqualTo(new ReleaseLink("https://github.com/acme/app/releases/tag/v2.0.0", true));
    }

    @ParameterizedTest
    @CsvSource({"same,true,", "different,true,CHANGED", "different,false,"})
    void ghcrWarningsRequireComparableManifestEvidence(String remote, boolean compatible, UpdateKind expected) {
        auth();
        wireMockClient()
                .stubFor(get(urlEqualTo("/ghcr/v2/" + REPOSITORY + "/tags/list?n=1000"))
                        .willReturn(okJson("{\"tags\":[\"" + TAG + "\"]}")));
        manifest(TAG, remote.equals("same") ? digest : DIFFERENT, INDEX);
        if (!remote.equals("same")) {
            manifest(digest, digest, compatible ? INDEX : "application/vnd.oci.image.manifest.v1+json");
        }
        assertThat(fetchVersion(fixture).updates())
                .extracting(VersionUpdate::kind)
                .isEqualTo(expected == null ? List.of() : List.of(expected));
    }

    @Test
    void aRebuildForAnotherPlatformIsNoUpdate() {
        fixture.start();
        auth();
        wireMockClient()
                .stubFor(get(urlEqualTo("/ghcr/v2/" + REPOSITORY + "/tags/list?n=1000"))
                        .willReturn(okJson("{\"tags\":[\"" + TAG + "\"]}")));
        manifest(TAG, DIFFERENT, INDEX);
        manifest(digest, digest, INDEX);
        Optional<String> running = runningImage();
        // Without the exact image, the old index has to say what was there before.
        if (running.isEmpty()) index(digest, "a".repeat(64), "1");
        index(DIFFERENT, running.orElse("a".repeat(64)), "2");

        VersionInfo version = fetchVersion(fixture);

        assertThat(version.updates()).isEmpty();
        assertThat(version.checked()).isTrue();
    }

    /**
     * The digest, without its algorithm, of the image that Docker says the container runs, if it does. Asked as Porthole does, without an API version: Testcontainers uses an older one, which leaves it out.
     */
    private Optional<String> runningImage() {
        var config = com.github.dockerjava.core.DefaultDockerClientConfig.createDefaultConfigBuilder()
                .withDockerHost(org.testcontainers.DockerClientFactory.instance()
                        .getTransportConfig()
                        .getDockerHost()
                        .toString())
                .build();
        var http = new com.github.dockerjava.zerodep.ZerodepDockerHttpClient.Builder()
                .dockerHost(config.getDockerHost())
                .build();
        try (var client = com.github.dockerjava.core.DockerClientImpl.getInstance(config, http)) {
            return client.inspectContainerCmd(fixture.getContainerId())
                                    .exec()
                                    .getRawValues()
                                    .get("ImageManifestDescriptor")
                            instanceof Map<?, ?> image
                    ? Optional.of(image.get("digest").toString().split(":")[1])
                    : Optional.empty();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    /** An index with the same images for the usual hosts, and another one for s390x. */
    private void index(String reference, String running, String other) {
        String entry = "{\"digest\":\"sha256:%s\",\"platform\":{\"os\":\"linux\",\"architecture\":\"%s\"}}";
        String entries = String.join(
                ",",
                entry.formatted(running, "amd64"),
                entry.formatted(running, "arm64"),
                entry.formatted(other.repeat(64), "s390x"));
        wireMockClient()
                .stubFor(get(urlEqualTo("/ghcr/v2/" + REPOSITORY + "/manifests/" + reference))
                        .withHeader("Authorization", equalTo("Bearer ghcr-token"))
                        .willReturn(okJson("{\"manifests\":[" + entries + "]}")));
    }

    @Test
    void pinnedGhcrImageNeverContactsAnyRegistry() {
        assertThat(fetchVersion(pinned).updates()).isEmpty();
        assertThat(wireMockClient().getAllServeEvents().stream()
                        .filter(event -> event.getRequest().getUrl().contains(REPOSITORY)))
                .isEmpty();
    }

    private void auth() {
        wireMockClient()
                .stubFor(get(urlEqualTo("/ghcr/token?service=ghcr.io&scope=repository:" + REPOSITORY + ":pull"))
                        .willReturn(okJson("{\"token\":\"ghcr-token\"}")));
    }

    private void manifest(String reference, String value, String type) {
        wireMockClient()
                .stubFor(head(urlEqualTo("/ghcr/v2/" + REPOSITORY + "/manifests/" + reference))
                        .withHeader("Authorization", equalTo("Bearer ghcr-token"))
                        .willReturn(aResponse()
                                .withHeader("Content-Type", type)
                                .withHeader("Docker-Content-Digest", value)));
    }

    @org.junit.jupiter.api.AfterEach
    void stopFixtures() {
        stopPorthole();
        pinned.stop();
        fixture.stop();
    }

    private VersionInfo fetchVersion(GenericContainer<?> container) {
        if (!container.isRunning()) container.start();
        return fetchCachedVersion(container.getContainerId());
    }
}
