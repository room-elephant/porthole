import { useEffect, useId, useRef, useState } from 'react';
import CustomUrlRow from './CustomUrlRow';
import ProtocolSwitch from './ProtocolSwitch';
import { EMPTY_URL, splitUrl } from '../utils/urls';
import { NO_ENDPOINT_ID, endpointTag, groupEndpointsBySource, isValidCustomUrl } from '../utils/endpoints';

function EndpointOption({ id, label, tag = null, source, selectionName, selectedEndpointId, onSelectEndpoint }) {
    const selected = selectedEndpointId === id;
    const detailId = `${selectionName}-${id}-detail`;

    return (
        <label className={`endpoint-option ${selected ? 'selected' : ''}`}>
            <input
                type="radio"
                name={selectionName}
                value={id}
                aria-label={label}
                aria-describedby={tag ? detailId : undefined}
                checked={selected}
                onChange={() => onSelectEndpoint({ id, source })}
            />
            <span className={tag ? 'endpoint-url' : undefined}>{label}</span>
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

const isBlank = url => splitUrl(url).rest.trim() === '';

/**
 * What the tile opens. A choice saves at once; a typed URL saves with Enter or when focus leaves the list, unless
 * another row was chosen. `onUnsaved` gets the selection that still has to be saved if the list goes away, or null.
 */
export default function EndpointSelection({ container, selectedEndpointId, onSelectEndpoint, isSaving, saveError, refreshError, onUnsaved }) {
    const selectionName = useId();
    const errorId = `${selectionName}-error`;
    const serverUrl = container.endpoints.find(endpoint => endpoint.source === 'custom')?.url ?? null;
    // The server keeps a custom URL only while it is selected. Hold it here so the text
    // survives choosing another option, until this dialog closes.
    const [rememberedUrl, setRememberedUrl] = useState(serverUrl);
    // What was typed and isn't known to be saved, so that a poll can't replace it.
    const [draft, setDraft] = useState(null);
    // The custom row is selected on screen, but not saved yet.
    const [picked, setPicked] = useState(false);
    const [submittedUrl, setSubmittedUrl] = useState(null);
    const [invalid, setInvalid] = useState(false);
    const settle = () => {
        setDraft(null);
        setPicked(false);
        setSubmittedUrl(null);
        setInvalid(false);
    };
    const [previousServerUrl, setPreviousServerUrl] = useState(serverUrl);
    if (serverUrl !== previousServerUrl) {
        setPreviousServerUrl(serverUrl);
        if (serverUrl) setRememberedUrl(serverUrl);
        if ((serverUrl && serverUrl === submittedUrl) || (!serverUrl && draft !== null && isBlank(draft))) settle();
    }
    const customSelected = selectedEndpointId === 'custom';
    // Choosing another row or clearing the URL failed: the tile still opens the saved URL, so show that one.
    const keptUrl = saveError && customSelected && !picked ? serverUrl : null;
    const value = keptUrl ?? draft ?? serverUrl ?? rememberedUrl ?? EMPTY_URL;

    const inputRef = useRef(null);
    const fieldsetRef = useRef(null);
    // The control a save disabled, which gets focus back once that save has settled.
    const savingControl = useRef(null);
    const focusTarget = useRef(null);
    useEffect(() => {
        if (isSaving) {
            if (savingControl.current) focusTarget.current = savingControl.current;
            savingControl.current = null;
            return;
        }
        const target = focusTarget.current;
        if (!target) return;
        focusTarget.current = null;
        // Not if the user moved on to another control during the save: that would end what they are typing there.
        // The page and the dialog, which a click on an empty part focuses, are not controls.
        const active = document.activeElement;
        if (!active || active.contains(fieldsetRef.current) || fieldsetRef.current.contains(active)) target.focus();
    });
    const focusInside = () => (fieldsetRef.current.contains(document.activeElement) ? document.activeElement : null);

    const endpoints = groupEndpointsBySource(container.endpoints.filter(endpoint => endpoint.source !== 'custom')).flatMap(group => group.endpoints);
    const savedId = endpoints.length === 0 && !customSelected ? NO_ENDPOINT_ID : selectedEndpointId;
    const shownId = picked ? 'custom' : savedId;

    const send = (selection, control) => {
        onUnsaved(null);
        focusTarget.current = null;
        savingControl.current = control;
        onSelectEndpoint(selection);
    };
    const select = (selection, control) => {
        // Back to the saved row, with no typed URL saved since. Saving it again would reset its protocol.
        const unchanged = picked && selection.id === savedId && (submittedUrl === null || saveError) && !refreshError;
        setPicked(false);
        setSubmittedUrl(null);
        setInvalid(false);
        if (unchanged) onUnsaved(null);
        else send(selection, control);
    };
    /** What the tile opens once the custom URL is gone. */
    const fallback = endpoints[0] ? { id: endpoints[0].id, source: endpoints[0].source } : { id: NO_ENDPOINT_ID, source: 'none' };
    const clear = () => {
        onUnsaved(null);
        settle();
        setRememberedUrl(null);
        if (!customSelected) return;
        // Stays empty until the server has forgotten the URL.
        setDraft(EMPTY_URL);
        send(fallback, focusInside());
    };
    /** `again` resends a URL whose save may have failed. */
    const saveUrl = (typed, { again = false } = {}) => {
        const url = typed.trim();
        if (isBlank(url)) {
            clear();
            return;
        }
        if (!isValidCustomUrl(url)) {
            setInvalid(true);
            return;
        }
        if (url === serverUrl && customSelected) {
            onUnsaved(null);
            settle();
            return;
        }
        if (url === submittedUrl && !again) return;
        setDraft(url);
        setPicked(true);
        setSubmittedUrl(url);
        send({ id: 'custom', source: 'custom', url }, focusInside());
    };
    /** What closing the dialog now would save, or null. */
    const unsavedSelection = (url) => {
        if (isBlank(url)) return customSelected ? fallback : null;
        return isValidCustomUrl(url) ? { id: 'custom', source: 'custom', url } : null;
    };
    const type = (url) => {
        setDraft(url);
        setPicked(true);
        setSubmittedUrl(null);
        setInvalid(false);
        onUnsaved(unsavedSelection(url.trim()));
    };
    const pickCustom = () => {
        if (isValidCustomUrl(value.trim())) {
            saveUrl(value, { again: true });
            return;
        }
        setPicked(true);
        inputRef.current.focus();
    };
    const discard = () => {
        if (draft === null && !picked) return false;
        onUnsaved(null);
        settle();
        return true;
    };

    const keyDown = (event) => {
        // In the text, Esc also discards what stayed there after choosing another row.
        if (event.key !== 'Escape' || !(picked || event.target === inputRef.current) || !discard()) return;
        // Keeps the dialog open: Modal closes on Escape from the document and from the dialog's cancel.
        event.preventDefault();
        event.stopPropagation();
    };
    const latestKeyDown = useRef(keyDown);
    useEffect(() => { latestKeyDown.current = keyDown; });
    useEffect(() => {
        const fieldset = fieldsetRef.current;
        const listener = event => latestKeyDown.current(event);
        fieldset.addEventListener('keydown', listener);
        return () => fieldset.removeEventListener('keydown', listener);
    }, []);

    const leave = () => { if (picked && !focusInside()) saveUrl(value); };
    const latestLeave = useRef(leave);
    useEffect(() => { latestLeave.current = leave; });
    // A press takes focus from the text before the click that it starts. Saving waits for that click: it may choose
    // another row, and the messages of a save would move its target. Safari doesn't say what was pressed.
    const pressed = useRef(false);
    useEffect(() => {
        let timer;
        const press = () => { pressed.current = true; };
        const release = () => {
            pressed.current = false;
            clearTimeout(timer);
            timer = setTimeout(() => latestLeave.current());
        };
        // A context menu or a drag can take the place of the mouseup.
        const ends = ['mouseup', 'contextmenu', 'dragend'];
        window.addEventListener('mousedown', press, true);
        ends.forEach(end => window.addEventListener(end, release, true));
        return () => {
            clearTimeout(timer);
            window.removeEventListener('mousedown', press, true);
            ends.forEach(end => window.removeEventListener(end, release, true));
        };
    }, []);
    const blur = (event) => {
        // The field stays the active element when only the window or tab loses focus, as when fetching the URL elsewhere.
        if (document.activeElement === event.target) return;
        if (pressed.current || fieldsetRef.current.contains(event.relatedTarget)) return;
        if (picked) saveUrl(value);
    };

    return (
        <fieldset ref={fieldsetRef} className="settings-section endpoint-selection" disabled={isSaving} aria-busy={isSaving}
            onBlur={blur}>
            <legend className="settings-heading">Tile opens</legend>
            <div className="endpoint-list">
                {endpoints.map(endpoint => endpoint.suggestedScheme ? (
                    <PortOption key={endpoint.id} endpoint={endpoint} selectionName={selectionName}
                        selected={shownId === endpoint.id} onSelectEndpoint={select} />
                ) : (
                    <EndpointOption key={endpoint.id} id={endpoint.id} label={endpoint.url} source={endpoint.source}
                        tag={endpointTag(endpoint.source)} selectionName={selectionName}
                        selectedEndpointId={shownId} onSelectEndpoint={select} />
                ))}
                <EndpointOption id={NO_ENDPOINT_ID} source="none" label="No web UI" selectionName={selectionName}
                    selectedEndpointId={shownId} onSelectEndpoint={select} />
                <CustomUrlRow value={value} selected={shownId === 'custom'} errorId={invalid ? errorId : undefined}
                    selectionName={selectionName} inputRef={inputRef} onPick={pickCustom} onChange={type}
                    onSwitch={(url) => { if (isValidCustomUrl(url.trim())) saveUrl(url); }}
                    onSubmit={() => saveUrl(value, { again: true })} />
            </div>
            {invalid && <p id={errorId} className="selection-error" role="alert">Enter an http or https address</p>}
            {isSaving && <output className="selection-pending">Saving selection…</output>}
            {refreshError && <p className="selection-error" role="alert">Selection saved, but containers could not be refreshed. Reload to see the change.</p>}
            {saveError && <p className="selection-error" role="alert">Could not save selection: {saveError.message}</p>}
        </fieldset>
    );
}
