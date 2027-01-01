import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import ContainerSettingsHost from '../../components/ContainerSettingsHost';
import { renameEntry, setEntryShowUpdateBadge } from '../../api';
import { createMockContainer, publishedEndpoint, renderInventory, renderWithQuery, createVersion } from '../testUtils';

vi.mock('../../api', () => ({ renameEntry: vi.fn(), setEntryShowUpdateBadge: vi.fn(), selectContainerEndpoint: vi.fn() }));

const source = { id: 'local', name: 'Local', status: 'UP', error: null };
const container = createMockContainer();
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const rename = (value) => {
  fireEvent.click(screen.getByRole('button', { name: 'Rename Test Container' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value } });
  fireEvent.submit(screen.getByRole('textbox', { name: 'Name' }));
};

describe('ContainerSettingsHost', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders nothing until opened', () => {
    const view = renderWithQuery(<ContainerSettingsHost container={container} source={source} open={false} onClose={vi.fn()} />);
    expect(view.container).toBeEmptyDOMElement();
    view.rerender(<ContainerSettingsHost container={container} source={source} open onClose={vi.fn()} />);
    expect(screen.getByRole('dialog')).toHaveTextContent('test-container · Local');
  });

  it.each([
    ['reachable', source, 'Running'],
    ['unreachable', { ...source, status: 'DOWN' }, 'Offline'],
    ['unknown', undefined, 'Offline'],
  ])('shows the status with a source that is %s', (_, given, title) => {
    renderWithQuery(<ContainerSettingsHost container={container} source={given} open onClose={vi.fn()} />);
    expect(document.querySelector('.status-row-title')).toHaveTextContent(title);
  });

  it('follows changes to the container while open', () => {
    const version = createVersion('1.0', { kind: 'CHANGED', version: null, tag: 'latest' });
    const ambiguous = createMockContainer({ version, endpoints: [publishedEndpoint(80, false), publishedEndpoint(443, false)] });
    const view = renderWithQuery(<ContainerSettingsHost container={ambiguous} source={source} open onClose={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'No web UI' })).not.toBeChecked();
    expect(screen.getByText('The image behind this tag was updated')).toBeInTheDocument();
    view.rerender(<ContainerSettingsHost container={{ ...ambiguous, hasWebUi: false, version: createVersion('1.0', { kind: 'REBUILT', version: null, tag: 'latest' }) }} source={source} open onClose={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'No web UI' })).toBeChecked();
    expect(screen.getByText('Same version, rebuilt image')).toBeInTheDocument();
  });

  it('keeps a save running after closing', async () => {
    const write = deferred();
    renameEntry.mockReturnValue(write.promise);
    const fetch = vi.fn().mockResolvedValue({ sources: [source], containers: [container] });
    let open = true;
    const view = renderInventory(data => <ContainerSettingsHost container={data.containers[0]} source={source} open={open} onClose={vi.fn()} />, { sources: [source], containers: [container] }, fetch);
    rename('New');
    open = false;
    act(() => view.queryClient.setQueryData(['dashboard'], data => ({ ...data, revision: 2 })));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => write.resolve());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  });

  it('shows a failed save when reopened', async () => {
    const write = deferred();
    renameEntry.mockReturnValue(write.promise);
    const host = open => <ContainerSettingsHost container={container} source={source} open={open} onClose={vi.fn()} />;
    const view = renderWithQuery(host(true));
    rename('New');
    view.rerender(host(false));
    await act(async () => write.reject(new Error('Disk full')));
    view.rerender(host(true));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save the name: Disk full');
  });

  it('still lists the new version when the badge is off', () => {
    const version = createVersion('1.0', { version: '1.1' });
    const host = overrides => <ContainerSettingsHost container={createMockContainer({ version, ...overrides })} source={source} open onClose={vi.fn()} />;
    const view = renderWithQuery(host());
    expect(document.querySelector('.icon-edit .update-badge')).toBeInTheDocument();
    view.rerender(host({ showUpdateBadge: false }));
    expect(document.querySelector('.icon-edit .update-badge')).toBeNull();
    expect(screen.getByText('Update available')).toHaveClass('image-status--update');
    expect(screen.getByText('1.0')).toBeInTheDocument();
    expect(screen.getByText('1.1')).toBeInTheDocument();
  });

  it('shows a failed badge save when reopened, with the last saved value', async () => {
    const write = deferred();
    setEntryShowUpdateBadge.mockReturnValue(write.promise);
    const host = open => <ContainerSettingsHost container={container} source={source} open={open} onClose={vi.fn()} />;
    const view = renderWithQuery(host(true));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show update badge' }));
    view.rerender(host(false));
    await act(async () => write.reject(new Error('Disk full')));
    view.rerender(host(true));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save: Disk full');
    expect(screen.getByRole('checkbox', { name: 'Show update badge' })).toBeChecked();
  });
});
