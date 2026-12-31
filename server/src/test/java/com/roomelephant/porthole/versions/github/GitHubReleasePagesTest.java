package com.roomelephant.porthole.versions.github;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static com.roomelephant.porthole.versions.ReleasePages.Answer.*;
import static org.assertj.core.api.Assertions.assertThat;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.github.tomakehurst.wiremock.http.Fault;
import com.roomelephant.porthole.versions.GitHubRepository;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class GitHubReleasePagesTest {
    private static final GitHubRepository APP = new GitHubRepository("acme", "app");
    private static final String PAGE = "/acme/app/releases/tag/v1.2.0";

    private final WireMockServer github =
            new WireMockServer(WireMockConfiguration.options().dynamicPort());
    private final AtomicLong now = new AtomicLong();
    private GitHubReleasePages pages;

    @BeforeEach
    void start() {
        github.start();
        pages = new GitHubReleasePages(GitHubConfiguration.httpClient(), github.baseUrl(), now::get);
    }

    @AfterEach
    void stop() {
        github.stop();
    }

    private void answers(int status) {
        github.stubFor(head(urlEqualTo(PAGE)).willReturn(aResponse().withStatus(status)));
    }

    @Test
    void findsAPageThatExists() {
        answers(200);

        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(FOUND);
    }

    @Test
    void reportsAMissingPage() {
        answers(404);

        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(MISSING);
    }

    @ParameterizedTest
    @ValueSource(ints = {304, 429, 503})
    void isUnavailableForAnyOtherAnswer(int status) {
        answers(status);

        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(UNAVAILABLE);
    }

    @Test
    void isUnavailableWhenTheConnectionFails() {
        github.stubFor(head(urlEqualTo(PAGE)).willReturn(aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER)));

        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(UNAVAILABLE);
    }

    // GitHub redirects every page of a renamed repository, including pages that don't exist.
    @ParameterizedTest
    @ValueSource(ints = {200, 404})
    void followsARenamedRepository(int status) {
        github.stubFor(head(urlEqualTo(PAGE)).willReturn(permanentRedirect("/acme/renamed/releases/tag/v1.2.0")));
        github.stubFor(head(urlEqualTo("/acme/renamed/releases/tag/v1.2.0"))
                .willReturn(aResponse().withStatus(status)));

        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(status == 200 ? FOUND : MISSING);
    }

    @Test
    void keepsAFoundPageEvenWhenTheCacheIsInvalidated() {
        answers(200);
        pages.find(APP, "v1.2.0");
        answers(503);
        now.addAndGet(Duration.ofDays(30).toNanos());
        pages.invalidateCache();

        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(FOUND);
        github.verify(1, headRequestedFor(urlEqualTo(PAGE)));
    }

    // A release is often published some time after its image.
    @Test
    void asksAgainForAMissingPageAfterAMinute() {
        answers(404);
        pages.find(APP, "v1.2.0");
        answers(200);

        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(MISSING);
        now.addAndGet(Duration.ofMinutes(1).toNanos());
        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(FOUND);
    }

    @Test
    void asksAgainForAMissingPageOnceInvalidated() {
        answers(404);
        pages.find(APP, "v1.2.0");
        answers(200);
        pages.invalidateCache();

        assertThat(pages.find(APP, "v1.2.0")).isEqualTo(FOUND);
    }

    @Test
    void theConfiguredAddressIsAsked() {
        answers(200);

        new ApplicationContextRunner()
                .withUserConfiguration(GitHubConfiguration.class)
                .withPropertyValues("porthole.github.url=" + github.baseUrl())
                .run(context -> assertThat(
                                context.getBean(GitHubReleasePages.class).find(APP, "v1.2.0"))
                        .isEqualTo(FOUND));
    }

    @Test
    void aBlankAddressIsRejected() {
        new ApplicationContextRunner()
                .withUserConfiguration(GitHubConfiguration.class)
                .withPropertyValues("porthole.github.url= ")
                .run(context -> assertThat(context).hasFailed());
    }
}
