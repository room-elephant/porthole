import ContainerSettings from './ContainerSettings';
import { useContainerHidden } from '../hooks/useContainerHidden';
import { useContainerIcon } from '../hooks/useContainerIcon';
import { useContainerName } from '../hooks/useContainerName';
import { useContainerPrefs } from '../hooks/useContainerPrefs';
import { containerStatus, updateShown } from '../utils/status';

/** One container's settings dialog. Stays mounted while closed, so a save and its error outlive the dialog. */
export default function ContainerSettingsHost({ container, source, open, onClose }) {
  const prefs = useContainerPrefs(container);
  const icon = useContainerIcon(container);
  const name = useContainerName(container);
  const hiding = useContainerHidden(container);
  if (!open) return null;
  const showUpdate = updateShown(container, prefs.checkUpdates);
  return (
    <ContainerSettings
      container={container}
      sourceName={source?.name}
      status={containerStatus(container, { sourceOnline: source?.status === 'UP', showUpdate })}
      showUpdate={showUpdate}
      selectedEndpointId={prefs.selectedEndpointId}
      checkUpdates={prefs.checkUpdates}
      isSaving={prefs.isSaving}
      saveError={prefs.saveError}
      refreshError={prefs.refreshError}
      onClose={onClose}
      onSelectEndpoint={prefs.selectEndpoint}
      onToggleCheckUpdates={prefs.setCheckUpdates}
      icon={icon}
      name={name}
      hiding={hiding}
    />
  );
}
