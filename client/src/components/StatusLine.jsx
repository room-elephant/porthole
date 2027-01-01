import { statusDetail } from '../utils/status';

/** A container's state on one line, and under it what that state means for its tile. */
export default function StatusLine({ container, status }) {
  const { tone, title, health, time, exitCode, note } = statusDetail(container, status);
  return (
    <>
      <output className={`status-line status-line--${tone}`}>
        <span className={`status-line-dot dot-${status.dot}`} aria-hidden="true"></span>
        <span className="status-line-title">{title}</span>
        {health && ` · ${health}`}
        {time && ` · ${time}`}
        {exitCode !== null && <> · <code>exit code {exitCode}</code></>}
      </output>
      {note && <p className="status-line-note">{note}</p>}
    </>
  );
}
