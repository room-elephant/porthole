package com.roomelephant.porthole.it.infra;

import com.github.dockerjava.api.command.InspectContainerResponse;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import org.awaitility.Awaitility;
import org.rnorth.ducttape.ratelimits.RateLimiterBuilder;
import org.testcontainers.containers.BindMode;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.containers.wait.strategy.WaitStrategy;
import org.testcontainers.images.builder.Transferable;

public class PortholeContainer extends GenericContainer<PortholeContainer> {

    public static final int PORTHOLE_PORT = 9753;
    private static final String FIRST_CHECK_PENDING = "Waiting for first check";
    static final String IMAGE_TAG = System.getProperty("porthole.it.image", "porthole-jvm:latest");

    private static final String IGNORED_CALLERS_PATH = "/tmp/native-hints-filter.json";

    /**
     * Logback looks up the class of every stack frame of a logged exception, to print which jar it came from. Which
     * frames an exception has can vary between runs, so the agent leaves those lookups out.
     */
    private static final String IGNORED_CALLERS = """
            {"rules": [{"excludeClasses": "ch.qos.logback.classic.spi.PackagingDataCalculator"}]}
            """;

    /** The entrypoint of Dockerfile.jvm, with the single jar instead of the unpacked app. */
    static final String[] SINGLE_JAR_ENTRYPOINT = {
        "/app/entrypoint.sh",
        "java",
        "-jar",
        "/app/porthole.jar",
        "--spring.config.additional-location=file:/app/config/"
    };

    private static final List<PortholeContainer> recordingContainers = new CopyOnWriteArrayList<>();
    private final boolean recordingNativeHints;

    public PortholeContainer(int wireMockPort) {
        this(wireMockPort, "/var/run/docker.sock");
        withFileSystemBind("/var/run/docker.sock", "/var/run/docker.sock", BindMode.READ_WRITE);
        waitingFor(liveness());
    }

    private PortholeContainer(int wireMockPort, String socketPath) {
        super(IMAGE_TAG);
        withExposedPorts(PORTHOLE_PORT);
        withEnv("PORTHOLE_DOCKER_CONNECTIONS_0_ID", "local");
        withEnv("PORTHOLE_DOCKER_CONNECTIONS_0_NAME", "Local");
        withEnv("PORTHOLE_DOCKER_CONNECTIONS_0_HOST", "unix://" + socketPath);
        // Tests change Docker state and expect to see it quickly.
        withEnv("PORTHOLE_DOCKER_POLLINTERVAL", "250ms");
        applyRegistryEnv(this, wireMockPort);
        recordingNativeHints = applyNativeAgentIfEnabled();
        if (recordingNativeHints) recordingContainers.add(this);
    }

    @Override
    public void stop() {
        try {
            if (recordingNativeHints && isRunning()) {
                // Flush the agent on JVM exit before Testcontainers removes the container.
                getDockerClient()
                        .stopContainerCmd(getContainerId())
                        .withTimeout(30)
                        .exec();
            }
        } finally {
            super.stop();
        }
    }

    static void stopRecordingContainers() {
        for (PortholeContainer container : recordingContainers) container.stop();
        recordingContainers.clear();
    }

    /** Every source has been checked once, so tests never see the startup placeholder. */
    @Override
    protected void containerIsStarted(InspectContainerResponse containerInfo) {
        HttpClient client = HttpClient.newHttpClient();
        HttpRequest request =
                HttpRequest.newBuilder(URI.create(baseUrl() + "/api/sources")).build();
        Awaitility.await("first Docker poll")
                .atMost(Duration.ofSeconds(30))
                .pollInterval(Duration.ofMillis(100))
                .until(() -> {
                    HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
                    return response.statusCode() == 200 && !response.body().contains(FIRST_CHECK_PENDING);
                });
    }

    public String baseUrl() {
        return "http://localhost:" + getMappedPort(PORTHOLE_PORT);
    }

    /**
     * Factory for resilience-test Porthole instances that connect to a custom socket path.
     * Does NOT mount /var/run/docker.sock — caller must add their own socket bind.
     */
    public static GenericContainer<?> withCustomSocket(String socketPath, int wireMockPort) {
        PortholeContainer container = new PortholeContainer(wireMockPort, socketPath);
        container.waitingFor(liveness());
        return container;
    }

    /** Testcontainers asks once a second by default, which would round every fast start up to the next second. */
    private static WaitStrategy liveness() {
        return Wait.forHttp("/actuator/health/liveness")
                .forPort(PORTHOLE_PORT)
                .withRateLimiter(RateLimiterBuilder.newBuilder()
                        .withRate(20, TimeUnit.SECONDS)
                        .withConstantThroughput()
                        .build());
    }

    private static void applyRegistryEnv(GenericContainer<?> container, int wireMockPort) {
        String base = "http://host.docker.internal:" + wireMockPort;
        container
                .withExtraHost("host.docker.internal", "host-gateway")
                .withEnv("PORTHOLE_REGISTRY_DOCKERHUB_REGISTRYURL", base + "/v2/")
                .withEnv(
                        "PORTHOLE_REGISTRY_DOCKERHUB_AUTHURL",
                        base + "/auth?service=registry.docker.io&scope=repository:")
                .withEnv("PORTHOLE_REGISTRY_GHCR_REGISTRYURL", base + "/ghcr/v2/")
                .withEnv("PORTHOLE_REGISTRY_GHCR_AUTHURL", base + "/ghcr/token?service=ghcr.io&scope=repository:")
                .withEnv("PORTHOLE_GITHUB_URL", base + "/github")
                .withEnv("PORTHOLE_GITHUB_APIURL", base + "/github-api")
                .withEnv("PORTHOLE_REGISTRY_CACHE_TTL", "1ms")
                .withEnv("PORTHOLE_REGISTRY_CACHE_VERSIONMAXSIZE", "1");
    }

    private boolean applyNativeAgentIfEnabled() {
        String outputDir = System.getProperty("native.agent.output.dir");
        if (outputDir == null) return false;
        try {
            Path root = Path.of(outputDir).toAbsolutePath();
            Files.createDirectories(root);
            Path recording = Files.createTempDirectory(root, "app-");
            // The resilience containers run as UID 65532 rather than root.
            if (!recording.toFile().setWritable(true, false)
                    || !recording.toFile().setReadable(true, false)
                    || !recording.toFile().setExecutable(true, false)) {
                throw new IllegalStateException("Cannot make recording directory accessible: " + recording);
            }
            // The agent doesn't see classes that come from the image's AOT cache and would leave their hints out.
            withEnv("JDK_JAVA_OPTIONS", "");
            withCopyToContainer(Transferable.of(IGNORED_CALLERS), IGNORED_CALLERS_PATH);
            // With the agent, the unpacked app that the image runs by default takes twice as long to start.
            withCreateContainerCmdModifier(command -> command.withEntrypoint(SINGLE_JAR_ENTRYPOINT));
            withEnv(
                    "JAVA_TOOL_OPTIONS",
                    "-agentlib:native-image-agent=config-output-dir=/tmp/native-hints,config-write-period-secs=10,caller-filter-file="
                            + IGNORED_CALLERS_PATH);
            withFileSystemBind(recording.toString(), "/tmp/native-hints", BindMode.READ_WRITE);
            return true;
        } catch (IOException e) {
            throw new IllegalStateException("Cannot create native hint recording directory", e);
        }
    }
}
