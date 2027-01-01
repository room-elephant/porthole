import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { startVersionCheck } from '../api';
import { Link, Loader2, Plus } from 'lucide-react';
import AddLink from './AddLink';
import HiddenContainerRow from './HiddenContainerRow';
import Modal from './Modal';
import { ASSETS, GROUP_BY, RELEASES_URL, THEME } from '../constants';
import { plural } from '../utils/containers';
import { byDisplayName, DASHBOARD_KEY, notShownReason } from '../utils/dashboard';
import { checkedTime, sinceTime } from '../utils/times';

const NO_CHECKS = { running: false, lastCompletedAt: null };
const NONE = [];

/** What is wrong with a host, or null when it is connected. */
const hostProblem = ({ status, lastSuccessAt }) => {
    if (status === 'UP') return null;
    if (status === 'CHECKING') return 'Checking…';
    if (status === 'ERROR') return 'Error';
    if (status === 'DOWN') return lastSuccessAt ? `Unreachable since ${sinceTime(lastSuccessAt)}` : 'Unreachable';
    return 'Unknown';
};

/** Without a manual check since the server started there is nothing to say: it doesn't record the automatic ones. */
const versionCheckText = (checking, lastCompletedAt) => {
    if (checking) return 'Checking…';
    return lastCompletedAt && `Last checked ${checkedTime(lastCompletedAt)}`;
};

const THEME_OPTIONS = [
    { value: THEME.SYSTEM, label: 'System' },
    { value: THEME.LIGHT, label: 'Light' },
    { value: THEME.DARK, label: 'Dark' },
];

const GROUP_OPTIONS = [
    { value: GROUP_BY.HOST_STACK, label: 'Host › Stack' },
    { value: GROUP_BY.HOST, label: 'Host' },
    { value: GROUP_BY.STACK, label: 'Stack' },
];

function SegmentedSetting({ label, options, value, onChange }) {
    return (
        <div className="segmented-field">
            <span>{label}</span>
            <fieldset aria-label={label} className="segmented">
                {options.map(option => (
                    <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
                        {option.label}
                    </button>
                ))}
            </fieldset>
        </div>
    );
}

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
    const problem = hostProblem(source);
    return (
        <div className="host-row">
            {checking ? <Loader2 size={14} className="status-spinner" aria-hidden="true" /> : <span className={`host-dot${problem ? ' host-dot--bad' : ''}`} />}
            <span className="host-name">{source.name}</span>
            {problem
                ? <span className={`host-status${checking ? '' : ' host-status--bad'}`}>{problem}</span>
                : <span className="host-count">{plural(count, 'container')}</span>}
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

function HiddenContainers({ containers, sources, show, onOpenSettings, listRef }) {
    const headingId = useId();
    const sourceNames = Object.fromEntries(sources.map(source => [source.id, source.name]));
    return (
        <div className="hidden-containers">
            <div className="hidden-containers-heading">
                <span id={headingId}>Hidden containers</span>
                <span className="hidden-count">{containers.length}</span>
            </div>
            <ul ref={listRef} className="hidden-list" aria-labelledby={headingId} tabIndex={-1}>
                {[...containers].sort(byDisplayName(sources)).map(container => (
                    <HiddenContainerRow key={container.entryId} container={container} sourceName={sourceNames[container.sourceId]}
                        reason={notShownReason(container, show)} onOpenSettings={onOpenSettings} />
                ))}
            </ul>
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
    theme,
    onThemeChange,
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
    onOpenContainerSettings,
}) {
    const dashboardRef = useRef(null);
    const hiddenListRef = useRef(null);
    // Unhiding removes the row whose button had focus.
    useEffect(() => {
        if (document.activeElement === document.body) (hiddenListRef.current ?? dashboardRef.current)?.focus();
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
    const [startState, setStartState] = useState('idle');
    const queryClient = useQueryClient();
    const checking = versionChecks.running || startState === 'pending';
    const checkVersions = async () => {
        setStartState('pending');
        try {
            await startVersionCheck();
            // The server marks the check as running before it answers, so this read knows about it.
            await queryClient.invalidateQueries({ queryKey: DASHBOARD_KEY });
            setStartState('idle');
        } catch {
            setStartState('error');
        }
    };
    if (adding) {
        return <AddLink stacks={stacks} onCancel={closeForm} onClose={onClose} onAdded={closeForm} onIconFailed={onLinkIconFailed} />;
    }
    return (
        <Modal title="Settings" icon={<img src={ASSETS.PORTHOLE_ICON} alt="" />} onClose={onClose} className="app-settings-modal">
            <section className="settings-block">
                <h3 className="settings-heading-sm">Hosts</h3>
                {sources.length === 0 && <div className="status-row"><Loader2 size={14} className="status-spinner" aria-hidden="true" /><span>Connections: Unknown</span></div>}
                <div className="host-list">
                    {sources.map(source => <HostRow key={source.id} source={source} count={counts[source.id] ?? 0} />)}
                    <ExternalRow linkCount={linkCount} unavailable={linksUnavailable} addRef={addRef} onAdd={() => setAdding(true)} />
                </div>
            </section>

            <div className="settings-divider" />

            <section ref={dashboardRef} className="settings-block" tabIndex={-1}>
                <h3 className="settings-heading-sm">Dashboard</h3>
                <SegmentedSetting label="Theme" options={THEME_OPTIONS} value={theme} onChange={onThemeChange} />
                <SegmentedSetting label="Group by" options={GROUP_OPTIONS} value={groupBy} onChange={onGroupByChange} />
                <ToggleSetting label="Show stopped containers" help="Dashed, after running ones." checked={showStopped} onChange={onToggleShowStopped} />
                <ToggleSetting label="Show containers without a web UI" help="As chips under their group." checked={showAll} onChange={onToggleShowAll} />
                {hiddenContainers.length > 0 && (
                    <HiddenContainers containers={hiddenContainers} sources={sources} show={{ showAll, showStopped }}
                        onOpenSettings={onOpenContainerSettings} listRef={hiddenListRef} />
                )}
            </section>

            <div className="settings-divider" />

            <section className="settings-block">
                <div className="version-check">
                    <h3 className="settings-heading-sm">Version updates</h3>
                    <output className="version-check-text">{versionCheckText(checking, versionChecks.lastCompletedAt)}</output>
                    <button type="button" className="version-check-button" onClick={checkVersions} disabled={checking}>Check now</button>
                </div>
                {startState === 'error' && <p className="settings-description version-check-error" role="alert">Could not start version check. Please try again.</p>}
            </section>

            <div className="settings-divider" />

            <PortholeVersion />
        </Modal>
    );
}

export default AppSettings;
