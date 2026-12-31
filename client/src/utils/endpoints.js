export const NO_ENDPOINT_ID = 'none';

const titleCase = (source) => source.split(/[-_]+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(' ');

const sourceTitle = (source) => {
  if (source === 'traefik') return 'Traefik URLs';
  if (source === 'published-port') return 'Published Ports';
  return `${titleCase(source)} URLs`;
};

/**
 * An absolute http(s) URL with a host and no credentials, as the server requires. Another protocol after the first, as in
 * https://ftp://host, would pass for a host with an empty port.
 */
export const isValidCustomUrl = (value) => {
  if (/^https?:\/\/[a-z][a-z0-9+.-]*:\//i.test(value)) return false;
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const { hostname, username, password } = new URL(value);
    return Boolean(hostname) && !username && !password;
  } catch {
    return false;
  }
};

export const endpointTag = (source) => {
  if (source === 'traefik') return 'Traefik';
  if (source === 'published-port') return 'Port';
  return titleCase(source);
};

const sourceOrder = (source) => {
  if (source === 'traefik') return 0;
  if (source === 'published-port') return 1;
  return 2;
};

export const groupEndpointsBySource = (endpoints) => {
  const groups = new Map();
  endpoints.forEach(endpoint => {
    if (!groups.has(endpoint.source)) groups.set(endpoint.source, []);
    groups.get(endpoint.source).push(endpoint);
  });
  return [...groups].sort(([a], [b]) => sourceOrder(a) - sourceOrder(b) || a.localeCompare(b))
    .map(([source, candidates]) => ({ source, title: sourceTitle(source), endpoints: candidates }));
};

/** Ambiguous choices stay tiles; explicit none uses a chip. */
export const isHeadless = (container) => !container.hasWebUi;
