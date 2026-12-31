package com.roomelephant.porthole.fleet.docker;

import com.github.dockerjava.api.model.Container;
import com.github.dockerjava.api.model.ContainerPort;
import com.roomelephant.porthole.fleet.ContainerSnapshot;
import com.roomelephant.porthole.fleet.PublishedPort;
import java.util.*;
import java.util.stream.Collectors;
import org.jspecify.annotations.NullMarked;

@NullMarked
public final class DockerContainerMapper {
    /**
     * Keeps only TCP ports, since a browser can't open the others. A container that isn't running lists no ports, so it
     * gets the {@code configured} ones.
     */
    public ContainerSnapshot toSnapshot(Container raw, Set<PublishedPort> configured) {
        String[] names = raw.getNames();
        String name = names == null || names.length == 0 ? "Unknown" : names[0].substring(1);
        ContainerPort[] ports = raw.getPorts();
        Set<PublishedPort> published = ports == null
                ? Set.of()
                : Arrays.stream(ports)
                        .filter(port -> "tcp".equals(port.getType()) && port.getPublicPort() != null)
                        .map(port -> new PublishedPort(port.getPublicPort(), port.getPrivatePort()))
                        .collect(Collectors.toSet());
        return new ContainerSnapshot(
                raw.getId(),
                name,
                raw.getImage(),
                raw.getImageId(),
                published.isEmpty() ? configured : published,
                raw.getLabels() == null ? Map.of() : raw.getLabels(),
                raw.getState(),
                raw.getStatus());
    }
}
