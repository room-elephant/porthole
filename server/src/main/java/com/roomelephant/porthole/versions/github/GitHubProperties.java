package com.roomelephant.porthole.versions.github;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.NullMarked;
import org.springframework.aot.hint.annotation.RegisterReflectionForBinding;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** Changes where release pages are looked up, never where the links that users open point. */
@Validated
@NullMarked
@ConfigurationProperties(prefix = "porthole.github")
@RegisterReflectionForBinding(GitHubProperties.class)
public record GitHubProperties(
        @NotNull(message = "GitHub URL must be configured")
        @Pattern(regexp = PLAIN_URL, message = "GitHub URL must start with http:// or https:// and not end with /")
        String url,

        @NotNull(message = "GitHub API URL must be configured")
        @Pattern(regexp = PLAIN_URL, message = "GitHub API URL must start with http:// or https:// and not end with /")
        String apiUrl) {
    private static final String PLAIN_URL = "https?://[^\\s/]++(?:/[^\\s/]++)*+";
}
