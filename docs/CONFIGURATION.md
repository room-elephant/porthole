# Configuration

[← Back to README](../README.md)

## Docker Connections

Porthole connects to every entry in `porthole.docker.connections` and groups their
containers by host, then Docker Compose project. The default is one source named
`Local` using `unix:///var/run/docker.sock`.

Mount an application configuration with a connection list to use several sources:

```yaml
porthole:
  docker:
    connections:
      - id: walker
        name: Walker
        host: unix:///var/run/docker.sock
        published-host: docker.example.com
        connection-timeout: 5s
        response-timeout: 60s
      - id: mike
        name: Mike
        host: unix:///remote/mike.sock
        published-host: docker2.example.com
        connection-timeout: 5s
        response-timeout: 60s
```

The second socket is an example of an endpoint already made available to the
Porthole process. Porthole does not create remote connections through SSH itself;
provision remote access separately when deploying. Unix socket paths must exist
inside the Porthole container and be accessible to its runtime user. The existing
entrypoint only adjusts group membership for `/var/run/docker.sock`; permissions
for other mounted sockets must be provisioned externally.

A configured list replaces the packaged default. IDs must be unique and match
`[a-z0-9][a-z0-9_-]*`; names must be nonblank. IDs identify sources in the API,
version caches, and container preferences, so keep them stable when renaming hosts.
Changing a source ID creates a new preference scope. Entries support absolute
`unix:///path/to/socket` and `tcp://hostname:port` URIs through the existing Docker
transport; `ssh://` is not a supported application URI. This feature adds no
per-source TLS certificate or credential settings.

Each entry defaults to a `5s` connection timeout and `60s` response timeout, even
when omitted from an external list. Timeouts must be positive. Their sum bounds
one container listing for that source; a listing that takes longer marks the source
`DOWN` with "Docker request timed out". Each entry can set `published-host` to the hostname/IP clients should
use for direct port links. It must omit scheme, port, and path. When omitted,
it defaults to `127.0.0.1` for that connection. Traefik-discovered URLs retain their own hosts.

Restart Porthole after changing connections. An unavailable source does not stop
the application from starting: its host section reports the failure and Porthole
keeps retrying in the background. Empty lists and invalid entries fail
startup, rather than silently falling back to the local daemon.

### Source Monitoring

Porthole watches every source in the background and answers dashboard requests
from memory, so a slow or unreachable host never delays the page. Each source is
listed every `poll-interval`, and again within about half a second when Docker
reports a container starting, stopping or changing. Hosts that block Docker's
event stream (some socket proxies do) are still listed every `poll-interval`.

When a listing fails, the source is reported as `DOWN` or `ERROR` with the time of
its last successful listing, and its last known containers stay on the dashboard
until `snapshot-retention` has passed since then. Right after startup, before its
first listing finishes, a source is `DOWN` with "Waiting for first check".

| Property | Environment variable | Default |
| --- | --- | --- |
| `porthole.docker.poll-interval` | `PORTHOLE_DOCKER_POLLINTERVAL` | `30s` |
| `porthole.docker.snapshot-retention` | `PORTHOLE_DOCKER_SNAPSHOTRETENTION` | `24h` |

`GET /api/sources` returns each source's `id`, `name`, `status`, `error` and
`lastSuccessAt`, always with status 200. Use it to watch Docker hosts from an
uptime tool. Porthole's own health endpoints (`/actuator/health`, and
`/actuator/health/liveness` used by the image's `HEALTHCHECK`) report only whether
Porthole is running, so an unreachable Docker host never marks the Porthole
container unhealthy.

### Environment Variables

Configure connections with indexed environment variables:

| Variable | Description |
| --- | --- |
| `PORTHOLE_DOCKER_CONNECTIONS_0_ID` | Required unique source ID |
| `PORTHOLE_DOCKER_CONNECTIONS_0_NAME` | Required display name |
| `PORTHOLE_DOCKER_CONNECTIONS_0_HOST` | Required Docker socket or TCP URI |
| `PORTHOLE_DOCKER_CONNECTIONS_0_PUBLISHEDHOST` | Hostname or IP for published-port links; defaults to `127.0.0.1` |
| `PORTHOLE_DOCKER_CONNECTIONS_0_CONNECTIONTIMEOUT` | Connection timeout; defaults to `5s` |
| `PORTHOLE_DOCKER_CONNECTIONS_0_RESPONSETIMEOUT` | Response timeout; defaults to `60s` |

Additional entries use indexes `1`, `2`, and so on. Supply every entry's required
fields; higher-priority lists replace lower-priority defaults. Each entry may set
`published-host`; omitted values default to `127.0.0.1`. Unknown YAML properties under
`porthole.docker` are rejected by strict binding.

To set the address for published-port links, provide a complete connection:

```bash
docker run -d \
  -p 9753:9753 \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -e PORTHOLE_DOCKER_CONNECTIONS_0_ID=local \
  -e PORTHOLE_DOCKER_CONNECTIONS_0_NAME=Local \
  -e PORTHOLE_DOCKER_CONNECTIONS_0_HOST=unix:///var/run/docker.sock \
  -e PORTHOLE_DOCKER_CONNECTIONS_0_PUBLISHEDHOST=docker.example.com \
  --name porthole \
  ghcr.io/room-elephant/porthole:latest
```

Replace `docker.example.com` with your Docker host's IP address or hostname. Environment
variables replace the connection list, so `ID`, `NAME`, and `HOST` must accompany
`PUBLISHEDHOST`. Setting `PUBLISHEDHOST` alone prevents startup.

Shared endpoint choices and browser update-warning preferences are scoped by source ID
and container name.

### Porthole's Own Container

`GET /api/dashboard` marks the container Porthole runs in with `"self": true`, and shows it with Porthole's logo unless you chose another icon.
At startup Porthole resolves its own container ID, first hit wins: the
`porthole.self-container-id` property, a full ID from `/proc/self/mountinfo`, a
full ID from `/proc/self/cgroup`, then `HOSTNAME` when it is 12 to 64 lowercase
hex characters. The resolved ID is logged at startup.

A full 64-character ID matches on any source, including a `tcp://` socket proxy.
A shorter ID, such as Docker's default hostname, matches as a prefix only on
`unix://` sources.

Set `PORTHOLE_SELFCONTAINERID` only when detection fails: typically the container
hostname is overridden (`hostname:` in Compose) and `/proc` does not expose the
container ID. Use the full ID when Porthole reaches its own daemon over `tcp://`.

## Configuration Files

Application settings share the `porthole` namespace: `porthole.docker`, `porthole.versions`, `porthole.dashboard`, `porthole.registry`, and `porthole.self-container-id`. Spring's `server`, `spring`, and `management` settings keep their standard namespaces.

For compound property names, Spring's canonical environment form removes hyphens: for example, `porthole.registry.cache.version-max-size` becomes `PORTHOLE_REGISTRY_CACHE_VERSIONMAXSIZE`.

The Docker image includes template configuration files in `/app/config/`:

| File              | Purpose                                                                 |
|-------------------|-------------------------------------------------------------------------|
| `application.yml` | Main application settings (Docker connections, registry timeouts, icon CDN)    |
| `icons.yml`       | Custom icon mappings                                                    |

You can mount your own files to override these templates. You can either mount the entire directory or individual files:

```bash
# Mount the entire config directory
docker run -d -p 9753:9753 \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v $(pwd)/config:/app/config \
  --name porthole porthole

# OR mount individual files
docker run -d -p 9753:9753 \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v $(pwd)/my-icons.yml:/app/config/icons.yml \
  --name porthole porthole
```

### Background Version Checks

Version checks start asynchronously when Porthole is ready and run for all containers, including stopped containers and those without endpoints. Results are held in memory and included in `GET /api/dashboard` as each container's nullable `version` object. Requests read cached results immediately; they do not wait for version inspection or registry HTTP calls. A newly discovered container queues a background check if it has no cached result.

```yaml
porthole:
  versions:
    refresh-interval: 1h
```

Set `PORTHOLE_VERSIONS_REFRESHINTERVAL` to override the interval through the environment. It must be positive. The interval is the delay after a completed background inventory refresh, with one immediate refresh at startup. Up to four containers are checked concurrently, and duplicate checks for the same container are coalesced.

Before a successful check, `version` is `null`. Completed results contain `currentVersion`, `latestVersion`, and `update`: `NEWER_VERSION`, `REBUILT` (same version, new image), `CHANGED` (new image whose version is unknown, lower or not comparable), or `null` without an update. Either version string may be null when metadata is unavailable, and `latestVersion` is null for `REBUILT` and `CHANGED`. During refreshes, prior results remain visible. Each successful registry evidence channel is retained independently during failures, so cached information may be stale. A successful negative observation clears a previous positive in that channel. Evidence is discarded when the configured image reference or installed image ID changes, or matching repository provenance is lost; Docker inspection failures retain the previous result. Failed first checks retry no sooner than the configured interval. Version results are keyed by `(sourceId, containerId)`, so the same image or container ID on different hosts retains independent installed-version and update results. Docker container and image inspection uses the owning source. Registry release catalogues remain shared by normalized registry/repository. Each source scans independently; a failed source scan keeps its cached results and cannot prune another source. Deleted containers are removed from that source’s cache after its successful inventory scan; restarting Porthole clears the cache.

The dashboard shows new results as they arrive: each changed result signals open browsers through `GET /api/events`. Its per-container notification preference controls warning visibility; it does not stop server-side checks.

### Registry Configuration

Porthole checks public images on Docker Hub and GitHub Container Registry (GHCR). Docker Hub accepts familiar names such as `nginx` and explicit `docker.io` references; GHCR requires `ghcr.io/<owner>/<image>`, including nested image paths. `lscr.io/linuxserver/<image>` references are checked on Docker Hub, where LinuxServer.io publishes the same images. Other registries, local image IDs, digest-pinned images, and locally retagged images without matching repository provenance are skipped. Private packages and GitHub source repository/release tags are not supported. No GitHub login or token configuration is required for public GHCR images. Registry URL overrides change the transport destination, not the image registry identity. You can configure timeouts and cache settings:

| Property                          | Default | Description                           |
|-----------------------------------|---------|---------------------------------------|
| `PORTHOLE_REGISTRY_TIMEOUT_CONNECT`        | `5s`    | Connection timeout for registry APIs |
| `PORTHOLE_REGISTRY_TIMEOUT_READ`           | `10s`   | Read timeout for registry APIs       |
| `PORTHOLE_REGISTRY_CACHE_TTL`              | `1h`    | TTL for complete registry tag catalogues |
| `PORTHOLE_REGISTRY_CACHE_VERSIONMAXSIZE` | `100` | Maximum cached registry tag catalogues   |

The container refresh interval and `PORTHOLE_REGISTRY_CACHE_TTL` control separate layers. A refresh can reuse a registry catalogue while its TTL has not elapsed; lower the TTL as well if you need fresher catalogue results more often. Container results themselves do not expire on this TTL.

Docker Hub and GHCR have independent transport settings, useful with a trusted transport proxy:

| Property | Default |
|---|---|
| `PORTHOLE_REGISTRY_DOCKERHUB_REGISTRYURL` | `https://registry-1.docker.io/v2/` |
| `PORTHOLE_REGISTRY_DOCKERHUB_AUTHURL` | `https://auth.docker.io/token?service=registry.docker.io&scope=repository:` |
| `PORTHOLE_REGISTRY_GHCR_REGISTRYURL` | `https://ghcr.io/v2/` |
| `PORTHOLE_REGISTRY_GHCR_AUTHURL` | `https://ghcr.io/token?service=ghcr.io&scope=repository:` |

In YAML, Docker Hub settings live under `porthole.registry.dockerhub` with `registry-url` and `auth-url`, matching GHCR's `porthole.registry.ghcr` naming.

The registry base ends in `/`; the auth prefix ends in `repository:` and receives the repository name plus `:pull`. Overrides must preserve these API shapes. Both providers use anonymous pull tokens whose lifetime follows the authentication response, independently of catalogue caching. An authenticated registry request returning `401` triggers one token refresh and retry. Porthole does not read Docker credentials. Complete tag catalogues, including empty ones, are cached by normalized registry and repository. A failed catalogue lookup and manifest reads are shared for one minute, so containers on the same image checked together make one registry request; after that they are read again. **Check versions now** clears both. Inaccessible packages, denied requests, rate limits, and incomplete responses supply unavailable evidence, and each is logged as a warning naming the image and the reason, such as `Could not read tags of docker.io/library/nginx: Registry responded 429`. Catalogue and manifest checks run independently; positive evidence from either can establish an update. See [GitHub's Container registry documentation](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry).

Numeric release checks accept tags with at least two dot-separated integer components, optionally prefixed by `v` (for example, `1.2`, `v1.2.3`). Components are compared numerically without integer overflow; missing trailing components count as zero. Suffixes such as `-alpine`, prereleases, and single-number tags are excluded. Only tags numbered like the configured one are considered: they have the same number of components, and tags that start with a year, such as `2021.11.18`, count only when the configured tag does too. The configured `4.0.5` is therefore compared with `4.1.5` but not with `5.14`, and a project that changes how it numbers releases needs its tag changed by hand once. When the configured tag is not numeric, the number that starts the installed version takes its place. Within those tags the highest across all major versions is considered; there is no major-version pinning policy. A warning requires a strictly newer comparable version, and this release check only applies when the configured image tag is numeric.

The installed version comes from the image's `<IMAGE>_VERSION` or `VERSION` environment variable, then its `org.opencontainers.image.version` or `version` label, then its tag. When the tag is numeric, a variable or label counts only if it is the same version or a more precise one, such as `1.25.3` for `nginx:1.25`, because images inherit this metadata from their base image.

Both providers list tags through the registry API (`<registry-url><repository>/tags/list`) and follow its `Link` headers on the same catalogue URL, with a fixed limit of 100 pages. Docker Hub pages hold up to 1000 tags and GHCR pages up to 100. Docker Hub is not read through the hub.docker.com website API, which refuses anonymous clients after 1000 tags. `PORTHOLE_REGISTRY_TIMEOUT_READ` also supplies the total enumeration budget, checked between responses; an individual in-flight request still uses its configured HTTP timeout. Failed, unsafe, cyclic, or incomplete enumeration supplies unavailable catalogue evidence rather than publishing a partial maximum; it does not prevent the independent manifest check. The enumeration budget is not a hard deadline for the entire check: authentication and manifest requests use their individual timeouts.

Mutable tag changes are checked independently of numeric releases. Digests must belong to the same repository, use the same hash algorithm, and represent the same manifest level (image manifest or multi-platform index). Missing or incompatible metadata is internally inconclusive; index-versus-platform-image differences alone never trigger a warning. The current comparison concerns repository manifests: another platform changing can change a multi-platform index, and removal of an old manifest can prevent comparison. Platform-aware image comparison is deferred. The update tooltip says **Image update available**, since a changed tag does not necessarily identify a newer numeric release.

When a tag's digest changed and no higher release tag exists, Porthole reads the new image's version to say what the update is. It fetches the manifest, the entry for the installed image's OS and architecture, and the image config, which registries often serve by redirecting to a separate storage host. That host must be reachable too; it never receives the registry token. A successful read is kept until Porthole restarts or the entry is evicted, also through **Check versions now**, because manifest reads count towards Docker Hub's anonymous pull limit. A failed read is retried after a minute, on the next check.

- Both images must state a version in their own variables or labels. What a container sets itself does not count.
- A higher number is a newer version. The same number is a rebuild when the suffixes also match, ignoring build numbers (`-r1`, `-ls377`), the architecture and `+` metadata. `2.0.0-beta.1` and `2.0.0` are therefore not a rebuild.
- With a tag that isn't numeric, such as `latest`, both versions must also appear among the repository's tags. Otherwise one may come from the base image, such as Ubuntu's `24.04`.
- A version that only repeats a two-number tag, such as `1.25` or `1.25-alpine`, doesn't say which patch is behind it.

In every other case the update is `CHANGED`.

### Icon Mappings

Porthole uses a smart icon resolution strategy, but sometimes you need manual control. You can configure icon mappings using a YAML file.

#### Icon CDN

By default, icons are fetched from Dashboard Icons CDN. You can customize the source:

| Property                          | Default                                                         | Description                           |
|-----------------------------------|-----------------------------------------------------------------|---------------------------------------|
| `PORTHOLE_DASHBOARD_ICONS_URL`             | `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/webp`  | Base URL for icons                    |
| `PORTHOLE_DASHBOARD_ICONS_EXTENSION`       | `.webp`                                                         | File extension                        |

#### Icon Resolution Logic

A [container icon](#container-icon) chosen in settings takes priority over everything below.

1.  **Exact Match**: Checks `icons.yml` (both internal defaults and your external overrides).
2.  **Dashboard Icons**: Fetches from the configured CDN using the image name.

#### Customizing Icons

You can override defaults or add new mappings by editing `/app/config/icons.yml` or mounting your own file.

1. Create YAML File

```yaml
# Maps container image names to Dashboard Icons slugs
my-custom-redis: redis
postgres: postgresql
custom-app: react
```

The **Key** is the container image name (or simple name like `postgres`).
The **Value** is the icon slug from [Dashboard Icons](https://github.com/homarr-labs/dashboard-icons).

2. Mount the File

Mount your file to `/app/config/icons.yml` as described in the [Configuration Files](#configuration-files) section.

#### Default Mappings

The application comes with these built-in defaults:

| Image Name  | Mapped Icon Slug    |
| :-----------| :------------------ |
| `mongo`     | `mongodb`           |
| `postgres`  | `postgresql`        |
| `cassandra` | `apache-cassandra`  |

Overriding these keys in your external file will take precedence.

## Endpoint Discovery

Porthole lists containers with at least one resolved endpoint candidate by default, including the current saved custom URL. **Show containers without a web UI** includes containers with no usable URL; **Show stopped containers** is independent. Containers without endpoints still have settings and version controls.

### Published-Port Hostname

Published-port URLs use HTTP and the connection’s `published-host`, falling back to `127.0.0.1` when it is omitted. For example, setting `published-host: docker.example.com` produces `http://docker.example.com:51413/` for a container publishing port 51413. Port 80 uses the standard `http://docker.example.com/` form. IPv6 addresses are bracketed correctly.

Set `published-host` on each Docker connection to the address clients should use for its published ports, including remote Docker hosts and reverse-proxy deployments:

```yaml
porthole:
  docker:
    connections:
      - id: local
        name: Local
        host: unix:///var/run/docker.sock
        published-host: docker.example.com
```

The first connection's environment variable is **`PORTHOLE_DOCKER_CONNECTIONS_0_PUBLISHEDHOST`**. Use the [complete connection example](#environment-variables) when configuring it through environment variables. Its value must be a bare hostname or IP address, without a scheme, port, or path. Invalid values prevent application startup. Every connection defaults to `127.0.0.1` when `published-host` is omitted. Request hostnames and forwarded headers do not affect published-port URLs. Porthole does not use the browser's client IP or a container bridge address.

A stopped container keeps the URLs of the host ports it's configured with, so it stays in its section while it's down. A port Docker picks at each start (`-p 80`, or a range such as `-p 8000-8010:80`) is only known while the container runs.

Direct ports are candidates, not guarantees of a web UI: a published torrent, database, or HTTPS-only port can still produce an HTTP candidate. Choose the appropriate endpoint in settings.

### Traefik Labels

Discovery reads resolved Docker container labels such as:

```yaml
labels:
  traefik.http.routers.app.rule: 'Host(`app.example.com`)'
  traefik.http.routers.app.tls: 'true'
  traefik.http.routers.files.rule: 'Host(`files.example.com`) && PathPrefix(`/dl/`)'
  traefik.http.routers.files.tls: 'true'
```

These yield `https://app.example.com/` and `https://files.example.com/dl/`. A Host-only router and a path router remain separate choices; renamed routers with identical URLs are deduplicated. Label keys are matched case-insensitively. `traefik.enable=false` suppresses Traefik discovery while published-port candidates remain.

Supported rules contain one literal `Host` and optionally one literal `Path` or `PathPrefix`, joined by `&&`, with grouping parentheses and backtick or double-quoted strings. The whole rule must be supported. OR, negation, regex matchers, multiple arguments, additional predicates, unresolved substitutions, and malformed rules are skipped. No Traefik connection or reachability probe is needed.

Router `tls=true`, or a TLS sublabel such as `tls.certresolver`, implies HTTPS; explicit `tls=false` wins, and absent TLS implies HTTP. Global entrypoint TLS defaults, custom external proxy ports, and middleware effects are not inferred. Backend service ports/schemes and entrypoint names do not determine the browser URL. Traefik candidates use standard external HTTP/HTTPS ports.

## External Links

Add your own links to the dashboard for pages Porthole doesn't run, like a router or a NAS. They appear in an **External** section next to your Docker hosts.

- **Add:** open App settings and press **+** on the External row. A link has a name, an http or https URL, and optionally an icon and a stack.
- **Edit or delete:** use the ⋮ menu on the link's tile. Changes save when you leave a field.
- **Stacks:** in Stack view, a link sits next to containers whose stack has exactly the same name. In the stack dropdown, **New stack…** lets you type any name, including one hidden by your current filters.

Porthole doesn't check that a link works, so its chain badge never changes. You can have up to 500 links.

Links are saved in the [data directory](#data-directory) with every other setting, so the same volume advice applies. Link and container icons share the uploaded icon folder and its 500-file limit.

## Per-Container Settings

Each container has a settings panel accessible via the gear icon. What you change there is saved on the Porthole server and shared by every browser. Only layout preferences stay in your browser's local storage.

### Container Icon

Click the icon at the top of a container's settings to choose another one, from the [Dashboard Icons](https://dashboardicons.com) library or by uploading a PNG, WebP or JPEG image of up to 1 MB. Porthole stores at most 500 uploads. The choice saves straight away, is shared by every browser, and belongs to one container, keyed by `(sourceId, containerName)` like URL choices. It takes priority over [icon mappings](#icon-mappings), so later `icons.yml` changes don't affect that container.

To go back to the automatic icon, find it in the library. Uploads are stored in the `icons` folder of the [data directory](#data-directory); keep that volume, or uploads are lost when the application container is replaced. Choosing a library icon needs the browser to reach `cdn.jsdelivr.net`; uploading doesn't.

### URL Selection

The **Tile opens** section lets you choose a discovered URL, **Custom URL**, or **No web UI**. Choose a discovered URL or enter and save an absolute HTTP or HTTPS custom URL without credentials. Typing a URL alone does not save it. A custom URL works even without published ports or Traefik labels and keeps the container visible under the normal endpoint filter. Porthole stores the URL without fetching it. **No web UI** disables launching; settings and update checking remain available.

The server returns effective candidates with a boolean `selected` on each, and the browser opens the selected URL. Zero or one candidate is selected. Saved choices are internal to the server and are not included on inventory containers. The required `hasWebUi` boolean controls tile/chip presentation: it is false for an explicit no-web-UI choice or no candidates, and true for candidates that are selected or still ambiguous. `hasEndpoints` continues to report candidate presence. A saved endpoint ID takes precedence. Otherwise, Porthole selects the sole Traefik URL or the unique root `/` route among several Traefik URLs. If Traefik is absent, it selects a sole candidate from any provider. Multiple root routes, multiple non-root Traefik routes, or multiple candidates without Traefik open settings for a choice.

Automatic selection applies when no choice is saved; the update API restores it with an explicit null selection. If a saved discovered endpoint disappears, selection follows the same automatic policy while preserving its identity for when it returns. An explicit **No web UI** choice remains in effect when discovered URLs change. Restoring automatic selection, choosing a discovered endpoint, or choosing **No web UI** replaces a custom selection and permanently removes its URL; choosing custom again requires entering it again. A successful save triggers an inventory refresh to confirm the effective candidates and selected flags. Save errors leave the last confirmed selection in effect. If storage succeeds but the inventory refresh fails, settings report that the choice was saved but could not be refreshed; retry refreshes inventory without repeating the write. Explicit **No web UI** retains available candidates with every flag false, while an ambiguous automatic choice remains an unlinked tile that opens settings.

Endpoint choices are keyed by `(sourceId, containerName)`, so containers with the same name on different sources stay independent. Recreating a container with the same name retains its choice; renaming it starts a new identity. Choices for temporarily absent containers remain saved. Existing browser endpoint choices are not automatically migrated because devices may disagree; select your endpoint once after upgrading. Other open browsers receive saved choices as soon as the change event reaches them.

### Hiding Containers

Turn on **Hide from dashboard** in a container's settings to take it off the dashboard. The **Show…** toggles never bring it back, and header and host counts leave it out.

**Settings → Hidden containers** lists what you've hidden. A container's name opens its settings; **Unhide** puts it back. If another toggle would still keep it off the dashboard, the list says so, for example "stopped, not shown". A search that finds nothing visible lists the hidden containers it matches.

Hiding is saved on the server, so it applies to every browser and everyone who uses this Porthole. It survives recreating or updating the container, but not renaming it in Docker. Version checks continue for hidden containers.

Hiding tidies the dashboard; it is not access control. `GET /api/dashboard` still returns hidden containers, with `"hidden": true`. To hide one through the API, `PATCH /api/entries/{id}` with `{"hidden": true}`.

### Data Directory

`porthole.data.dir` (environment variable **`PORTHOLE_DATA_DIR`**) is where Porthole keeps what users save: container settings, links and uploaded icons. Local development defaults to `data`, relative to the server's working directory. Both Docker images use `/app/data` and declare it as a volume. Without a mount of your own, Docker creates an anonymous volume: it survives restarts and `docker compose up --force-recreate`, but `docker compose down` or `docker rm` followed by a new container starts empty, leaving the old data in an orphaned volume. Mount a named volume or host directory to keep settings whenever the application container is replaced:

```yaml
services:
  porthole:
    image: ghcr.io/room-elephant/porthole:latest
    ports:
      - "9753:9753"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - porthole-data:/app/data

volumes:
  porthole-data:
```

The image creates `/app/data` owned by its application user (UID/GID `65532`), including when Docker initializes an empty named volume. For a host bind mount, provision a directory writable by that user; atomic saves need directory write permission. The entrypoint does not change ownership of arbitrary host files. Deleting the volume deletes every saved setting.

The directory holds:

- **`state.json`**: every saved entry, with a `schemaVersion`. A container entry is keyed by `container:<sourceId>:<containerName>` and holds only what the user overrode, plus `"hidden": true` if they hid it and `"showUpdateBadge": false` if they turned its update badge off; a link entry is keyed by `link:<32 hex digits>` and holds its name, URL and stack. Only explicit choices are stored, never candidate lists or `selected` flags, and inventory fallback does not rewrite an unavailable saved choice.
- **`icons/`**: uploaded icons, each named by the SHA-256 of its content, so the same image is stored once. Porthole keeps at most 500. An upload that no entry uses is removed after an hour, checked at startup and every 15 minutes.

| Variable | Default | Description |
| --- | --- | --- |
| `PORTHOLE_DATA_DIR` | `data` (`/app/data` in the images) | Where `state.json` and `icons/` live |
| `PORTHOLE_DATA_ICONSWEEPINTERVAL` | `15m` | How often unused uploads are removed |
| `PORTHOLE_DATA_UNREFERENCEDICONAGE` | `1h` | How long an unused upload is kept, so a client can save it after uploading |

One running Porthole instance owns each data directory; do not share it between instances. Saves atomically replace `state.json`, with memory updated only after a successful write. A missing file starts with no settings. An unreadable or malformed file, or one written by a newer Porthole (`schemaVersion` above what this version reads), fails startup rather than discarding saved data. The server reads the file once at startup, so manual edits need a restart.

### Update Badge

Turn off **Show update badge** in a container's settings to take the badge off its tile or chip, and off the icon in its settings. This is useful for containers you don't intend to update. The **Image** section of the settings still lists the new version, and version checks continue.

The choice is saved on the server, so it applies to every browser and everyone who uses this Porthole. It survives recreating or updating the container, but not renaming it in Docker.

`GET /api/dashboard` returns it as `showUpdateBadge` in `container`, beside `version`, which reports the update either way. To turn a badge off through the API, `PATCH /api/entries/{id}` with `{"showUpdateBadge": false}`; `true` or `null` turns it back on.
