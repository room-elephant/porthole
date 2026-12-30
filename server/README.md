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

To check the coverage gates in `pom.xml`, run `mvn verify`.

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
make openapi   # regenerate the OpenAPI specification
```

`make native` needs GraalVM and [recorded native hints](#native-image-hints). To include the client, use the [root targets](../docs/DEVELOPMENT.md#building-from-source).

If the architecture tests fail on packages that aren't in your branch, or after a native build, run `mvn clean`: they read the compiled classes, and old ones stay behind.

## OpenAPI specification

[`docs/openapi.yml`](../docs/openapi.yml) documents the REST API and is generated from the controllers. Regenerate it after changing them or their response types, and commit the result; CI fails if it differs:

```bash
make openapi
```

Describe operations, parameters and responses with Swagger annotations on the controllers. The API's title and version come from `@OpenAPIDefinition`.

Docker isn't needed. The generator isn't part of normal builds, so Porthole never serves its own API documentation. If its temporary ports are taken, set `-Dopenapi.port=...` and `-Dopenapi.jmx-port=...`.

## Native image hints

The release records the [native hints](../docs/ARCHITECTURE.md#native-image-hints) itself, so a change that adds reflection or updates dependencies needs nothing from you. Record them only to build a native executable locally, which stops without them:

```bash
make -C .. runner-server-native-hints   # on a GitHub runner
make -C .. server-native-hints          # on this machine
```

**On a runner:** this starts the `Native Hints` workflow on your current branch, waits about 6 minutes, and puts the generated file in your source tree, where git ignores it. It needs a recent `gh`, signed in. Commit and push first, because the runner records what is on GitHub, and stay on the same commit while it runs.

**On this machine:** this is what the workflow runs, and needs Java 25, Maven and Docker but no GraalVM. Use it to inspect the recordings under `target/native-hints/`, or when you can't push. Your Docker version decides which API fields the application reads, so the file may differ from the runner's.

The file stays when you switch branches, so record again before relying on a build.

If a native build fails on a class that the integration tests don't reach, register it in `nativehints/DockerNativeHints` with `RuntimeHints` or `@RegisterReflectionForBinding`. Don't edit the generated file.

New integration tests are recorded by default. Mark one `@NoNewHints` only if it starts its own application and comparing recordings shows that it adds nothing.

## IntelliJ IDEA

Run configurations in `.run/`:

- **Porthole java local** runs the backend.
- **Porthole container** attaches the debugger to a container on port 5005; see [how to start one](../docker/README.md#debug-the-jvm-container).
- **Integration Tests** runs everything in `com.roomelephant.porthole.it`.

## More

- [How the server works](../docs/ARCHITECTURE.md#server)
