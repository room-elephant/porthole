import { ArrowUp } from 'lucide-react';
import FavoriteBadge from './FavoriteBadge';
import { ASSETS } from '../constants';

/** Container image with a health dot, an optional purple update badge and a favorite's star. */
export default function ContainerIcon({ container, status, showUpdate = false, size = 40 }) {
  return (
    <span className="container-icon" style={{ '--icon-size': `${size}px` }}>
      <img
        src={container.iconUrl}
        alt=""
        loading="lazy"
        onError={(e) => { e.target.src = ASSETS.FALLBACK_ICON; }}
      />
      {container.favorite && <FavoriteBadge />}
      {showUpdate && (
        <span className="update-badge" title="Update available">
          <ArrowUp size={9} strokeWidth={4} aria-hidden="true" />
        </span>
      )}
      <span
        className={`status-dot dot-${status.dot}`}
        title={status.kind === 'ok' || status.kind === 'update' ? 'Running' : status.label}
      ></span>
    </span>
  );
}
