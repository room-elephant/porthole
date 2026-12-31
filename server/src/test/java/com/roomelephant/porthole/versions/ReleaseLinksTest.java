package com.roomelephant.porthole.versions;

import static org.assertj.core.api.Assertions.assertThat;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class ReleaseLinksTest {
    private static final ImageReference IMAGE =
            ImageReference.tryParse("nginx:1.0").orElseThrow();
    private static final Map<String, String> LABELS =
            Map.of("org.opencontainers.image.source", "https://github.com/acme/app");
    private static final ReleaseLink LIST = new ReleaseLink("https://github.com/acme/app/releases", false);

    private final List<String> asked = new ArrayList<>();

    private ReleaseLinks links(String existingTag, ReleasePages.Answer otherwise) {
        return new ReleaseLinks(
                new ReleasePages() {
                    @Override
                    public Answer find(GitHubRepository repository, String tag) {
                        asked.add(tag);
                        return tag.equals(existingTag) ? Answer.FOUND : otherwise;
                    }

                    @Override
                    public void invalidateCache() {
                        // Nothing is cached.
                    }
                },
                new SourceRepositories(
                        Map.of("coredns/coredns", "coredns/coredns", "clamav/clamav", "Cisco-Talos/clamav clamav-")));
    }

    @ParameterizedTest
    @CsvSource({
        "2026.12.2, 2026.12.2",
        "13.4.0, v13.4.0",
        "v3.8.3, v3.8.3",
        "v3.8.3, 3.8.3",
        "2026.11.1, version/2026.11.1",
        "4.1.5-r0-ls378, 4.1.5-r0-ls378"
    })
    void linksToTheReleaseTaggedWithTheVersion(String version, String tag) {
        assertThat(links(tag, ReleasePages.Answer.MISSING).find(IMAGE, LABELS, LABELS, version, List::of))
                .isEqualTo(new ReleaseLink("https://github.com/acme/app/releases/tag/" + tag, true));
    }

    @Test
    void linksToTheListWhenNoTagHasARelease() {
        assertThat(links(null, ReleasePages.Answer.MISSING).find(IMAGE, LABELS, LABELS, "1.2.0", List::of))
                .isEqualTo(LIST);
        assertThat(asked).containsExactly("1.2.0", "v1.2.0", "version/1.2.0");
    }

    // The adapter still knows the releases it found before.
    @ParameterizedTest
    @ValueSource(strings = {"v1.2.0", "1.2.0-ls3"})
    void linksToAKnownReleaseWhenGitHubDoesNotAnswerForTheOtherTags(String known) {
        assertThat(links(known, ReleasePages.Answer.UNAVAILABLE)
                        .find(IMAGE, LABELS, LABELS, "1.2.0", () -> List.of("1.2.0-ls3")))
                .isEqualTo(new ReleaseLink("https://github.com/acme/app/releases/tag/" + known, true));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"1.2/../../other", "1.2?x", "1.2 beta", "1.2#x"})
    void linksToTheListWithoutAskingWhenTheVersionCannotBeATag(String version) {
        assertThat(links(null, ReleasePages.Answer.FOUND).find(IMAGE, LABELS, LABELS, version, List::of))
                .isEqualTo(LIST);
        assertThat(asked).isEmpty();
    }

    @Test
    void hasNoLinkWithoutARepository() {
        assertThat(links(null, ReleasePages.Answer.FOUND).find(IMAGE, Map.of(), Map.of(), "1.2.0", List::of))
                .isNull();
        assertThat(asked).isEmpty();
    }

    @Test
    void linksToTheReleaseTaggedWithTheVersionTheNewImageStates() {
        assertThat(links("1.2.0.11-ls3", ReleasePages.Answer.MISSING)
                        .find(IMAGE, LABELS, LABELS, "1.2.0", () -> List.of("1.2.0.11-ls3")))
                .isEqualTo(new ReleaseLink("https://github.com/acme/app/releases/tag/1.2.0.11-ls3", true));
        assertThat(asked).containsExactly("1.2.0", "v1.2.0", "version/1.2.0", "1.2.0.11-ls3");
    }

    @Test
    void theNewImageDecidesWhenTheVersionIsUnknown() {
        assertThat(links("1.2.0-ls3", ReleasePages.Answer.MISSING)
                        .find(IMAGE, LABELS, LABELS, null, () -> List.of("1.2.0-ls3")))
                .isEqualTo(new ReleaseLink("https://github.com/acme/app/releases/tag/1.2.0-ls3", true));
    }

    @ParameterizedTest
    @ValueSource(strings = {"1.2.0-ls3", "1.2.0/../../x", ""})
    void linksToTheListWhenTheNewImagesVersionHasNoRelease(String stated) {
        assertThat(links(null, ReleasePages.Answer.MISSING).find(IMAGE, LABELS, LABELS, "1.2.0", () -> List.of(stated)))
                .isEqualTo(LIST);
    }

    @Test
    void readsTheNewImageOnlyWhenTheVersionHasNoRelease() {
        AtomicBoolean read = new AtomicBoolean();

        links("1.2.0", ReleasePages.Answer.MISSING).find(IMAGE, LABELS, LABELS, "1.2.0", () -> {
            read.set(true);
            return List.of();
        });

        assertThat(read).isFalse();
    }

    @Test
    void triesEveryVersionTheNewImageStates() {
        assertThat(links("v1.26.3", ReleasePages.Answer.MISSING)
                        .find(IMAGE, LABELS, LABELS, null, () -> List.of("1.26.3+abc", "1.26.3")))
                .isEqualTo(new ReleaseLink("https://github.com/acme/app/releases/tag/v1.26.3", true));
    }

    @Test
    void triesTheCommonTagsForTheVersionTheNewImageStates() {
        assertThat(links("v1.26.3", ReleasePages.Answer.MISSING)
                        .find(IMAGE, LABELS, LABELS, "1.26", () -> List.of("1.26.3")))
                .isEqualTo(new ReleaseLink("https://github.com/acme/app/releases/tag/v1.26.3", true));
    }

    @ParameterizedTest
    @ValueSource(strings = {"clamav-1.5.5", "1.5.5"})
    void triesTheProjectsPrefixAndTheVersionAsStated(String tag) {
        assertThat(links(tag, ReleasePages.Answer.MISSING)
                        .find(
                                ImageReference.tryParse("clamav/clamav").orElseThrow(),
                                Map.of(),
                                Map.of(),
                                null,
                                () -> List.of("1.5.5")))
                .isEqualTo(new ReleaseLink("https://github.com/Cisco-Talos/clamav/releases/tag/" + tag, true));
    }

    @ParameterizedTest
    @CsvSource({
        "coredns/coredns, 1.15.0, coredns/coredns/releases/tag/v1.15.0, v1.15.0",
        "clamav/clamav, 1.5.5, Cisco-Talos/clamav/releases/tag/clamav-1.5.5, clamav-1.5.5",
        "clamav/clamav, v1.5.5, Cisco-Talos/clamav/releases/tag/clamav-1.5.5, clamav-1.5.5"
    })
    void linksAListedImageWithoutALabel(String image, String version, String path, String tag) {
        assertThat(links(tag, ReleasePages.Answer.MISSING)
                        .find(ImageReference.tryParse(image).orElseThrow(), Map.of(), Map.of(), version, List::of))
                .isEqualTo(new ReleaseLink("https://github.com/" + path, true));
    }
}
