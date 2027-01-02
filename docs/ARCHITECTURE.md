# Architecture

[← Back to README](../README.md)

Porthole is one application: a Spring Boot server that also serves the React client, shipped as a native binary in one Docker image. The server keeps Docker's state in memory and answers every read from it; the client makes one read and does all filtering.

- [Views](#views): C4 and package diagrams
- [Tech stack](#tech-stack)
- [Server](#server): packages and what each slice does
- [Client](#client)
- [API endpoints](#api-endpoints)
- [Build process](#build-process) and [native image hints](#native-image-hints)
- [Docker runtime design](#docker-runtime-design)
- [CI/CD pipelines](#cicd-pipelines)

```
.
├── client/     # React frontend
├── server/     # Spring Boot backend
├── docker/     # Images and entrypoint
├── lab/        # Fake Docker hosts to run a branch against (`make lab`)
└── docs/       # Documentation; architecture/ holds the diagrams and their sources
```

## Views

The views follow the [C4 model](https://c4model.com/diagrams) and are generated from sources in [`architecture/`](architecture/README.md), which says how to edit them. Tests check the server components and package views against the code, with `make -C server arch` and in CI.

### System context

![C4 system context diagram for Porthole](architecture/generated/c4views/C1-Context.svg)

The owner opens Porthole to find their containers and opens each container's page directly, on a published port or through a reverse proxy; Porthole never proxies that traffic. Porthole reads every configured Docker host, asks Docker Hub and GHCR for newer tags, looks for their release notes on GitHub, and points the browser at icons on jsDelivr.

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

Adapters point at their slice's root, and no root depends on its own adapters. `versions.registry` is the exception, with its cycles drawn as red two-headed lines: its providers implement and use the root's types, and the root constructs them. `ArchitectureTest` forbids cycles only between slices.

### Code City

![Code City of Porthole's Java code](architecture/generated/codecity.jpg)

The Java code as a city, drawn by [code-city](https://github.com/victorrentea/code-city). Each class is a building and each package a district. The footprint is lines of code, the height is cognitive complexity, and the darkest red buildings depend on the most other classes.

The picture is a snapshot, refreshed by [`codecity.sh`](architecture/codecity.sh) in PRs that change Java. The script also writes an interactive version to `.codecity/out/codecity.html`.

## Tech Stack

| | |
|---|---|
| **Server** | Spring Boot 4 on Java 25 with virtual threads, [docker-java](https://github.com/docker-java/docker-java) with `ZeroDepDockerHttpClient`, Caffeine caches, Maven |
| **Client** | React 19, Vite, React Query, axios, plain CSS with variables, Vitest and React Testing Library |
| **Shipped as** | A GraalVM native executable on Debian slim, for `amd64` and `arm64` |

## Server

### Server Package Layout

`server/src/main/java/com/roomelephant/porthole/` is split into feature slices. Each slice keeps its model, services and ports in its root package, its adapters in subpackages, and its own `@ConfigurationProperties` and `@Configuration`.

| Package | Holds | Subpackages |
|---|---|---|
| `fleet/` | The Docker sources and their containers | `docker/`: Docker calls and events. `web/`: `/api/sources`. |
| `endpoints/` | Finding URLs and choosing the automatic one | |
| `versions/` | Version checks and what counts as an update | `registry/`: Docker Hub and GHCR clients. `github/`: release page lookups. `web/`: `/api/version-checks`. |
| `entries/` | What users save: container settings, links and icons | `store/`: `state.json`. `icons/`: uploaded files. `web/`: `/api/icons`. |
| `dashboard/` | The dashboard built from the other slices, default names and icons, and its revision | `web/`: `/api/dashboard`, `/api/events` and `/api/entries`. |
| `shared/` | Small rules several slices use, such as URL and image name parsing | `web/`: the global exception handler. |
| `nativehints/` | [Native image hints](#native-image-hints) registered by hand | |

### Dependency boundaries

```text
dashboard ──→ fleet, endpoints, versions, entries
endpoints ──→ fleet
versions  ──→ fleet
entries   ──→ fleet
fleet     ──→ (no slice)
every slice may use shared; shared and nativehints use no slice
```

These are the dependencies allowed. The [server components view](#server-components) draws the ones the code has. `ArchitectureTest` checks these rules against production bytecode with ArchUnit:

- Slices have no cycles, and nothing depends on `dashboard`.
- `dashboard` reaches other slices only through their root packages.
- A slice's root package never imports its own adapter subpackages (`docker`, `github`, `registry`, `store`, `icons`, `web`), nor Docker SDK, servlet, `java.net.http` or Spring web and HTTP types. Ports keep SDK objects and client handles out of slice roots.
- A `web` package never imports another slice's adapters.

### Fleet

The `fleet` slice keeps every source's state in memory. `Fleet` owns one `SourceMonitor` per configured source.

- **Listing:** a monitor lists containers on start, every `porthole.docker.poll-interval` (default `30s`), and about 500 ms after any container event from Docker's event stream; a burst of events causes one listing.
- **Polls:** polls for one source never overlap, and each listing is bounded by the source's connection timeout plus response timeout.
- **Ports:** Docker lists published ports only while a container runs. For one that is created, restarting or stopped, `ConfiguredPorts` inspects it once and uses the ports in its `HostConfig.PortBindings`, so its endpoints stay while it is down. Both sources give a `PublishedPort`, the host port with the container port behind it. Only TCP ports are kept, because a browser can't open the others. `ConfiguredPorts` also leaves out bindings without one fixed host port, and those of `host`, `none` and `container:` network modes, which Docker keeps but never publishes. Inspections of one listing share at most 2 seconds, and never more than half of what the listing left of the response timeout. One that fails or runs late leaves the container without ports until a later listing tries again, after the containers that have waited longer, and never fails the listing.
- **Events:** events only signal a fresh listing and are never applied as changes. When the stream fails or is blocked, the monitor reconnects with backoff from 1 to 30 seconds, and polling continues.
- **Retention:** a failed listing keeps the source's last good containers until `porthole.docker.snapshot-retention` (default `24h`) has passed since its last success.
- **Startup:** before its first listing a source is `DOWN` with "Waiting for first check".

`SnapshotListener` beans are told about each snapshot whose content changed. `GET /api/sources` exposes the same state and always returns 200.

A source whose latest listing succeeded is `UP`, even when the list is empty. Transport failures and deadlines are `DOWN`; other errors are `ERROR`. Causes stay in the server's logs, which also have one INFO line each time a source connects or recovers.

### Endpoints

The `endpoints` slice turns a container's labels and published ports into `Candidate(id, source, url, kind)` values. `EndpointProvider` is sealed: `TraefikEndpointProvider` produces `ROUTED` candidates from router rules, and `PublishedPortEndpointProvider` produces `DIRECT` ones from published ports and the source's configured published host. The container port decides the [scheme](USING_PORTHOLE.md#published-ports), without connecting to it. That is a guess, so the candidate also carries its host, port and suggested scheme, from which its URL can be built with the other one. Its ID holds only the host port, so a saved choice doesn't depend on the scheme. Request hostnames and forwarded headers never affect them. A new provider must be a final `@Component` added to the `permits` clause.

`EndpointSelection.automatic` picks what opens when nothing is saved. It considers `ROUTED` candidates if there are any, otherwise `DIRECT` ones, and selects the only one, else the only one at the root path, else none. The dashboard then applies the saved choice, the `endpoint` field of the container's entry:

- **`{"id": candidate}`** selects that candidate while it exists. While it doesn't, automatic selection applies and the file keeps the choice. Only the ID is stored, never a resolved URL.
- **`{"id": candidate, "scheme": scheme}`** also opens a published port with `http` or `https` instead of the suggested scheme, which the response still reports as `suggestedScheme`. It is rejected for other candidates.
- **`{"url": url}`** adds a selected `custom` endpoint.
- **`"none"`** deselects everything and makes `hasWebUi` false.

At most one endpoint is `selected`. `hasWebUi` is true when there are endpoints and the choice isn't `"none"`, so an ambiguous container is still a tile, one that opens its settings.

### Versions

`VersionTracker` is a `SnapshotListener`, so it never lists containers itself.

- **When it checks:** new containers, and containers whose image ID changed, as soon as an `UP` snapshot shows them. After that, every container of a source is checked once per `porthole.versions.refresh-interval` (default `1h`), counted from startup, whenever its last check was. A round doesn't wait for its checks, and doesn't start a check that is still running again.
- **Workers:** four shared workers inspect containers and images through the owning source's Docker client.
- **Keys and pruning:** results and in-flight work use `(sourceId, containerId)`. Only an `UP` snapshot prunes that source's missing containers.
- **Never blocking:** results stay cached while refreshing, and the dashboard only reads the cache. Registry HTTP and Docker inspection never run on a request.

`POST /api/version-checks` returns 202 and checks every source, ignoring the interval, after clearing the cached tag lists and shared lookups. A request while a check runs does nothing. The dashboard's `versionChecks` reports `running` until every source's checks finish, then `lastCompletedAt`.

What counts as an update, as users see it, is in [Version Checks](USING_PORTHOLE.md#what-counts-as-an-update). In the code:

- **Installed version:** the image's `<IMAGE>_VERSION` variable comes first because containers often have others, such as `GOSU_VERSION`, that aren't the application's. All variables are scanned before falling back to `VERSION`, then labels, then the tag. A build of a more precise version than the tag gives that version without the build: `nginx:1.25` labelled `1.25.3-r1` shows `1.25.3`.
- **Two independent checks:** `TagUpdates` picks the newest version within the major one and the newest major version among the tags like the installed one, which `TagShape` splits into a version and the text around it. `UpdatePolicy` compares manifests. Either can establish an update, and neither failing affects the other. Each keeps its last successful facts while the image reference and installed image ID stay the same, so a failed refresh keeps the previous result and a successful negative clears an earlier positive.
- **Manifests:** equal digests mean unchanged. Different ones mean changed only if they use the same algorithm and the registry confirms that both are of the same level, index or image; otherwise the result is inconclusive and nothing is shown. When a tag's index changed and no newer tag explains the update, `VersionResolver` looks for the image that the container runs (`ImageManifestDescriptor` in Docker's answer) in the new index: if it is there, nothing changed for the container. Docker only names that image with the containerd image store. Otherwise the old and new index must hold the same images for the installed image's OS and architecture, and its variant when Docker gives one. If an index can't be read, or the installed image is itself a whole index, the change counts.
- **Renumbered projects:** when a plain version has another tag with a higher version numbered differently, `VersionResolver` also reads what `latest` states, since the tag alone may be from an abandoned scheme. Other containers cost no such request. A `latest` that is missing or states no version is an answer; a failed read keeps the previous one, or leaves the result unchecked.
- **Update kinds:** `VersionObservation` lists at most one update within the major version, then at most one `NEW_MAJOR_VERSION`. A changed image takes the first place when no tag offers a newer version. `UpdatePolicy.kind` says what it is by the versions that both images declare: `NEWER_VERSION` or `NEW_MAJOR_VERSION` for a higher number, `REBUILT` for the same version, and `CHANGED` otherwise. `DeclaredVersion` holds what an image's own config states. What the container adds, and the tag, don't count.

### Container Registries

`versions` owns the `RegistryOperations` port and every decision above; `versions/registry` only supplies facts. `RegistryOperationsAdapter` picks the `RegistryClient` for the image's registry: `DockerHubClient`, which also reads `lscr.io/linuxserver/` images, or `GhcrClient`. Both use the shared Distribution protocol client.

- **Eligibility:** an image needs a repo digest from the same repository on its own Docker source. Digest pins, local images and other registries supply no evidence. URL overrides change where requests go, never the image's identity.
- **Tokens:** `BearerTokenClient` keeps anonymous pull tokens per repository until they expire, and refreshes once after a 401.
- **Tag lists:** read from `/v2/<repository>/tags/list`, 1000 tags a page. `TagPagination` follows `Link` headers on the same URL, for at most 100 pages and one read timeout in total. An incomplete list counts as a failure, never as a partial answer. The hub.docker.com API isn't used because it refuses anonymous clients after 1000 tags.
- **New images:** read when the digest changed and no tag offers a newer version within the major one, when `latest` has to say what the newest version is, or to find an update's [release](#release-links). `DistributionClient` GETs the manifest, the index entry for the installed image's OS and architecture (not the ARM variant), and the config blob. To tell whether a changed index matters to the host, the installed image's old index is read too, unless Docker names the exact image. It follows one redirect, without the token when the host differs.
- **Caching:** complete tag lists are cached for `porthole.registry.cache.ttl` (default `5m`), by registry and repository. That is much shorter than the refresh interval, so that a round doesn't reuse a list from the round before and miss a new release. Failed lookups and manifest reads are shared for one minute, so replicas checked together cost one request. What a digest names, new images and both indexes alike, is kept until evicted, because its content never changes and manifest GETs count towards Docker Hub's anonymous pull limit.
- **Failures:** `RegistryRequests` logs each one at WARN with the image and the reason, except a 404, which counts as a missing tag or repository.

### Release Links

When a check finds an update, `ReleaseLinks` makes the link that the dashboard returns with each update. `SourceRepositories` gives it the GitHub repository, from the first of these that has one:

1. **An `org.opencontainers.image.source` label set on the container,** which is one that differs from the image's.
2. **[`releases.yml`](../server/src/main/resources/releases.yml),** the built-in list for popular images without a usable label. It matches the registry and the whole repository name, because someone else's `nginx` may be another project. An entry can give the prefix of the project's release tags, such as `release-`.
3. **The image's own label.** It comes after the list because an image can inherit it from its base image, which can't be told apart.

A label is free text, so only a plain `https://github.com/<owner>/<repo>` counts, and the link is built from its owner and repository. Then it looks for the page:

- **Which page:** `versions/github` asks whether each likely tag has a release, through the `ReleasePages` port. The first one found is linked; otherwise the list of releases is.
- **Full versions:** some projects tag releases more exactly than the version found, such as LinuxServer.io's `4.1.5-r0-ls378` or `v22.2.0` for `22.2`. When the version alone leads to no release, `VersionResolver` reads the new image from the registry and tries its `org.opencontainers.image.version` label as written, then the version it declares, which may come from a variable such as `NODE_VERSION`. It ignores one that disagrees with the version or the tag, or that no tag in the repository confirms, since it may be the base image's, and one that didn't change in a rebuild. The highest `-ls` number in the tag list isn't used, because it isn't always the current build.
- **How it asks:** first a `HEAD` request to GitHub's website, because its API allows anonymous clients only 60 requests an hour. The website has a page for every tag, so the API then confirms that the tag has a release. Both follow redirects, since GitHub redirects every page of a renamed repository, even those that don't exist.
- **Caching:** a release that was found is kept until evicted. A tag without a release is kept for 50 minutes, even when versions are checked by hand, because learning it costs an API request. Any other answer is shared for one minute. All but the first are asked for again at the next hourly check, because a release is often published after its image.
- **Failures:** logged at WARN. When GitHub can't be reached, or says that its limit is reached (403 or 429), no lookup asks again for a minute, but releases found before are still linked. When the registry doesn't say which image the update is, the link that an earlier check found for the same version is kept.

### Entries

An entry is what the user saved about one tile: a container, identified by `container:<sourceId>:<containerName>`, or a link, identified by `link:<32 hex>`. The `entries` slice owns the model (`EntryRef`, `EntryRecord`, `Icon`, `EndpointChoice`), keeps every record in an immutable in-memory `EntryState`, and is the only writer of the [data directory](USING_PORTHOLE.md#data-directory). Source IDs and Docker names can't contain `:`, so IDs parse unambiguously; a malformed ID names no entry and is a 404.

- **A container's record** holds overrides of what discovery supplies (`name`, `icon` and `endpoint`), whether the user hid it (`hidden`) or marked it as a favorite (`favorite`), and which updates show its badge (`updateBadge`: `all` unless changed, `minor` or `none`). A record with nothing left is removed.
- **A link's record** holds its own `name`, a `{url}` endpoint, and optionally an `icon`, a `stack` and `favorite`.

`PATCH /api/entries/{id}` is a JSON Merge Patch: a missing field keeps its value and `null` removes it.

- On a container, `null` restores the discovered value. On a link's name or URL it is a 400.
- `stack` on a container is a 400, because its stack comes from Docker Compose. `hidden` and `updateBadge` on a link are a 400 too.
- A container can be patched while it isn't running, as long as its source is configured.
- Links are deleted with `DELETE`; containers can't be.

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
  "sources": [{ "id": "walter", "name": "Walter", "status": "UP", "error": null, "lastSuccessAt": "2026-11-08T10:00:00Z" }],
  "entries": [{
    "id": "container:walter:smh-sonarr-1", "kind": "container", "name": "sonarr", "stack": "smh",
    "icon": { "url": "https://cdn.jsdelivr.net/.../sonarr.webp", "choice": null },
    "endpoints": [{ "id": "traefik:https://sonarr.example/", "source": "traefik", "url": "https://sonarr.example/", "selected": true, "suggestedScheme": null }],
    "hasWebUi": true, "hidden": false, "favorite": false,
    "container": { "sourceId": "walter", "name": "smh-sonarr-1", "defaultName": "sonarr", "image": "linuxserver/sonarr:4",
      "state": "running", "status": "Up 2 hours", "self": false, "version": null,
      "updateBadge": "all" }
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

At DEBUG, `DashboardChanges` logs each revision with its cause, for example `Dashboard revision 1762596000042: lab-a: restarting state running → restarting` or `entry container:walter:app saved: …`. `make lab` turns it on; elsewhere set `LOGGING_LEVEL_COM_ROOMELEPHANT_PORTHOLE_DASHBOARD=DEBUG`.

## Client

**Reading.** `useDashboard` keeps one React Query entry, `['dashboard']`. `splitDashboard` turns the response into container and link views, `isShown` applies the toggles and hiding, and `buildSections` applies the host filter, the search and the grouping, and moves favorites into a section of their own. A section's and a group's counts include the favorites that moved out of it. `bestMatch` picks the tile that Enter opens from the search. `App` renders the sections.

**Staying current.** `useDashboardEvents` refetches when an event's revision differs from the cached one, which also covers reconnecting after a restart. If the browser gives up on the stream, it is reopened after 30 seconds. The dashboard is also polled every 5 minutes, so a lost stream only delays changes.

**Saving.** Each container setting, and a link's `favorite`, is a `PATCH` through `useInventorySave`. It cancels dashboard reads already under way, so an older answer can't undo the save, and then holds the save open until a new read confirms it. A second save of the same setting is ignored meanwhile. If the write works but that read fails, the settings say so and the write is never repeated. A link's other edits save through `useLinks` in the same spirit, in order, each with only the fields that changed.

**Dialogs** belong to `App`, not to tiles, because a save can move a tile to another group or to Favorites, turn it into a chip or hide it. Once opened, a container's or link's dialog stays mounted (`ContainerSettingsHost`, `LinkSettingsHost`), so a save and its error outlive closing it, and `useSettingsFocus` returns focus to the container or link wherever it went. The Add link form holds an uploaded icon until the link exists, then saves it as a second request. If that fails the link stays, and its settings open with an alert.

**External** exists only in the client: it isn't in `sources`, and it appears when there is at least one link. Its filter value `_external` can't clash with a source ID, which can't start with `_`.

**Browser storage** holds only display preferences: the theme, the grouping and the two **Show…** toggles, under the `porthole_` keys in `constants.js`. The one exception is `porthole_sessionReload` in `sessionStorage`, which stops an expired login from reloading the page more than once.

**Expired logins.** Behind a proxy that requires a login, an expired session answers background requests with a redirect to the login page, which they can't follow. When the stream or an API call fails, `utils/session.js` checks `/api/dashboard` for a redirect and, if it finds one, reloads the page once so that the proxy can log the user in again. A hidden tab reloads when it is next shown.

**Third parties.** Icons and the icon library come from jsDelivr, and fonts from Google Fonts.

## API Endpoints

The generated [OpenAPI specification](openapi.yml) has the parameters and schemas.

| Endpoint                                | Method | Description                                                                                 |
|-----------------------------------------|--------|---------------------------------------------------------------------------------------------|
| `/api/dashboard`                        | GET    | Every source's state and every entry, unfiltered, with the revision and version-check state; always 200 |
| `/api/events`                           | GET    | Server-sent `changed` events carrying `{"revision":N}`; 503 beyond 100 open streams          |
| `/api/entries`                          | POST   | Adds a link from `{name, url, stack?, icon?}`; 201 with the resolved entry, 507 at 500 links |
| `/api/entries/{id}`                     | PATCH  | JSON Merge Patch of `name`, `icon`, `endpoint`, `stack`, `hidden`, `favorite` and `updateBadge`; 200 with the resolved entry, 204 for a container no source lists |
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

See the [server README](../server/README.md#native-image-hints) for how to record them.

## Docker Runtime Design

The production image, `docker/Dockerfile`, wraps a native binary built beforehand. It is based on `debian:bookworm-slim` because the binary is linked against glibc, which Alpine doesn't have. Its `HEALTHCHECK` calls `/actuator/health/liveness`, which reports only on Porthole, so an unreachable Docker host never makes the container unhealthy.

Porthole's defaults are in the JAR's `application.yml`, [with one exception](../server/README.md#configuration-defaults), and users change them with environment variables. Spring Boot also reads a file mounted at `/app/config/application.yml`, but the user docs leave that out on purpose: a copied file keeps old defaults after an upgrade.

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

## CI/CD Pipelines

### CI Workflow

`ci.yml` runs on every PR and on every push to `main`. Its jobs run in parallel, except where one needs another:

| Job | Runs | Does |
|---|---|---|
| `client` | Always | Lint, tests with coverage thresholds, build |
| `server` | Always | Format check, hint script test, unit tests with coverage gates, OpenAPI drift, architecture and diagram tests |
| `integration` | After `server`, when `server/` or a file that goes into the JVM image changed, such as `docker/Dockerfile.jvm` or the entrypoint | Integration tests on the JVM image |
| `docker` | When `docker/` changed | Builds the production image around an empty file instead of the binary, and tests the entrypoint |
| `sonar` | After `client` and `server` | A [SonarQube Cloud](https://sonarcloud.io/project/overview?id=Room-Elephant_porthole) scan with their coverage. Skipped for PRs from forks and Dependabot, which don't get `SONAR_TOKEN`. |
| `passed` | Last | Fails if any other job failed. Skipped jobs are fine. |

The `changes` job runs first and decides whether `integration` and `docker` run. Changing `ci.yml` runs both, and changing either one's own workflow file runs that one.

### Release Workflow

`release.yml` runs when a version tag such as `v1.0.0` is pushed:

1. **server-check, client-check, docker-check:** the same checks as CI, without its integration tests on the JVM image.
2. **native-hints:** records the hints from the tagged code, in parallel with the checks. It does so by running the integration tests on the JVM image, and a failing test stops the release here. Those marked `@NoNewHints` are left out and first run in `native-it`. `native-hints.yml` can also be started by hand; run it on `main` before tagging to find a failing recording early.
3. **build-binary** *(amd64, arm64)*: compiles the native executable from the client artifact and the recorded hints.
4. **native-it** *(amd64, arm64)*: builds the production image and runs every integration test against it. CI runs the same tests on the JVM, which can't catch a class missing from the [native hints](#native-image-hints). A failure stops the release.
5. **push-image** *(amd64, arm64)*: pushes each architecture's image to GHCR.
6. **manifest:** combines them under the version tag, and `latest` for stable releases, and creates the GitHub Release with the binaries and their hints attached.

The image is published as `ghcr.io/room-elephant/porthole`.
