import { setEntryFavorite } from '../api';
import { useInventorySave } from './useInventorySave';

/** Adds a container to everyone's favorites, or removes it. */
export const useContainerFavorite = (container) => {
  const { save, isSaving, saveError, refreshError } = useInventorySave({
    container,
    mutationKey: ['container-favorite', container.sourceId, container.name],
    mutationFn: request => setEntryFavorite(request),
  });
  return {
    setFavorite: favorite => save({ entryId: container.entryId, favorite }),
    isSaving,
    saveError,
    refreshError,
  };
};
