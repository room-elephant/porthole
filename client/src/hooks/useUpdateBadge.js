import { setEntryUpdateBadge } from '../api';
import { useInventorySave } from './useInventorySave';

/** Chooses which updates show a container's badge, for everyone. */
export const useUpdateBadge = (container) => {
  const { save, isSaving, saveError, refreshError } = useInventorySave({
    container,
    mutationKey: ['container-update-badge', container.sourceId, container.name],
    mutationFn: request => setEntryUpdateBadge(request),
  });
  return {
    choose: updateBadge => save({ entryId: container.entryId, updateBadge }),
    isSaving,
    saveError,
    refreshError,
  };
};
