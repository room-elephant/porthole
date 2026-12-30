package com.roomelephant.porthole.fleet.docker;

import com.github.dockerjava.api.model.Container;
import com.github.dockerjava.api.model.ExposedPort;
import com.github.dockerjava.api.model.HostConfig;
import com.github.dockerjava.api.model.InternetProtocol;
import com.github.dockerjava.api.model.Ports;
import com.roomelephant.porthole.fleet.ContainerKey;
import java.time.Duration;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The TCP host ports a container is configured to publish. Docker lists ports only while a container runs, so for one
 * that doesn't they come from inspecting it. Bindings can't change without recreating the container, so each is
 * inspected once and remembered until it leaves the listing.
 */
@NullMarked
final class ConfiguredPorts {
    private static final Logger log = LoggerFactory.getLogger(ConfiguredPorts.class);
    private static final Set<String> NOT_RUNNING = Set.of("created", "restarting", "exited", "dead");
    // Docker accepts bindings in these network modes, keeps them in the configuration and never publishes them.
    private static final Pattern NEVER_PUBLISHES = Pattern.compile("host|none|container:.*");
    // Not a port: empty or 0, where Docker picks one at each start, and ranges it picks from.
    private static final Pattern FIXED_PORT = Pattern.compile("[1-9]\\d{0,4}");
    private static final int CONCURRENT_INSPECTIONS = 8;

    private final Map<ContainerKey, Set<Integer>> known = new ConcurrentHashMap<>();
    // When each container's inspection last started, as a position in the order of all of them.
    private final Map<ContainerKey, Long> lastTurn = new ConcurrentHashMap<>();
    private final AtomicLong turns = new AtomicLong();

    /**
     * Learns the ports of listed containers that aren't running, and forgets containers no longer listed. It takes at
     * most {@code budget}: a container whose inspection fails or takes longer has no known ports until a later listing
     * inspects it again. Those never tried go first, then those tried longest ago, so inspections that hang every time
     * can't keep the others from their turn.
     */
    void refresh(DockerConnection connection, List<Container> listed, Duration budget) {
        Set<ContainerKey> current = listed.stream()
                .filter(raw -> raw.getId() != null)
                .map(raw -> new ContainerKey(connection.id(), raw.getId()))
                .collect(Collectors.toSet());
        known.keySet().removeIf(key -> key.sourceId().equals(connection.id()) && !current.contains(key));
        lastTurn.keySet().removeIf(key -> key.sourceId().equals(connection.id()) && !current.contains(key));
        if (!budget.isPositive()) return;
        // A copy, because an inspection left over from an earlier listing could change the order during the sort.
        Map<ContainerKey, Long> triedBefore = Map.copyOf(lastTurn);
        List<ContainerKey> unknown = listed.stream()
                .filter(raw -> raw.getId() != null && NOT_RUNNING.contains(String.valueOf(raw.getState())))
                .map(raw -> new ContainerKey(connection.id(), raw.getId()))
                .filter(key -> !known.containsKey(key))
                .sorted(Comparator.comparingLong(key -> triedBefore.getOrDefault(key, 0L)))
                .toList();
        if (!unknown.isEmpty()) inspectAll(connection, unknown, budget);
    }

    /** The configured ports of a container that isn't running, or none if they aren't known. */
    Set<Integer> of(String sourceId, Container raw) {
        if (raw.getId() == null || !NOT_RUNNING.contains(String.valueOf(raw.getState()))) return Set.of();
        return known.getOrDefault(new ContainerKey(sourceId, raw.getId()), Set.of());
    }

    private void inspectAll(DockerConnection connection, List<ContainerKey> keys, Duration budget) {
        ExecutorService inspectors = Executors.newFixedThreadPool(
                Math.min(keys.size(), CONCURRENT_INSPECTIONS),
                Thread.ofVirtual().factory());
        try {
            List<Callable<Boolean>> inspections = keys.stream()
                    .map(key -> (Callable<Boolean>) () -> inspect(connection, key))
                    .toList();
            inspectors.invokeAll(inspections, budget.toNanos(), TimeUnit.NANOSECONDS);
        } catch (InterruptedException _) {
            // The monitor gave up on this listing.
            Thread.currentThread().interrupt();
        } finally {
            // Not close(), which would wait for an inspection that hangs.
            inspectors.shutdownNow();
        }
    }

    private boolean inspect(DockerConnection connection, ContainerKey key) {
        lastTurn.put(key, turns.incrementAndGet());
        try {
            HostConfig config = connection
                    .client()
                    .inspectContainerCmd(key.containerId())
                    .exec()
                    .getHostConfig();
            known.put(key, published(config));
            return true;
        } catch (RuntimeException e) {
            log.debug("Could not inspect container {} on Docker source {}", key.containerId(), key.sourceId(), e);
            return false;
        }
    }

    private static Set<Integer> published(@Nullable HostConfig config) {
        if (config == null || config.getPortBindings() == null) return Set.of();
        String network = config.getNetworkMode();
        if (network != null && NEVER_PUBLISHES.matcher(network).matches()) return Set.of();
        Map<ExposedPort, Ports.Binding @Nullable []> bindings =
                config.getPortBindings().getBindings();
        Set<Integer> ports = new HashSet<>();
        bindings.entrySet().stream()
                .filter(binding -> binding.getKey().getProtocol() == InternetProtocol.TCP)
                .map(Map.Entry::getValue)
                .filter(Objects::nonNull)
                .flatMap(Arrays::stream)
                .map(Ports.Binding::getHostPortSpec)
                .filter(spec -> spec != null && FIXED_PORT.matcher(spec).matches())
                .map(Integer::valueOf)
                .forEach(ports::add);
        return Set.copyOf(ports);
    }
}
