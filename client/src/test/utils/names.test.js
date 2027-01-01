import { describe, it, expect } from 'vitest';
import { compareNames, compareNamesExactly } from '../../utils/names';

describe('compareNames', () => {
  it('ignores case and compares numbers by value', () => {
    expect(['worker-10', 'Worker-2', 'worker-1'].toSorted(compareNames)).toEqual(['worker-1', 'Worker-2', 'worker-10']);
    expect(compareNames('Base', 'base')).toBe(0);
  });

  it('keeps accented names distinct', () => {
    expect(compareNames('café', 'cafe')).not.toBe(0);
  });
});

describe('compareNamesExactly', () => {
  it('breaks ties by exact text, whatever the input order', () => {
    expect(['base', 'Base'].toSorted(compareNamesExactly)).toEqual(['Base', 'base']);
    expect(['Base', 'base'].toSorted(compareNamesExactly)).toEqual(['Base', 'base']);
    expect(compareNamesExactly('base', 'base')).toBe(0);
  });
});
