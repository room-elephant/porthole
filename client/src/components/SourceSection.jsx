import { useId } from 'react';
import ContainerTile from './ContainerTile';
import ContainerChip from './ContainerChip';
import LinkTile from './LinkTile';
import { isHeadless } from '../utils/endpoints';
import { groupTiles, plural } from '../utils/containers';
import { ASSETS, EXTERNAL } from '../constants';


function emptyMessage(showAll, showStopped) {
  if (!showAll && !showStopped) {
    return 'No running containers with endpoints. Try enabling "Show stopped containers" or "Show containers without a web UI" in settings.';
  }
  if (!showStopped) {
    return 'No running containers found. Try enabling "Show stopped containers" in settings.';
  }
  if (!showAll) {
    return 'No containers with endpoints found. Try enabling "Show containers without a web UI" in settings.';
  }
  return 'Docker is running but no containers exist. Start some containers to see them here.';
}

const DOCS_URL = 'https://github.com/room-elephant/porthole/blob/main/docs/USING_PORTHOLE.md#docker-connections';

/**
 * `hiddenCount` is how many containers would show here if the user hadn't hidden them. Empty hosts leave out the image
 * when there are several, so that it doesn't repeat.
 */
export function EmptyState({ showAll, showStopped, hostName, hiddenCount = 0, showImage = true }) {
  let title = hostName ? `Nothing running on ${hostName} yet` : 'No containers found';
  let message = showAll && showStopped && hostName
    ? 'Start a container and it shows up here automatically, with its Traefik URL or published port.'
    : emptyMessage(showAll, showStopped);
  if (hiddenCount > 0) {
    title = hostName ? `Nothing shown on ${hostName}` : 'No containers shown';
    message = `${hostName ? 'Its' : 'Your'} containers are hidden. Bring them back from Settings → Hidden containers.`;
  }
  return (
    <div className="empty-state">
      {showImage && <img src={ASSETS.PORTHOLE_FULL} alt="" width="112" height="112" />}
      <h3>{title}</h3>
      <p>{message}</p>
      <a href={DOCS_URL} target="_blank" rel="noopener">Add more Docker hosts <span aria-hidden="true">↗</span></a>
    </div>
  );
}

export function OfflineBanner({ source }) {
  return (
    <div className="banner-offline" role="alert">
      <p><strong>{`Can't reach ${source.name}`}</strong></p>
      {source.error && <p>{source.error}</p>}
      <p>Retrying automatically.</p>
    </div>
  );
}

function HostMeta({ section }) {
  const status = section.source.status;
  if (status === 'UP') {
    const { stacks } = section.counts;
    return (
      <span className="section-meta">
        {plural(section.counts.containers, 'container')}
        {stacks > 0 && ` · ${plural(stacks, 'stack')}`}
        {' · Connected'}
      </span>
    );
  }
  if (status === 'DOWN' || status === 'ERROR') {
    const alone = section.counts.containers === 0;
    return (
      // Announced and explained here only when there is no banner to do it.
      <span className="section-meta meta-offline" role={alone ? 'alert' : undefined} title={(alone && section.source.error) || undefined}>
        <span className="meta-dot" aria-hidden="true"></span>
        <span>Unreachable{alone && <span className="meta-retry"> · Retrying automatically</span>}</span>
      </span>
    );
  }
  return <span className="section-meta">Checking…</span>;
}

function ExternalMeta({ section }) {
  const { stacks } = section.counts;
  return (
    <span className="section-meta">
      {plural(section.counts.links, 'link')}
      {stacks > 0 && ` · ${plural(stacks, 'stack')}`}
    </span>
  );
}

function StackMeta({ section }) {
  const { containers, links } = section.counts;
  const count = links > 0 ? plural(containers + links, 'item') : plural(containers, 'container');
  return <span className="section-meta">{`${count} · ${section.hostNames.join(', ')}`}</span>;
}

/** No hosts: its tiles name them. */
function FavoritesMeta({ section }) {
  return <span className="section-meta">{plural(section.counts.containers + section.counts.links, 'item')}</span>;
}

const keyOf = container => container.entryId;

function Group({ group, section, sourcesById, matchId, onOpenLinkSettings, onOpenContainerSettings }) {
  const tiles = groupTiles(group);
  const headless = group.containers.filter(isHeadless);
  if (group.containers.length === 0 && group.links.length === 0) return null;

  // With only one host, the subtitle or the page already names it.
  const showHost = (section.kind === 'stack' || section.kind === 'favorites') && section.hostNames.length > 1;
  const showCount = section.counts.stacks > 1;

  const common = container => ({
    container,
    sourceOnline: sourcesById[container.sourceId]?.status === 'UP',
    hostTag: showHost ? sourcesById[container.sourceId]?.name ?? null : null,
    onOpenSettings: onOpenContainerSettings,
  });

  return (
    <div className="stack-group">
      {group.label && (
        <div className="stack-label">
          <span>{group.label}</span>
          {showCount && <span className="stack-count">{group.count}</span>}
        </div>
      )}
      {tiles.length > 0 && (
        <div className="tile-grid">
          {tiles.map(({ id, container, link }) => (container ? (
            <span key={id} className="card-slot" data-entry-key={id}>
              <ContainerTile {...common(container)} isMatch={id === matchId} />
            </span>
          ) : (
            <span key={id} className="card-slot" data-entry-key={id}>
              <LinkTile link={link} hostTag={showHost ? EXTERNAL.NAME : null} isMatch={id === matchId} onOpenSettings={onOpenLinkSettings} />
            </span>
          )))}
        </div>
      )}
      {headless.length > 0 && (
        <div className="chip-row">
          <span className="chip-row-label">No web UI</span>
          {headless.map(container => (
            <span key={keyOf(container)} className="card-slot" data-entry-key={keyOf(container)}>
              <ContainerChip {...common(container)} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SourceSection({ section, sourcesById, showAll, showStopped, hiddenCount, matchId, onOpenLinkSettings, onOpenContainerSettings }) {
  const headingId = useId();
  const isHost = section.kind === 'host';
  const source = section.source;
  const offline = isHost && (source.status === 'DOWN' || source.status === 'ERROR');
  // With nothing else to show, the subtitle says it all.
  const showBanner = offline && section.counts.containers > 0;
  const showEmpty = isHost && source.status === 'UP' && section.counts.containers === 0;

  return (
    <section className="source-section" aria-labelledby={headingId}>
      <header className="section-header">
        <h2 id={headingId} className="section-title">{section.title}</h2>
        {isHost && <HostMeta section={section} />}
        {section.kind === 'external' && <ExternalMeta section={section} />}
        {section.kind === 'stack' && <StackMeta section={section} />}
        {section.kind === 'favorites' && <FavoritesMeta section={section} />}
      </header>
      {showBanner && <OfflineBanner source={source} />}
      {showEmpty ? (
        <EmptyState showAll={showAll} showStopped={showStopped} hostName={source?.name ?? section.title} hiddenCount={hiddenCount}
          showImage={Object.keys(sourcesById).length < 2} />
      ) : (
        section.groups.map(group => (
          <Group
            key={group.key ?? '\0standalone'}
            group={group}
            section={section}
            sourcesById={sourcesById}
            matchId={matchId}
            onOpenLinkSettings={onOpenLinkSettings}
            onOpenContainerSettings={onOpenContainerSettings}
          />
        ))
      )}
    </section>
  );
}
