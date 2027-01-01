import { useEffect, useId, useRef, useState } from 'react';
import { startVersionCheck } from '../api';
import { ChevronDown, Link, Loader2, Plus } from 'lucide-react';
import AddLink from './AddLink';
import HiddenContainerRow from './HiddenContainerRow';
import Modal from './Modal';
import { ASSETS, GROUP_BY, RELEASES_URL } from '../constants';
import { plural } from '../utils/containers';
import { byDisplayName, notShownReason } from '../utils/dashboard';

const NO_CHECKS = { running: false, lastCompletedAt: null };
const NONE = [];

/** The version-check button's label: starting a check wins over one already running. */
const versionCheckLabel = (refreshState, checking) => {
    if (refreshState === 'pending') return 'Starting check…';
    if (checking) return 'Checking versions…';
    return 'Check versions now';
};

const STATUS_TEXT = { UP: 'Connected', DOWN: 'Unreachable', ERROR: 'Error', CHECKING: 'Checking…' };
const GROUP_OPTIONS = [
    { value: GROUP_BY.HOST_STACK, label: 'Host › Stack' },
    { value: GROUP_BY.HOST, label: 'Host' },
    { value: GROUP_BY.STACK, label: 'Stack' },
];

function ToggleSetting({ label, help, checked, onChange }) {
    const id = useId();
    const helpId = `${id}-help`;
    return (
        <div className="setting-toggle">
            <div className="setting-toggle-text">
                <label htmlFor={id}>{label}</label>
                <span id={helpId} className="setting-toggle-help">{help}</span>
            </div>
            <span className="setting-toggle-control">
                <input id={id} type="checkbox" checked={checked} aria-describedby={helpId} onChange={e => onChange(e.target.checked)} />
                <span className="toggle-slider" aria-hidden="true"></span>
            </span>
        </div>
    );
}

function HostRow({ source, count }) {
    const checking = source.status === 'CHECKING';
    const up = source.status === 'UP';
    let statusClass = '';
    if (checking) statusClass = 'host-status--checking';
    else if (!up) statusClass = 'host-status--bad';
    return (
        <div className="host-row">
            {checking ? <Loader2 size={14} className="status-spinner" aria-hidden="true" /> : <span className={`host-dot${up ? '' : ' host-dot--bad'}`} />}
            <span className="host-name">{source.name}</span>
            <span className="host-count">{plural(count, 'container')}</span>
            <span className={`host-status ${statusClass}`}>{STATUS_TEXT[source.status] ?? 'Unknown'}</span>
        </div>
    );
}

function ExternalRow({ linkCount, unavailable, addRef, onAdd }) {
    return (
        <div className="host-row host-row--external">
            <Link size={12} strokeWidth={2.4} className="pill-link" aria-hidden="true" />
            <span className="host-name">External</span>
            <span className="host-count">{unavailable ? 'Unavailable' : plural(linkCount, 'link')}</span>
            <button ref={addRef} type="button" className="link-add" aria-label="Add external link" title="Add link" disabled={unavailable} onClick={onAdd}>
                <Plus size={18} aria-hidden="true" />
            </button>
        </div>
    );
}

function HiddenContainers({ containers, sources, show, open, onOpenChange, onOpenSettings, buttonRef }) {
    const listId = useId();
    const sourceNames = Object.fromEntries(sources.map(source => [source.id, source.name]));
    return (
        <div className="hidden-containers">
            <button ref={buttonRef} type="button" className="hidden-containers-toggle" aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => onOpenChange(!open)}>
                {`Hidden containers (${containers.length})`}
                <ChevronDown size={18} aria-hidden="true" />
            </button>
            {open && (
                <ul id={listId} className="hidden-list">
                    {[...containers].sort(byDisplayName(sources)).map(container => (
                        <HiddenContainerRow key={container.entryId} container={container} sourceName={sourceNames[container.sourceId]}
                            reason={notShownReason(container, show)} onOpenSettings={onOpenSettings} />
                    ))}
                </ul>
            )}
        </div>
    );
}

/** The release workflow sets the version to its git tag; any other build has none. */
function PortholeVersion() {
    const version = import.meta.env.VITE_PORTHOLE_VERSION;
    if (!version) return <p className="settings-description">Porthole development build</p>;
    return (
        <p className="settings-description app-version">
            <span>Porthole {version}</span>
            <a href={`${RELEASES_URL}/tag/${version}`} target="_blank" rel="noopener">Release notes <span aria-hidden="true">↗</span></a>
        </p>
    );
}

function AppSettings({
    showStopped,
    showAll,
    onToggleShowStopped,
    onToggleShowAll,
    showSelf = true,
    onToggleShowSelf,
    groupBy,
    onGroupByChange,
    counts = {},
    onClose,
    sources = [],
    linkCount = 0,
    linksUnavailable = false,
    stacks = [],
    onLinkIconFailed,
    versionChecks = NO_CHECKS,
    hiddenContainers = NONE,
    hiddenOpen = false,
    onHiddenOpenChange,
    onOpenContainerSettings,
}) {
    const containersRef = useRef(null);
    const hiddenRef = useRef(null);
    // Unhiding removes the row whose button had focus.
    useEffect(() => {
        if (document.activeElement === document.body) (hiddenRef.current ?? containersRef.current)?.focus();
    }, [hiddenContainers.length]);
    const [adding, setAdding] = useState(false);
    const addRef = useRef(null);
    const focusAdd = useRef(false);
    useEffect(() => {
        if (!adding && focusAdd.current) {
            focusAdd.current = false;
            addRef.current?.focus();
        }
    }, [adding]);
    const closeForm = () => {
        focusAdd.current = true;
        setAdding(false);
    };
    const [refreshState, setRefreshState] = useState('idle');
    // The completion time seen when this dialog started a check; a newer one means that check finished.
    const [startedAfter, setStartedAfter] = useState(null);
    const checking = versionChecks.running;
    const checkVersions = async () => {
        if (refreshState === 'pending' || checking) return;
        setRefreshState('pending');
        setStartedAfter(versionChecks.lastCompletedAt);
        try {
            await startVersionCheck();
            setRefreshState('started');
        } catch {
            setRefreshState('error');
        }
    };
    const startedShown = refreshState === 'started' && versionChecks.lastCompletedAt === startedAfter;
    if (adding) {
        return <AddLink stacks={stacks} onCancel={closeForm} onClose={onClose} onAdded={closeForm} onIconFailed={onLinkIconFailed} />;
    }
    return (
        <Modal title="Settings" icon={<img src={ASSETS.PORTHOLE_ICON} alt="" />} onClose={onClose} className="app-settings-modal">
            <section className="settings-block">
                <h3 className="settings-heading-sm">Hosts</h3>
                {sources.length === 0 && <div className="status-row"><Loader2 size={14} className="status-spinner" aria-hidden="true" /><span>Connections: Unknown</span></div>}
                {sources.map(source => <HostRow key={source.id} source={source} count={counts[source.id] ?? 0} />)}
                <ExternalRow linkCount={linkCount} unavailable={linksUnavailable} addRef={addRef} onAdd={() => setAdding(true)} />
            </section>

            <div className="settings-divider" />

            <section className="settings-block">
                <h3 className="settings-heading-sm">Layout</h3>
                <div className="segmented-field">
                    <span>Group containers by</span>
                    <fieldset aria-label="Group containers by" className="segmented">
                        {GROUP_OPTIONS.map(option => (
                            <button key={option.value} type="button" aria-pressed={groupBy === option.value} onClick={() => onGroupByChange(option.value)}>
                                {option.label}
                            </button>
                        ))}
                    </fieldset>
                </div>
            </section>

            <div className="settings-divider" />

            <section ref={containersRef} className="settings-block" tabIndex={-1}>
                <h3 className="settings-heading-sm">Containers</h3>
                <ToggleSetting label="Show stopped containers" help="Shown with a dashed outline below running ones." checked={showStopped} onChange={onToggleShowStopped} />
                <ToggleSetting label="Show containers without a web UI" help="Shown as small chips under their group." checked={showAll} onChange={onToggleShowAll} />
                <ToggleSetting label="Show Porthole itself" help="Turn off to hide this Porthole instance from the dashboard." checked={showSelf} onChange={onToggleShowSelf} />
                {hiddenContainers.length > 0 && (
                    <HiddenContainers containers={hiddenContainers} sources={sources} show={{ showAll, showStopped, showSelf }}
                        open={hiddenOpen} onOpenChange={onHiddenOpenChange} onOpenSettings={onOpenContainerSettings} buttonRef={hiddenRef} />
                )}
            </section>

            <div className="settings-divider" />

            <section className="settings-block">
                <h3 className="settings-heading-sm">Version updates</h3>
                <p className="settings-description">Check all containers for updates now. Results appear automatically when ready.</p>
                <button type="button" className="settings-btn-primary" onClick={checkVersions} disabled={refreshState === 'pending' || checking}>
                    {(refreshState === 'pending' || checking) && <Loader2 size={16} className="status-spinner" aria-hidden="true" />}
                    {versionCheckLabel(refreshState, checking)}
                </button>
                {startedShown && <output className="settings-description">Version check started.</output>}
                {versionChecks.lastCompletedAt && !checking && (
                    <p className="settings-description">Last checked {new Date(versionChecks.lastCompletedAt).toLocaleString()}</p>
                )}
                {refreshState === 'error' && <p className="settings-description version-refresh-error" role="alert">Could not start version check. Please try again.</p>}
            </section>

            <div className="settings-divider" />

            <PortholeVersion />
        </Modal>
    );
}

export default AppSettings;
