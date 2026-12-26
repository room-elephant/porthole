package com.roomelephant.porthole.versions;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.roomelephant.porthole.fleet.ContainerInspection;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class InstalledVersionDetectorTest {
    private static final String OCI_VERSION = "org.opencontainers.image.version";

    private final InstalledVersionDetector detector = new InstalledVersionDetector();

    @ParameterizedTest
    @CsvSource({
        // The label describes the Ubuntu base image.
        "grafana/alloy:v1.22.1, 24.04, v1.22.1",
        // The label is a build of the tag, which can't be compared.
        "lscr.io/linuxserver/transmission:4.0.5, 4.0.5-r3-ls240, 4.0.5",
        "nginx:1.25, 1.250.1, 1.25",
        "nginx:1.25.3, 1.25, 1.25.3",
        // The label says more than the tag.
        "nginx:1.25, 1.25.3, 1.25.3",
        "ghcr.io/google/cadvisor:v0.61.1, 0.61.1, 0.61.1",
        // The tag names no version to disagree with.
        "ghcr.io/room-elephant/shelfport:latest, 5.3.0, 5.3.0",
        "caddy:2.11.9-alpine, v2.11.9, v2.11.9"
    })
    void labelMustAgreeWithNumericTag(String image, String label, String expected) {
        assertEquals(expected, detect(image, List.of(), Map.of(OCI_VERSION, label)));
    }

    @Test
    void environmentMustAgreeWithNumericTag() {
        assertEquals("v0.5.0", detect("tecnativa/docker-socket-proxy:v0.5.0", List.of("VERSION=1"), Map.of()));
        assertEquals("1.2.3", detect("acme/app:1.2", List.of("APP_VERSION=1.2.3"), Map.of()));
    }

    @Test
    void disagreeingEnvironmentDoesNotHideAgreeingLabel() {
        assertEquals("1.2.3", detect("acme/app:1.2", List.of("VERSION=9.9"), Map.of(OCI_VERSION, "1.2.3")));
    }

    private String detect(String image, List<String> environment, Map<String, String> labels) {
        return detector.detect(new ContainerInspection(image, "id", environment, labels));
    }
}
