import { useState, useMemo, useCallback, useEffect } from 'react';
import Header from './components/Header';
import NoResults from './components/NoResults';
import SkeletonTile from './components/SkeletonTile';
import SourceSection, { EmptyState, OfflineBanner } from './components/SourceSection';
import AppSettings from './components/AppSettings';
import LinkSettingsHost from './components/LinkSettingsHost';
import ContainerSettingsHost from './components/ContainerSettingsHost';
import { useDashboard } from './hooks/useDashboard';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useSettingsFocus } from './hooks/useSettingsFocus';
import { useTheme } from './hooks/useTheme';
import { EXTERNAL, STORAGE_KEYS, GROUP_BY } from './constants';
import { bestMatch, buildSections, hiddenMatches } from './utils/containers';
import { stackOptions } from './utils/links';
import { isShown, notShownReason } from './utils/dashboard';

const EMPTY = { revision: null, versionChecks: { running: false, lastCompletedAt: null }, sources: [], containers: [], links: [] };
const LINK_ICON_FAILED = "Link added, but its icon couldn't be saved.";

const isOffline = source => source.status === 'DOWN' || source.status === 'ERROR';

/** The main area: loading, error, no matches, empty, or the sections. */
function Inventory({ isLoading, failed, query, sections, sectionList, sources, hostFilter, groupBy, show, containers, sourcesById, hiddenCounts, onClearQuery, onIncludeStopped, onOpenContainerSettings, onUnhide }) {
  if (isLoading) {
    return (
      <>
        <div className="tile-grid">
          {Array.from({ length: 6 }, (_, index) => <SkeletonTile key={index} />)}
        </div>
        <output className="loading-status">Connecting…</output>
      </>
    );
  }
  if (failed) {
    return (
      <>
        <div className="error-message" role="alert">
          Failed to fetch containers. Ensure the server is running.
        </div>
        {sectionList}
      </>
    );
  }
  if (query.trim() !== '' && sections.every(section => section.containers.length + section.links.length === 0)) {
    return (
      <NoResults query={query} show={show} hidden={hiddenMatches({ sources, containers, hostFilter, query })} sourcesById={sourcesById}
        onClear={onClearQuery} onIncludeStopped={onIncludeStopped} onOpenContainerSettings={onOpenContainerSettings} onUnhide={onUnhide} />
    );
  }
  if (sections.length === 0) {
    const hiddenCount = sources.filter(source => hostFilter === 'all' || source.id === hostFilter)
      .reduce((total, source) => total + (hiddenCounts[source.id] ?? 0), 0);
    return <EmptyState showAll={show.showAll} showStopped={show.showStopped} hiddenCount={hiddenCount} />;
  }
  const banners = groupBy === GROUP_BY.STACK
    ? sources
      .filter(source => (hostFilter === 'all' || source.id === hostFilter) && isOffline(source))
      .map(source => <OfflineBanner key={source.id} source={source} />)
    : [];
  return (
    <>
      {banners}
      {sectionList}
    </>
  );
}

function App() {
  const [showSettings, setShowSettings] = useState(false);
  const [query, setQuery] = useState('');
  const [filterFocused, setFilterFocused] = useState(false);
  const [selectedHost, setSelectedHost] = useState('all');
  // The dialogs live here, not in the tiles, because saving can move or remove the tile.
  const [editingLink, setEditingLink] = useState(null);
  const [settings, setSettings] = useState(null);
  // Every container and link whose settings were opened: its dialog stays mounted, so a save and its error outlive closing it.
  const [visited, setVisited] = useState([]);
  // A link just added opens its settings by itself when its icon fails, so no tile opened them.
  const followContainer = useSettingsFocus(settings?.entryId ?? editingLink?.id ?? null, { toTile: Boolean(editingLink?.alert) });
  const [showAll, setShowAll] = useLocalStorage(STORAGE_KEYS.SHOW_ALL, false);
  const [showStopped, setShowStopped] = useLocalStorage(STORAGE_KEYS.SHOW_STOPPED, false);
  const [storedGroupBy, setGroupBy] = useLocalStorage(STORAGE_KEYS.GROUP_BY, GROUP_BY.HOST_STACK);
  const groupBy = Object.values(GROUP_BY).includes(storedGroupBy) ? storedGroupBy : GROUP_BY.HOST_STACK;
  const [theme, setTheme] = useTheme();
  const { data: fetched, isLoading, error } = useDashboard();
  const data = fetched ?? EMPTY;
  const { links } = data;
  const initialError = error && !fetched;
  const show = useMemo(() => ({ showAll, showStopped }), [showAll, showStopped]);
  const containers = useMemo(() => data.containers.filter(container => isShown(container, show)), [data.containers, show]);
  const hiddenContainers = useMemo(() => data.containers.filter(container => container.hidden), [data.containers]);
  // Hidden containers that would show otherwise, by source.
  const hiddenCounts = useMemo(() => {
    const result = {};
    hiddenContainers.filter(container => notShownReason(container, show) === null)
      .forEach(container => { result[container.sourceId] = (result[container.sourceId] ?? 0) + 1; });
    return result;
  }, [hiddenContainers, show]);
  const filterExists = data.sources.some(source => source.id === selectedHost) || (selectedHost === EXTERNAL.ID && links.length > 0);
  const hostFilter = filterExists ? selectedHost : 'all';
  const counts = useMemo(() => {
    const result = Object.fromEntries(data.sources.map(source => [source.id, 0]));
    containers.forEach(container => { result[container.sourceId] = (result[container.sourceId] ?? 0) + 1; });
    return result;
  }, [data.sources, containers]);
  const sections = useMemo(
    () => buildSections({ sources: data.sources, containers, links, groupBy, hostFilter, query }),
    [data.sources, containers, links, groupBy, hostFilter, query]);
  const stacks = useMemo(() => stackOptions(data.containers, links), [data.containers, links]);
  const sourcesById = useMemo(() => Object.fromEntries(data.sources.map(source => [source.id, source])), [data.sources]);
  const match = useMemo(
    () => (filterFocused ? bestMatch({ sections, sourcesById, query }) : null), [filterFocused, sections, sourcesById, query]);
  const matchId = match?.id ?? null;
  // Only for what the user does: a refresh that changes the match mustn't move the page.
  useEffect(() => {
    document.querySelector('.tile--match')?.scrollIntoView({ block: 'nearest' });
  }, [filterFocused, query]);

  const visit = useCallback(id => setVisited(current => (current.includes(id) ? current : [...current, id])), []);
  const openLinkSettings = useCallback((id, alert = null) => {
    setEditingLink({ id, alert });
    visit(id);
  }, [visit]);
  const openContainerSettings = useCallback((entryId) => {
    setSettings({ entryId });
    visit(entryId);
  }, [visit]);
  // Removed from Docker.
  if (settings && !data.containers.some(container => container.entryId === settings.entryId)) setSettings(null);
  // Deleted elsewhere. Links aren't known yet while the first request is running.
  if (editingLink && fetched && !links.some(link => link.id === editingLink.id)) setEditingLink(null);

  const sectionList = sections.map(section => (
    <SourceSection
      key={section.id}
      section={section}
      sourcesById={sourcesById}
      showAll={showAll}
      showStopped={showStopped}
      hiddenCount={hiddenCounts[section.id]}
      matchId={matchId}
      onOpenLinkSettings={openLinkSettings}
      onOpenContainerSettings={openContainerSettings}
    />
  ));

  return (
    <div>
      <Header
        query={query}
        onQueryChange={setQuery}
        match={match}
        onFilterFocusChange={setFilterFocused}
        sources={initialError ? [] : data.sources}
        counts={counts}
        linkCount={links.length}
        hostFilter={hostFilter}
        onHostFilterChange={setSelectedHost}
        onOpenSettings={() => setShowSettings(true)}
      />
      <main className="page">
        <Inventory
          isLoading={isLoading}
          failed={Boolean(initialError)}
          query={query}
          sections={sections}
          sectionList={sectionList}
          sources={data.sources}
          hostFilter={hostFilter}
          groupBy={groupBy}
          show={show}
          containers={data.containers}
          sourcesById={sourcesById}
          hiddenCounts={hiddenCounts}
          onClearQuery={() => setQuery('')}
          onIncludeStopped={() => setShowStopped(true)}
          onOpenContainerSettings={openContainerSettings}
          onUnhide={followContainer}
        />
      </main>
      {/* Never together with a container's settings: Escape would close both. They come back when those close. */}
      {showSettings && !settings && (
        <AppSettings
          showStopped={showStopped}
          showAll={showAll}
          onToggleShowStopped={setShowStopped}
          onToggleShowAll={setShowAll}
          theme={theme}
          onThemeChange={setTheme}
          groupBy={groupBy}
          onGroupByChange={setGroupBy}
          counts={counts}
          onClose={() => setShowSettings(false)}
          sources={initialError ? [] : data.sources}
          linkCount={links.length}
          versionChecks={data.versionChecks}
          linksUnavailable={Boolean(initialError)}
          hiddenContainers={hiddenContainers}
          onOpenContainerSettings={openContainerSettings}
          stacks={stacks}
          onLinkIconFailed={(id) => { setShowSettings(false); openLinkSettings(id, LINK_ICON_FAILED); }}
        />
      )}
      {data.containers.filter(container => visited.includes(container.entryId)).map(container => (
        <ContainerSettingsHost
          key={container.entryId}
          container={container}
          source={sourcesById[container.sourceId]}
          open={settings?.entryId === container.entryId}
          onClose={() => setSettings(null)}
        />
      ))}
      {links.filter(link => visited.includes(link.id)).map(link => (
        <LinkSettingsHost
          key={link.id}
          link={link}
          open={editingLink?.id === link.id}
          stacks={stacks}
          initialAlert={editingLink?.alert}
          onClose={() => setEditingLink(null)}
          onDeleted={() => setEditingLink(null)}
        />
      ))}
    </div>
  );
}

export default App;
