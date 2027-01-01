import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { copyText } from '../utils/clipboard';

export const COPIED_MS = 2000;

const IDLE = { Icon: Copy, text: 'Copy', className: '' };
const RESULTS = {
  true: { Icon: Check, text: 'Copied', className: 'copy-button--copied' },
  false: { Icon: X, text: "Couldn't copy", className: 'copy-button--failed' },
};

/** Copies `text`. The icon shows for a moment whether it worked, and screen readers hear it. */
export default function CopyButton({ text, label }) {
  // A fresh object per click restarts the time.
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!result) return undefined;
    const timer = setTimeout(() => setResult(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [result]);
  const copy = async (event) => {
    setResult({ copied: await copyText(text, event.currentTarget) });
  };
  const shown = result ? RESULTS[result.copied] : IDLE;
  const { Icon } = shown;
  return (
    <>
      <button type="button" className={`copy-button ${shown.className}`} aria-label={label} title={shown.text} onClick={copy}>
        <Icon size={13} aria-hidden="true" />
      </button>
      <output className="visually-hidden">{result && shown.text}</output>
    </>
  );
}
