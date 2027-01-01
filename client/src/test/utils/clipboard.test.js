import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { copyText } from '../../utils/clipboard';

const setClipboard = clipboard => Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });

describe('copyText', () => {
  let dialog;
  let button;

  beforeEach(() => {
    dialog = document.createElement('dialog');
    button = document.createElement('button');
    dialog.append(button);
    dialog.open = true;
    document.body.append(dialog);
  });
  afterEach(() => {
    dialog.remove();
    delete navigator.clipboard;
    delete document.execCommand;
  });

  it('uses the clipboard API where the browser offers it', async () => {
    const writeText = vi.fn().mockResolvedValue();
    setClipboard({ writeText });
    await expect(copyText('web', button)).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith('web');
  });

  it.each([
    ['there is no clipboard API, as over http', undefined],
    ['the clipboard API refuses', { writeText: () => Promise.reject(new Error('denied')) }],
  ])('copies from inside the dialog when %s', async (_, clipboard) => {
    setClipboard(clipboard);
    let copied;
    document.execCommand = vi.fn(() => {
      const field = dialog.querySelector('textarea');
      copied = field.value.slice(field.selectionStart, field.selectionEnd);
      return true;
    });
    await expect(copyText('web', button)).resolves.toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
    expect(copied).toBe('web');
    expect(dialog.querySelector('textarea')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('copies from the page for a button outside a dialog', async () => {
    document.body.append(button);
    document.execCommand = vi.fn(() => document.querySelector('body > textarea') !== null);
    await expect(copyText('web', button)).resolves.toBe(true);
    button.remove();
  });

  it.each([
    ['returns false', () => false],
    ['throws', () => { throw new Error('unsupported'); }],
  ])('reports failure and cleans up when the old command %s', async (_, command) => {
    document.execCommand = vi.fn(command);
    await expect(copyText('web', button)).resolves.toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });
});
