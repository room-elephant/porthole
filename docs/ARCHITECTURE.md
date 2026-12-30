# Architecture

[← Back to Development Guide](DEVELOPMENT.md)

Porthole is one application: a Spring Boot server that also serves the React client, shipped as a native binary in one Docker image. The server keeps Docker's state in memory and answers every read from it; the client makes one read and does all filtering.

- [Views](#views): C4 and package diagrams
- [Tech stack](#tech-stack)
- [Server](#server): packages and what each slice does
- [Client](#client)
- [API endpoints](#api-endpoints)
- [Build process](#build-process) and [native image hints](#native-image-hints)
- [Docker runtime design](#docker-runtime-design)
- [Integration tests](#integration-tests)
- [CI/CD pipelines](#cicd-pipelines)

```
.
├── client/     # React frontend
├── server/     # Spring Boot backend
├── docker/     # Images, entrypoint and default configuration
├── lab/        # Fake Docker hosts to run a branch against (`make lab`)
└── docs/       # Documentation; architecture/ holds the diagrams and their sources
```

## Views

The views follow the [C4 model](https://c4model.com/diagrams) and are generated from sources in [`architecture/`](architecture/README.md), which says how to edit them. Tests check the server components and package views against the code, with `make -C server arch` and in CI.

### System context

![C4 system context diagram for Porthole](architecture/generated/c4views/C1-Context.svg)

The owner opens Porthole to find their containers and opens each container's page directly, on a published port or through a reverse proxy; Porthole never proxies that traffic. Porthole reads every configured Docker host, asks Docker Hub and GHCR for newer tags, and points the browser at icons on jsDelivr.

### Containers

![C4 container diagram for Porthole](architecture/generated/c4views/C2-Containers.svg)

The browser application and the server are separate containers because their code runs in different places, but they ship as one artifact: the server serves the built client as static resources. The data directory is the only thing the server writes.

### Server components

![C4 component diagram for the Porthole application server](architecture/generated/c4views/C3-Server-Components.svg)

One component per feature slice; see [Server Package Layout](#server-package-layout) for what each holds. Arrows into `shared` are not drawn, since every slice may use it. The view draws the dependencies that exist; which ones are *allowed* is under [Dependency boundaries](#dependency-boundaries).

### All packages

![Every Porthole package and the dependencies between them](architecture/generated/packages.svg)

Every production package, grouped by slice, with every dependency between packages except those on `shared`.

### Packages inside the slices

One diagram per slice that has adapters, and one for `versions.registry`, which has packages of its own. A box is a package and its subpackages; `..fleet` alone is the slice's root package. Dependencies on other slices are in the view above.

| Fleet | Versions | Entries | Dashboard |
|---|---|---|---|
| ![Fleet packages](architecture/generated/fleet-packages.svg) | ![Versions packages](architecture/generated/versions-packages.svg) | ![Entries packages](architecture/generated/entries-packages.svg) | ![Dashboard packages](architecture/generated/dashboard-packages.svg) |

![Registry packages](architecture/generated/versions-registry-packages.svg)

Adapters point at their slice's root, and no root depends on its own adapters. `versions.registry` is the exception: its root package and each of `distribution`, `dockerhub` and `ghcr` depend on each other, drawn as red two-headed lines. The providers implement the root's `RegistryClient` and use its `TagPagination` and `RegistryRequests`, while the root's `RegistryConfiguration` constructs them. `DistributionClient` uses `TagPagination`, `TagPage` and `RegistryRequests`, which throw and catch `distribution.RegistryProtocolException`. `ArchitectureTest` forbids cycles only between slices.

### Code City

![Code City of Porthole's Java code](architecture/generated/codecity.jpg)

The same code as a 3-D city, drawn by the open-source [code-city](https://github.com/victorrentea/code-city) tool. Every class is a building and every package a district. A building's footprint is its lines of code and its height its cognitive complexity; its colour is the metric the picture's COLOR control names (outgoing coupling here, so the dark red buildings depend on the most other classes). The tool reads only the sources and `git log`, and draws Java alone, not the client.

This is a snapshot, taken by `docs/architecture/codecity.sh` before the last PR that changed Java, and no test checks it. The script needs macOS (`sips`), Google Chrome and Python 3.10+. To explore the live, interactive city, run the script and open `.codecity/out/codecity.html`; that page also highlights what the current branch changed, which the stored picture does not.

## Tech Stack

| | |
|---|---|
| **Server** | Spring Boot 4 on Java 25 with virtual threads, [docker-java](https://github.com/docker-java/docker-java) with `ZeroDepDockerHttpClient`, Caffeine caches, Maven |
| **Client** | React 19, Vite, React Query, axios, plain CSS with variables, Vitest and React Testing Library |
| **Shipped as** | A GraalVM native executable on Debian slim, for `amd64` and `arm64` |

## Server

### Server Package Layout

`server/src/main/java/com/roomelephant/porthole/` is split into feature slices. Each slice keeps its model, services and ports in its root package, its adapters in subpackages, and its own `@ConfigurationProperties` and `@Configuration`.

- `fleet/` — configured sources (`SourceCatalog`), the `DockerOperations` port, `Fleet` and its per-source `SourceMonitor`s, `SourceSnapshot` and `SnapshotListener`, and `SelfContainer` with its resolver.
  - `fleet/docker/` — docker-java calls, container events, SDK mapping, failure translation, and managed client ownership in `DockerSourceRegistry`.
  - `fleet/web/` — `GET /api/sources`.
- `endpoints/` — the sealed `EndpointProvider` and its providers, Traefik rule parsing, URL rules, `Candidate` and `EndpointSelection`.
- `versions/` — `VersionTracker` (background and manual checks, their `VersionChecks` state, retries and the result cache, told about containers by snapshots), `VersionResolver` with installed-version detection, retained observations, release selection, update policy and numeric comparison, the version and registry-evidence values, and the `RegistryOperations` port.
  - `versions/registry/` — `RegistryOperationsAdapter` implements the port, selects `RegistryClient` providers, and caches complete raw catalogues. `TagPagination` handles complete bounded traversal. `dockerhub/` and `ghcr/` own provider integration; `distribution/` shares the authenticated tag and manifest protocol, token lifecycle and Link parsing. `RegistryProperties` (`porthole.registry.*`) and the HTTP client wiring live here.
  - `versions/web/` — `POST /api/version-checks`.
- `entries/` — the entry model, `EntryService`, `IconService`, `IconSweeper`, `SvgSanitizer`, and the `StateStore` and `IconFileStore` ports.
  - `entries/store/` — `state.json` reading and writing.
  - `entries/icons/` — uploaded icon files on disk, named by content hash.
  - `entries/web/` — `/api/icons`.
- `dashboard/` — `DashboardProjector`, `DisplayNames`, `DefaultIcons`, `DashboardService`, `DashboardChanges`, and the dashboard's properties and icon mappings.
  - `dashboard/web/` — `GET /api/dashboard`, `GET /api/events` with `EventStreams`, the `/api/entries` write endpoints, and `IconUrls`.
- `shared/` — small rules several slices use: `Hosts`, `HttpUrls`, `AtomicFiles` and `ImageReference`; `shared/web/` holds the global exception handler.
- `nativehints/` — Spring AOT hints for library types the native-image agent cannot observe.

### Dependency boundaries

```text
dashboard ──→ fleet, endpoints, versions, entries
endpoints ──→ fleet
versions  ──→ fleet
entries   ──→ fleet
fleet     ──→ (no slice)
every slice may use shared; shared and nativehints use no slice
```

These are the dependencies allowed, not all used: `endpoints` currently uses no slice. The [server components view](#server-components) draws the ones the code has. `ArchitectureTest` checks these rules against production bytecode with ArchUnit:

- Slices have no cycles, and nothing depends on `dashboard`.
- `dashboard` reaches other slices only through their root packages.
- A slice's root package never imports its own adapter subpackages (`docker`, `registry`, `store`, `icons`, `web`), nor Docker SDK, servlet, `java.net.http` or Spring web and HTTP types. Ports keep SDK objects and client handles out of slice roots.
- A `web` package never imports another slice's adapters.

### Fleet

The `fleet` slice keeps every source's state in memory. `Fleet` owns one `SourceMonitor` per configured source.

- **Listing:** a monitor lists containers on start, every `porthole.docker.poll-interval` (default `30s`), and about 500 ms after any container event from Docker's event stream; a burst of events causes one listing.
- **Polls:** polls for one source never overlap, and each listing is bounded by the source's connection timeout plus response timeout.
- **Ports:** Docker lists published ports only while a container runs. For one that is created, restarting or stopped, `ConfiguredPorts` inspects it once and uses the ports in its `HostConfig.PortBindings`, so its endpoints stay while it is down. It leaves out bindings without one fixed host port, and those of `host`, `none` and `container:` network modes, which Docker keeps but never publishes. Inspections of one listing share at most 2 seconds, and never more than half of what the listing left of the response timeout. One that fails or runs late leaves the container without ports until a later listing tries again, after the containers that have waited longer, and never fails the listing.
- **Events:** events only signal a fresh listing and are never applied as changes. When the stream fails or is blocked, the monitor reconnects with backoff from 1 to 30 seconds, and polling continues.
- **Retention:** a failed listing keeps the source's last good containers until `porthole.docker.snapshot-retention` (default `24h`) has passed since its last success.
- **Startup:** before its first listing a source is `DOWN` with "Waiting for first check".

`SnapshotListener` beans are told about each snapshot whose content changed. `GET /api/sources` exposes the same state and always returns 200.

A source whose latest listing succeeded is `UP`, even when the list is empty. Transport failures and deadlines are `DOWN`; other errors are `ERROR`. Causes stay in the server's logs.

### Endpoints

The `endpoints` slice turns a container's labels and published ports into `Candidate(id, source, url, kind)` values. `EndpointProvider` is sealed: `TraefikEndpointProvider` produces `ROUTED` candidates from router rules, and `PublishedPortEndpointProvider` produces `DIRECT` ones from published ports and the source's configured published host. Request hostnames and forwarded headers never affect them. A new provider must be a final `@Component` added to the `permits` clause.

`EndpointSelection.automatic` picks what opens when nothing is saved. It considers `ROUTED` candidates if there are any, otherwise `DIRECT` ones, and selects the only one, else the only one at the root path, else none. The dashboard then applies the saved choice, the `endpoint` field of the container's entry:

- **`{"id": candidate}`** selects that candidate while it exists. While it doesn't, automatic selection applies and the file keeps the choice. Only the ID is stored, never a resolved URL.
- **`{"url": url}`** adds a selected `custom` endpoint.
- **`"none"`** deselects everything and makes `hasWebUi` false.

At most one endpoint is `selected`. `hasWebUi` is true when there are endpoints and the choice isn't `"none"`, so an ambiguous container is still a tile, one that opens its settings.

### Versions

`VersionTracker` is a `SnapshotListener`, so it never lists containers itself.

- **When it checks:** new containers, and containers whose image ID changed, as soon as an `UP` snapshot shows them. Each source is also scanned one `porthole.versions.refresh-interval` (default `1h`) after startup and after each finished scan. A scan skips containers whose last check ended less than one interval ago, so a container's second check comes one to two intervals after its first.
- **Workers:** four shared workers inspect containers and images through the owning source's Docker client.
- **Keys and pruning:** results, retry state and in-flight work use `(sourceId, containerId)`. Only an `UP` snapshot prunes that source's missing containers.
- **Never blocking:** results stay cached while refreshing, and the dashboard only reads the cache. Registry HTTP and Docker inspection never run on a request.

`POST /api/version-checks` returns 202 and checks every source, ignoring the interval, after clearing the cached tag lists and shared lookups. A request while a check runs does nothing. The dashboard's `versionChecks` reports `running` until every source's checks finish, then `lastCompletedAt`.

What counts as an update, as users see it, is in [Version Checks](USING_PORTHOLE.md#what-counts-as-an-update). In the code:

- **Installed version:** the image's `<IMAGE>_VERSION` variable comes first because containers often have others, such as `GOSU_VERSION`, that aren't the application's. All variables are scanned before falling back to `VERSION`, then labels, then the tag. A build of a more precise version than the tag gives that version without the build: `nginx:1.25` labelled `1.25.3-r1` shows `1.25.3`.
- **Two independent checks:** `ReleasePolicy` picks the highest tag numbered like the installed one, and `UpdatePolicy` compares manifests. Either can establish an update, and neither failing affects the other. Each keeps its last successful facts while the image reference and installed image ID stay the same, so a failed refresh keeps the previous result and a successful negative clears an earlier positive.
- **Manifests:** equal digests mean unchanged. Different ones mean changed only if they use the same algorithm and the registry confirms that both are of the same level, index or image; otherwise the result is inconclusive and nothing is shown. The platform isn't resolved, so a change to another platform's image also counts.
- **Update kinds:** `UpdatePolicy.kind` gives `NEWER_VERSION` for a higher release tag or a replacement that declares a higher number, `REBUILT` when both images declare the same version, and `CHANGED` otherwise. `DeclaredVersion` holds what an image's own config states. What the container adds, and the tag, don't count.

### Container Registries

`versions` owns the `RegistryOperations` port and every decision above; `versions/registry` only supplies facts. `RegistryOperationsAdapter` picks the `RegistryClient` for the image's registry: `DockerHubClient`, which also reads `lscr.io/linuxserver/` images, or `GhcrClient`. Both use the shared Distribution protocol client.

- **Eligibility:** an image needs a repo digest from the same repository on its own Docker source. Digest pins, local images and other registries supply no evidence. URL overrides change where requests go, never the image's identity.
- **Tokens:** `BearerTokenClient` keeps anonymous pull tokens per repository until they expire, and refreshes once after a 401.
- **Tag lists:** read from `/v2/<repository>/tags/list`, 1000 tags a page on Docker Hub and 100 on GHCR. `TagPagination` follows `Link` headers on the same URL, for at most 100 pages and one read timeout in total. An incomplete list counts as a failure, never as a partial answer. The hub.docker.com API isn't used because it refuses anonymous clients after 1000 tags.
- **Replacement images:** read only when the digest changed and no higher release exists. `DistributionClient` GETs the manifest, the index entry for the installed image's OS and architecture (not the ARM variant), and the config blob. It follows one redirect, without the token when the host differs.
- **Caching:** complete tag lists are cached for `porthole.registry.cache.ttl`, by registry and repository. Failed lookups and manifest reads are shared for one minute, so replicas checked together cost one request. Replacement images are kept until evicted, because a digest's content never changes and manifest GETs count towards Docker Hub's anonymous pull limit.
- **Failures:** `RegistryRequests` logs each one at WARN with the image and the reason, except a 404, which counts as a missing tag or repository.

### Entries

An entry is what the user saved about one tile: a container, identified by `container:<sourceId>:<containerName>`, or a link, identified by `link:<32 hex>`. The `entries` slice owns the model (`EntryRef`, `EntryRecord`, `Icon`, `EndpointChoice`), keeps every record in an immutable in-memory `EntryState`, and is the only writer of the [data directory](USING_PORTHOLE.md#data-directory). Source IDs and Docker names can't contain `:`, so IDs parse unambiguously; a malformed ID names no entry and is a 404.

A container record holds overrides of what discovery supplies (`name`, `icon` and `endpoint`), whether the user hid it (`hidden`) and whether its update badge shows (`showUpdateBadge`, true unless turned off). A record with nothing left is removed. A link record holds its own `name`, a `{url}` endpoint and an optional `stack`. `PATCH /api/entries/{id}` is a JSON Merge Patch: a missing field keeps its value and `null` removes it, which on a container restores the discovered value and on a link's name or URL is a 400. A container's stack comes from Docker Compose, so `stack` on a container is a 400; only containers can be hidden or have an update badge, so `hidden` and `showUpdateBadge` on a link are too. A container can be patched while it isn't running, as long as its source is configured; links are deleted with `DELETE`, containers can't be.

`EntryService` runs writes one at a time. Each builds the next `EntryState`, saves it through the `StateStore` port, and publishes it only after the save succeeded, so a failed write leaves memory and file as they were. `JsonStateStore` maps every field by hand to and from `state.json` with a `schemaVersion`, using `AtomicFiles` to replace the whole file. It loads once at startup; a newer `schemaVersion` or an invalid file fails startup. A record for a source that is no longer configured is kept.

Link URLs and custom URLs follow the same http(s) rule (`HttpUrls`). At most 500 links are stored, because these endpoints have no login.

The write endpoints live in `dashboard/web` rather than `entries/web` because they answer with the entry as the dashboard now shows it, and nothing outside the `dashboard` slice may depend on it.

### Uploaded Icons

Icons upload separately from the entry that uses them: `POST /api/icons` takes the raw image as the body and returns an ID, which a `PATCH` or link `POST` then saves as `{"upload": id}`. The ID is the SHA-256 of the stored bytes plus the extension, so the same image is stored once and responses never change. An upload is identified from its first bytes, ignoring its name and declared type. The body is read up to 1 MB plus one byte, so a chunked request can't make Porthole buffer more. At 500 stored files a new upload gets 507; re-uploading an existing image doesn't count against the limit.

Uploaded SVGs are treated as hostile. `SvgSanitizer` rebuilds each one from an allowlist of elements and attributes before it is stored, dropping scripts, event handlers, embedded HTML, animation and references outside the document, with DTD processing off. A file with nothing left to draw is rejected, and the ID is the hash of the sanitized bytes. `GET /api/icons/{id}` also sends a sandboxing `Content-Security-Policy`, so an icon opened directly as a page cannot run anything.

Because one file can back several entries, a file is never deleted when an entry stops using it. `IconSweeper` removes files that no entry references and that haven't been used for an hour, at startup and every 15 minutes. Saving an upload on an entry, and re-uploading the same image, refresh the file's age, so a sweep can't remove an icon between its upload and its save. The dashboard sends each entry's icon as `{url, choice}`: `choice` is the saved `{"library": name}` or `{"upload": id}`, or null for the default, so the client never reads meaning out of a URL.

### Dashboard

`GET /api/dashboard` is the one read the client makes. It returns every configured source and every entry:

```json
{
  "revision": 1762596000042,
  "versionChecks": { "running": false, "lastCompletedAt": "2026-11-08T09:00:00Z" },
  "sources": [{ "id": "walker", "name": "Walker", "status": "UP", "error": null, "lastSuccessAt": "2026-11-08T10:00:00Z" }],
  "entries": [{
    "id": "container:walker:smh-sonarr-1", "kind": "container", "name": "sonarr", "stack": "smh",
    "icon": { "url": "https://cdn.jsdelivr.net/.../sonarr.webp", "choice": null },
    "endpoints": [{ "id": "traefik:https://sonarr.example/", "source": "traefik", "url": "https://sonarr.example/", "selected": true }],
    "hasWebUi": true, "hidden": false,
    "container": { "sourceId": "walker", "name": "smh-sonarr-1", "defaultName": "sonarr", "image": "linuxserver/sonarr:4",
      "state": "running", "status": "Up 2 hours", "self": false, "version": null,
      "showUpdateBadge": true }
  }]
}
```

It includes every container that a source lists or still retains after a failure, with stopped, hidden and endpoint-less ones, in configuration and listing order. Links follow in the order they were saved. The browser decides what to show.

`DashboardProjector` builds the response as a pure function of the fleet's snapshots, the saved `EntryState` and the version cache. For each container it:

1. computes the default name with `DisplayNames` over the source's whole listing, so filters never change names;
2. discovers endpoint candidates with the `endpoints` slice;
3. applies the saved entry: its name, its icon, and its endpoint choice over the automatic one;
4. picks the default icon with `DefaultIcons`, or Porthole's own logo for the container Porthole runs in;
5. attaches the cached version for `(sourceId, containerId)`, in full even when the user turned the update badge off, because settings still list the new version.

The default name of `<project>-<name>` drops the Compose project and a trailing replica number: `smh-sonarr-1` becomes `sonarr`. If that makes two names in one project collide, both keep their numbers. A saved name replaces the default without taking part in collisions; `container.defaultName` always reports the computed one, and `container.name` the Docker name.

Icon URLs are built only in `dashboard/web/IconUrls`.

### Live Updates

`DashboardChanges` keeps the dashboard's `revision`. It listens to fleet snapshots, entry writes (`EntryListener`), and version results and version-check runs (`VersionListener`), and bumps the revision on each change. Revisions start at the server's start time in epoch milliseconds, so a restarted server never repeats one a browser has cached. `DashboardService` reads the revision before the other inputs, so a dashboard always reflects at least the changes its revision counts.

`GET /api/events` is a server-sent event stream that signals changes without carrying them:

```text
event:changed
data:{"revision":1762596000042}
retry:5000
```

Each stream opens with the current revision. Changes are coalesced over 250 ms, a `:keepalive` comment follows every 15 seconds, and `retry: 5000` asks browsers to reconnect after 5 seconds. `EventStreams` allows at most 100 open streams and answers 503 beyond that. It closes every stream when the application stops, before the web server's graceful shutdown waits on in-flight requests.

At DEBUG, `DashboardChanges` logs each revision with its cause, for example `Dashboard revision 1762596000042: lab-a: restarting state running → restarting` or `entry container:walker:app saved: …`. `make lab` turns it on; elsewhere set `LOGGING_LEVEL_COM_ROOMELEPHANT_PORTHOLE_DASHBOARD_DASHBOARDCHANGES=DEBUG`.

## Client

`client/src/` holds `App.jsx`, `api.js` (API and icon library requests), `components/`, `hooks/` (queries, saves and browser state) and `utils/` (pure functions, and the expired-login check in `session.js`).

**Reading.** `useDashboard` keeps one React Query entry, `['dashboard']`. `splitDashboard` turns the response into container and link views, `isShown` applies the toggles and hiding, and `buildSections` applies the host filter, the search and the grouping. `App` renders the sections.

**Staying current.** `useDashboardEvents` refetches when an event's revision differs from the cached one, which also covers reconnecting after a restart. If the browser gives up on the stream, it is reopened after 30 seconds. The dashboard is also polled every 5 minutes, so a lost stream only delays changes.

**Saving.** Each container setting is a `PATCH` through `useInventorySave`. It cancels dashboard reads already under way, so an older answer can't undo the save, and then holds the save open until a new read confirms it. A second save of the same setting is ignored meanwhile. If the write works but that read fails, the settings say so and the write is never repeated. Links save through `useLinks` in the same spirit, with a link's edits run in order.

**Dialogs** belong to `App`, not to tiles, because a save can move a tile to another group, turn it into a chip or hide it. Once opened, a container's dialog stays mounted (`ContainerSettingsHost`), so a save and its error outlive closing it, and `useSettingsFocus` returns focus to the container wherever it went. The Add link form holds an uploaded icon until the link exists, then saves it as a second request. If that fails the link stays, and its settings open with an alert.

**External** exists only in the client: it isn't in `sources`, and it appears when there is at least one link. Its filter value `_external` can't clash with a source ID, which can't start with `_`.

**Browser storage** holds only layout preferences: the grouping and the three **Show…** toggles, under the `porthole_` keys in `constants.js`. The one exception is `porthole_sessionReload` in `sessionStorage`, which stops an expired login from reloading the page more than once.

**Expired logins.** Behind a proxy that requires a login, an expired session answers background requests with a redirect to the login page, which they can't follow. When the stream or an API call fails, `utils/session.js` checks `/api/dashboard` for a redirect and, if it finds one, reloads the page once so that the proxy can log the user in again. A hidden tab reloads when it is next shown.

**Third parties.** Icons and the icon library come from jsDelivr, and fonts from Google Fonts.

## API Endpoints

The generated [OpenAPI specification](openapi.yml) has the parameters and schemas.

| Endpoint                                | Method | Description                                                                                 |
|-----------------------------------------|--------|---------------------------------------------------------------------------------------------|
| `/api/dashboard`                        | GET    | Every source's state and every entry, unfiltered, with the revision and version-check state; always 200 |
| `/api/events`                           | GET    | Server-sent `changed` events carrying `{"revision":N}`; 503 beyond 100 open streams          |
| `/api/entries`                          | POST   | Adds a link from `{name, url, stack?, icon?}`; 201 with the resolved entry, 507 at 500 links |
| `/api/entries/{id}`                     | PATCH  | JSON Merge Patch of `name`, `icon`, `endpoint`, `stack`, `hidden` and `showUpdateBadge`; 200 with the resolved entry, 204 for a container no source lists |
| `/api/entries/{id}`                     | DELETE | Deletes a link; 405 for a container                                                         |
| `/api/icons`                            | POST   | Stores a raw PNG, WebP, JPEG or SVG body of at most 1 MB; 201 `{id}`                        |
| `/api/icons/{id}`                       | GET    | Serves an uploaded icon with an immutable cache lifetime and `nosniff`                      |
| `/api/sources`                          | GET    | Status and `lastSuccessAt` of every configured Docker source; always 200                    |
| `/api/version-checks`                   | POST   | Starts a version check of every container in the background; 202                           |
| `/actuator/health`                      | GET    | Health of Porthole itself; Docker status is not included                                    |

## Build Process

1. **Client:** `npm run build` writes a static bundle to `client/dist/`. The release sets `VITE_PORTHOLE_VERSION` to its tag, which the settings dialog shows with a link to the release notes; other builds show "development build".
2. **Resources:** the Maven profile `copy-client` copies `client/dist` into `server/target/classes/static`.
3. **Native executable:** the Maven profile `native` compiles both into `server/target/porthole`.

Locally, `make bundle-native` runs all of it. In the release, the client is built in its own job and handed over as an artifact.

## Native Image Hints

GraalVM needs to be told about reflection, proxies, JNI and resources that it can't infer. Most of these hints are recorded by running the integration tests with GraalVM's agent, and git ignores the file:

```
server/src/main/resources/META-INF/native-image/com.roomelephant/porthole-agent/reachability-metadata.json
```

It has its own directory, `porthole-agent`, so that Spring's AOT metadata, generated under `com.roomelephant/porthole`, doesn't overwrite it. The Maven `native` profile fails when the file is missing.

`DockerNativeHints` registers by hand the Docker SDK types that Jackson uses reflectively and the agent can't observe, because no test creates them.

See [Recording Native Image Hints](DEVELOPMENT.md#recording-native-image-hints) for the commands.

### How recording works

- **Where:** `native-hints.yml` records on `ubuntu-24.04` with a fixed Docker version, because that version decides which API fields the application reads. The GraalVM versions in `docker/Dockerfile.jvm` and `NativeHintsMerger` are fixed too, and change together. One `amd64` recording serves both architectures.
- **What:** the Maven profile `generate-native-hints` runs the integration tests, except those marked `@NoNewHints`. `PortholeContainer` attaches the agent to every application it starts, each with its own directory under `server/target/native-hints/`.
- **Merging:** after the tests pass, `NativeHintsMerger` checks that every application wrote its metadata and released its `.lock`, merges them with GraalVM's `native-image-configure`, and only then replaces the file. Failed tests, a missing recording or a lock leave the old file alone.
- **`Previous native hint recordings are still locked`** means that an agent of an earlier run may still be writing. Stop its container before deleting `server/target/native-hints/`.

## Docker Runtime Design

The production image, `docker/Dockerfile`, wraps a native binary built beforehand. It is based on `debian:bookworm-slim` because the binary is linked against glibc, which Alpine doesn't have. Its `HEALTHCHECK` calls `/actuator/health/liveness`, which reports only on Porthole, so an unreachable Docker host never makes the container unhealthy.

### Permissions & Security

The container starts as root so that `entrypoint.sh` can give the application access to the Docker socket, and then drops to `nonroot` (UID/GID 65532) with `gosu`:

| `/var/run/docker.sock` | The application runs as |
|---|---|
| Not mounted | `nonroot` |
| Owned by a group other than root | `nonroot`, added to that group, which is created if the image doesn't have it. The entrypoint warns if the socket still isn't readable and writable. |
| Owned by group 0, as on Docker Desktop | **root**, since only root can use the socket |

No privileged group is baked into the image. Other mounted sockets, and the owner of `/app/data`, are left as they are.

> [!NOTE]
> Access to `/var/run/docker.sock` is effectively control over the host's Docker daemon, whichever user the application runs as.

### JVM Image

`docker/Dockerfile.jvm` runs the JAR, for integration tests and local use. The tests start it about 40 times, so it is built for fast startup: a training run during the image build records an [AOT cache](https://openjdk.org/jeps/514), and the application runs with the C1 compiler only. Both are set in `JDK_JAVA_OPTIONS`. Hint recording clears that variable, because the agent doesn't see classes that come from the cache, and runs the single JAR instead of the unpacked application, which starts twice as fast with the agent attached.

## Integration Tests

The tests under `server/src/test/java/com/roomelephant/porthole/it` run the packaged application in a container and use it from outside, reading the API as JSON. They test behavior, not package layout, so they survive refactors. A package change reaches them only through `it/infra/` and the few production types they import: `VersionInfo`, `UpdateKind` and `ImageReference`. See [the server README](../server/README.md#test) for how to run them.

A test picks its application by what it needs:

| Base | Application |
|---|---|
| `SharedPortholeTestBase` | One for all its tests, reading the local Docker engine. Tests undo what they save. |
| `FakeDockerPorthole` | One per class, reading a fake Docker server |
| `IntegrationTestBase` | One per test, with WireMock as the registry, for tests that restart it, need other settings or stub the registry |
| `ContainerAwareIntegrationTestBase` | As above, and starts real containers to discover |

`PortholeContainer` starts the image, and `DashboardView` reads the dashboard's JSON.

### JVM vs Native Integration Tests

The same tests run twice, and neither run replaces the other:

| | CI (`reusable-server.yml`) | Release (`native-it` job) |
|---|---|---|
| **Runtime** | JAR (`docker/Dockerfile.jvm`) | Native binary (`docker/Dockerfile`), on both architectures |
| **Trigger** | PRs and pushes to `main` that touch the server | Every release tag |
| **Catches** | Logic and API bugs, fast | Missing hints and other AOT failures |

A feature can pass on the JVM and still fail in native: a class that isn't registered for reflection simply isn't there at runtime.

## CI/CD Pipelines

### CI Workflow

Each runs on PRs and on pushes to `main` that touch its paths:

| Workflow | Paths | Does |
|---|---|---|
| `ci-server.yml` | `server/`, `docs/openapi.yml`, `docs/architecture/` | Format check, hint script test, unit tests, OpenAPI drift, integration tests on the JVM image, architecture and diagram tests |
| `ci-client.yml` | `client/` | Lint, tests with coverage thresholds, build |
| `ci-docker.yml` | `docker/` | Builds the production image around an empty file instead of the binary, and tests the entrypoint |

### Release Workflow

`release.yml` runs when a version tag such as `v1.0.0` is pushed:

1. **server-check, client-check, docker-check:** the same checks as CI.
2. **native-hints:** records the hints from the tagged code, in parallel with the checks. `native-hints.yml` can also be started by hand; run it on `main` before tagging to find a failing recording early.
3. **build-binary** *(amd64, arm64)*: compiles the native executable from the client artifact and the recorded hints.
4. **native-it** *(amd64, arm64)*: builds the production image and runs every integration test against it. A failure stops the release.
5. **push-image** *(amd64, arm64)*: pushes each architecture's image to GHCR.
6. **manifest:** combines them under the version tag, and `latest` for stable releases, and creates the GitHub Release with the binaries and their hints attached.

The image is published as `ghcr.io/room-elephant/porthole`.
