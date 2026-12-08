import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useUpdatedNotice } from '../../hooks/useUpdatedNotice';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useUpdatedNotice', () => {
  it('shows a notice for 4 seconds', () => {
    const { result } = renderHook(() => useUpdatedNotice());
    expect(result.current.notice).toBeNull();
    act(() => result.current.announce('Name updated'));
    expect(result.current.notice).toBe('Name updated');
    act(() => vi.advanceTimersByTime(3999));
    expect(result.current.notice).toBe('Name updated');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.notice).toBeNull();
  });

  it('a second notice replaces the first and restarts the time', () => {
    const { result } = renderHook(() => useUpdatedNotice());
    act(() => result.current.announce('Icon updated'));
    act(() => vi.advanceTimersByTime(3000));
    act(() => result.current.announce('Name updated'));
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.notice).toBe('Name updated');
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.notice).toBeNull();
  });

  it('clear removes the notice', () => {
    const { result } = renderHook(() => useUpdatedNotice());
    act(() => result.current.announce('Icon updated'));
    act(() => result.current.clear());
    expect(result.current.notice).toBeNull();
  });
});
