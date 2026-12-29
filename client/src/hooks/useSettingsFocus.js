import { useCallback, useEffect, useRef } from 'react';

const slotOf = entryId => [...document.querySelectorAll('[data-container-key]')]
  .find(slot => slot.dataset.containerKey === entryId);

/**
 * Puts focus back on a container once its settings, open for `openEntryId`, close. A save can turn its tile into a
 * chip or remove it, even after closing, which drops the focus the dialog gave back. The container is followed until
 * the user moves elsewhere; the header's Settings button stands in for one that is gone.
 *
 * Returns `follow(entryId)`, for a button elsewhere that removes itself by bringing that container back.
 */
export const useSettingsFocus = openEntryId => {
  const target = useRef(null);
  useEffect(() => {
    if (!openEntryId) return undefined;
    target.current = null;
    return () => { target.current = openEntryId; };
  }, [openEntryId]);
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
  // After every render, since any of them can move the container.
  useEffect(() => {
    if (!target.current || document.activeElement !== document.body) return;
    const card = slotOf(target.current)?.querySelector('.chip, .tile-menu');
    (card ?? document.querySelector('button[aria-label="Settings"]'))?.focus();
  });
  return useCallback(entryId => { target.current = entryId; }, []);
};
