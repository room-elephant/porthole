# server

Spring Boot 4 / Java 25 backend. Compiles to a GraalVM native executable with the client bundled as static resources.

## Quick start

```bash
make dev   # JVM mode with local profile, no client required
```

## Build

```bash
make package   # JAR (no client)
make native    # GraalVM native executable (no client, server only); needs recorded native hints
```

## Test

```bash
make test                        # unit tests
make test-one TEST=MyTestClass   # single test class
make it                          # integration tests against JVM JAR (no Docker image build)
make -C ../ server-it            # build IT Docker image + run integration tests (run from repo root)
```

Endpoint discovery requires Docker-backed component scenarios in `src/test/java/com/roomelephant/porthole/it/controller/`, exercising the packaged JVM and native applications. Unit and MockMvc tests complement these scenarios.

Rebuild the packaged JVM image after server source changes before running component tests:

```bash
make -C .. bundle
make -C ../docker jvm-image
make it
```

The component suite in `src/test/java/com/roomelephant/porthole/it` is also required against native. Build the Linux native executable with GraalVM JDK 25 using `make bundle-native` from the repository root, after [recording the native hints](../docs/DEVELOPMENT.md#recording-native-image-hints), then package it as `porthole` with the production Dockerfile in a temporary build context. A macOS native binary cannot run in that Linux image. Select the resulting image explicitly:

```bash
make it MVN='mvn -Dporthole.it.image=porthole-native-validation:latest'
```

`porthole.it.image` defaults to `porthole-jvm:latest` and applies to normal and custom-socket app factories. JVM success does not prove native serialization or AOT behavior. The release workflow explicitly selects its `porthole-it:latest` image through this property for both native architectures.

Under `make native-hints`, every application instance records native-agent hints, including the shared and resilience ones. Tests annotated with `@NoNewHints` are left out: they need their own application, but other tests reach the same hints. Each writes to its own directory under `target/native-hints/`. Recording JVMs stop gracefully, then GraalVM merges all outputs after the tests pass. Ordinary JVM/native component runs do not attach the agent.

## OpenAPI

```bash
make openapi   # generate ../docs/openapi.yml using the Springdoc Maven plugin
```

Requires Java 25 and Maven; Docker is not required. See [OpenAPI generation](../docs/DEVELOPMENT.md#regenerating-the-openapi-specification).

## Format

```bash
make format        # apply Spotless formatting (run before committing)
make format-check  # check only (what CI runs)
```

## IntelliJ IDEA

Run configurations are available in `.run/`:

- **Porthole java local** — runs the backend locally
- **Porthole container** — attaches remote debugger to a container exposing port 5005
- **Integration Tests** — runs all tests in `com.roomelephant.porthole.it` package

## Docs

- [Building the server](../docs/DEVELOPMENT.md#building-from-source)
- [Recording native image hints](../docs/DEVELOPMENT.md#recording-native-image-hints)
- [Native image hints](../docs/ARCHITECTURE.md#native-image-hints)
- [Backend tech stack & API endpoints](../docs/ARCHITECTURE.md#tech-stack)
