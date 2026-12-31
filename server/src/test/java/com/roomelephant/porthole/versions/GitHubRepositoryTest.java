package com.roomelephant.porthole.versions;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class GitHubRepositoryTest {
    private static final String SOURCE = "org.opencontainers.image.source";

    @ParameterizedTest
    @ValueSource(
            strings = {
                "https://github.com/acme/my.app_1",
                "https://github.com/acme/my.app_1/",
                "https://github.com/acme/my.app_1.git",
                "https://github.com/acme/my.app_1.git/",
                " https://github.com/acme/my.app_1 "
            })
    void readsTheRepositoryOfTheSourceLabel(String label) {
        assertThat(GitHubRepository.fromLabels(Map.of(SOURCE, label)))
                .contains(new GitHubRepository("acme", "my.app_1"));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "",
                "acme/app",
                "http://github.com/acme/app",
                "https://github.com/acme",
                "https://github.com/acme/app/tree/main",
                "https://github.com/acme/app?tab=readme",
                "https://github.com/acme/..",
                "https://github.com/acme/.",
                "https://github.com/acme/.git",
                "https://github.com.evil.example/acme/app",
                "https://github.com@evil.example/acme/app",
                "https://gitlab.com/acme/app",
                "javascript:alert(1)//https://github.com/acme/app"
            })
    void ignoresAnythingElse(String label) {
        assertThat(GitHubRepository.fromLabels(Map.of(SOURCE, label))).isEmpty();
    }

    @Test
    void ignoresAnImageWithoutTheLabel() {
        assertThat(GitHubRepository.fromLabels(Map.of())).isEmpty();
    }
}
