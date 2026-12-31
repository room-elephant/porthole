package com.roomelephant.porthole.shared;

import java.net.URI;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** A named Docker image reference. Registry identity is independent of HTTP transport configuration. */
@NullMarked
public record ImageReference(
        String registry,
        String repository,
        @Nullable String tag,
        @Nullable String digest) {
    private static final String DOCKER_HUB = "docker.io";
    private static final Set<String> HUB = Set.of(DOCKER_HUB, "index.docker.io", "registry-1.docker.io");
    private static final String COMPONENT = "[a-z0-9]++(?:(?:\\.|_{1,2}|-++)[a-z0-9]++)*+";
    private static final Pattern REPOSITORY_PATTERN = Pattern.compile(COMPONENT + "(?:/" + COMPONENT + ")*+");
    private static final Pattern TAG_PATTERN = Pattern.compile("\\w[\\w.-]{0,127}");
    private static final Pattern DIGEST_PATTERN = Pattern.compile("(?:sha256:[a-f0-9]{64}|sha512:[a-f0-9]{128})");

    public static Optional<ImageReference> tryParse(@Nullable String input) {
        if (input == null
                || input.isBlank()
                || !input.equals(input.strip())
                || input.matches("(?:sha256:)?[a-f0-9]{64}")) {
            return Optional.empty();
        }
        String[] parts = input.split("@", -1);
        if (parts.length > 2
                || (parts.length == 2 && !DIGEST_PATTERN.matcher(parts[1]).matches())) return Optional.empty();
        String name = parts[0];
        String digest = parts.length == 2 ? parts[1] : null;
        String tag = null;
        int colon = name.lastIndexOf(':');
        if (colon > name.lastIndexOf('/')) {
            tag = name.substring(colon + 1);
            if (!TAG_PATTERN.matcher(tag).matches()) return Optional.empty();
            name = name.substring(0, colon);
        }
        return resolveName(name, tag, digest);
    }

    private static Optional<ImageReference> resolveName(String name, @Nullable String tag, @Nullable String digest) {
        String registry = DOCKER_HUB;
        int slash = name.indexOf('/');
        if (slash >= 0 && isRegistryPrefix(name.substring(0, slash))) {
            String prefix = name.substring(0, slash);
            if (!validAuthority(prefix)) return Optional.empty();
            registry = prefix.toLowerCase(Locale.ROOT);
            name = name.substring(slash + 1);
        }
        if (HUB.contains(registry)) registry = DOCKER_HUB;
        if (registry.equals(DOCKER_HUB) && !name.contains("/")) name = "library/" + name;
        if (name.length() > 255 || !REPOSITORY_PATTERN.matcher(name).matches()) return Optional.empty();
        return Optional.of(new ImageReference(registry, name, tag, digest));
    }

    private static boolean isRegistryPrefix(String prefix) {
        return prefix.equals("localhost")
                || prefix.contains(".")
                || prefix.contains(":")
                || !prefix.equals(prefix.toLowerCase(Locale.ROOT));
    }

    private static boolean validAuthority(String authority) {
        try {
            URI uri = URI.create("https://" + authority);
            return uri.getHost() != null
                    && uri.getRawUserInfo() == null
                    && uri.getRawQuery() == null
                    && uri.getRawFragment() == null
                    && uri.getRawPath().isEmpty()
                    && (uri.getPort() == -1 || (uri.getPort() > 0 && uri.getPort() <= 65535));
        } catch (IllegalArgumentException _) {
            return false;
        }
    }

    public String canonicalRepository() {
        return registry + "/" + repository;
    }

    public String leafName() {
        return repository.substring(repository.lastIndexOf('/') + 1);
    }

    /** The last two parts of the repository, or its only part: {@code vaultwarden/server}. */
    public String ownerAndName() {
        int name = repository.lastIndexOf('/');
        return repository.substring(repository.lastIndexOf('/', name - 1) + 1);
    }

    public @Nullable String lookupTag() {
        if (digest != null) return null;
        return tag == null ? "latest" : tag;
    }

    public boolean isMutable() {
        return digest == null;
    }

    public List<String> matchingDigests(List<String> repoDigests) {
        return repoDigests.stream()
                .map(ImageReference::tryParse)
                .flatMap(Optional::stream)
                .filter(ref -> ref.canonicalRepository().equals(canonicalRepository()) && ref.digest != null)
                .flatMap(ref -> Optional.ofNullable(ref.digest).stream())
                .distinct()
                .toList();
    }
}
