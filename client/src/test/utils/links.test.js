import { describe, it, expect } from 'vitest';
import { displayUrl, sortLinks, stackOptions, urlError } from '../../utils/links';

describe('displayUrl', () => {
  it('drops the scheme and trailing slash', () => {
    expect(displayUrl('http://192.168.50.1/')).toBe('192.168.50.1');
    expect(displayUrl('HTTPS://nas.lan:5001/a/')).toBe('nas.lan:5001/a');
  });

  it('keeps paths and queries', () => {
    expect(displayUrl('https://x.lan/a?b=1')).toBe('x.lan/a?b=1');
  });
});

describe('sortLinks', () => {
  it('sorts by name without changing the input', () => {
    const links = [{ name: 'Router' }, { name: 'nas' }, { name: 'Alpha' }];
    expect(sortLinks(links).map(link => link.name)).toEqual(['Alpha', 'nas', 'Router']);
    expect(links[0].name).toBe('Router');
  });

  it('sorts numbers by value and keeps the saved order of equal names', () => {
    const links = [{ id: 1, name: 'nas 10' }, { id: 2, name: 'nas 2' }, { id: 3, name: 'NAS 2' }];
    expect(sortLinks(links).map(link => link.id)).toEqual([2, 3, 1]);
  });
});

describe('stackOptions', () => {
  it('merges container and link stacks, sorted and without duplicates', () => {
    expect(stackOptions([{ project: 'net' }, { project: null }], [{ stack: 'base' }, { stack: 'net' }, { stack: null }]))
      .toEqual(['base', 'net']);
  });

  it('orders stacks by number, and ones that differ only by case the same way every time', () => {
    const stacks = ['app-10', 'base', 'app-2', 'Base'];
    const options = names => stackOptions([], names.map(stack => ({ stack })));
    expect(options(stacks)).toEqual(['app-2', 'app-10', 'Base', 'base']);
    expect(options(stacks.toReversed())).toEqual(['app-2', 'app-10', 'Base', 'base']);
  });
});

describe('urlError', () => {
  it('rejects a protocol without an address', () => {
    expect(urlError('https://')).toBe('Enter an http or https address');
  });

  it.each(['https://ftp://x/', 'https://http:/x/'])('rejects %s, where another protocol is taken for the host', value => {
    expect(urlError(value)).toBe('Enter an http or https address');
  });

  it('rejects other schemes and credentials', () => {
    expect(urlError('ftp://x/')).toBe('Enter an http or https address');
    expect(urlError('http://user:pw@x/')).toBe('Enter an http or https address');
  });

  it('accepts http and https', () => {
    expect(urlError('http://r/')).toBeNull();
    expect(urlError('HTTPS://nas.lan:5001/')).toBeNull();
  });
});
