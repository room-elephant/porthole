import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import CopyButton, { COPIED_MS } from '../../components/CopyButton';
import { copyText } from '../../utils/clipboard';

vi.mock('../../utils/clipboard', () => ({ copyText: vi.fn() }));

const button = () => screen.getByRole('button', { name: 'Copy Docker name web' });
const click = async () => {
  fireEvent.click(button());
  await act(() => Promise.resolve()); // Lets the copy finish.
};
const wait = ms => act(async () => { vi.advanceTimersByTime(ms); });

describe('CopyButton', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    copyText.mockResolvedValue(true);
  });
  afterEach(() => vi.useRealTimers());

  it('copies the text, then shows a check and says so for two seconds', async () => {
    render(<CopyButton text="web" label="Copy Docker name web" />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await click();
    expect(copyText).toHaveBeenCalledExactlyOnceWith('web', button());
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    expect(button()).toHaveClass('copy-button--copied');
    await wait(COPIED_MS);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(button()).not.toHaveClass('copy-button--copied');
  });

  it('starts the two seconds again when copied again', async () => {
    render(<CopyButton text="web" label="Copy Docker name web" />);
    await click();
    await wait(COPIED_MS - 1);
    await click();
    await wait(COPIED_MS - 1);
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    await wait(1);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('shows and says when copying failed, without a check', async () => {
    copyText.mockResolvedValue(false);
    render(<CopyButton text="web" label="Copy Docker name web" />);
    await click();
    expect(screen.getByRole('status')).toHaveTextContent("Couldn't copy");
    expect(button()).toHaveClass('copy-button--failed');
    expect(button()).toHaveAttribute('title', "Couldn't copy");
    expect(button()).not.toHaveClass('copy-button--copied');
  });

  it('leaves no timer behind when it goes away', async () => {
    const { unmount } = render(<CopyButton text="web" label="Copy Docker name web" />);
    await click();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
