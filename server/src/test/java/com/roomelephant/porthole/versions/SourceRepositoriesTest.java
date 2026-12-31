package com.roomelephant.porthole.versions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.roomelephant.porthole.shared.ImageReference;
import java.io.IOException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class SourceRepositoriesTest {
    private static final Map<String, String> LABELS =
            Map.of("org.opencontainers.image.source", "https://github.com/acme/labelled");

    private final SourceRepositories sources = new SourceRepositories(
            Map.of("nginx", "nginx/nginx release-", "acme/app", "acme/source", "ghcr.io/acme/tool", "acme/tool"));

    private static ImageReference image(String name) {
        return ImageReference.tryParse(name).orElseThrow();
    }

    @ParameterizedTest
    @CsvSource({
        "nginx:1.25, nginx, nginx, release-",
        "docker.io/library/nginx:1.25, nginx, nginx, release-",
        "acme/app:1.0, acme, source, ''",
        "ghcr.io/acme/tool:1.0, acme, tool, ''"
    })
    void knowsTheRepositoryOfAListedImage(String image, String owner, String name, String prefix) {
        assertThat(sources.find(image(image), Map.of(), Map.of()))
                .contains(new SourceRepositories.Source(new GitHubRepository(owner, name), prefix));
    }

    // Someone else's image can have the same name.
    @ParameterizedTest
    @CsvSource({"other/nginx:1.25", "ghcr.io/acme/app:1.0", "acme/tool:1.0", "app:1.0"})
    void ignoresAnImageThatOnlyLooksLikeAListedOne(String image) {
        assertThat(sources.find(image(image), Map.of(), Map.of())).isEmpty();
    }

    private static Map<String, String> label(String source) {
        return Map.of("org.opencontainers.image.source", source);
    }

    // The image may have inherited its label from its base image.
    @Test
    void theListWinsOverTheImagesLabel() {
        assertThat(sources.find(image("nginx:1.25"), LABELS, LABELS))
                .contains(new SourceRepositories.Source(new GitHubRepository("nginx", "nginx"), "release-"));
    }

    @Test
    void aLabelSetOnTheContainerWinsOverTheList() {
        assertThat(sources.find(image("nginx:1.25"), LABELS, label("https://github.com/acme/base")))
                .contains(new SourceRepositories.Source(new GitHubRepository("acme", "labelled"), ""));
    }

    @Test
    void theTagPrefixIsKeptWhenTheContainersLabelNamesTheSameRepository() {
        assertThat(sources.find(image("nginx:1.25"), label("https://github.com/NGINX/nginx"), Map.of()))
                .contains(new SourceRepositories.Source(new GitHubRepository("nginx", "nginx"), "release-"));
    }

    @Test
    void theListFillsInForAContainersLabelThatNamesNoRepository() {
        assertThat(sources.find(image("nginx:1.25"), label("https://dev.azure.com/acme"), Map.of()))
                .contains(new SourceRepositories.Source(new GitHubRepository("nginx", "nginx"), "release-"));
    }

    @Test
    void anImageThatIsNotListedUsesItsLabel() {
        assertThat(sources.find(image("acme/other:1.0"), LABELS, LABELS))
                .contains(new SourceRepositories.Source(new GitHubRepository("acme", "labelled"), ""));
    }

    @ParameterizedTest
    @CsvSource({"Not An Image, acme/app", "acme/app, not-a-repository", "acme/app, acme/app a b"})
    void rejectsAMalformedEntry(String image, String source) {
        assertThatIllegalArgumentException().isThrownBy(() -> new SourceRepositories(Map.of(image, source)));
    }

    @ParameterizedTest
    @CsvSource({
        "coredns/coredns:1.15.0, coredns, coredns, ''",
        "nginx:1.31.11, nginx, nginx, release-",
        "openspeedtest/latest, openspeedtest, Docker-Image, ''",
        "ghcr.io/requarks/wiki:2, requarks, wiki, ''"
    })
    void theBuiltInListIsReadable(String image, String owner, String name, String prefix) throws IOException {
        assertThat(new VersionsConfiguration().sourceRepositories().find(image(image), Map.of(), Map.of()))
                .contains(new SourceRepositories.Source(new GitHubRepository(owner, name), prefix));
    }
}
