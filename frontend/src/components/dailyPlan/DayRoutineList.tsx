// ============================================================================
// DayRoutineList.tsx: the Day Routines tab of the Daily Planner's left column.
// A routine is a whole day saved under a name. "Use" puts it on the day shown:
// straight away on an empty day, otherwise it asks: add around the plans
// already there, or replace the day. Every plan it adds gets its To-Do task
// (today's right away, a later day's on that day).
// ============================================================================
import React, { useState } from "react";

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
    return `${routine.plans.length} plans · ${first}–${last}`;
};

const DayRoutineList: React.FC<Props> = ({ routines, status, dayPlanCount, busy, onApply, onDelete, onSave }) => {
    const [asking, setAsking] = useState<string | null>(null);
    const [name, setName] = useState("");

    const use = (routine: DayRoutine) => {
        if (dayPlanCount === 0) onApply(routine, "add");
        else setAsking(asking === routine._id ? null : routine._id);
    };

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
                    <li key={routine._id} className={`planner-routine ${asking === routine._id ? "is-asking" : ""}`}>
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
                        {asking === routine._id && (
                            <div className="planner-routine-ask" role="group" aria-label="This day already has plans">
                                <small>This day has {dayPlanCount} {dayPlanCount === 1 ? "plan" : "plans"}:</small>
                                <button
                                    type="button"
                                    className="todo-filter-chip"
                                    onClick={() => { setAsking(null); onApply(routine, "add"); }}
                                    data-tooltip="Keep them; overlapping times are trimmed or replaced"
                                >
                                    Add around them
                                </button>
                                <button
                                    type="button"
                                    className="todo-filter-chip planner-chip--danger"
                                    onClick={() => { setAsking(null); onApply(routine, "replace"); }}
                                    data-tooltip="Clear the day (and its tasks) first"
                                >
                                    Replace the day
                                </button>
                            </div>
                        )}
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
        </>
    );
};

export default DayRoutineList;
