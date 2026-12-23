package com.roomelephant.porthole.it.infra;

import static org.assertj.core.api.Assertions.assertThat;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;

/**
 * Runs the tests of every subclass against one app that reads the local Docker engine. Tests must undo what they save,
 * and wait for containers they start to be listed. Tests that need other settings, or stub the registry, need their
 * own app from {@link IntegrationTestBase}.
 */
public abstract class SharedPortholeTestBase extends ContainerAwareIntegrationTestBase {
    private static final WireMockServer REGISTRY =
            new WireMockServer(WireMockConfiguration.options().dynamicPort());
    private static final PortholeContainer APP;

    static {
        REGISTRY.start();
        stubInventoryDefaults(REGISTRY);
        APP = new PortholeContainer(REGISTRY.port());
        Runtime.getRuntime().addShutdownHook(new Thread(SharedPortholeTestBase::stopSharedApp));
    }

    private static void stopSharedApp() {
        if (!APP.isRunning()) return;
        try {
            Files.writeString(Path.of("target/porthole-shared.log"), APP.getLogs());
        } catch (Exception _) {
            // Log collection is best effort; cleanup must still stop the application.
        }
        APP.stop();
    }

    @Override
    @BeforeEach
    protected void setUpApplication() {
        useApplication(REGISTRY, APP);
        startPorthole();
    }

    @Override
    @AfterEach
    protected void tearDown() {
        assertThat(unmatchedRequests()).as("Unmatched registry requests").isEmpty();
    }
}
