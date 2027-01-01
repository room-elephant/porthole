import { describe, expect, it } from 'vitest';
import { checkedTime, sinceTime } from '../../utils/times';

// Local times, so that the tests pass in any time zone.
const now = new Date(2027, 0, 1, 14, 30);
const at = (...parts) => new Date(...parts).toISOString();

describe('sinceTime', () => {
  it.each([
    ['only the time for today', at(2027, 0, 1, 13, 40), '13:40'],
    ['the date first for another day', at(2026, 11, 31, 13, 40), '31 Dec, 13:40'],
    ['the date for the same day of another month', at(2026, 11, 1, 9, 5), '1 Dec, 09:05'],
  ])('gives %s', (_, time, text) => expect(sinceTime(time, now)).toBe(text));
});

describe('checkedTime', () => {
  it.each([
    ['today', at(2027, 0, 1, 14, 2), 'today at 14:02'],
    ['midnight as 00:00', at(2027, 0, 1, 0, 0), 'today at 00:00'],
    ['the date for another day', at(2026, 11, 31, 14, 2), '31 Dec at 14:02'],
  ])('gives %s', (_, time, text) => expect(checkedTime(time, now)).toBe(text));
});
