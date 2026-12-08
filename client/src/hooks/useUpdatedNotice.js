import { useCallback, useEffect, useState } from 'react';

export const UPDATED_NOTICE_MS = 4000;

/** A short confirmation such as "Icon updated" that clears itself; a new one replaces it and restarts the time. */
export const useUpdatedNotice = (ms = UPDATED_NOTICE_MS) => {
  const [current, setCurrent] = useState(null);
  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(() => setCurrent(null), ms);
    return () => clearTimeout(timer);
  }, [current, ms]);
  // A fresh object per announcement restarts the timer even for the same text.
  const announce = useCallback(text => setCurrent({ text }), []);
  const clear = useCallback(() => setCurrent(null), []);
  return { notice: current?.text ?? null, announce, clear };
};
