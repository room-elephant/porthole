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
     * @param newestVersion a higher version, or the release of this one, that has no tag like the pinned one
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
                .filter(tag -> tag.isNumberedLike(pinned) && isNewer(tag, pinned, running))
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
                .filter(tag -> tag.isVariantOf(pinned) || tag.isReleaseOf(pinned))
                .max(TagShape.closestTo(pinned));
        Optional<TagShape> plain = pinned.isPlain()
                ? Optional.empty()
                : higher.stream()
                        .filter(slot)
                        .filter(TagShape::isPlain)
                        .max(Comparator.comparing(TagShape::version).thenComparing(TagShape::tag));
        if (best.isEmpty())
            return plain.map(tag -> new Found(tag.number(), null, false, null)).orElse(null);
        TagShape tag = best.get();
        int lowest = tag.precedesRelease() ? 0 : 1;
        String newest = plain.filter(other -> other.version().compareTo(tag.version()) >= lowest)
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
                .filter(shape -> shape.before().isEmpty() && !shape.isSingleNumber() && !shape.isPreRelease())
                .filter(shape -> catalogue.mentions(shape.version()) && isNews(shape.version(), pinned, running))
                .findFirst();
        if (latest.isEmpty()) return this;
        TagShape stating = latest.get();
        // The image may state 12.4.1, or 12.4.0, where the tag says 12.4.
        Optional<TagShape> plain = catalogue.tags().stream()
                .map(TagShape::tryParse)
                .flatMap(Optional::stream)
                .filter(shape -> shape.isPlain() && !shape.isSingleNumber())
                .filter(shape -> stating.version().refines(shape.version())
                        || stating.version().compareTo(shape.version()) == 0)
                .filter(shape -> isHigher(shape.version(), pinned, running))
                .max(TagShape.closestTo(pinned));
        boolean isMajor = stating.version().isMajorUpdateOf(pinned.version());
        Found found = plain.map(tag -> new Found(tag.number(), tag.tag(), false, null))
                .orElseGet(() -> withoutTag(stating.number(), isMajor ? major : minor));
        return isMajor ? new TagUpdates(minor, found) : new TagUpdates(found, major);
    }

    /** A version that has no tag is only named next to an update that has one. */
    private static Found withoutTag(String version, @Nullable Found offered) {
        return offered == null || offered.tag() == null
                ? new Found(version, null, false, null)
                : new Found(offered.version(), offered.tag(), offered.variantChanged(), version);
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

    /** A release is newer than a pre-release with the same numbers. */
    private static boolean isNewer(TagShape tag, TagShape pinned, @Nullable String running) {
        NumericVersion installed = installed(pinned, running);
        int comparison = tag.version().compareTo(installed);
        if (comparison != 0) return comparison > 0;
        // Only an image that says more than its moving tag shows that the release isn't an older one.
        boolean known = !pinned.isMovingPreRelease() || !installed.equals(pinned.version());
        return known && tag.isReleaseOf(pinned);
    }

    private static boolean isHigher(NumericVersion version, TagShape pinned, @Nullable String running) {
        return version.compareTo(installed(pinned, running)) > 0;
    }

    /** The version that runs, as precisely as it is known. */
    private static NumericVersion installed(TagShape pinned, @Nullable String running) {
        return NumericVersion.leading(running)
                .filter(version -> version.refines(pinned.version()))
                .orElse(pinned.version());
    }
}
