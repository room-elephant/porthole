import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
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
const toggle = () => screen.getByRole('checkbox', { name: 'Hide from dashboard' });
const notice = () => document.querySelector('.hidden-notice');
const close = () => fireEvent.keyDown(document, { key: 'Escape' });
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(20); });
const openTile = async (name) => {
  const button = await screen.findByRole('button', { name: `${name} settings` });
  button.focus();
  fireEvent.click(button);
};
const hideFromTile = async (name) => {
  await openTile(name);
  fireEvent.click(toggle());
  await waitFor(() => expect(toggle()).toBeChecked());
};

beforeEach(() => {
  fetchDashboard.mockImplementation(async () => toDashboard({ sources: [local], containers }));
  setEntryHidden.mockImplementation(async request => saveHidden(request));
});
afterEach(() => vi.useRealTimers());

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

  it('keeps the dialog open after hiding, then offers Undo on close', async () => {
    serve(web, db);
    renderWithQuery(<App />);
    await hideFromTile('Postgres');
    expect(setEntryHidden).toHaveBeenCalledExactlyOnceWith({ entryId: db.entryId, hidden: true });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(notice()).toBeNull();
    close();
    expect(card('Postgres')).toBeNull();
    expect(notice()).toHaveTextContent('Postgres hidden');
    expect(within(notice()).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('offers nothing when settings close without hiding', async () => {
    serve(web, db);
    renderWithQuery(<App />);
    await openTile('Postgres');
    close();
    expect(notice()).toBeNull();
  });

  it('moves focus to Settings when the hidden tile is gone', async () => {
    serve(web, db);
    renderWithQuery(<App />);
    await hideFromTile('Postgres');
    close();
    expect(settingsButton()).toHaveFocus();
  });

  it('Undo brings the container back and focuses it', async () => {
    serve(web, db);
    renderWithQuery(<App />);
    await hideFromTile('Postgres');
    close();
    const undo = screen.getByRole('button', { name: 'Undo' });
    undo.focus();
    fireEvent.click(undo);
    await waitFor(() => expect(card('Postgres')).toBeInTheDocument());
    expect(setEntryHidden).toHaveBeenLastCalledWith({ entryId: db.entryId, hidden: false });
    expect(notice()).toBeNull();
    expect(card('Postgres')).toHaveFocus();
  });

  it('offers Undo when the hide is confirmed after closing', async () => {
    const write = deferred();
    setEntryHidden.mockImplementation(request => write.promise.then(() => saveHidden(request)));
    serve(web, db);
    renderWithQuery(<App />);
    await openTile('Postgres');
    fireEvent.click(toggle());
    close();
    expect(notice()).toBeNull();
    await act(async () => write.resolve());
    await waitFor(() => expect(notice()).toHaveTextContent('Postgres hidden'));
    expect(settingsButton()).toHaveFocus();
  });

  it('offers nothing when the hide failed after closing', async () => {
    const write = deferred();
    setEntryHidden.mockReturnValue(write.promise);
    serve(web, db);
    const { queryClient } = renderWithQuery(<App />);
    await openTile('Postgres');
    fireEvent.click(toggle());
    close();
    await act(async () => write.reject(new Error('Disk full')));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(notice()).toBeNull();
    // Hidden later by someone else: not this user's to undo.
    serve(web, hide(db));
    await act(async () => queryClient.refetchQueries({ queryKey: ['dashboard'] }));
    await waitFor(() => expect(card('Postgres')).toBeNull());
    expect(notice()).toBeNull();
  });

  it('keeps the notice and says so when Undo fails', async () => {
    serve(web, db);
    renderWithQuery(<App />);
    await hideFromTile('Postgres');
    close();
    setEntryHidden.mockRejectedValue(new Error('Disk full'));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(notice()).toHaveTextContent('Could not unhide Postgres'));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
  });

  it('removes the notice after 8 seconds, but not while it is hovered or focused', async () => {
    vi.useFakeTimers();
    serve(web, db);
    renderWithQuery(<App />);
    await flush();
    fireEvent.click(card('Postgres'));
    fireEvent.click(toggle());
    await flush();
    close();
    const wait = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    await wait(7900);
    expect(notice()).not.toBeNull();
    fireEvent.mouseEnter(notice());
    await wait(20000);
    expect(notice()).not.toBeNull();
    fireEvent.mouseLeave(notice());
    act(() => screen.getByRole('button', { name: 'Undo' }).focus());
    await wait(20000);
    expect(notice()).not.toBeNull();
    act(() => screen.getByRole('button', { name: 'Undo' }).blur());
    await wait(7900);
    expect(notice()).not.toBeNull();
    await wait(200);
    expect(notice()).toBeNull();
  });
});

describe('Undo more than once', () => {
  const wait = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const hideNow = async (name) => {
    fireEvent.click(card(name));
    fireEvent.click(toggle());
    await flush();
  };
  const undoWithTheMouse = async () => {
    const undo = screen.getByRole('button', { name: 'Undo' });
    fireEvent.mouseEnter(notice());
    act(() => undo.focus());
    fireEvent.click(undo);
    await flush();
    await flush();
    expect(notice()).toBeNull();
  };
  const start = async () => {
    vi.useFakeTimers();
    serve(web, db);
    const view = renderWithQuery(<App />);
    await flush();
    return view;
  };

  it('times out again after hiding the same container again, and waits for the dialog to close', async () => {
    await start();
    await hideNow('Postgres');
    close();
    await undoWithTheMouse();
    await hideNow('Postgres');
    expect(notice()).toBeNull();
    close();
    expect(notice()).toHaveTextContent('Postgres hidden');
    await wait(8100);
    expect(notice()).toBeNull();
  });

  it('offers nothing when someone else hides the container after an Undo', async () => {
    const { queryClient } = await start();
    await hideNow('Postgres');
    close();
    await undoWithTheMouse();
    serve(web, hide(db));
    await act(async () => { queryClient.refetchQueries({ queryKey: ['dashboard'] }); await vi.advanceTimersByTimeAsync(20); });
    expect(card('Postgres')).toBeNull();
    expect(notice()).toBeNull();
  });

  it('survives a look at another container, from its tile or the hidden list', async () => {
    await start();
    await hideNow('Postgres');
    close();
    fireEvent.click(card('Web'));
    close();
    expect(notice()).toHaveTextContent('Postgres hidden');
    fireEvent.click(settingsButton());
    fireEvent.click(screen.getByRole('button', { name: /^Hidden containers/ }));
    fireEvent.click(card('Postgres'));
    close();
    close();
    expect(notice()).toHaveTextContent('Postgres hidden');
  });

  it('does not come back when the container was removed and returns', async () => {
    const { queryClient } = await start();
    const refetch = () => act(async () => { queryClient.refetchQueries({ queryKey: ['dashboard'] }); await vi.advanceTimersByTimeAsync(20); });
    await hideNow('Postgres');
    close();
    expect(notice()).toHaveTextContent('Postgres hidden');
    serve(web);
    await refetch();
    expect(notice()).toBeNull();
    serve(web, hide(db));
    await refetch();
    expect(notice()).toBeNull();
  });

  it('offers nothing when settings close while an unhide is saving', async () => {
    await start();
    await hideNow('Postgres');
    const write = deferred();
    setEntryHidden.mockImplementation(request => write.promise.then(() => saveHidden(request)));
    fireEvent.click(toggle());
    await flush();
    close();
    expect(notice()).toBeNull();
    await act(async () => write.resolve());
    await flush();
    expect(card('Postgres')).toBeInTheDocument();
    expect(notice()).toBeNull();
  });

  it('ends when the container is unhidden from settings opened from the list', async () => {
    await start();
    await hideNow('Postgres');
    close();
    fireEvent.click(settingsButton());
    fireEvent.click(screen.getByRole('button', { name: /^Hidden containers/ }));
    fireEvent.click(card('Postgres'));
    setEntryHidden.mockReturnValue(deferred().promise);
    fireEvent.click(toggle());
    await flush();
    close();
    close();
    expect(notice()).toBeNull();
  });

  it('is replaced when another container is hidden', async () => {
    await start();
    await hideNow('Postgres');
    close();
    await hideNow('Web');
    close();
    expect(notice()).toHaveTextContent('Web hidden');
  });
});

describe('The hidden list in the app settings', () => {
  const list = () => screen.queryByRole('button', { name: /^Hidden containers/ });
  const openList = async () => {
    await screen.findByText('Web');
    settingsButton().focus();
    fireEvent.click(settingsButton());
    fireEvent.click(list());
  };
  const appSettings = () => screen.queryByRole('dialog', { name: 'Settings' });

  it("opens a hidden container's settings and returns to the open list", async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await openList();
    fireEvent.click(card('Postgres'));
    expect(toggle()).toBeChecked();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(appSettings()).toBeInTheDocument();
    expect(list()).toHaveAttribute('aria-expanded', 'true');
    expect(card('Postgres')).toBeInTheDocument();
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

  it('starts collapsed again the next time', async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await openList();
    close();
    fireEvent.click(settingsButton());
    expect(list()).toHaveAttribute('aria-expanded', 'false');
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
    await waitFor(() => expect(list()).toHaveTextContent('Hidden containers (1)'));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(list()).toHaveFocus();
    unhide('Redis');
    await waitFor(() => expect(list()).not.toBeInTheDocument());
    expect(appSettings()).toContainElement(document.activeElement);
    close();
    expect(screen.getByRole('link', { name: /Postgres/ })).toBeInTheDocument();
    expect(notice()).toBeNull();
  });

  it('does not offer Undo for a container opened from the list', async () => {
    serve(web, hide(db));
    renderWithQuery(<App />);
    await openList();
    fireEvent.click(card('Postgres'));
    close();
    close();
    expect(notice()).toBeNull();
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
    expect(toggle()).toBeChecked();
    close();
    expect(box()).toHaveValue('postgres');
    expect(card('Postgres')).toHaveFocus();
    expect(notice()).toBeNull();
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
