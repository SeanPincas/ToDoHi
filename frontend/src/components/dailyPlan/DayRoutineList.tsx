// ============================================================================
// DayRoutineList.tsx: the Day Routines tab of the Daily Planner's left column.
// A routine is a whole day saved under a name. "Use" puts it on the day shown:
// straight away on an empty day, otherwise it asks: add around the plans
// already there, or replace the day. Every plan it adds gets its To-Do task
// (today's right away, a later day's on that day).
// ============================================================================
import { formatHHMM } from "../../utils/timeFormat";
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import type { DayRoutine } from "../../api/dailyPlanApi";
import { Icons } from "../../styles/iconLibrary";
import { capitalizeFirst } from "../../utils/textCase";

interface Props {
    routines: DayRoutine[];
    status: "loading" | "ready" | "error";
    /** plans already on the day shown (decides whether "Use" asks) */
    dayPlanCount: number;
    busy: boolean;
    onApply: (routine: DayRoutine, mode: "add" | "replace") => void;
    onDelete: (routine: DayRoutine) => void;
    onSave: (name: string) => Promise<boolean>;
}

const span = (routine: DayRoutine) => {
    if (!routine.plans.length) return "no plans";
    const first = routine.plans[0].startTime;
    const last = routine.plans[routine.plans.length - 1].endTime;
    return `${routine.plans.length} plans · ${formatHHMM(first)}–${formatHHMM(last)}`;
};

const DayRoutineList: React.FC<Props> = ({ routines, status, dayPlanCount, busy, onApply, onDelete, onSave }) => {
    const [asking, setAsking] = useState<string | null>(null);
    const [name, setName] = useState("");

    const use = (routine: DayRoutine) => {
        if (dayPlanCount === 0) onApply(routine, "add");
        else setAsking(routine._id);
    };
    const askingRoutine = routines.find((r) => r._id === asking) ?? null;
    const choose = (mode: "add" | "replace") => {
        if (!askingRoutine) return;
        setAsking(null);
        onApply(askingRoutine, mode);
    };

    // Escape closes the ask (not the planner)
    useEffect(() => {
        if (!asking) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            setAsking(null);
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [asking]);

    const save = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!name.trim()) return;
        if (await onSave(name.trim())) setName("");
    };

    return (
        <>
            <ul className="planner-rows planner-routine-list">
                {status === "loading" && routines.length === 0 && <li className="planner-note">Opening routines…</li>}
                {status === "error" && <li className="planner-note">Couldn't load the routines.</li>}
                {status === "ready" && routines.length === 0 && (
                    <li className="planner-note">Save a day below to fill a whole schedule in one go.</li>
                )}
                {routines.map((routine) => (
                    <li key={routine._id} className="planner-routine">
                        <div className="planner-routine-main">
                            <span className="planner-routine-text">
                                <b>{routine.name}</b>
                                <small>{span(routine)}</small>
                            </span>
                            <button
                                type="button"
                                className="btn btn--success planner-routine-use"
                                onClick={() => use(routine)}
                                disabled={busy || routine.plans.length === 0}
                                data-tooltip="Put this routine on the day"
                            >
                                <Icons.Add aria-hidden="true" />
                                <span>Use</span>
                            </button>
                            <button
                                type="button"
                                className="planner-icon-btn planner-icon-btn--danger"
                                onClick={() => onDelete(routine)}
                                aria-label={`Delete routine ${routine.name}`}
                                data-tooltip="Delete routine"
                            >
                                <Icons.Delete aria-hidden="true" />
                            </button>
                        </div>
                    </li>
                ))}
            </ul>

            {/* save the day shown as a routine */}
            <form className="planner-routine-save" onSubmit={save}>
                <div className="field-control">
                    <input
                        className="field-input"
                        value={name}
                        onChange={(event) => setName(capitalizeFirst(event.target.value))}
                        placeholder={dayPlanCount ? "Name this day's routine" : "Plan a day first, then save it"}
                        maxLength={60}
                        autoCapitalize="sentences"
                        disabled={dayPlanCount === 0}
                        aria-label="Routine name"
                    />
                </div>
                <button
                    type="submit"
                    className="btn btn--secondary"
                    disabled={!name.trim() || dayPlanCount === 0 || busy}
                    data-tooltip="Save this day's plans as a routine (same name updates it)"
                >
                    <Icons.Confirm aria-hidden="true" />
                    <span>Save</span>
                </button>
            </form>
            {/* the day has plans already: a small card asks how the routine goes on */}
            {askingRoutine &&
                createPortal(
                    <div className="routine-ask-overlay" onMouseDown={() => setAsking(null)}>
                        <div
                            className="flash-card flash-card--ruled routine-ask-card"
                            role="alertdialog"
                            aria-modal="true"
                            aria-labelledby="routine-ask-title"
                            onMouseDown={(event) => event.stopPropagation()}
                        >
                            <header className="flash-card-head">
                                <h3 id="routine-ask-title" className="flash-card-title">
                                    <Icons.ListPlus aria-hidden="true" />
                                    <span>Use “{askingRoutine.name}”?</span>
                                </h3>
                                <button
                                    type="button"
                                    className="btn btn--secondary btn--icon flash-card-close"
                                    onClick={() => setAsking(null)}
                                    aria-label="Cancel"
                                    data-tooltip="Cancel"
                                >
                                    <Icons.Close />
                                </button>
                            </header>

                            <p className="routine-ask-intro">
                                This day already has <b>{dayPlanCount} {dayPlanCount === 1 ? "plan" : "plans"}</b>. The routine adds{" "}
                                <b>{span(askingRoutine)}</b>.
                            </p>

                            <div className="routine-ask-choices">
                                <button type="button" className="routine-ask-choice" onClick={() => choose("add")} disabled={busy}>
                                    <b>
                                        <span className="routine-ask-badge">A</span>Add around them
                                    </b>
                                    <small>Your plans stay. Where times overlap, the routine's plan takes that time.</small>
                                </button>
                                <button type="button" className="routine-ask-choice routine-ask-choice--danger" onClick={() => choose("replace")} disabled={busy}>
                                    <b>
                                        <span className="routine-ask-badge">B</span>Replace the day
                                    </b>
                                    <small>
                                        The {dayPlanCount} {dayPlanCount === 1 ? "plan" : "plans"} (and {dayPlanCount === 1 ? "its task" : "their tasks"}) are removed first.
                                    </small>
                                </button>
                            </div>

                            <div className="flash-card-foot">
                                <button type="button" className="btn btn--ghost" onClick={() => setAsking(null)}>
                                    <span>Cancel</span>
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
};

export default DayRoutineList;
