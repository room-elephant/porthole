package com.roomelephant.porthole.versions.github;

import jakarta.validation.constraints.NotBlank;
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
        @NotBlank(message = "GitHub URL must be configured") String url) {}
