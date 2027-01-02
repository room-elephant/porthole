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
    favoriting: { setFavorite: vi.fn(), isSaving: false, saveError: null, refreshError: null },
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

  it('starts with what the dashboard shows, then the image', () => {
    render(<ContainerSettings {...defaultProps} />);
    const body = screen.getByRole('dialog').querySelector('.modal-body');
    const isDivider = el => el.classList.contains('settings-divider');
    expect([...body.children].map(el => (isDivider(el) ? 'divider' : el.querySelector('.settings-heading').textContent)))
      .toEqual(['Dashboard', 'Tile opens', 'divider', 'Image']);
    expect([...body.children[0].querySelectorAll('button')].map(el => el.textContent)).toEqual(['Add to favorites', 'Hide from dashboard']);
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
    expect(radios).toHaveLength(4);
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

  it('lists endpoints with Traefik/Port tags in order, then No web UI and the custom URL', () => {
    render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, endpoints: [
      publishedEndpoint(8080),
      { id: 'root', source: 'traefik', url: 'https://a/', selected: false },
    ] }} />);

    const labels = screen.getAllByRole('radio').map(radio => radio.closest('.endpoint-option').textContent);
    expect(labels[0]).toMatch(/https:\/\/a\//);
    expect(labels[1]).toMatch(/localhost:8080/);
    expect(labels[2]).toMatch(/No web UI/);
    expect(screen.getByText('Traefik')).toHaveClass('endpoint-tag', 'tag-traefik');
    expect(screen.getByText('Port')).toHaveClass('endpoint-tag', 'tag-published-port');
    expect(screen.queryByText(/small chip/)).not.toBeInTheDocument();
  });

  const line2 = () => document.querySelector('.title-line');

  it.each([
    ['base-traefik-1', 'traefik', 'base', 'base-traefik-1 · Walker / base'],
    ['traefik', 'traefik', null, 'traefik · Walker'],
  ])('shows the Docker name %s with a copy button under the title %s', (name, displayName, project, text) => {
    render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, name, displayName, project }} />);
    expect(line2()).toHaveTextContent(text);
    expect(line2().querySelector('.docker-name')).toHaveTextContent(name);
    expect(within(line2()).getByRole('button', { name: `Copy Docker name ${name}` })).toBeInTheDocument();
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
    expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['root', 'dl', 'published-port:80', 'proto', 'ngnext', 'none', 'custom']);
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

  it('reports a saved selection whose refresh failed without calling it a save failure', () => {
    render(<ContainerSettings {...defaultProps} refreshError={new Error('Offline')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Selection saved, but containers could not be refreshed. Reload to see the change.');
    expect(screen.queryByText(/Could not save selection/)).not.toBeInTheDocument();
  });

  describe('status', () => {
    const header = () => document.querySelector('.modal-header');

    it('is the third line of the header, not a section', () => {
      const container = { ...defaultProps.container, status: 'Up 3 days (healthy)' };
      render(<ContainerSettings {...defaultProps} container={container} />);
      expect(header().querySelector('.status-line')).toHaveTextContent('Running · Healthy · up 3 days');
      expect(screen.queryByRole('heading', { name: 'Status' })).not.toBeInTheDocument();
    });

    it.each([['stopped', true], ['paused', false], ['ok', false]])('with %s fades the icon: %s', (kind, faded) => {
      render(<ContainerSettings {...defaultProps} status={{ kind, dot: 'off', label: '' }} />);
      const icon = screen.getByRole('button', { name: 'Change icon for Nginx' });
      expect(icon.classList.contains('icon-edit--stopped')).toBe(faded);
      expect(icon.querySelector('.container-icon').style.getPropertyValue('--icon-size')).toBe('48px');
    });
  });

  it.each([
    ['up to date', createVersion('17.2')],
    ['an update', createVersion('17.2', { version: '17.12', tag: '17.12-alpine' })],
    ['only a new major version', createVersion('17.2', { kind: 'NEW_MAJOR_VERSION', version: '19.0', tag: '19.0-alpine' })],
    ['no check yet', null],
  ])('ends the image card with the badge choice for %s', (_, version) => {
    renderVersion(version);
    expect(document.querySelector('.image-card').lastElementChild).toContainElement(badgeChoices());
    expect(badgeChoices()).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(/Every update is still listed/)).not.toBeInTheDocument();
  });

  describe('favorites', () => {
    const favoriting = overrides => ({ setFavorite: vi.fn(), isSaving: false, saveError: null, refreshError: null, ...overrides });
    const add = () => screen.getByRole('button', { name: 'Add to favorites' });

    it('adds and removes the container', () => {
      const actions = favoriting();
      const { rerender } = render(<ContainerSettings {...defaultProps} favoriting={actions} />);
      fireEvent.click(add());
      expect(actions.setFavorite).toHaveBeenLastCalledWith(true);
      rerender(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, favorite: true }} favoriting={actions} />);
      fireEvent.click(screen.getByRole('button', { name: 'Remove from favorites' }));
      expect(actions.setFavorite).toHaveBeenLastCalledWith(false);
    });

    it('is busy but keeps focus while saving, ignoring clicks', () => {
      const actions = favoriting({ isSaving: true });
      const { rerender } = render(<ContainerSettings {...defaultProps} />);
      add().focus();
      rerender(<ContainerSettings {...defaultProps} favoriting={actions} />);
      expect(add()).toHaveAttribute('aria-busy', 'true');
      expect(add()).toHaveFocus();
      fireEvent.click(add());
      expect(actions.setFavorite).not.toHaveBeenCalled();
    });

    it('explains a failed save', () => {
      render(<ContainerSettings {...defaultProps} favoriting={favoriting({ saveError: new Error('Disk full') })} />);
      expect(screen.getByRole('alert')).toHaveTextContent('Could not save: Disk full');
    });
  });

  describe('hiding', () => {
    const hide = () => screen.getByRole('button', { name: 'Hide from dashboard' });
    const hiding = overrides => ({ setHidden: vi.fn(), isSaving: false, saveError: null, refreshError: null, ...overrides });

    it('hides with a quiet button that says where to find the container', () => {
      const actions = hiding();
      render(<ContainerSettings {...defaultProps} hiding={actions} />);
      expect(hide()).toHaveAttribute('title', 'Bring it back from Settings → Hidden containers');
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      fireEvent.click(hide());
      expect(actions.setHidden).toHaveBeenCalledExactlyOnceWith(true);
    });

    it('shows a hidden container again', () => {
      const actions = hiding();
      render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, hidden: true }} hiding={actions} />);
      const show = screen.getByRole('button', { name: 'Show on dashboard' });
      expect(show).not.toHaveAttribute('title');
      fireEvent.click(show);
      expect(actions.setHidden).toHaveBeenCalledExactlyOnceWith(false);
    });

    it('is busy but keeps focus while saving, ignoring clicks', () => {
      const actions = hiding({ isSaving: true });
      const { rerender } = render(<ContainerSettings {...defaultProps} />);
      hide().focus();
      rerender(<ContainerSettings {...defaultProps} hiding={actions} />);
      expect(hide()).toHaveAttribute('aria-busy', 'true');
      expect(hide()).toHaveFocus();
      fireEvent.click(hide());
      expect(actions.setHidden).not.toHaveBeenCalled();
    });

    it('explains a failed save and a failed refresh', () => {
      const { rerender } = render(<ContainerSettings {...defaultProps} hiding={hiding({ saveError: new Error('Disk full') })} />);
      expect(screen.getByRole('alert')).toHaveTextContent('Could not save: Disk full');
      rerender(<ContainerSettings {...defaultProps} hiding={hiding({ refreshError: new Error('Offline') })} />);
      expect(screen.getByRole('alert')).toHaveTextContent('Saved, but containers could not be refreshed. Reload to see the change.');
    });
  });
});
