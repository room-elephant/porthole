import { useLayoutEffect } from 'react';
import { STORAGE_KEYS, THEME } from '../constants';
import { useLocalStorage } from './useLocalStorage';

/**
 * The saved theme, applied to the page. System sets nothing, so the browser's preference decides.
 * The script in index.html does the same before the first paint.
 * @returns {[string, function]} Tuple of [theme, setTheme]
 */
export const useTheme = () => {
  const [stored, setTheme] = useLocalStorage(STORAGE_KEYS.THEME, THEME.SYSTEM);
  const theme = Object.values(THEME).includes(stored) ? stored : THEME.SYSTEM;

  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    if (theme === THEME.SYSTEM) delete dataset.theme;
    else dataset.theme = theme;
  }, [theme]);

  return [theme, setTheme];
};
