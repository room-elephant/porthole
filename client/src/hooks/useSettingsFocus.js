import { useCallback, useEffect, useRef } from 'react';

const slotOf = entryId => [...document.querySelectorAll('[data-entry-key]')]
  .find(slot => slot.dataset.entryKey === entryId);

/**
 * Puts focus back on a container or link once its settings, open for `openEntryId`, close. A save can move its tile,
 * turn it into a chip or remove it, even after closing, which drops the focus the dialog gave back. The entry is followed
 * until the user moves elsewhere; the header's Settings button stands in for one that is gone.
 * With `toTile`, focus goes to the tile even though the settings were opened from elsewhere.
 *
 * Returns `follow(entryId)`, for a button elsewhere that removes itself by bringing that entry back.
 */
export const useSettingsFocus = (openEntryId, { toTile = false } = {}) => {
  const target = useRef(null);
  useEffect(() => {
    if (!openEntryId) return undefined;
    target.current = null;
    return () => {
      target.current = openEntryId;
      // The dialog has just given focus back to what opened it.
      if (toTile) document.activeElement?.blur();
    };
  }, [openEntryId, toTile]);
  useEffect(() => {
    const moved = event => {
      if (target.current && !slotOf(target.current)?.contains(event.target)) target.current = null;
    };
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', moved);
    return () => {
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', moved);
    };
  }, []);
  // After every render, since any of them can move the tile.
  useEffect(() => {
    if (!target.current || document.activeElement !== document.body) return;
    const card = slotOf(target.current)?.querySelector('.chip, .tile-menu');
    (card ?? document.querySelector('button[aria-label="Settings"]'))?.focus();
  });
  return useCallback(entryId => { target.current = entryId; }, []);
};
