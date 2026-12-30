# server

The Spring Boot 4 / Java 25 backend. It serves the API and, when packaged with the client, the dashboard itself.

## Run

```bash
make dev   # on http://localhost:9753, against your local Docker
```

This serves the API without the dashboard. To see both, also run `make -C ../client dev`, or run `make lab` from the repository root to use [fake Docker hosts](../docs/DEVELOPMENT.md#trying-the-app-locally) instead of yours. Saved settings go to `data/` in this folder, which git ignores.

## Test

```bash
make test                         # unit tests
make test-one TEST=MyTestClass    # one test class
make arch                         # slice rules and architecture diagrams, which `make test` leaves out
make test-runner-native-hints     # the script behind `make runner-server-native-hints`
```

The coverage gates in `pom.xml` run only in Maven's `verify` phase, so neither these targets nor CI check them. To check them, run `mvn verify`.

### Integration tests

The tests in `src/test/java/com/roomelephant/porthole/it` run the packaged application from the `porthole-jvm:latest` image, so rebuild it whenever server code changes:

```bash
make -C .. server-it   # package the server, rebuild the image and run the tests
make it                # run the tests against the image you already have
```

Changes to endpoint discovery need a scenario there, in `it/controller/`, as well as unit tests.

To run the same tests against another image, such as one with the [native executable](../docs/DEVELOPMENT.md#docker-image), name it:

```bash
make it MVN='mvn -Dporthole.it.image=porthole:native'
```

See [Integration Tests](../docs/ARCHITECTURE.md#integration-tests) for how they are organized. The release runs them against the native image on both architectures.

## Build

```bash
make format    # apply the code style; CI runs `make format-check`
make package   # JAR, without the client
make native    # native executable, without the client
make openapi   # regenerate ../docs/openapi.yml after an API change
```

`make native` needs GraalVM and [recorded native hints](../docs/DEVELOPMENT.md#recording-native-image-hints). To include the client, use the [root targets](../docs/DEVELOPMENT.md#building-from-source).

If the architecture tests fail on packages that aren't in your branch, or after a native build, run `mvn clean`: they read the compiled classes, and old ones stay behind.

## IntelliJ IDEA

Run configurations in `.run/`:

- **Porthole java local** runs the backend.
- **Porthole container** attaches the debugger to a container on port 5005; see [how to start one](../docker/README.md#debug-the-jvm-container).
- **Integration Tests** runs everything in `com.roomelephant.porthole.it`.

## More

- [How the server works](../docs/ARCHITECTURE.md#server)
- [OpenAPI generation](../docs/DEVELOPMENT.md#regenerating-the-openapi-specification)
