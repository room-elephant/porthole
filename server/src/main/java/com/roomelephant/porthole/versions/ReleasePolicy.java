package com.roomelephant.porthole.versions;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.Optional;
import org.jspecify.annotations.*;

@NullMarked
public final class ReleasePolicy {
    /**
     * The highest tag numbered like the image's own tag, or like the installed version when that tag is not numeric.
     * Repositories keep tags from abandoned schemes, such as dates, that would otherwise outrank every release.
     */
    public @Nullable String latest(ImageReference image, @Nullable String current, TagCatalogue catalogue) {
        NumericVersion installed = NumericVersion.tryParse(image.lookupTag())
                .or(() -> NumericVersion.leading(current))
                .orElse(null);
        String best = null;
        NumericVersion highest = null;
        for (String tag : catalogue.tags()) {
            Optional<NumericVersion> candidate = NumericVersion.tryParse(tag);
            if (candidate.isEmpty() || (installed != null && !numberedAlike(candidate.get(), installed))) continue;
            int comparison = highest == null ? 1 : candidate.get().compareTo(highest);
            if (comparison > 0 || (comparison == 0 && tag.compareTo(best) > 0)) {
                best = tag;
                highest = candidate.get();
            }
        }
        return best;
    }

    private static boolean numberedAlike(NumericVersion candidate, NumericVersion installed) {
        return candidate.components().size() == installed.components().size()
                && (!candidate.isDated() || installed.isDated());
    }
}
