package com.roomelephant.porthole.dashboard;

import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import org.jspecify.annotations.NullMarked;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.core.type.TypeReference;
import tools.jackson.dataformat.yaml.YAMLMapper;

@NullMarked
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(DashboardProperties.class)
public class DashboardConfiguration {
    /** The built-in icon mappings. They ship with Porthole, so one that can't be read stops the startup. */
    @Bean
    public Map<String, String> iconMappings() throws IOException {
        try (InputStream input = new ClassPathResource("icons.yml").getInputStream()) {
            return Map.copyOf(new YAMLMapper().readValue(input, new TypeReference<Map<String, String>>() {}));
        }
    }
}
