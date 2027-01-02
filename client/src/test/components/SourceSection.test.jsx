import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, within, fireEvent } from '@testing-library/react';
import SourceSection, { OfflineBanner } from '../../components/SourceSection';
import { renderWithQuery, createMockContainer, renderInventory, publishedEndpoint } from '../testUtils';
import { buildSections } from '../../utils/containers';
import { GROUP_BY } from '../../constants';

const source = { id: 'walker', name: 'Walker', status: 'UP', error: null };
const mike = { id: 'mike', name: 'Mike', status: 'UP', error: null };
const mk = (overrides) => createMockContainer({ sourceId: 'walker', ...overrides });

const renderSection = (containers, { sources = [source], groupBy = GROUP_BY.HOST_STACK, showAll = true, showStopped = true, index = 0 } = {}) => {
  const sourcesById = Object.fromEntries(sources.map(s => [s.id, s]));
  return renderInventory(inventory => (
    <SourceSection section={buildSections({ ...inventory, groupBy })[index]} sourcesById={sourcesById} showAll={showAll} showStopped={showStopped} />
  ), { sources, containers });
};

describe('source sections', () => {
 beforeEach(() => {localStorage.clear();vi.clearAllMocks();
 });

 it('shows host heading meta with container and stack counts', () => {
  renderSection([mk({ id: '1' }), mk({ id: '2', project: 'smh' }), mk({ id: '3', project: 'media' })]);
  const region = screen.getByRole('region', { name: 'Walker' });
  expect(within(region).getByRole('heading', { level: 2, name: 'Walker' })).toBeInTheDocument();
  expect(region.querySelector('.section-meta')).toHaveTextContent('3 containers · 2 stacks · Connected');
 });

 it('omits the stack count when there are no stacks and singularizes', () => {
  renderSection([mk()]);
  expect(screen.getByRole('region', { name: 'Walker' }).querySelector('.section-meta').textContent).toBe('1 container · Connected');
 });

 it('labels a single stack without a count and puts standalone first', () => {
  renderSection([mk({ id: 'a', name: 'a', project: 'smh', displayName: 'A' }), mk({ id: 'b', name: 'b', project: 'smh', displayName: 'B' }), mk({ id: 's', name: 's', displayName: 'Solo' })]);
  const label = document.querySelector('.stack-label');
  expect(label).toHaveTextContent('smh');
  expect(label.querySelector('.stack-count')).toBeNull();
  expect(screen.getByText('3 containers · 1 stack · Connected')).toBeInTheDocument();
  expect(document.querySelectorAll('.stack-label')).toHaveLength(1);
  const groups = document.querySelectorAll('.stack-group');
  expect(groups[0]).toHaveTextContent('Solo');
  expect(groups[1]).toHaveTextContent('smh');
 });

 it('counts the containers of each stack when the host has several', () => {
  renderSection([mk({ id: 'a', name: 'a', project: 'smh' }), mk({ id: 'b', name: 'b', project: 'smh' }), mk({ id: 'c', name: 'c', project: 'media' })]);
  expect([...document.querySelectorAll('.stack-label')].map(label => label.textContent)).toEqual(['media1', 'smh2']);
 });

 it('renders containers without a web UI as chips after the tiles', () => {
  renderSection([mk({ id: 'h', displayName: 'Headless', hasEndpoints: false, endpoints: [] }), mk({ id: 'w', displayName: 'Web' })]);
  const chip = screen.getByRole('button', { name: 'Headless settings' });
  expect(chip).toHaveClass('chip');
  expect(screen.getByText('No web UI')).toBeInTheDocument();
  const row = document.querySelector('.chip-row');
  expect(row).toContainElement(chip);
  expect(document.querySelector('.tile-grid')).not.toContainElement(chip);
  expect(document.querySelector('.tile-grid .tile-name')).toHaveTextContent('Web');
 });

 it('shows an offline banner and last-known containers as offline tiles', () => {
  const down = { ...source, status: 'DOWN', error: 'Docker is not reachable' };
  renderSection([mk()], { sources: [down] });
  // Only the banner announces it, not the subtitle too.
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent("Can't reach Walker");
  expect(alert).toHaveTextContent('Docker is not reachable');
  expect(alert).toHaveTextContent('Retrying automatically.');
  expect(document.querySelector('.section-meta').textContent).toBe('Unreachable');
  expect(screen.getByText('Offline')).toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(screen.getByText('Test Container')).toBeInTheDocument();
 });

 it.each(['DOWN', 'ERROR'])('takes one line for a %s host with no containers', (status) => {
  renderSection([], { sources: [{ ...source, status, error: 'Could not retrieve containers' }] });
  expect(document.querySelector('.banner-offline')).toBeNull();
  expect(screen.getByRole('alert').textContent).toBe('Unreachable · Retrying automatically');
  expect(screen.getByRole('alert')).toHaveAttribute('title', 'Could not retrieve containers');
  expect(document.querySelector('.empty-state')).toBeNull();
 });

 it('shows checking text while a host is being checked', () => {
  renderSection([], { sources: [{ ...source, status: 'CHECKING' }] });
  expect(screen.getByText('Checking…')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
 });

 it('shows offline chips for headless containers on an unreachable host', () => {
  renderSection([mk({ hasEndpoints: false, endpoints: [] })], { sources: [{ ...source, status: 'DOWN', error: 'x' }] });
  expect(screen.getByRole('button', { name: 'Test Container settings' })).toHaveTextContent('Test Container · Offline');
 });

 it('exports a reusable OfflineBanner', () => {
  renderWithQuery(<OfflineBanner source={{ ...mike, status: 'DOWN', error: 'timeout' }} />);
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent("Can't reach Mike");
  expect(alert).toHaveTextContent('timeout');
  expect([...alert.children].map(el => getComputedStyle(el).display)).not.toContain('inline');
  expect(alert.querySelectorAll('p')).toHaveLength(3);
 });

 it('shows the full illustration, host heading and docs link in the empty state for a connected host', () => {
  renderSection([]);
  expect(screen.getByRole('heading', { name: 'Nothing running on Walker yet' })).toBeInTheDocument();
  const img = document.querySelector('.empty-state img');
  expect(img).toHaveAttribute('src', 'porthole-full.webp');
  expect(img).toHaveAttribute('width', '112');
  const link = screen.getByRole('link', { name: 'Add more Docker hosts' });
  expect(link).toHaveAttribute('href', 'https://github.com/room-elephant/porthole/blob/main/docs/USING_PORTHOLE.md#docker-connections');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener');
 });

 it('leaves the illustration out of an empty host when there are several', () => {
  renderSection([], { sources: [source, mike] });
  expect(screen.getByRole('heading', { name: 'Nothing running on Walker yet' })).toBeInTheDocument();
  expect(screen.getByText(/Start a container and it shows up here/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Add more Docker hosts' })).toBeInTheDocument();
  expect(document.querySelector('.empty-state img')).toBeNull();
 });

 it('says so when a connected host looks empty only because its containers are hidden', () => {
  renderWithQuery(<SourceSection section={buildSections({ sources: [source], containers: [], groupBy: GROUP_BY.HOST_STACK })[0]} sourcesById={{ walker: source }} hiddenCount={2} />);
  expect(screen.getByRole('heading', { name: 'Nothing shown on Walker' })).toBeInTheDocument();
  expect(screen.getByText('Its containers are hidden. Bring them back from Settings → Hidden containers.')).toBeInTheDocument();
  expect(screen.queryByText(/Try enabling/)).not.toBeInTheDocument();
 });

 it('describes stack sections with their hosts', () => {
  renderSection([mk({ id: '1', project: 'smh' }), createMockContainer({ id: '2', sourceId: 'mike', project: 'smh' })], { sources: [source, mike], groupBy: GROUP_BY.STACK });
  expect(screen.getByRole('region', { name: 'smh' }).querySelector('.section-meta')).toHaveTextContent('2 containers · Walker, Mike');
 });

 describe.each([['a stack', 'smh'], ['Standalone', null]])('in Stack view, for %s', (_, project) => {
  const headless = { hasEndpoints: false, endpoints: [] };
  const onMike = overrides => createMockContainer({ sourceId: 'mike', project, ...overrides });

  it('has no host tags when everything is on one host', () => {
   renderSection([mk({ id: '1', project }), mk({ id: '2', name: 'chip', displayName: 'Chip', project, ...headless })], { sources: [source, mike], groupBy: GROUP_BY.STACK });
   expect(document.querySelector('.tile-tag')).toBeNull();
   expect(screen.getByRole('button', { name: 'Chip settings' })).toHaveTextContent(/^Chip$/);
  });

  it('tags tiles and chips with their host when it spans several', () => {
   renderSection([mk({ id: '1', project }), onMike({ id: '2', name: 'chip', displayName: 'Chip', ...headless })], { sources: [source, mike], groupBy: GROUP_BY.STACK });
   expect(screen.getByText('Walker')).toHaveClass('tile-tag');
   expect(screen.getByRole('button', { name: 'Chip settings' })).toHaveTextContent(/^Chip · Mike$/);
  });
 });

 it('does not throw when storage is blocked', () => {
  const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  try {
   renderSection([mk()]);
   expect(screen.getByRole('link', { name: /Test Container/ })).toBeInTheDocument();
  } finally { spy.mockRestore(); }
 });

 it('separates a literal null project and a prototype-like project from standalone containers', () => {
  const containers=[mk({id:'1',project:null}),mk({id:'2',project:'null'}),mk({id:'3',project:'__proto__'})];
  renderSection(containers);
  expect(screen.getByText('null', { selector: '.stack-label span' })).toBeInTheDocument();
  expect(screen.getByText('__proto__', { selector: '.stack-label span' })).toBeInTheDocument();
  expect(within(screen.getByRole('region',{name:'Walker'})).getAllByRole('link')).toHaveLength(3);
 });

 it.each([
  [false, false, 'No running containers with endpoints.', 'Show stopped containers', 'Show containers without a web UI'],
  [true, false, 'No running containers found.', 'Show stopped containers', null],
  [false, true, 'No containers with endpoints found.', 'Show containers without a web UI', null],
  [true, true, 'Start a container and it shows up here automatically', 'Traefik URL or published port.', null],
 ])('describes an empty inventory with showAll=%s and showStopped=%s', (showAll, showStopped, description, suggestion, alternative) => {
  renderSection([], { showAll, showStopped });
  const message = screen.getByText(text => text.startsWith(description));
  expect(message).toHaveTextContent(suggestion);
  if (alternative) expect(message).toHaveTextContent(alternative);
 });

 it('renders a custom-only container as a linked tile', () => {
  renderSection([mk({ endpoints: [{ id: 'custom', source: 'custom', url: 'https://custom.example.com/', selected: true }], hasEndpoints: true })]);
  expect(screen.getByRole('link', { name: /Test Container/ })).toHaveAttribute('href', 'https://custom.example.com/');
  expect(document.querySelector('.chip')).toBeNull();
 });

 it('keeps server ambiguity as an unlinked tile and explicit none as a chip', () => {
  renderSection([
   mk({ id: 'ambiguous', name: 'ambiguous', displayName: 'Ambiguous', endpoints: [publishedEndpoint(80, false), publishedEndpoint(443, false)] }),
   mk({ id: 'none', name: 'none', displayName: 'None', endpoints: [publishedEndpoint(8080, false)], hasWebUi: false }),
   mk({ id: 'selected', name: 'selected', displayName: 'Selected' }),
  ]);
  expect(document.querySelector('.tile-grid')).toHaveTextContent('Ambiguous');
  expect(document.querySelector('.tile-grid button.tile-main')).toHaveAccessibleName('Ambiguous settings');
  expect(screen.getByRole('button', { name: 'None settings' })).toHaveClass('chip');
  expect(screen.getByRole('link', { name: /Selected/ })).toHaveAttribute('href', 'http://localhost:8080/');
 });

});

describe('links in sections', () => {
 const router = { id: 'r'.repeat(32), name: 'Router', url: 'http://192.168.50.1/', stack: 'base', iconUrl: null };
 const nas = { id: 'n'.repeat(32), name: 'NAS', url: 'https://nas.lan/', stack: 'home', iconUrl: null };
 const web = createMockContainer({ id: 'w', sourceId: 'walker', project: 'base', displayName: 'web' });
 const renderLinks = ({ containers = [], links, groupBy = GROUP_BY.HOST_STACK, onOpenLinkSettings = vi.fn() }) => {
  const sections = buildSections({ sources: [source], containers, links, groupBy });
  const section = sections.find(s => s.links.length > 0);
  renderWithQuery(<SourceSection section={section} sourcesById={{ walker: source }} showAll showStopped onOpenLinkSettings={onOpenLinkSettings} />);
  return { onOpenLinkSettings };
 };

 it('describes the External section by links and stacks', () => {
  renderLinks({ links: [router, nas] });
  expect(screen.getByRole('region', { name: 'External' })).toHaveTextContent('2 links · 2 stacks');
 });

 it('omits stacks from the meta when links have none', () => {
  renderLinks({ links: [{ ...router, stack: null }], groupBy: GROUP_BY.HOST });
  expect(screen.getByText('1 link')).toBeInTheDocument();
 });

 it('counts links in the labels of several stacks', () => {
  renderLinks({ links: [router, { ...router, id: 'x'.repeat(32), name: 'Second' }, nas] });
  expect([...document.querySelectorAll('.stack-label')].map(label => label.textContent)).toEqual(['base2', 'home1']);
 });

 it('has no count in the label of a single stack', () => {
  renderLinks({ links: [router] });
  expect(document.querySelector('.stack-label').textContent).toBe('base');
 });

 it('describes a mixed Stack section as items, naming External', () => {
  renderLinks({ containers: [web], links: [router], groupBy: GROUP_BY.STACK });
  expect(screen.getByText('2 items · Walker, External')).toBeInTheDocument();
 });

 it('keeps the container meta for a Stack section without links', () => {
  const [section] = buildSections({ sources: [source], containers: [web], links: [], groupBy: GROUP_BY.STACK });
  renderWithQuery(<SourceSection section={section} sourcesById={{ walker: source }} showAll showStopped />);
  expect(screen.getByText('1 container · Walker')).toBeInTheDocument();
 });

 it('tags a link with External in Stack view, after the containers', () => {
  renderLinks({ containers: [web], links: [router], groupBy: GROUP_BY.STACK });
  const tiles = [...document.querySelectorAll('.tile-grid .tile-name')].map(el => el.textContent);
  expect(tiles).toEqual(['web', 'Router']);
  expect(screen.getByText('External')).toHaveClass('tile-tag');
  expect(screen.getByText('Walker')).toHaveClass('tile-tag');
 });

 it('has no host tag in a Stack section holding only links', () => {
  renderLinks({ links: [router], groupBy: GROUP_BY.STACK });
  expect(document.querySelector('.tile-tag')).toBeNull();
 });

 it('has no host tag in the External section', () => {
  renderLinks({ links: [router] });
  expect(document.querySelector('.tile-tag')).toBeNull();
 });

 it('renders a group holding only links', () => {
  renderLinks({ links: [router], groupBy: GROUP_BY.STACK });
  expect(screen.getByRole('link', { name: /Router/ })).toBeInTheDocument();
 });

 it('passes menu clicks up', () => {
  const { onOpenLinkSettings } = renderLinks({ links: [router] });
  fireEvent.click(screen.getByRole('button', { name: 'Router link settings' }));
  expect(onOpenLinkSettings).toHaveBeenCalledWith(router.id);
 });
});

describe('favorites', () => {
 const router = { id: 'link:r', name: 'Router', url: 'http://192.168.50.1/', stack: null, iconUrl: null, favorite: true };
 const favorite = (name, overrides) => mk({ name, displayName: name, favorite: true, ...overrides });
 const render = ({ containers, links = [], sources = [source], id = '_favorites' }) => {
  const section = buildSections({ sources, containers, links, groupBy: GROUP_BY.HOST_STACK }).find(candidate => candidate.id === id);
  renderWithQuery(<SourceSection section={section} sourcesById={Object.fromEntries(sources.map(s => [s.id, s]))} showAll showStopped />);
 };
 const tileNames = () => [...document.querySelectorAll('.tile-grid .tile-name')].map(el => el.textContent);

 it('mixes containers and links, with chips in their own row', () => {
  render({ containers: [favorite('web'), favorite('db', { hasWebUi: false })], links: [router] });
  const region = screen.getByRole('region', { name: 'Favorites' });
  expect(region.querySelector('.section-meta')).toHaveTextContent(/^3 items$/);
  expect(tileNames()).toEqual(['Router', 'web']);
  expect(region.querySelector('.chip-row')).toHaveTextContent('db');
 });

 it('names the host of every tile and chip when there are several', () => {
  render({ containers: [favorite('web'), favorite('db', { hasWebUi: false })], links: [router], sources: [source, mike] });
  expect([...document.querySelectorAll('.tile-tag')].map(el => el.textContent)).toEqual(['External', 'Walker']);
  expect(document.querySelector('.chip')).toHaveTextContent('db · Walker');
 });

 it('has no host tags with a single host', () => {
  render({ containers: [favorite('web')] });
  expect(screen.getByText('1 item')).toBeInTheDocument();
  expect(document.querySelector('.tile-tag')).toBeNull();
 });

 it('leaves a connected host its counts, without calling it empty', () => {
  render({ containers: [favorite('a'), favorite('b')], id: 'walker' });
  expect(screen.getByText('2 containers · Connected')).toBeInTheDocument();
  expect(document.querySelector('.empty-state')).toBeNull();
 });

 it('leaves an unreachable host its banner', () => {
  render({ containers: [favorite('a')], sources: [{ ...source, status: 'DOWN', error: 'Docker is not reachable' }], id: 'walker' });
  expect(screen.getByRole('alert')).toHaveTextContent("Can't reach Walker");
 });
});
