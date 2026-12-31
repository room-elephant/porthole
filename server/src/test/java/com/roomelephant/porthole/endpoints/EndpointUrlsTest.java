package com.roomelephant.porthole.endpoints;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class EndpointUrlsTest {
    @Test
    void shouldFormatIpv6Url() {
        assertThat(EndpointUrls.publishedPortUrl("http", "2001:db8::6", 51413))
                .isEqualTo("http://[2001:db8::6]:51413/");
        assertThat(EndpointUrls.publishedPortUrl("http", "[2001:db8::6]", 51413))
                .isEqualTo("http://[2001:db8::6]:51413/");
    }

    @Test
    void shouldNormalizeRouteUrl() {
        assertThat(EndpointUrls.routeUrl("https", "EXAMPLE.COM", "")).isEqualTo("https://example.com/");
        assertThat(EndpointUrls.routeUrl("https", "EXAMPLE.COM", "/DL/")).isEqualTo("https://example.com/DL/");
    }

    @ParameterizedTest
    @CsvSource({
        "http, 80, http://docker.example.com/",
        "http, 443, http://docker.example.com:443/",
        "https, 443, https://docker.example.com/",
        "https, 80, https://docker.example.com:80/"
    })
    void leavesOutOnlyTheDefaultPortOfTheScheme(String scheme, int port, String url) {
        assertThat(EndpointUrls.publishedPortUrl(scheme, "docker.example.com", port))
                .isEqualTo(url);
    }
}
