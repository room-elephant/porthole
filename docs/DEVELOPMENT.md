# Development Guide

[← Back to README](../README.md)

How to run, test and build Porthole locally. For how it works, see [Architecture](ARCHITECTURE.md).

## Prerequisites

- Java 25 and Maven
- Node.js 24 (24.15 or newer) or 26+, and npm. The client's tests use jsdom, which doesn't support 25.
- Docker

Each component has its own Makefile; `make help` lists the targets that span several.

## Trying the App Locally

To run whichever branch you have checked out against a realistic setup:

```bash
make lab
```

When it prints `Ready`, open [http://localhost:5173](http://localhost:5173). Frontend edits appear instantly; restart `make lab` to pick up server changes. Press Ctrl-C to stop the app and remove the fake containers. Downloaded images stay cached, so later starts are quick. The first run also needs internet to download them.

While it runs, change a container's state from another terminal and watch the dashboard update within a second:

```bash
lab/container.sh list                     # every lab container and its state
lab/container.sh pause healthy            # pause, play, stop, start or restart
lab/container.sh play healthy             # resumes a paused container or starts a stopped one
lab/container.sh stop shared-name lab-b   # name the host when both have the container
```

To see what happens when a login in front of Porthole expires, open [http://localhost:5180](http://localhost:5180) instead. It is the same app behind a fake login that redirects like Authentik. Change the login from another terminal:

```bash
lab/session.sh expire     # Porthole's session ends: the page reloads once and is logged in again
lab/session.sh logout     # the main login ends too: the page reloads to the login page
lab/session.sh break      # API requests always redirect: the page reloads once, then shows an error
lab/session.sh restore    # everything works again; refresh the page after break
```

The page reacts within a few seconds, or when its tab is next shown.

The lab only needs Docker, Java, Maven and Node. It never connects to your real Docker, so your own containers stay out of it. Everything it uses lives in [`lab/`](../lab):

| Path | Purpose |
|------|---------|
| `compose.yml` | The two fake Docker hosts, each its own Docker-in-Docker daemon. They run privileged and are only reachable from your machine. |
| `scenarios/lab-a.yml` | Container states: healthy, unhealthy, health starting, restarting, paused, stopped, created. |
| `scenarios/lab-b.yml` | Endpoints, names and versions: published ports, no ports, Traefik labels, colliding replicas, an outdated image. |
| `application.yml` | Porthole's sources: `lab-a`, `lab-b`, and `lab-down`, which is unreachable and always shows as `DOWN`. |
| `container.sh` | Pauses, plays, stops, starts or restarts a lab container while the lab runs, to watch the dashboard follow. |
| `login.vite.config.mjs` | The fake login: a second Vite server on port 5180 for Porthole, and the login page on 5181. |
| `session.sh` | Expires, logs out, breaks or restores the fake login while the lab runs. |
| `data/state.json` | Saved container settings and links, tracked in git: `Router` and `NAS` in the `stack-a` stack, and `google` with none. The app writes here directly, as it does for uploaded icons in `data/icons/`, so use `git restore` to undo changes you don't want to keep. |
| `data/icons/` | Uploaded icons, tracked in git. Each is named by the SHA-256 of its content and must be used by an entry in `state.json`; otherwise the app removes it after an hour, so uploading through the UI is easier. |

Containers without endpoints, such as `no-ports`, and stopped ones don't show until you turn them on in the dashboard's settings. Traefik isn't running, so Traefik URLs appear in the UI but may not open.

To delete the cached images: `docker volume rm porthole-lab_lab-a-data porthole-lab_lab-b-data`.

## Making a Change

1. Work in the component's folder: [`server/`](../server/README.md), [`client/`](../client/README.md) or [`docker/`](../docker/README.md). Each README has the commands to run and test it.
2. Before you push, run what CI runs:

   | You changed | Run |
   |---|---|
   | Server code | `make -C server format`, `make -C server test`, `make -C server arch`, `make server-it` |
   | A controller or an API type | also `make -C server openapi`, and commit `docs/openapi.yml` |
   | A slice's packages or dependencies | also edit the [diagrams](architecture/README.md) |
   | Client code | `make -C client lint test build` |
   | The images or the entrypoint | `make -C docker test` |

3. If Java under `server/` changed, also do what CI doesn't:
   - Run `mvn -f server/pom.xml verify`, which checks the coverage gates.
   - Run `docs/architecture/codecity.sh` and commit the picture. It needs macOS, Chrome and Python 3.10+.
4. Open a PR with a label from [`.github/release.yml`](../.github/release.yml), which files it in the release notes.

## Building from Source

These build the client and the server together. Run `make -C client install` once first.

### JAR

```bash
make bundle   # server/target/porthole-0.0.1-SNAPSHOT.jar
```

### Native Executable

```bash
make runner-server-native-hints   # about 6 minutes, see "Recording Native Image Hints"
make bundle-native
```

The executable is `server/target/porthole`, for the machine you build on. This needs a GraalVM JDK 25, with `GRAALVM_HOME` or `JAVA_HOME` pointing to it.

### Docker Image

Use the JVM image, which needs no native build:

```bash
make bundle
make -C docker jvm-image
docker run --rm -p 9753:9753 -v /var/run/docker.sock:/var/run/docker.sock porthole-jvm:latest
```

Then open [http://localhost:9753](http://localhost:9753).

The production image wraps a **Linux** native executable, so it can't be built from the one a Mac produces. On Linux, copy the executable to where `docker/Dockerfile` expects it:

```bash
make bundle-native
cp server/target/porthole porthole
docker build -f docker/Dockerfile -t porthole:native .
rm porthole
```

## Regenerating the OpenAPI Specification

The generated [OpenAPI specification](openapi.yml) documents the REST API. Regenerate it after changing controllers or response DTOs:

```bash
make -C server openapi
```

Commit the result with your change; CI regenerates it and fails if it differs. Docker isn't needed.

Describe operations, parameters and responses with Swagger annotations on the controllers. The API's title and version come from `@OpenAPIDefinition`.

The Maven profile `openapi` adds the Springdoc generator, starts the application with the Spring profile of the same name (`application-openapi.yml`), fetches the specification and copies it to `docs/openapi.yml`. If that fails, the build fails and the existing file stays. The generator isn't part of normal builds, so Porthole never serves its own API documentation. If the temporary ports are taken, set `-Dopenapi.port=...` and `-Dopenapi.jmx-port=...`.

## Recording Native Image Hints

The release records the [native hints](ARCHITECTURE.md#native-image-hints) itself, so a change that adds reflection or updates dependencies needs nothing from you. Record them only to build a native executable locally, which stops without them:

```bash
make runner-server-native-hints
```

This starts the `Native Hints` workflow on your current branch, waits about 6 minutes, and puts the generated file in your source tree, where git ignores it. It needs a recent `gh`, signed in.

- Commit and push first: the runner records what is on GitHub. Stay on the same commit while it runs.
- The file stays when you switch branches, so record again before relying on a build.

`make server-native-hints` is what the workflow runs, and needs Java 25, Maven and Docker but no GraalVM. Use it to inspect the recordings under `server/target/native-hints/`, or when you can't push. Your Docker version decides which API fields the application reads, so the file may differ from the runner's.

If a native build fails on a class that the integration tests don't reach, register it in `nativehints/DockerNativeHints` with `RuntimeHints` or `@RegisterReflectionForBinding`. Don't edit the generated file.

New integration tests are recorded by default. Mark one `@NoNewHints` only if it starts its own application and comparing recordings shows that it adds nothing.
