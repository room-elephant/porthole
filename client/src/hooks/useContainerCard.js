import { useVersionPreference } from './useVersionPreference';
import { containerStatus, updateShown } from '../utils/status';

/** What a container's tile and chip both show. */
export const useContainerCard = (container, { sourceOnline = true } = {}) => {
  const [checkUpdates] = useVersionPreference(container.entryId);
  const showUpdate = updateShown(container, checkUpdates);
  return {
    selectedEndpoint: container.endpoints.find(endpoint => endpoint.selected) ?? null,
    status: containerStatus(container, { sourceOnline, showUpdate }),
    showUpdate,
  };
};
