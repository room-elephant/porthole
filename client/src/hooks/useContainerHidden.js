import { setEntryHidden } from '../api';
import { useInventorySave } from './useInventorySave';

/** Hides a container from the dashboard for everyone, or brings it back. */
export const useContainerHidden = (container) => {
  const { save, isSaving, saveError, refreshError } = useInventorySave({
    container,
    mutationKey: ['container-hidden', container.sourceId, container.name],
    mutationFn: request => setEntryHidden(request),
  });
  return {
    setHidden: hidden => save({ entryId: container.entryId, hidden }),
    isSaving,
    saveError,
    refreshError,
  };
};
