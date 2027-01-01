import { describe, it, expect } from 'vitest';
import { imageTag, missingVariantNote, versionText } from '../../utils/versions';

describe('imageTag', () => {
  it.each([
    ['redis:7.4.1-alpine', '7.4.1-alpine'],
    ['localhost:5000/app:1.2', '1.2'],
    ['localhost:5000/app', null],
    ['app@sha256:abc', null],
    ['app:1.2@sha256:abc', '1.2'],
    ['sha256:17abc', null],
  ])('reads the tag of %s', (image, tag) => {
    expect(imageTag(image)).toBe(tag);
  });
});

describe('versionText', () => {
  it.each([
    ['7.4.1-alpine', '7.4.1', '7.4.1-alpine'],
    ['1.29-alpine', '1.29.8', '1.29.8'],
    ['2.11.9-alpine', 'v2.11.9', '2.11.9-alpine'],
    ['latest', 'v2.11.9', 'v2.11.9'],
    ['latest', '1.31.2', '1.31.2'],
    [null, '1.31.2', '1.31.2'],
    ['latest', null, null],
  ])('shows tag %s with version %s as %s', (tag, version, text) => {
    expect(versionText({ tag, version })).toBe(text);
  });
});

describe('missingVariantNote', () => {
  const GENERAL = 'No tag like yours has this version';
  it.each([
    ['redis:8.4.0-bookworm', 'No -bookworm tag for this version'],
    ['php:8.3-fpm-bookworm', 'No -fpm-bookworm tag for this version'],
    ['jellyfin:10.11.11', GENERAL],
    ['sonarr:4.0.5-ls66', GENERAL],
    ['postgres:17-alpine3.20', GENERAL],
    ['app:10.11.11ubu2404-ls42', GENERAL],
    ['app@sha256:abc', GENERAL],
  ])('explains what is missing for %s', (image, note) => {
    expect(missingVariantNote(image)).toBe(note);
  });
});
