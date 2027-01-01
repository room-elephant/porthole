package com.roomelephant.porthole;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@ExtendWith(OutputCaptureExtension.class)
class PortholeApplicationTest {
    static class Empty {}

    @Configuration(proxyBeanMethods = false)
    static class WebServer {
        @Bean
        TomcatServletWebServerFactory webServerFactory() {
            return new TomcatServletWebServerFactory(0);
        }
    }

    private static void start(String... args) {
        var application = new PortholeApplication.Launcher(Empty.class);
        application.setWebApplicationType(WebApplicationType.NONE);
        application.run(args).close();
    }

    @Test
    void startsWithoutSayingThatNoProfileIsActive(CapturedOutput output) {
        start();
        assertThat(output).contains("Starting ", "Started ").doesNotContain("No active profile set");
    }

    @Test
    void stillLogsAnActiveProfile(CapturedOutput output) {
        start("--spring.profiles.active=custom");
        assertThat(output).contains("The following 1 profile is active: \"custom\"");
    }

    @Test
    void logsThePortItListensOnOnce(CapturedOutput output) {
        try (var context = new PortholeApplication.Launcher(WebServer.class).run()) {
            var port = ((WebServerApplicationContext) context).getWebServer().getPort();
            assertThat(output).containsOnlyOnce("Listening on port " + port).doesNotContain("Tomcat initialized");
        }
    }
}
