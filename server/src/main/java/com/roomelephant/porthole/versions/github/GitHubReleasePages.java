package com.roomelephant.porthole.versions.github;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Expiry;
import com.github.benmanes.caffeine.cache.Ticker;
import com.roomelephant.porthole.versions.GitHubRepository;
import com.roomelephant.porthole.versions.ReleasePages;
import java.net.URI;
import java.time.Duration;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Asks GitHub whether a tag has a release. The website answers first, because the API allows anonymous clients only 60
 * requests an hour. It has a page for every tag, so the API then confirms that the tag has a release.
 */
@NullMarked
public final class GitHubReleasePages implements ReleasePages {
    private static final Logger log = LoggerFactory.getLogger(GitHubReleasePages.class);
    private static final int ENTRIES = 1_000;
    /** Long enough that replicas checked in one run share an answer, and short enough that the next run asks again. */
    private static final Duration SHARED_ANSWER = Duration.ofMinutes(1);
    /** Learning this costs an API request, so it is kept for almost all of the hour until the next check. */
    private static final Duration TAG_ONLY_ANSWER = Duration.ofMinutes(50);

    private final RestClient http;
    private final String url;
    private final String apiUrl;
    private final Ticker ticker;
    private final Cache<String, Page> pages;
    /**
     * When GitHub last gave no answer or said that its limit was reached. Until that is old, other lookups neither wait
     * for a timeout nor ask for more.
     */
    private volatile @Nullable Long pausedSince;

    GitHubReleasePages(RestClient http, String url, String apiUrl, Ticker ticker) {
        this.http = http;
        this.url = url;
        this.apiUrl = apiUrl;
        this.ticker = ticker;
        // Releases are hardly ever deleted, so a page that was found isn't checked again.
        this.pages = Caffeine.newBuilder()
                .ticker(ticker)
                .maximumSize(ENTRIES)
                .expireAfter(Expiry.<String, Page>writing((_, page) -> page.lifetime()))
                .build();
    }

    @Override
    public Answer find(GitHubRepository repository, String tag) {
        return switch (pages.get(repository.releasePath(tag), _ -> ask(repository, tag))) {
            case RELEASE -> Answer.FOUND;
            case TAG_ONLY, NONE -> Answer.MISSING;
            case UNKNOWN -> Answer.UNAVAILABLE;
        };
    }

    @Override
    public void invalidateCache() {
        pausedSince = null;
        pages.asMap().values().removeIf(page -> page == Page.NONE || page == Page.UNKNOWN);
    }

    private Page ask(GitHubRepository repository, String tag) {
        String path = repository.releasePath(tag);
        Long paused = pausedSince;
        if (paused != null && ticker.read() - paused < SHARED_ANSWER.toNanos()) return Page.UNKNOWN;
        try {
            HttpStatusCode page = http.head()
                    .uri(URI.create(url + path))
                    .retrieve()
                    .toBodilessEntity()
                    .getStatusCode();
            if (!page.is2xxSuccessful()) return unknown(path, "GitHub responded " + page.value());
        } catch (HttpClientErrorException.NotFound _) {
            return Page.NONE;
        } catch (RestClientException | IllegalArgumentException e) {
            return failed(path, e);
        }
        try {
            http.get()
                    .uri(URI.create(apiUrl + repository.releaseApiPath(tag)))
                    .retrieve()
                    .toBodilessEntity();
            return Page.RELEASE;
        } catch (HttpClientErrorException.NotFound _) {
            return Page.TAG_ONLY;
        } catch (RestClientException | IllegalArgumentException e) {
            return failed(path, e);
        }
    }

    private Page failed(String path, RuntimeException failure) {
        if (failure instanceof HttpStatusCodeException response) {
            int status = response.getStatusCode().value();
            if (status == HttpStatus.FORBIDDEN.value() || status == HttpStatus.TOO_MANY_REQUESTS.value())
                pausedSince = ticker.read();
            return unknown(path, "GitHub responded " + status);
        }
        pausedSince = ticker.read();
        log.debug("GitHub failure looking up {}", path, failure);
        return unknown(path, "GitHub request unavailable");
    }

    private static Page unknown(String path, String reason) {
        log.warn("Could not look up release page {}: {}", path, reason);
        return Page.UNKNOWN;
    }

    private enum Page {
        RELEASE,
        TAG_ONLY,
        NONE,
        UNKNOWN;

        private Duration lifetime() {
            return switch (this) {
                case RELEASE -> Duration.ofNanos(Long.MAX_VALUE);
                case TAG_ONLY -> TAG_ONLY_ANSWER;
                case NONE, UNKNOWN -> SHARED_ANSWER;
            };
        }
    }
}
