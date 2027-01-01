package com.roomelephant.porthole;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.servers.Server;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.web.server.context.WebServerInitializedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.context.ConfigurableApplicationContext;

@SpringBootApplication
@OpenAPIDefinition(
        info =
                @Info(
                        title = "Porthole API",
                        version = "${spring.application.version}",
                        description =
                                "Discover Docker containers, their service endpoints, and cached image version updates."),
        servers = @Server(url = "/", description = "Current Porthole instance"))
public class PortholeApplication {
    private static final Logger log = LoggerFactory.getLogger(PortholeApplication.class);

    static void main(String[] args) {
        new Launcher(PortholeApplication.class).run(args);
    }

    static final class Launcher extends SpringApplication {
        Launcher(Class<?> source) {
            super(source);
            addListeners(new PortLogger());
        }

        /** A normal start has no active profile, so only an active one is worth a line. */
        @Override
        protected void logStartupProfileInfo(ConfigurableApplicationContext context) {
            if (context.getEnvironment().getActiveProfiles().length > 0) super.logStartupProfileInfo(context);
        }
    }

    /** Replaces Tomcat's own two lines, which share a logger and so can only be hidden together. */
    private static final class PortLogger implements ApplicationListener<WebServerInitializedEvent> {
        @Override
        public void onApplicationEvent(WebServerInitializedEvent event) {
            log.info("Listening on port {}", event.getWebServer().getPort());
        }
    }
}
