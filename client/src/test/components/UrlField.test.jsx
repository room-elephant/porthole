import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UrlField from '../../components/UrlField';

const input = () => screen.getByRole('textbox', { name: 'Address' });
const button = name => screen.getByRole('button', { name });
const scheme = () => screen.getAllByRole('button').find(each => each.getAttribute('aria-pressed') === 'true').textContent;

const setup = (initial = 'https://', props = {}) => {
  const onChange = vi.fn();
  const Holder = () => {
    const [value, setValue] = useState(initial);
    return (
      <>
        <label htmlFor="address">Address</label>
        <UrlField id="address" value={value} {...props} onChange={(next) => { setValue(next); onChange(next); }} />
        <input aria-label="Elsewhere" />
      </>
    );
  };
  render(<Holder />);
  return { onChange, user: userEvent.setup() };
};

describe('UrlField', () => {
  it('shows a URL as its protocol and the rest', () => {
    setup('http://nas.lan:5001/a?b=1');
    expect(scheme()).toBe('http');
    expect(input()).toHaveValue('nas.lan:5001/a?b=1');
  });

  it.each([
    ['http://192.168.50.1:8080/admin', 'http', '192.168.50.1:8080/admin'],
    ['HTTP://nas.lan/', 'http', 'nas.lan/'],
    ['  http://nas.lan/', 'http', 'nas.lan/'],
    ['https://http://nas.lan/', 'http', 'nas.lan/'],
  ])('pasting %s sets the switch and removes the protocol from the text', async (pasted, protocol, rest) => {
    const { onChange, user } = setup();
    await user.click(input());
    await user.paste(pasted);
    expect(scheme()).toBe(protocol);
    expect(input()).toHaveValue(rest);
    expect(onChange).toHaveBeenLastCalledWith(`${protocol}://${rest}`);
  });

  it('recognises a protocol that is typed', async () => {
    const { user } = setup();
    await user.type(input(), 'http://nas.lan');
    expect(scheme()).toBe('http');
    expect(input()).toHaveValue('nas.lan');
  });

  it('keeps the cursor in place when a protocol is typed before other text', async () => {
    const { user } = setup('https://192.168.50.1:8080/admin');
    await user.type(input(), 'http://nas.lan', { initialSelectionStart: 0, initialSelectionEnd: '192.168.50.1'.length });
    expect(scheme()).toBe('http');
    expect(input()).toHaveValue('nas.lan:8080/admin');
    expect(input().selectionStart).toBe('nas.lan'.length);
  });

  it('keeps the cursor in place when the pasted protocol changes nothing', async () => {
    const { user } = setup('https://nas.lan');
    await user.click(input());
    input().setSelectionRange(0, 0);
    await user.paste('https://');
    expect(input()).toHaveValue('nas.lan');
    expect(input().selectionStart).toBe(0);
  });

  it('keeps focus in the text when the switch is pressed, on a button or beside it', async () => {
    const onLeave = vi.fn();
    const { user } = setup('https://nas.lan/', { onLeave });
    await user.click(input());
    await user.click(screen.getByRole('group', { name: 'Protocol' }));
    expect(input()).toHaveFocus();
    await user.click(button('http'));
    expect(input()).toHaveFocus();
    expect(scheme()).toBe('http');
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('keeps the switch for text without a protocol', async () => {
    const { onChange, user } = setup('http://');
    await user.click(input());
    await user.paste('app.example.com');
    expect(scheme()).toBe('http');
    expect(onChange).toHaveBeenLastCalledWith('http://app.example.com');
  });

  it('keeps another protocol in the text, and the switch as it was', async () => {
    const { user } = setup('http://');
    await user.click(input());
    await user.paste('ftp://nas.lan/');
    expect(scheme()).toBe('http');
    expect(input()).toHaveValue('ftp://nas.lan/');
  });

  it('switches the protocol and keeps the rest', async () => {
    const onSwitch = vi.fn();
    const { onChange, user } = setup('https://nas.lan/', { onSwitch });
    await user.click(button('http'));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('http://nas.lan/');
    expect(onSwitch).toHaveBeenCalledExactlyOnceWith('http://nas.lan/');
    await user.click(button('http'));
    expect(onSwitch).toHaveBeenCalledTimes(1);
  });

  it('is left only when focus moves outside the text and the switch', async () => {
    const onLeave = vi.fn();
    const { user } = setup('https://nas.lan/', { onLeave });
    await user.click(input());
    await user.tab({ shift: true });
    expect(button('https')).toHaveFocus();
    expect(onLeave).not.toHaveBeenCalled();
    await user.click(screen.getByRole('textbox', { name: 'Elsewhere' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('can leave the switch out until there is text, with its own placeholder', async () => {
    const { user } = setup('https://', { switchWhenEmpty: false, placeholder: 'Custom URL' });
    expect(input()).toHaveAttribute('placeholder', 'Custom URL');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    await user.type(input(), 'n');
    expect(scheme()).toBe('https');
    expect(input()).toHaveFocus();
  });
});
