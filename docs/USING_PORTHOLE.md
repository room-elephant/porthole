# Using Porthole

[← Back to README](../README.md)

- [Using the dashboard](#using-the-dashboard): tiles, settings, external links, container settings, search
- [How to configure Porthole](#how-to-configure-porthole)
- [Docker connections](#docker-connections)
- [Data directory](#data-directory)
- [Endpoint discovery](#endpoint-discovery)
- [Version checks](#version-checks)
- [Icons](#icons)
- [Outbound connections](#outbound-connections)

## Using the Dashboard

### Tiles

Each container with a web page has a tile. Click it to open the page.

<img src="images/tile.png" alt="The tile of a restarting container, with its eight parts numbered" width="560">

1. **Icon**, [found automatically](#icons) or chosen by you.
2. **Update badge**, when the image has an [update](#version-checks).
3. **Name**.
4. **Host**, only among [favorites](#favorites) if there are several hosts, and when you group by stack if the stack spans several. External counts as one.
5. **⋮** opens the [container's settings](#container-settings).
6. **Status dot**.
7. **State**, only when it needs your attention.
8. **Image and tag**, shortened from the left. Hover to see all of it.

A star on the icon's other top corner marks a [favorite](#favorites).

| Dot | State | Clicking the tile opens |
| --- | --- | --- |
| Green | none | Its page |
| Yellow | Starting, Restarting | Its page |
| Red | Unhealthy | Its page |
| Grey | Stopped, Paused, or Offline when Porthole can't reach the host | Its settings |

A tile also opens the settings when Porthole found several URLs and you haven't [chosen one](#choosing-what-a-tile-opens). Containers without a web page are small chips instead, and clicking one always opens its settings. Chips and stopped containers appear only when you turn them on in [Settings](#settings).

### Settings

Open them with the gear at the top. The theme, the layout and the **Show…** switches belong to your browser. Everything else you change is saved on the server, for everyone who uses this Porthole; there is no login, so anyone who can open it can change it.

<img src="images/settings.png" alt="The dashboard's settings: hosts, theme, grouping, which containers to show, hidden containers, and version checks" width="420">

**Theme** sets the colors:

- **System** (the default): light or dark, whichever your system or browser uses, and it changes along with it.
- **Light** or **Dark**: always that one, in this browser.

An icon is the same in both themes, so a white one can be hard to see in the light theme, and a black one in the dark theme. [Choose another icon](#name-and-icon) if that happens.

**Group by** sets the layout:

- **Host › Stack** (the default): one section per Docker host, divided into its Compose stacks.
- **Host**: one section per Docker host, without dividing it.
- **Stack**: one section per stack. A stack that runs on several hosts appears once, and each tile names its host. Containers without a stack are under **Standalone**.

Inside each group, running containers come first, then stopped ones, each from A to Z. Links follow the containers that have a web page, and chips have their own row. [Favorites](#favorites) come before every group. Stacks are also from A to Z, after the items without one. Names ignore case, and `worker-2` comes before `worker-10`.

Two switches choose which containers appear:

- **Show stopped containers** (off by default): stopped ones appear below running ones, with a dashed outline.
- **Show containers without a web UI** (off by default): these appear as small chips.

**Hidden containers** lists the ones you [hid](#hiding-containers), on every host; **Unhide** puts one back. It appears only when something is hidden.

#### External Links

Add pages that Porthole doesn't run, like a router or a NAS. Press **+** on the External row in **Settings**. A link has a name, an HTTP or HTTPS address, and optionally an icon and a stack. To edit it, delete it or make it a [favorite](#favorites), use the **⋮** menu on its tile.

Links appear in their own **External** section. When you group by stack there is no such section: a link with a stack sits next to the containers of the stack with exactly that name, and the others are under **Standalone**. Porthole doesn't check that links work, which is what their chain badge means. You can have up to 500.

### Container Settings

To open a container's settings, use the **⋮** menu on its tile, or click its chip if it has no web UI. What you save there belongs to the source ID and the container name. It survives updating or recreating the container, but not renaming it in Docker.

<img src="images/container-settings.png" alt="Pi-hole's settings: its name, Docker name and status, the URLs its tile can open, an available update with the choices for its badge, and buttons for favorites and hiding" width="420">

The top says what the container is: its name, its Docker name with a button that copies it, its host and stack, and its state. For a stopped container, the state includes the exit code and what it usually means. For example, 137 means that it was killed, often because it ran out of memory.

#### Name and Icon

Click the name, or the pencil next to it, to change it. While you edit a name you chose, **Reset to …** goes back to the default. The default is the Docker name without the Compose project and replica number: `smh-sonarr-1` in project `smh` shows as `sonarr`.

Click the icon to choose another from Dashboard Icons or to upload a PNG, WebP, JPEG or SVG of up to 1 MB. A chosen icon stays until you change it, even if [the automatic one](#icons) changes. To go back to the automatic icon, use the API: `PATCH /api/entries/{id}` with `{"icon": null}`.

#### Choosing What a Tile Opens

**Tile opens** lists the [discovered URLs](#endpoint-discovery), **No web UI**, and a last row for your own URL.

- **A discovered URL** stays chosen while it exists. If it disappears, Porthole picks automatically until it returns.
- **A published port** can be switched between HTTP and HTTPS once it is selected. The link still uses the connection's [published host](#docker-connections), and choosing something else forgets the protocol.
- **No web UI** turns the tile into a small chip, which shows only when **Show containers without a web UI** is on.
- **A custom URL** can be any HTTP or HTTPS address without a user name or password. Type or paste it into the last row, and choose the protocol on the switch that appears. It saves when you press Enter or leave the field. Clear it to go back to the first discovered URL, or to **No web UI** if there is none. It is forgotten once you choose something else and close the dialog.

To go back to automatic selection, use the API: `PATCH /api/entries/{id}` with `{"endpoint": null}`.

#### Update Badge

**Update badge** says which updates show the badge on the container's tile, in every browser:

- **All**, the default: any update.
- **No majors**: every update except a new major version, so rebuilt images and patches count. Choose it for a container that you keep on its major version, such as a database.
- **None**: no badge.

Checks continue whatever you choose. The settings list every update, but highlight only those that show the badge. With **No majors**, a container whose only update is a new major version says **No updates in your major**, or **Not fully checked** if part of the check failed.

#### Favorites

Click **Add to favorites**, at the top of the settings of a container or a link, to move its tile to the **Favorites** section, above everything else. **Remove from favorites** puts it back in its usual group. That group's counts include it all along.

Favorites are from A to Z, containers and links together, with stopped containers last. The host filter and the **Show…** switches apply to them too, so a stopped favorite can be out of sight until you show stopped containers.

Like names and icons, favorites are saved on the server, so they are the same on your phone and your computer, and for everyone who uses this Porthole.

#### Hiding Containers

Click **Hide from dashboard**, under the favorites button, to take a container off the dashboard and out of its counts. Bring it back from **Hidden containers** in [Settings](#settings). A search that finds nothing else lists the hidden containers it matches.

Hiding tidies the dashboard; it isn't access control. The API still returns hidden containers.

### Search

Press `/` to jump to the search field and `Esc` to clear it. It searches names, images, hosts and URLs.

Press `Enter` to open the highlighted tile in a new tab. It is the one whose name starts with your text, or else contains it, or else the first tile found by its image, host or URL. Tiles that don't open a page, such as stopped containers, are never highlighted.

### Changing Settings Through the API

`PATCH /api/entries/{id}` changes a container's `name`, `icon`, `endpoint`, `hidden`, `favorite` or `updateBadge` (`all`, `minor` or `none`), and `null` restores the default. The ID is `container:<sourceId>:<containerName>`:

```bash
curl -X PATCH http://docker.example.com:9753/api/entries/container:local:my-app \
  -H 'Content-Type: application/merge-patch+json' \
  -d '{"hidden": true}'
```

The [OpenAPI specification](openapi.yml) describes every endpoint.

## How to Configure Porthole

Everything has a default, so Porthole starts with nothing but the Docker socket mounted. Change settings with environment variables, for example in `compose.yml`, then recreate the container with `docker compose up -d`. Porthole reads them only at startup.

```yaml
services:
  porthole:
    environment:
      PORTHOLE_VERSIONS_REFRESHINTERVAL: 6h
```

With `docker run`, pass each one as `-e NAME=value`. To change one later, remove the container and run it again; `docker restart` keeps the old values.

The sections below list every variable with its default.

## Docker Connections

Porthole shows the containers of all its Docker connections together. The default is one connection named `Local` on `unix:///var/run/docker.sock`. Number your connections from 0:

```yaml
services:
  porthole:
    environment:
      PORTHOLE_DOCKER_CONNECTIONS_0_ID: walter
      PORTHOLE_DOCKER_CONNECTIONS_0_NAME: Walter
      PORTHOLE_DOCKER_CONNECTIONS_0_HOST: unix:///var/run/docker.sock
      PORTHOLE_DOCKER_CONNECTIONS_0_PUBLISHEDHOST: docker.example.com
      PORTHOLE_DOCKER_CONNECTIONS_1_ID: mike
      PORTHOLE_DOCKER_CONNECTIONS_1_NAME: Mike
      PORTHOLE_DOCKER_CONNECTIONS_1_HOST: tcp://docker2.example.com:2375
      PORTHOLE_DOCKER_CONNECTIONS_1_PUBLISHEDHOST: docker2.example.com
```

| Variable | Description |
| --- | --- |
| `PORTHOLE_DOCKER_CONNECTIONS_0_ID` | Required and unique. Lowercase letters, digits, `_` and `-`, starting with a letter or digit. |
| `PORTHOLE_DOCKER_CONNECTIONS_0_NAME` | Required. The name shown on the dashboard. |
| `PORTHOLE_DOCKER_CONNECTIONS_0_HOST` | Required. `unix:///path/to/socket` or `tcp://hostname:port`. |
| `PORTHOLE_DOCKER_CONNECTIONS_0_PUBLISHEDHOST` | Hostname or IP for [published-port links](#published-ports), without scheme, port or path. Default `127.0.0.1`. |
| `PORTHOLE_DOCKER_CONNECTIONS_0_CONNECTIONTIMEOUT` | Default `5s`. |
| `PORTHOLE_DOCKER_CONNECTIONS_0_RESPONSETIMEOUT` | Default `60s`. |

- **Your list replaces the default one.** Give every connection its ID, name and host, even to change only the published host. An invalid connection stops Porthole from starting. A misspelled variable for an optional setting is ignored, so check its name if the setting has no effect.
- **Keep IDs stable.** Saved container settings belong to the source ID and the container name. Changing the name is safe; changing the ID starts with no settings.
- **Remote hosts must already be reachable** from the Porthole container, through a TCP address or a mounted socket. Porthole doesn't open SSH connections (`ssh://` isn't supported) and has no TLS or credential settings, so expose a remote Docker API only on a trusted network, for example through a socket proxy.
- **Sockets need permissions.** The image gives its user access to `/var/run/docker.sock`. For a socket mounted anywhere else, arrange access for UID `65532` yourself.

### Source Monitoring

Porthole watches every source in the background and answers from memory, so a slow or unreachable host never delays the page or stops Porthole from starting. It lists each source every `PORTHOLE_DOCKER_POLLINTERVAL`, and again within about half a second when Docker reports a container starting, stopping or changing. Hosts that block Docker's event stream, as some socket proxies do, are still listed every `PORTHOLE_DOCKER_POLLINTERVAL`.

When a listing fails, the source becomes `DOWN` or `ERROR` and Porthole keeps retrying. Its last known containers stay on the dashboard until `PORTHOLE_DOCKER_SNAPSHOTRETENTION` has passed since the last successful listing. A listing that takes longer than the connection and response timeouts together fails with "Docker request timed out".

| Variable | Default |
| --- | --- |
| `PORTHOLE_DOCKER_POLLINTERVAL` | `30s` |
| `PORTHOLE_DOCKER_SNAPSHOTRETENTION` | `24h` |

To watch your Docker hosts from an uptime tool, use `GET /api/sources`. It always answers 200, with each source's `id`, `name`, `status`, `error` and `lastSuccessAt`. Porthole's health endpoints (`/actuator/health`, and `/actuator/health/liveness` for the image's `HEALTHCHECK`) report only on Porthole itself.

### Porthole's Own Container

Porthole recognizes the container it runs in and gives it Porthole's logo. To take it off the dashboard, [hide it](#hiding-containers) like any other container.

Porthole finds its container ID at startup, from the first of these that has one: `PORTHOLE_SELFCONTAINERID`, `/proc/self/mountinfo`, `/proc/self/cgroup`, or a `HOSTNAME` of 12 to 64 lowercase hex characters. To see which ID it found, set `LOGGING_LEVEL_COM_ROOMELEPHANT_PORTHOLE_FLEET=DEBUG`.

Set `PORTHOLE_SELFCONTAINERID` only if that fails, typically because Compose sets `hostname:` and `/proc` doesn't show the ID. Use the full 64-character ID if Porthole reaches its own Docker host over `tcp://`: a shorter one matches only on `unix://` connections.

## Data Directory

Porthole keeps what users save (container settings, links and uploaded icons) in `/app/data`. **Mount a named volume or a host directory there.** Without one, Docker creates an anonymous volume that survives restarts, but `docker compose down` or `docker rm` followed by a new container starts empty.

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

A named volume gets the right owner by itself. A host directory must be writable by UID/GID `65532`, the directory itself included, because saves replace the file; the entrypoint doesn't change the owner of your files.

The directory holds:

- **`state.json`**: only what users chose, such as a name, an icon, a favorite or a hidden container, never what Porthole discovers. Settings of a container that is gone, or whose source you removed, are kept for when it returns.
- **`icons/`**: uploaded icons, at most 500, each stored once however many tiles use it. One that nothing uses is removed after an hour.

Porthole reads `state.json` once, at startup, and every save replaces the whole file, so stop Porthole before editing it by hand and start it afterwards. If the file is invalid or was written by a newer Porthole, Porthole doesn't start, rather than lose your settings. Never share a data directory between two running instances.

| Variable | Default | Description |
| --- | --- | --- |
| `PORTHOLE_DATA_DIR` | `/app/data` in the image, `data` elsewhere | Where `state.json` and `icons/` live |
| `PORTHOLE_DATA_ICONSWEEPINTERVAL` | `15m` | How often unused uploads are looked for |
| `PORTHOLE_DATA_UNREFERENCEDICONAGE` | `1h` | How long an unused upload is kept |

## Endpoint Discovery

Porthole finds the URLs a container's tile can open from two places: Traefik labels and published ports. It never requests them, so a URL being listed doesn't mean that a page answers there.

When you haven't chosen one, Porthole opens:

1. the Traefik URL, if there is only one, or the only one at the root path `/` if there are several;
2. without Traefik URLs, the published port, if there is only one.

If that leaves more than one possibility, clicking the tile opens the container's settings so that you can [choose](#choosing-what-a-tile-opens).

### Published Ports

Each published TCP port becomes `http://<published host>:<port>/`, or `https://` when the **container port** is 443, using the connection's [published host](#docker-connections). Set it to the address your browser should use, since the default, `127.0.0.1`, works only on the Docker host itself. Porthole never guesses it from the address you opened the dashboard with.

The container port decides, because the host port is often remapped. With `docker.example.com` as the published host:

| Published as | URL |
| --- | --- |
| `443:443` | `https://docker.example.com/` |
| `9443:443` | `https://docker.example.com:9443/` |
| `8443:80` | `http://docker.example.com:8443/` |

This is a guess from the port number. For an app that serves HTTPS on another container port, such as Portainer on 9443, [switch the port to HTTPS](#choosing-what-a-tile-opens). Port 8443 keeps `http://` because apps use it for both: `linuxserver/code-server` serves plain HTTP there.

Not every published port is a web page: a database is listed as an `http://` URL too. Choose another URL or **No web UI** for those. UDP ports are left out, because a browser can't open them.

A stopped container keeps the URLs of the host ports it is configured with. A port that Docker picks at each start (`-p 80`, or a range such as `-p 8000-8010:80`) is only known while the container runs.

### Traefik Labels

Porthole reads router labels from the containers. It doesn't connect to Traefik.

```yaml
labels:
  traefik.http.routers.app.rule: 'Host(`app.example.com`)'
  traefik.http.routers.app.tls: 'true'
  traefik.http.routers.files.rule: 'Host(`files.example.com`) && PathPrefix(`/dl/`)'
  traefik.http.routers.files.tls: 'true'
```

These give `https://app.example.com/` and `https://files.example.com/dl/`.

- **Rules:** one `Host` with one literal value, optionally joined with `&&` to one `Path` or `PathPrefix`. Parentheses, backticks and double quotes are fine. A rule with anything else, such as `||`, `!`, a regular expression, several hosts or another matcher, is skipped entirely.
- **HTTPS:** used when the router has `tls=true` or any `tls.*` label, such as `tls.certresolver`, unless it also has `tls=false`. TLS that is only set on a Traefik entrypoint isn't visible in the labels, so those URLs start with `http://`. When routers give the same address with and without HTTPS, only the HTTPS URL is listed.
- **Ports:** URLs use the standard ports 80 and 443. The backend port and entrypoint names don't change them.
- **`traefik.enable=false`** turns off Traefik URLs for a container and keeps its published ports.

When a URL can't be worked out from the labels, set a custom one in the container's settings.

## Version Checks

Porthole compares each container's image with its registry and shows a badge when there is an update. Checks run in the background for every container, including stopped and hidden ones, and never delay the dashboard.

- **When:** a container is checked as soon as Porthole first sees it, and when its image changes. After that, Porthole checks every container once per `PORTHOLE_VERSIONS_REFRESHINTERVAL`. **Settings → Check now** checks everything at once.
- **Failures:** a failed check keeps the last known result and is tried again at the next interval. Porthole logs a warning naming the image and the reason, such as `Could not read tags of docker.io/library/nginx: Registry responded 429`, unless the registry says that the tag or repository doesn't exist.
- **Restarts:** results are kept in memory, so a restart checks everything again.

### Which Images Are Checked

Public images on **Docker Hub**, **GitHub Container Registry** (`ghcr.io`) and **LinuxServer.io** (`lscr.io/linuxserver/…`, which is read from Docker Hub). No login is needed, and Porthole doesn't use Docker credentials.

Not checked: private images, other registries, images pinned by digest, and images built or retagged locally.

### What Counts as an Update

A container can have two updates: one that keeps your major version, the first number, and one to a higher major version, which may break something or need a migration. The settings show both: the first as **Update**, the second as **New major**. A version that has no tag like yours isn't an update, and they show it as **Newer version** or **Newer major version**.

| Update | Reported when | In the API |
| --- | --- | --- |
| Update | The registry has a higher version with the same first number as yours, or the release of your pre-release | `NEWER_VERSION` |
| New major | The registry has a version with a higher first number | `NEW_MAJOR_VERSION` |
| Same version, rebuilt image | The tag points to a new image that states the same version | `REBUILT` |
| The image behind the tag was updated | The tag points to a new image whose version is unknown, lower or not comparable | `CHANGED` |

A version that starts with a year, such as `2026.12.3`, has no major version, so `2027.1.0` is a newer version of it.

**Installed version.** Taken from the first of these that has one: the `<IMAGE>_VERSION` variable (such as `MONGO_VERSION`), the `VERSION` variable, the `org.opencontainers.image.version` or `version` label, the image tag. Images inherit variables and labels from their base image, so when the tag is made of two or more numbers, a variable or label only counts if it agrees with it: `1.25.3` for `nginx:1.25`. With any other tag, such as `7` or `latest`, the first one found is used.

**Higher versions.** Porthole looks for a version in your tag, and for the highest one among the repository's tags like it:

| Your tag | Update | New major |
| --- | --- | --- |
| `17.2-alpine` | `17.12-alpine` | `19.0-alpine` |
| `17-alpine` | (the image behind the tag changes) | `19-alpine` |
| `version-12.3ubu2604` | `version-12.4ubu2604` | |
| `latest`, `stable-alpine3.20` | (no version, so only the image behind the tag is checked) | |

- **Same variant:** the words around the version must be the same, so `-alpine` stays `-alpine`, and the text before the version must be identical. Numbers after it may differ, as in `pg17` and `pg18`. Of several such tags for one version Porthole picks the one that changes least, so `17-alpine3.20` gets `19-alpine3.23` even if `19-alpine3.25` exists, and the settings say that the tag changes more than the version. Build numbers, such as `-ls377` or the `_10` in `21.0.9_10-jre`, pre-release numbers and commit hashes don't count as a change, and Porthole picks the highest.
- **Not in your variant:** when a higher version exists only without your variant's text, as `9.0.9` does for `7.0.50-jammy`, the settings show it as a **Newer major version**, or a **Newer version** within your major, and say that there is no `-jammy` tag for it. That isn't an update, because you have no tag to change to, so it never shows the badge.
- **Pre-releases:** a tag with `alpha`, `beta`, `rc`, `pre`, `preview` or `snapshot` after its version also leads to releases of the same variant: `2.0.0-rc1-alpine` gets `2.0.0-alpine`, and later `2.0.1-alpine`. A release never leads to a pre-release. A tag that moves from one pre-release to the next, such as `8.4-rc`, only leads to `8.4` if the image states a full version that isn't higher. Words such as `dev`, `nightly` and `canary` count as part of the variant, because some images use them for one.
- **Same numbering:** only versions with as many numbers as yours count: `4.0.5` is compared with `4.1.5` but not with `5.14`. Versions that start with a year count only if yours does too.
- **Whole numbers:** for a tag such as `17`, another whole number counts only if a full version, such as `19.0`, starts with it. Others may be builds or abandoned plans. If no full version starts with yours either, every whole number counts.
- **New numbering:** when your tag is only a version and another tag names a higher one that is numbered differently, Porthole reads the version that the image behind `latest` states. That is how `jellyfin/jellyfin:10.11.11` gets `12.4`. A pre-release, such as `2.1.0-dev`, doesn't count. If that version has no tag of its own, as in LinuxServer.io's Jellyfin, the settings say that no tag like yours has it, and it shows no badge; look for its name in the repository's tags or the release notes.

Known limits:

- Porthole doesn't stay on a minor version: `3.13.17-alpine` gets `3.15.3-alpine` and nothing about `3.13.18-alpine`. In `0.x` versions, `0.9` counts as a newer version of `0.8`, although it may break things.
- A pre-release doesn't lead to another one of the same version: `2.0.0-rc1` gets nothing about `2.0.0-rc2`.
- New numbering isn't found for a tag with a variant, such as `10.11.11ubu2404-ls42`, or in a repository without a `latest` tag. Porthole may then say **Up to date** although a renumbered version exists.
- A tag that was published by mistake counts like any other: LinuxServer.io's qBittorrent has a `20.04.1`, which shows as a new major version.
- Another build of the same version under its own tag, such as `-ls378` after `-ls377`, isn't reported.

**Changed images.** For any tag, `latest` included, Porthole also compares the digest behind the tag with the image you run. If it changed and there is no newer version to change to within your major version, Porthole reads the version that the new image states, in its variables or labels, to tell the kinds of update apart:

- A higher number is a newer version, or a new major version if the first number is higher. The same number is a rebuild if the suffixes match too, ignoring build numbers (`-r1`, `-ls377`), the architecture and `+` metadata.
- With a tag that isn't numeric, the repository must also have a tag that starts with each version, or with a shorter or more precise form of it: `1.25-alpine` confirms `1.25.3`. Otherwise the number may be the base image's, such as Ubuntu's `24.04`.
- A version that only repeats a two-number tag, such as `1.25`, doesn't say which patch is behind it, so it doesn't count.

For multi-platform images the digest covers every platform. When only other platforms' images changed, Porthole finds the same image for yours and reports no update. If Docker doesn't say exactly which image a container runs, and that leaves several candidates, a change to any of them shows.

### Release Notes

When there is an update, the container's settings show where to read what changed, for each version:

- **Release notes for 1.2.0** opens the new version's release on GitHub, if Porthole finds one tagged with that version, such as `1.2.0`, `v1.2.0` or `version/1.2.0`, or with the full version that the new image states in its `org.opencontainers.image.version` label or a variable, such as LinuxServer.io's `4.1.5-r0-ls378`. When the version isn't known, as for some rebuilt images, the link says **Release notes for this update**.
- **Search all releases** opens the project's list of releases, whose top entry may not be your update. You get it when none of those tags has a release, or when Porthole can't reach GitHub.

The project is the GitHub repository in the image's `org.opencontainers.image.source` label. For popular images without a usable one, such as `nginx` or `redis`, Porthole [knows the repository](../server/src/main/resources/releases.yml), whatever the image's own label says. Otherwise the settings say that no release notes were found. Some images name the repository that packages the app instead of the app's own: LinuxServer.io's releases say what changed in their image. Others inherit the label of the image they are built on, and link to that project. To link somewhere else, or when Porthole doesn't know the project, set the label on the container:

```yaml
labels:
  org.opencontainers.image.source: https://github.com/caddyserver/caddy
```

For an image that Porthole knows, a label that repeats the image's own has no effect, because Docker doesn't say which of the two set it.

### Version Check Settings

| Variable | Default | Description |
| --- | --- | --- |
| `PORTHOLE_VERSIONS_REFRESHINTERVAL` | `1h` | Time between checks of all containers |
| `PORTHOLE_REGISTRY_CACHE_TTL` | `5m` | How long a repository's tag list is reused by other checks. Keep it well below the refresh interval: a new release can go unnoticed for both added together. |
| `PORTHOLE_REGISTRY_CACHE_VERSIONMAXSIZE` | `100` | How many repositories' tag lists are kept |
| `PORTHOLE_REGISTRY_TIMEOUT_CONNECT` | `5s` | Connection timeout for registry requests |
| `PORTHOLE_REGISTRY_TIMEOUT_READ` | `10s` | Read timeout for a registry request, and the total time for reading one repository's tag list |

To send registry requests through a proxy that you trust, change where they go. Both URLs of a registry must keep the shape of the defaults, including how they end:

| Variable | Default |
| --- | --- |
| `PORTHOLE_REGISTRY_DOCKERHUB_REGISTRYURL` | `https://registry-1.docker.io/v2/` |
| `PORTHOLE_REGISTRY_DOCKERHUB_AUTHURL` | `https://auth.docker.io/token?service=registry.docker.io&scope=repository:` |
| `PORTHOLE_REGISTRY_GHCR_REGISTRYURL` | `https://ghcr.io/v2/` |
| `PORTHOLE_REGISTRY_GHCR_AUTHURL` | `https://ghcr.io/token?service=ghcr.io&scope=repository:` |

This changes only the address. It doesn't add support for another registry.

`PORTHOLE_GITHUB_URL` (default `https://github.com`) and `PORTHOLE_GITHUB_APIURL` (default `https://api.github.com`) do the same for release page lookups. Neither can end with a `/`. The links you open still go to `github.com`.

## Icons

A tile's icon is the first of these that applies:

1. The icon [chosen in the container's settings](#name-and-icon).
2. Porthole's own logo, for Porthole's container.
3. The [Dashboard Icons](https://dashboardicons.com) entry for the image. Porthole looks for the image's name, and [knows the icon](../server/src/main/resources/icons.yml) of popular images whose name is different, such as `postgres` → `postgresql`.

If the icon doesn't load, the tile shows Docker's logo, which always comes from `cdn.jsdelivr.net`.

### Icon Settings

| Variable | Default | Description |
| --- | --- | --- |
| `PORTHOLE_DASHBOARD_ICONS_URL` | `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons@main/webp` | Where icons are loaded from |
| `PORTHOLE_DASHBOARD_ICONS_EXTENSION` | `.webp` | File extension of those icons |

The icon picker always lists, and previews, icons from `cdn.jsdelivr.net`.

## Outbound Connections

Useful to know behind a firewall or without internet. Porthole works without any of them, minus the feature named.

| From | To | For |
| --- | --- | --- |
| The Porthole container | `registry-1.docker.io`, `auth.docker.io`, `ghcr.io`, and the storage hosts these redirect to | Version checks |
| The Porthole container | `github.com`, `api.github.com` | Finding a new version's release notes. Without it, the link opens the list of releases. |
| Your browser | `cdn.jsdelivr.net` | Icons and the icon library. Uploaded icons don't need it. |
| Your browser | `fonts.googleapis.com`, `fonts.gstatic.com` | The dashboard's fonts; it falls back to your system's |
