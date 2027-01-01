import UrlField from './UrlField';

/** The last row of the list: a URL typed by the user. The switch shows once there is text. */
export default function CustomUrlRow({ value, selected, errorId, selectionName, inputRef, onPick, onChange, onSwitch, onSubmit, onDiscard }) {
  const keyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
    }
    if (event.key === 'Escape' && onDiscard()) {
      // Keeps the dialog open: Modal closes on Escape from the document and from the dialog's cancel.
      event.preventDefault();
      event.stopPropagation();
    }
  };
  return (
    <div className={`endpoint-option endpoint-option--custom ${selected ? 'selected' : ''}`}>
      <input type="radio" name={selectionName} value="custom" aria-label="Custom URL" checked={selected} onChange={onPick} />
      <UrlField inputRef={inputRef} aria-label="Custom URL" autoComplete="url" placeholder="Custom URL: https://app.example.com"
        switchWhenEmpty={false} value={value} aria-invalid={Boolean(errorId)} aria-describedby={errorId}
        onChange={onChange} onSwitch={onSwitch} onKeyDown={keyDown} />
    </div>
  );
}
