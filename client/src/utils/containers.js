import {EXTERNAL,FAVORITES,GROUP_BY} from '../constants';
import {matchesFilter,matchesLinkFilter,nameRank} from './filter';
import {isHeadless} from './endpoints';
import {containerStatus} from './status';
import {sortLinks} from './links';
import {byDisplayName,isStopped} from './dashboard';
import {compareNames,compareNamesExactly} from './names';

const groupBy = (containers, keyOf) => {
 const groups = new Map();
 containers.forEach(container => {
  const key = keyOf(container);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(container);
 });
 return groups;
};
export const groupByProject = containers => groupBy(containers, container => container.project || null);
export const groupBySource = containers => groupBy(containers, container => container.sourceId);

const sortedProjects = projects => [...projects].sort(compareNamesExactly);

/** Standalone (null) first, then stacks by name. */
const orderedProjects = keys => {
 const unique = new Set(keys);
 const projects = sortedProjects([...unique].filter(project => project !== null));
 return unique.has(null) ? [null, ...projects] : projects;
};

const runningFirst = sources => {
 const byName = byDisplayName(sources);
 return (a, b) => isStopped(a) - isStopped(b) || byName(a, b);
};

const notFavorite = item => !item.favorite;

/** Favorites have their own section, so a group leaves out their tiles; its `count` still includes them. */
const groupOf = (key, label, containers, links) => ({
 key, label, containers: containers.filter(notFavorite), links: links.filter(notFavorite), count: containers.length + links.length,
});

/** The same for a section: it shows `containers` and `links`, and says `counts`. */
const contentsOf = (containers, links, groups) => ({
 containers: containers.filter(notFavorite),
 links: links.filter(notFavorite),
 counts: { containers: containers.length, links: links.length, stacks: groups.filter(group => group.key !== null).length },
 groups,
});

const hasTiles = section => section.containers.length + section.links.length > 0;

const favoritesSection = (containers, links, hostNames) => ({
 id: FAVORITES.ID,
 kind: 'favorites',
 title: FAVORITES.NAME,
 source: null,
 hostNames,
 containers,
 links,
 counts: { containers: containers.length, links: links.length, stacks: 0 },
 groups: [{ key: null, label: null, containers, links, count: containers.length + links.length, mixed: true }],
});

const externalSection = (links, mode) => {
 const byStack = groupBy(links, link => link.stack ?? null);
 const groups = mode === GROUP_BY.HOST
  ? [groupOf(null, null, [], links)]
  : orderedProjects(byStack.keys()).map(stack => groupOf(stack, stack, [], byStack.get(stack)));
 return { id: EXTERNAL.ID, kind: 'external', title: EXTERNAL.NAME, source: null, hostNames: [EXTERNAL.NAME], ...contentsOf([], links, groups) };
};

const stackSections = (sources, containers, links) => {
 const byProject = groupByProject(containers);
 const linksByStack = groupBy(links, link => link.stack ?? null);
 return orderedProjects([...byProject.keys(), ...linksByStack.keys()]).map(project => {
  const items = byProject.get(project) ?? [];
  const stackLinks = linksByStack.get(project) ?? [];
  const sourceIds = new Set(items.map(container => container.sourceId));
  return {
   id: 'stack:' + (project ?? ''),
   kind: 'stack',
   title: project ?? 'Standalone',
   source: null,
   hostNames: [
    ...sources.filter(source => sourceIds.has(source.id)).map(source => source.name),
    ...(stackLinks.length > 0 ? [EXTERNAL.NAME] : []),
   ],
   ...contentsOf(items, stackLinks, [groupOf(project, null, items, stackLinks)]),
  };
 }).filter(hasTiles);
};

const hostSections = (sources, containers, mode) => {
 const bySource = groupBySource(containers);
 return sources.map(source => {
  const items = bySource.get(source.id) ?? [];
  const byProject = groupByProject(items);
  const groups = mode === GROUP_BY.HOST
   ? [groupOf(null, null, items, [])]
   : orderedProjects(byProject.keys()).map(project => groupOf(project, project, byProject.get(project), []));
  return { id: source.id, kind: 'host', title: source.name, source, hostNames: [source.name], ...contentsOf(items, [], groups) };
 });
};

/** The dashboard's sections, favorites first. A host keeps its section even without tiles, for its status, except in a search. */
export const buildSections = ({ sources, containers, links = [], groupBy: mode, hostFilter = 'all', query = '' }) => {
 const visibleSources = hostFilter === 'all' ? sources : sources.filter(source => source.id === hostFilter);
 const sourceById = new Map(visibleSources.map(source => [source.id, source]));
 const visible = containers.filter(container => {
  const source = sourceById.get(container.sourceId);
  return source && matchesFilter(container, query, source.name);
 }).sort(runningFirst(visibleSources));
 const coveredLinks = hostFilter === 'all' || hostFilter === EXTERNAL.ID ? links : [];
 const visibleLinks = sortLinks(coveredLinks.filter(link => matchesLinkFilter(link, query)));
 const filtering = query.trim() !== '';

 const hostNames = [...visibleSources.map(source => source.name), ...(coveredLinks.length > 0 ? [EXTERNAL.NAME] : [])];
 const favorites = favoritesSection(
  visible.filter(container => container.favorite), visibleLinks.filter(link => link.favorite), hostNames);
 const others = mode === GROUP_BY.STACK
  ? stackSections(visibleSources, visible, visibleLinks)
  : [
   ...hostSections(visibleSources, visible, mode).filter(section => !filtering || hasTiles(section)),
   ...[externalSection(visibleLinks, mode)].filter(hasTiles),
  ];
 return hasTiles(favorites) ? [favorites, ...others] : others;
};

const tileName = ({ container, link }) => container?.displayName ?? link.name;
const tileStopped = ({ container }) => Boolean(container) && isStopped(container);

/** A group's tiles in page order, as `{ id, container }` or `{ id, link }`: links last, unless the group mixes them. */
export const groupTiles = (group) => {
 const tiles = [
  ...group.containers.filter(container => !isHeadless(container)).map(container => ({ id: container.entryId, container })),
  ...group.links.map(link => ({ id: link.id, link })),
 ];
 // The sort is stable, so equal names keep the order above.
 return group.mixed
  ? tiles.sort((a, b) => tileStopped(a) - tileStopped(b) || compareNames(tileName(a), tileName(b)))
  : tiles;
};

/** What a group's tiles open, in page order. Chips open nothing. */
const openableTiles = (group, sourcesById) => groupTiles(group).flatMap(({ id, container, link }) => {
 if (link) return [{ id, name: link.name, host: null, url: link.url }];
 const source = sourcesById[container.sourceId];
 const { openable } = containerStatus(container, { sourceOnline: source?.status === 'UP', showUpdate: false });
 const endpoint = container.endpoints.find(({ selected }) => selected);
 return openable && endpoint ? [{ id, name: container.displayName, host: source.name, url: endpoint.url }] : [];
});

/** The tile that Enter opens: the one whose name matches best, the first on the page among equals, or null. */
export const bestMatch = ({ sections, sourcesById, query }) => {
 if (query.trim() === '') return null;
 const tiles = sections.flatMap(section => section.groups).flatMap(group => openableTiles(group, sourcesById));
 return tiles.toSorted((a, b) => nameRank(a.name, query) - nameRank(b.name, query))[0] ?? null;
};

/** Hidden containers a search would have found on the hosts it covers. */
export const hiddenMatches = ({ sources, containers, hostFilter, query }) => {
 const names = new Map(sources.filter(source => hostFilter === 'all' || source.id === hostFilter).map(source => [source.id, source.name]));
 return containers
  .filter(container => container.hidden && names.has(container.sourceId) && matchesFilter(container, query, names.get(container.sourceId)))
  .sort(byDisplayName(sources));
};

export const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
