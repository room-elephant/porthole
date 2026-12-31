package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.NullMarked;

/**
 * Knows which GitHub repository an image comes from, from its label or the built-in list, which matches the exact image.
 */
@NullMarked
public final class SourceRepositories {
    private static final Pattern ENTRY = Pattern.compile("([\\w-]+)/([\\w.-]+)(?: ([\\w.-]+))?");

    private final Map<String, Source> builtIn = new HashMap<>();

    /**
     * @param tagPrefix what the repository's release tags have before the version, or empty when they are named the
     *     common ways
     */
    record Source(GitHubRepository repository, String tagPrefix) {}

    /** Takes images mapped to {@code owner/repository}, optionally followed by a space and the tag prefix. */
    SourceRepositories(Map<String, String> entries) {
        entries.forEach((image, source) -> builtIn.put(
                ImageReference.tryParse(image)
                        .orElseThrow(() -> new IllegalArgumentException("Not an image: " + image))
                        .canonicalRepository(),
                parse(source)));
    }

    private static Source parse(String source) {
        Matcher entry = ENTRY.matcher(source);
        if (!entry.matches()) throw new IllegalArgumentException("Not a GitHub repository: " + source);
        return new Source(
                new GitHubRepository(entry.group(1), entry.group(2)),
                Optional.ofNullable(entry.group(3)).orElse(""));
    }

    /**
     * Prefers a label the user set on the container, then the built-in repository, then the image's own label, which
     * it may have inherited from its base image.
     */
    Optional<Source> find(ImageReference image, Map<String, String> containerLabels, Map<String, String> imageLabels) {
        Optional<Source> known = Optional.ofNullable(builtIn.get(image.canonicalRepository()));
        Optional<Source> labelled = GitHubRepository.fromLabels(containerLabels)
                .map(repository -> known.filter(source -> source.repository().isSameAs(repository))
                        .orElseGet(() -> new Source(repository, "")));
        boolean setByUser =
                !GitHubRepository.fromLabels(imageLabels).equals(GitHubRepository.fromLabels(containerLabels));
        return setByUser ? labelled.or(() -> known) : known.or(() -> labelled);
    }
}
