# Porthole ⚓️

[![Release](https://img.shields.io/github/v/release/room-elephant/porthole)](https://github.com/room-elephant/porthole/releases) [![Docker pulls](https://haul.roomelephant.com/porthole.svg)](https://github.com/room-elephant/porthole/pkgs/container/porthole) [![License](https://img.shields.io/github/license/room-elephant/porthole)](LICENSE) [![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=Room-Elephant_porthole&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=Room-Elephant_porthole)

![Porthole](docs/images/porthole-full.webp)

> Centralized dashboard for running Docker containers with automatic endpoint discovery.

![Porthole Screenshot](docs/images/screenshot.png)

Porthole is the shortcut page for your self-hosted Docker environment. It finds your running applications, their published ports and their Traefik URLs, gives each one an icon, and puts them all in one dashboard, so you never have to memorize a port number again.

For a short overview, see the [Porthole page](https://roomelephant.com/projects/porthole/) on roomelephant.com.

## Features

- 🕵️‍♂️ **Auto-Discovery**: Finds running containers and the URLs they serve, from published ports and Traefik labels. The dashboard follows changes as they happen.
- 🖥️ **Multiple Docker Hosts**: Shows several Docker hosts together, grouped by host, by Compose stack, or both.
- 🔄 **Update Detection**: Checks Docker Hub, LinuxServer.io (`lscr.io`) and public GitHub Container Registry images for newer versions and rebuilt images.
- 🎨 **Automatic Icons**: Matches images to [Dashboard Icons](https://dashboardicons.com). Choose another one, or upload your own.
- 🚦 **Status Indicators**: Shows each container's state and health: green for running, yellow for starting, red for unhealthy, grey for stopped.
- 🔗 **External Links**: Add your own pages, like a router or a NAS, next to your containers.
- ⚙️ **Per-Container Settings**: Rename a container, choose what its tile opens, turn off its update badge, or hide it. Settings are saved on the server and shared by every browser.
- 🐳 **Docker Native**: Runs as a single, lightweight container for `amd64` and `arm64`.

## Quick Start

### Docker run — try it on this machine

```bash
docker run -d \
  -p 9753:9753 \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v porthole-data:/app/data \
  --name porthole \
  ghcr.io/room-elephant/porthole:latest
```

Open `http://localhost:9753`. Links to published ports point to `127.0.0.1`, so they work only on this machine. To open Porthole from other devices, use Docker Compose below.

### Docker Compose — keep it running

Create a `compose.yml`, replacing `docker.example.com` with your Docker host's IP address or hostname. To show a second Docker host too, uncomment its four lines and set its address:

```yaml
services:
  porthole:
    image: ghcr.io/room-elephant/porthole:latest
    ports:
      - "9753:9753"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - porthole-data:/app/data
    environment:
      PORTHOLE_DOCKER_CONNECTIONS_0_ID: local
      PORTHOLE_DOCKER_CONNECTIONS_0_NAME: Local
      PORTHOLE_DOCKER_CONNECTIONS_0_HOST: unix:///var/run/docker.sock
      PORTHOLE_DOCKER_CONNECTIONS_0_PUBLISHEDHOST: docker.example.com
      # PORTHOLE_DOCKER_CONNECTIONS_1_ID: remote
      # PORTHOLE_DOCKER_CONNECTIONS_1_NAME: Remote
      # PORTHOLE_DOCKER_CONNECTIONS_1_HOST: tcp://docker2.example.com:2375
      # PORTHOLE_DOCKER_CONNECTIONS_1_PUBLISHEDHOST: docker2.example.com

volumes:
  porthole-data:
```

If you tried the command above, first remove its container with `docker rm -f porthole`. The two don't share saved settings.

```bash
docker compose up -d
```

Open `http://docker.example.com:9753`. The `porthole-data` volume keeps your settings when you update Porthole.

Porthole must be able to reach a second host's Docker API at the address you set; expose it only on a network you trust. See [Docker connections](docs/CONFIGURATION.md#docker-connections) for the details.

> [!IMPORTANT]
> Porthole has no login of its own. Anyone who can open it can see your containers and change its settings, so put it behind an authenticating proxy before making it reachable from outside your network.

## Documentation

| Guide | Description |
|-------|-------------|
| [Configuration](docs/CONFIGURATION.md) | Every setting, how URLs and updates are found, and what the dashboard can do |
| [Development](docs/DEVELOPMENT.md) | Run it locally, test it, build it and contribute |
| [Architecture](docs/ARCHITECTURE.md) | How it works, with diagrams |
| [OpenAPI specification](docs/openapi.yml) | The REST API |

## License

[MIT](LICENSE)
