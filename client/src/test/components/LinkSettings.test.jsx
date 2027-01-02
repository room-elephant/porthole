import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LinkSettingsHost from '../../components/LinkSettingsHost';
import { deleteEntry, fetchIconLibrary, selectEntryIcon, setEntryFavorite, updateLink } from '../../api';

vi.mock('../../api', () => ({
  deleteEntry: vi.fn(),
  fetchIconLibrary: vi.fn(),
  selectEntryIcon: vi.fn(),
  setEntryFavorite: vi.fn(),
  updateLink: vi.fn(),
  uploadEntryIcon: vi.fn(),
}));

const link = { id: 'a'.repeat(32), name: 'Router', url: 'http://192.168.50.1/', stack: 'base', iconUrl: null };
const nameField = () => screen.getByRole('textbox', { name: 'Name' });
const startRename = () => fireEvent.click(screen.getByRole('button', { name: 'Rename Router' }));
const rename = (value) => {
  startRename();
  fireEvent.change(nameField(), { target: { value } });
  fireEvent.submit(nameField());
};
const urlField = () => screen.getByLabelText('Tile opens');
const stackField = () => screen.getByRole('combobox', { name: 'Stack' });

const setup = (props = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const handlers = { onClose: vi.fn(), onDeleted: vi.fn() };
  const ui = next => (
    <QueryClientProvider client={client}>
      <LinkSettingsHost open link={link} stacks={['base', 'home']} {...handlers} {...props} {...next} />
    </QueryClientProvider>
  );
  const view = render(ui());
  return { ...view, ...handlers, update: next => view.rerender(ui(next)) };
};
const edit = (field, value) => {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

beforeEach(() => {
  vi.resetAllMocks();
  updateLink.mockResolvedValue();
  deleteEntry.mockResolvedValue();
  selectEntryIcon.mockResolvedValue();
  fetchIconLibrary.mockResolvedValue({ router: {} });
});

describe('LinkSettings header', () => {
  it('shows the name, and External with the stack', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Router' })).toBeInTheDocument();
    expect(screen.getByText('Link · External / base')).toBeInTheDocument();
  });

  it('omits a missing stack', () => {
    setup({ link: { ...link, stack: null } });
    expect(screen.getByText('Link · External')).toBeInTheDocument();
  });

  it('shows the alert it was opened with', () => {
    setup({ initialAlert: "Link added, but its icon couldn't be saved." });
    expect(screen.getByRole('alert')).toHaveTextContent("Link added, but its icon couldn't be saved.");
  });

  it('edits the name from the title, like a container, with no Name field in the body', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Rename Router' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    startRename();
    expect(nameField()).toHaveValue('Router');
  });

  it('does not show the reader note from the board', () => {
    setup();
    expect(screen.queryByText(/Shown after pressing/)).not.toBeInTheDocument();
    expect(screen.getByText("Changes save when you leave a field. An invalid URL isn't saved.")).toBeInTheDocument();
  });
});

describe('LinkSettings saving', () => {
  it('saves only the name, trimmed, when renamed from the title', async () => {
    setup();
    rename(' Gateway ');
    await waitFor(() => expect(updateLink).toHaveBeenCalledWith(link.id, { name: 'Gateway' }));
  });

  it('saves nothing when a field loses focus unchanged', () => {
    setup();
    fireEvent.blur(urlField());
    rename(' Router ');
    expect(updateLink).not.toHaveBeenCalled();
  });

  it('leaves an earlier save out of the next one', async () => {
    setup();
    rename('Gateway');
    edit(urlField(), 'http://10.0.0.1/');
    await waitFor(() => expect(updateLink).toHaveBeenCalledTimes(2));
    expect(updateLink).toHaveBeenLastCalledWith(link.id, { url: 'http://10.0.0.1/' });
  });

  it('does not save an empty name, keeping what was typed out of the tile', () => {
    setup();
    rename(' ');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name');
    expect(nameField()).toHaveValue(' ');
    expect(updateLink).not.toHaveBeenCalled();
  });

  it('does not save an invalid URL and keeps the typed value', () => {
    setup();
    edit(urlField(), 'ftp://192.168.50.1');
    expect(screen.getByText('Enter an http or https address')).toBeInTheDocument();
    expect(urlField()).toHaveValue('ftp://192.168.50.1');
    expect(updateLink).not.toHaveBeenCalled();
  });

  it('saves a switched protocol at once', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'https' }));
    await waitFor(() => expect(updateLink).toHaveBeenCalledExactlyOnceWith(link.id, { url: 'https://192.168.50.1/' }));
  });

  it('saves a typed address once when the protocol is switched next', async () => {
    const user = userEvent.setup();
    setup();
    await user.clear(urlField());
    await user.type(urlField(), 'nas.lan');
    await user.click(screen.getByRole('button', { name: 'https' }));
    await waitFor(() => expect(updateLink).toHaveBeenCalledExactlyOnceWith(link.id, { url: 'https://nas.lan' }));
  });

  it('waits until the field is left to report an address missing after a switch', async () => {
    const user = userEvent.setup();
    setup();
    await user.clear(urlField());
    await user.click(screen.getByRole('button', { name: 'https' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(stackField());
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an http or https address');
    expect(updateLink).not.toHaveBeenCalled();
  });

  it('saves the stack dropdown on change, and none as null', async () => {
    setup();
    fireEvent.change(stackField(), { target: { value: 's:home' } });
    await waitFor(() => expect(updateLink).toHaveBeenLastCalledWith(link.id, { stack: 'home' }));
    expect(stackField().selectedOptions[0]).toHaveTextContent('home');
    fireEvent.change(stackField(), { target: { value: 'none' } });
    await waitFor(() => expect(updateLink).toHaveBeenLastCalledWith(link.id, { stack: null }));
  });

  it('saves a new stack when its input loses focus', async () => {
    setup();
    fireEvent.change(stackField(), { target: { value: 'new' } });
    edit(screen.getByRole('textbox', { name: 'New stack name' }), 'media');
    await waitFor(() => expect(updateLink).toHaveBeenCalledWith(link.id, { stack: 'media' }));
  });

  it('shows an alert and keeps the typed value when a save fails', async () => {
    updateLink.mockRejectedValue(new Error('down'));
    setup();
    edit(urlField(), 'http://10.0.0.1/');
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your change.");
    expect(urlField()).toHaveValue('10.0.0.1/');
    expect(updateLink).toHaveBeenCalledTimes(1);
  });

  it('shows an alert when a rename fails', async () => {
    updateLink.mockRejectedValue(new Error('down'));
    setup();
    rename('Gateway');
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your change.");
    expect(screen.queryByText('Name updated')).not.toBeInTheDocument();
  });

  it('announces a saved rename', async () => {
    setup();
    rename('Gateway');
    expect(await screen.findByText('Name updated')).toHaveRole('status');
  });
});

describe('LinkSettings favorites', () => {
  const add = () => screen.getByRole('button', { name: 'Add to favorites' });

  it('comes first, without a button for hiding', () => {
    setup();
    const headings = [...document.querySelectorAll('.modal-body .settings-heading')].map(el => el.textContent);
    expect(headings).toEqual(['Dashboard', 'Tile opens', 'Stack', 'Delete link']);
    expect(document.querySelector('.modal-body').children[2]).toHaveClass('settings-divider');
    expect(screen.queryByRole('button', { name: 'Hide from dashboard' })).not.toBeInTheDocument();
  });

  it('saves only the favorite, keeping what is being typed', async () => {
    setup();
    fireEvent.change(urlField(), { target: { value: 'http://10.0.0.1/' } });
    fireEvent.click(add());
    await waitFor(() => expect(setEntryFavorite).toHaveBeenCalledExactlyOnceWith({ entryId: link.id, favorite: true }));
    expect(updateLink).not.toHaveBeenCalled();
    expect(urlField()).toHaveValue('10.0.0.1/');
  });

  it('removes a favorite', async () => {
    setup({ link: { ...link, favorite: true } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove from favorites' }));
    await waitFor(() => expect(setEntryFavorite).toHaveBeenCalledExactlyOnceWith({ entryId: link.id, favorite: false }));
  });

  it('explains a failed save', async () => {
    setEntryFavorite.mockRejectedValue(new Error('Disk full'));
    setup();
    fireEvent.click(add());
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save: Disk full');
  });
});

describe('LinkSettings reopened', () => {
  it('still explains saves that failed after it closed', async () => {
    updateLink.mockRejectedValue(new Error('down'));
    setEntryFavorite.mockRejectedValue(new Error('Disk full'));
    const { update } = setup();
    edit(urlField(), 'http://10.0.0.1/');
    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));
    update({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(async () => {});
    update({ open: true });
    await waitFor(() => expect(screen.getAllByRole('alert').map(alert => alert.textContent))
      .toEqual(['Could not save: Disk full', "Couldn't save your change. Please try again."]));
  });
});

describe('LinkSettings closing with unsaved edits', () => {
  it('saves a valid change when Esc closes before leaving the field', async () => {
    const { onClose } = setup();
    fireEvent.change(urlField(), { target: { value: 'http://10.0.0.1/' } });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(updateLink).toHaveBeenCalledWith(link.id, { url: 'http://10.0.0.1/' }));
  });

  it('Esc while renaming cancels the rename and keeps the dialog open', () => {
    const { onClose } = setup();
    startRename();
    fireEvent.change(nameField(), { target: { value: 'Gateway' } });
    fireEvent.keyDown(nameField(), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(updateLink).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Router' })).toBeInTheDocument();
  });

  it('saves a typed new stack on closing', async () => {
    setup();
    fireEvent.change(stackField(), { target: { value: 'new' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'New stack name' }), { target: { value: 'media' } });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(updateLink).toHaveBeenCalledWith(link.id, { stack: 'media' }));
  });

  it('closes without saving an invalid URL, while keeping a rename made before', async () => {
    const { onClose } = setup();
    rename('Gateway');
    fireEvent.change(urlField(), { target: { value: 'ftp://nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(updateLink).toHaveBeenCalledTimes(1));
    expect(updateLink).toHaveBeenCalledWith(link.id, { name: 'Gateway' });
  });

  it('saves nothing on closing when nothing changed', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    expect(updateLink).not.toHaveBeenCalled();
  });
});

describe('LinkSettings refreshes', () => {
  it('keeps unsaved typing when a poll brings a different value', () => {
    const { update } = setup();
    fireEvent.change(urlField(), { target: { value: 'http://typing/' } });
    update({ link: { ...link, url: 'http://elsewhere/' } });
    expect(urlField()).toHaveValue('typing/');
  });

  it('keeps a rename being typed when a poll brings a different name', () => {
    const { update } = setup();
    startRename();
    fireEvent.change(nameField(), { target: { value: 'Typing' } });
    update({ link: { ...link, name: 'Elsewhere' } });
    expect(nameField()).toHaveValue('Typing');
  });

  it('follows a poll when nothing is being typed', () => {
    const { update } = setup();
    update({ link: { ...link, name: 'Elsewhere', url: 'http://elsewhere/' } });
    expect(screen.getByRole('heading', { name: 'Elsewhere' })).toBeInTheDocument();
    expect(urlField()).toHaveValue('elsewhere/');
  });

  it('leaves values from elsewhere out of later saves', async () => {
    const { update } = setup();
    update({ link: { ...link, url: 'http://elsewhere/' } });
    rename('Gateway');
    await waitFor(() => expect(updateLink).toHaveBeenCalledWith(link.id, { name: 'Gateway' }));
  });

});

describe('LinkSettings deleting', () => {
  const openConfirm = () => fireEvent.click(screen.getByRole('button', { name: 'Delete link' }));

  it('asks first, and Cancel hides the question', () => {
    setup();
    openConfirm();
    expect(screen.getByRole('alertdialog')).toHaveTextContent("Delete Router? It's removed from the dashboard. Containers aren't affected.");
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(deleteEntry).not.toHaveBeenCalled();
  });

  it('keeps keyboard focus through the question', async () => {
    setup();
    openConfirm();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete link' })).toHaveFocus());
  });

  it('deletes and reports back', async () => {
    const { onDeleted, onClose } = setup();
    openConfirm();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(deleteEntry).toHaveBeenCalledWith(link.id);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows an alert and stays open when deleting fails', async () => {
    deleteEntry.mockRejectedValue(new Error('down'));
    const { onDeleted } = setup();
    openConfirm();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't delete the link.");
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Router' })).toBeInTheDocument();
  });
});

describe('LinkSettings icon', () => {
  const iconButton = () => screen.getByRole('button', { name: 'Change icon for Router' });

  it('saves a pick straight away, then returns with a notice and focus on the button', async () => {
    setup();
    fireEvent.click(iconButton());
    expect(screen.getByRole('searchbox', { name: 'Search icons' })).toHaveValue('Router');
    fireEvent.click(await screen.findByRole('button', { name: 'router' }));
    await waitFor(() => expect(selectEntryIcon).toHaveBeenCalledWith({ entryId: link.id, name: 'router' }));
    expect(await screen.findByText('Icon updated')).toBeInTheDocument();
    await waitFor(() => expect(iconButton()).toHaveFocus());
  });

  it('removes the notice after 4 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setup();
      fireEvent.click(iconButton());
      fireEvent.click(await screen.findByRole('button', { name: 'router' }));
      await screen.findByText('Icon updated');
      await act(async () => { vi.advanceTimersByTime(4000); });
      expect(screen.queryByText('Icon updated')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps typed values across the picker', async () => {
    setup();
    fireEvent.change(urlField(), { target: { value: 'http://typing/' } });
    fireEvent.click(iconButton());
    fireEvent.click(screen.getByRole('button', { name: 'Back to link settings' }));
    expect(urlField()).toHaveValue('typing/');
    await act(async () => {});
  });
});
