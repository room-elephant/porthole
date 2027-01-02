import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import ContainerSettings from '../../components/ContainerSettings';
import ContainerTile from '../../components/ContainerTile';
import { renameEntry } from '../../api';
import { createMockContainer, publishedEndpoint, renderCardWithSettings, renderWithQuery } from '../testUtils';

vi.mock('../../api', () => ({
  fetchIconLibrary: vi.fn(),
  selectContainerEndpoint: vi.fn(),
  selectEntryIcon: vi.fn(),
  uploadEntryIcon: vi.fn(),
  renameEntry: vi.fn(),
}));

const container = createMockContainer({
  name: 'smh-sonarr-1',
  displayName: 'TV',
  defaultName: 'sonarr',
  endpoints: [publishedEndpoint(80)],
});
const nameActions = (overrides = {}) => ({
  rename: vi.fn(),
  clearError: vi.fn(),
  isSaving: false,
  saveError: null,
  refreshError: null,
  ...overrides,
});
const props = (overrides = {}) => ({
  container,
  sourceName: 'Walker',
  status: { kind: 'ok', dot: 'ok', label: '' },
  showUpdate: false,
  selectedEndpointId: 'published-port:80',
  onClose: vi.fn(),
  onSelectEndpoint: vi.fn(),
  updateBadge: { choose: vi.fn(), isSaving: false, saveError: null, refreshError: null },
  favoriting: { setFavorite: vi.fn(), isSaving: false, saveError: null, refreshError: null },
  hiding: { setHidden: vi.fn(), isSaving: false, saveError: null, refreshError: null },
  icon: { selectIcon: vi.fn(), uploadIcon: vi.fn(), retry: vi.fn(), clearError: vi.fn(), isSaving: false, saveError: null, refreshError: null },
  name: nameActions(),
  ...overrides,
});
const input = () => screen.getByRole('textbox', { name: 'Name' });
const rename = (value) => {
  fireEvent.click(screen.getByRole('button', { name: 'Rename TV' }));
  fireEvent.change(input(), { target: { value } });
  fireEvent.submit(input());
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.useRealTimers());

describe('Renaming a container in its settings', () => {
  it('titles the dialog with the name and a Rename pencil beside the icon pencil', () => {
    renderWithQuery(<ContainerSettings {...props()} />);
    expect(screen.getByRole('dialog', { name: 'TV' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rename TV' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change icon for TV' })).toBeInTheDocument();
  });

  it('saves a typed name', () => {
    const name = nameActions();
    renderWithQuery(<ContainerSettings {...props({ name })} />);
    rename(' Movies ');
    expect(name.rename).toHaveBeenCalledWith('Movies', { onSaved: expect.any(Function) });
  });

  it('resets to the default name, not the Docker name', () => {
    const name = nameActions();
    renderWithQuery(<ContainerSettings {...props({ name })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename TV' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset to sonarr' }));
    expect(name.rename).toHaveBeenCalledExactlyOnceWith(null, { onSaved: expect.any(Function) });
  });

  it('offers no reset for a container that has its default name', () => {
    renderWithQuery(<ContainerSettings {...props({ container: { ...container, displayName: 'sonarr' } })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename sonarr' }));
    expect(screen.queryByRole('button', { name: /Reset/ })).not.toBeInTheDocument();
  });

  it('keeps the name automatic when the default name is typed', () => {
    const name = nameActions();
    renderWithQuery(<ContainerSettings {...props({ name })} />);
    rename('sonarr');
    expect(name.rename).toHaveBeenCalledExactlyOnceWith(null, { onSaved: expect.any(Function) });
  });

  it('announces the new name for 4 seconds', async () => {
    const name = nameActions();
    renderWithQuery(<ContainerSettings {...props({ name })} />);
    rename('Movies');
    vi.useFakeTimers();
    await act(async () => { name.rename.mock.calls[0][1].onSaved(); });
    expect(screen.getByText('Name updated')).toHaveRole('status');
    await act(async () => { vi.advanceTimersByTime(4000); });
    expect(screen.queryByText('Name updated')).not.toBeInTheDocument();
    expect(document.querySelector('.title-line')).toHaveTextContent('smh-sonarr-1 · Walker');
  });

  it('explains a failed save', () => {
    renderWithQuery(<ContainerSettings {...props({ name: nameActions({ saveError: new Error('Network Error') }) })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save the name: Network Error');
  });

  it('explains a saved name whose refresh failed, instead of announcing it', async () => {
    const name = nameActions();
    const { rerender } = renderWithQuery(<ContainerSettings {...props({ name })} />);
    rename('Movies');
    await act(async () => { name.rename.mock.calls[0][1].onSaved(); });
    rerender(<ContainerSettings {...props({ name: { ...name, refreshError: new Error('offline') } })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Name saved, but containers could not be refreshed. Reload to see the change.');
    expect(screen.queryByText('Name updated')).not.toBeInTheDocument();
  });

  it('disables the pencil while a rename saves', () => {
    renderWithQuery(<ContainerSettings {...props({ name: nameActions({ isSaving: true }) })} />);
    expect(screen.getByRole('button', { name: 'Rename TV' })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Renaming a container from a tile', () => {
  const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
  const inventory = { sources: [], containers: [container] };
  const openSettings = () => fireEvent.click(screen.getAllByRole('button', { name: /settings/i })[0]);

  it('keeps saving after the dialog closes, and the tile shows the new name', async () => {
    const write = deferred();
    renameEntry.mockReturnValue(write.promise);
    const updated = { ...inventory, containers: [{ ...container, displayName: 'Movies' }] };
    const fetch = vi.fn().mockResolvedValue(updated);
    renderCardWithSettings((data, open) => <ContainerTile container={data.containers[0]} onOpenSettings={open} />, inventory, fetch);
    openSettings();
    rename('Movies');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    write.resolve();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(await screen.findByText('Movies')).toBeInTheDocument();
    expect(renameEntry).toHaveBeenCalledWith({ entryId: 'container:local:smh-sonarr-1', name: 'Movies' });
  });

  it('keeps what is typed when a poll brings another name', () => {
    const { rerender } = renderWithQuery(<ContainerSettings {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename TV' }));
    fireEvent.change(input(), { target: { value: 'Mov' } });
    rerender(<ContainerSettings {...props({ container: { ...container, displayName: 'Other' } })} />);
    expect(input()).toHaveValue('Mov');
  });
});
