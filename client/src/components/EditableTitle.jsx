import { useEffect, useId, useRef, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

/**
 * A dialog title with a pencil that edits it in place. `onSave(trimmed)` runs only for a changed value that
 * `validate` accepts; Esc and Cancel discard. `titleId` labels the dialog, so the heading stays while editing.
 */
export default function EditableTitle({ titleId, name, placeholder, validate = () => null, onSave, isSaving = false }) {
  const errorId = useId();
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(null);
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
    setError(null);
  };
  const commit = () => {
    if (draft === null) return;
    const problem = validate(draft);
    if (problem) {
      setError(problem);
      return;
    }
    const trimmed = draft.trim();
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

  const keepFocus = event => event.preventDefault();

  if (!editing) {
    return (
      <div className="editable-title">
        <h2 id={titleId} className="modal-title">{name}</h2>
        {/* aria-disabled, not disabled: focus returns here after a save, while that save is still running. */}
        <button ref={pencilRef} type="button" className="editable-title-pencil" aria-label={`Rename ${name}`}
          title="Rename" aria-disabled={isSaving} onClick={() => { if (!isSaving) setDraft(name); }}>
          <Pencil size={11} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    // Blur and Esc are handled on the form, so leaving from Save or Cancel by keyboard behaves like leaving the field.
    <form ref={formRef} className="editable-title-form" onSubmit={submit} onBlur={leave} onKeyDown={keyDown} noValidate>
      <h2 id={titleId} className="visually-hidden">{name}</h2>
      <div className="editable-title-row">
        <input ref={inputRef} className="editable-title-input" type="text" aria-label="Name" maxLength={255}
          value={draft} placeholder={placeholder} aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => { setDraft(event.target.value); setError(null); }} />
        {/* Safari and macOS Firefox don't focus a clicked button, so the field would blur and save before Cancel. */}
        <button type="submit" className="editable-title-action editable-title-save" aria-label="Save" title="Save"
          onMouseDown={keepFocus}>
          <Check size={12} strokeWidth={2.6} aria-hidden="true" />
        </button>
        <button type="button" className="editable-title-action" aria-label="Cancel" title="Cancel"
          onMouseDown={keepFocus} onClick={finish}>
          <X size={12} strokeWidth={2.6} aria-hidden="true" />
        </button>
      </div>
      {error && <span id={errorId} role="alert" className="selection-error">{error}</span>}
    </form>
  );
}
