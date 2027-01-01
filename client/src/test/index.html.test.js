import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { STORAGE_KEYS } from '../constants';

const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
const [first] = page.querySelectorAll('script, link[rel="stylesheet"]');
const run = () => new Function(first.textContent)();
const applied = () => document.documentElement.dataset.theme;

describe('the theme script in index.html', () => {
  afterEach(() => { delete document.documentElement.dataset.theme; });

  it('runs before any stylesheet or other script', () => {
    expect(first.matches('script:not([src], [type])')).toBe(true);
    expect(first.textContent).toContain(STORAGE_KEYS.THEME);
  });

  it.each([
    ['"light"', 'light'],
    ['"dark"', 'dark'],
    ['"system"', undefined],
    ['"sepia"', undefined],
    ['{broken', undefined],
    [null, undefined],
  ])('with %s saved, sets %s', (saved, theme) => {
    if (saved !== null) localStorage.setItem(STORAGE_KEYS.THEME, saved);
    run();
    expect(applied()).toBe(theme);
  });

  it('follows the system when storage is blocked', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    try {
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
      expect(run).not.toThrow();
    } finally {
      Object.defineProperty(window, 'localStorage', descriptor);
    }
    expect(applied()).toBeUndefined();
  });
});
