import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { STORAGE_KEYS } from '../constants';

const html = readFileSync('index.html', 'utf8');
const script = html.match(/<script>(.*?)<\/script>/s)?.[1];
const run = () => new Function(script)();
const applied = () => document.documentElement.dataset.theme;

describe('the theme script in index.html', () => {
  afterEach(() => { delete document.documentElement.dataset.theme; });

  it('runs before any stylesheet or other script', () => {
    expect(html.indexOf('<script>')).toBeGreaterThan(-1);
    expect(html.indexOf('<script>')).toBeLessThan(html.search(/rel="stylesheet"|<script type="module"/));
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
