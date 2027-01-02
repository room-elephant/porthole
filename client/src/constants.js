export const STORAGE_KEYS = {
  SHOW_ALL: 'porthole_showAll',
  SHOW_STOPPED: 'porthole_showStopped',
  GROUP_BY: 'porthole_groupBy',
  THEME: 'porthole_theme',
};

export const GROUP_BY = { HOST_STACK: 'host-stack', HOST: 'host', STACK: 'stack' };

export const THEME = { SYSTEM: 'system', LIGHT: 'light', DARK: 'dark' };

export const API = {
  DASHBOARD: '/api/dashboard',
  ENTRIES: '/api/entries',
  ICONS: '/api/icons',
  EVENTS: '/api/events',
  VERSION_CHECKS: '/api/version-checks',
};

export const EXTERNAL = { ID: '_external', NAME: 'External' };

export const FAVORITES = { ID: '_favorites', NAME: 'Favorites' };

// Keep @main: without a version, jsDelivr sometimes answers 403 for icons that exist.
const DASHBOARD_ICONS = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons@main';

export const ICON_LIBRARY = {
  METADATA_URL: `${DASHBOARD_ICONS}/metadata.json`,
  WEBP_BASE: `${DASHBOARD_ICONS}/webp`,
};

export const RELEASES_URL = 'https://github.com/Room-Elephant/porthole/releases';

export const ASSETS = {
  PORTHOLE_ICON: 'porthole-mark.svg',
  PORTHOLE_FULL: 'porthole-full.webp',
  FALLBACK_ICON: `${DASHBOARD_ICONS}/webp/docker.webp`,
};
