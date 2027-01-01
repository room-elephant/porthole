import { describe, it, expect } from 'vitest';
import { containerStatus, getHealthStatus, statusDetail, updateShown } from '../../utils/status';
import { createMockContainer, createVersion } from '../testUtils';

const c = (o) => createMockContainer(o);

describe('getHealthStatus', () => {
  it('extracts the health state from a status string', () => {
    expect(getHealthStatus('Up 1h (healthy)')).toBe('healthy');
    expect(getHealthStatus('Up 1h (Unhealthy)')).toBe('unhealthy');
    expect(getHealthStatus('Up 5s (health: starting)')).toBe('health: starting');
    expect(getHealthStatus('Up 1h')).toBeUndefined();
    expect(getHealthStatus(undefined)).toBeUndefined();
  });
});

describe('containerStatus', () => {
  it.each([
    [{ state: 'running', status: 'Up 1h' }, true, false, { kind: 'ok', dot: 'ok', label: null, openable: true }],
    [{ state: 'running', status: 'Up 1h' }, true, true, { kind: 'update', dot: 'ok', label: null, openable: true }],
    [{ state: 'running', status: 'Up 1h (unhealthy)' }, true, true, { kind: 'unhealthy', dot: 'bad', label: 'Unhealthy', openable: true }],
    [{ state: 'running', status: 'Up 5s (health: starting)' }, true, true, { kind: 'starting', dot: 'warn', label: 'Starting', openable: true }],
    [{ state: 'restarting', status: 'Restarting' }, true, false, { kind: 'restarting', dot: 'warn', label: 'Restarting', openable: true }],
    [{ state: 'restarting', status: 'Restarting (1) 2 seconds ago (unhealthy)' }, true, false, { kind: 'unhealthy', dot: 'bad', label: 'Unhealthy', openable: true }],
    [{ state: 'paused', status: 'Up 1h (Paused)' }, true, false, { kind: 'paused', dot: 'off', label: 'Paused', openable: false }],
    [{ state: 'exited', status: 'Exited (0)' }, true, true, { kind: 'stopped', dot: 'off', label: 'Stopped', openable: false }],
    [{ state: 'running', status: 'Up 1h (unhealthy)' }, false, true, { kind: 'offline', dot: 'off', label: 'Offline', openable: false }],
  ])('derives %o online=%s update=%s', (o, sourceOnline, showUpdate, expected) => {
    expect(containerStatus(c(o), { sourceOnline, showUpdate })).toEqual(expected);
  });
});

describe('updateShown', () => {
  it.each([
    // updates, then whether the badge shows for all, no majors and none
    [['NEWER_VERSION'], true, true, false],
    [['REBUILT'], true, true, false],
    [['CHANGED'], true, true, false],
    [['NEW_MAJOR_VERSION'], true, false, false],
    [['NEWER_VERSION', 'NEW_MAJOR_VERSION'], true, true, false],
    [[], false, false, false],
  ])('for %o is %s with all, %s with no majors, %s with none', (kinds, all, minor, none) => {
    const version = { currentVersion: '1.0', checked: true, updates: kinds.map(kind => ({ kind })) };
    const shown = updateBadge => updateShown(c({ version, updateBadge }));
    expect([shown('all'), shown('minor'), shown('none')]).toEqual([all, minor, none]);
  });

  it.each(['NEWER_VERSION', 'NEW_MAJOR_VERSION'])('is false for a %s that exists only in another variant', (kind) => {
    const version = createVersion('8.4.0', { kind, version: '8.12.2', tag: null });
    expect(updateShown(c({ version, updateBadge: 'all' }))).toBe(false);
  });

  it('is false before the first check', () => {
    expect(updateShown(c({ version: null, updateBadge: 'all' }))).toBe(false);
  });
});

describe('statusDetail', () => {
  const detail = (o, kind) => statusDetail(c(o), { kind });
  const WONT_OPEN = "The tile won't open until it's started.";
  const none = { health: null, time: null, exitCode: null, note: null };
  const stopped = { ...none, tone: 'off', title: 'Stopped' };
  it.each([
    [{ state: 'running', status: 'Up 3 days (healthy)' }, 'ok', { ...none, tone: 'ok', title: 'Running', health: 'Healthy', time: 'up 3 days' }],
    [{ state: 'running', status: 'Up 3 days' }, 'update', { ...none, tone: 'ok', title: 'Running', time: 'up 3 days' }],
    [{ state: 'running', status: 'Up Less than a second' }, 'ok', { ...none, tone: 'ok', title: 'Running', time: 'up less than a second' }],
    [{ state: 'running', status: 'Up About a minute (healthy)' }, 'ok', { ...none, tone: 'ok', title: 'Running', health: 'Healthy', time: 'up about a minute' }],
    [{ state: 'running', status: 'Up 5 seconds (health: starting)' }, 'starting', { ...none, tone: 'warn', title: 'Starting', time: 'up 5 seconds' }],
    [{ state: 'restarting', status: 'Restarting (1) 2 seconds ago' }, 'restarting', { ...none, tone: 'warn', title: 'Restarting' }],
    [{ state: 'running', status: 'Up 1h (unhealthy)' }, 'unhealthy', { ...none, tone: 'bad', title: 'Unhealthy' }],
    [{ state: 'exited', status: 'Exited (0) 20 minutes ago' }, 'stopped', { ...stopped, time: '20 minutes ago', exitCode: 0, note: `Exited cleanly. ${WONT_OPEN}` }],
    [{ state: 'exited', status: 'Exited (137) 3 hours ago' }, 'stopped', { ...stopped, time: '3 hours ago', exitCode: 137, note: `Killed, often because it ran out of memory. ${WONT_OPEN}` }],
    [{ state: 'exited', status: 'Exited (126) 2 days ago' }, 'stopped', { ...stopped, time: '2 days ago', exitCode: 126, note: `Its command could not run. ${WONT_OPEN}` }],
    [{ state: 'exited', status: 'Exited (127) 2 days ago' }, 'stopped', { ...stopped, time: '2 days ago', exitCode: 127, note: `Its command was not found. ${WONT_OPEN}` }],
    [{ state: 'exited', status: 'Exited (130) 2 days ago' }, 'stopped', { ...stopped, time: '2 days ago', exitCode: 130, note: `Interrupted, as Ctrl+C does. ${WONT_OPEN}` }],
    [{ state: 'exited', status: 'Exited (255) 2 days ago' }, 'stopped', { ...stopped, time: '2 days ago', exitCode: 255, note: `Exited with an error, or its host or Docker went down. ${WONT_OPEN}` }],
    [{ state: 'exited', status: 'Exited (143) 2 days ago' }, 'stopped', { ...stopped, time: '2 days ago', exitCode: 143, note: `Stopped by a signal, as docker stop does. ${WONT_OPEN}` }],
    [{ state: 'exited', status: 'Exited (1) About an hour ago' }, 'stopped', { ...stopped, time: 'about an hour ago', exitCode: 1, note: `Exited with an error; its logs may say why. ${WONT_OPEN}` }],
    [{ state: 'created', status: 'Created' }, 'stopped', { ...stopped, note: "The container isn't running, so the tile won't open until it's started." }],
    [{ state: 'exited', status: null }, 'stopped', { ...stopped, note: "The container isn't running, so the tile won't open until it's started." }],
    [{ state: 'paused', status: 'Up 1h (Paused)' }, 'paused', { ...none, tone: 'off', title: 'Paused', note: "Processes are frozen, so the tile won't open until it's resumed." }],
    [{ state: 'exited', status: 'Exited (137) 3 hours ago' }, 'offline', { ...none, tone: 'off', title: 'Offline', note: "Porthole can't reach this host, so the tile won't open until it's back." }],
  ])('maps %o (%s)', (o, kind, expected) => {
    expect(detail(o, kind)).toEqual(expected);
  });
});
