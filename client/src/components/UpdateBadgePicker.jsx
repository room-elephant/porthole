import { useId } from 'react';
import SaveErrors from './SaveErrors';

const CHOICES = [['all', 'All'], ['minor', 'Only minor'], ['none', 'None']];

/** Which updates show the container's badge. `updateBadge` changes it and is the state of its save. */
export default function UpdateBadgePicker({ current, updateBadge }) {
    const id = useId();
    return (
        <div className="badge-picker">
            <span id={id} className="update-toggle-label">Update badge</span>
            {/* Not disabled while saving, which would drop its focus; a second change is ignored until then. */}
            <fieldset aria-labelledby={id} aria-describedby={`${id}-help`} aria-busy={updateBadge.isSaving} className="segmented">
                {CHOICES.map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={value === current}
                        onClick={() => { if (value !== current) updateBadge.choose(value); }}>
                        {label}
                    </button>
                ))}
            </fieldset>
            <span id={`${id}-help`} className="endpoint-helper">
                Only minor includes patches and rebuilds, and leaves out new major versions. Every update is still listed here.
            </span>
            <SaveErrors saving={updateBadge} />
        </div>
    );
}
