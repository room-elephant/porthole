package com.roomelephant.porthole.versions;

import java.math.BigInteger;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/**
 * The newest versions that a repository's tags offer for a pinned tag: one with its major version, and one with a
 * higher major version. A version that starts with a year has no major version, so all of its updates are minor.
 */
@NullMarked
public record TagUpdates(@Nullable Found minor, @Nullable Found major) {
    static final TagUpdates NONE = new TagUpdates(null, null);

    /**
     * @param tag the tag to change to, or null when no tag like the pinned one has this version
     * @param variantChanged whether the tag changes more than the version, as from pg17 to pg18
     * @param newestVersion a higher version that has no tag like the pinned one
     */
    public record Found(
            String version,
            @Nullable String tag,
            boolean variantChanged,
            @Nullable String newestVersion) {}

    /** @param running the version that the image states, which says more than a tag such as 1.25 */
    static TagUpdates find(TagShape pinned, @Nullable String running, TagCatalogue catalogue) {
        Set<BigInteger> released = pinned.isSingleNumber() ? releasedMajors(catalogue) : Set.of();
        // A project that only uses whole numbers confirms none of them, the pinned one included.
        boolean confirms = released.contains(pinned.version().major());
        List<TagShape> higher = catalogue.tags().stream()
                .map(TagShape::tryParse)
                .flatMap(Optional::stream)
                .filter(tag -> tag.isNumberedLike(pinned) && isHigher(tag.version(), pinned, running))
                .filter(tag -> !confirms || released.contains(tag.version().major()))
                .toList();
        return new TagUpdates(
                newest(pinned, higher, tag -> !tag.version().isMajorUpdateOf(pinned.version())),
                newest(pinned, higher, tag -> tag.version().isMajorUpdateOf(pinned.version())));
    }

    /** The first numbers of the full versions. A single number may also be a build's or a pull request's tag. */
    private static Set<BigInteger> releasedMajors(TagCatalogue catalogue) {
        return catalogue.tags().stream()
                .map(NumericVersion::leading)
                .flatMap(Optional::stream)
                .map(NumericVersion::major)
                .collect(Collectors.toSet());
    }

    private static @Nullable Found newest(TagShape pinned, List<TagShape> higher, Predicate<TagShape> slot) {
        Optional<TagShape> best = higher.stream()
                .filter(slot)
                .filter(tag -> tag.isVariantOf(pinned))
                .max(TagShape.closestTo(pinned));
        Optional<TagShape> plain = pinned.after().isEmpty()
                ? Optional.empty()
                : higher.stream()
                        .filter(slot)
                        .filter(TagShape::isPlain)
                        .max(Comparator.comparing(TagShape::version).thenComparing(TagShape::tag));
        if (best.isEmpty())
            return plain.map(tag -> new Found(tag.number(), null, false, null)).orElse(null);
        TagShape tag = best.get();
        String newest = plain.filter(other -> other.version().compareTo(tag.version()) > 0)
                .map(TagShape::number)
                .orElse(null);
        return new Found(tag.number(), tag.tag(), tag.changesVariantOf(pinned), newest);
    }

    /**
     * Whether only {@code latest} can tell if there is a newer version: a tag names a higher one that is numbered
     * differently, which may be a release or a tag from an abandoned scheme.
     */
    boolean asksLatest(TagShape pinned, @Nullable String running, TagCatalogue catalogue) {
        return pinned.isPlain()
                && catalogue.tags().stream()
                        .map(TagUpdates::version)
                        .flatMap(Optional::stream)
                        .anyMatch(version ->
                                version.isDated() == pinned.version().isDated() && isNews(version, pinned, running));
    }

    /** Adds the version that {@code latest} states, when the tags confirm that it is a higher one. */
    TagUpdates withLatest(TagShape pinned, @Nullable String running, List<String> stated, TagCatalogue catalogue) {
        Optional<TagShape> latest = stated.stream()
                .map(TagShape::tryParse)
                .flatMap(Optional::stream)
                .filter(shape -> shape.before().isEmpty() && !shape.isSingleNumber())
                .filter(shape -> catalogue.mentions(shape.version()) && isNews(shape.version(), pinned, running))
                .findFirst();
        if (latest.isEmpty()) return this;
        String tag = catalogue.tags().stream()
                .map(TagShape::tryParse)
                .flatMap(Optional::stream)
                .filter(shape ->
                        shape.isPlain() && shape.version().equals(latest.get().version()))
                .max(TagShape.closestTo(pinned))
                .map(TagShape::tag)
                .orElse(null);
        Found found = new Found(latest.get().number(), tag, false, null);
        return latest.get().version().isMajorUpdateOf(pinned.version())
                ? new TagUpdates(minor, found)
                : new TagUpdates(found, major);
    }

    /** The version that a tag names, such as 12.4 in 12.4ubu2604-ls66. A single number may be anything. */
    private static Optional<NumericVersion> version(String tag) {
        return NumericVersion.leading(tag)
                .or(() -> TagShape.tryParse(tag)
                        .filter(shape -> !shape.isSingleNumber())
                        .map(TagShape::version));
    }

    /** Whether a version is higher than every known one, and not one of them written more precisely. */
    private boolean isNews(NumericVersion version, TagShape pinned, @Nullable String running) {
        return isHigher(version, pinned, running)
                && !version.refines(pinned.version())
                && Stream.of(minor, major)
                        .filter(Objects::nonNull)
                        .map(found -> new NumericVersion(TagShape.numbers(found.version())))
                        .noneMatch(found -> version.refines(found) || found.compareTo(version) >= 0);
    }

    private static boolean isHigher(NumericVersion version, TagShape pinned, @Nullable String running) {
        return version.compareTo(pinned.version()) > 0
                && NumericVersion.leading(running)
                        .filter(installed -> installed.refines(pinned.version()))
                        .filter(installed -> version.compareTo(installed) <= 0)
                        .isEmpty();
    }
}
