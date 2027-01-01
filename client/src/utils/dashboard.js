import { compareNames, compareNamesExactly } from './names';

/** The dashboard query's key; every write refreshes it. */
export const DASHBOARD_KEY = ['dashboard'];

const STOPPED_STATES = new Set(['created', 'exited', 'dead', 'removing']);

/** Paused, restarting and unhealthy containers are not stopped. */
export const isStopped = (container) => STOPPED_STATES.has(container.state);

/** A container entry in the shape the tiles, chips and settings dialog read. */
export const toContainerView = (entry) => ({
  entryId: entry.id,
  sourceId: entry.container.sourceId,
  name: entry.container.name,
  displayName: entry.name,
  defaultName: entry.container.defaultName,
  image: entry.container.image,
  endpoints: entry.endpoints,
  hasEndpoints: entry.endpoints.length > 0,
  hasWebUi: entry.hasWebUi,
  iconUrl: entry.icon.url,
  iconChoice: entry.icon.choice,
  project: entry.stack,
  state: entry.container.state,
  status: entry.container.status,
  version: entry.container.version,
  self: entry.container.self,
  hidden: entry.hidden,
  updateBadge: entry.container.updateBadge,
});

/** A link entry in the shape the link tile and its settings read. */
export const toLinkView = (entry) => ({
  id: entry.id,
  name: entry.name,
  url: entry.endpoints[0]?.url ?? null,
  stack: entry.stack,
  iconUrl: entry.icon.url,
  iconChoice: entry.icon.choice,
});

const NO_CHECKS = { running: false, lastCompletedAt: null };

/** Sources and version-check state as served, then container and link views in the server's order. */
export const splitDashboard = (dashboard) => {
  const entries = dashboard?.entries ?? [];
  return {
    revision: dashboard?.revision ?? null,
    versionChecks: dashboard?.versionChecks ?? NO_CHECKS,
    sources: dashboard?.sources ?? [],
    containers: entries.filter(entry => entry.kind === 'container').map(toContainerView),
    links: entries.filter(entry => entry.kind === 'link').map(toLinkView),
  };
};

/** Why the current settings keep a container off the dashboard, or null. Says nothing about one the user hid. */
export const notShownReason = (container, { showAll, showStopped, showSelf }) => {
  if (!showStopped && isStopped(container)) return 'stopped, not shown';
  if (!showAll && !container.hasWebUi) return 'no web UI, not shown';
  if (!showSelf && container.self) return 'Porthole itself, not shown';
  return null;
};

/** The server sends every container; the browser decides which ones to show. */
export const isShown = (container, settings) => !container.hidden && notShownReason(container, settings) === null;

/** Containers by display name. Host order and container name settle ties, so Docker's listing order never shows. */
export const byDisplayName = (sources) => {
  const hostOrder = new Map(sources.map((source, index) => [source.id, index]));
  return (a, b) => compareNames(a.displayName, b.displayName)
    || hostOrder.get(a.sourceId) - hostOrder.get(b.sourceId)
    || compareNamesExactly(a.name, b.name);
};
