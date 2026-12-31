package com.roomelephant.porthole.versions;

import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.NullMarked;

/** The GitHub repository an image says it comes from. */
@NullMarked
public record GitHubRepository(String owner, String name) {
    private static final String LABEL_SOURCE = "org.opencontainers.image.source";
    private static final Pattern URL =
            Pattern.compile("https://github\\.com/([A-Za-z0-9-]+)/([\\w-][\\w.-]*?)(?:\\.git)?/?");

    /** Whoever built the image wrote the label, so anything but a plain repository URL is ignored. */
    static Optional<GitHubRepository> fromLabels(Map<String, String> labels) {
        Matcher url = URL.matcher(labels.getOrDefault(LABEL_SOURCE, "").strip());
        return url.matches() ? Optional.of(new GitHubRepository(url.group(1), url.group(2))) : Optional.empty();
    }

    /** GitHub ignores case in names. */
    boolean isSameAs(GitHubRepository other) {
        return owner.equalsIgnoreCase(other.owner) && name.equalsIgnoreCase(other.name);
    }

    /** The path of the list of releases. */
    String releasesPath() {
        return "/" + owner + "/" + name + "/releases";
    }

    /** The path of the page that GitHub has for a tag's release. */
    public String releasePath(String tag) {
        return releasesPath() + "/tag/" + tag;
    }

    /** The path of a tag's release in GitHub's API. */
    public String releaseApiPath(String tag) {
        return "/repos" + releasesPath() + "/tags/" + tag;
    }
}
