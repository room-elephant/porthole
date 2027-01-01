package com.roomelephant.porthole.versions;

import java.math.BigInteger;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/**
 * A tag split around its version, as in version- 12.3 ubu2604. The text says which variant of the image it is.
 *
 * @param before the text before the version, without the version's own {@code v}
 * @param number the version as written, without a {@code v}
 */
@NullMarked
public record TagShape(String tag, String before, String number, NumericVersion version, String after) {
    /** Such as 17 in 17-alpine3.20. A longer number is a build or a date. */
    private static final Pattern SINGLE = Pattern.compile("v?(\\d{1,3})(?=$|-[A-Za-z])");
    /** Not right after a word, where it is another program's: Alpine's in stable-alpine3.20. */
    private static final Pattern DOTTED = Pattern.compile("(?<![^-_.])(?<![^A-Za-z]\\.)v?(\\d++(?:\\.\\d++)++)");

    private static final String HASH = "(?<![0-9a-z])[0-9a-f]{7,}+(?![0-9a-z])";
    private static final String ARCHITECTURE = "(?<![0-9a-z])(?:arm64v8|arm32v[567]|amd64|arm64|armv7|armhf|i386|386"
            + "|x86_64|s390x|ppc64le|riscv64)(?![0-9a-z])";
    private static final Pattern CHANGEABLE =
            Pattern.compile("(?<hash>" + HASH + ")|(?<architecture>" + ARCHITECTURE + ")|\\d++(?:\\.\\d++)*+");
    private static final String BEFORE_RELEASE = "alpha|beta|rc|snapshot|preview|pre";
    private static final String PRE_RELEASE = "(?:" + BEFORE_RELEASE + "|develop|dev|nightly|canary)";
    /** Right after the version: Temurin's build number, as in 21.0.5_11-jre, or a package's at the end: 2.4.0-1. */
    private static final Pattern REVISION = Pattern.compile("(?:_|-(?=\\d++$))\\d++");
    /** LinuxServer.io's and Alpine's build numbers, and a pre-release's. */
    private static final Pattern BUILD = Pattern.compile(
            "(?:-(?:ls|r)|(?:^|[-_.])" + PRE_RELEASE + "[.-]?)(\\d++(?:\\.\\d++)*+)", Pattern.CASE_INSENSITIVE);

    private static final Pattern HASHES = Pattern.compile(HASH);

    private static final Pattern UNRELEASED =
            Pattern.compile("(?<![a-z])" + PRE_RELEASE + "(?![a-z])", Pattern.CASE_INSENSITIVE);
    /** Leaves out the words that may also name a variant, such as -dev for one with build tools, or a channel. */
    private static final Pattern RELEASE_MARKER = Pattern.compile(
            "[-_.]?(?<![a-z])(?:" + BEFORE_RELEASE + ")(?:[.-]?\\d++(?:\\.\\d++)*+)?(?![a-z0-9])",
            Pattern.CASE_INSENSITIVE);

    private static final Pattern DIGITS = Pattern.compile("\\d++");

    public static Optional<TagShape> tryParse(@Nullable String tag) {
        if (tag == null) return Optional.empty();
        Matcher version = SINGLE.matcher(tag);
        if (!version.lookingAt()) {
            version = DOTTED.matcher(tag);
            if (!version.find()) return Optional.empty();
        }
        String number = version.group(1);
        return Optional.of(new TagShape(
                tag,
                tag.substring(0, version.start()),
                number,
                new NumericVersion(numbers(number)),
                tag.substring(version.end(1))));
    }

    /** Whether the tag is only a version. */
    boolean isPlain() {
        return before.isEmpty() && after.isEmpty();
    }

    boolean isSingleNumber() {
        return version.components().size() == 1;
    }

    /** Whether the text after the version marks one that isn't out yet, as in 2.1.0-dev. */
    boolean isPreRelease() {
        return UNRELEASED.matcher(after).find();
    }

    /** Repositories keep tags from abandoned schemes, such as dates, that would otherwise outrank every release. */
    boolean isNumberedLike(TagShape pinned) {
        return version.components().size() == pinned.version.components().size()
                && version.isDated() == pinned.version.isDated();
    }

    /** Whether both name the same variant, though numbers in it may differ, as in pg17 and pg18. */
    boolean isVariantOf(TagShape pinned) {
        return before.equals(pinned.before) && words(after).equals(words(pinned.after));
    }

    /** Whether the pinned tag is a pre-release, and this one is its variant without the marker, as 2.0.0 of 2.0.0-rc1. */
    boolean isReleaseOf(TagShape pinned) {
        Matcher marker = RELEASE_MARKER.matcher(pinned.after);
        return marker.find() && before.equals(pinned.before) && words(after).equals(words(marker.replaceFirst("")));
    }

    /** Whether a release follows that has the same numbers, unlike for a word that may also name a variant. */
    boolean precedesRelease() {
        return RELEASE_MARKER.matcher(after).find();
    }

    /** Whether the tag moves from one pre-release to the next, as 8.4-rc does, also after 8.4 is out. */
    boolean isMovingPreRelease() {
        Matcher marker = RELEASE_MARKER.matcher(after);
        return version.components().size() < 3
                && marker.find()
                && numbers(marker.group()).isEmpty();
    }

    /** Whether numbers in the variant differ, other than those that only name a build. */
    boolean changesVariantOf(TagShape pinned) {
        return !variantNumbers().equals(pinned.variantNumbers());
    }

    /**
     * Orders variants of the pinned tag by version, and those of one version by how little else they change, with a
     * release above its pre-releases.
     */
    static Comparator<TagShape> closestTo(TagShape pinned) {
        List<BigInteger> wanted = pinned.variantNumbers();
        return Comparator.comparing(TagShape::version)
                .thenComparing(shape -> shape.isReleaseOf(pinned))
                .thenComparing(TagShape::variantNumbers, (left, right) -> compareCloseness(left, right, wanted))
                .thenComparing(TagShape::builds, TagShape::compareNumbers)
                .thenComparing(shape -> shape.hasPrefix() == pinned.hasPrefix())
                .thenComparing(TagShape::tag);
    }

    /** Higher numbers are closer than lower ones, because a variant rarely goes back. */
    private static int compareCloseness(List<BigInteger> left, List<BigInteger> right, List<BigInteger> wanted) {
        int leftSide = compareNumbers(left, wanted);
        int rightSide = compareNumbers(right, wanted);
        if (leftSide >= 0 && rightSide >= 0) return -compareNumbers(left, right);
        if (leftSide < 0 && rightSide < 0) return compareNumbers(left, right);
        return Integer.compare(leftSide, rightSide);
    }

    private static int compareNumbers(List<BigInteger> left, List<BigInteger> right) {
        for (int i = 0; i < Math.min(left.size(), right.size()); i++) {
            int comparison = left.get(i).compareTo(right.get(i));
            if (comparison != 0) return comparison;
        }
        return Integer.compare(left.size(), right.size());
    }

    private static String words(String text) {
        return CHANGEABLE.matcher(text).replaceAll(match -> {
            if (match.group("hash") != null) return "#hash";
            return match.group("architecture") != null ? match.group("architecture") : "#";
        });
    }

    private List<BigInteger> variantNumbers() {
        String withoutBuilds = BUILD.matcher(after.substring(revisionEnd())).replaceAll("");
        return numbers(HASHES.matcher(withoutBuilds).replaceAll(""));
    }

    private List<BigInteger> builds() {
        int end = revisionEnd();
        return Stream.concat(
                        numbers(after.substring(0, end)).stream(),
                        BUILD.matcher(after.substring(end))
                                .results()
                                .flatMap(build -> numbers(build.group(1)).stream()))
                .toList();
    }

    private int revisionEnd() {
        Matcher revision = REVISION.matcher(after);
        return revision.lookingAt() ? revision.end() : 0;
    }

    private boolean hasPrefix() {
        return tag.startsWith("v", before.length());
    }

    static List<BigInteger> numbers(String text) {
        return DIGITS.matcher(text)
                .results()
                .map(number -> new BigInteger(number.group()))
                .toList();
    }
}
