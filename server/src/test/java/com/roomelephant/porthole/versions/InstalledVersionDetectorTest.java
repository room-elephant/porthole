package com.roomelephant.porthole.versions;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.roomelephant.porthole.fleet.ContainerInspection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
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
        "nginx:1.25, 1.250.1-r1, 1.25",
        // The label is a build of a more precise version than the tag.
        "nginx:1.25, 1.25.3-r1, 1.25.3",
        // A pre-release is not the finished release.
        "acme/app:2.0, 2.0.1-rc1, 2.0.1-rc1",
        "acme/app:2.0, 2.0.1-rc1-r3, 2.0.1-rc1",
        "nginx:v1.25, v1.25.3-r1, v1.25.3",
        "acme/app:2024.01, 2024.01.05-r1, 2024.01.05",
        "nginx:v1.25.3, 1.25.3-r1, v1.25.3",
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
        assertEquals("1.2.3", detect("acme/app:1.2", List.of("APP_VERSION=1.2.3-r1"), Map.of()));
    }

    @Test
    void disagreeingEnvironmentDoesNotHideAgreeingLabel() {
        assertEquals("1.2.3", detect("acme/app:1.2", List.of("VERSION=9.9"), Map.of(OCI_VERSION, "1.2.3")));
    }

    @ParameterizedTest
    @CsvSource({
        "lscr.io/linuxserver/transmission:4.1.5, 4.1.5-r0-ls377, 4.1.5",
        "lscr.io/linuxserver/jellyfin:version-12.4ubu2604, 12.4ubu2604-ls66, 12.4",
        "nginx:1.25, 1.25.5, 1.25.5",
        // Repeating a short tag does not say which patch it is.
        "nginx:1.25, 1.25, ",
        "nginx:1.25, 1.25-r1, ",
        "acme/app:latest, v2.0.1, 2.0.1",
        // The label describes the Ubuntu base image.
        "acme/app:4.1.5, 26.04, ",
        "acme/app:latest, nightly, "
    })
    void declaredNumberIgnoresSuffixesButMustAgreeWithNumericTag(String image, String label, String expected) {
        assertEquals(NumericVersion.tryParse(expected), declared(image, List.of(), Map.of(OCI_VERSION, label)));
    }

    @Test
    void environmentNumberWinsOverLabelUnlessItHasNone() {
        assertEquals(
                NumericVersion.tryParse("9.0.9"),
                declared("mongo:latest", List.of("MONGO_VERSION=9.0.9"), Map.of(OCI_VERSION, "26.04")));
        assertEquals(
                NumericVersion.tryParse("13.1.2"),
                declared(
                        "mariadb:latest",
                        List.of("MARIADB_VERSION=1:13.1.2+maria~ubu2604"),
                        Map.of(OCI_VERSION, "13.1.2")));
    }

    @Test
    void theTagIsNeverADeclaredNumber() {
        assertEquals(Optional.empty(), declared("nginx:1.25", List.of(), Map.of()));
        assertEquals(Optional.empty(), declared("nginx:1.25.3", List.of(), Map.of()));
    }

    private Optional<NumericVersion> declared(String image, List<String> environment, Map<String, String> labels) {
        return detector.declared(new ContainerInspection(image, "id", environment, labels))
                .map(DeclaredVersion::number);
    }

    private String detect(String image, List<String> environment, Map<String, String> labels) {
        return detector.detect(new ContainerInspection(image, "id", environment, labels));
    }
}
