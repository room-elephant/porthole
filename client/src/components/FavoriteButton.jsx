import { Star } from 'lucide-react';
import SaveErrors from './SaveErrors';

/** Adds a container or link to the favorites, or removes it. `favoriting` changes it and is the state of its save. */
export default function FavoriteButton({ favorite, favoriting }) {
  return (
    <>
      {/* Not disabled while saving, which would drop its focus. */}
      <button type="button" className="settings-action" aria-busy={favoriting.isSaving}
        onClick={() => { if (!favoriting.isSaving) favoriting.setFavorite(!favorite); }}>
        <Star size={16} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
        {favorite ? 'Remove from favorites' : 'Add to favorites'}
      </button>
      <SaveErrors saving={favoriting} />
    </>
  );
}
