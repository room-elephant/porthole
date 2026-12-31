package com.roomelephant.porthole.endpoints;

import static org.assertj.core.api.Assertions.assertThat;

import com.roomelephant.porthole.fleet.PublishedPort;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class PublishedPortEndpointProviderTest {
    private final PublishedPortEndpointProvider provider =
            new PublishedPortEndpointProvider(new PublishedHostResolver());

    @Test
    void shouldBuildCompletePublishedPortUrl() {
        assertThat(provider.discover(EndpointFixtures.at(
                        EndpointFixtures.target(Set.of(new PublishedPort(51413, 51413)), Map.of()), "192.168.50.6")))
                .containsExactly(new Candidate(
                        "published-port:51413", "published-port", "http://192.168.50.6:51413/", CandidateKind.DIRECT));
    }

    @Test
    void shouldPreservePortIdAcrossHostnames() {
        EndpointTarget container = EndpointFixtures.target(Set.of(new PublishedPort(51413, 51413)), Map.of());
        Candidate first = provider.discover(EndpointFixtures.at(container, "192.168.50.6"))
                .getFirst();
        Candidate second = provider.discover(EndpointFixtures.at(container, "docker.example.com"))
                .getFirst();
        assertThat(second.id()).isEqualTo("published-port:51413");
        assertThat(first.url()).isEqualTo("http://192.168.50.6:51413/");
        assertThat(second.url()).isEqualTo("http://docker.example.com:51413/");
    }

    @ParameterizedTest
    @CsvSource({
        "443, 443, https://docker.example.com/",
        "9443, 443, https://docker.example.com:9443/",
        "8443, 8443, http://docker.example.com:8443/",
        "80, 443, https://docker.example.com:80/",
        "8443, 80, http://docker.example.com:8443/",
        "443, 80, http://docker.example.com:443/",
        "80, 80, http://docker.example.com/",
        "9443, 9443, http://docker.example.com:9443/"
    })
    void theContainerPortDecidesTheScheme(int hostPort, int containerPort, String url) {
        EndpointTarget target =
                EndpointFixtures.at(Set.of(new PublishedPort(hostPort, containerPort)), Map.of(), "docker.example.com");

        assertThat(provider.discover(target))
                .containsExactly(
                        new Candidate("published-port:" + hostPort, "published-port", url, CandidateKind.DIRECT));
    }

    /** Docker can publish one host port to different container ports, on different addresses of the host. */
    @ParameterizedTest
    @ValueSource(ints = {80, 8080})
    void aHostPortThatAlsoLeadsToAnotherContainerPortKeepsHttp(int other) {
        EndpointTarget target =
                EndpointFixtures.target(Set.of(new PublishedPort(9000, 443), new PublishedPort(9000, other)), Map.of());

        assertThat(provider.discover(target)).extracting(Candidate::url).containsExactly("http://192.168.50.6:9000/");
    }

    @Test
    void shouldReturnNoCandidatesWithoutPublishedPorts() {
        assertThat(provider.discover(EndpointFixtures.at(EndpointFixtures.target(Set.of(), Map.of()), "localhost")))
                .isEmpty();
    }
}
