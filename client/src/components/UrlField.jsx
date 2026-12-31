import { useLayoutEffect, useRef, useState } from 'react';
import ProtocolSwitch from './ProtocolSwitch';
import { splitUrl, urlFromText } from '../utils/urls';

/**
 * Edits a whole URL as an http/https switch and the rest as text. A protocol typed or pasted into the text moves to the
 * switch. `onSwitch` gets the new URL after `onChange`; `onLeave` runs when focus leaves both the text and the switch.
 */
export default function UrlField({ value, onChange, onSwitch, onLeave, inputRef, className = '', ...inputProps }) {
  const { scheme, rest } = splitUrl(value);
  const textRef = useRef(null);
  // Where the cursor belongs after a protocol left the text: rewriting the text sends it to the end.
  const [cursor, setCursor] = useState(null);
  useLayoutEffect(() => {
    if (cursor) textRef.current.setSelectionRange(cursor.at, cursor.at);
  }, [cursor]);
  const changeText = ({ target }) => {
    const url = urlFromText(target.value, scheme);
    const removed = target.value.length - splitUrl(url).rest.length;
    if (removed > 0) setCursor({ at: Math.max(0, target.selectionStart - removed) });
    onChange(url);
  };
  const switchTo = (next) => {
    const url = `${next}://${rest}`;
    onChange(url);
    onSwitch?.(url);
  };
  const leave = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) onLeave?.();
  };
  // Safari doesn't focus a clicked button, so pressing the switch while typing would look like leaving the field.
  const keepFocus = (event) => {
    if (document.activeElement === textRef.current) event.preventDefault();
  };
  return (
    <div className="url-field" onBlur={leave}>
      <ProtocolSwitch current={scheme} onSwitch={switchTo} onMouseDown={keepFocus} />
      <input
        {...inputProps}
        ref={(node) => { textRef.current = node; if (inputRef) inputRef.current = node; }}
        className={`url-field-input ${className}`}
        type="url"
        inputMode="url"
        placeholder="app.example.com"
        value={rest}
        onChange={changeText}
      />
    </div>
  );
}
