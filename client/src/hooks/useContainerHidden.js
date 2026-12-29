import { setEntryHidden } from '../api';
import { useInventorySave } from './useInventorySave';

/** Identifies saves of whether this container is hidden. */
export const hiddenMutationKey = container => ['container-hidden', container.sourceId, container.name];

/** Hides a container from the dashboard for everyone, or brings it back. */
export const useContainerHidden = (container) => {
  const { save, isSaving, saveError, refreshError } = useInventorySave({
    container,
    mutationKey: hiddenMutationKey(container),
    mutationFn: request => setEntryHidden(request),
  });
  return {
    setHidden: hidden => save({ entryId: container.entryId, hidden }),
    isSaving,
    saveError,
    refreshError,
  };
};
