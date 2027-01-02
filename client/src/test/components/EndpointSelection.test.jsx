import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockContainer, publishedEndpoint, renderWithQuery } from '../testUtils';
import ContainerSettings from '../../components/ContainerSettings';

const idle = { isSaving: false, saveError: null, refreshError: null };
const defaultProps = {
  container: createMockContainer({ name: 'nginx', displayName: 'Nginx', endpoints: [publishedEndpoint(80), publishedEndpoint(443)] }),
  sourceName: 'Walker',
  status: { kind: 'ok', dot: 'ok', label: '' },
  showUpdate: false,
  selectedEndpointId: 'published-port:80',
  onClose: vi.fn(),
  onSelectEndpoint: vi.fn(),
  updateBadge: { ...idle, choose: vi.fn() },
  icon: { ...idle, selectIcon: vi.fn(), uploadIcon: vi.fn(), retry: vi.fn(), clearError: vi.fn() },
  favoriting: { ...idle, setFavorite: vi.fn() },
  hiding: { ...idle, setHidden: vi.fn() },
  name: { ...idle, rename: vi.fn(), clearError: vi.fn() },
};

describe('EndpointSelection', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('protocol switch', () => {
    const port = (number, url = `http://localhost:${number}/`) => ({ ...publishedEndpoint(number), url, suggestedScheme: 'http' });
    const renderPorts = (props = {}, endpoints = [port(8080), port(9443)]) => {
      const onSelectEndpoint = vi.fn();
      render(<ContainerSettings {...defaultProps} container={{ ...defaultProps.container, endpoints }}
        selectedEndpointId="published-port:9443" onSelectEndpoint={onSelectEndpoint} {...props} />);
      return onSelectEndpoint;
    };
    const protocol = () => screen.getByRole('group', { name: 'Protocol' });
    const choice = scheme => within(protocol()).getByRole('button', { name: scheme });

    it('shows only on the selected port', () => {
      renderPorts();
      expect(choice('http')).toHaveAttribute('aria-pressed', 'true');
      expect(choice('https')).toHaveAttribute('aria-pressed', 'false');
      expect(protocol().closest('.endpoint-option')).toHaveTextContent('localhost:9443/');
      expect(screen.queryByText('http://localhost:9443/')).not.toBeInTheDocument();
      expect(screen.getByText('http://localhost:8080/')).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'http://localhost:9443/' })).toBeChecked();
    });

    it.each([
      ['Traefik', { id: 'traefik:http://a.example.com/', source: 'traefik', url: 'http://a.example.com/', suggestedScheme: null }],
    ])('is absent for a selected %s URL', (_, endpoint) => {
      renderPorts({ selectedEndpointId: endpoint.id }, [port(8080), endpoint]);
      expect(screen.queryByRole('group', { name: 'Protocol' })).not.toBeInTheDocument();
    });

    it('asks for the other protocol', async () => {
      const onSelectEndpoint = renderPorts();
      await userEvent.click(choice('https'));
      expect(onSelectEndpoint.mock.calls).toStrictEqual([[{ id: 'published-port:9443', source: 'published-port', scheme: 'https' }]]);
    });

    it('leaves the scheme out when switching back to the suggestion', async () => {
      const onSelectEndpoint = renderPorts({}, [port(9443, 'https://localhost:9443/')]);
      expect(choice('https')).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(choice('http'));
      expect(onSelectEndpoint.mock.calls).toStrictEqual([[{ id: 'published-port:9443', source: 'published-port' }]]);
    });

    it('does nothing when the current protocol is clicked', async () => {
      const onSelectEndpoint = renderPorts();
      await userEvent.click(choice('http'));
      expect(onSelectEndpoint).not.toHaveBeenCalled();
    });

    it('is disabled while saving', () => {
      renderPorts({ isSaving: true });
      expect(choice('https')).toBeDisabled();
    });

    it('selects another port without a scheme when its address is clicked', async () => {
      const onSelectEndpoint = renderPorts();
      await userEvent.click(screen.getByText('http://localhost:8080/'));
      expect(onSelectEndpoint.mock.calls).toStrictEqual([[{ id: 'published-port:8080', source: 'published-port' }]]);
    });
  });

  describe('custom URL', () => {
    const SAVED = 'https://saved.example.com/';
    const PORTS = defaultProps.container.endpoints;
    const custom = url => ({ id: 'custom', source: 'custom', url });
    const port80 = { id: 'published-port:80', source: 'published-port' };
    const port443 = { id: 'published-port:443', source: 'published-port' };
    const row = () => radio().closest('.endpoint-option');
    const radio = () => screen.getByRole('radio', { name: 'Custom URL' });
    const input = () => screen.getByRole('textbox', { name: 'Custom URL' });
    const other = () => screen.getByRole('radio', { name: 'http://localhost:443/' });
    const scheme = name => within(row()).getByRole('button', { name });

    /** Lets what waits for the end of a click run. */
    const released = () => act(async () => { await new Promise(resolve => { setTimeout(resolve); }); });

    /** Settings over a server that accepts every selection. Closing takes them away, as in the app. */
    const setup = ({ url = null, endpoints = PORTS, ...props } = {}) => {
      const sent = vi.fn();
      const onClose = vi.fn();
      const Server = () => {
        const [selection, setSelection] = useState(url ? custom(url) : port80);
        const [open, setOpen] = useState(true);
        if (!open) return null;
        const container = {
          ...defaultProps.container,
          endpoints: selection.id === 'custom' ? [...endpoints, { ...selection, selected: true }] : endpoints,
        };
        return (
          <ContainerSettings {...defaultProps} container={container} selectedEndpointId={selection.id}
            onClose={() => { onClose(); setOpen(false); }}
            onSelectEndpoint={(next) => { sent(next); setSelection(next); }} {...props} />
        );
      };
      renderWithQuery(<Server />);
      return { sent, onClose, user: userEvent.setup() };
    };
    /** Settings over a server that never answers. */
    const setupUnanswered = () => {
      const sent = vi.fn();
      const view = render(<ContainerSettings {...defaultProps} onSelectEndpoint={sent} />);
      const update = props => view.rerender(<ContainerSettings {...defaultProps} onSelectEndpoint={sent} {...props} />);
      return { sent, update, user: userEvent.setup() };
    };

    it('is the last row of the list, with no button to add, edit or remove it', () => {
      setup({ url: SAVED });
      expect(screen.getAllByRole('radio').map(each => each.value)).toEqual(['published-port:80', 'published-port:443', 'none', 'custom']);
      expect([...document.querySelector('.endpoint-list').children]).toHaveLength(4);
      expect(screen.queryByRole('button', { name: /custom URL|Remove/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/small chip/)).not.toBeInTheDocument();
      expect(input()).toHaveValue('saved.example.com/');
      expect(row()).toHaveClass('selected');
    });

    it('selects itself once something is typed, keeping the field while the switch appears', async () => {
      const { sent, user } = setup();
      const field = input();
      expect(field).toHaveAttribute('placeholder', 'Custom URL: https://app.example.com');
      expect(within(row()).queryByRole('group')).not.toBeInTheDocument();
      await user.type(field, 'a');
      expect(input()).toBe(field);
      expect(field).toHaveFocus();
      expect(scheme('https')).toHaveAttribute('aria-pressed', 'true');
      expect(radio()).toBeChecked();
      expect(sent).not.toHaveBeenCalled();
    });

    it('saves once with Enter, with https when no protocol was typed', async () => {
      const { sent, user } = setup();
      await user.type(input(), 'app.example.com{Enter}');
      await user.click(screen.getByRole('heading', { name: 'Image' }));
      await released();
      expect(sent).toHaveBeenCalledExactlyOnceWith(custom('https://app.example.com'));
      expect(radio()).toBeChecked();
    });

    it('does not send a save again that is still unanswered when the field is left', async () => {
      const { sent, user } = setupUnanswered();
      await user.type(input(), 'app.example.com{Enter}');
      await user.click(screen.getByRole('heading', { name: 'Image' }));
      await released();
      expect(sent).toHaveBeenCalledTimes(1);
    });

    it('takes the protocol from a pasted URL', async () => {
      const { sent, user } = setup();
      await user.click(input());
      await user.paste('http://nas.lan:5000/');
      expect(scheme('http')).toHaveAttribute('aria-pressed', 'true');
      await user.keyboard('{Enter}');
      expect(sent).toHaveBeenCalledExactlyOnceWith(custom('http://nas.lan:5000/'));
    });

    it('saves when focus leaves the list, by pointer or by keyboard', async () => {
      const { sent, user } = setup();
      await user.type(input(), 'one.example.com');
      await user.click(screen.getByRole('heading', { name: 'Image' }));
      await released();
      expect(sent).toHaveBeenLastCalledWith(custom('https://one.example.com'));
      await user.type(input(), '/two');
      await user.tab();
      expect(sent).toHaveBeenLastCalledWith(custom('https://one.example.com/two'));
    });

    it('saves after focus moved through another row without choosing it', () => {
      const { sent } = setupUnanswered();
      fireEvent.change(input(), { target: { value: 'app.example.com' } });
      fireEvent.blur(input(), { relatedTarget: other() });
      expect(sent).not.toHaveBeenCalled();
      fireEvent.blur(other(), { relatedTarget: document.body });
      expect(sent).toHaveBeenCalledExactlyOnceWith(custom('https://app.example.com'));
    });

    it('saves after a click beside the rows', async () => {
      const { sent, user } = setup();
      await user.type(input(), 'app.example.com');
      await user.click(screen.getByText('Tile opens'));
      await released();
      expect(sent).toHaveBeenCalledExactlyOnceWith(custom('https://app.example.com'));
    });

    it.each(['ftp://example.com/', 'a b', 'https:///example.com', 'user:password@example.com', 'https://ftp://host'])('explains %s, saving nothing and keeping the text', (value) => {
      const { sent } = setup();
      fireEvent.change(input(), { target: { value } });
      fireEvent.keyDown(input(), { key: 'Enter' });
      const message = screen.getByRole('alert');
      expect(message).toHaveTextContent('Enter an http or https address');
      expect(input()).toHaveAttribute('aria-invalid', 'true');
      expect(input()).toHaveAttribute('aria-describedby', message.id);
      expect(input().value).not.toBe('');
      expect(sent).not.toHaveBeenCalled();
      fireEvent.change(input(), { target: { value: 'app.example.com' } });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('saves a switched protocol at once, but not for text that is not an address yet', async () => {
      const { sent, user } = setup({ url: SAVED });
      await user.click(scheme('http'));
      expect(sent).toHaveBeenCalledExactlyOnceWith(custom('http://saved.example.com/'));
      await user.clear(input());
      await user.type(input(), 'a b');
      await user.click(scheme('https'));
      expect(sent).toHaveBeenCalledTimes(1);
    });

    it('goes to the field when its empty row is chosen, and back to the saved row when left empty', async () => {
      const { sent, user } = setup();
      await user.click(radio());
      expect(input()).toHaveFocus();
      expect(radio()).toBeChecked();
      await user.click(screen.getByRole('heading', { name: 'Image' }));
      await released();
      expect(screen.getByRole('radio', { name: 'http://localhost:80/' })).toBeChecked();
      expect(sent).not.toHaveBeenCalled();
    });

    it.each([
      ['the first discovered URL', PORTS, port80],
      ['No web UI without one', [], { id: 'none', source: 'none' }],
    ])('goes back to %s when cleared', async (_, endpoints, expected) => {
      const { sent, user } = setup({ url: SAVED, endpoints });
      await user.clear(input());
      await user.tab();
      expect(sent).toHaveBeenCalledExactlyOnceWith(expected);
      expect(input()).toHaveValue('');
      expect(radio()).not.toBeChecked();
    });

    it('sends nothing when text that was never saved is cleared', async () => {
      const { sent, user } = setup();
      await user.type(input(), 'app');
      await user.clear(input());
      await user.click(screen.getByRole('heading', { name: 'Image' }));
      await released();
      expect(sent).not.toHaveBeenCalled();
      expect(radio()).not.toBeChecked();
    });

    it('lets another row win over unsaved text, which stays and can be chosen later', async () => {
      const { sent, user } = setup();
      await user.type(input(), 'app.example.com');
      await user.click(other());
      await released();
      expect(sent).toHaveBeenCalledExactlyOnceWith(port443);
      expect(other()).toBeChecked();
      expect(input()).toHaveValue('app.example.com');
      await user.click(radio());
      expect(sent).toHaveBeenLastCalledWith(custom('https://app.example.com'));
    });

    it('lets another row win in Safari too, which gives the clicked row no focus', async () => {
      const { sent } = setup();
      fireEvent.change(input(), { target: { value: 'app.example.com' } });
      fireEvent.mouseDown(other());
      fireEvent.blur(input(), { relatedTarget: null });
      fireEvent.mouseUp(other());
      fireEvent.click(other());
      await released();
      expect(sent).toHaveBeenCalledExactlyOnceWith(port443);
    });

    it('keeps an edit of the saved URL when another row is chosen', async () => {
      const { sent, user } = setup({ url: SAVED });
      fireEvent.change(input(), { target: { value: 'new.example.com' } });
      await user.click(other());
      await released();
      expect(sent).toHaveBeenCalledExactlyOnceWith(port443);
      expect(input()).toHaveValue('new.example.com');
    });

    it('keeps an edit of the saved URL when something else is chosen in another browser', () => {
      const { update } = setupUnanswered();
      update({ container: { ...defaultProps.container, endpoints: [...PORTS, { ...custom(SAVED), selected: true }] }, selectedEndpointId: 'custom' });
      fireEvent.change(input(), { target: { value: 'new.example.com' } });
      update({ selectedEndpointId: 'published-port:443' });
      expect(input()).toHaveValue('new.example.com');
    });

    it.each([['half-typed', 'new.ex'], ['cleared', '']])('does not save a %s URL when only the window loses focus', async (_, text) => {
      const { sent } = setup({ url: SAVED });
      input().focus();
      fireEvent.change(input(), { target: { value: text } });
      // The field stays the active element while another tab or window is in front.
      fireEvent.blur(input(), { relatedTarget: null });
      await released();
      expect(sent).not.toHaveBeenCalled();
      expect(input()).toHaveValue(text);
    });

    it.each(['contextMenu', 'dragEnd'])('still saves when leaving after a press that ended with %s', async (end) => {
      const { sent, user } = setup();
      await user.click(input());
      fireEvent.mouseDown(input());
      fireEvent[end](input());
      fireEvent.change(input(), { target: { value: 'app.example.com' } });
      act(() => screen.getByRole('button', { name: 'Close' }).focus());
      await released();
      expect(sent).toHaveBeenCalledExactlyOnceWith(custom('https://app.example.com'));
    });

    it('goes back to the saved row without saving it again, which would lose its protocol', async () => {
      const { sent, user } = setup();
      await user.type(input(), 'a');
      await user.click(screen.getByRole('radio', { name: 'http://localhost:80/' }));
      await released();
      expect(screen.getByRole('radio', { name: 'http://localhost:80/' })).toBeChecked();
      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(sent).not.toHaveBeenCalled();
    });

    it.each([
      ['the first discovered URL', PORTS, port80],
      ['No web UI without one', [], { id: 'none', source: 'none' }],
    ])('goes to %s when the saved URL is cleared and the dialog closed', async (_, endpoints, fallback) => {
      const { sent, onClose, user } = setup({ url: SAVED, endpoints });
      await user.clear(input());
      await user.click(screen.getByRole('button', { name: 'Close' }));
      await released();
      expect(sent).toHaveBeenCalledExactlyOnceWith(fallback);
      expect(onClose).toHaveBeenCalledOnce();
    });

    it.each([['the switch', () => scheme('https')], ['the radio', radio]])('Esc on %s discards the text and keeps the dialog open', async (_, control) => {
      const { sent, onClose, user } = setup();
      await user.type(input(), 'app.example.com');
      act(() => control().focus());
      await user.keyboard('{Escape}');
      expect(input()).toHaveValue('');
      expect(onClose).not.toHaveBeenCalled();
      await user.keyboard('{Escape}');
      expect(onClose).toHaveBeenCalledOnce();
      expect(sent).not.toHaveBeenCalled();
    });

    it.each([
      ['choosing another row', () => fireEvent.click(other())],
      ['clearing it', () => { fireEvent.change(input(), { target: { value: '' } }); fireEvent.keyDown(input(), { key: 'Enter' }); }],
    ])('shows the saved URL again when %s fails', (_, change) => {
      const { update } = setupUnanswered();
      const saved = { container: { ...defaultProps.container, endpoints: [...PORTS, { ...custom(SAVED), selected: true }] }, selectedEndpointId: 'custom' };
      update(saved);
      fireEvent.change(input(), { target: { value: 'new.example.com' } });
      change();
      update({ ...saved, saveError: new Error('offline') });
      expect(radio()).toBeChecked();
      expect(input()).toHaveValue('saved.example.com/');
    });

    it('waits for the mouse to be released, so that nothing moves away from under the click', async () => {
      const { sent } = setup();
      const heading = screen.getByRole('heading', { name: 'Image' });
      fireEvent.change(input(), { target: { value: 'app.example.com' } });
      fireEvent.mouseDown(heading);
      fireEvent.blur(input(), { relatedTarget: document.querySelector('.modal-content') });
      await released();
      expect(sent).not.toHaveBeenCalled();
      fireEvent.mouseUp(heading);
      await released();
      expect(sent).toHaveBeenCalledExactlyOnceWith(custom('https://app.example.com'));
    });

    it('keeps a deselected URL until the dialog closes', async () => {
      const { sent, user } = setup({ url: SAVED });
      await user.click(other());
      await released();
      expect(input()).toHaveValue('saved.example.com/');
      await user.click(radio());
      expect(sent).toHaveBeenLastCalledWith(custom(SAVED));
    });

    it('Esc discards unsaved text first, and then closes', async () => {
      const { sent, onClose, user } = setup({ url: SAVED });
      await user.type(input(), 'more');
      await user.keyboard('{Escape}');
      expect(input()).toHaveValue('saved.example.com/');
      expect(onClose).not.toHaveBeenCalled();
      await user.keyboard('{Escape}');
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(sent).not.toHaveBeenCalled();
    });

    it.each([['app.example.com', [[custom('https://app.example.com')]]], ['a b', []]])('closing with %s typed sends %j', (value, calls) => {
      const { sent, onClose } = setup();
      fireEvent.change(input(), { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(sent.mock.calls).toEqual(calls);
    });

    it('closing after the field was left sends the URL once', async () => {
      const { sent, user } = setup();
      await user.type(input(), 'app.example.com');
      await user.click(screen.getByRole('button', { name: 'Close' }));
      await released();
      expect(sent).toHaveBeenCalledTimes(1);
    });

    it('opening the icon picker saves unsaved text', () => {
      const { sent } = setup();
      fireEvent.change(input(), { target: { value: 'app.example.com' } });
      fireEvent.click(screen.getByRole('button', { name: 'Change icon for Nginx' }));
      expect(sent).toHaveBeenCalledExactlyOnceWith(custom('https://app.example.com'));
    });

    it('keeps what is typed when a poll brings a new container', async () => {
      const { update, user } = setupUnanswered();
      await user.type(input(), 'app.exa');
      update({ container: { ...defaultProps.container, endpoints: [...PORTS] } });
      expect(input()).toHaveValue('app.exa');
      expect(input()).toHaveFocus();
      expect(radio()).toBeChecked();
    });

    it('keeps the text when a save fails, and Enter sends it again', async () => {
      const { sent, update, user } = setupUnanswered();
      await user.type(input(), 'app.example.com{Enter}');
      update({ saveError: new Error('Disk is full') });
      expect(screen.getByRole('alert')).toHaveTextContent(/could not save.*Disk is full/i);
      expect(input()).toHaveValue('app.example.com');
      await user.type(input(), '{Enter}');
      expect(sent).toHaveBeenCalledTimes(2);
    });

    it('disables the whole list while saving', () => {
      setup({ url: SAVED, isSaving: true });
      expect(screen.getByText('Saving selection…')).toHaveRole('status');
      [...screen.getAllByRole('radio'), input(), scheme('http')].forEach(control => expect(control).toBeDisabled());
    });
  });
});
