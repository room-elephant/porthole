import { useEffect, useId, useRef, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

/**
 * A dialog's title and the line under it. The pencil or a click on the title edits the name in place, and the line then
 * says how to finish. `onSave(trimmed)` runs only for a changed name that isn't empty; Esc and Cancel discard.
 * `onReset`, when given, goes back to `resetName`. `titleId` labels the dialog, so the heading stays while editing.
 */
export default function EditableTitle({ titleId, name, subtitle = null, onSave, resetName = null, onReset = null, isSaving = false }) {
  const lineId = useId();
  const [draft, setDraft] = useState(null);
  const [empty, setEmpty] = useState(false);
  const pencilRef = useRef(null);
  const inputRef = useRef(null);
  const formRef = useRef(null);
  const focusPencil = useRef(false);
  const editing = draft !== null;

  useEffect(() => {
    if (editing) inputRef.current?.focus();
    else if (focusPencil.current) {
      focusPencil.current = false;
      pencilRef.current?.focus();
    }
  }, [editing]);

  const finish = () => {
    focusPencil.current = true;
    setDraft(null);
    setEmpty(false);
  };
  const commit = () => {
    if (draft === null) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      setEmpty(true);
      return;
    }
    finish();
    if (trimmed !== name) onSave(trimmed);
  };
  const submit = (event) => {
    event.preventDefault();
    commit();
  };
  const leave = (event) => {
    if (!formRef.current?.contains(event.relatedTarget)) commit();
  };
  const keyDown = (event) => {
    if (event.key !== 'Escape') return;
    // Keeps the dialog open: Modal closes on Escape from the document and from the dialog's cancel.
    event.preventDefault();
    event.stopPropagation();
    finish();
  };

  const reset = () => {
    finish();
    onReset();
  };
  const start = () => { if (!isSaving) setDraft(name); };

  // Safari and macOS Firefox don't focus a clicked button, so the field would blur and save before Cancel or Reset.
  const keepFocus = event => event.preventDefault();

  if (!editing) {
    return (
      <>
        <div className="editable-title">
          <h2 id={titleId} className="modal-title">
            {/* Only for the mouse: the pencil is the same action for the keyboard. */}
            <button type="button" className="editable-title-name" tabIndex={-1} onClick={start}>{name}</button>
          </h2>
          {/* aria-disabled, not disabled: focus returns here after a save, while that save is still running. */}
          <button ref={pencilRef} type="button" className="editable-title-pencil" aria-label={`Rename ${name}`}
            title="Rename" aria-disabled={isSaving} onClick={start}>
            <Pencil size={11} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
        {subtitle && <div className="modal-subtitle title-line">{subtitle}</div>}
      </>
    );
  }

  return (
    // Blur and Esc are handled on the form, so leaving from Save or Cancel by keyboard behaves like leaving the field.
    <form ref={formRef} className="editable-title-form" onSubmit={submit} onBlur={leave} onKeyDown={keyDown} noValidate>
      <h2 id={titleId} className="visually-hidden">{name}</h2>
      <div className="editable-title-row">
        <input ref={inputRef} className="editable-title-input" type="text" aria-label="Name" maxLength={255}
          value={draft} aria-invalid={empty} aria-describedby={lineId}
          onChange={(event) => { setDraft(event.target.value); setEmpty(false); }} />
        <button type="submit" className="editable-title-action editable-title-save" aria-label="Save" title="Save"
          onMouseDown={keepFocus}>
          <Check size={12} strokeWidth={2.6} aria-hidden="true" />
        </button>
        <button type="button" className="editable-title-action" aria-label="Cancel" title="Cancel"
          onMouseDown={keepFocus} onClick={finish}>
          <X size={12} strokeWidth={2.6} aria-hidden="true" />
        </button>
      </div>
      <div className="modal-subtitle title-line title-line--editing">
        {empty
          ? <span id={lineId} role="alert" className="title-error">Enter a name</span>
          : <span id={lineId} className="title-hint">Enter saves, Esc cancels</span>}
        {onReset && (
          <>
            <span className="title-separator" aria-hidden="true">·</span>
            <button type="button" className="title-reset" onMouseDown={keepFocus} onClick={reset}>Reset to {resetName}</button>
          </>
        )}
      </div>
    </form>
  );
}
