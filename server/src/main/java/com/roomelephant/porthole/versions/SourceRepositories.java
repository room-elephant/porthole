package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.NullMarked;

/**
 * Knows which GitHub repository an image comes from: the one its label names, else the built-in one for that exact
 * image.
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

    Optional<Source> find(ImageReference image, Map<String, String> labels) {
        return GitHubRepository.fromLabels(labels)
                .map(repository -> new Source(repository, ""))
                .or(() -> Optional.ofNullable(builtIn.get(image.canonicalRepository())));
    }
}
