import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ProtocolSwitch from './ProtocolSwitch';
import { splitUrl, urlFromText } from '../utils/urls';

/**
 * Edits a whole URL as an http/https switch and the rest as text. A protocol typed or pasted into the text moves to the
 * switch. `onSwitch` gets the new URL after `onChange`; `onLeave` runs when focus leaves both the text and the switch.
 * Without `switchWhenEmpty`, the switch shows only next to text.
 */
export default function UrlField({ value, onChange, onSwitch, onLeave, inputRef, className = '', placeholder = 'app.example.com', switchWhenEmpty = true, ...inputProps }) {
  const { scheme, rest } = splitUrl(value);
  const textRef = useRef(null);
  // Where the cursor belongs after a protocol left the text: rewriting the text sends it to the end.
  const [cursor, setCursor] = useState(null);
  useLayoutEffect(() => {
    if (cursor) textRef.current.setSelectionRange(cursor.at, cursor.at);
  }, [cursor]);
  // Safari doesn't focus a clicked button, so pressing the switch while typing would look like leaving the field.
  const fieldRef = useRef(null);
  useEffect(() => {
    const field = fieldRef.current;
    const keepFocus = (event) => {
      if (document.activeElement === textRef.current && event.target !== textRef.current) event.preventDefault();
    };
    field.addEventListener('mousedown', keepFocus);
    return () => field.removeEventListener('mousedown', keepFocus);
  }, []);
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
  return (
    <div ref={fieldRef} className="url-field" onBlur={leave}>
      {(switchWhenEmpty || rest !== '') && <ProtocolSwitch current={scheme} onSwitch={switchTo} />}
      <input
        {...inputProps}
        ref={(node) => { textRef.current = node; if (inputRef) inputRef.current = node; }}
        className={`url-field-input ${className}`}
        type="url"
        inputMode="url"
        placeholder={placeholder}
        value={rest}
        onChange={changeText}
      />
    </div>
  );
}
