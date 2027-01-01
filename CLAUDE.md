# Porthole

Porthole is a Docker dashboard that auto-discovers running containers and their exposed ports. It is a monolithic application: a Spring Boot 4 backend (Java 25) that serves a React 19 frontend as embedded static resources, compiled to a GraalVM native executable for production.

`AGENTS.md` is a symlink to this file.

## Commands

Every component has its own Makefile (`client/`, `server/`, `docker/`); the root Makefile holds only cross-component targets. Run `make help` for the root targets.

### Server

```bash
make -C server test                        # unit tests plus the JaCoCo coverage gates
make -C server test-one TEST=DashboardProjectorTest
make -C server arch                        # ArchitectureTest, C3ArchTest, PackagesArchTest; `test` leaves them out
make -C server it                          # ITs against the existing porthole-jvm:latest image
make -C server format                      # Spotless apply — run before committing
make -C server dev                         # run the backend on the JVM, no client needed
make -C server openapi                     # regenerate docs/openapi.yml
```

Integration tests run the packaged application in Testcontainers, so they need an image. If **server source** changed, package the current server before rebuilding the image (not needed for test-only changes):

```bash
make -C server package && make -C docker jvm-image && make -C server it
# or, in one step from the repo root:
make server-it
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

The server is split into feature slices: `fleet/`, `endpoints/`, `versions/`, `entries/` and `dashboard/`, plus `shared/` for small common rules and `nativehints/`. Each slice keeps its model, services and ports in its root package, its adapters in subpackages (`docker`, `github`, `registry`, `store`, `icons`, `web`), and owns its `@ConfigurationProperties` and `@Configuration`. `ArchitectureTest` enforces the rules with ArchUnit against production bytecode, so a layering mistake fails `make -C server arch` and CI's "Check architecture and diagrams" step:
- No cycles. `fleet` uses no other slice; `endpoints`, `versions` and `entries` use only `fleet`; `dashboard` uses the others through their root packages; every slice may use `shared`.
- Nothing depends on `dashboard`.
- A slice's root package never imports its own adapters, Docker SDK types, servlet types or HTTP clients.
- A `web` package never imports another slice's adapters.

When you add a package, or a dependency between packages or slices, update the diagrams too: `make -C server arch` checks them against the code. [docs/architecture/README.md](docs/architecture/README.md) says which file to edit.

### Sources and the dashboard

- No HTTP request waits on Docker or a registry. `fleet` keeps Docker's state in memory and `VersionTracker` checks versions in the background; requests only read what they hold.
- Always include the source ID when identifying a container. Containers and version results use `(sourceId, containerId)`. Saved settings use the entry ID `container:<sourceId>:<containerName>`, so they survive container recreation.
- `GET /api/dashboard` is the client's only read, and the browser does all filtering.
- `DashboardProjector` stays a pure function of the fleet's snapshots, the saved entries and the version cache. Default names are computed over each source's whole listing.
- Icon URLs are built only in `dashboard/web/IconUrls`.
- `DashboardChanges` bumps the dashboard's `revision`, which tells browsers to refetch. A new kind of change reaches them only if its owner tells a listener that `DashboardChanges` implements.
- `EndpointProvider` is sealed: a new provider must be a final `@Component` added to the `permits` clause. It marks its candidates `ROUTED` (proxy routes) or `DIRECT` (published ports); routed ones win when nothing is saved.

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

The release records the hints itself, so nothing needs regenerating or committing when a change adds reflection or updates dependencies. Never edit the generated `reachability-metadata.json`; register types that the ITs don't reach in `nativehints/DockerNativeHints`. A local native build needs [recorded hints](server/README.md#native-image-hints).

## Key conventions

- **Format**: Spotless enforces code style. CI runs `spotless:check`; local builds skip it by default (`-Dspotless.check.skip=true`). Run `make -C server format-check` before pushing.
- **Coverage gates**: JaCoCo requires at least 80% instruction and branch coverage per class, with additional aggregate gates; see `server/pom.xml` for exact rules and exclusions. `make -C server test` checks them, here and in CI; `test-one` doesn't. The client's thresholds, in `client/vite.config.js`, run with `make -C client test`.
- **Null safety**: `@NullMarked` / JSpecify annotations throughout.
- **Configuration defaults**: every default goes in `server/src/main/resources/application.yml`, not in Java (no `@DefaultValue` or fallback values). The exception is the optional fields of a Docker connection: a user's list replaces the whole one in the YAML, so their defaults stay in code.
- **OpenAPI**: `docs/openapi.yml` is generated from Swagger annotations on the controllers. Regenerate and commit it with any API change — CI checks for drift.
- **Docs**: each fact has one home; link to it instead of repeating it. Update them in the PR that changes the behavior.
  - [`README.md`](README.md): what Porthole is and how to start it.
  - [`docs/USING_PORTHOLE.md`](docs/USING_PORTHOLE.md): for people running Porthole.
  - [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how it works.
  - [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md): the lab, making a change and building everything together.
  - [`server/README.md`](server/README.md), [`client/README.md`](client/README.md), [`docker/README.md`](docker/README.md): commands, and what you need to know while working on that component.
  - [`docs/architecture/README.md`](docs/architecture/README.md): how to update the diagrams.
- **IT test policy**: preserve packaged-application behavior tests under `server/src/test/java/com/roomelephant/porthole/it/` during structural refactors; they test behavior, not package layout. Update supporting infrastructure under `it/infra/` when necessary.

## CI/CD

A feature can pass all JVM tests and still fail native: GraalVM AOT issues only surface when the release runs the ITs against the native binary. See [CI/CD Pipelines](docs/ARCHITECTURE.md#cicd-pipelines).

**A PR that changes Java under `server/` carries a fresh Code City picture.** Run `docs/architecture/codecity.sh` before opening it and commit `docs/architecture/generated/codecity.jpg`; `docs/ARCHITECTURE.md` shows it. CI does not run the script; see [what it needs](docs/architecture/README.md#update-the-diagrams).

When creating PRs, apply labels from `.github/release.yml` so the release changelog is generated correctly: `feature`/`enhancement`, `fix`/`bug`, `chore`/`test`/`refactor`, `documentation`/`docs`, `dependencies`, or `ignore-for-release`.
