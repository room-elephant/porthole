/** What went wrong with a setting's save; `saving` is its state. */
export default function SaveErrors({ saving }) {
    return (
        <>
            {saving.saveError && <p role="alert" className="selection-error">Could not save: {saving.saveError.message}</p>}
            {saving.refreshError && <p role="alert" className="selection-error">Saved, but containers could not be refreshed. Reload to see the change.</p>}
        </>
    );
}
