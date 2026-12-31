import ProtocolSwitch from './ProtocolSwitch';
import { splitUrl, urlFromText } from '../utils/urls';

/**
 * Edits a whole URL as an http/https switch and the rest as text. A protocol typed or pasted into the text moves to the
 * switch. `onSwitch` gets the new URL after `onChange`; `onLeave` runs when focus leaves both the text and the switch.
 */
export default function UrlField({ value, onChange, onSwitch, onLeave, inputRef, className = '', ...inputProps }) {
  const { scheme, rest } = splitUrl(value);
  const switchTo = (next) => {
    const url = `${next}://${rest}`;
    onChange(url);
    onSwitch?.(url);
  };
  const leave = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) onLeave?.();
  };
  return (
    <div className="url-field" onBlur={leave}>
      <ProtocolSwitch current={scheme} onSwitch={switchTo} />
      <input
        {...inputProps}
        ref={inputRef}
        className={`url-field-input ${className}`}
        type="url"
        inputMode="url"
        placeholder="app.example.com"
        value={rest}
        onChange={event => onChange(urlFromText(event.target.value, scheme))}
      />
    </div>
  );
}
