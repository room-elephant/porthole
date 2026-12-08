import { renameEntry } from '../api';
import { useInventorySave } from './useInventorySave';

/** Renames a container; `rename(null)` restores its default name. */
export const useContainerName = (container) => {
  const { save, isSaving, saveError, refreshError, clearError } = useInventorySave({
    container,
    mutationKey: ['container-name', container.sourceId, container.name],
    mutationFn: request => renameEntry(request),
  });
  return {
    rename: (name, options) => save({ entryId: container.entryId, name }, options),
    isSaving,
    saveError,
    refreshError,
    clearError,
  };
};
