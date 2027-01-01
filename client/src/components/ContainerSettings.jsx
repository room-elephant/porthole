import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Pencil, Plus } from 'lucide-react';
import Modal from './Modal';
import ContainerIcon from './ContainerIcon';
import IconPicker from './IconPicker';
import EditableTitle from './EditableTitle';
import ProtocolSwitch from './ProtocolSwitch';
import SaveErrors from './SaveErrors';
import UpdateBadgePicker from './UpdateBadgePicker';
import UrlField from './UrlField';
import UpdatedNotice from './UpdatedNotice';
import { useUpdatedNotice } from '../hooks/useUpdatedNotice';
import { imageSearchTerm } from '../utils/icons';
import { shownUpdates, statusDetail } from '../utils/status';
import { EMPTY_URL, splitUrl } from '../utils/urls';
import { NO_ENDPOINT_ID, endpointTag, groupEndpointsBySource, isValidCustomUrl } from '../utils/endpoints';

function EndpointOption({ id, label, tag = null, source = null, helper = null, selectionName, selectedEndpointId, onSelectEndpoint }) {
    const selected = selectedEndpointId === id;
    const detailId = `${selectionName}-${id}-detail`;

    return (
        <label className={`endpoint-option ${selected ? 'selected' : ''}`}>
            <input
                type="radio"
                name={selectionName}
                value={id}
                aria-label={label}
                aria-describedby={detailId}
                checked={selected}
                onChange={() => onSelectEndpoint({ id, source })}
            />
            {helper ? (
                <span className="endpoint-text">
                    <span className="endpoint-label">{label}</span>
                    <span id={detailId} className="endpoint-helper">{helper}</span>
                </span>
            ) : (
                <span className="endpoint-url">{label}</span>
            )}
            {tag && <span id={detailId} className={`endpoint-tag tag-${source}`}>{tag}</span>}
        </label>
    );
}

/**
 * A published port, whose protocol is Porthole's guess until the user switches it. The radio keeps its place whether or
 * not the switch shows, so selecting a port doesn't recreate the control that has focus.
 */
function PortOption({ endpoint, selectionName, selected, onSelectEndpoint }) {
    const { id, source, url, suggestedScheme } = endpoint;
    const radioId = `${selectionName}-${id}`;
    const tagId = `${radioId}-detail`;
    const { scheme: current, rest } = splitUrl(url);
    const switchTo = (scheme, target) => {
        onSelectEndpoint(scheme === suggestedScheme ? { id, source } : { id, source, scheme }, target);
    };

    return (
        <div className={`endpoint-option endpoint-option--port ${selected ? 'selected' : ''}`}>
            <input type="radio" id={radioId} name={selectionName} value={id} aria-label={url} aria-describedby={tagId}
                checked={selected} onChange={event => onSelectEndpoint({ id, source }, event.currentTarget)} />
            {selected && <ProtocolSwitch current={current} onSwitch={switchTo} />}
            <label htmlFor={radioId} className="endpoint-port-label">
                <span className="endpoint-url">{selected ? rest : url}</span>
                <span id={tagId} className={`endpoint-tag tag-${source}`}>{endpointTag(source)}</span>
            </label>
        </div>
    );
}

function CustomUrlRow({ url, selected, selectionName, radioRef, onSelect, onEdit }) {
    const urlId = useId();
    return (
        <div className={`endpoint-option endpoint-option--custom ${selected ? 'selected' : ''}`}>
            <label className="endpoint-option-main">
                <input ref={radioRef} type="radio" name={selectionName} value="custom" aria-label="Custom URL"
                    aria-describedby={urlId} checked={selected} onChange={onSelect} />
                <span id={urlId} className="endpoint-url endpoint-url--truncate" title={url}>{url}</span>
                <span className="endpoint-tag tag-custom">{endpointTag('custom')}</span>
            </label>
            <button type="button" className="endpoint-edit" aria-label="Edit custom URL" onClick={onEdit}>
                <Pencil size={16} aria-hidden="true" />
            </button>
        </div>
    );
}

function CustomUrlPanel({ initialUrl, onSave, onCancel, onRemove }) {
    const inputId = useId();
    const errorId = `${inputId}-error`;
    const inputRef = useRef(null);
    const [url, setUrl] = useState(initialUrl);
    const [invalid, setInvalid] = useState(false);
    useEffect(() => inputRef.current?.focus(), []);
    const save = (event) => {
        event.preventDefault();
        const value = url.trim();
        if (!isValidCustomUrl(value)) {
            setInvalid(true);
            inputRef.current?.focus();
            return;
        }
        onSave(value);
    };
    return (
        <form className="custom-url-panel" onSubmit={save} noValidate>
            <label htmlFor={inputId}>Custom URL</label>
            <UrlField inputRef={inputRef} id={inputId} autoComplete="url" value={url} aria-invalid={invalid}
                aria-describedby={invalid ? errorId : undefined}
                onChange={(next) => { setUrl(next); setInvalid(false); }} />
            {invalid && <p id={errorId} className="selection-error" role="alert">Enter an http or https address</p>}
            <div className="custom-url-actions">
                <button type="submit" className="custom-url-save">Save</button>
                <button type="button" className="custom-url-cancel" onClick={onCancel}>Cancel</button>
                {onRemove && <button type="button" className="custom-url-remove" onClick={onRemove}>Remove</button>}
            </div>
        </form>
    );
}

function EndpointSelection({ container, selectedEndpointId, onSelectEndpoint, isSaving, saveError, refreshError }) {
    const selectionName = useId();
    const serverUrl = container.endpoints.find(endpoint => endpoint.source === 'custom')?.url ?? null;
    const [editing, setEditing] = useState(false);
    const [submittedUrl, setSubmittedUrl] = useState(null);
    // The server keeps a custom URL only while it is selected. Hold it here so the
    // row survives choosing another option, until this dialog closes.
    const [rememberedUrl, setRememberedUrl] = useState(serverUrl);
    const [previousServerUrl, setPreviousServerUrl] = useState(serverUrl);
    if (serverUrl !== previousServerUrl) {
        setPreviousServerUrl(serverUrl);
        if (serverUrl) setRememberedUrl(serverUrl);
        if (serverUrl === submittedUrl) {
            setSubmittedUrl(null);
            setEditing(false);
        }
    }
    const customUrl = serverUrl ?? rememberedUrl;
    const customSelected = selectedEndpointId === 'custom';

    const radioRef = useRef(null);
    const addRef = useRef(null);
    const focusTarget = useRef(null);
    const fieldsetRef = useRef(null);
    // The control a save disabled, which gets focus back once that save has settled.
    const savingControl = useRef(null);
    // The panel's controls unmount, and are disabled during a save, so focus moves
    // once the target control exists and the save has settled.
    useEffect(() => {
        if (isSaving && savingControl.current) {
            focusTarget.current = savingControl;
            return;
        }
        const target = focusTarget.current?.current;
        if (!target || editing || isSaving) return;
        focusTarget.current = null;
        savingControl.current = null;
        // Not if the user moved on to another control during the save: that would end what they are typing there.
        // The page and the dialog, which a click on an empty part focuses, are not controls.
        const active = document.activeElement;
        if (!active || active.contains(fieldsetRef.current) || fieldsetRef.current.contains(active)) target.focus();
    });

    const endpoints = groupEndpointsBySource(container.endpoints.filter(endpoint => endpoint.source !== 'custom')).flatMap(group => group.endpoints);
    const effectiveEndpointId = endpoints.length === 0 && !customSelected ? NO_ENDPOINT_ID : selectedEndpointId;

    const closePanel = () => {
        setEditing(false);
        setSubmittedUrl(null);
    };
    const select = (selection, target = null) => {
        focusTarget.current = null;
        savingControl.current = target;
        closePanel();
        onSelectEndpoint(selection);
    };
    const save = url => {
        focusTarget.current = radioRef;
        savingControl.current = null;
        if (url === serverUrl) {
            closePanel();
            return;
        }
        setSubmittedUrl(url);
        onSelectEndpoint({ id: 'custom', source: 'custom', url });
    };
    const cancel = () => {
        focusTarget.current = customUrl ? radioRef : addRef;
        closePanel();
    };
    const remove = () => {
        focusTarget.current = addRef;
        closePanel();
        setRememberedUrl(null);
        if (!customSelected) return;
        const fallback = endpoints[0];
        onSelectEndpoint(fallback ? { id: fallback.id, source: fallback.source } : { id: NO_ENDPOINT_ID, source: 'none' });
    };
    const panel = (
        <CustomUrlPanel initialUrl={customUrl ?? EMPTY_URL} onSave={save} onCancel={cancel} onRemove={customUrl ? remove : null} />
    );

    return (
        <fieldset ref={fieldsetRef} className="settings-section endpoint-selection" disabled={isSaving} aria-busy={isSaving}>
            <legend className="settings-heading">Tile opens</legend>
            {endpoints.map(endpoint => endpoint.suggestedScheme ? (
                <PortOption key={endpoint.id} endpoint={endpoint} selectionName={selectionName}
                    selected={effectiveEndpointId === endpoint.id} onSelectEndpoint={select} />
            ) : (
                <EndpointOption key={endpoint.id} id={endpoint.id} label={endpoint.url} source={endpoint.source}
                    tag={endpointTag(endpoint.source)} selectionName={selectionName}
                    selectedEndpointId={effectiveEndpointId} onSelectEndpoint={select} />
            ))}
            {customUrl && (editing ? panel : (
                <CustomUrlRow url={customUrl} selected={effectiveEndpointId === 'custom'} selectionName={selectionName}
                    radioRef={radioRef} onSelect={() => select({ id: 'custom', source: 'custom', url: customUrl })}
                    onEdit={() => setEditing(true)} />
            ))}
            <EndpointOption id={NO_ENDPOINT_ID} source="none" label="No web UI"
                helper="Shown as a small chip instead of a tile" selectionName={selectionName}
                selectedEndpointId={effectiveEndpointId} onSelectEndpoint={select} />
            {!customUrl && (editing ? panel : (
                <button ref={addRef} type="button" className="custom-url-add" onClick={() => setEditing(true)}>
                    <Plus size={18} aria-hidden="true" />
                    Add custom URL
                </button>
            ))}
            {isSaving && <output className="selection-pending">Saving selection…</output>}
            {refreshError && <p className="selection-error" role="alert">Selection saved, but containers could not be refreshed. Reload to see the change.</p>}
            {saveError && <p className="selection-error" role="alert">Could not save selection: {saveError.message}</p>}
        </fieldset>
    );
}

const CHANGED_IMAGE_NOTES = {
    REBUILT: 'Same version, rebuilt image',
    CHANGED: 'The image behind this tag was updated',
};
const VERSION_KINDS = new Set(['NEWER_VERSION', 'NEW_MAJOR_VERSION']);

/** A newer version is the latest one only when there is no new major version too. */
const versionLabel = (update, newVersions) => {
    if (update.kind === 'NEW_MAJOR_VERSION') return 'New major';
    return newVersions.length > 1 ? 'New minor' : 'Latest';
};

const unavailable = version => `${version} is available, but no tag like yours has it`;

/** The tag to change to. One that doesn't name the version, such as latest, says less than the version does. */
const versionText = ({ tag, version }) => tag?.includes(version) ? tag : version;

function NewVersion({ update, label, highlighted }) {
    return (
        <div className={`version-box ${highlighted ? 'version-box--latest' : ''}`}>
            <span className="version-label">{label}</span>
            <span className="version-value">{versionText(update)}</span>
            {update.tag === null && <span className="version-note">No tag like yours has this version</span>}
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

/** The list of releases gets a warning, because its top entry is easily taken for the update. */
function ReleaseNotes({ updates }) {
    const noteId = useId();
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
                    <p id={noteId} className="version-note">
                        No release notes found for {others.map(updateName).join(' or ')}.
                        {list && ' The top release may be a different version.'}
                    </p>
                    {list && (
                        <a className="release-link" href={list.url} target="_blank" rel="noopener" aria-describedby={noteId}>
                            Browse all releases <span aria-hidden="true">↗</span>
                        </a>
                    )}
                </div>
            )}
        </>
    );
}

function ImageStatus({ container, highlighted }) {
    const { version, updateBadge } = container;
    const updates = version?.updates ?? [];
    // With no badge, an update is still named, because the container isn't up to date.
    const named = updateBadge === 'none' ? updates : highlighted;
    if (named.length > 0) {
        const onlyMajor = named.every(update => update.kind === 'NEW_MAJOR_VERSION');
        return (
            <span className={`image-status image-status--${highlighted.length > 0 ? 'update' : 'quiet'}`}>
                {onlyMajor ? 'New major version' : 'Update available'}
            </span>
        );
    }
    if (!version?.checked) {
        // The tags can name a new major version even when the check for minor updates failed.
        return <span className="image-status image-status--quiet">{updates.length > 0 ? 'Minor updates not checked' : 'Version unknown'}</span>;
    }
    return (
        <span className="image-status image-status--ok">
            <Check size={16} aria-hidden="true" />
            Up to date
        </span>
    );
}

function ImageCard({ container }) {
    const { version } = container;
    const updates = version?.updates ?? [];
    const highlighted = shownUpdates(container);
    const newVersions = updates.filter(update => VERSION_KINDS.has(update.kind));
    const changedImage = updates.find(update => update.kind in CHANGED_IMAGE_NOTES);

    return (
        <div className={`image-card ${highlighted.length > 0 ? 'image-card--update' : ''}`}>
            <div className="image-card-header">
                <ImageStatus container={container} highlighted={highlighted} />
            </div>
            <div className="image-card-body">
                <span className="image-name">{container.image}</span>
                <div className={`version-row ${newVersions.length > 0 ? 'version-row--update' : ''}`}>
                    <div className="version-box">
                        <span className="version-label">Running</span>
                        <span className="version-value">{version?.currentVersion || 'unknown'}</span>
                    </div>
                    {newVersions.length > 0 && (
                        <>
                            <ArrowRight size={18} className="version-arrow" aria-hidden="true" />
                            <div className="version-list">
                                {newVersions.map(update => (
                                    <NewVersion key={update.kind} update={update} label={versionLabel(update, newVersions)}
                                        highlighted={highlighted.includes(update)} />
                                ))}
                            </div>
                        </>
                    )}
                </div>
                {changedImage && <ChangedImage update={changedImage} />}
                {updates.length > 0 && <ReleaseNotes updates={updates} />}
            </div>
        </div>
    );
}

function StatusSection({ container, status }) {
    const { tone, title, health, time, note } = statusDetail(container, status);

    return (
        <section className="settings-section">
            <h3 className="settings-heading status-heading">Status</h3>
            <output className={`status-row status-row--${tone}`}>
                <span className={`status-row-dot dot-${status.dot}`} aria-hidden="true"></span>
                <span className="status-row-title">{title}</span>
                {health && <span className="status-row-health">· {health}</span>}
                {time && <span className="status-row-time">{time}</span>}
            </output>
            {note && <p className="status-row-note">{note}</p>}
        </section>
    );
}

/** A switch saved on the server. `saving` is the state of its save. */
function SavedToggle({ label, help, checked, onChange, saving, className = '' }) {
    const id = useId();
    return (
        <>
            <div className={`update-toggle ${className}`.trim()}>
                <span className="update-toggle-text">
                    <label htmlFor={id} className="update-toggle-label">{label}</label>
                    <span id={`${id}-help`} className="endpoint-helper">{help}</span>
                </span>
                {/* Not disabled while saving, which would drop its focus; a second change is ignored until then. */}
                <input id={id} type="checkbox" checked={checked} aria-describedby={`${id}-help`} aria-busy={saving.isSaving}
                    onChange={event => onChange(event.target.checked)} />
                <span className="toggle-slider" aria-hidden="true"></span>
            </div>
            <SaveErrors saving={saving} />
        </>
    );
}

function ContainerSettings({ container, sourceName, status, showUpdate, selectedEndpointId, onClose, onSelectEndpoint, icon, name, hiding, updateBadge, isSaving = false, saveError = null, refreshError = null }) {
    const subtitle = [container.name, sourceName].filter(Boolean).join(' · ') + (container.project ? ` / ${container.project}` : '');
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

    const openIconPicker = () => {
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

    if (choosingIcon) {
        return (
            <Modal
                title="Choose icon"
                icon={(
                    <button type="button" className="modal-back" aria-label="Back to settings" disabled={icon.isSaving} onClick={closeIconPicker}>
                        <ArrowLeft size={20} aria-hidden="true" />
                    </button>
                )}
                subtitle={subtitle}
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
                <EditableTitle titleId={titleId} name={container.displayName} placeholder={container.defaultName}
                    isSaving={name.isSaving}
                    onSave={value => name.rename(value === '' ? null : value, { onSaved: () => notice.announce('Name updated') })} />
            )}
            icon={(
                <button ref={iconButtonRef} type="button" className="icon-edit" aria-label={`Change icon for ${container.displayName}`} title="Change icon" onClick={openIconPicker}>
                    <ContainerIcon container={container} status={status} showUpdate={showUpdate} size={44} />
                    <span className="icon-edit-pencil" aria-hidden="true"><Pencil size={9} strokeWidth={2.6} /></span>
                </button>
            )}
            subtitle={notice.notice && !icon.refreshError && !name.refreshError
                ? <UpdatedNotice text={notice.notice} />
                : subtitle}
            onClose={onClose}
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
            <StatusSection container={container} status={status} />
            <div className="settings-divider" />

            <EndpointSelection container={container} selectedEndpointId={selectedEndpointId}
                onSelectEndpoint={onSelectEndpoint} isSaving={isSaving} saveError={saveError} refreshError={refreshError} />
            <div className="settings-divider" />

            <div className="settings-section">
                <h3 className="settings-heading">Image</h3>
                <ImageCard container={container} />
                <UpdateBadgePicker current={container.updateBadge} updateBadge={updateBadge} />
            </div>
            <div className="settings-divider" />

            <div className="settings-section">
                <SavedToggle className="update-toggle--section" label="Hide from dashboard" help="Bring it back from Settings → Hidden containers."
                    checked={container.hidden} onChange={hiding.setHidden} saving={hiding} />
            </div>
        </Modal>
    );
}

export default ContainerSettings;
