package com.roomelephant.porthole.versions;

import java.math.BigInteger;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** Porthole's numeric dotted tags, including short versions; not full Semantic Versioning. */
@NullMarked
public record NumericVersion(List<BigInteger> components) implements Comparable<NumericVersion> {
    static final Pattern FORMAT = Pattern.compile("v?\\d++(?:\\.\\d++)++");

    private static final BigInteger FIRST_YEAR = BigInteger.valueOf(1900);

    public NumericVersion {
        components = List.copyOf(components);
    }

    public static Optional<NumericVersion> tryParse(@Nullable String value) {
        if (value == null || !FORMAT.matcher(value).matches()) return Optional.empty();
        return Optional.of(
                new NumericVersion(Arrays.stream(value.replaceFirst("^v", "").split("\\."))
                        .map(BigInteger::new)
                        .toList()));
    }

    /** The version that text starts with, such as 12.4 in 12.4ubu2604-ls64. */
    static Optional<NumericVersion> leading(@Nullable String value) {
        if (value == null) return Optional.empty();
        Matcher start = FORMAT.matcher(value);
        return start.lookingAt() ? tryParse(start.group()) : Optional.empty();
    }

    /** Whether this version is the other one or a more precise form of it, as 1.25.3 is of 1.25. */
    boolean refines(NumericVersion other) {
        return components.size() >= other.components.size()
                && components.subList(0, other.components.size()).equals(other.components);
    }

    BigInteger major() {
        return components.getFirst();
    }

    /**
     * Whether the first number is higher, which most projects change for a release that breaks something. A year isn't
     * one.
     */
    boolean isMajorUpdateOf(NumericVersion other) {
        return !other.isDated() && major().compareTo(other.major()) > 0;
    }

    /** Whether the version starts with a year, as in 2021.11.18. */
    boolean isDated() {
        return major().compareTo(FIRST_YEAR) >= 0;
    }

    @Override
    public int compareTo(NumericVersion other) {
        for (int i = 0; i < Math.max(components.size(), other.components.size()); i++) {
            BigInteger left = i < components.size() ? components.get(i) : BigInteger.ZERO;
            BigInteger right = i < other.components.size() ? other.components.get(i) : BigInteger.ZERO;
            int comparison = left.compareTo(right);
            if (comparison != 0) return comparison;
        }
        return 0;
    }
}
