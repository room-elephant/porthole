import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import AppSettings from '../../components/AppSettings';
import { startVersionCheck } from '../../api';
import { createMockContainer, renderWithQuery } from '../testUtils';

vi.mock('../../api', () => ({ startVersionCheck: vi.fn(), createLink: vi.fn() }));

describe('AppSettings', () => {
  const defaultProps = {
    showStopped: false,
    showAll: false,
    onToggleShowStopped: vi.fn(),
    onToggleShowAll: vi.fn(),
    onClose: vi.fn(),
    sources: [{id:'local',name:'Local',status:'UP'}],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers the version check as a secondary button', () => {
    render(<AppSettings {...defaultProps} />);
    expect(screen.getByRole('button', { name: 'Check versions now' })).toHaveAttribute('class', 'btn-secondary');
  });

  it('starts a version check and prevents duplicate clicks while sending', async () => {
    let resolve;
    startVersionCheck.mockReturnValue(new Promise(done => { resolve = done; }));
    render(<AppSettings {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Check versions now' }));
    expect(screen.getByRole('button', { name: 'Starting check…' })).toBeDisabled();
    expect(startVersionCheck).toHaveBeenCalledTimes(1);
    await act(async () => resolve());
    expect(screen.getByRole('status')).toHaveTextContent('Version check started');
    expect(screen.getByRole('button', { name: 'Check versions now' })).toBeEnabled();
  });

  it('shows a retryable error when starting the check fails', async () => {
    startVersionCheck.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    render(<AppSettings {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Check versions now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not start version check');
    fireEvent.click(screen.getByRole('button', { name: 'Check versions now' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Version check started');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a running check and blocks starting another', () => {
    render(<AppSettings {...defaultProps} versionChecks={{ running: true, lastCompletedAt: null }} />);
    const button = screen.getByRole('button', { name: 'Checking versions…' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(startVersionCheck).not.toHaveBeenCalled();
    expect(screen.queryByText(/Last checked/)).not.toBeInTheDocument();
  });

  it('shows when the last check finished', () => {
    const lastCompletedAt = '2026-11-08T09:00:00Z';
    render(<AppSettings {...defaultProps} versionChecks={{ running: false, lastCompletedAt }} />);
    expect(screen.getByText(`Last checked ${new Date(lastCompletedAt).toLocaleString()}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check versions now' })).toBeEnabled();
  });

  it('drops the started notice once the check it started completes', async () => {
    startVersionCheck.mockResolvedValue(undefined);
    const { rerender } = render(<AppSettings {...defaultProps} versionChecks={{ running: false, lastCompletedAt: null }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Check versions now' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Version check started');
    rerender(<AppSettings {...defaultProps} versionChecks={{ running: true, lastCompletedAt: null }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Version check started');
    rerender(<AppSettings {...defaultProps} versionChecks={{ running: false, lastCompletedAt: '2026-11-08T09:00:00Z' }} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText(/Last checked/)).toBeInTheDocument();
  });

  it('renders Show Porthole itself checked and calls its handler', () => {
    const onToggleShowSelf = vi.fn();
    render(<AppSettings {...defaultProps} showSelf onToggleShowSelf={onToggleShowSelf} />);
    const box = screen.getByRole('checkbox', { name: 'Show Porthole itself' });
    expect(box).toBeChecked();
    expect(screen.getByText('Turn off to hide this Porthole instance from the dashboard.')).toBeInTheDocument();
    fireEvent.click(box);
    expect(onToggleShowSelf).toHaveBeenCalledWith(false);
  });

  describe('Porthole version', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('links the released version to its release notes', () => {
      vi.stubEnv('VITE_PORTHOLE_VERSION', 'v0.12.0');
      render(<AppSettings {...defaultProps} />);
      expect(screen.getByText('Porthole v0.12.0')).toBeInTheDocument();
      const link = screen.getByRole('link', { name: 'Release notes' });
      expect(link).toHaveAttribute('href', 'https://github.com/Room-Elephant/porthole/releases/tag/v0.12.0');
      expect(link).toHaveAttribute('target', '_blank');
    });

    it('shows a development build without a link when no version was set', () => {
      vi.stubEnv('VITE_PORTHOLE_VERSION', '');
      render(<AppSettings {...defaultProps} />);
      expect(screen.getByText('Porthole development build')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Release notes' })).not.toBeInTheDocument();
    });
  });

  it('should render Settings title', () => {
    render(<AppSettings {...defaultProps} />);
    expect(screen.getByText('Settings')).toBeInTheDocument();
  });

  describe('Hosts', () => {
    const hosts = [
      { id: 'walker', name: 'Walker', status: 'UP' },
      { id: 'mike', name: 'Mike', status: 'DOWN' },
    ];

    it('lists hosts with container counts and status', () => {
      render(<AppSettings {...defaultProps} sources={hosts} counts={{ walker: 3 }} />);
      const rows = document.querySelectorAll('.host-row:not(.host-row--external)');
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveTextContent('Walker');
      expect(rows[0]).toHaveTextContent('3 containers');
      expect(rows[0]).toHaveTextContent('Connected');
      expect(rows[1]).toHaveTextContent('Mike');
      expect(rows[1]).toHaveTextContent('0 containers');
      expect(screen.getByText('Unreachable')).toBeInTheDocument();
    });

    it('singularises a host with one container', () => {
      render(<AppSettings {...defaultProps} counts={{ local: 1 }} />);
      expect(document.querySelector('.host-count')).toHaveTextContent(/^1 container$/);
    });

    it.each([
      ['UP', 'Connected'],
      ['DOWN', 'Unreachable'],
      ['ERROR', 'Error'],
      ['CHECKING', 'Checking…'],
    ])('shows %s as %s', (status, label) => {
      render(<AppSettings {...defaultProps} sources={[{ id: 'local', name: 'Local', status }]} counts={{}} />);
      expect(screen.getByText(label)).toBeInTheDocument();
    });

    it('keeps the unknown connection row when there are no sources', () => {
      render(<AppSettings {...defaultProps} sources={[]} />);
      expect(screen.getByText('Connections: Unknown')).toBeInTheDocument();
    });
  });

  describe('Group containers by', () => {
    it('switches grouping with a pressed segmented control', () => {
      const onGroupByChange = vi.fn();
      render(<AppSettings {...defaultProps} groupBy="host-stack" onGroupByChange={onGroupByChange} />);
      const group = screen.getByRole('group', { name: 'Group containers by' });
      expect(group.tagName).toBe('FIELDSET');
      expect(within(group).getByRole('button', { name: 'Host › Stack' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(group).getByRole('button', { name: 'Host' })).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(within(group).getByRole('button', { name: 'Stack' }));
      expect(onGroupByChange).toHaveBeenCalledWith('stack');
      fireEvent.click(within(group).getByRole('button', { name: 'Host' }));
      expect(onGroupByChange).toHaveBeenCalledWith('host');
    });
  });

  describe('Show Stopped Containers Toggle', () => {
    it('should render toggle', () => {
      render(<AppSettings {...defaultProps} />);
      expect(screen.getByLabelText('Show stopped containers')).toBeInTheDocument();
      expect(screen.getByText('Shown with a dashed outline below running ones.')).toBeInTheDocument();
    });

    it('should be unchecked when showStopped is false', () => {
      render(<AppSettings {...defaultProps} showStopped={false} />);
      const checkboxes = screen.getAllByRole('checkbox');
      const stoppedCheckbox = checkboxes[0];
      expect(stoppedCheckbox).not.toBeChecked();
    });

    it('should be checked when showStopped is true', () => {
      render(<AppSettings {...defaultProps} showStopped={true} />);
      const checkboxes = screen.getAllByRole('checkbox');
      const stoppedCheckbox = checkboxes[0];
      expect(stoppedCheckbox).toBeChecked();
    });

    it('should call onToggleShowStopped when clicked', () => {
      const onToggleShowStopped = vi.fn();
      render(
        <AppSettings {...defaultProps} onToggleShowStopped={onToggleShowStopped} />
      );

      const checkboxes = screen.getAllByRole('checkbox');
      fireEvent.click(checkboxes[0]);

      expect(onToggleShowStopped).toHaveBeenCalledWith(true);
    });
  });

  describe('Show Containers Without Ports Toggle', () => {
    it('renames the no-endpoint toggle', () => {
      render(<AppSettings {...defaultProps} />);
      expect(screen.getByLabelText('Show containers without a web UI')).toBeInTheDocument();
      expect(screen.queryByText('Show containers without endpoints')).not.toBeInTheDocument();
    });

    it('should be unchecked when showAll is false', () => {
      render(<AppSettings {...defaultProps} showAll={false} />);
      const checkboxes = screen.getAllByRole('checkbox');
      const showAllCheckbox = checkboxes[1];
      expect(showAllCheckbox).not.toBeChecked();
    });

    it('should be checked when showAll is true', () => {
      render(<AppSettings {...defaultProps} showAll={true} />);
      const checkboxes = screen.getAllByRole('checkbox');
      const showAllCheckbox = checkboxes[1];
      expect(showAllCheckbox).toBeChecked();
    });

    it('should call onToggleShowAll when clicked', () => {
      const onToggleShowAll = vi.fn();
      render(
        <AppSettings {...defaultProps} onToggleShowAll={onToggleShowAll} />
      );

      const checkboxes = screen.getAllByRole('checkbox');
      fireEvent.click(checkboxes[1]);

      expect(onToggleShowAll).toHaveBeenCalledWith(true);
    });
  });

  it('should call onClose when modal is closed', () => {
    const onClose = vi.fn();
    render(<AppSettings {...defaultProps} onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('AppSettings External row', () => {
  const props = { showStopped: false, showAll: false, onToggleShowStopped: vi.fn(), onToggleShowAll: vi.fn(), onClose: vi.fn(), sources: [{ id: 'local', name: 'Local', status: 'UP' }], stacks: [] };
  const add = () => screen.getByRole('button', { name: 'Add external link' });

  it('shows the count, even with no links', () => {
    const { unmount } = renderWithQuery(<AppSettings {...props} linkCount={2} />);
    expect(screen.getByText('External')).toBeInTheDocument();
    expect(screen.getByText('2 links')).toBeInTheDocument();
    unmount();
    renderWithQuery(<AppSettings {...props} linkCount={0} />);
    expect(screen.getByText('0 links')).toBeInTheDocument();
    expect(add()).toBeEnabled();
  });

  it('shows Unavailable and disables adding when links could not be loaded', () => {
    renderWithQuery(<AppSettings {...props} linkCount={0} linksUnavailable />);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.queryByText('0 links')).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it('opens the form, and Cancel returns focusing the button', async () => {
    renderWithQuery(<AppSettings {...props} linkCount={0} />);
    fireEvent.click(add());
    expect(screen.getByRole('heading', { name: 'Add link' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(add()).toHaveFocus();
  });

  describe('hidden containers', () => {
    const hidden = [
      createMockContainer({ name: 'w', displayName: 'watchtower', hidden: true }),
      createMockContainer({ name: 'a', displayName: 'Adminer', state: 'exited', hidden: true }),
    ];
    const props = { sources: [{ id: 'local', name: 'Local', status: 'UP' }], showStopped: false, showAll: false, showSelf: true, onClose: vi.fn(), hiddenContainers: hidden, onHiddenOpenChange: vi.fn(), onOpenContainerSettings: vi.fn() };
    const button = () => screen.queryByRole('button', { name: /^Hidden containers/ });

    it('has no list when nothing is hidden', () => {
      renderWithQuery(<AppSettings {...props} hiddenContainers={[]} />);
      expect(button()).not.toBeInTheDocument();
    });

    it('is collapsed until opened', () => {
      renderWithQuery(<AppSettings {...props} hiddenOpen={false} />);
      expect(button()).toHaveTextContent('Hidden containers (2)');
      expect(button()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('Adminer')).not.toBeInTheDocument();
      fireEvent.click(button());
      expect(props.onHiddenOpenChange).toHaveBeenCalledExactlyOnceWith(true);
    });

    it('lists them by name with their host and why they would stay off the dashboard', () => {
      renderWithQuery(<AppSettings {...props} hiddenOpen />);
      expect(button()).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getAllByRole('listitem').map(row => row.textContent)).toEqual([
        'AdminerLocal · stopped, not shownUnhide', 'watchtowerLocalUnhide',
      ]);
      fireEvent.click(screen.getByRole('button', { name: 'watchtower settings' }));
      expect(props.onOpenContainerSettings).toHaveBeenCalledExactlyOnceWith(hidden[0].entryId);
    });

    it('keeps containers with the same name in the same order, whatever order Docker lists', () => {
      const same = [
        createMockContainer({ name: 'b-db-1', displayName: 'db', hidden: true }),
        createMockContainer({ name: 'a-db-1', displayName: 'db', hidden: true }),
      ];
      renderWithQuery(<AppSettings {...props} hiddenContainers={same} hiddenOpen />);
      expect(screen.getAllByRole('button', { name: 'db settings' }).map(button => button.title)).toEqual(['a-db-1', 'b-db-1']);
    });
  });
});
