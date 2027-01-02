import { memo } from 'react';
import { MoreVertical } from 'lucide-react';
import { useContainerCard } from '../hooks/useContainerCard';
import ContainerIcon from './ContainerIcon';
import { getHealthStatus, updateShown } from '../utils/status';

const arraysEqual = (a, b) =>
    a.length === b.length && a.every((v, i) => v.id === b[i].id && v.source === b[i].source && v.url === b[i].url && v.selected === b[i].selected);

function ContainerTile({ container, sourceOnline = true, hostTag = null, isMatch = false, onOpenSettings }) {
    const { selectedEndpoint, status, showUpdate } = useContainerCard(container, { sourceOnline });
    const openSettings = () => onOpenSettings(container.entryId);
    const isLink = status.openable && Boolean(selectedEndpoint);
    const settingsLabel = `${container.displayName} settings`;

    const content = (
        <>
            <ContainerIcon container={container} status={status} showUpdate={showUpdate} size={40} />
            <span className="tile-text">
                <span className="tile-name-row">
                    <span className="tile-name" title={container.name}>{container.displayName}</span>
                    {hostTag && <span className="tile-tag" title="Host">{hostTag}</span>}
                </span>
                <span className="tile-sub">
                    {status.label && (
                        <>
                            <span className={`tile-label label-${status.kind}`}>{status.label}</span>
                            <span className="tile-dot" aria-hidden="true">·</span>
                        </>
                    )}
                    <span className="tile-image" title={container.image}>{`\u200E${container.image}\u200E`}</span>
                </span>
            </span>
            {isMatch && <kbd className="tile-enter" aria-hidden="true">Enter</kbd>}
        </>
    );

    return (
        <div className={`tile tile--${status.kind}${status.openable ? '' : ' tile--dashed'}${isMatch ? ' tile--match' : ''}`}>
            {isLink ? (
                <a className="tile-main" href={selectedEndpoint.url} target="_blank" rel="noopener">
                    {content}
                </a>
            ) : (
                <button type="button" className="tile-main" aria-label={settingsLabel} onClick={openSettings}>
                    {content}
                </button>
            )}
            <button type="button" className="tile-menu" aria-label={settingsLabel} onClick={openSettings}>
                <MoreVertical size={18} aria-hidden="true" />
            </button>
        </div>
    );
}

/**
 * Memoized ContainerTile component.
 * Ignore uptime-only changes, but refresh when Docker health changes.
 * `onOpenSettings` isn't compared, so it must be stable.
 */
export default memo(ContainerTile, (prevProps, nextProps) => {
    const prev = prevProps.container;
    const next = nextProps.container;
    return (
        prev.id === next.id &&
        prev.sourceId === next.sourceId &&
        prevProps.sourceOnline === nextProps.sourceOnline &&
        prevProps.hostTag === nextProps.hostTag &&
        prevProps.isMatch === nextProps.isMatch &&
        prev.name === next.name &&
        prev.displayName === next.displayName &&
        prev.state === next.state &&
        getHealthStatus(prev.status) === getHealthStatus(next.status) &&
        prev.image === next.image &&
        prev.iconUrl === next.iconUrl &&
        prev.favorite === next.favorite &&
        prev.hasEndpoints === next.hasEndpoints &&
        prev.hasWebUi === next.hasWebUi &&
        updateShown(prev) === updateShown(next) &&
        arraysEqual(prev.endpoints, next.endpoints)
    );
});
