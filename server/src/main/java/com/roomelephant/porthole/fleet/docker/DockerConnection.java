package com.roomelephant.porthole.fleet.docker;

import com.github.dockerjava.api.DockerClient;
import java.time.Duration;
import org.jspecify.annotations.NullMarked;

/**
 * The clients for one configured source. {@code client} bounds every request by the source's response timeout;
 * {@code events} has none, because the container event stream stays open and can be quiet for hours.
 */
@NullMarked
public record DockerConnection(String id, DockerClient client, DockerClient events, Duration responseTimeout) {
    static final Duration MAX_INSPECTION_BUDGET = Duration.ofSeconds(2);

    public DockerConnection(String id, DockerClient client) {
        this(id, client, client, Duration.ofSeconds(10));
    }

    /**
     * How long a listing that has already taken {@code elapsed} may spend inspecting containers: at most half of what is
     * left of the response timeout, so inspecting never makes it miss its deadline. Not positive when nothing is left.
     */
    Duration inspectionBudget(Duration elapsed) {
        Duration half = responseTimeout.minus(elapsed).dividedBy(2);
        return half.compareTo(MAX_INSPECTION_BUDGET) < 0 ? half : MAX_INSPECTION_BUDGET;
    }
}
