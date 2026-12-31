package com.roomelephant.porthole.endpoints;

import com.roomelephant.porthole.fleet.PublishedPort;
import java.util.List;
import java.util.Set;
import org.jspecify.annotations.NullMarked;
import org.springframework.stereotype.Component;

@Component
@NullMarked
public final class PublishedPortEndpointProvider implements EndpointProvider {
    private static final int HTTPS_PORT = 443;

    private final PublishedHostResolver hostResolver;

    public PublishedPortEndpointProvider(PublishedHostResolver hostResolver) {
        this.hostResolver = hostResolver;
    }

    @Override
    public List<Candidate> discover(EndpointTarget target) {
        String host = hostResolver.resolve(target.publishedHost());
        return target.publishedPorts().stream()
                .map(PublishedPort::hostPort)
                .distinct()
                .sorted()
                .map(hostPort -> new Candidate(
                        "published-port:" + hostPort,
                        "published-port",
                        EndpointUrls.publishedPortUrl(scheme(target.publishedPorts(), hostPort), host, hostPort),
                        CandidateKind.DIRECT))
                .toList();
    }

    /**
     * HTTPS if the host port leads only to container port 443. It can lead to several, on different addresses of the
     * host, and which of them the published host reaches isn't known.
     */
    private static String scheme(Set<PublishedPort> ports, int hostPort) {
        return ports.stream()
                        .filter(port -> port.hostPort() == hostPort)
                        .allMatch(port -> port.containerPort() == HTTPS_PORT)
                ? "https"
                : "http";
    }
}
