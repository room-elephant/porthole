export const getHealthStatus = (status) => status?.match(/\((healthy|unhealthy|health: starting)\)/i)?.[1]?.toLowerCase();

const result = (kind, dot, label, openable = true) => ({ kind, dot, label, openable });

export const containerStatus = (container, { sourceOnline, showUpdate }) => {
  if (!sourceOnline) return result('offline', 'off', 'Offline', false);
  const state = container.state?.toLowerCase();
  if (state === 'paused') return result('paused', 'off', 'Paused', false);
  if (state !== 'running' && state !== 'restarting') return result('stopped', 'off', 'Stopped', false);
  const health = getHealthStatus(container.status);
  if (health === 'unhealthy') return result('unhealthy', 'bad', 'Unhealthy');
  if (state === 'restarting') return result('restarting', 'warn', 'Restarting');
  if (health === 'health: starting') return result('starting', 'warn', 'Starting');
  if (showUpdate) return result('update', 'ok', null);
  return result('ok', 'ok', null);
};

const TONE = { ok: 'ok', update: 'ok', starting: 'warn', restarting: 'warn', unhealthy: 'bad' };
const TITLE = {
  ok: 'Running', update: 'Running', starting: 'Starting', restarting: 'Restarting', unhealthy: 'Unhealthy',
  stopped: 'Stopped', paused: 'Paused', offline: 'Offline',
};
const NOTES = {
  stopped: "The container isn't running, so the tile won't open until it's started.",
  paused: "Processes are frozen, so the tile won't open until it's resumed.",
  offline: "Porthole can't reach this host, so the tile won't open until it's back.",
};

const EXIT_READINGS = {
  0: 'Exited cleanly.',
  126: 'Its command could not run.',
  127: 'Its command was not found.',
  130: 'Interrupted, as Ctrl+C does.',
  137: 'Killed, often because it ran out of memory.',
  143: 'Stopped by a signal, as docker stop does.',
  255: 'Exited with an error, or its host or Docker went down.',
};
const exitNote = code => `${EXIT_READINGS[code] ?? 'Exited with an error; its logs may say why.'} The tile won't open until it's started.`;

/** Docker starts some times with a capital, as in "Up About a minute"; here they follow other words. */
const lowerFirst = text => `${text[0].toLowerCase()}${text.slice(1)}`;

/** What settings say about a container's state. `exitCode` is null unless it ran and stopped. */
export const statusDetail = (container, status) => {
  const kind = status.kind;
  const raw = container.status ?? '';
  const up = ['ok', 'update', 'starting'].includes(kind) ? raw.match(/^Up (.+?)(?: \(.*\))?$/)?.[1] : null;
  const [, code, ago] = (kind === 'stopped' && raw.match(/^Exited \((\d+)\) (.+)$/)) || [];
  const exitCode = code ? Number(code) : null;
  let time = null;
  if (up) time = `up ${lowerFirst(up)}`;
  else if (ago) time = lowerFirst(ago);
  return {
    tone: TONE[kind] ?? 'off',
    title: TITLE[kind],
    health: (kind === 'ok' || kind === 'update') && getHealthStatus(raw) === 'healthy' ? 'Healthy' : null,
    time,
    exitCode,
    note: exitCode === null ? NOTES[kind] ?? null : exitNote(exitCode),
  };
};

const BADGE_SHOWS = {
  all: () => true,
  minor: update => update.kind !== 'NEW_MAJOR_VERSION',
  none: () => false,
};

/** The updates there is a tag for. A version that exists only in another variant isn't an update. */
export const realUpdates = container => (container.version?.updates ?? []).filter(update => update.tag !== null);

/** The updates of the kinds that the user wants the badge for. Settings list the others without highlighting them. */
export const shownUpdates = container => realUpdates(container).filter(BADGE_SHOWS[container.updateBadge]);

/** Whether the update badge shows. */
export const updateShown = container => shownUpdates(container).length > 0;
