import { ArrowUp } from 'lucide-react';
import FavoriteBadge from './FavoriteBadge';
import { useContainerCard } from '../hooks/useContainerCard';

/** Compact button for a container without a web UI; opens its settings. */
export default function ContainerChip({ container, sourceOnline = true, hostTag = null, onOpenSettings }) {
    const { status, showUpdate } = useContainerCard(container, { sourceOnline });
    const title = status.kind === 'ok' || status.kind === 'update' ? 'Running' : status.label;
    const label = `${container.displayName} settings${showUpdate ? ', update available' : ''}`;

    return (
        <button type="button" className={`chip chip--${status.kind}`} aria-label={label} onClick={() => onOpenSettings(container.entryId)}>
            <span className={`status-dot dot-${status.dot}`} title={title}></span>
            {container.favorite && <FavoriteBadge className="chip-favorite" />}
            <span className="chip-name">{container.displayName}</span>
            {showUpdate && (
                <span className="chip-update-badge" title="Update available">
                    <ArrowUp size={8} strokeWidth={4} aria-hidden="true" />
                </span>
            )}
            {status.label && <span className="chip-suffix">{' · '}<span className={`label-${status.kind}`}>{status.label}</span></span>}
            {hostTag && <span className="chip-suffix">{` · ${hostTag}`}</span>}
        </button>
    );
}
