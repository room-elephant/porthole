import { useEffect, useState } from 'react';
import { useContainerHidden } from '../hooks/useContainerHidden';

const NOTICE_MS = 8000;

/**
 * Offers to undo hiding `container`, whose settings just closed, once the hide is confirmed. Calls `onDone` when there
 * is nothing left to undo: it wasn't hidden, it is visible again, or the time ran out.
 */
export default function HiddenNotice({ container, onUndo, onDone }) {
  const { setHidden, isSaving, saveError } = useContainerHidden(container);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const { hidden } = container;
  // Removing the notice reports neither the pointer nor the focus leaving, so they only count while it shows.
  const held = isSaving || (hidden && (hovered || focused));
  useEffect(() => {
    if (held) return undefined;
    const timer = setTimeout(onDone, hidden ? NOTICE_MS : 0);
    return () => clearTimeout(timer);
  }, [held, hidden, onDone]);
  if (!hidden) return null;
  const undo = () => {
    onUndo(container.entryId);
    setHidden(false);
  };
  return (
    <output className="hidden-notice" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      <span className="hidden-notice-text">
        {saveError ? `Could not unhide ${container.displayName}` : `${container.displayName} hidden`}
      </span>
      <button type="button" className="hidden-notice-undo" onClick={undo}>Undo</button>
    </output>
  );
}
