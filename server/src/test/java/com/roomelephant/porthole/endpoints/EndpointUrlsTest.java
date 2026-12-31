package com.roomelephant.porthole.endpoints;

import static org.assertj.core.api.Assertions.assertThat;

import com.roomelephant.porthole.shared.UrlScheme;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class EndpointUrlsTest {
    @Test
    void shouldFormatIpv6Url() {
        assertThat(EndpointUrls.publishedPortUrl(UrlScheme.HTTP, "2001:db8::6", 51413))
                .isEqualTo("http://[2001:db8::6]:51413/");
        assertThat(EndpointUrls.publishedPortUrl(UrlScheme.HTTP, "[2001:db8::6]", 51413))
                .isEqualTo("http://[2001:db8::6]:51413/");
    }

    @Test
    void shouldNormalizeRouteUrl() {
        assertThat(EndpointUrls.routeUrl(UrlScheme.HTTPS, "EXAMPLE.COM", "")).isEqualTo("https://example.com/");
        assertThat(EndpointUrls.routeUrl(UrlScheme.HTTPS, "EXAMPLE.COM", "/DL/"))
                .isEqualTo("https://example.com/DL/");
    }

    @ParameterizedTest
    @CsvSource({
        "HTTP, 80, http://docker.example.com/",
        "HTTP, 443, http://docker.example.com:443/",
        "HTTPS, 443, https://docker.example.com/",
        "HTTPS, 80, https://docker.example.com:80/"
    })
    void leavesOutOnlyTheDefaultPortOfTheScheme(UrlScheme scheme, int port, String url) {
        assertThat(EndpointUrls.publishedPortUrl(scheme, "docker.example.com", port))
                .isEqualTo(url);
    }
}
