package com.roomelephant.porthole.fleet;

import java.util.Comparator;
import org.jspecify.annotations.NullMarked;

/** A TCP port of a container and the host port it is published on. Ordered by host port. */
@NullMarked
public record PublishedPort(int hostPort, int containerPort) implements Comparable<PublishedPort> {
    private static final Comparator<PublishedPort> ORDER =
            Comparator.comparingInt(PublishedPort::hostPort).thenComparingInt(PublishedPort::containerPort);

    @Override
    public int compareTo(PublishedPort other) {
        return ORDER.compare(this, other);
    }
}
