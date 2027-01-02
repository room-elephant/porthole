import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const css = readFileSync('src/index.css', 'utf8');

describe('index.css', () => {
  it('keeps the unhealthy tile border rule whole', () => {
    expect(css).toMatch(/\.tile--unhealthy \.status-dot,\s*\.tile--unhealthy \.update-badge \{ border-color: var\(--bad-bg\); \}/);
  });

  it('gives the star of a dashed tile the same ring as its status dot', () => {
    expect(css).toMatch(/\.tile--dashed \.favorite-badge,\s*\.tile--dashed \.status-dot \{ border-color: var\(--bg\); \}/);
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

const root = css.slice(0, css.indexOf('\n}\n'));
const tokens = Object.fromEntries([...root.matchAll(/^ {2}--([\w-]+): (.*);$/gm)].map(([, name, value]) => [name, value]));

/** [red, green, blue, alpha] of the token's value in the light theme. */
const lightColor = (name) => {
  const color = tokens[name].match(/light-dark\((#\w+|rgba\([^)]*\))/)?.[1] ?? tokens[name];
  if (color.startsWith('rgba')) return color.match(/[\d.]+/g).map(Number);
  return [...color.match(/[0-9a-f]{2}/gi).map(pair => parseInt(pair, 16)), 1];
};
const over = ([r, g, b, alpha], below) => [r, g, b].map((channel, i) => channel * alpha + below[i] * (1 - alpha));
const luminance = (color) => {
  const [r, g, b] = color.map(channel => channel / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (text, background) => {
  const [low, high] = [text, background].map(luminance).sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};

describe('themes', () => {
  it('follows the system unless a theme is chosen', () => {
    expect(root).toMatch(/^ {2}color-scheme: light dark;$/m);
    expect(css).toContain(':root[data-theme="light"] { color-scheme: light; }');
    expect(css).toContain(':root[data-theme="dark"] { color-scheme: dark; }');
    // The build's fallback for older browsers works only when nothing else sets it.
    expect(css.match(/color-scheme:/g)).toHaveLength(3);
  });

  it('gives every color a light and a dark value', () => {
    const sameInBoth = ['primary', 'primary-hover', 'on-solid', 'danger'];
    const single = Object.entries(tokens).filter(([, value]) => /#|rgba/.test(value) && !value.includes('light-dark(')).map(([name]) => name);
    expect(single.sort()).toEqual(sameInBoth.sort());
  });

  // A translucent background is checked over each surface it can sit on.
  it.each([
    ['text', ['bg', 'surface', 'inset', 'hover', 'backdrop', 'selected', 'bad-bg', 'handle', 'tag-bg', 'accent-tint']],
    ['text-strong', ['bg', 'surface', 'inset', 'hover', 'hover-strong']],
    ['text-2', ['bg', 'surface', 'inset', 'hover', 'hover-strong', 'tag-bg']],
    ['text-muted', ['bg', 'surface', 'inset', 'hover', 'selected', 'bad-bg', 'handle', 'tag-bg', 'hover-strong', 'update-bg', 'update-tint']],
    ['accent-3', ['bg', 'surface', 'inset', 'hover', 'selected', 'accent-tag', 'accent-tint']],
    ['ok-text', ['bg', 'surface', 'inset', 'hover', 'handle']],
    ['warn-text', ['bg', 'surface', 'inset', 'hover']],
    ['bad-text', ['bg', 'surface', 'inset', 'hover', 'bad-bg']],
    ['bad-title', ['bad-bg', 'hover']],
    ['update-text', ['surface', 'inset', 'update-bg', 'update-tint']],
    ['update-title', ['surface', 'inset', 'update-bg', 'update-tint']],
    ['link-badge-text', ['link-badge-bg']],
    ['on-solid', ['primary', 'primary-hover', 'danger', 'update']],
  ])('keeps %s readable in light', (text, backgrounds) => {
    const low = backgrounds.flatMap(background => ['bg', 'surface', 'inset'].map((below) => {
      const ratio = contrast(lightColor(text), over(lightColor(background), lightColor(below)));
      return ratio < 4.5 ? `${background} over ${below}: ${ratio.toFixed(2)}` : null;
    })).filter(Boolean);
    expect(low).toEqual([]);
  });

  it('sets the active icon tab apart from the row it sits in', () => {
    const background = selector => css.match(new RegExp(`^${RegExp.escape(selector)} \\{[^}]*background: var\\(--([\\w-]+)\\)`, 'm'))[1];
    expect(lightColor(background('.icon-tab--active'))).not.toEqual(lightColor(background('.icon-tabs')));
  });

  it('changes the border of icon tiles and the upload area on hover', () => {
    expect(lightColor('border-hover')).not.toEqual(lightColor('border'));
    expect(lightColor('border-hover')).not.toEqual(lightColor('border-dashed'));
  });

  // Many controls show nothing else when focused.
  it.each(['bg', 'surface', 'inset', 'hover', 'bad-bg'])('keeps the focus ring visible on %s in light', (background) => {
    const below = lightColor(background);
    expect(contrast(over(lightColor('focus-ring'), below), below)).toBeGreaterThanOrEqual(3);
  });

  // Too pale for text in light: text uses accent-3 and bad-text.
  it('keeps text off the two colors meant for borders and dots', () => {
    expect(css.match(/(?<![\w-])color: var\(--(?:accent-2|bad)\)/g) ?? []).toEqual([]);
  });
});
