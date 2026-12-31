package com.roomelephant.porthole.entries;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.roomelephant.porthole.entries.EndpointChoice.Discovered;
import com.roomelephant.porthole.shared.UrlScheme;
import org.junit.jupiter.api.Test;

class EndpointChoiceTest {
    @Test
    void aPublishedPortCanHaveAScheme() {
        assertThat(new Discovered("published-port:9443", UrlScheme.HTTPS).scheme())
                .isEqualTo(UrlScheme.HTTPS);
    }

    @Test
    void noOtherEndpointCanHaveAScheme() {
        assertThat(new Discovered("traefik:http://a/").scheme()).isNull();
        assertThatThrownBy(() -> new Discovered("traefik:http://a/", UrlScheme.HTTPS))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("endpoint.scheme is only for published ports");
    }
}
