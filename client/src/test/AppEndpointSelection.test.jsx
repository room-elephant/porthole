import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { fetchDashboard, renameEntry, selectContainerEndpoint } from '../api';
import { createMockContainer, publishedEndpoint, renderWithQuery, toDashboard } from './testUtils';

vi.mock('../api', () => ({ fetchDashboard: vi.fn(), selectContainerEndpoint: vi.fn(), renameEntry: vi.fn() }));

const source = { id: 'local', name: 'Local', status: 'UP', error: null };
const initial = toDashboard({ sources: [source], containers: [createMockContainer()] });
const refreshed = toDashboard({ sources: [source], containers: [createMockContainer({ endpoints: [publishedEndpoint(8080, false)], hasWebUi: false })] });

describe('App endpoint selection refresh', () => {
  afterEach(() => localStorage.clear());

  it('keeps the dialog and prior inventory after a saved selection fails to refresh, then recovers through GET alone', async () => {
    fetchDashboard.mockResolvedValueOnce(initial).mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(refreshed);
    selectContainerEndpoint.mockResolvedValue(undefined);
    const { queryClient } = renderWithQuery(<App />);
    expect(await screen.findByRole('link', { name: /Test Container/ })).toHaveAttribute('href', 'http://localhost:8080/');
    fireEvent.click(screen.getByRole('button', { name: 'Test Container settings' }));
    fireEvent.click(screen.getByRole('radio', { name: 'No web UI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Selection saved, but containers could not be refreshed. Reload to see the change.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'http://localhost:8080/' })).toBeChecked();
    expect(document.querySelector('.tile-main')).toHaveAttribute('href', 'http://localhost:8080/');
    expect(screen.getByRole('button', { name: /^Local/ })).toBeInTheDocument();
    await act(async () => queryClient.refetchQueries({ queryKey: ['dashboard'] }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByRole('radio', { name: 'No web UI' })).toBeChecked();
    expect(selectContainerEndpoint).toHaveBeenCalledTimes(1);
    expect(fetchDashboard).toHaveBeenCalledTimes(3);
    // Containers without a web UI are hidden by default; the dialog doesn't need the tile.
    expect(screen.queryByRole('button', { name: 'Test Container settings' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('turns the tile into a chip after No web UI is saved while containers without a web UI are shown', async () => {
    localStorage.setItem('porthole_showAll', 'true');
    fetchDashboard.mockReset();
    fetchDashboard.mockResolvedValueOnce(initial).mockResolvedValue(refreshed);
    selectContainerEndpoint.mockReset();
    selectContainerEndpoint.mockResolvedValue(undefined);
    renderWithQuery(<App />);
    await screen.findByRole('link', { name: /Test Container/ });
    fireEvent.click(screen.getByRole('button', { name: 'Test Container settings' }));
    fireEvent.click(screen.getByRole('radio', { name: 'No web UI' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'No web UI' })).toBeChecked());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByRole('button', { name: 'Test Container settings' })).toHaveClass('chip');
  });

  it('opens a saved custom URL from the tile immediately while the dialog stays open', async () => {
    const url = 'https://custom.example.com/';
    const custom = toDashboard({ sources: [source], containers: [createMockContainer({ endpoints: [publishedEndpoint(8080, false), { id: 'custom', source: 'custom', url, selected: true }] })] });
    fetchDashboard.mockReset();
    fetchDashboard.mockResolvedValueOnce(initial).mockResolvedValue(custom);
    selectContainerEndpoint.mockReset();
    selectContainerEndpoint.mockResolvedValue(undefined);
    renderWithQuery(<App />);
    await screen.findByRole('link', { name: /Test Container/ });
    fireEvent.click(screen.getByRole('button', { name: 'Test Container settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add custom URL' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Custom URL' }), { target: { value: url } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(document.querySelector('.tile-main')).toHaveAttribute('href', url));
    expect(selectContainerEndpoint).toHaveBeenCalledWith({ entryId: 'container:local:test-container', selectedEndpoint: { id: 'custom', source: 'custom', url } });
    expect(await screen.findByRole('radio', { name: 'Custom URL' })).toBeChecked();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('App protocol switch', () => {
  const port = (number, selected, url = `http://localhost:${number}/`) => ({ ...publishedEndpoint(number, selected), url, suggestedScheme: 'http' });
  const ports = (...endpoints) => toDashboard({ sources: [source], containers: [createMockContainer({ endpoints })] });
  const openWith = async (before, after) => {
    fetchDashboard.mockReset();
    fetchDashboard.mockResolvedValueOnce(before).mockResolvedValue(after);
    selectContainerEndpoint.mockReset();
    renameEntry.mockReset();
    renderWithQuery(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Test Container settings' }));
  };

  /** Holds the next save open and takes focus away, as a browser does when the list is disabled for the save. */
  const holdSave = () => {
    let finish;
    selectContainerEndpoint.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    return {
      loseFocus: async () => {
        await waitFor(() => expect(document.querySelector('.endpoint-selection')).toBeDisabled());
        act(() => document.activeElement.blur());
      },
      finish: () => act(async () => finish()),
    };
  };
  const https = () => screen.getByRole('button', { name: 'https' });
  const httpsPort = port(9443, true, 'https://localhost:9443/');

  it('opens the switched URL from the tile and returns focus to the switch', async () => {
    const user = userEvent.setup();
    await openWith(ports(port(9443, true)), ports(httpsPort));
    const save = holdSave();
    await user.click(https());
    await save.loseFocus();
    await save.finish();
    await waitFor(() => expect(document.querySelector('.tile-main')).toHaveAttribute('href', 'https://localhost:9443/'));
    await waitFor(() => expect(https()).toHaveFocus());
    expect(https()).toHaveAttribute('aria-pressed', 'true');
  });

  it('returns focus to a port selected in the list', async () => {
    const user = userEvent.setup();
    await openWith(ports(port(8080, true), port(9443, false)), ports(port(8080, false), port(9443, true)));
    const save = holdSave();
    await user.click(screen.getByRole('radio', { name: 'http://localhost:9443/' }));
    await save.loseFocus();
    await save.finish();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'http://localhost:9443/' })).toBeChecked());
    await waitFor(() => expect(screen.getByRole('radio', { name: 'http://localhost:9443/' })).toHaveFocus());
  });

  it('returns focus to the switch when it closed the custom URL panel', async () => {
    const user = userEvent.setup();
    await openWith(ports(port(9443, true)), ports(httpsPort));
    const save = holdSave();
    await user.click(screen.getByRole('button', { name: 'Add custom URL' }));
    // The panel has a switch of its own.
    const row = screen.getByRole('radio', { name: 'http://localhost:9443/' }).closest('.endpoint-option');
    await user.click(within(row).getByRole('button', { name: 'https' }));
    await save.loseFocus();
    await save.finish();
    await waitFor(() => expect(https()).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(https()).toHaveFocus());
  });

  it('returns focus to the switch after a click on an empty part of the dialog', async () => {
    const user = userEvent.setup();
    await openWith(ports(port(9443, true)), ports(httpsPort));
    const save = holdSave();
    await user.click(https());
    await save.loseFocus();
    await user.click(screen.getByRole('heading', { name: 'Status' }));
    expect(document.querySelector('.modal-content')).toHaveFocus();
    await save.finish();
    await waitFor(() => expect(https()).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(https()).toHaveFocus());
  });

  it('leaves focus alone when the user started renaming during the save', async () => {
    const user = userEvent.setup();
    await openWith(ports(port(9443, true)), ports(httpsPort));
    const save = holdSave();
    await user.click(https());
    await save.loseFocus();
    await user.click(screen.getByRole('button', { name: 'Rename Test Container' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Port');
    await save.finish();
    await waitFor(() => expect(https()).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    expect(renameEntry).not.toHaveBeenCalled();
  });
});

describe('App container settings', () => {
  const other = createMockContainer({ name: 'other', displayName: 'Other' });
  const custom = 'https://custom.example.com/';
  const web = createMockContainer();
  const bare = createMockContainer({ endpoints: [], hasEndpoints: false });
  const afterNone = createMockContainer({ endpoints: [publishedEndpoint(8080, false)], hasWebUi: false });
  const afterCustom = createMockContainer({ endpoints: [{ id: 'custom', source: 'custom', url: custom, selected: true }] });
  const dashboard = (...containers) => toDashboard({ sources: [source], containers });
  const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
  const card = name => screen.getByRole('button', { name: `${name} settings` });
  const open = async (name = 'Test Container') => {
    const button = await screen.findByRole('button', { name: `${name} settings` });
    button.focus();
    fireEvent.click(button);
  };
  const close = () => fireEvent.keyDown(document, { key: 'Escape' });
  const chooseNone = () => fireEvent.click(screen.getByRole('radio', { name: 'No web UI' }));
  const rename = (from, to) => {
    fireEvent.click(screen.getByRole('button', { name: `Rename ${from}` }));
    const input = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.change(input, { target: { value: to } });
    fireEvent.submit(input);
  };

  beforeEach(() => {
    localStorage.setItem('porthole_showAll', 'true');
    fetchDashboard.mockReset();
    selectContainerEndpoint.mockReset();
    selectContainerEndpoint.mockResolvedValue(undefined);
    renameEntry.mockReset();
  });

  it('shows a failed save without closing the dialog or changing the tile', async () => {
    fetchDashboard.mockResolvedValue(dashboard(web));
    selectContainerEndpoint.mockRejectedValue(new Error('Read-only filesystem'));
    renderWithQuery(<App />);
    await open();
    chooseNone();
    expect(await screen.findByRole('alert')).toHaveTextContent('Read-only filesystem');
    expect(screen.getByRole('radio', { name: /localhost:8080/ })).toBeChecked();
    close();
    expect(screen.getByRole('link', { name: /Test Container/ })).toBeInTheDocument();
  });

  it("keeps each container's failed save when another container's settings are opened in between", async () => {
    fetchDashboard.mockResolvedValue(dashboard(web, other));
    const write = deferred();
    renameEntry.mockReturnValue(write.promise);
    renderWithQuery(<App />);
    await open();
    rename('Test Container', 'New');
    close();
    await open('Other');
    await act(async () => write.reject(new Error('Disk full')));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    close();
    await open();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save the name: Disk full');
  });

  it('closes when the container disappears, focusing Settings', async () => {
    fetchDashboard.mockResolvedValueOnce(dashboard(web, other)).mockResolvedValue(dashboard(other));
    const { queryClient } = renderWithQuery(<App />);
    await open();
    await act(async () => queryClient.refetchQueries({ queryKey: ['dashboard'] }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus();
  });

  it('returns focus to the container after its tile became a chip', async () => {
    fetchDashboard.mockResolvedValueOnce(dashboard(web)).mockResolvedValue(dashboard(afterNone));
    renderWithQuery(<App />);
    await open();
    chooseNone();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'No web UI' })).toBeChecked());
    close();
    expect(card('Test Container')).toHaveClass('chip');
    expect(card('Test Container')).toHaveFocus();
  });

  it.each([
    ['tile to chip', 'PATCH'], ['tile to chip', 'GET'],
    ['chip to tile', 'PATCH'], ['chip to tile', 'GET'],
  ])('moves focus from %s when closed during the %s', async (direction, closeDuring) => {
    const fromChip = direction === 'chip to tile';
    const write = deferred();
    const read = deferred();
    selectContainerEndpoint.mockReturnValue(write.promise);
    fetchDashboard.mockResolvedValueOnce(dashboard(fromChip ? bare : web)).mockReturnValue(read.promise);
    renderWithQuery(<App />);
    await open();
    if (fromChip) {
      fireEvent.click(screen.getByRole('button', { name: 'Add custom URL' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Custom URL' }), { target: { value: custom } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    } else {
      chooseNone();
    }
    await waitFor(() => expect(selectContainerEndpoint).toHaveBeenCalledTimes(1));
    if (closeDuring === 'GET') await act(async () => write.resolve());
    close();
    expect(card('Test Container')).toHaveFocus();
    expect(card('Test Container')).toHaveClass(fromChip ? 'chip' : 'tile-menu');
    if (closeDuring === 'PATCH') await act(async () => write.resolve());
    await act(async () => read.resolve(dashboard(fromChip ? afterCustom : afterNone)));
    await waitFor(() => expect(card('Test Container')).toHaveClass(fromChip ? 'tile-menu' : 'chip'));
    expect(card('Test Container')).toHaveFocus();
  });

  it.each(['focus', 'pointer'])('does not take focus back once the user moved elsewhere by %s', async (how) => {
    const read = deferred();
    fetchDashboard.mockResolvedValueOnce(dashboard(web, other)).mockReturnValue(read.promise);
    renderWithQuery(<App />);
    await open();
    chooseNone();
    await waitFor(() => expect(fetchDashboard).toHaveBeenCalledTimes(2));
    close();
    if (how === 'focus') {
      card('Other').focus();
    } else {
      fireEvent.pointerDown(document.body);
      document.activeElement.blur();
    }
    await act(async () => read.resolve(dashboard(afterNone, other)));
    await waitFor(() => expect(card('Test Container')).toHaveClass('chip'));
    expect(how === 'focus' ? card('Other') : document.body).toHaveFocus();
  });
});
