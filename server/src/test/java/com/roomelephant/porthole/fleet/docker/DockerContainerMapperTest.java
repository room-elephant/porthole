package com.roomelephant.porthole.fleet.docker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.github.dockerjava.api.model.Container;
import com.github.dockerjava.api.model.ContainerPort;
import com.roomelephant.porthole.fleet.ContainerSnapshot;
import com.roomelephant.porthole.fleet.PublishedPort;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class DockerContainerMapperTest {
    private final DockerContainerMapper mapper = new DockerContainerMapper();

    @Test
    void mapsAListedContainer() {
        Container raw = mock(Container.class);
        when(raw.getId()).thenReturn("abc");
        when(raw.getNames()).thenReturn(new String[] {"/web", "/alias"});
        when(raw.getImage()).thenReturn("nginx:1");
        when(raw.getImageId()).thenReturn("sha256:a");
        when(raw.getPorts()).thenReturn(new ContainerPort[] {port(8080, "tcp"), new ContainerPort().withType("tcp")});
        when(raw.getLabels()).thenReturn(Map.of("app", "web"));
        when(raw.getState()).thenReturn("running");
        when(raw.getStatus()).thenReturn("Up 2 hours");

        assertThat(mapper.toSnapshot(raw, Set.of(new PublishedPort(9090, 80))))
                .isEqualTo(new ContainerSnapshot(
                        "abc",
                        "web",
                        "nginx:1",
                        "sha256:a",
                        Set.of(new PublishedPort(8080, 80)),
                        Map.of("app", "web"),
                        "running",
                        "Up 2 hours"));
    }

    @Test
    void leavesOutPortsABrowserCannotOpen() {
        Container raw = mock(Container.class);
        when(raw.getPorts()).thenReturn(new ContainerPort[] {
            port(53, "udp"), port(53, "tcp"), port(51820, "udp"), port(9899, "sctp"), port(8080, "tcp")
        });

        assertThat(mapper.toSnapshot(raw, Set.of()).publishedPorts())
                .containsExactlyInAnyOrder(new PublishedPort(53, 80), new PublishedPort(8080, 80));
    }

    private static ContainerPort port(int publicPort, String type) {
        return new ContainerPort()
                .withPrivatePort(80)
                .withPublicPort(publicPort)
                .withType(type);
    }

    @Test
    void fillsInWhatDockerLeavesOut() {
        Container noNames = mock(Container.class);
        Container emptyNames = mock(Container.class);
        when(emptyNames.getNames()).thenReturn(new String[0]);

        for (Container raw : new Container[] {noNames, emptyNames}) {
            ContainerSnapshot snapshot = mapper.toSnapshot(raw, Set.of(new PublishedPort(9090, 80)));
            assertThat(snapshot.name()).isEqualTo("Unknown");
            assertThat(snapshot.publishedPorts()).containsExactly(new PublishedPort(9090, 80));
            assertThat(snapshot.labels()).isEmpty();
        }
    }
}
