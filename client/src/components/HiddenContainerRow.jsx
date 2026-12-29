import { useContainerHidden } from '../hooks/useContainerHidden';

/**
 * A hidden container in a list. The name opens its settings; `reason` says why it would stay off the dashboard once
 * unhidden. `onUnhide(entryId)` runs when Unhide is pressed, before the row goes away.
 */
export default function HiddenContainerRow({ container, sourceName, reason, onOpenSettings, onUnhide }) {
  const { setHidden, isSaving, saveError } = useContainerHidden(container);
  const { entryId, displayName } = container;
  const unhide = () => {
    onUnhide?.(entryId);
    setHidden(false);
  };
  return (
    <li className="hidden-row">
      <button type="button" className="hidden-row-name" aria-label={`${displayName} settings`} title={container.name} onClick={() => onOpenSettings(entryId)}>
        {displayName}
      </button>
      <span className="hidden-row-detail">{[sourceName, reason].filter(Boolean).join(' · ')}</span>
      <button type="button" className="hidden-row-unhide" aria-label={`Unhide ${displayName}`} disabled={isSaving} onClick={unhide}>Unhide</button>
      {saveError && <p role="alert" className="selection-error">Could not unhide: {saveError.message}</p>}
    </li>
  );
}
