package com.roomelephant.porthole.shared;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;

class UrlSchemeTest {
    @ParameterizedTest
    @EnumSource
    void parsesItsOwnValue(UrlScheme scheme) {
        assertThat(UrlScheme.parse(scheme.value())).isEqualTo(scheme);
    }

    @Test
    void valuesAreLowerCase() {
        assertThat(UrlScheme.values()).extracting(UrlScheme::value).containsExactly("http", "https");
    }

    @ParameterizedTest
    @ValueSource(strings = {"HTTPS", "ftp", ""})
    void rejectsAnythingElse(String value) {
        assertThatThrownBy(() -> UrlScheme.parse(value))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("scheme must be http or https");
    }
}
