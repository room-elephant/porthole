import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Pencil } from 'lucide-react';
import Modal from './Modal';
import ContainerIcon from './ContainerIcon';
import IconPicker from './IconPicker';
import EditableTitle from './EditableTitle';
import EndpointSelection from './EndpointSelection';
import FavoriteButton from './FavoriteButton';
import CopyButton from './CopyButton';
import StatusLine from './StatusLine';
import SaveErrors from './SaveErrors';
import UpdateBadgePicker from './UpdateBadgePicker';
import UpdatedNotice from './UpdatedNotice';
import { useUpdatedNotice } from '../hooks/useUpdatedNotice';
import { imageSearchTerm } from '../utils/icons';
import { realUpdates, shownUpdates } from '../utils/status';
import { imageTag, missingVariantNote, versionText } from '../utils/versions';

const CHANGED_IMAGE_NOTES = {
    REBUILT: 'Same version, rebuilt image',
    CHANGED: 'The image behind this tag was updated',
};
const VERSION_KINDS = new Set(['NEWER_VERSION', 'NEW_MAJOR_VERSION']);

const isMajor = update => update.kind === 'NEW_MAJOR_VERSION';

const versionLabel = (update) => {
    if (update.tag === null) return isMajor(update) ? 'Newer major version' : 'Newer version';
    return isMajor(update) ? 'New major' : 'Update';
};

const unavailable = version => `${version} is available, but no tag like yours has it`;

function NewVersion({ update, image, highlighted }) {
    return (
        <div className={`version-box ${highlighted ? 'version-box--latest' : ''}`}>
            <span className="version-label">{versionLabel(update)}</span>
            <span className="version-value">{versionText(update)}</span>
            {update.tag === null && <span className="version-note">{missingVariantNote(image)}</span>}
            {update.newestVersion && <span className="version-note">{unavailable(update.newestVersion)}</span>}
            {update.variantChanged && <span className="version-note">This tag changes more than the version</span>}
        </div>
    );
}

function ChangedImage({ update }) {
    return (
        <>
            <p className="version-note">{CHANGED_IMAGE_NOTES[update.kind]}</p>
            {update.newestVersion && <p className="version-note">{unavailable(update.newestVersion)}</p>}
        </>
    );
}

const updateName = update => update.version ?? 'this update';

/** The link to all releases names no version, so that it isn't taken for a link to the update's own notes. */
function ReleaseNotes({ updates }) {
    const described = updates.filter(update => update.releases?.exact);
    const others = updates.filter(update => !update.releases?.exact);
    // Every update has the same repository, so one link leads to the list.
    const list = others[0]?.releases;
    return (
        <>
            {described.map(update => (
                <a key={update.kind} className="release-link" href={update.releases.url} target="_blank" rel="noopener">
                    Release notes for {updateName(update)} <span aria-hidden="true">↗</span>
                </a>
            ))}
            {others.length > 0 && (
                <div className="release-list">
                    <p className="version-note">No release notes found for {others.map(updateName).join(' or ')}.</p>
                    {list && (
                        <a className="release-link" href={list.url} target="_blank" rel="noopener">
                            Search all releases <span aria-hidden="true">↗</span>
                        </a>
                    )}
                </div>
            )}
        </>
    );
}

function ImageStatus({ container, highlighted }) {
    const { version, updateBadge } = container;
    const listed = version?.updates ?? [];
    const updates = realUpdates(container);
    // With no badge, an update is still named, because the container isn't up to date.
    const named = updateBadge === 'none' ? updates : highlighted;
    const quiet = text => <span className="image-status image-status--quiet">{text}</span>;
    if (named.length > 0) {
        const text = named.every(isMajor) ? 'New major version' : 'Update available';
        return highlighted.length > 0 ? <span className="image-status image-status--update">{text}</span> : quiet(text);
    }
    // The tags can name a newer version even when another part of the check failed.
    if (!version?.checked) return quiet(listed.length > 0 ? 'Not fully checked' : 'Version unknown');
    if (listed.length > 0 && updates.length === 0) return quiet('Newer version, no matching tag');
    if (updates.length > 0) return quiet('No updates in your major');
    return (
        <span className="image-status image-status--ok">
            <Check size={16} aria-hidden="true" />
            Up to date
        </span>
    );
}

function ImageCard({ container, updateBadge }) {
    const { version, image } = container;
    const updates = version?.updates ?? [];
    const running = versionText({ tag: imageTag(image), version: version?.currentVersion });
    const highlighted = shownUpdates(container);
    const newVersions = updates.filter(update => VERSION_KINDS.has(update.kind));
    const changedImage = updates.find(update => update.kind in CHANGED_IMAGE_NOTES);

    return (
        <div className={`image-card ${highlighted.length > 0 ? 'image-card--update' : ''}`}>
            <div className="image-card-header">
                <ImageStatus container={container} highlighted={highlighted} />
            </div>
            <div className="image-card-body">
                <span className="image-name">{image}</span>
                <div className={`version-row ${newVersions.length > 0 ? 'version-row--update' : ''}`}>
                    <div className="version-box">
                        <span className="version-label">Running</span>
                        <span className="version-value">{running || 'unknown'}</span>
                    </div>
                    {newVersions.length > 0 && (
                        <>
                            <ArrowRight size={18} className="version-arrow" aria-hidden="true" />
                            <div className="version-list">
                                {newVersions.map(update => (
                                    <NewVersion key={update.kind} update={update} image={image} highlighted={highlighted.includes(update)} />
                                ))}
                            </div>
                        </>
                    )}
                </div>
                {changedImage && <ChangedImage update={changedImage} />}
                {updates.length > 0 && <ReleaseNotes updates={updates} />}
            </div>
            <UpdateBadgePicker current={container.updateBadge} updateBadge={updateBadge} />
        </div>
    );
}

/** Hides the container, or shows a hidden one again. `hiding` changes it and is the state of its save. */
function HideButton({ hidden, hiding }) {
    const Icon = hidden ? Eye : EyeOff;
    return (
        <>
            {/* Not disabled while saving, which would drop its focus. */}
            <button type="button" className="settings-action" aria-busy={hiding.isSaving}
                title={hidden ? undefined : 'Bring it back from Settings → Hidden containers'}
                onClick={() => { if (!hiding.isSaving) hiding.setHidden(!hidden); }}>
                <Icon size={16} aria-hidden="true" />
                {hidden ? 'Show on dashboard' : 'Hide from dashboard'}
            </button>
            <SaveErrors saving={hiding} />
        </>
    );
}

function ContainerSettings({ container, sourceName, status, showUpdate, selectedEndpointId, onClose, onSelectEndpoint, icon, name, favoriting, hiding, updateBadge, isSaving = false, saveError = null, refreshError = null }) {
    const location = (sourceName ? ` · ${sourceName}` : '') + (container.project ? ` / ${container.project}` : '');
    const [choosingIcon, setChoosingIcon] = useState(false);
    const notice = useUpdatedNotice();
    const iconButtonRef = useRef(null);
    const focusIconButton = useRef(false);

    // The icon button only exists again once the settings view has rendered.
    useEffect(() => {
        if (!choosingIcon && focusIconButton.current) {
            focusIconButton.current = false;
            iconButtonRef.current?.focus();
        }
    }, [choosingIcon]);

    // What was typed in "Tile opens" and not saved yet, as a selection.
    const unsaved = useRef(null);
    const saveTyped = () => {
        const selection = unsaved.current;
        unsaved.current = null;
        if (selection) onSelectEndpoint(selection);
    };
    const close = () => {
        saveTyped();
        onClose();
    };
    const openIconPicker = () => {
        saveTyped();
        notice.clear();
        setChoosingIcon(true);
    };
    const closeIconPicker = () => {
        focusIconButton.current = true;
        setChoosingIcon(false);
    };
    const iconSaved = () => {
        notice.announce('Icon updated');
        closeIconPicker();
    };

    // A name typed the same as the automatic one stays automatic: saved, it would look like it and could not be reset.
    const rename = value => name.rename(value === container.defaultName ? null : value, { onSaved: () => notice.announce('Name updated') });

    if (choosingIcon) {
        return (
            <Modal
                title="Choose icon"
                icon={(
                    <button type="button" className="modal-back" aria-label="Back to settings" disabled={icon.isSaving} onClick={closeIconPicker}>
                        <ArrowLeft size={20} aria-hidden="true" />
                    </button>
                )}
                subtitle={container.name + location}
                onClose={onClose}
                className="settings-modal"
            >
                <IconPicker iconUrl={container.iconUrl} iconChoice={container.iconChoice} startingSearch={imageSearchTerm(container.image)} icon={icon} onSaved={iconSaved} />
            </Modal>
        );
    }

    return (
        <Modal
            title={container.displayName}
            renderTitle={titleId => (
                <EditableTitle titleId={titleId} name={container.displayName} isSaving={name.isSaving}
                    subtitle={notice.notice && !icon.refreshError && !name.refreshError
                        ? <UpdatedNotice text={notice.notice} />
                        : (
                            <>
                                <span className="docker-name">{container.name}</span>{' '}
                                <CopyButton text={container.name} label={`Copy Docker name ${container.name}`} />
                                {location}
                            </>
                        )}
                    resetName={container.defaultName}
                    onReset={container.displayName === container.defaultName ? null : () => rename(null)}
                    onSave={rename} />
            )}
            icon={(
                <button ref={iconButtonRef} type="button" className={`icon-edit ${status.kind === 'stopped' ? 'icon-edit--stopped' : ''}`} aria-label={`Change icon for ${container.displayName}`} title="Change icon" onClick={openIconPicker}>
                    <ContainerIcon container={container} status={status} showUpdate={showUpdate} size={48} />
                    <span className="icon-edit-pencil" aria-hidden="true"><Pencil size={9} strokeWidth={2.6} /></span>
                </button>
            )}
            details={<StatusLine container={container} status={status} />}
            onClose={close}
            className="settings-modal"
        >
            {icon.refreshError && (
                <p role="alert" className="selection-error">Icon saved, but containers could not be refreshed. Reload to see the change.</p>
            )}
            {name.saveError && (
                <p role="alert" className="selection-error">Could not save the name: {name.saveError.message}</p>
            )}
            {name.refreshError && (
                <p role="alert" className="selection-error">Name saved, but containers could not be refreshed. Reload to see the change.</p>
            )}
            <div className="settings-section settings-actions">
                <h3 className="settings-heading">Dashboard</h3>
                <FavoriteButton favorite={container.favorite} favoriting={favoriting} />
                <HideButton hidden={container.hidden} hiding={hiding} />
            </div>
            <EndpointSelection container={container} selectedEndpointId={selectedEndpointId}
                onSelectEndpoint={onSelectEndpoint} isSaving={isSaving} saveError={saveError} refreshError={refreshError}
                onUnsaved={(selection) => { unsaved.current = selection; }} />
            <div className="settings-divider" />

            <div className="settings-section">
                <h3 className="settings-heading">Image</h3>
                <ImageCard container={container} updateBadge={updateBadge} />
            </div>
        </Modal>
    );
}

export default ContainerSettings;
