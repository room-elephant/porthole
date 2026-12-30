# Development Guide

[← Back to README](../README.md)

How to run, test and build Porthole locally. For how it works, see [Architecture](ARCHITECTURE.md).

## Prerequisites

- Java 25 and Maven. A GraalVM JDK is only needed for the [native executable](#native-executable).
- Node.js 24 (24.15 or newer) or 26+, and npm. The client's tests use jsdom, which doesn't support 25.
- Docker

Each component has its own README, with the commands to run, test and build it: [`server/`](../server/README.md), [`client/`](../client/README.md) and [`docker/`](../docker/README.md). `make help` lists the targets that span several.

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

The lab never connects to your real Docker, so your own containers stay out of it. Everything it uses lives in [`lab/`](../lab):

| Path | Purpose |
|------|---------|
| `compose.yml` | The two fake Docker hosts, each its own Docker-in-Docker daemon. They run privileged and are only reachable from your machine. |
| `scenarios/lab-a.yml` | Container states: healthy, unhealthy, health starting, restarting, paused, stopped, created. |
| `scenarios/lab-b.yml` | Endpoints, names and versions: published ports, no ports, Traefik labels, colliding replicas, an outdated image. |
| `application.yml` | Porthole's sources: `lab-a`, `lab-b`, and `lab-down`, which is unreachable and always shows as `DOWN`. |
| `login.vite.config.mjs` | The fake login: a second Vite server on port 5180 for Porthole, and the login page on 5181. |
| `data/` | Saved settings, links and uploaded icons, tracked in git. The app writes here, so use `git restore` to undo changes you don't want to keep. |

Containers without endpoints, such as `no-ports`, and stopped ones don't show until you turn them on in the dashboard's settings. Traefik isn't running, so Traefik URLs appear in the UI but may not open.

To delete the cached images: `docker volume rm porthole-lab_lab-a-data porthole-lab_lab-b-data`.

## Making a Change

1. Work in the component's folder, with the commands in its README.
2. Before you push, run what CI runs:

   | You changed | Run |
   |---|---|
   | Server code | `make -C server format`, `make -C server test`, `make -C server arch`, `make server-it` |
   | A controller or an API type | also `make -C server openapi`, and commit `docs/openapi.yml` |
   | A slice's packages or dependencies | also edit the [diagrams](architecture/README.md) |
   | Client code | `make -C client lint test build` |
   | The production image | `make -C docker test` |
   | The entrypoint or `docker/templates/` | `make -C docker test`, `make server-it` |
   | The JVM image | `make server-it` |

3. If Java under `server/` changed, also:
   - Run `mvn -f server/pom.xml verify`, which checks the coverage gates.
   - Draw the [Code City](architecture/README.md#update-the-diagrams) again and commit the picture.
4. Open a PR with a label from [`.github/release.yml`](../.github/release.yml), which files it in the release notes.

## Building from Source

These build the client and the server together. Run `make -C client install` once first.

### JAR

```bash
make bundle   # server/target/porthole-0.0.1-SNAPSHOT.jar
```

### Native Executable

```bash
make runner-server-native-hints   # on a GitHub runner, about 6 minutes
make bundle-native
```

To record the hints on your own machine instead, run `make server-native-hints`. The [server README](../server/README.md#native-image-hints) explains the difference.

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
