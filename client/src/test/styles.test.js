import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const css = readFileSync('src/index.css', 'utf8');

describe('index.css', () => {
  it('keeps the unhealthy tile border rule whole', () => {
    expect(css).toMatch(/\.tile--unhealthy \.status-dot,\s*\.tile--unhealthy \.update-badge \{ border-color: var\(--bad-bg\); \}/);
  });

  it('styles the link globe on every tile, not only unhealthy ones', () => {
    expect(css).toMatch(/^\.link-icon-globe \{/m);
    expect(css).not.toMatch(/\.tile--unhealthy \.link-icon-globe/);
  });

  // jsdom does no hit-testing, so clicking the switch in a component test passes even when a browser swallows it.
  it('lets clicks on a toggle switch through to the checkbox under it', () => {
    expect(css).toMatch(/^\.toggle-slider \{[^}]*pointer-events: none;[^}]*\}/m);
  });

  // jsdom does no layout. With many hosts the search shrinks first, then the host buttons scroll, all in one row.
  it('makes room for the host buttons by shrinking the search before they scroll', () => {
    const rule = selector => css.match(new RegExp(`^${RegExp.escape(selector)} \\{([^}]*)\\}`, 'm'))[1];
    expect(rule('.filter')).toMatch(/flex: 1 0 200px;/);
    expect(rule('.filter')).toMatch(/min-width: 200px;/);
    expect(rule('.host-pills')).not.toMatch(/max-width/);
    expect(css).toMatch(/@media \(min-width: 640px\) \{\s*\.app-bar-inner \{\s*flex-wrap: nowrap;\s*\}\s*\}/);
  });

  // A later rule wins, so the override must come after the animation it changes.
  it.each(['.modal-content', '.host-row .status-spinner', '.status-row .status-spinner', '.icon-spinner'])(
    'stops or slows the motion of %s when the browser asks for reduced motion', (selector) => {
      const animated = css.search(new RegExp(`^${RegExp.escape(selector)} \\{[^}]*animation:`, 'm'));
      expect(animated).toBeGreaterThan(-1);
      const reduced = css.slice(animated).matchAll(/@media \(prefers-reduced-motion: reduce\) \{(.*?\})\s*\}/gs);
      expect([...reduced].map(([, rules]) => rules).join(''))
        .toMatch(new RegExp(`${RegExp.escape(selector)}[^{}]*\\{[^}]*animation(-duration)?:`));
    });

  // A color fixed in a rule would stay the same in both themes.
  it('takes every color from a variable', () => {
    const rules = css.slice(css.indexOf('\n}\n')).replace(/\/\*.*?\*\//gs, '').replace(/mask-image:[^;]*;/g, '');
    expect(rules.match(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\([^)]*\)|\b(?:white|black)\b(?!-)/gi) ?? []).toEqual([]);
  });
});
