import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import EditableTitle from '../../components/EditableTitle';
import Modal from '../../components/Modal';

const renderTitle = (props = {}) => {
  const onSave = vi.fn();
  render(<EditableTitle titleId="title" name="TV" onSave={onSave} {...props} />);
  return onSave;
};
const pencil = () => screen.getByRole('button', { name: 'Rename TV' });
const input = () => screen.getByRole('textbox', { name: 'Name' });
const HINT = /Enter saves, Esc cancels/;
const startEditing = () => fireEvent.click(pencil());
const type = value => fireEvent.change(input(), { target: { value } });
const submit = () => fireEvent.submit(input());

describe('EditableTitle', () => {
  it('shows the name as the heading with a Rename pencil', () => {
    renderTitle();
    expect(screen.getByRole('heading', { level: 2, name: 'TV' })).toHaveAttribute('id', 'title');
    expect(pencil()).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('starts editing with the current name, focused', () => {
    renderTitle();
    startEditing();
    expect(input()).toHaveValue('TV');
    expect(input()).toHaveAttribute('maxLength', '255');
    expect(input()).toHaveFocus();
  });

  it('keeps the dialog labelled by the name while editing', () => {
    renderTitle();
    startEditing();
    expect(document.getElementById('title')).toHaveTextContent('TV');
  });

  it('Enter saves the trimmed value once and returns focus to the pencil', () => {
    const onSave = renderTitle();
    startEditing();
    type('  Movies ');
    submit();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('Movies');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(pencil()).toHaveFocus();
  });

  it('the Save button saves', () => {
    const onSave = renderTitle();
    startEditing();
    type('Movies');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith('Movies');
  });

  it('leaving the field saves', () => {
    const onSave = renderTitle();
    startEditing();
    type('Movies');
    fireEvent.blur(input(), { relatedTarget: document.body });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('Movies');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('saves nothing when the value is unchanged', () => {
    const onSave = renderTitle();
    startEditing();
    type(' TV ');
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('stays open with an error in place of the hint when the name is empty', () => {
    const onSave = renderTitle();
    startEditing();
    type(' ');
    submit();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name');
    expect(screen.queryByText(HINT)).toBeNull();
    expect(input()).toHaveAttribute('aria-invalid', 'true');
    expect(onSave).not.toHaveBeenCalled();
    type('Movies');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not save an invalid value on leaving the field', () => {
    const onSave = renderTitle();
    startEditing();
    type('');
    fireEvent.blur(input(), { relatedTarget: document.body });
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name');
  });

  it('Cancel discards the typing without saving, even though the field loses focus to it', () => {
    const onSave = renderTitle();
    startEditing();
    type('Movies');
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    fireEvent.blur(input(), { relatedTarget: cancel });
    fireEvent.click(cancel);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'TV' })).toBeInTheDocument();
    expect(pencil()).toHaveFocus();
  });

  it('Esc cancels the edit without closing the dialog', () => {
    const onClose = vi.fn();
    const onSave = vi.fn();
    render(
      <Modal title="TV" onClose={onClose} renderTitle={titleId => <EditableTitle titleId={titleId} name="TV" onSave={onSave} />}>
        body
      </Modal>,
    );
    startEditing();
    type('Movies');
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(pencil()).toHaveFocus();
  });


  it('keeps focus in the field when Save or Cancel is pressed, so browsers that do not focus buttons on click do not blur it first', () => {
    renderTitle();
    startEditing();
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Cancel' }))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Save' }))).toBe(false);
  });

  it('saves when focus leaves the form from one of its buttons', () => {
    const onSave = renderTitle();
    startEditing();
    type('Movies');
    const save = screen.getByRole('button', { name: 'Save' });
    fireEvent.blur(input(), { relatedTarget: save });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.blur(save, { relatedTarget: document.body });
    expect(onSave).toHaveBeenCalledWith('Movies');
  });

  it('returns focus to the pencil while the save it started is still running', () => {
    function Saving() {
      const [saving, setSaving] = useState(false);
      return <EditableTitle titleId="title" name="TV" isSaving={saving} onSave={() => setSaving(true)} />;
    }
    render(<Saving />);
    startEditing();
    type('Movies');
    submit();
    expect(pencil()).toHaveFocus();
    expect(pencil()).toHaveAttribute('aria-disabled', 'true');
  });

  it('does not start editing while a save runs', () => {
    renderTitle({ isSaving: true });
    startEditing();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('starts editing from a click on the title, which is not a second tab stop', () => {
    renderTitle();
    const title = screen.getByRole('button', { name: 'TV' });
    expect(screen.getByRole('heading', { name: 'TV' })).toContainElement(title);
    expect(title).toHaveAttribute('tabindex', '-1');
    fireEvent.click(title);
    expect(input()).toHaveFocus();
  });

  it('ignores a click on the title while a save runs', () => {
    renderTitle({ isSaving: true });
    fireEvent.click(screen.getByRole('button', { name: 'TV' }));
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('swaps the subtitle for how to finish while editing', () => {
    renderTitle({ subtitle: 'sonarr-1 · Walker' });
    expect(screen.getByText('sonarr-1 · Walker')).toBeInTheDocument();
    startEditing();
    expect(screen.queryByText('sonarr-1 · Walker')).toBeNull();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reset/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('sonarr-1 · Walker')).toBeInTheDocument();
  });

  it('Reset restores the default name without saving what was typed', () => {
    const onReset = vi.fn();
    const onSave = renderTitle({ resetName: 'sonarr', onReset });
    startEditing();
    type('Movies');
    const reset = screen.getByRole('button', { name: 'Reset to sonarr' });
    expect(fireEvent.mouseDown(reset)).toBe(false);
    fireEvent.blur(input(), { relatedTarget: reset });
    fireEvent.click(reset);
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(pencil()).toHaveFocus();
  });
});
