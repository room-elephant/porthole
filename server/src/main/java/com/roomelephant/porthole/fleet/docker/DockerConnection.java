package com.roomelephant.porthole.fleet.docker;

import com.github.dockerjava.api.DockerClient;
import java.time.Duration;
import org.jspecify.annotations.NullMarked;

/**
 * The clients for one configured source. {@code client} bounds every request by the source's response timeout;
 * {@code events} has none, because the container event stream stays open and can be quiet for hours.
 * {@code inspectionBudget} is how long one listing may spend inspecting containers.
 */
@NullMarked
public record DockerConnection(String id, DockerClient client, DockerClient events, Duration inspectionBudget) {
    static final Duration MAX_INSPECTION_BUDGET = Duration.ofSeconds(2);

    public DockerConnection(String id, DockerClient client) {
        this(id, client, client, MAX_INSPECTION_BUDGET);
    }

    /** Short response timeouts shorten the budget, so inspecting never makes a listing miss its deadline by itself. */
    static Duration inspectionBudget(Duration responseTimeout) {
        Duration half = responseTimeout.dividedBy(2);
        return half.compareTo(MAX_INSPECTION_BUDGET) < 0 ? half : MAX_INSPECTION_BUDGET;
    }
}
