import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { publishedEndpoint, createMockContainer, createVersion } from '../testUtils';
import ContainerSettings from '../../components/ContainerSettings';

describe('ContainerSettings', () => {
  const defaultProps = {
    container: createMockContainer({
      name: 'nginx',
      displayName: 'Nginx',
      endpoints: [publishedEndpoint(80), publishedEndpoint(443)],
    }),
    sourceName: 'Walker',
    status: { kind: 'ok', dot: 'ok', label: '' },
    showUpdate: false,
    selectedEndpointId: 'published-port:80',
    onClose: vi.fn(),
    onSelectEndpoint: vi.fn(),
    updateBadge: { choose: vi.fn(), isSaving: false, saveError: null, refreshError: null },
    icon: {
      selectIcon: vi.fn(),
      uploadIcon: vi.fn(),
      retry: vi.fn(),
      clearError: vi.fn(),
      isSaving: false,
      saveError: null,
      refreshError: null,
    },
    hiding: { setHidden: vi.fn(), isSaving: false, saveError: null, refreshError: null },
    name: {
      rename: vi.fn(),
      clearError: vi.fn(),
      isSaving: false,
      saveError: null,
      refreshError: null,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('separates Status, Tile opens, Image and hiding with dividers in order', () => {
    render(<ContainerSettings {...defaultProps} />);
    const body = screen.getByRole('dialog').querySelector('.modal-body');
    const kids = [...body.children];
    const isDivider = el => el.classList.contains('settings-divider');
    expect(body.querySelectorAll('.settings-divider')).toHaveLength(3);
    expect(kids.map(el => (isDivider(el) ? 'divider' : el.tagName.toLowerCase()))).toEqual([
      'section', 'divider', 'fieldset', 'divider', 'div', 'divider', 'div',
    ]);
  });

  it('should render container name as title', () => {
    render(<ContainerSettings {...defaultProps} />);
    expect(screen.getByRole('dialog', { name: 'Nginx' })).toBeInTheDocument();
  });

  it('should render port options', () => {
    render(<ContainerSettings {...defaultProps} />);

    expect(screen.getByText('http://localhost:80/')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:443/')).toBeInTheDocument();
  });

  it('should mark the selected port', () => {
    render(<ContainerSettings {...defaultProps} selectedEndpointId="published-port:80" />);

    const selectedEndpointOption = screen.getByText('http://localhost:80/').closest('.endpoint-option');
    expect(selectedEndpointOption).toHaveClass('selected');
  });

  it('should call onSelectEndpoint when port is clicked', () => {
    const onSelectEndpoint = vi.fn();
    render(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} />);

    fireEvent.click(screen.getByText('http://localhost:443/'));

    expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'published-port:443', source: 'published-port' });
  });

  it('offers no endpoint in the same selection group as all URL sources', async () => {
    const onSelectEndpoint = vi.fn();
    const user = userEvent.setup();
    render(<ContainerSettings {...defaultProps} selectedEndpointId="none" onSelectEndpoint={onSelectEndpoint} container={{ ...defaultProps.container, endpoints: [
      { id: 'root', source: 'traefik', url: 'https://app.example.com/', selected: false },
      publishedEndpoint(80),
    ] }} />);

    const group = screen.getByRole('group', { name: 'Tile opens' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(new Set(radios.map(radio => radio.name)).size).toBe(1);
    expect(within(group).getByRole('radio', { name: 'No web UI' })).toBeChecked();

    await user.click(within(group).getByRole('radio', { name: 'https://app.example.com/' }));
    expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'root', source: 'traefik' });
  });

  it('allows selecting no endpoint from the keyboard', async () => {
    const onSelectEndpoint = vi.fn();
    const user = userEvent.setup();
    render(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} />);
    screen.getByRole('radio', { name: 'No web UI' }).focus();
    await user.keyboard(' ');
    expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'none', source: 'none' });
  });

  const badgeChoices = () => screen.getByRole('group', { name: 'Update badge' });
  const pressed = () => within(badgeChoices()).getAllByRole('button', { pressed: true }).map(button => button.textContent);

  it('offers which updates show the badge', () => {
    render(<ContainerSettings {...defaultProps} />);

    expect(within(badgeChoices()).getAllByRole('button').map(button => button.textContent)).toEqual(['All', 'No majors', 'None']);
    expect(badgeChoices()).toHaveAccessibleDescription(
      'No majors leaves out new major versions. Every update is still listed here.');
  });

  it.each([['all', 'All'], ['minor', 'No majors'], ['none', 'None']])('marks the saved choice %s', (updateBadge, label) => {
    render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, updateBadge }} />);
    expect(pressed()).toEqual([label]);
  });

  it('asks to change the badge only for another choice', () => {
    render(<ContainerSettings {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(defaultProps.updateBadge.choose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'No majors' }));
    expect(defaultProps.updateBadge.choose).toHaveBeenLastCalledWith('minor');
    // Confirmed by the server before it shows.
    expect(pressed()).toEqual(['All']);
  });

  it('marks the badge choices busy while saving, without disabling them', () => {
    render(<ContainerSettings {...defaultProps} updateBadge={{ ...defaultProps.updateBadge, isSaving: true }} />);
    expect(badgeChoices()).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'None' })).toBeEnabled();
  });

  it.each([
    ['saveError', 'Could not save: Disk full'],
    ['refreshError', 'Saved, but containers could not be refreshed. Reload to see the change.'],
  ])('shows a badge %s', (kind, message) => {
    render(<ContainerSettings {...defaultProps} updateBadge={{ ...defaultProps.updateBadge, [kind]: new Error('Disk full') }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
  });

  it('should call onClose when modal is closed', () => {
    const onClose = vi.fn();
    render(<ContainerSettings {...defaultProps} onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should not render port section when no ports', () => {
    render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, endpoints: [] }} />);

    expect(screen.queryByText('Port')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Image' })).toBeInTheDocument();
  });

  it('lists endpoints with Traefik/Port tags in order, then No web UI', () => {
    render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, endpoints: [
      publishedEndpoint(8080),
      { id: 'root', source: 'traefik', url: 'https://a/', selected: false },
    ] }} />);

    const labels = screen.getAllByRole('radio').map(radio => radio.closest('label').textContent);
    expect(labels[0]).toMatch(/https:\/\/a\//);
    expect(labels[1]).toMatch(/localhost:8080/);
    expect(labels[2]).toMatch(/No web UI/);
    expect(screen.getByText('Traefik')).toHaveClass('endpoint-tag', 'tag-traefik');
    expect(screen.getByText('Port')).toHaveClass('endpoint-tag', 'tag-published-port');
    expect(screen.getByText('Shown as a small chip instead of a tile')).toBeInTheDocument();
  });

  it('shows the host and stack in the header', () => {
    render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, name: 'test-container', project: 'smh' }} />);

    expect(screen.getByText('test-container · Walker / smh')).toBeInTheDocument();
  });

  const renderVersion = version => render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, version }} />);
  const renderUpdates = (...updates) => renderVersion(createVersion('17.2', ...updates));
  const MINOR = { version: '17.12', tag: '17.12-alpine' };
  const MAJOR = { kind: 'NEW_MAJOR_VERSION', version: '19.0', tag: '19.0-alpine' };
  const LIST = { url: 'https://github.com/acme/app/releases', exact: false };
  const release = tag => ({ url: `https://github.com/acme/app/releases/tag/${tag}`, exact: true });
  const box = label => screen.getByText(label, { selector: '.version-label' }).closest('.version-box');

  it('shows Up to date with the running version', () => {
    renderVersion(createVersion('1.2'));

    expect(screen.getByText('Up to date')).toBeInTheDocument();
    expect(screen.getByText('1.2')).toBeInTheDocument();
  });

  it('shows the newest version within the major one and the newest major version', () => {
    renderUpdates(MINOR, MAJOR);

    expect(screen.getByText('Update available')).toBeInTheDocument();
    expect(box('Running')).toHaveTextContent('17.2');
    expect(box('Update')).toHaveTextContent('17.12-alpine');
    expect(box('New major')).toHaveTextContent('19.0-alpine');
  });

  it('says that the only update is a new major version', () => {
    renderUpdates(MAJOR);

    expect(screen.getByText('New major version')).toBeInTheDocument();
    expect(box('New major')).toHaveTextContent('19.0-alpine');
    expect(screen.queryByText('Update available')).not.toBeInTheDocument();
  });

  it('shows the version when the tag to use does not name it', () => {
    renderUpdates({ version: '17.2.1', tag: 'latest' });

    expect(box('Update')).toHaveTextContent('17.2.1');
    expect(screen.queryByText('latest')).not.toBeInTheDocument();
  });

  it('says that no similar tag has the version', () => {
    renderUpdates({ ...MAJOR, tag: null });

    expect(box('Newer major version')).toHaveTextContent('19.0');
    expect(box('Newer major version')).toHaveTextContent('No tag like yours has this version');
  });

  const renderImage = (image, version) => render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, image, version }} />);

  it('names the variant that lacks the version', () => {
    renderImage('redis:8.4.0-bookworm', createVersion('8.4.0', { version: '8.12.2', tag: null }));

    expect(box('Newer version').querySelector('.version-value')).toHaveTextContent(/^8\.12\.2$/);
    expect(box('Newer version')).toHaveTextContent('No -bookworm tag for this version');
  });

  it.each([
    ['redis:7.4.1-alpine', '7.4.1', '7.4.1-alpine'],
    ['nginx:1.29-alpine', '1.29.8', '1.29.8'],
    ['nginx:latest', '1.31.2', '1.31.2'],
    ['app:1.2', null, 'unknown'],
  ])('shows what %s runs', (image, current, text) => {
    renderImage(image, createVersion(current));

    expect(box('Running').querySelector('.version-value')).toHaveTextContent(new RegExp(`^${RegExp.escape(text)}$`));
  });

  it('names a higher version that the variant does not have', () => {
    renderUpdates({ ...MAJOR, newestVersion: '19.4' });

    expect(box('New major')).toHaveTextContent('19.4 is available, but no tag like yours has it');
  });

  it('says when the tag changes more than the version', () => {
    renderUpdates(MINOR, { ...MAJOR, variantChanged: true });

    expect(box('New major')).toHaveTextContent('This tag changes more than the version');
    expect(box('Update')).not.toHaveTextContent('This tag changes more than the version');
  });

  it.each([
    ['REBUILT', 'Same version, rebuilt image'],
    ['CHANGED', 'The image behind this tag was updated'],
  ])('explains a %s image instead of naming a latest version', (kind, note) => {
    renderUpdates({ kind, version: null, tag: '17.2-alpine', newestVersion: '17.12' });

    expect(screen.getByText('Update available')).toBeInTheDocument();
    expect(screen.getByText('17.2')).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByText('17.12 is available, but no tag like yours has it')).toBeInTheDocument();
  });

  it('shows a new major version next to a rebuilt image', () => {
    renderUpdates({ kind: 'REBUILT', version: null, tag: '17.2-alpine' }, MAJOR);

    expect(screen.getByText('Update available')).toBeInTheDocument();
    expect(screen.getByText('Same version, rebuilt image')).toBeInTheDocument();
    expect(box('New major')).toHaveTextContent('19.0-alpine');
  });

  describe('with a choice of update badge', () => {
    const renderChoice = (updateBadge, ...updates) => render(<ContainerSettings {...defaultProps}
      container={{ ...defaultProps.container, version: createVersion('17.2', ...updates), updateBadge }} />);
    const card = () => screen.getByText('Running', { selector: '.version-label' }).closest('.image-card');

    it('says with no majors that there is no update in your major, and still lists the new major version', () => {
      renderChoice('minor', MAJOR);
      expect(screen.getByText('No updates in your major')).toHaveClass('image-status--quiet');
      expect(screen.queryByText('Up to date')).not.toBeInTheDocument();
      expect(screen.queryByText('New major version')).not.toBeInTheDocument();
      expect(card()).not.toHaveClass('image-card--update');
      expect(box('New major')).toHaveTextContent('19.0');
      expect(box('New major')).not.toHaveClass('version-box--latest');
    });

    it('says with no majors that the check is incomplete, when only a new major version is known', () => {
      const version = { ...createVersion('17.2', MAJOR), checked: false };
      render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, version, updateBadge: 'minor' }} />);
      expect(screen.getByText('Not fully checked')).toHaveClass('image-status--quiet');
      expect(screen.queryByText('No updates in your major')).not.toBeInTheDocument();
      expect(screen.queryByText('Version unknown')).not.toBeInTheDocument();
      expect(screen.queryByText('Up to date')).not.toBeInTheDocument();
      expect(box('New major')).toHaveTextContent('19.0');
    });

    it('highlights only the newer version with no majors', () => {
      renderChoice('minor', MINOR, MAJOR);
      expect(screen.getByText('Update available')).toBeInTheDocument();
      expect(card()).toHaveClass('image-card--update');
      expect(box('Update')).toHaveClass('version-box--latest');
      expect(box('New major')).not.toHaveClass('version-box--latest');
    });

    it('highlights a new major version with all', () => {
      renderChoice('all', MAJOR);
      expect(screen.getByText('New major version')).toBeInTheDocument();
      expect(card()).toHaveClass('image-card--update');
      expect(box('New major')).toHaveClass('version-box--latest');
    });

    it('names and lists the updates without highlighting them with none', () => {
      renderChoice('none', MINOR, MAJOR);
      expect(screen.getByText('Update available')).toHaveClass('image-status--quiet');
      expect(card()).not.toHaveClass('image-card--update');
      expect(box('Update')).toHaveTextContent('17.12-alpine');
      expect(box('Update')).not.toHaveClass('version-box--latest');
      expect(box('New major')).toHaveTextContent('19.0-alpine');
      expect(box('New major')).not.toHaveClass('version-box--latest');
    });

    it('names a new major version quietly with none', () => {
      renderChoice('none', MAJOR);
      expect(screen.getByText('New major version')).toHaveClass('image-status--quiet');
    });

    const OTHER_MINOR = { version: '17.14', tag: null };
    const OTHER_MAJOR = { kind: 'NEW_MAJOR_VERSION', version: '19.4', tag: null };
    const NO_TAG = 'Newer version, no matching tag';

    it.each([
      ['all', OTHER_MINOR, 'Newer version'],
      ['all', OTHER_MAJOR, 'Newer major version'],
      ['minor', OTHER_MAJOR, 'Newer major version'],
      ['none', OTHER_MAJOR, 'Newer major version'],
    ])('with %s, calls a version that has no matching tag newer, not an update', (updateBadge, update, label) => {
      renderChoice(updateBadge, update);
      expect(screen.getByText(NO_TAG)).toHaveClass('image-status--quiet');
      expect(screen.queryByText('Up to date')).not.toBeInTheDocument();
      expect(card()).not.toHaveClass('image-card--update');
      expect(box(label)).toHaveTextContent(update.version);
      expect(box(label)).not.toHaveClass('version-box--latest');
    });

    it('says that the check is incomplete before naming a version without a matching tag', () => {
      const version = { ...createVersion('17.2', OTHER_MAJOR), checked: false };
      render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, version }} />);
      expect(screen.getByText('Not fully checked')).toHaveClass('image-status--quiet');
      expect(screen.queryByText(NO_TAG)).not.toBeInTheDocument();
      expect(box('Newer major version')).toHaveTextContent('19.4');
    });

    it('lets an update set the title over a version without a matching tag', () => {
      renderChoice('all', MINOR, OTHER_MAJOR);
      expect(screen.getByText('Update available')).toHaveClass('image-status--update');
      expect(screen.queryByText(NO_TAG)).not.toBeInTheDocument();
      expect(box('Update')).toHaveClass('version-box--latest');
      expect(box('Newer major version')).toHaveTextContent('19.4');
      expect(box('Newer major version')).not.toHaveClass('version-box--latest');
    });

    it('says with no majors that there is no update in your major next to a version without a matching tag', () => {
      renderChoice('minor', OTHER_MINOR, MAJOR);
      expect(screen.getByText('No updates in your major')).toHaveClass('image-status--quiet');
      expect(screen.queryByText('Up to date')).not.toBeInTheDocument();
      expect(box('Newer version')).not.toHaveClass('version-box--latest');
      expect(box('New major')).not.toHaveClass('version-box--latest');
    });

    it('is up to date with none when there is no update', () => {
      renderChoice('none');
      expect(screen.getByText('Up to date')).toBeInTheDocument();
    });
  });

  it('does not explain a newer version as a changed image', () => {
    renderUpdates(MINOR);

    expect(screen.queryByText(/rebuilt image|image behind this tag|variant|more than the version/)).not.toBeInTheDocument();
  });

  it('links to the release notes of each version by name', () => {
    renderUpdates({ ...MINOR, releases: release('v17.12') }, { ...MAJOR, releases: release('v19.0') });

    const link = screen.getByRole('link', { name: 'Release notes for 17.12' });
    expect(link).toHaveAttribute('href', release('v17.12').url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener');
    expect(screen.getByRole('link', { name: 'Release notes for 19.0' })).toHaveAttribute('href', release('v19.0').url);
  });

  it('links to the release notes of a rebuilt image without naming a version', () => {
    renderUpdates({ kind: 'REBUILT', version: null, tag: '17.2', releases: release('17.2-ls2') });

    expect(screen.getByRole('link', { name: 'Release notes for this update' })).toHaveAttribute('href', release('17.2-ls2').url);
  });

  it.each([
    [[MINOR], 'No release notes found for 17.12.'],
    [[MINOR, MAJOR], 'No release notes found for 17.12 or 19.0.'],
    [[{ kind: 'REBUILT', version: null }], 'No release notes found for this update.'],
  ])('links once to a search of all releases', (updates, note) => {
    renderUpdates(...updates.map(update => ({ ...update, releases: LIST })));

    const link = screen.getByRole('link', { name: 'Search all releases' });
    expect(link).toHaveAttribute('href', LIST.url);
    expect(link).not.toHaveAttribute('aria-describedby');
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /release notes/i })).not.toBeInTheDocument();
  });

  it('links to the list only for the update without release notes', () => {
    renderUpdates({ ...MINOR, releases: release('v17.12') }, { ...MAJOR, releases: LIST });

    expect(screen.getByRole('link', { name: 'Release notes for 17.12' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search all releases' })).toHaveAttribute('href', LIST.url);
    expect(screen.getByText('No release notes found for 19.0.')).toBeInTheDocument();
  });

  it.each([
    [[MINOR, MAJOR], 'No release notes found for 17.12 or 19.0.'],
    [[{ kind: 'CHANGED', version: null }], 'No release notes found for this update.'],
  ])('says that updates have no release notes when the image names no repository', (updates, text) => {
    renderUpdates(...updates);

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /release/i })).not.toBeInTheDocument();
  });

  it('says nothing about release notes without an update', () => {
    renderUpdates();

    expect(screen.queryByText(/release notes/i)).not.toBeInTheDocument();
  });

  it.each([
    ['without version info', null],
    ['when the registry gave no answer', { currentVersion: '1.2', checked: false, updates: [] }],
  ])('says Version unknown %s', (_, version) => {
    renderVersion(version);

    expect(screen.getByText('Version unknown')).toBeInTheDocument();
    expect(screen.queryByText('Up to date')).not.toBeInTheDocument();
  });

  it('checks No web UI when the container has no endpoints', () => {
    render(<ContainerSettings {...defaultProps} selectedEndpointId={null} container={{ ...defaultProps.container, endpoints: [] }} />);

    expect(screen.getByRole('radio', { name: 'No web UI' })).toBeChecked();
  });

  it('groups all sources and offers one accessible selection across sections', async () => {
    const onSelectEndpoint = vi.fn();
    const user = userEvent.setup();
    render(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} container={{ ...defaultProps.container, endpoints: [
      { id: 'root', source: 'traefik', url: 'https://app.example.com/', selected: false },
      { id: 'dl', source: 'traefik', url: 'https://app.example.com/dl/', selected: false },
      publishedEndpoint(80),
      { id: 'ngnext', source: 'ngnext', url: 'https://custom.example.com/', selected: false },
      { id: 'proto', source: '__proto__', url: 'https://proto.example.com/', selected: false },
    ] }} />);
    expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['root', 'dl', 'published-port:80', 'proto', 'ngnext', 'none']);
    expect(screen.getByRole('group', { name: 'Tile opens' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').filter(radio => radio.checked)).toHaveLength(1);
    screen.getByRole('radio', { name: 'https://proto.example.com/' }).focus();
    await user.keyboard(' ');
    expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'proto', source: '__proto__' });
    await user.click(screen.getByRole('radio', { name: 'https://custom.example.com/' }));
    expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'ngnext', source: 'ngnext' });
  });

  it('shows no checked option when selection is ambiguous', () => {
    render(<ContainerSettings {...defaultProps} selectedEndpointId={null} />);
    expect(screen.getAllByRole('radio').filter(radio => radio.checked)).toHaveLength(0);
  });

  describe('protocol switch', () => {
    const port = (number, url = `http://localhost:${number}/`) => ({ ...publishedEndpoint(number), url, suggestedScheme: 'http' });
    const renderPorts = (props = {}, endpoints = [port(8080), port(9443)]) => {
      const onSelectEndpoint = vi.fn();
      render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, endpoints }}
        selectedEndpointId="published-port:9443" onSelectEndpoint={onSelectEndpoint} {...props} />);
      return onSelectEndpoint;
    };
    const protocol = () => screen.getByRole('group', { name: 'Protocol' });
    const choice = scheme => within(protocol()).getByRole('button', { name: scheme });

    it('shows only on the selected port', () => {
      renderPorts();
      expect(choice('http')).toHaveAttribute('aria-pressed', 'true');
      expect(choice('https')).toHaveAttribute('aria-pressed', 'false');
      expect(protocol().closest('.endpoint-option')).toHaveTextContent('localhost:9443/');
      expect(screen.queryByText('http://localhost:9443/')).not.toBeInTheDocument();
      expect(screen.getByText('http://localhost:8080/')).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'http://localhost:9443/' })).toBeChecked();
    });

    it.each([
      ['Traefik', { id: 'traefik:http://a.example.com/', source: 'traefik', url: 'http://a.example.com/', suggestedScheme: null }],
      ['custom', { id: 'custom', source: 'custom', url: 'http://a.example.com/', suggestedScheme: null }],
    ])('is absent for a selected %s URL', (_, endpoint) => {
      renderPorts({ selectedEndpointId: endpoint.id }, [port(8080), endpoint]);
      expect(screen.queryByRole('group', { name: 'Protocol' })).not.toBeInTheDocument();
    });

    it('asks for the other protocol', async () => {
      const onSelectEndpoint = renderPorts();
      await userEvent.click(choice('https'));
      expect(onSelectEndpoint.mock.calls).toStrictEqual([[{ id: 'published-port:9443', source: 'published-port', scheme: 'https' }]]);
    });

    it('leaves the scheme out when switching back to the suggestion', async () => {
      const onSelectEndpoint = renderPorts({}, [port(9443, 'https://localhost:9443/')]);
      expect(choice('https')).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(choice('http'));
      expect(onSelectEndpoint.mock.calls).toStrictEqual([[{ id: 'published-port:9443', source: 'published-port' }]]);
    });

    it('does nothing when the current protocol is clicked', async () => {
      const onSelectEndpoint = renderPorts();
      await userEvent.click(choice('http'));
      expect(onSelectEndpoint).not.toHaveBeenCalled();
    });

    it('is disabled while saving', () => {
      renderPorts({ isSaving: true });
      expect(choice('https')).toBeDisabled();
    });

    it('selects another port without a scheme when its address is clicked', async () => {
      const onSelectEndpoint = renderPorts();
      await userEvent.click(screen.getByText('http://localhost:8080/'));
      expect(onSelectEndpoint.mock.calls).toStrictEqual([[{ id: 'published-port:8080', source: 'published-port' }]]);
    });
  });

  describe('custom URL', () => {
    const SAVED = 'https://saved.example.com/';
    const discovered = defaultProps.container.endpoints;
    const withCustom = (url = SAVED, base = discovered) => ({ ...defaultProps.container, endpoints: [...base, { id: 'custom', source: 'custom', url, selected: true }] });
    const renderSaved = (props = {}) => render(<ContainerSettings {...defaultProps} container={withCustom()} selectedEndpointId="custom" {...props} />);
    const addButton = () => screen.getByRole('button', { name: 'Add custom URL' });
    const editButton = () => screen.getByRole('button', { name: 'Edit custom URL' });
    const customRadio = () => screen.getByRole('radio', { name: 'Custom URL' });
    const urlInput = () => screen.getByRole('textbox', { name: 'Custom URL' });
    const button = name => screen.getByRole('button', { name });

    it('offers a dashed add button after No web UI when no custom URL exists', () => {
      render(<ContainerSettings {...defaultProps} />);
      expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['published-port:80', 'published-port:443', 'none']);
      expect(screen.getByRole('radio', { name: 'No web UI' }).compareDocumentPosition(addButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(addButton()).toHaveClass('custom-url-add');
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('shows a saved URL as an option row between detected endpoints and No web UI', () => {
      renderSaved();
      expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['published-port:80', 'published-port:443', 'custom', 'none']);
      expect(customRadio()).toBeChecked();
      expect(screen.getByText(SAVED)).toHaveClass('endpoint-url');
      expect(screen.getByText(SAVED)).toHaveAttribute('title', SAVED);
      expect(screen.getByText('Custom')).toHaveClass('endpoint-tag');
      expect(editButton()).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add custom URL' })).not.toBeInTheDocument();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('marks only a selected custom row as selected', () => {
      const view = renderSaved();
      expect(customRadio().closest('.endpoint-option')).toHaveClass('selected');
      view.rerender(<ContainerSettings {...defaultProps} selectedEndpointId="published-port:80" />);
      expect(customRadio().closest('.endpoint-option')).not.toHaveClass('selected');
    });

    it('opens an empty focused panel without Remove when adding', () => {
      render(<ContainerSettings {...defaultProps} />);
      fireEvent.click(addButton());
      expect(urlInput()).toHaveValue('');
      expect(urlInput()).toHaveAttribute('type', 'url');
      expect(urlInput()).toHaveFocus();
      expect(button('Save')).toBeInTheDocument();
      expect(button('Cancel')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add custom URL' })).not.toBeInTheDocument();
    });

    it('turns the row into a prefilled panel with Remove when editing', () => {
      renderSaved();
      fireEvent.click(editButton());
      expect(urlInput()).toHaveValue(SAVED.replace('https://', ''));
      expect(button('Remove')).toBeInTheDocument();
      expect(screen.queryByRole('radio', { name: 'Custom URL' })).not.toBeInTheDocument();
      expect(urlInput().compareDocumentPosition(screen.getByRole('radio', { name: 'No web UI' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('saves a valid URL and collapses into the selected row once the server confirms it', () => {
      const onSelectEndpoint = vi.fn();
      const url = 'https://custom.example.com/path';
      const view = render(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} />);
      fireEvent.click(addButton());
      fireEvent.change(urlInput(), { target: { value: `  ${url} ` } });
      expect(onSelectEndpoint).not.toHaveBeenCalled();
      fireEvent.click(button('Save'));
      expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'custom', source: 'custom', url });
      expect(urlInput()).toBeInTheDocument();
      view.rerender(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} container={withCustom(url)} selectedEndpointId="custom" />);
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(customRadio()).toBeChecked();
      expect(customRadio()).toHaveFocus();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('saves text without a protocol with the one on the switch', async () => {
      const onSelectEndpoint = vi.fn();
      const user = userEvent.setup();
      render(<ContainerSettings {...defaultProps} selectedEndpointId="none" onSelectEndpoint={onSelectEndpoint} />);
      await user.click(addButton());
      expect(button('https')).toHaveAttribute('aria-pressed', 'true');
      await user.type(urlInput(), 'custom.example.com');
      await user.click(button('http'));
      expect(onSelectEndpoint).not.toHaveBeenCalled();
      await user.click(button('Save'));
      expect(onSelectEndpoint).toHaveBeenCalledExactlyOnceWith({ id: 'custom', source: 'custom', url: 'http://custom.example.com' });
    });

    it('submits with Enter', async () => {
      const onSelectEndpoint = vi.fn();
      const user = userEvent.setup();
      render(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} />);
      fireEvent.click(addButton());
      await user.type(urlInput(), 'https://typed.example.com/{Enter}');
      expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'custom', source: 'custom', url: 'https://typed.example.com/' });
    });

    it('collapses without a request when an unchanged selected URL is saved', () => {
      const onSelectEndpoint = vi.fn();
      renderSaved({ onSelectEndpoint });
      fireEvent.click(editButton());
      fireEvent.click(button('Save'));
      expect(onSelectEndpoint).not.toHaveBeenCalled();
      expect(customRadio()).toBeChecked();
    });

    it.each(['', 'ftp://example.com/', 'http:/example.com', 'javascript:alert(1)', 'https://', 'http:example.com', 'https:///example.com', 'https://user:password@example.com', 'https://example.com/a b'])('rejects %s, saving nothing and keeping focus in the field', async value => {
      const onSelectEndpoint = vi.fn();
      const user = userEvent.setup();
      render(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} />);
      await user.click(addButton());
      fireEvent.change(urlInput(), { target: { value } });
      await user.click(button('Save'));
      expect(onSelectEndpoint).not.toHaveBeenCalled();
      const message = screen.getByRole('alert');
      expect(message).toHaveTextContent('Enter an http or https address');
      expect(urlInput()).toHaveAttribute('aria-invalid', 'true');
      expect(urlInput()).toHaveAttribute('aria-describedby', message.id);
      expect(urlInput()).toHaveFocus();
    });

    it('clears the validation message when the field changes', () => {
      render(<ContainerSettings {...defaultProps} />);
      fireEvent.click(addButton());
      fireEvent.click(button('Save'));
      fireEvent.change(urlInput(), { target: { value: 'https://' } });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(urlInput()).toHaveAttribute('aria-invalid', 'false');
    });

    it('keeps the panel and draft when the save fails', () => {
      const props = { ...defaultProps };
      const view = render(<ContainerSettings {...props} />);
      fireEvent.click(addButton());
      fireEvent.change(urlInput(), { target: { value: 'https://custom.example.com/' } });
      fireEvent.click(button('Save'));
      view.rerender(<ContainerSettings {...props} saveError={new Error('Disk is full')} />);
      expect(screen.getByRole('alert')).toHaveTextContent(/could not save.*Disk is full/i);
      expect(urlInput()).toHaveValue('custom.example.com/');
    });

    it('cancelling an add returns to the add button and refocuses it', () => {
      render(<ContainerSettings {...defaultProps} />);
      fireEvent.click(addButton());
      fireEvent.change(urlInput(), { target: { value: 'https://draft.example.com/' } });
      fireEvent.click(button('Cancel'));
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(addButton()).toHaveFocus();
      fireEvent.click(addButton());
      expect(urlInput()).toHaveValue('');
    });

    it('cancelling an edit discards the draft and restores the row', () => {
      const onSelectEndpoint = vi.fn();
      renderSaved({ onSelectEndpoint });
      fireEvent.click(editButton());
      fireEvent.change(urlInput(), { target: { value: 'https://draft.example.com/' } });
      fireEvent.click(button('Cancel'));
      expect(onSelectEndpoint).not.toHaveBeenCalled();
      expect(screen.getByText(SAVED)).toBeInTheDocument();
      expect(customRadio()).toHaveFocus();
      fireEvent.click(editButton());
      expect(urlInput()).toHaveValue(SAVED.replace('https://', ''));
    });

    it('removing a selected URL falls back to the first detected endpoint', () => {
      const onSelectEndpoint = vi.fn();
      const view = renderSaved({ onSelectEndpoint });
      fireEvent.click(editButton());
      fireEvent.click(button('Remove'));
      expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'published-port:80', source: 'published-port' });
      view.rerender(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} selectedEndpointId="published-port:80" />);
      expect(addButton()).toHaveFocus();
      expect(screen.queryByRole('radio', { name: 'Custom URL' })).not.toBeInTheDocument();
    });

    it('removing a selected URL falls back to No web UI when nothing is detected', () => {
      const onSelectEndpoint = vi.fn();
      render(<ContainerSettings {...defaultProps} container={withCustom(SAVED, [])} selectedEndpointId="custom" onSelectEndpoint={onSelectEndpoint} />);
      fireEvent.click(editButton());
      fireEvent.click(button('Remove'));
      expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'none', source: 'none' });
    });

    it('removing an unselected URL sends no request', () => {
      const onSelectEndpoint = vi.fn();
      const view = renderSaved({ onSelectEndpoint });
      view.rerender(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} selectedEndpointId="published-port:80" />);
      fireEvent.click(editButton());
      fireEvent.click(button('Remove'));
      expect(onSelectEndpoint).not.toHaveBeenCalled();
      expect(addButton()).toBeInTheDocument();
    });

    it('keeps the row until the dialog closes after another option is selected, and re-selecting resends the URL', () => {
      const onSelectEndpoint = vi.fn();
      const view = renderSaved({ onSelectEndpoint });
      fireEvent.click(screen.getByRole('radio', { name: 'http://localhost:443/' }));
      expect(onSelectEndpoint).toHaveBeenLastCalledWith({ id: 'published-port:443', source: 'published-port' });
      view.rerender(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} selectedEndpointId="published-port:443" />);
      expect(customRadio()).not.toBeChecked();
      expect(screen.getByText(SAVED)).toBeInTheDocument();
      // A later poll delivers a new container object without the custom candidate.
      view.rerender(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container }} onSelectEndpoint={onSelectEndpoint} selectedEndpointId="published-port:443" />);
      fireEvent.click(customRadio());
      expect(onSelectEndpoint).toHaveBeenLastCalledWith({ id: 'custom', source: 'custom', url: SAVED });
    });

    it('edits an unselected URL and selects it on save', () => {
      const onSelectEndpoint = vi.fn();
      const view = renderSaved({ onSelectEndpoint });
      view.rerender(<ContainerSettings {...defaultProps} onSelectEndpoint={onSelectEndpoint} selectedEndpointId="published-port:80" />);
      fireEvent.click(editButton());
      fireEvent.click(button('Save'));
      expect(onSelectEndpoint).toHaveBeenCalledWith({ id: 'custom', source: 'custom', url: SAVED });
    });

    it('forgets a deselected URL once the dialog is reopened', () => {
      const view = renderSaved();
      view.rerender(<ContainerSettings {...defaultProps} selectedEndpointId="published-port:80" />);
      view.unmount();
      render(<ContainerSettings {...defaultProps} selectedEndpointId="published-port:80" />);
      expect(addButton()).toBeInTheDocument();
      expect(screen.queryByText(SAVED)).not.toBeInTheDocument();
    });

    it('closes an open panel when another option is selected', () => {
      render(<ContainerSettings {...defaultProps} />);
      fireEvent.click(addButton());
      fireEvent.click(screen.getByRole('radio', { name: 'http://localhost:443/' }));
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('disables the row and panel while saving and exposes pending and error feedback', () => {
      const view = renderSaved({ isSaving: true });
      expect(screen.getAllByRole('status')).toContain(screen.getByText('Saving selection…'));
      screen.getAllByRole('radio').forEach(radio => expect(radio).toBeDisabled());
      expect(editButton()).toBeDisabled();
      view.rerender(<ContainerSettings {...defaultProps} container={withCustom()} selectedEndpointId="custom" saveError={new Error('Disk is full')} />);
      expect(screen.getByRole('alert')).toHaveTextContent(/could not save.*Disk is full/i);
      expect(customRadio()).toBeChecked();
    });
  });

  it('reports a saved selection whose refresh failed without calling it a save failure', () => {
    render(<ContainerSettings {...defaultProps} refreshError={new Error('Offline')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Selection saved, but containers could not be refreshed. Reload to see the change.');
    expect(screen.queryByText(/Could not save selection/)).not.toBeInTheDocument();
  });

  describe('status section', () => {
    it('is the first section, before Tile opens', () => {
      render(<ContainerSettings {...defaultProps} />);
      const status = screen.getByRole('heading', { name: 'Status' });
      const tile = screen.getByText('Tile opens');
      expect(status.compareDocumentPosition(tile) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('shows title, health and uptime', () => {
      const container = createMockContainer({ ...defaultProps.container, state: 'running', status: 'Up 3 days (healthy)' });
      render(<ContainerSettings {...defaultProps} container={container} />);
      const row = screen.getByRole('status');
      expect(row).toHaveTextContent('Running');
      expect(row).toHaveTextContent('Healthy');
      expect(row).toHaveTextContent('Up 3 days');
    });

    it('shows a note for paused containers outside the status row', () => {
      const container = createMockContainer({ ...defaultProps.container, state: 'paused', status: 'Up 1h (Paused)' });
      render(<ContainerSettings {...defaultProps} container={container} status={{ kind: 'paused', dot: 'off', label: 'Paused', openable: false }} />);
      const note = screen.getByText("Processes are frozen, so the tile won't open until it's resumed.");
      expect(note).toBeInTheDocument();
      expect(screen.getByRole('status')).not.toContainElement(note);
    });

    it('marks unhealthy rows with the bad tone', () => {
      const container = createMockContainer({ ...defaultProps.container, state: 'running', status: 'Up 1h (unhealthy)' });
      render(<ContainerSettings {...defaultProps} container={container} status={{ kind: 'unhealthy', dot: 'bad', label: 'Unhealthy', openable: true }} />);
      expect(screen.getByRole('status')).toHaveClass('status-row--bad');
    });
  });

  describe('hiding', () => {
    const toggle = () => screen.getByRole('checkbox', { name: 'Hide from dashboard' });
    const hiding = overrides => ({ setHidden: vi.fn(), isSaving: false, saveError: null, refreshError: null, ...overrides });

    it.each([[true, false], [false, true]])('with hidden %s asks for %s', (hidden, asked) => {
      const actions = hiding();
      render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, hidden }} hiding={actions} />);
      expect(toggle().checked).toBe(hidden);
      expect(toggle()).toHaveAccessibleDescription('Bring it back from Settings → Hidden containers.');
      fireEvent.click(toggle());
      expect(actions.setHidden).toHaveBeenCalledExactlyOnceWith(asked);
    });

    it('is busy but keeps focus while saving', () => {
      const { rerender } = render(<ContainerSettings {...defaultProps} />);
      toggle().focus();
      rerender(<ContainerSettings {...defaultProps} hiding={hiding({ isSaving: true })} />);
      expect(toggle()).toHaveAttribute('aria-busy', 'true');
      expect(toggle()).toHaveFocus();
    });

    it('explains a failed save and a failed refresh', () => {
      const { rerender } = render(<ContainerSettings {...defaultProps} hiding={hiding({ saveError: new Error('Disk full') })} />);
      expect(screen.getByRole('alert')).toHaveTextContent('Could not save: Disk full');
      rerender(<ContainerSettings {...defaultProps} hiding={hiding({ refreshError: new Error('Offline') })} />);
      expect(screen.getByRole('alert')).toHaveTextContent('Saved, but containers could not be refreshed. Reload to see the change.');
    });
  });
});
