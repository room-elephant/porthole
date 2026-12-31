const PROTOCOLS = ['http', 'https'];

/** Chooses http or https. `onSwitch` gets the new one and its button, and isn't called for the current one. */
export default function ProtocolSwitch({ current, onSwitch, onMouseDown }) {
  return (
    <fieldset aria-label="Protocol" className="segmented protocol-switch" onMouseDown={onMouseDown}>
      {PROTOCOLS.map(scheme => (
        <button key={scheme} type="button" aria-pressed={scheme === current}
          onClick={event => { if (scheme !== current) onSwitch(scheme, event.currentTarget); }}>
          {scheme}
        </button>
      ))}
    </fieldset>
  );
}
