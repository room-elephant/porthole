// What the fake Docker Hub knows about the images in lab/scenarios. After a change here, run `node lab/hub/record.mjs`.
//
//   installed  the tag that a lab container runs
//   as         the tag whose version the installed image states, when it isn't its own: an older `latest`
//   replaced   the tag names another image by now, so Porthole finds a changed image behind it
//   refused    tags whose images the Hub refuses to Porthole, as when it gets too many requests
//   offered    the other tags whose images Porthole reads, to name a version or to find its release notes
export const IMAGES = {
  // Renumbered from 10.x to 12.x, which only the image behind `latest` tells. 12.4 is up to date.
  'jellyfin/jellyfin': { installed: ['10.11.11', '12.4'], offered: ['latest'] },
  // Only `latest` could tell whether 5.14 is a newer version than 4.0.20, so its check can't finish.
  'linuxserver/sonarr': { installed: ['3.0.10'], refused: ['latest'], offered: ['4.0.20'] },
  'linuxserver/transmission': { installed: ['latest'], as: '4.1.2', replaced: true },
  'linuxserver/plex': { installed: ['1.42.2'], offered: ['latest', '1.43.6'] },
  'library/postgres': { installed: ['17.2-alpine3.20'] },
  'library/redis': { installed: ['8.12.2-alpine'], replaced: true },
  'library/mongo': { installed: ['7.0.50-jammy'] },
  // -bookworm tags stop at 1.29.1, and newer versions have none.
  'library/nginx': { installed: ['1.28.0-bookworm'] },
  'grafana/grafana': { installed: ['12.4.18'], offered: ['latest', '13.4.1'] },
  // The image states no version, so nothing says what changed.
  'prom/prometheus': { installed: ['latest'], replaced: true },
  'portainer/portainer-ce': { installed: ['2.33.0-rc2'], offered: ['latest', '2.45.6'] },
  'homeassistant/home-assistant': { installed: ['2026.10.1'], offered: ['latest'] },
  'room-elephant/porthole': { registry: 'ghcr.io', installed: ['latest'] },
};

/** Every installed image is this one, with the variables and labels of the image it stands in for. */
export const BASE = { repository: 'library/busybox', tag: '1.37-musl' };

/** Exists only on the fake Docker hosts, like an image that was built on one. Registries don't know it. */
export const LOCAL = { repository: 'lab/worker', tag: 'dev' };

export const ARCHITECTURES = ['amd64', 'arm64'];
