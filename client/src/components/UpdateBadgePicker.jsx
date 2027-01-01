import { useId } from 'react';
import SaveErrors from './SaveErrors';

const CHOICES = [['all', 'All'], ['minor', 'No majors'], ['none', 'None']];

/** Which updates show the container's badge. `updateBadge` changes it and is the state of its save. */
export default function UpdateBadgePicker({ current, updateBadge }) {
    const id = useId();
    return (
        <div className="badge-picker">
            <span id={id} className="badge-picker-label">Update badge</span>
            {/* Not disabled while saving, which would drop its focus; a second change is ignored until then. */}
            <fieldset aria-labelledby={id} aria-busy={updateBadge.isSaving} className="segmented">
                {CHOICES.map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={value === current}
                        onClick={() => { if (value !== current) updateBadge.choose(value); }}>
                        {label}
                    </button>
                ))}
            </fieldset>
            <SaveErrors saving={updateBadge} />
        </div>
    );
}
