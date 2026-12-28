import { API } from '../constants';

/** Set before a reload and removed once the dashboard loads, so a reload that didn't help isn't repeated. */
const RELOADED_KEY = 'porthole_sessionReload';

let reloading = false;

/** Without storage a reload loop can't be ruled out, so the page is then never reloaded. */
const hasReloaded = () => {
  try {
    return sessionStorage.getItem(RELOADED_KEY) !== null;
  } catch {
    return true;
  }
};

const rememberReload = () => {
  try {
    sessionStorage.setItem(RELOADED_KEY, 'true');
    return true;
  } catch {
    return false;
  }
};

const reloadWhenVisible = () => {
  if (document.visibilityState !== 'visible') return;
  document.removeEventListener('visibilitychange', reloadWhenVisible);
  window.location.reload();
};

/** Tells an expired login, which an authenticating proxy answers with a redirect, from a server that is down. */
const isSessionExpired = async () => {
  try {
    const response = await fetch(API.DASHBOARD, { redirect: 'manual', cache: 'no-store' });
    return response.type === 'opaqueredirect';
  } catch {
    return false;
  }
};

/**
 * Call after a request fails without a usable response. Only a page load can follow the proxy to its login page, so
 * an expired session reloads the page, once the tab is visible. Resolves to whether the page is about to reload.
 */
export const reloadIfSessionExpired = async () => {
  if (reloading) return true;
  if (hasReloaded()) return false;
  if (!await isSessionExpired()) return false;
  // Another failed request may have got here while this one was waiting.
  if (reloading) return true;
  if (!rememberReload()) return false;
  reloading = true;
  document.addEventListener('visibilitychange', reloadWhenVisible);
  reloadWhenVisible();
  return true;
};

/** Call when the dashboard loads: the next expired session may reload the page again. */
export const sessionWorks = () => {
  try {
    sessionStorage.removeItem(RELOADED_KEY);
  } catch { /* Storage is unavailable, so there is nothing to remove. */ }
};
