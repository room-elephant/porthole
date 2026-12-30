# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Porthole is a Docker dashboard that auto-discovers running containers and their exposed ports. It is a monolithic application: a Spring Boot 4 backend (Java 25) that serves a React 19 frontend as embedded static resources, compiled to a GraalVM native executable for production.

`AGENTS.md` is a symlink to this file.

## Commands

Every component has its own Makefile (`client/`, `server/`, `docker/`); the root Makefile holds only cross-component targets. Run `make help` for the root targets.

### Server

```bash
make -C server test                        # unit tests
make -C server test-one TEST=DashboardProjectorTest
make -C server arch                        # ArchitectureTest, C3ArchTest, PackagesArchTest; `test` leaves them out
make -C server it                          # ITs against the existing porthole-jvm:latest image
make -C server format                      # Spotless apply — run before committing
mvn -f server/pom.xml verify               # unit tests plus the JaCoCo coverage gates, which no make target or CI step runs
make -C server dev                         # run the backend on the JVM, no client needed
make -C server openapi                     # regenerate docs/openapi.yml
```

Integration tests run the packaged application in Testcontainers, so they need an image. If **server source** changed, package the current server before rebuilding the image (not needed for test-only changes):

```bash
make -C server package && make -C docker jvm-image && make -C server it
# or, in one step from the repo root:
make server-it
```

To run the same IT suite against a native image, build it and select it explicitly — `porthole.it.image` defaults to `porthole-jvm:latest`:

```bash
make -C server it MVN='mvn -Dporthole.it.image=porthole-native-validation:latest'
```

### Client

```bash
make -C client install # once, and after package-lock.json changes
make -C client dev     # Vite dev server on :5173, proxies /api and /actuator to :9753
make -C client test    # vitest run with coverage
make -C client lint
```

### Cross-component and Docker

```bash
make lab             # run the current branch against fake Docker hosts and containers (lab/), on :5173
make bundle          # client build + JAR with client in static resources
make bundle-native   # client build + GraalVM native executable (server/target/porthole)
make -C docker jvm-image   # porthole-jvm:latest, used by ITs
make -C docker test        # entrypoint scenarios; may prompt for sudo to create a mock socket
```

## Architecture

Full detail lives in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); the points below are what's hard to recover by reading one file.

### Slices

The server is split into feature slices: `fleet/`, `endpoints/`, `versions/`, `entries/` and `dashboard/`, plus `shared/` for small common rules and `nativehints/`. Each slice keeps its model, services and ports in its root package, its adapters in subpackages (`docker`, `registry`, `store`, `icons`, `web`), and owns its `@ConfigurationProperties` and `@Configuration`. `ArchitectureTest` enforces the rules with ArchUnit against production bytecode, so a layering mistake fails `make -C server arch` and CI's "Check architecture and diagrams" step:
- No cycles. `fleet` uses no other slice; `endpoints`, `versions` and `entries` use only `fleet`; `dashboard` uses the others through their root packages; every slice may use `shared`.
- Nothing depends on `dashboard`.
- A slice's root package never imports its own adapters, Docker SDK types, servlet types or HTTP clients.
- A `web` package never imports another slice's adapters.

`C3ArchTest` checks `docs/architecture/c4model.c3.dsl` against the same code: every package belongs to a component and the drawn arrows are exactly the code's dependencies between slices. A new dependency between slices, or a new top-level package, means editing that file; a new package inside a slice, or a new dependency between a slice's packages, means editing `docs/architecture/packages.puml` and that slice's `docs/architecture/<slice>-packages.puml`, which `PackagesArchTest` checks. `C3ArchTest` rewrites `docs/architecture/generated/c4views/` and fails when it wrote anything; commit what it wrote and run it again. See [docs/architecture/README.md](docs/architecture/README.md).

### Sources and the dashboard

Docker state lives in memory: `fleet` keeps one `SourceMonitor` per configured connection, polling every 30 seconds and listing again soon after Docker events. A failed source keeps its last good containers for 24 hours and reports `DOWN` or `ERROR`. No HTTP request waits on Docker. Containers and cached version results use `(sourceId, containerId)`. Saved settings use the entry ID `container:<sourceId>:<containerName>`, so they survive container recreation. Include the source ID whenever identifying a container.

`GET /api/dashboard` is the client's only read. `DashboardProjector` builds it as a pure function of the fleet's snapshots, the saved entries and the version cache. It computes default names over each source's whole listing, discovers endpoints, then applies each entry's saved name, icon and endpoint choice over the defaults. The browser does all filtering. Icon URLs are built only in `dashboard/web/IconUrls`.

`DashboardChanges` bumps the dashboard's `revision` on every fleet snapshot change, entry write and version result or run, and `GET /api/events` signals it to browsers as coalesced server-sent events; the client refetches when the revision differs from its cached one and otherwise polls every 5 minutes. A new kind of change reaches browsers only if its owner tells a listener that `DashboardChanges` implements.

`EndpointProvider` (in `endpoints/`) is a sealed interface; a new provider must be a final `@Component` added to the `permits` clause, and it is then picked up automatically by constructor injection. Providers mark candidates `ROUTED` (proxy routes) or `DIRECT` (published ports), and `EndpointSelection` prefers routed ones when nothing is saved.

`VersionTracker` (in `versions/`) runs version checks in the background from snapshots; the dashboard only reads their cache, so registry HTTP and Docker inspection never run on a request.

### Entries

What users save lives in the `entries` slice: an `EntryRecord` per container (`container:<sourceId>:<containerName>`) or link (`link:<32 hex>`), written through `POST`/`PATCH`/`DELETE /api/entries` and kept in `state.json` under `PORTHOLE_DATA_DIR`. Defaults decide what a container gets automatically: `DefaultIcons` picks the default icon (for example `mongo` → `mongodb`), and endpoint discovery finds URLs. `DashboardProjector` applies a container's saved entry on top.

To add an editable field:
1. Store it: `EntryRecord`, `EntryPatch`, `EntryService.update`, and `JsonStateStore`, which maps fields by hand.
2. Accept it: `EntryPatchReader`, and `EntryPatchSchema` for the OpenAPI document.
3. Return it: `DashboardProjector`, through `DashboardEntry` or `ContainerFacts`, and `EntryResponse`.
4. Regenerate `docs/openapi.yml`.
5. In the client: the view in `utils/dashboard.js`, a `PATCH` in `api.js` and a hook on `useInventorySave`.

### Client

- The dashboard is one React Query entry, `['dashboard']`. `utils/dashboard.js` turns the response into the views that components read; `utils/containers.js` filters and groups them.
- Save container settings through `useInventorySave`. It cancels older reads, waits for a new read to confirm the change, and never repeats a write that worked.
- `App` owns every dialog, because a save can move, change or remove the tile that opened it.
- Browser storage is only for layout preferences. Anything about a container or link is saved on the server.
- `ContainerTile` is memoized with a hand-written comparison: a new field that it shows must be added there, or tiles won't update.

### Native image hints

GraalVM requires explicit reflection/proxy/JNI configuration. The release records these hints from the tagged code before it builds the binaries. The file is ignored by git:

```
server/src/main/resources/META-INF/native-image/com.roomelephant/porthole-agent/reachability-metadata.json
```

Nothing needs regenerating or committing when a change adds reflection or updates dependencies. A local native build needs the file, and stops without it: `make runner-server-native-hints` records the pushed branch on a GitHub runner, in about 6 minutes, and puts the file in place. It stays there when you switch branches, so record again. `make server-native-hints` records on this machine, where a different Docker version can give a different file. Do not hand-edit the generated JSON — for types not reached by the ITs, register them manually in `nativehints/DockerNativeHints` using `RuntimeHints` or `@RegisterReflectionForBinding`.

## Key conventions

- **Format**: Spotless enforces code style. CI runs `spotless:check`; local builds skip it by default (`-Dspotless.check.skip=true`). Run `make -C server format-check` before pushing.
- **Coverage gates**: JaCoCo requires at least 80% instruction and branch coverage per class, with additional aggregate gates; see `server/pom.xml` for exact rules and exclusions. They run only in `mvn verify` without a profile, so run that before a PR that changes Java. The client's thresholds, in `client/vite.config.js`, run with `make -C client test`.
- **Null safety**: `@NullMarked` / JSpecify annotations throughout.
- **Caching**: Caffeine caches registry (Docker Hub / GHCR) catalogue responses, configured via `RegistryProperties`.
- **Virtual threads**: enabled in Spring Boot for the server.
- **OpenAPI**: `docs/openapi.yml` is generated from Swagger annotations on the controllers. Regenerate and commit it with any API change — CI checks for drift.
- **Docs**: each fact has one home; link to it instead of repeating it. `docs/USING_PORTHOLE.md` is for people running Porthole (settings and what the dashboard does), `docs/ARCHITECTURE.md` for how it works, `docs/DEVELOPMENT.md` for working on it, and each component's README for its commands. The app links to its Docker connections section, so keep that heading and file name. Update them in the PR that changes the behavior.
- **IT test policy**: preserve packaged-application behavior tests under `server/src/test/java/com/roomelephant/porthole/it/` during structural refactors; they test behavior, not package layout. Update supporting infrastructure under `it/infra/` when necessary.

## CI/CD

See [CI/CD Pipelines](docs/ARCHITECTURE.md#cicd-pipelines). Three path-filtered CI workflows (`ci-server.yml`, `ci-client.yml`, `ci-docker.yml`) run on PRs and on pushes to `main`; the release workflow records the native hints, builds the native binary per architecture from them and re-runs the full IT suite against it before pushing images.

Key point: a feature can pass all JVM tests and still fail native — GraalVM AOT issues only surface when the ITs run against the native binary.

**A PR that changes Java under `server/` carries a fresh Code City picture.** Run `docs/architecture/codecity.sh` before opening it and commit `docs/architecture/generated/codecity.jpg`; `docs/ARCHITECTURE.md` shows it. The script needs macOS, Chrome and Python 3.10+, so CI does not run it.

When creating PRs, apply labels from `.github/release.yml` so the release changelog is generated correctly: `feature`/`enhancement`, `fix`/`bug`, `chore`/`test`/`refactor`, `documentation`/`docs`, `dependencies`, or `ignore-for-release`.
