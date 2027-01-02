import { setEntryFavorite } from '../api';
import { useInventorySave } from './useInventorySave';

/** Adds a container or link to everyone's favorites, or removes it. */
export const useFavorite = (entryId) => {
  const { save, isSaving, saveError, refreshError } = useInventorySave({
    container: { entryId },
    mutationKey: ['favorite', entryId],
    mutationFn: request => setEntryFavorite(request),
  });
  return {
    setFavorite: favorite => save({ entryId, favorite }),
    isSaving,
    saveError,
    refreshError,
  };
};
