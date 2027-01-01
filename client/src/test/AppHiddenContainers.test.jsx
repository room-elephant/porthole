import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { fetchDashboard, setEntryHidden } from '../api';
import { createMockContainer, renderWithQuery, toDashboard } from './testUtils';

vi.mock('../api', () => ({ fetchDashboard: vi.fn(), setEntryHidden: vi.fn() }));

const local = { id: 'local', name: 'Local', status: 'UP', error: null };
const web = createMockContainer({ name: 'web', displayName: 'Web' });
const db = createMockContainer({ name: 'db', displayName: 'Postgres' });
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

/** A server that remembers what was hidden. */
let containers;
const serve = (...list) => { containers = list; };
const hide = (container) => ({ ...container, hidden: true });
const saveHidden = ({ entryId, hidden }) => {
  containers = containers.map(container => (container.entryId === entryId ? { ...container, hidden } : container));
};
const settingsButton = () => screen.getByRole('button', { name: 'Settings' });
const card = name => screen.queryByRole('button', { name: `${name} settings` });
const toggle = () => screen.getByRole('button', { name: 'Hide from dashboard' });
const showAgain = () => screen.getByRole('button', { name: 'Show on dashboard' });
const close = () => fireEvent.keyDown(document, { key: 'Escape' });
const openTile = async (name) => {
  const button = await screen.findByRole('button', { name: `${name} settings` });
  button.focus();
  fireEvent.click(button);
};
const hideFromTile = async (name) => {
  await openTile(name);
  fireEvent.click(toggle());
  await waitFor(() => expect(showAgain()).toBeInTheDocument());
};

beforeEach(() => {
  fetchDashboard.mockImplementation(async () => toDashboard({ sources: [local], containers }));
  setEntryHidden.mockImplementation(async request => saveHidden(request));
});

describe('Hiding a container', () => {
  it('leaves hidden containers off the dashboard and out of the counts', async () => {
    localStorage.setItem('porthole_showAll', 'true');
    localStorage.setItem('porthole_showStopped', 'true');
    serve(web, hide(db));
    renderWithQuery(<App />);
    expect(await screen.findByText('Web')).toBeInTheDocument();
    expect(screen.queryByText('Postgres')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Local/ }).querySelector('.pill-count')).toHaveTextContent(/^1$/);
    expect(document.querySelector('.section-meta')).toHaveTextContent('1 container');
  });

  it('keeps the dialog open after hiding, and closing it only leaves the dashboard without the tile', async () => {
    serve(web, db);
    renderWithQuery(<App />);
    await hideFromTile('Postgres');
    expect(setEntryHidden).toHaveBeenCalledExactlyOnceWith({ entryId: db.entryId, hidden: true });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    close();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(card('Postgres')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(settingsButton()).toHaveFocus();
  });

  it('removes the tile when the hide is confirmed after closing', async () => {
    const write = deferred();
    setEntryHidden.mockImplementation(request => write.promise.then(() => saveHidden(request)));
    serve(web, db);
    renderWithQuery(<App />);
    await openTile('Postgres');
    fireEvent.click(toggle());
    close();
    expect(card('Postgres')).toBeInTheDocument();
    await act(async () => write.resolve());
    await waitFor(() => expect(card('Postgres')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(settingsButton()).toHaveFocus();
  });

  it('keeps the tile when the hide fails after closing', async () => {
    const write = deferred();
    setEntryHidden.mockReturnValue(write.promise);
    serve(web, db);
    const { queryClient } = renderWithQuery(<App />);
    await openTile('Postgres');
    fireEvent.click(toggle());
    close();
    await act(async () => write.reject(new Error('Disk full')));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(card('Postgres')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });
});

describe('The hidden list in the app settings', () => {
  const list = () => screen.queryByRole('list', { name: 'Hidden containers' });
  const openList = async () => {
    await screen.findByText('Web');
    settingsButton().focus();
    fireEvent.click(settingsButton());
  };
  const dashboardSection = () => screen.getByRole('heading', { name: 'Dashboard' }).closest('section');
  const appSettings = () => screen.queryByRole('dialog', { name: 'Settings' });

  it("opens a hidden container's settings and returns to the list", async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await openList();
    fireEvent.click(card('Postgres'));
    expect(showAgain()).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(appSettings()).toBeInTheDocument();
    expect(within(list()).getByRole('button', { name: 'Postgres settings' })).toBeInTheDocument();
  });

  it('Escape in those settings closes only them, and then the app settings', async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await openList();
    fireEvent.click(card('Postgres'));
    close();
    expect(appSettings()).toBeInTheDocument();
    close();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(settingsButton()).toHaveFocus();
  });

  it("has Porthole's own container like any other", async () => {
    serve(web, hide(createMockContainer({ name: 'porthole', displayName: 'Porthole', self: true })));
    renderWithQuery(<App />);
    await openList();
    fireEvent.click(within(list()).getByRole('button', { name: 'Unhide Porthole' }));
    await waitFor(() => expect(list()).not.toBeInTheDocument());
    close();
    expect(screen.getByRole('link', { name: /Porthole/ })).toBeInTheDocument();
  });

  it('returns to the app settings when the container disappears', async () => {
    serve(web, hide(db));
    const { queryClient } = renderWithQuery(<App />);
    await openList();
    fireEvent.click(card('Postgres'));
    serve(web);
    await act(async () => queryClient.refetchQueries({ queryKey: ['dashboard'] }));
    await waitFor(() => expect(appSettings()).toBeInTheDocument());
    expect(list()).not.toBeInTheDocument();
  });

  it('unhiding removes the row and shows the tile, with nothing else to switch', async () => {
    const cache = createMockContainer({ name: 'cache', displayName: 'Redis' });
    serve(web, hide(db), hide(cache));
    renderWithQuery(<App />);
    await openList();
    const unhide = name => {
      const button = screen.getByRole('button', { name: `Unhide ${name}` });
      button.focus();
      fireEvent.click(button);
    };
    unhide('Postgres');
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(1));
    expect(dashboardSection()).toHaveFocus();
    unhide('Redis');
    await waitFor(() => expect(list()).not.toBeInTheDocument());
    expect(dashboardSection()).toHaveFocus();
    close();
    expect(screen.getByRole('link', { name: /Postgres/ })).toBeInTheDocument();
  });
});

describe('Hidden containers in a search', () => {
  const box = () => screen.getByRole('searchbox', { name: 'Filter containers and links' });
  const search = async (value) => {
    await screen.findByRole('button', { name: /^Local/ });
    fireEvent.change(box(), { target: { value } });
  };

  it('lists hidden matches when nothing visible matches', async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await search('postgres');
    expect(screen.getByText('1 hidden container matches')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map(row => row.textContent)).toEqual(['PostgresLocalUnhide']);
  });

  it('counts several, saying which would still not be shown', async () => {
    serve(web, hide(db), hide(createMockContainer({ name: 'db2', displayName: 'Postgres 2', state: 'exited' })));
    renderWithQuery(<App />);
    await search('postgres');
    expect(screen.getByText('2 hidden containers match')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Local · stopped, not shown');
  });

  it('does not mention hidden matches when something visible matches', async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await search('test-image');
    expect(screen.getByText('Web')).toBeInTheDocument();
    expect(screen.queryByText(/hidden container/)).not.toBeInTheDocument();
  });

  it('returns to the same search after closing settings opened from it', async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await search('postgres');
    card('Postgres').focus();
    fireEvent.click(card('Postgres'));
    expect(showAgain()).toBeInTheDocument();
    close();
    expect(box()).toHaveValue('postgres');
    expect(card('Postgres')).toHaveFocus();
  });

  it('unhiding shows the tile in the results and focuses it', async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await search('postgres');
    const unhide = screen.getByRole('button', { name: 'Unhide Postgres' });
    unhide.focus();
    fireEvent.click(unhide);
    expect(await screen.findByRole('link', { name: /Postgres/ })).toBeInTheDocument();
    expect(card('Postgres')).toHaveFocus();
  });
});

describe('A dashboard with everything hidden', () => {
  it('says so for a host', async () => {
    serve(hide(web), hide(db));
    renderWithQuery(<App />);
    expect(await screen.findByRole('heading', { name: 'Nothing shown on Local' })).toBeInTheDocument();
  });

  it('says so in Stack view', async () => {
    localStorage.setItem('porthole_groupBy', '"stack"');
    serve(hide(web));
    renderWithQuery(<App />);
    expect(await screen.findByRole('heading', { name: 'No containers shown' })).toBeInTheDocument();
    expect(screen.getByText('Your containers are hidden. Bring them back from Settings → Hidden containers.')).toBeInTheDocument();
  });

  it('keeps the usual message when the hidden container would not be shown anyway', async () => {
    serve(hide({ ...db, state: 'exited' }));
    renderWithQuery(<App />);
    expect(await screen.findByRole('heading', { name: 'Nothing running on Local yet' })).toBeInTheDocument();
  });
});
