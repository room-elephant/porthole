import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useTheme } from '../../hooks/useTheme';

const applied = () => document.documentElement.dataset.theme;

describe('useTheme', () => {
  afterEach(() => { delete document.documentElement.dataset.theme; });

  it('follows the system by default', () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current[0]).toBe('system');
    expect(applied()).toBeUndefined();
  });

  it.each(['light', 'dark'])('applies and saves %s', (theme) => {
    const { result } = renderHook(() => useTheme());
    act(() => result.current[1](theme));
    expect(result.current[0]).toBe(theme);
    expect(applied()).toBe(theme);
    expect(localStorage.getItem('porthole_theme')).toBe(JSON.stringify(theme));
  });

  it('goes back to the system', () => {
    localStorage.setItem('porthole_theme', '"light"');
    const { result } = renderHook(() => useTheme());
    expect(applied()).toBe('light');
    act(() => result.current[1]('system'));
    expect(applied()).toBeUndefined();
  });

  it('treats an unknown saved value as System', () => {
    localStorage.setItem('porthole_theme', '"sepia"');
    const { result } = renderHook(() => useTheme());
    expect(result.current[0]).toBe('system');
    expect(applied()).toBeUndefined();
  });

  it('follows a change made in another tab', () => {
    const { result } = renderHook(() => useTheme());
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'porthole_theme', newValue: '"light"' })));
    expect(result.current[0]).toBe('light');
    expect(applied()).toBe('light');
  });
});
