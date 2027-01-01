import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import AppSettings from '../../components/AppSettings';
import { startVersionCheck } from '../../api';
import { createMockContainer, renderWithQuery } from '../testUtils';
import { DASHBOARD_KEY } from '../../utils/dashboard';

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

  describe('Version updates', () => {
    const checkNow = () => screen.getByRole('button', { name: 'Check now' });
    const text = () => screen.getByRole('status');
    const todayAt = (hours, minutes) => { const date = new Date(); date.setHours(hours, minutes, 0, 0); return date.toISOString(); };

    it('says when the last check finished', () => {
      renderWithQuery(<AppSettings {...defaultProps} versionChecks={{ running: false, lastCompletedAt: todayAt(14, 2) }} />);
      expect(text()).toHaveTextContent(/^Last checked today at 14:02$/);
      expect(checkNow()).toBeEnabled();
    });

    it('says nothing without a manual check, because containers may have been checked automatically', () => {
      renderWithQuery(<AppSettings {...defaultProps} versionChecks={{ running: false, lastCompletedAt: null }} />);
      expect(text()).toBeEmptyDOMElement();
      expect(checkNow()).toBeEnabled();
    });

    it('starts a check and prevents duplicate clicks while sending', async () => {
      let resolve;
      startVersionCheck.mockReturnValue(new Promise(done => { resolve = done; }));
      renderWithQuery(<AppSettings {...defaultProps} />);
      fireEvent.click(checkNow());
      expect(text()).toHaveTextContent(/^Checking…$/);
      expect(checkNow()).toBeDisabled();
      expect(startVersionCheck).toHaveBeenCalledTimes(1);
      await act(async () => resolve());
    });

    it('stays busy until the dashboard was read again, then shows what it says', async () => {
      startVersionCheck.mockResolvedValue(undefined);
      let answer;
      const Settings = () => {
        const { data } = useQuery({ queryKey: DASHBOARD_KEY, queryFn: () => new Promise(done => { answer = done; }), initialData: { running: false, lastCompletedAt: null }, staleTime: Infinity });
        return <AppSettings {...defaultProps} versionChecks={data} />;
      };
      renderWithQuery(<Settings />);
      fireEvent.click(checkNow());
      await waitFor(() => expect(answer).toBeDefined());
      expect(text()).toHaveTextContent(/^Checking…$/);
      expect(checkNow()).toBeDisabled();
      // Also when the check was over before that read, or the server never recorded its end.
      await act(async () => answer({ running: false, lastCompletedAt: null }));
      await waitFor(() => expect(checkNow()).toBeEnabled());
      expect(text()).toBeEmptyDOMElement();
    });

    it('shows a running check and blocks starting another', () => {
      renderWithQuery(<AppSettings {...defaultProps} versionChecks={{ running: true, lastCompletedAt: todayAt(9, 0) }} />);
      expect(text()).toHaveTextContent(/^Checking…$/);
      expect(checkNow()).toBeDisabled();
    });

    it('shows a retryable error when starting the check fails', async () => {
      startVersionCheck.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
      renderWithQuery(<AppSettings {...defaultProps} />);
      fireEvent.click(checkNow());
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not start version check. Please try again.');
      expect(checkNow()).toBeEnabled();
      fireEvent.click(checkNow());
      await act(() => Promise.resolve()); // Lets the request finish.
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('has one Dashboard section for the layout and what it shows', () => {
    renderWithQuery(<AppSettings {...defaultProps} hiddenContainers={[createMockContainer({ name: 'db', hidden: true })]} />);
    const section = screen.getByRole('heading', { name: 'Dashboard' }).closest('section');
    const order = ['Theme', 'Group by', 'Show stopped containers', 'Dashed, after running ones.', 'Show containers without a web UI', 'As chips under their group.', 'Hidden containers'];
    const places = order.map(text => section.textContent.indexOf(text));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(screen.queryByRole('heading', { name: /^(Layout|Containers)$/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Porthole itself/)).not.toBeInTheDocument();
  });

  describe('Porthole version', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('links the released version to its release notes', () => {
      vi.stubEnv('VITE_PORTHOLE_VERSION', 'v0.12.0');
      renderWithQuery(<AppSettings {...defaultProps} />);
      expect(screen.getByText('Porthole v0.12.0')).toBeInTheDocument();
      const link = screen.getByRole('link', { name: 'Release notes' });
      expect(link).toHaveAttribute('href', 'https://github.com/Room-Elephant/porthole/releases/tag/v0.12.0');
      expect(link).toHaveAttribute('target', '_blank');
    });

    it('shows a development build without a link when no version was set', () => {
      vi.stubEnv('VITE_PORTHOLE_VERSION', '');
      renderWithQuery(<AppSettings {...defaultProps} />);
      expect(screen.getByText('Porthole development build')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Release notes' })).not.toBeInTheDocument();
    });
  });

  it('should render Settings title', () => {
    renderWithQuery(<AppSettings {...defaultProps} />);
    expect(screen.getByText('Settings')).toBeInTheDocument();
  });

  describe('Hosts', () => {
    const row = source => {
      renderWithQuery(<AppSettings {...defaultProps} sources={[{ id: 'lab', name: 'Lab', lastSuccessAt: null, ...source }]} counts={{ lab: 5 }} />);
      return document.querySelector('.host-row').textContent;
    };
    const todayAt = (hours, minutes) => { const date = new Date(); date.setHours(hours, minutes, 0, 0); return date.toISOString(); };

    it.each([
      ['only the count of a connected host', { status: 'UP', lastSuccessAt: todayAt(14, 0) }, 'Lab5 containers'],
      ['since when a host is unreachable', { status: 'DOWN', lastSuccessAt: todayAt(13, 40) }, 'LabUnreachable since 13:40'],
      ['a host that was never reached', { status: 'DOWN' }, 'LabUnreachable'],
      ['an error', { status: 'ERROR', lastSuccessAt: todayAt(13, 40) }, 'LabError'],
      ['a host being checked', { status: 'CHECKING' }, 'LabChecking…'],
    ])('shows %s', (_, source, text) => expect(row(source)).toBe(text));

    it('lists the hosts and the links together', () => {
      renderWithQuery(<AppSettings {...defaultProps} sources={[{ id: 'a', name: 'A', status: 'UP' }, { id: 'b', name: 'B', status: 'UP' }]} linkCount={2} />);
      expect([...document.querySelector('.host-list').children].map(item => item.textContent)).toEqual(['A0 containers', 'B0 containers', 'External2 links']);
    });

    it('singularises a host with one container', () => {
      renderWithQuery(<AppSettings {...defaultProps} counts={{ local: 1 }} />);
      expect(document.querySelector('.host-count')).toHaveTextContent(/^1 container$/);
    });

    it('keeps the unknown connection row when there are no sources', () => {
      renderWithQuery(<AppSettings {...defaultProps} sources={[]} />);
      expect(screen.getByText('Connections: Unknown')).toBeInTheDocument();
    });
  });

  describe('Theme', () => {
    it('chooses between the system, light and dark', () => {
      const onThemeChange = vi.fn();
      renderWithQuery(<AppSettings {...defaultProps} theme="system" onThemeChange={onThemeChange} />);
      const buttons = within(screen.getByRole('group', { name: 'Theme' })).getAllByRole('button');
      expect(buttons.map(button => button.textContent)).toEqual(['System', 'Light', 'Dark']);
      expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
      buttons.forEach(button => fireEvent.click(button));
      expect(onThemeChange.mock.calls).toEqual([['system'], ['light'], ['dark']]);
    });
  });

  describe('Group by', () => {
    it('switches grouping with a pressed segmented control', () => {
      const onGroupByChange = vi.fn();
      renderWithQuery(<AppSettings {...defaultProps} groupBy="host-stack" onGroupByChange={onGroupByChange} />);
      const group = screen.getByRole('group', { name: 'Group by' });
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
      renderWithQuery(<AppSettings {...defaultProps} />);
      expect(screen.getByLabelText('Show stopped containers')).toBeInTheDocument();
      expect(screen.getByText('Dashed, after running ones.')).toBeInTheDocument();
    });

    it('should be unchecked when showStopped is false', () => {
      renderWithQuery(<AppSettings {...defaultProps} showStopped={false} />);
      const checkboxes = screen.getAllByRole('checkbox');
      const stoppedCheckbox = checkboxes[0];
      expect(stoppedCheckbox).not.toBeChecked();
    });

    it('should be checked when showStopped is true', () => {
      renderWithQuery(<AppSettings {...defaultProps} showStopped={true} />);
      const checkboxes = screen.getAllByRole('checkbox');
      const stoppedCheckbox = checkboxes[0];
      expect(stoppedCheckbox).toBeChecked();
    });

    it('should call onToggleShowStopped when clicked', () => {
      const onToggleShowStopped = vi.fn();
      renderWithQuery(
        <AppSettings {...defaultProps} onToggleShowStopped={onToggleShowStopped} />
      );

      const checkboxes = screen.getAllByRole('checkbox');
      fireEvent.click(checkboxes[0]);

      expect(onToggleShowStopped).toHaveBeenCalledWith(true);
    });
  });

  describe('Show Containers Without Ports Toggle', () => {
    it('renames the no-endpoint toggle', () => {
      renderWithQuery(<AppSettings {...defaultProps} />);
      expect(screen.getByLabelText('Show containers without a web UI')).toBeInTheDocument();
      expect(screen.queryByText('Show containers without endpoints')).not.toBeInTheDocument();
    });

    it('should be unchecked when showAll is false', () => {
      renderWithQuery(<AppSettings {...defaultProps} showAll={false} />);
      const checkboxes = screen.getAllByRole('checkbox');
      const showAllCheckbox = checkboxes[1];
      expect(showAllCheckbox).not.toBeChecked();
    });

    it('should be checked when showAll is true', () => {
      renderWithQuery(<AppSettings {...defaultProps} showAll={true} />);
      const checkboxes = screen.getAllByRole('checkbox');
      const showAllCheckbox = checkboxes[1];
      expect(showAllCheckbox).toBeChecked();
    });

    it('should call onToggleShowAll when clicked', () => {
      const onToggleShowAll = vi.fn();
      renderWithQuery(
        <AppSettings {...defaultProps} onToggleShowAll={onToggleShowAll} />
      );

      const checkboxes = screen.getAllByRole('checkbox');
      fireEvent.click(checkboxes[1]);

      expect(onToggleShowAll).toHaveBeenCalledWith(true);
    });
  });

  it('should call onClose when modal is closed', () => {
    const onClose = vi.fn();
    renderWithQuery(<AppSettings {...defaultProps} onClose={onClose} />);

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
    const props = { sources: [{ id: 'local', name: 'Local', status: 'UP' }], showStopped: false, showAll: false, onClose: vi.fn(), hiddenContainers: hidden, onOpenContainerSettings: vi.fn() };

    it('has no list when nothing is hidden', () => {
      renderWithQuery(<AppSettings {...props} hiddenContainers={[]} />);
      expect(screen.queryByText('Hidden containers')).not.toBeInTheDocument();
    });

    it('lists them, with how many there are, by name with their host and why they would stay off the dashboard', () => {
      renderWithQuery(<AppSettings {...props} />);
      expect(document.querySelector('.hidden-count')).toHaveTextContent(/^2$/);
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
      renderWithQuery(<AppSettings {...props} hiddenContainers={same} />);
      expect(screen.getAllByRole('button', { name: 'db settings' }).map(button => button.title)).toEqual(['a-db-1', 'b-db-1']);
    });
  });
});
