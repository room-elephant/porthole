import ContainerSettings from './ContainerSettings';
import { useContainerFavorite } from '../hooks/useContainerFavorite';
import { useContainerHidden } from '../hooks/useContainerHidden';
import { useContainerIcon } from '../hooks/useContainerIcon';
import { useContainerName } from '../hooks/useContainerName';
import { useEndpointSelection } from '../hooks/useEndpointSelection';
import { useUpdateBadge } from '../hooks/useUpdateBadge';
import { containerStatus, updateShown } from '../utils/status';

/** One container's settings dialog. Stays mounted while closed, so a save and its error outlive the dialog. */
export default function ContainerSettingsHost({ container, source, open, onClose }) {
  const selection = useEndpointSelection(container);
  const icon = useContainerIcon(container);
  const name = useContainerName(container);
  const favoriting = useContainerFavorite(container);
  const hiding = useContainerHidden(container);
  const updateBadge = useUpdateBadge(container);
  if (!open) return null;
  const showUpdate = updateShown(container);
  return (
    <ContainerSettings
      container={container}
      sourceName={source?.name}
      status={containerStatus(container, { sourceOnline: source?.status === 'UP', showUpdate })}
      showUpdate={showUpdate}
      selectedEndpointId={selection.selectedEndpointId}
      isSaving={selection.isSaving}
      saveError={selection.saveError}
      refreshError={selection.refreshError}
      onClose={onClose}
      onSelectEndpoint={selection.selectEndpoint}
      icon={icon}
      name={name}
      favoriting={favoriting}
      hiding={hiding}
      updateBadge={updateBadge}
    />
  );
}
