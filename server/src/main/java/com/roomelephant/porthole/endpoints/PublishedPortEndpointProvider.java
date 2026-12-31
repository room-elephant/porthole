package com.roomelephant.porthole.endpoints;

import com.roomelephant.porthole.fleet.PublishedPort;
import java.util.List;
import java.util.Set;
import org.jspecify.annotations.NullMarked;
import org.springframework.stereotype.Component;

@Component
@NullMarked
public final class PublishedPortEndpointProvider implements EndpointProvider {
    /** The container ports taken to serve HTTPS. Porthole doesn't connect to them to find out. */
    private static final Set<Integer> HTTPS_CONTAINER_PORTS = Set.of(443, 8443);

    private final PublishedHostResolver hostResolver;

    public PublishedPortEndpointProvider(PublishedHostResolver hostResolver) {
        this.hostResolver = hostResolver;
    }

    @Override
    public List<Candidate> discover(EndpointTarget target) {
        return target.publishedPorts().stream()
                .sorted()
                .map(port -> new Candidate(
                        "published-port:" + port.hostPort(),
                        "published-port",
                        EndpointUrls.publishedPortUrl(
                                scheme(port), hostResolver.resolve(target.publishedHost()), port.hostPort()),
                        CandidateKind.DIRECT))
                .toList();
    }

    private static String scheme(PublishedPort port) {
        return HTTPS_CONTAINER_PORTS.contains(port.containerPort()) ? "https" : "http";
    }
}
