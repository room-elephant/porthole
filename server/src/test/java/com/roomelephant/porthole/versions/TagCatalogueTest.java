package com.roomelephant.porthole.versions;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TagCatalogueTest {
    @ParameterizedTest(name = "{0} mentions {1}: {2}")
    @CsvSource({
        "1.25, 1.25, true",
        "1.25, 1.25.3, true",
        "1.25.3, 1.25, true",
        "1.25.3-alpine, 1.25, true",
        "1.26, 1.25, false",
        "1.26.3, 1.25, false",
        "latest, 1.25, false"
    })
    void mentionsAVersionInAShorterOrMorePreciseForm(String tag, String version, boolean mentioned) {
        var catalogue = new TagCatalogue(List.of("latest", tag));

        assertThat(catalogue.mentions(NumericVersion.tryParse(version).orElseThrow()))
                .isEqualTo(mentioned);
    }
}
