import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText } from '../utils/clipboard';

export const COPIED_MS = 2000;

/** Copies `text`. The icon turns into a check for a moment, and screen readers hear whether it worked. */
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
  const copied = result?.copied === true;
  const Icon = copied ? Check : Copy;
  return (
    <>
      <button type="button" className={`copy-button ${copied ? 'copy-button--copied' : ''}`} aria-label={label} title="Copy" onClick={copy}>
        <Icon size={13} aria-hidden="true" />
      </button>
      <output className="visually-hidden">{result && (copied ? 'Copied' : "Couldn't copy")}</output>
    </>
  );
}
