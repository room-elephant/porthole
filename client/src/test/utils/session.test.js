import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const REDIRECT = { type: 'opaqueredirect' };
const OK = { type: 'basic', ok: true };

describe('session', () => {
  let session;
  let reload;
  let visibility;

  beforeEach(async () => {
    vi.resetModules();
    sessionStorage.clear();
    reload = vi.fn();
    vi.stubGlobal('location', { reload });
    visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    session = await import('../../utils/session');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const answer = (response) => {
    const fetch = vi.fn().mockResolvedValue(response);
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('reloads the page when the API redirects to a login', async () => {
    const fetch = answer(REDIRECT);
    expect(await session.reloadIfSessionExpired()).toBe(true);
    expect(fetch).toHaveBeenCalledWith('/api/dashboard', { redirect: 'manual', cache: 'no-store' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload when the API answers', async () => {
    answer(OK);
    expect(await session.reloadIfSessionExpired()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(await session.reloadIfSessionExpired()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once when several requests fail together', async () => {
    answer(REDIRECT);
    const results = await Promise.all([session.reloadIfSessionExpired(), session.reloadIfSessionExpired()]);
    expect(results).toEqual([true, true]);
    expect(await session.reloadIfSessionExpired()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload again when the last reload did not restore the session', async () => {
    answer(REDIRECT);
    await session.reloadIfSessionExpired();
    vi.resetModules();
    const afterReload = await import('../../utils/session');
    expect(await afterReload.reloadIfSessionExpired()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    afterReload.sessionWorks();
    expect(await afterReload.reloadIfSessionExpired()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('never reloads or throws when the browser blocks storage', async () => {
    answer(REDIRECT);
    vi.stubGlobal('sessionStorage', {
      getItem: () => { throw new DOMException('blocked', 'SecurityError'); },
      setItem: () => { throw new DOMException('blocked', 'SecurityError'); },
      removeItem: () => { throw new DOMException('blocked', 'SecurityError'); },
    });
    expect(() => session.sessionWorks()).not.toThrow();
    expect(await session.reloadIfSessionExpired()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload when the reload cannot be remembered', async () => {
    answer(REDIRECT);
    vi.stubGlobal('sessionStorage', {
      getItem: () => null,
      setItem: () => { throw new DOMException('full', 'QuotaExceededError'); },
    });
    expect(await session.reloadIfSessionExpired()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('waits for a hidden tab to be shown', async () => {
    answer(REDIRECT);
    visibility.mockReturnValue('hidden');
    expect(await session.reloadIfSessionExpired()).toBe(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).not.toHaveBeenCalled();

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
