import { useState, useMemo, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Header from './components/Header';
import NoResults from './components/NoResults';
import SkeletonTile from './components/SkeletonTile';
import SourceSection, { EmptyState, OfflineBanner } from './components/SourceSection';
import AppSettings from './components/AppSettings';
import LinkSettings from './components/LinkSettings';
import ContainerSettingsHost from './components/ContainerSettingsHost';
import HiddenNotice from './components/HiddenNotice';
import { hiddenMutationKey } from './hooks/useContainerHidden';
import { useDashboard } from './hooks/useDashboard';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useSettingsFocus } from './hooks/useSettingsFocus';
import { EXTERNAL, STORAGE_KEYS, GROUP_BY } from './constants';
import { buildSections, hiddenMatches } from './utils/containers';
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
  const queryClient = useQueryClient();
  const [showSettings, setShowSettings] = useState(false);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedHost, setSelectedHost] = useState('all');
  // The dialogs live here, not in the tiles, because saving can move or remove the tile.
  const [editingLink, setEditingLink] = useState(null);
  const [settings, setSettings] = useState(null);
  // Every container whose settings were opened: its dialog stays mounted, so a save and its error outlive closing it.
  const [visited, setVisited] = useState([]);
  // The container last hidden from its tile's settings, or being hidden, once those closed.
  const [undoEntryId, setUndoEntryId] = useState(null);
  const forgetUndo = useCallback(() => setUndoEntryId(null), []);
  const followContainer = useSettingsFocus(settings?.entryId ?? null);
  const [showAll, setShowAll] = useLocalStorage(STORAGE_KEYS.SHOW_ALL, false);
  const [showStopped, setShowStopped] = useLocalStorage(STORAGE_KEYS.SHOW_STOPPED, false);
  const [showSelf, setShowSelf] = useLocalStorage(STORAGE_KEYS.SHOW_SELF, true);
  const [storedGroupBy, setGroupBy] = useLocalStorage(STORAGE_KEYS.GROUP_BY, GROUP_BY.HOST_STACK);
  const groupBy = Object.values(GROUP_BY).includes(storedGroupBy) ? storedGroupBy : GROUP_BY.HOST_STACK;
  const { data: fetched, isLoading, error } = useDashboard();
  const data = fetched ?? EMPTY;
  const { links } = data;
  const initialError = error && !fetched;
  const show = useMemo(() => ({ showAll, showStopped, showSelf }), [showAll, showStopped, showSelf]);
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

  const linkBeingEdited = links.find(link => link.id === editingLink?.id);
  const openLinkSettings = useCallback(id => setEditingLink({ id, alert: null }), []);
  const openContainerSettings = useCallback((entryId, offerUndo) => {
    setSettings({ entryId, offerUndo });
    setVisited(current => (current.includes(entryId) ? current : [...current, entryId]));
  }, []);
  const openFromTile = useCallback(entryId => openContainerSettings(entryId, true), [openContainerSettings]);
  const openFromList = entryId => openContainerSettings(entryId, false);
  const closeAppSettings = () => {
    setShowSettings(false);
    setHiddenOpen(false);
  };
  const closeContainerSettings = () => {
    const container = data.containers.find(candidate => candidate.entryId === settings.entryId);
    // A save still running decides, whichever way it goes.
    const saving = queryClient.getMutationCache()
      .find({ mutationKey: hiddenMutationKey(container), exact: true, status: 'pending' });
    const hidden = saving ? saving.state.variables.hidden : container.hidden;
    if (hidden && settings.offerUndo) setUndoEntryId(settings.entryId);
    if (!hidden && undoEntryId === settings.entryId) setUndoEntryId(null);
    setSettings(null);
  };
  const undoable = data.containers.find(container => container.entryId === undoEntryId);
  // Removed from Docker.
  if (undoEntryId && !undoable) setUndoEntryId(null);
  if (settings && !data.containers.some(container => container.entryId === settings.entryId)) setSettings(null);
  // Deleted elsewhere. Links aren't known yet while the first request is running.
  if (editingLink && fetched && !linkBeingEdited) setEditingLink(null);

  const sectionList = sections.map(section => (
    <SourceSection
      key={section.id}
      section={section}
      sourcesById={sourcesById}
      showAll={showAll}
      showStopped={showStopped}
      hiddenCount={hiddenCounts[section.id]}
      onOpenLinkSettings={openLinkSettings}
      onOpenContainerSettings={openFromTile}
    />
  ));

  return (
    <div>
      <Header
        query={query}
        onQueryChange={setQuery}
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
          onOpenContainerSettings={openFromList}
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
          showSelf={showSelf}
          onToggleShowSelf={setShowSelf}
          groupBy={groupBy}
          onGroupByChange={setGroupBy}
          counts={counts}
          onClose={closeAppSettings}
          sources={initialError ? [] : data.sources}
          linkCount={links.length}
          versionChecks={data.versionChecks}
          linksUnavailable={Boolean(initialError)}
          hiddenContainers={hiddenContainers}
          hiddenOpen={hiddenOpen}
          onHiddenOpenChange={setHiddenOpen}
          onOpenContainerSettings={openFromList}
          stacks={stacks}
          onLinkIconFailed={(id) => { closeAppSettings(); setEditingLink({ id, alert: LINK_ICON_FAILED }); }}
        />
      )}
      {data.containers.filter(container => visited.includes(container.entryId)).map(container => (
        <ContainerSettingsHost
          key={container.entryId}
          container={container}
          source={sourcesById[container.sourceId]}
          open={settings?.entryId === container.entryId}
          onClose={closeContainerSettings}
        />
      ))}
      {undoable && <HiddenNotice key={undoable.entryId} container={undoable} onUndo={followContainer} onDone={forgetUndo} />}
      {linkBeingEdited && (
        <LinkSettings
          key={linkBeingEdited.id}
          link={linkBeingEdited}
          stacks={stacks}
          initialAlert={editingLink.alert}
          onClose={() => setEditingLink(null)}
          onDeleted={() => setEditingLink(null)}
        />
      )}
    </div>
  );
}

export default App;
