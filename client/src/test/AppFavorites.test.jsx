import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { fetchDashboard, setEntryFavorite } from '../api';
import { createMockContainer, renderWithQuery, toDashboard } from './testUtils';

vi.mock('../api', () => ({ fetchDashboard: vi.fn(), setEntryFavorite: vi.fn() }));

const local = { id: 'local', name: 'Local', status: 'UP', error: null };
const web = createMockContainer({ name: 'web', displayName: 'Web' });
const router = { id: `link:${'a'.repeat(32)}`, name: 'Router', url: 'http://router/', stack: null };

/** A server that remembers the favorites. */
let favorites;
const saveFavorite = ({ entryId, favorite }) => {
  favorites = favorite ? [...favorites, entryId] : favorites.filter(id => id !== entryId);
};
const close = () => fireEvent.keyDown(document, { key: 'Escape' });
const section = () => screen.queryByRole('region', { name: 'Favorites' });
const add = () => screen.getByRole('button', { name: 'Add to favorites' });
const remove = () => screen.getByRole('button', { name: 'Remove from favorites' });
const open = async (label) => {
  const menu = (await screen.findAllByRole('button', { name: label })).at(-1);
  menu.focus();
  fireEvent.click(menu);
};

beforeEach(() => {
  localStorage.clear();
  favorites = [];
  const marked = item => ({ ...item, favorite: favorites.includes(item.entryId ?? item.id) });
  fetchDashboard.mockImplementation(async () => toDashboard({ sources: [local], containers: [marked(web)], links: [marked(router)] }));
  setEntryFavorite.mockImplementation(async request => saveFavorite(request));
});

describe.each([['a container', 'Web settings', 'Web'], ['a link', 'Router link settings', 'Router']])('Favoriting %s', (_, label, name) => {
  const menuInFavorites = () => within(section()).getByRole('button', { name: label });

  it('moves its tile with the dialog still open, and closing focuses it there', async () => {
    renderWithQuery(<App />);
    await open(label);
    fireEvent.click(add());
    await waitFor(() => expect(remove()).toBeInTheDocument());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.querySelectorAll('.tile')).toHaveLength(2);
    expect(section()).toHaveTextContent(name);
    close();
    await waitFor(() => expect(menuInFavorites()).toHaveFocus());
  });

  it('focuses the tile when it moves after the dialog closed', async () => {
    let finish;
    setEntryFavorite.mockImplementation(request => new Promise((resolve) => { finish = () => { saveFavorite(request); resolve(); }; }));
    renderWithQuery(<App />);
    await open(label);
    fireEvent.click(add());
    await waitFor(() => expect(finish).toBeDefined());
    close();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(section()).not.toBeInTheDocument();
    await act(async () => finish());
    await waitFor(() => expect(section()).toBeInTheDocument());
    await waitFor(() => expect(menuInFavorites()).toHaveFocus());
  });

  it('says so when it is saved but the dashboard cannot be read again', async () => {
    renderWithQuery(<App />);
    await open(label);
    fetchDashboard.mockRejectedValue(new Error('down'));
    fireEvent.click(add());
    expect(await screen.findByRole('alert')).toHaveTextContent('Saved, but containers could not be refreshed.');
    expect(setEntryFavorite).toHaveBeenCalledTimes(1);
  });

  it('removes the section with its last favorite', async () => {
    favorites = [name === 'Web' ? web.entryId : router.id];
    renderWithQuery(<App />);
    await open(label);
    expect(section()).toBeInTheDocument();
    fireEvent.click(remove());
    await waitFor(() => expect(section()).not.toBeInTheDocument());
    expect(screen.getByText(name, { selector: '.tile-name' })).toBeInTheDocument();
  });
});
