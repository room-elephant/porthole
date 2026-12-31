package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/** Finds the page that describes an update. */
@Service
@NullMarked
public final class ReleaseLinks {
    private static final String GITHUB = "https://github.com";
    /** A version can come from a label, which is free text. */
    private static final Pattern TAG = Pattern.compile("\\w[\\w.-]*");

    private final ReleasePages pages;
    private final SourceRepositories sources;

    ReleaseLinks(ReleasePages pages, SourceRepositories sources) {
        this.pages = pages;
        this.sources = sources;
    }

    /**
     * Links to the update's release if GitHub has a page for it, and otherwise to the list of releases. Null when
     * the image's GitHub repository isn't known.
     *
     * @param containerLabels the container's labels, which include its image's
     * @param version the version to update to, when known
     * @param stated reads the full version that the new image states, such as 7.1.2.11103-ls333 for 7.1.2; only asked
     *     when {@code version} leads to no release
     */
    @Nullable
    ReleaseLink find(
            ImageReference image,
            Map<String, String> containerLabels,
            Map<String, String> imageLabels,
            @Nullable String version,
            Supplier<Optional<String>> stated) {
        Optional<SourceRepositories.Source> source = sources.find(image, containerLabels, imageLabels);
        if (source.isEmpty()) return null;
        GitHubRepository repository = source.get().repository();
        Iterator<String> tags = Stream.concat(
                        tags(version, source.get().tagPrefix()).stream(),
                        Stream.of(stated)
                                .map(Supplier::get)
                                .flatMap(Optional::stream)
                                .filter(ReleaseLinks::canBeTag)
                                .flatMap(full -> Stream.concat(
                                        Stream.of(full), tags(full, source.get().tagPrefix()).stream())))
                .distinct()
                .iterator();
        while (tags.hasNext()) {
            String tag = tags.next();
            ReleasePages.Answer answer = pages.find(repository, tag);
            if (answer == ReleasePages.Answer.FOUND) return new ReleaseLink(GITHUB + repository.releasePath(tag), true);
            // The other tags would most likely fail the same way, each after a timeout.
            if (answer == ReleasePages.Answer.UNAVAILABLE) break;
        }
        return new ReleaseLink(GITHUB + repository.releasesPath(), false);
    }

    /** Forgets the pages that weren't found, so that the next check asks again. */
    void invalidateCache() {
        pages.invalidateCache();
    }

    private static boolean canBeTag(String text) {
        return TAG.matcher(text).matches();
    }

    /** The Git tag with the project's own prefix, or those that projects commonly give a version. */
    private static List<String> tags(@Nullable String version, String prefix) {
        if (version == null || !canBeTag(version)) return List.of();
        String number = version.startsWith("v") ? version.substring(1) : version;
        if (!prefix.isEmpty()) return List.of(prefix + number);
        return Stream.of(version, "v" + number, number, "version/" + number)
                .distinct()
                .toList();
    }
}
