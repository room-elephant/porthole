package com.roomelephant.porthole.versions;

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
@EnableConfigurationProperties(VersionProperties.class)
public class VersionsConfiguration {
    /** The built-in repositories. They ship with Porthole, so a list that can't be read stops the startup. */
    @Bean
    public SourceRepositories sourceRepositories() throws IOException {
        try (InputStream input = new ClassPathResource("releases.yml").getInputStream()) {
            return new SourceRepositories(
                    new YAMLMapper().readValue(input, new TypeReference<Map<String, String>>() {}));
        }
    }
}
