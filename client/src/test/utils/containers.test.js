import {describe,it,expect} from 'vitest';
import {groupByProject,groupBySource,buildSections,groupTiles,hiddenMatches,bestMatch} from '../../utils/containers';
import {createMockContainer} from '../testUtils';
describe('container grouping', () => {
 it('preserves order and keeps project names and standalone containers distinct', () => {
  const a={id:'1',project:null,sourceId:'walker'},b={id:'2',project:'null',sourceId:'mike'},c={id:'3',project:'__proto__',sourceId:'mike'},d={id:'4',project:'null',sourceId:'walker'};
  const projects=groupByProject([a,b,c,d]);
  expect(projects.get(null)).toEqual([a]);expect(projects.get('null')).toEqual([b,d]);expect(projects.get('__proto__')).toEqual([c]);
  expect(groupBySource([a,b,c,d]).get('walker')).toEqual([a,d]);
 });
 it('handles empty inventories', () => {expect(groupBySource([]).size).toBe(0);expect(groupByProject([]).size).toBe(0);});
});

describe('buildSections', () => {
 const walker={id:'walker',name:'Walker'},mike={id:'mike',name:'Mike'};
 const a={id:'a',name:'alpha',project:null,sourceId:'walker'},b={id:'b',name:'bravo',project:'smh',sourceId:'walker'},
  c={id:'c',name:'charlie',project:'base',sourceId:'walker'},d={id:'d',name:'delta',project:'base',sourceId:'mike'};
 it('groups host › stack with standalone first and stacks sorted', () => {
  const s=buildSections({sources:[walker,mike],containers:[b,a,c,d],groupBy:'host-stack'});
  expect(s.map(x=>x.title)).toEqual(['Walker','Mike']);
  expect(s[0].groups.map(g=>g.label)).toEqual([null,'base','smh']);
  expect(s[0].id).toBe('walker');expect(s[0].source).toBe(walker);expect(s[0].kind).toBe('host');
 });
 it('flattens host grouping', () => {
  const s=buildSections({sources:[walker],containers:[a,b,c],groupBy:'host'});
  expect(s[0].groups).toHaveLength(1);expect(s[0].groups[0].containers).toHaveLength(3);
 });
 it('groups by stack across hosts', () => {
  const s=buildSections({sources:[walker,mike],containers:[a,b,c,d],groupBy:'stack'});
  expect(s.map(x=>x.title)).toEqual(['Standalone','base','smh']);
  expect(s[1].hostNames).toEqual(['Walker','Mike']);expect(s[1].kind).toBe('stack');
  expect(s[1].id).toBe('stack:base');expect(s[1].source).toBeNull();expect(s[1].containers).toEqual([c,d]);
 });
 it('keeps empty host sections without a query but drops them with one', () => {
  expect(buildSections({sources:[walker,mike],containers:[a],groupBy:'host-stack'})).toHaveLength(2);
  expect(buildSections({sources:[walker,mike],containers:[a],groupBy:'host-stack',query:a.name}).map(x=>x.id)).toEqual(['walker']);
 });
 it('restricts to the selected host', () => {
  expect(buildSections({sources:[walker,mike],containers:[a,d],groupBy:'stack',hostFilter:'mike'}).flatMap(x=>x.containers)).toEqual([d]);
 });
 it('drops containers from unknown sources', () => {
  const orphan={id:'o',name:'orphan',project:null,sourceId:'ghost'};
  expect(buildSections({sources:[walker],containers:[a,orphan],groupBy:'host'})[0].containers).toEqual([a]);
 });
 it('keeps literal "null" and "__proto__" projects as named stacks', () => {
  const n={id:'n',name:'n',project:'null',sourceId:'walker'},p={id:'p',name:'p',project:'__proto__',sourceId:'walker'};
  const s=buildSections({sources:[walker],containers:[n,a,p],groupBy:'host-stack'});
  expect(s[0].groups.map(g=>g.label)).toEqual([null,'__proto__','null']);
  expect(s[0].groups[0].key).toBeNull();expect(s[0].groups[0].containers).toEqual([a]);
 });
 it('falls back to host-stack for an unknown groupBy', () => {
  const s=buildSections({sources:[walker],containers:[a,b],groupBy:'nope'});
  expect(s[0].groups.map(g=>g.label)).toEqual([null,'smh']);
 });
});

describe('buildSections with links', () => {
 const walker={id:'walker',name:'Walker'};
 const web={id:'w',name:'web',project:'base',sourceId:'walker'},solo={id:'s',name:'solo',project:null,sourceId:'walker'};
 const router={id:'1',name:'Router',url:'http://192.168.50.1/',stack:'base'},nas={id:'2',name:'NAS',url:'https://nas.lan/',stack:null},
  mail={id:'3',name:'Mail',url:'https://mail.lan/',stack:'zeta'},alpha={id:'4',name:'Alpha',url:'https://alpha.lan/',stack:null};
 const links=[router,nas,mail];
 const build=(extra={})=>buildSections({sources:[walker],containers:[web,solo],links,groupBy:'host-stack',...extra});
 const external=sections=>sections.find(section=>section.kind==='external');

 it('host › stack puts External after hosts, with no-stack links first', () => {
  const s=build();
  expect(s.map(x=>x.id)).toEqual(['walker','_external']);
  expect(external(s)).toMatchObject({title:'External',source:null,hostNames:['External'],containers:[]});
  expect(external(s).links.map(l=>l.name)).toEqual(['Mail','NAS','Router']);
  expect(external(s).groups.map(g=>g.label)).toEqual([null,'base','zeta']);
  expect(external(s).groups[0].links).toEqual([nas]);
  expect(external(s).groups[1].links).toEqual([router]);
 });
 it('host grouping has one External group with all links', () => {
  const s=external(build({groupBy:'host'}));
  expect(s.groups).toHaveLength(1);
  expect(s.groups[0].links.map(l=>l.name)).toEqual(['Mail','NAS','Router']);
 });
 it('host sections have no links', () => {
  expect(build()[0].links).toEqual([]);
  expect(build()[0].groups.every(g=>g.links.length===0)).toBe(true);
 });
 it('stack grouping mixes links with containers of the same stack', () => {
  const s=build({groupBy:'stack'});
  expect(s.map(x=>x.title)).toEqual(['Standalone','base','zeta']);
  expect(s[1].containers).toEqual([web]);expect(s[1].links).toEqual([router]);
  expect(s[1].groups[0].links).toEqual([router]);
  expect(s[1].hostNames).toEqual(['Walker','External']);
 });
 it('stack grouping gives a link-only stack its own section and no-stack links join Standalone', () => {
  const s=build({groupBy:'stack'});
  expect(s[2]).toMatchObject({title:'zeta',containers:[],links:[mail],hostNames:['External']});
  expect(s[0].links).toEqual([nas]);expect(s[0].containers).toEqual([solo]);
 });
 it('stack sections without links keep their hosts', () => {
  const s=buildSections({sources:[walker],containers:[web],links:[],groupBy:'stack'});
  expect(s[0].hostNames).toEqual(['Walker']);expect(s[0].links).toEqual([]);
 });
 it('matches stack names exactly', () => {
  const s=buildSections({sources:[walker],containers:[web],links:[{...router,stack:'Base'}],groupBy:'stack'});
  expect(s.map(x=>x.title)).toHaveLength(2);expect(s.map(x=>x.title)).toEqual(expect.arrayContaining(['Base','base']));
 });
 it('has no External section without links in host modes', () => {
  for(const groupBy of ['host','host-stack']){
   expect(external(buildSections({sources:[walker],containers:[web],links:[],groupBy}))).toBeUndefined();
   expect(external(buildSections({sources:[walker],containers:[web],groupBy}))).toBeUndefined();
  }
 });
 it('selecting External shows only links in every mode', () => {
  for(const groupBy of ['host','host-stack','stack']){
   const s=build({groupBy,hostFilter:'_external'});
   expect(s.flatMap(x=>x.containers)).toEqual([]);
   expect(s.flatMap(x=>x.links)).toHaveLength(3);
  }
 });
 it('selecting a host hides links', () => {
  for(const groupBy of ['host','host-stack','stack']){
   expect(build({groupBy,hostFilter:'walker'}).flatMap(x=>x.links)).toEqual([]);
  }
 });
 it('filters links by name, URL and External, dropping the section when none match', () => {
  expect(external(build({query:'rout'})).links).toEqual([router]);
  expect(external(build({query:'192.168'})).links).toEqual([router]);
  expect(external(build({query:'external'})).links).toHaveLength(3);
  expect(external(build({query:'web'}))).toBeUndefined();
 });
 it('sorts links by name inside a group', () => {
  const s=buildSections({sources:[],containers:[],links:[nas,alpha],groupBy:'host'});
  expect(s[0].groups[0].links.map(l=>l.name)).toEqual(['Alpha','NAS']);
 });
 it('shows links with no Docker sources at all', () => {
  expect(buildSections({sources:[],containers:[],links,groupBy:'stack'}).flatMap(x=>x.links)).toHaveLength(3);
 });
});

describe('favorites', () => {
 const walker = { id: 'walker', name: 'Walker', status: 'UP' }, mike = { id: 'mike', name: 'Mike', status: 'UP' };
 const app = (name, overrides = {}) => createMockContainer({ name, displayName: name, sourceId: 'walker', ...overrides });
 const link = (name, overrides = {}) => ({ id: `link:${name}`, name, url: `http://${name}/`, stack: null, favorite: false, ...overrides });
 const favorite = { favorite: true };
 const build = (options = {}) => buildSections({ sources: [walker, mike], containers: [], links: [], groupBy: 'host-stack', ...options });
 const section = (sections, id) => sections.find(candidate => candidate.id === id);
 const tileNames = group => groupTiles(group).map(tile => tile.container?.displayName ?? tile.link.name);
 const modes = ['host-stack', 'host', 'stack'];

 it.each(modes)('come first and are nowhere else, grouped by %s', (groupBy) => {
  const star = app('star', { ...favorite, project: 'media' }), router = link('router', { ...favorite, stack: 'media' });
  const sections = build({ groupBy, containers: [app('other', { project: 'media' }), star], links: [link('nas', { stack: 'media' }), router] });
  expect(sections[0]).toMatchObject({ id: '_favorites', kind: 'favorites', title: 'Favorites', source: null, containers: [star], links: [router] });
  const others = sections.slice(1);
  expect(others.flatMap(s => [...s.containers, ...s.links]).map(item => item.favorite)).toEqual([false, false]);
  expect(others.flatMap(s => s.groups).flatMap(g => [...g.containers, ...g.links]).map(item => item.favorite)).toEqual([false, false]);
 });

 it.each(modes)('have no section when there are none, grouped by %s', (groupBy) => {
  expect(section(build({ groupBy, containers: [app('a')], links: [link('b')] }), '_favorites')).toBeUndefined();
 });

 it('mix containers and links by name, with stopped ones last', () => {
  const [favorites] = build({
   containers: [app('zeta', favorite), app('beta', { ...favorite, state: 'exited' }), app('mid', favorite), app('chip', { ...favorite, hasWebUi: false })],
   links: [link('Alpha', favorite)],
  });
  expect(tileNames(favorites.groups[0])).toEqual(['Alpha', 'mid', 'zeta', 'beta']);
 });

 it('leave links after containers in other groups', () => {
  const [stack] = build({ groupBy: 'stack', containers: [app('web', { project: 's' })], links: [link('api', { stack: 's' })] });
  expect(tileNames(stack.groups[0])).toEqual(['web', 'api']);
 });

 it('still count in their host and stack', () => {
  const host = section(build({ containers: [app('a', { ...favorite, project: 'media' }), app('b', { project: 'media' })] }), 'walker');
  expect(host.counts).toEqual({ containers: 2, links: 0, stacks: 1 });
  expect(host.groups.map(group => group.count)).toEqual([2]);
  expect(host.containers.map(container => container.name)).toEqual(['b']);
 });

 it('leave out a stack that holds nothing else, which its host still counts', () => {
  const containers = [app('a', { ...favorite, project: 'media' }), app('b')];
  expect(build({ groupBy: 'stack', containers }).map(s => s.title)).toEqual(['Favorites', 'Standalone']);
  expect(section(build({ containers }), 'walker').counts.stacks).toBe(1);
 });

 it('leave out External when it holds nothing else', () => {
  expect(section(build({ links: [link('a', favorite)] }), '_external')).toBeUndefined();
  expect(section(build({ links: [link('a', favorite), link('b')] }), '_external').counts.links).toBe(2);
 });

 it('keep the section of a host that holds nothing else, except in a search', () => {
  const containers = [app('a', favorite)];
  expect(section(build({ containers }), 'walker')).toMatchObject({ containers: [], counts: { containers: 1 } });
  expect(build({ containers, query: 'a' }).map(s => s.id)).toEqual(['_favorites']);
 });

 it('follow the host filter', () => {
  const options = { containers: [app('a', favorite), app('b', { ...favorite, sourceId: 'mike' })], links: [link('c', favorite)] };
  const names = hostFilter => tileNames(build({ ...options, hostFilter })[0].groups[0]);
  expect(names('all')).toEqual(['a', 'b', 'c']);
  expect(names('walker')).toEqual(['a']);
  expect(names('_external')).toEqual(['c']);
 });

 it('name every host they could come from', () => {
  const containers = [app('a', favorite)];
  expect(build({ containers })[0].hostNames).toEqual(['Walker', 'Mike']);
  expect(build({ containers, links: [link('b')] })[0].hostNames).toEqual(['Walker', 'Mike', 'External']);
  expect(build({ containers, links: [link('b')], hostFilter: 'walker' })[0].hostNames).toEqual(['Walker']);
  expect(build({ containers, sources: [walker] })[0].hostNames).toEqual(['Walker']);
 });

 it('are what Enter opens among equal names, in the order on the page', () => {
  const best = (containers, links = []) => bestMatch({ sections: build({ containers, links, query: 'web' }), sourcesById: { walker, mike }, query: 'web' }).name;
  expect(best([app('web a'), app('web b', favorite)])).toBe('web b');
  expect(best([app('web c', favorite)], [link('web b', favorite)])).toBe('web b');
 });
});

describe('hidden matches', () => {
 const sources=[{id:'walker',name:'Walker'},{id:'mike',name:'Mike'}];
 const make=(displayName,sourceId,hidden=true)=>({entryId:`container:${sourceId}:${displayName}`,displayName,name:displayName,image:'img',sourceId,endpoints:[],hidden});
 const containers=[make('web-b','walker'),make('web-a','mike'),make('web-c','walker',false),make('db','walker')];
 const names=options=>hiddenMatches({sources,containers,hostFilter:'all',query:'web',...options}).map(c=>c.displayName);
 it('finds hidden containers by query, sorted by name', () => {
  expect(names()).toEqual(['web-a','web-b']);
  expect(names({query:'mike'})).toEqual(['web-a']);
 });
 it('applies the host filter', () => {
  expect(names({hostFilter:'walker'})).toEqual(['web-b']);
  expect(names({hostFilter:'_external'})).toEqual([]);
 });
 it('orders equal names by configured host, then container name, whatever order Docker lists', () => {
  const same=[{...make('db','mike'),name:'a'},{...make('db','walker'),name:'b'},{...make('DB','walker'),name:'a'}];
  const order=list=>hiddenMatches({sources,containers:list,hostFilter:'all',query:'db'}).map(c=>`${c.sourceId}:${c.name}`);
  expect(order(same)).toEqual(['walker:a','walker:b','mike:a']);
  expect(order(same.toReversed())).toEqual(['walker:a','walker:b','mike:a']);
 });
});

describe('container order', () => {
 const walker={id:'walker',name:'Walker'},mike={id:'mike',name:'Mike'};
 const make=(name,extra={})=>({name,displayName:name,project:null,sourceId:'walker',state:'running',...extra});
 const names=(containers,options={})=>buildSections({sources:[walker,mike],containers,groupBy:'host',...options})
  .flatMap(s=>s.groups).flatMap(g=>g.containers).map(c=>`${c.sourceId}:${c.name}`);

 it.each(['created','exited','dead','removing'])('puts %s containers after running ones', state => {
  expect(names([make('a',{state}),make('b')])).toEqual(['walker:b','walker:a']);
 });
 it.each(['paused','restarting'])('keeps %s containers among running ones', state => {
  expect(names([make('b'),make('a',{state})])).toEqual(['walker:a','walker:b']);
 });
 it('sorts by display name, ignoring case and with numbers by value', () => {
  expect(names([make('x',{displayName:'worker-10'}),make('z',{displayName:'Worker-2'}),make('y',{displayName:'alpha'})]))
   .toEqual(['walker:y','walker:z','walker:x']);
 });
 it('orders equal names by configured host, then container name, whatever order Docker lists', () => {
  const all=[make('b',{displayName:'Plex'}),make('a',{displayName:'plex'}),make('A',{displayName:'plex'}),make('a',{displayName:'Plex',sourceId:'mike'})];
  const expected=['walker:A','walker:a','walker:b','mike:a'];
  expect(names(all,{groupBy:'stack'})).toEqual(expected);
  expect(names(all.toReversed(),{groupBy:'stack'})).toEqual(expected);
 });
 it('sorts inside each stack, in every layout', () => {
  const all=[make('b',{project:'s'}),make('a',{project:'s',state:'exited'}),make('c',{project:'s'})];
  for(const groupBy of ['host','host-stack','stack'])expect(names(all,{groupBy})).toEqual(['walker:b','walker:c','walker:a']);
 });
 it('orders stacks that differ only by case the same way every time', () => {
  const all=[make('a',{project:'base'}),make('b',{project:'Base'})];
  for(const containers of [all,all.toReversed()])
   expect(buildSections({sources:[walker],containers,groupBy:'stack'}).map(s=>s.title)).toEqual(['Base','base']);
 });
});

describe('bestMatch', () => {
 const sources = [{ id: 'walker', name: 'Walker', status: 'UP' }, { id: 'mike', name: 'Mike', status: 'UP' }];
 const app = (displayName, overrides = {}) => createMockContainer({ id: displayName, name: displayName, displayName, sourceId: 'walker', ...overrides });
 const best = ({ query, groupBy = 'host', hostFilter = 'all', containers = [], links = [], from = sources }) => bestMatch({
  sections: buildSections({ sources: from, containers, links, groupBy, hostFilter, query }),
  sourcesById: Object.fromEntries(from.map(source => [source.id, source])),
  query,
 })?.name ?? null;

 it('prefers a name that starts with the text, then one that contains it, then any other match', () => {
  const byImage = app('Alloy', { image: 'grafana/alloy' });
  const contains = app('My Grafana');
  const starts = app('Grafana', { sourceId: 'mike' });
  expect(best({ query: 'graf', containers: [byImage, contains, starts] })).toBe('Grafana');
  expect(best({ query: 'graf', containers: [byImage, contains] })).toBe('My Grafana');
  expect(best({ query: 'graf', containers: [byImage] })).toBe('Alloy');
 });

 it('follows the page among equals, in every grouping mode and with the host filter', () => {
  const containers = [app('web b', { project: 'a-stack' }), app('web c', { sourceId: 'mike' })];
  expect(best({ query: 'web', containers, groupBy: 'host-stack' })).toBe('web b');
  expect(best({ query: 'web', containers, groupBy: 'host' })).toBe('web b');
  expect(best({ query: 'web', containers, groupBy: 'stack' })).toBe('web c');
  expect(best({ query: 'web', containers, hostFilter: 'mike' })).toBe('web c');
 });

 it('skips what has no page to open', () => {
  const offline = [{ ...sources[0], status: 'DOWN' }, sources[1]];
  expect(best({ query: 'app', containers: [
   app('app stopped', { state: 'exited' }), app('app headless', { hasWebUi: false }), app('app unset', { endpoints: [] }),
  ] })).toBeNull();
  expect(best({ query: 'app', containers: [app('app')], from: offline })).toBeNull();
 });

 it('opens the selected URL', () => {
  const container = app('app', { endpoints: [{ id: 'a', url: 'http://a/', selected: false }, { id: 'b', url: 'http://b/', selected: true }] });
  const sections = buildSections({ sources, containers: [container], groupBy: 'host', query: 'app' });
  expect(bestMatch({ sections, sourcesById: { walker: sources[0] }, query: 'app' }))
   .toEqual({ id: container.entryId, name: 'app', host: 'Walker', url: 'http://b/' });
 });

 it('includes links, and finds nothing without text', () => {
  const links = [{ id: 'link:1', name: 'Router', url: 'http://router/', stack: null }];
  expect(best({ query: 'rou', containers: [app('web', { image: 'router' })], links })).toBe('Router');
  expect(best({ query: '  ', links })).toBeNull();
 });
});
