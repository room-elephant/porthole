import { Star } from 'lucide-react';

/** The star on a favorite. Only a marker: settings add and remove it. */
export default function FavoriteBadge({ className = 'favorite-badge' }) {
  return (
    <span className={className} title="Favorite">
      <Star size={9} fill="currentColor" aria-hidden="true" />
    </span>
  );
}
