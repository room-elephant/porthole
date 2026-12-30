package com.roomelephant.porthole.it.infra;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.assertj.core.api.Assertions.assertThat;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import org.junit.jupiter.api.Test;

class PortholeClientTest {

    @Test
    void reportsA503InsteadOfAskingAgain() {
        var server = new WireMockServer(WireMockConfiguration.options().dynamicPort());
        server.start();
        try {
            server.stubFor(get("/health").willReturn(serviceUnavailable()));

            var response = PortholeClient.builder()
                    .defaultStatusHandler(_ -> true, (_, _) -> {})
                    .build()
                    .get()
                    .uri(server.baseUrl() + "/health")
                    .retrieve()
                    .toBodilessEntity();

            assertThat(response.getStatusCode().value()).isEqualTo(503);
            server.verify(1, getRequestedFor(urlEqualTo("/health")));
        } finally {
            server.stop();
        }
    }
}
