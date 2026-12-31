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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatusCode;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Asks GitHub's website whether a release page exists. The API would list the releases, but it allows anonymous clients
 * only 60 requests an hour.
 */
@NullMarked
public final class GitHubReleasePages implements ReleasePages {
    private static final Logger log = LoggerFactory.getLogger(GitHubReleasePages.class);
    private static final int ENTRIES = 1_000;
    /** Long enough that replicas checked in one run share an answer, and short enough that the next run asks again. */
    private static final Duration SHARED_ANSWER = Duration.ofMinutes(1);

    private final RestClient http;
    private final String url;
    private final Cache<String, Answer> answers;

    GitHubReleasePages(RestClient http, String url, Ticker ticker) {
        this.http = http;
        this.url = url;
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
        return answers.get(repository.releasePath(tag), this::ask);
    }

    @Override
    public void invalidateCache() {
        answers.asMap().values().removeIf(answer -> answer != Answer.FOUND);
    }

    private Answer ask(String path) {
        try {
            HttpStatusCode status = http.head()
                    .uri(URI.create(url + path))
                    .retrieve()
                    .toBodilessEntity()
                    .getStatusCode();
            return status.is2xxSuccessful() ? Answer.FOUND : unavailable(path, "GitHub responded " + status.value());
        } catch (HttpClientErrorException.NotFound _) {
            return Answer.MISSING;
        } catch (HttpStatusCodeException e) {
            return unavailable(path, "GitHub responded " + e.getStatusCode().value());
        } catch (RestClientException e) {
            log.debug("GitHub failure looking up {}", path, e);
            return unavailable(path, "GitHub request unavailable");
        }
    }

    private static Answer unavailable(String path, String reason) {
        log.warn("Could not look up release page {}: {}", path, reason);
        return Answer.UNAVAILABLE;
    }
}
