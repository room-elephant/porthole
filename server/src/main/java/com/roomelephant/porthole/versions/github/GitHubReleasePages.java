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

    private final RestClient http;
    private final String url;
    private final String apiUrl;
    private final Ticker ticker;
    private final Cache<String, Answer> answers;
    /** When a request last failed without an answer. Until it is old, other lookups don't wait for a timeout too. */
    private volatile @Nullable Long unreachableSince;

    GitHubReleasePages(RestClient http, String url, String apiUrl, Ticker ticker) {
        this.http = http;
        this.url = url;
        this.apiUrl = apiUrl;
        this.ticker = ticker;
        // Releases are hardly ever deleted, so a page that was found isn't checked again.
        this.answers = Caffeine.newBuilder()
                .ticker(ticker)
                .maximumSize(ENTRIES)
                .expireAfter(Expiry.<String, Answer>writing(
                        (_, answer) -> answer == Answer.FOUND ? Duration.ofNanos(Long.MAX_VALUE) : SHARED_ANSWER))
                .build();
    }

    @Override
    public Answer find(GitHubRepository repository, String tag) {
        return answers.get(repository.releasePath(tag), _ -> ask(repository, tag));
    }

    @Override
    public void invalidateCache() {
        unreachableSince = null;
        answers.asMap().values().removeIf(answer -> answer != Answer.FOUND);
    }

    private Answer ask(GitHubRepository repository, String tag) {
        String path = repository.releasePath(tag);
        Long failedAt = unreachableSince;
        if (failedAt != null && ticker.read() - failedAt < SHARED_ANSWER.toNanos()) return Answer.UNAVAILABLE;
        try {
            HttpStatusCode page = http.head()
                    .uri(URI.create(url + path))
                    .retrieve()
                    .toBodilessEntity()
                    .getStatusCode();
            if (!page.is2xxSuccessful()) return unavailable(path, "GitHub responded " + page.value());
            http.get()
                    .uri(URI.create(apiUrl + repository.releaseApiPath(tag)))
                    .retrieve()
                    .toBodilessEntity();
            return Answer.FOUND;
        } catch (HttpClientErrorException.NotFound _) {
            return Answer.MISSING;
        } catch (HttpStatusCodeException e) {
            return unavailable(path, "GitHub responded " + e.getStatusCode().value());
        } catch (RestClientException | IllegalArgumentException e) {
            unreachableSince = ticker.read();
            log.debug("GitHub failure looking up {}", path, e);
            return unavailable(path, "GitHub request unavailable");
        }
    }

    private static Answer unavailable(String path, String reason) {
        log.warn("Could not look up release page {}: {}", path, reason);
        return Answer.UNAVAILABLE;
    }
}
