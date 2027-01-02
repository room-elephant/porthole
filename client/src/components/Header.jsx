import { useEffect, useRef } from 'react';
import { Search, Settings } from 'lucide-react';
import HostPills from './HostPills';
import { ASSETS } from '../constants';

const isTypingTarget = target =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const matchHint = ({ name, host }) => (host ? `Press Enter to open ${name} on ${host}` : `Press Enter to open ${name}`);

/** `match` is the tile that Enter opens, or null. */
export default function Header({ query, onQueryChange, match = null, onFilterFocusChange, sources, counts, linkCount = 0, hostFilter, onHostFilterChange, onOpenSettings }) {
  const inputRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleFilterKeyDown = event => {
    if (event.key === 'Escape') onQueryChange('');
    // Not the Enter that confirms text in an input method (Safari reports it only as key code 229), nor a held key.
    const typing = event.nativeEvent.isComposing || event.keyCode === 229;
    if (event.key === 'Enter' && match && !typing && !event.repeat) window.open(match.url, '_blank', 'noopener');
  };

  // Leaving the window also blurs the filter, but it stays the active element and has focus again on return.
  const handleFilterBlur = event => {
    if (document.activeElement !== event.currentTarget) onFilterFocusChange(false);
  };

  return (
    <header className="app-bar">
      <div className="app-bar-inner">
        <div className="brand">
          <img src={ASSETS.PORTHOLE_ICON} alt="" width="32" height="32" />
          <h1 className="wordmark">Porthole</h1>
        </div>
        <label className="filter">
          <Search size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            aria-label="Filter containers and links"
            placeholder="Filter containers, links, hosts…"
            value={query}
            onChange={event => onQueryChange(event.target.value)}
            onKeyDown={handleFilterKeyDown}
            onFocus={() => onFilterFocusChange(true)}
            onBlur={handleFilterBlur}
          />
          <kbd>/</kbd>
        </label>
        <span className="visually-hidden" aria-live="polite">{match && matchHint(match)}</span>
        <div className="app-bar-end">
          <HostPills sources={sources} counts={counts} linkCount={linkCount} selected={hostFilter} onSelect={onHostFilterChange} />
          <button type="button" className="icon-btn" aria-label="Settings" onClick={onOpenSettings}>
            <Settings size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
