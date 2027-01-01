package com.roomelephant.porthole.fleet.docker;

import com.github.dockerjava.api.async.ResultCallback;
import com.github.dockerjava.api.command.InspectContainerResponse;
import com.github.dockerjava.api.command.InspectImageResponse;
import com.github.dockerjava.api.model.Container;
import com.github.dockerjava.api.model.ContainerConfig;
import com.github.dockerjava.api.model.Event;
import com.github.dockerjava.api.model.EventType;
import com.roomelephant.porthole.fleet.*;
import java.time.Duration;
import java.util.*;
import org.jspecify.annotations.*;

@NullMarked
public final class DockerJavaOperations implements DockerOperations {
    private final DockerSourceRegistry sources;
    private final DockerContainerMapper mapper = new DockerContainerMapper();
    private final ConfiguredPorts configuredPorts = new ConfiguredPorts();

    public DockerJavaOperations(DockerSourceRegistry sources) {
        this.sources = sources;
    }

    @Override
    public List<ContainerSnapshot> listContainers(String id) {
        try {
            DockerConnection connection = sources.require(id);
            long started = System.nanoTime();
            List<Container> listed =
                    connection.client().listContainersCmd().withShowAll(true).exec();
            Duration elapsed = Duration.ofNanos(System.nanoTime() - started);
            configuredPorts.refresh(connection, listed, connection.inspectionBudget(elapsed));
            return listed.stream()
                    .map(raw -> mapper.toSnapshot(raw, configuredPorts.of(id, raw)))
                    .toList();
        } catch (RuntimeException e) {
            throw translate(e);
        }
    }

    @Override
    public ContainerInspection inspectContainer(ContainerKey key) {
        try {
            InspectContainerResponse raw = sources.require(key.sourceId())
                    .client()
                    .inspectContainerCmd(key.containerId())
                    .exec();
            ContainerConfig config = raw.getConfig();
            return new ContainerInspection(
                    config == null ? null : config.getImage(),
                    raw.getImageId(),
                    environment(config),
                    labels(config),
                    raw.getRawValues().get("ImageManifestDescriptor") instanceof Map<?, ?> descriptor
                            ? text(descriptor.get("digest"))
                            : null);
        } catch (com.github.dockerjava.api.exception.NotFoundException _) {
            throw new ContainerNotFoundException(key.containerId());
        } catch (RuntimeException e) {
            throw translate(e);
        }
    }

    @Override
    public ImageInspection inspectImage(String sourceId, String imageId) {
        try {
            InspectImageResponse raw =
                    sources.require(sourceId).client().inspectImageCmd(imageId).exec();
            List<String> repoDigests = raw.getRepoDigests();
            return new ImageInspection(
                    repoDigests == null ? List.of() : repoDigests,
                    raw.getOs(),
                    raw.getArch(),
                    environment(raw.getConfig()),
                    labels(raw.getConfig()),
                    text(raw.getRawValues().get("Variant")));
        } catch (RuntimeException e) {
            throw translate(e);
        }
    }

    @Override
    public AutoCloseable watchContainerEvents(String sourceId, ContainerEventListener listener) {
        try {
            return sources.require(sourceId)
                    .events()
                    .eventsCmd()
                    .withEventTypeFilter(EventType.CONTAINER)
                    .exec(new ResultCallback.Adapter<Event>() {
                        @Override
                        public void onNext(Event event) {
                            if (changesListing(event)) listener.onEvent();
                        }

                        @Override
                        public void onError(Throwable failure) {
                            listener.onClosed(failure);
                        }

                        @Override
                        public void onComplete() {
                            listener.onClosed(null);
                        }
                    });
        } catch (RuntimeException e) {
            throw translate(e);
        }
    }

    /** A field that docker-java has no getter for. */
    private static @Nullable String text(@Nullable Object value) {
        return value instanceof String text && !text.isBlank() ? text : null;
    }

    private static List<String> environment(@Nullable ContainerConfig config) {
        return config == null || config.getEnv() == null ? List.of() : Arrays.asList(config.getEnv());
    }

    private static Map<String, String> labels(@Nullable ContainerConfig config) {
        return config == null || config.getLabels() == null ? Map.of() : config.getLabels();
    }

    private RuntimeException translate(RuntimeException e) {
        return DockerFailures.isTransportFailure(e)
                ? new DockerUnavailableException(e)
                : new DockerOperationException(e);
    }

    /**
     * Health checks run as execs, so a container with a health check emits exec events every interval. Those, and
     * other actions that leave the container's listing as it was, must not trigger a listing. Unknown actions do.
     */
    static boolean changesListing(Event event) {
        String action = event.getAction() != null ? event.getAction() : event.getStatus();
        if (action == null) return true;
        String name = action.split(":", 2)[0].trim();
        return !name.startsWith("exec_") && !LISTING_NEUTRAL.contains(name);
    }

    private static final Set<String> LISTING_NEUTRAL =
            Set.of("attach", "detach", "resize", "top", "export", "commit", "copy", "archive-path", "extract-to-dir");
}
