import { SearchX } from 'lucide-react';
import HiddenContainerRow from './HiddenContainerRow';
import { notShownReason } from '../utils/dashboard';

const hiddenHeading = count => (count === 1 ? '1 hidden container matches' : `${count} hidden containers match`);

/** `hidden` are the hidden containers the search found; `show` is the current "Show…" settings. */
export default function NoResults({ query, show, hidden, sourcesById, onClear, onIncludeStopped, onOpenContainerSettings, onUnhide }) {
  const { showStopped } = show;
  return (
    <div className="no-results">
      <span className="no-results-icon"><SearchX size={24} aria-hidden="true" /></span>
      <h3>{`No containers match “${query.trim()}”`}</h3>
      <p>
        Searched names, images and hosts.
        {!showStopped && ' Stopped containers are hidden.'}
      </p>
      {hidden.length > 0 && (
        <div className="no-results-hidden">
          <p>{hiddenHeading(hidden.length)}</p>
          <ul className="hidden-list">
            {hidden.map(container => (
              <HiddenContainerRow key={container.entryId} container={container} sourceName={sourcesById[container.sourceId]?.name}
                reason={notShownReason(container, show)} onOpenSettings={onOpenContainerSettings} onUnhide={onUnhide} />
            ))}
          </ul>
        </div>
      )}
      <div className="no-results-actions">
        <button type="button" className="btn-secondary" onClick={onClear}>Clear filter</button>
        {!showStopped && <button type="button" className="btn-ghost" onClick={onIncludeStopped}>Include stopped</button>}
      </div>
    </div>
  );
}
