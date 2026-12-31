package com.roomelephant.porthole.dashboard;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class DashboardConfigurationTest {
    @Test
    void loadsTheBuiltInMappings() throws IOException {
        var mappings = new DashboardConfiguration().iconMappings();

        assertThat(mappings)
                .containsEntry("mongo", "mongodb")
                .containsEntry("changedetection.io", "changedetection")
                .containsEntry("vaultwarden/server", "vaultwarden");
    }

    @Test
    void everyMappingIsAnImageNameAndAnIconName() throws IOException {
        var mappings = new DashboardConfiguration().iconMappings();

        assertThat(mappings.keySet()).allMatch(image -> image.matches("[a-z0-9._-]+(/[a-z0-9._-]+)?"));
        assertThat(mappings.values()).allMatch(icon -> icon.matches("[a-z0-9-]+"));
    }
}
