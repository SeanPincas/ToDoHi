// ============================================================================
// SaveRoutineModal.tsx: "Save as Day Routine" (a flash card, the small-modal
// standard in design-system/modals.css). Names the day shown in the Daily
// Planner and saves all of its plans as a Day Routine. A name that already
// exists updates that routine.
// ============================================================================
import { formatHHMM } from "../../utils/timeFormat";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { PlanEntry } from "../../api/dailyPlanApi";
import { Icons } from "../../styles/iconLibrary";
import { capitalizeFirst } from "../../utils/textCase";
import { inkFor } from "../../utils/categoryInk";
import "./SaveRoutineModal.css";

interface Props {
    open: boolean;
    /** the day's plans, as they will be saved */
    plans: PlanEntry[];
    /** starts filled with the day's routine name, if it has one */
    defaultName: string;
    /** routine names that exist already (saving one of them updates it) */
    existingNames: string[];
    onClose: () => void;
    onSave: (name: string) => Promise<boolean>;
}

const SaveRoutineModal: React.FC<Props> = ({ open, plans, defaultName, existingNames, onClose, onSave }) => {
    const [name, setName] = useState(defaultName);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!open) return;
        setName(defaultName);
        setError(null);
        setSaving(false);
        window.setTimeout(() => inputRef.current?.select(), 0);
    }, [open, defaultName]);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            if (!saving) onClose();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [open, saving, onClose]);

    if (!open) return null;

    const trimmed = name.trim();
    const updates = existingNames.some((n) => n.toLowerCase() === trimmed.toLowerCase());
    const sorted = [...plans].sort((a, b) => a.startTime.localeCompare(b.startTime));

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!trimmed || saving) return;
        setSaving(true);
        setError(null);
        const ok = await onSave(trimmed);
        setSaving(false);
        if (ok) onClose();
        else setError("Couldn't save the routine. Try again.");
    };

    return createPortal(
        <div className="save-routine-overlay" onMouseDown={() => !saving && onClose()}>
            <form
                className="flash-card save-routine-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="save-routine-title"
                onMouseDown={(event) => event.stopPropagation()}
                onSubmit={submit}
            >
                <header className="flash-card-head">
                    <h3 id="save-routine-title" className="flash-card-title">
                        <Icons.ListPlus aria-hidden="true" />
                        <span>Save as Day Routine</span>
                    </h3>
                    <button type="button" className="btn btn--secondary btn--icon flash-card-close" onClick={onClose} aria-label="Close" data-tooltip="Close">
                        <Icons.Close />
                    </button>
                </header>

                <p className="save-routine-intro">
                    Saves all {plans.length} {plans.length === 1 ? "plan" : "plans"} of this day, with their times, to put on any day in one go.
                </p>

                <div className="field">
                    <label className="field-label" htmlFor="save-routine-name">Routine name *</label>
                    <div className={`field-control ${error ? "is-invalid" : ""}`}>
                        <input
                            ref={inputRef}
                            id="save-routine-name"
                            className="field-input"
                            value={name}
                            onChange={(event) => setName(capitalizeFirst(event.target.value))}
                            placeholder="e.g. Weekday routine"
                            maxLength={60}
                            autoCapitalize="sentences"
                        />
                    </div>
                </div>
                {(error || updates) && (
                    <p className={`save-routine-hint ${updates && !error ? "is-update" : ""}`}>
                        {error ?? "A routine with this name exists: saving updates it with this day."}
                    </p>
                )}

                {/* what will be saved */}
                <div className="save-routine-plans-head field-title">Plans</div>
                <ul className="save-routine-plans">
                    {sorted.map((plan, index) => (
                        <li key={plan._id ?? index}>
                            <i style={{ background: inkFor(plan.category) }} aria-hidden="true" />
                            <span className="save-routine-time">{formatHHMM(plan.startTime)}–{formatHHMM(plan.endTime)}</span>
                            <span className="save-routine-title">{plan.title}</span>
                        </li>
                    ))}
                </ul>

                <div className="flash-card-foot">
                    <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>
                        <span>Cancel</span>
                    </button>
                    <button type="submit" className="btn btn--primary" disabled={!trimmed || saving}>
                        <Icons.ListPlus aria-hidden="true" />
                        <span>{saving ? "Saving..." : updates ? "Update Routine" : "Save Routine"}</span>
                    </button>
                </div>
            </form>
        </div>,
        document.body
    );
};

export default SaveRoutineModal;
