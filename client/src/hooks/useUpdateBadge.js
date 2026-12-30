import { setEntryShowUpdateBadge } from '../api';
import { useInventorySave } from './useInventorySave';

/** Turns a container's update badge on or off for everyone. */
export const useUpdateBadge = (container) => {
  const { save, isSaving, saveError, refreshError } = useInventorySave({
    container,
    mutationKey: ['container-update-badge', container.sourceId, container.name],
    mutationFn: request => setEntryShowUpdateBadge(request),
  });
  return {
    setShown: showUpdateBadge => save({ entryId: container.entryId, showUpdateBadge }),
    isSaving,
    saveError,
    refreshError,
  };
};
