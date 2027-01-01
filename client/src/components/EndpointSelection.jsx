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
            <span className="endpoint-url">{label}</span>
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
 * another row was chosen. `onUnsavedUrl` gets a typed URL that still has to be saved if the list goes away, then null.
 */
export default function EndpointSelection({ container, selectedEndpointId, onSelectEndpoint, isSaving, saveError, refreshError, onUnsavedUrl }) {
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
        if (serverUrl === submittedUrl || (!serverUrl && draft !== null && isBlank(draft))) settle();
    }
    const value = draft ?? serverUrl ?? rememberedUrl ?? EMPTY_URL;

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
    const customSelected = selectedEndpointId === 'custom';
    const savedId = endpoints.length === 0 && !customSelected ? NO_ENDPOINT_ID : selectedEndpointId;
    const shownId = picked ? 'custom' : savedId;

    const send = (selection, control) => {
        onUnsavedUrl(null);
        focusTarget.current = null;
        savingControl.current = control;
        onSelectEndpoint(selection);
    };
    const select = (selection, control) => {
        setPicked(false);
        setSubmittedUrl(null);
        setInvalid(false);
        send(selection, control);
    };
    const clear = () => {
        onUnsavedUrl(null);
        settle();
        setRememberedUrl(null);
        if (!customSelected) return;
        // Stays empty until the server has forgotten the URL.
        setDraft(EMPTY_URL);
        const fallback = endpoints[0];
        send(fallback ? { id: fallback.id, source: fallback.source } : { id: NO_ENDPOINT_ID, source: 'none' }, focusInside());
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
            onUnsavedUrl(null);
            settle();
            return;
        }
        if (url === submittedUrl && !again) return;
        setDraft(url);
        setPicked(true);
        setSubmittedUrl(url);
        send({ id: 'custom', source: 'custom', url }, focusInside());
    };
    const type = (url) => {
        setDraft(url);
        setPicked(true);
        setSubmittedUrl(null);
        setInvalid(false);
        onUnsavedUrl(isValidCustomUrl(url.trim()) ? url.trim() : null);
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
        onUnsavedUrl(null);
        settle();
        return true;
    };

    const leave = () => { if (picked) saveUrl(value); };
    // Safari gives a clicked radio or button no focus, so leaving the text for another row looks like leaving the list.
    const pressing = useRef(false);
    useEffect(() => {
        const released = () => { pressing.current = false; };
        window.addEventListener('pointerup', released);
        window.addEventListener('pointercancel', released);
        return () => {
            window.removeEventListener('pointerup', released);
            window.removeEventListener('pointercancel', released);
        };
    }, []);
    const blur = (event) => {
        if (!pressing.current && !fieldsetRef.current.contains(event.relatedTarget)) leave();
    };
    /** A click between the rows leaves the text too, but chooses nothing. */
    const click = (event) => {
        if (!event.target.closest('.endpoint-option:not(.endpoint-option--custom)') && !focusInside()) leave();
    };

    return (
        <fieldset ref={fieldsetRef} className="settings-section endpoint-selection" disabled={isSaving} aria-busy={isSaving}
            onPointerDown={() => { pressing.current = true; }} onBlur={blur} onClick={click}>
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
                    onSubmit={() => saveUrl(value, { again: true })} onDiscard={discard} />
            </div>
            {invalid && <p id={errorId} className="selection-error" role="alert">Enter an http or https address</p>}
            {isSaving && <output className="selection-pending">Saving selection…</output>}
            {refreshError && <p className="selection-error" role="alert">Selection saved, but containers could not be refreshed. Reload to see the change.</p>}
            {saveError && <p className="selection-error" role="alert">Could not save selection: {saveError.message}</p>}
        </fieldset>
    );
}
