// ============================================================================
// DailyPlanModal.tsx: the Daily Planner (big modal, spiral notebook page).
//   Plan Presets | the clock dial (centred) | the day's plans
// The two side columns are always the same width, so the dial stays in the
// middle under the date selector. "Add plan" and every preset open Add Plan
// (PlanEditor); a preset fills everything but the time.
// ============================================================================

import { formatHHMM, useTimeFormat } from "../../utils/timeFormat";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
    applyDayRoutine,
    deleteDayRoutine,
    deletePlan,
    deletePlanPreset,
    renameDay,
    getDayRoutines,
    getDayPlan,
    getPlanPresets,
    pinPlanPreset,
    saveDayRoutine,
    setPlanDone,
    toggleDayDone,
    type DayRoutine,
    type PlanEntry,
    type PlanPreset,
    canTickDay,
} from "../../api/dailyPlanApi";
import { localDateKey } from "../../utils/dateKeys";
import { Icons } from "../../styles/iconLibrary";
import DateSelector from "../common/dateSelector/DateSelector";
import DailyPlanPie, { DAY, formatLeft, minutesToHHMM, nowMinutes, toDialPlans } from "./DailyPlanPie";
import HistoryPlanList from "./HistoryPlanList";
import DayRoutineList from "./DayRoutineList";
import SaveRoutineModal from "./SaveRoutineModal";
import PlanDoneToggle from "./PlanDoneToggle";
import { Switch } from "../common/switch/Switch";
import { readableInk } from "../../utils/colorInk";
import { useAuthContext } from "../../context/AuthContext";
import "./PlanDoneToggle.css";
import PlanEditor from "./PlanEditor";

import "../dashboard/TodoFilterModal.css"; // the dashed option chips
import "./DailyPlanModal.css";

interface Props {
    open: boolean;
    date: string;
    onDateChange: (dateKey: string) => void;
    onClose: () => void;
    /** something changed on a day (refresh the dashboard preview) */
    onChanged: () => void;
}

const DailyPlanModal: React.FC<Props> = ({ open, date, onDateChange, onClose, onChanged }) => {
    const timeFormat = useTimeFormat(); // re-render when the Time Format setting changes
    const [plans, setPlans] = useState<PlanEntry[]>([]);
    const [planStatus, setPlanStatus] = useState<"loading" | "ready" | "error">("loading");
    const [presets, setPresets] = useState<PlanPreset[]>([]);
    const [presetStatus, setPresetStatus] = useState<"loading" | "ready" | "error">("loading");
    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const [now, setNow] = useState(nowMinutes);
    const [editor, setEditor] = useState<{ open: boolean; preset: PlanPreset | null; start?: string; end?: string; plan?: PlanEntry | null }>({ open: false, preset: null });
    const [reload, setReload] = useState(0);
    // the Plan Preset being dragged onto the dial (null when none)
    const [draggedPreset, setDraggedPreset] = useState<PlanPreset | null>(null);
    const [dayStatus, setDayStatus] = useState("pending");
    // the day's name: its Day Routine, or "Day Plan" when planned by hand
    const [dayRoutine, setDayRoutine] = useState<{ name: string | null; edited: boolean }>({ name: null, edited: false });
    // "save this day as a routine", right at the day's name
    const [namingDay, setNamingDay] = useState(false);
    // left column: Plan Presets | Day Routines
    const [leftTab, setLeftTab] = useState<"presets" | "routines">("presets");
    const [routines, setRoutines] = useState<DayRoutine[]>([]);
    const [routineStatus, setRoutineStatus] = useState<"loading" | "ready" | "error">("loading");
    const [routineBusy, setRoutineBusy] = useState(false);
    const [isMarkingDay, setIsMarkingDay] = useState(false);
    const { refreshUser } = useAuthContext();

    const todayKey = localDateKey();
    const isToday = date === todayKey;
    const isPastDay = date < todayKey;
    const canTick = canTickDay(date, todayKey); // today, or yesterday (grace)

    // the day's name, renamed in place (click it)
    const [renaming, setRenaming] = useState(false);
    const [renameValue, setRenameValue] = useState("");
    const renameInput = useRef<HTMLInputElement>(null);
    const startRename = () => {
        setRenameValue(dayRoutine.name ?? "");
        setRenaming(true);
        window.setTimeout(() => renameInput.current?.select(), 0);
    };
    const commitRename = async () => {
        if (!renaming) return;
        setRenaming(false);
        const name = renameValue.trim();
        if (name === (dayRoutine.name ?? "")) return;
        const before = dayRoutine;
        setDayRoutine({ name: name || null, edited: false });
        try {
            const saved = await renameDay(date, name);
            setDayRoutine({ name: saved, edited: false });
        } catch {
            setDayRoutine(before);
        }
    };
    // a plan clicked on the dial or in the list opens Edit Plan (not on past days)
    const openPlan = isPastDay ? undefined : (plan: PlanEntry) => plan._id && setEditor({ open: true, preset: null, plan });

    useEffect(() => {
        if (!open) return;
        const id = window.setInterval(() => setNow(nowMinutes()), 30_000);
        return () => window.clearInterval(id);
    }, [open]);

    // the day's plans
    useEffect(() => {
        if (!open) return;
        let alive = true;
        setPlanStatus("loading");
        getDayPlan(date)
            .then(({ plans: list, status, routineName, routineEdited }) => {
                if (!alive) return;
                setPlans(list);
                setDayStatus(status);
                setDayRoutine({ name: routineName, edited: routineEdited });
                setPlanStatus("ready");
            })
            .catch(() => alive && setPlanStatus("error"));
        return () => { alive = false; };
    }, [open, date, reload]);

    // the presets
    useEffect(() => {
        if (!open) return;
        let alive = true;
        getPlanPresets()
            .then((list) => {
                if (!alive) return;
                setPresets(list);
                setPresetStatus("ready");
            })
            .catch(() => alive && setPresetStatus("error"));
        return () => { alive = false; };
    }, [open, reload]);

    // the Day Routines
    useEffect(() => {
        if (!open) return;
        let alive = true;
        getDayRoutines()
            .then((list) => {
                if (!alive) return;
                setRoutines(list);
                setRoutineStatus("ready");
            })
            .catch(() => alive && setRoutineStatus("error"));
        return () => { alive = false; };
    }, [open, reload]);

    // Escape closes (Add Plan handles its own Escape first)
    useEffect(() => {
        if (!open || editor.open || namingDay) return;
        const onKey = (event: KeyboardEvent) => {
            // the calendar (opened from the date selector) closes first
            if (event.key === "Escape" && !document.querySelector(".calendar-overlay")) onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, editor.open, namingDay, onClose]);

    const dial = useMemo(() => toDialPlans(plans), [plans]);
    const clock = isToday ? now : isPastDay ? 2 * DAY : -1;
    const current = isToday ? dial.find((p) => now >= p.start && now < p.end) : undefined;

    const changed = useCallback(() => {
        setReload((n) => n + 1);
        onChanged();
    }, [onChanged]);

    const removePlan = async (plan: PlanEntry) => {
        if (!plan._id) return;
        setPlans((list) => list.filter((p) => p._id !== plan._id));
        try {
            await deletePlan(date, plan._id);
        } finally {
            changed();
        }
    };

    // tick a plan off (or back on): manual, optimistic
    const toggleDone = async (plan: PlanEntry) => {
        if (!plan._id || !canTick) return; // today's and yesterday's plans
        const next = !plan.isDone;
        setPlans((list) => list.map((p) => (p._id === plan._id ? { ...p, isDone: next } : p)));
        try {
            await setPlanDone(date, plan._id, next);
            await refreshUser(); // 80% ticked counts the day: the streak may move
            onChanged();
        } catch {
            setPlans((list) => list.map((p) => (p._id === plan._id ? { ...p, isDone: !next } : p)));
        }
    };

    // the whole day done (today only): feeds the streak
    const toggleDay = async () => {
        if (isMarkingDay) return;
        setIsMarkingDay(true);
        try {
            const result = await toggleDayDone(date);
            setDayStatus(result.status ?? (dayStatus === "completed" ? "pending" : "completed"));
            await refreshUser();
            onChanged();
        } catch {
            /* stays as it was */
        } finally {
            setIsMarkingDay(false);
        }
    };

    // put a routine on the day shown (each plan gets its To-Do task)
    const applyRoutine = async (routine: DayRoutine, mode: "add" | "replace") => {
        setRoutineBusy(true);
        try {
            await applyDayRoutine(routine._id, date, mode);
            changed();
        } finally {
            setRoutineBusy(false);
        }
    };

    const removeRoutine = async (routine: DayRoutine) => {
        setRoutines((list) => list.filter((r) => r._id !== routine._id));
        try {
            await deleteDayRoutine(routine._id);
        } catch {
            setReload((n) => n + 1);
        }
    };

    const startNamingDay = () => setNamingDay(true);

    const saveDayAsRoutine = async (name: string) => {
        const ok = await saveRoutine(name);
        if (ok) setDayRoutine({ name, edited: false });
        return ok;
    };

    const saveRoutine = async (name: string) => {
        setRoutineBusy(true);
        try {
            await saveDayRoutine(name, date);
            setReload((n) => n + 1);
            return true;
        } catch {
            return false;
        } finally {
            setRoutineBusy(false);
        }
    };

    const togglePin = async (preset: PlanPreset) => {
        setPresets((list) => list.map((p) => (p._id === preset._id ? { ...p, isFavorite: !p.isFavorite } : p)));
        try {
            await pinPlanPreset(preset._id, !preset.isFavorite);
        } catch {
            setReload((n) => n + 1);
        }
    };

    const removePreset = async (preset: PlanPreset) => {
        setPresets((list) => list.filter((p) => p._id !== preset._id));
        try {
            await deletePlanPreset(preset._id);
        } catch {
            setReload((n) => n + 1);
        }
    };

    if (!open) return null;

    // the left column's title is two tabs
    const leftTabs = (
        <div className="planner-col-title planner-tabs" role="tablist" aria-label="Plan Presets or Day Routines">
            {(["presets", "routines"] as const).map((tab) => (
                <button
                    type="button"
                    key={tab}
                    role="tab"
                    aria-selected={leftTab === tab}
                    className={`planner-tab ${leftTab === tab ? "is-on" : ""}`}
                    onClick={() => setLeftTab(tab)}
                >
                    <span>{tab === "presets" ? "Plan Presets" : "Day Routines"}</span>
                </button>
            ))}
        </div>
    );

    const dayLabel = isToday ? "Today's plans" : isPastDay ? "Plans that day" : "Plans for the day";

    return createPortal(
        <>
            <div className="planner-overlay" onMouseDown={onClose}>
                <div
                    className="spiral-page ruled-paper rule-scope planner-page"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="planner-title"
                    style={{ "--spiral-rows": 20 } as React.CSSProperties}
                    onMouseDown={(event) => event.stopPropagation()}
                >
                    <header className="spiral-page-head planner-head">
                        <h3 id="planner-title" className="spiral-page-title">
                            <Icons.Planner aria-hidden="true" />
                            <span>Daily Planner</span>
                        </h3>
                        <DateSelector value={date} onChange={onDateChange} label="Daily Planner date" className="planner-date" showToday={false} />
                        <div className="planner-head-actions">
                            {!isToday && (
                                <button type="button" className="btn btn--ghost" onClick={() => onDateChange(todayKey)} data-tooltip="Back to today">
                                    <span>Today</span>
                                </button>
                            )}
                            <button
                                type="button"
                                className="btn btn--secondary btn--icon spiral-page-close"
                                onClick={onClose}
                                aria-label="Close"
                                data-tooltip="Close"
                            >
                                <Icons.Close />
                            </button>
                        </div>
                    </header>

                    <div className="planner-body">
                        {leftTab === "presets" ? (
                            <HistoryPlanList
                                presets={presets}
                                status={presetStatus}
                                onUse={(preset) => setEditor({ open: true, preset })}
                                onPin={togglePin}
                                onDelete={removePreset}
                                header={leftTabs}
                                onDragPreset={isPastDay ? undefined : setDraggedPreset}
                            />
                        ) : (
                            <section className="planner-col planner-presets planner-routines" aria-label="Day Routines">
                                {leftTabs}
                                <DayRoutineList
                                    routines={routines}
                                    status={routineStatus}
                                    dayPlanCount={plans.length}
                                    busy={routineBusy}
                                    onApply={applyRoutine}
                                    onDelete={removeRoutine}
                                    onSave={saveRoutine}
                                />
                            </section>
                        )}

                        <section className="planner-col planner-centre" aria-label="The day on a clock">
                            {/* the day's name: its routine, or "Day Plan" */}
                            {renaming ? (
                                <form
                                    className="planner-day-name is-editing"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        commitRename();
                                    }}
                                >
                                    <input
                                        ref={renameInput}
                                        className="planner-day-name-input"
                                        value={renameValue}
                                        maxLength={60}
                                        placeholder="Day Plan"
                                        aria-label="Name of this day"
                                        onChange={(event) => setRenameValue(event.target.value)}
                                        onBlur={commitRename}
                                        onKeyDown={(event) => {
                                            if (event.key === "Escape") {
                                                event.stopPropagation(); // closes the edit, not the planner
                                                setRenaming(false);
                                            }
                                        }}
                                    />
                                    <Icons.Edit className="planner-day-name-icon" aria-hidden="true" />
                                </form>
                            ) : (
                                <button
                                    type="button"
                                    className="planner-day-name"
                                    onClick={startRename}
                                    disabled={isPastDay}
                                    aria-label={`Rename this day (${dayRoutine.name ?? "Day Plan"})`}
                                >
                                    <span>{dayRoutine.name ?? "Day Plan"}</span>
                                    {!isPastDay && <Icons.Edit className="planner-day-name-icon" aria-hidden="true" />}
                                </button>
                            )}

                            {/* the plan on now, above the dial (today only) */}
                            <p className="planner-now" aria-live="polite">
                                {current ? (
                                    <>
                                        <span className="planner-now-dot" style={{ background: current.mark }} aria-hidden="true" />
                                        <span className="planner-now-text">
                                            <b>{current.plan.title}</b> · {formatLeft(current.end - now)} left
                                        </span>
                                    </>
                                ) : isToday ? (
                                    <span className="planner-now-text">Nothing on right now</span>
                                ) : null}
                            </p>
                            <DailyPlanPie
                                dial={dial}
                                isToday={isToday}
                                now={now}
                                clock={clock}
                                current={current}
                                hoveredId={hoveredId}
                                onHover={setHoveredId}
                                shownKey={date}
                                className="planner-dial"
                                onOpenPlan={openPlan}
                                dragLength={draggedPreset?.duration ?? null}
                                onDropAt={(start) => {
                                    const preset = draggedPreset;
                                    setDraggedPreset(null);
                                    if (!preset) return;
                                    // Add Plan opens filled from the preset, at the dropped time
                                    setEditor({
                                        open: true,
                                        preset,
                                        start: minutesToHHMM(start),
                                        end: minutesToHHMM((start + preset.duration) % DAY || DAY),
                                    });
                                }}
                                onPickTime={
                                    isPastDay
                                        ? undefined
                                        : (start, end) => setEditor({ open: true, preset: null, start: minutesToHHMM(start), end: minutesToHHMM(end) })
                                }
                            />
                            <div className="planner-centre-actions">
                                <div className="planner-centre-buttons">
                                    <button type="button" className="btn btn--success" onClick={() => setEditor({ open: true, preset: null })}>
                                        <Icons.Add aria-hidden="true" />
                                        <span>Add Plan</span>
                                    </button>
                                    {/* the whole day, saved as a Day Routine (names it at the day's name line) */}
                                    <button
                                        type="button"
                                        className="btn btn--primary"
                                        onClick={startNamingDay}
                                        disabled={plans.length === 0 || namingDay}
                                        data-tooltip={plans.length === 0 ? "Plan the day first" : "Save this whole day as a Day Routine"}
                                    >
                                        <Icons.ListPlus aria-hidden="true" />
                                        <span>Save as Routine</span>
                                    </button>
                                </div>
                                {isToday && (
                                    // the whole day done: the standard switch (feeds the streak)
                                    <span className="planner-day-switch">
                                        <span className="field-title">Day</span>
                                        <Switch
                                            checked={dayStatus === "completed"}
                                            onToggle={toggleDay}
                                            disabled={isMarkingDay || plans.length === 0}
                                            disabledReason={plans.length === 0 ? "Plan the day first." : "Saving…"}
                                            onLabel="Done"
                                            offLabel="Ongoing"
                                            ariaLabel="Today done (counts toward your streak)"
                                        />
                                    </span>
                                )}
                            </div>
                        </section>

                        <section className="planner-col planner-day" aria-labelledby="planner-day-title">
                            <h4 id="planner-day-title" className="planner-col-title">
                                <span>{dayLabel}</span>
                                {dial.length > 0 && <small>{dial.length} · {formatLeft(dial.reduce((n, p) => n + (p.end - p.start), 0))}</small>}
                            </h4>
                            <ul className={`planner-rows planner-plan-list${timeFormat === "12h" ? " is-12h" : ""}`}>
                                {planStatus === "loading" && plans.length === 0 && <li className="planner-note">Opening the day…</li>}
                                {planStatus === "error" && <li className="planner-note">Couldn't load this day.</li>}
                                {planStatus === "ready" && dial.length === 0 && (
                                    <li className="planner-note">{isPastDay ? "Nothing was planned that day." : "Nothing planned yet: pick a preset or add a plan."}</li>
                                )}
                                {dial.map((p) => {
                                    const isNow = p === current;
                                    return (
                                        <li
                                            key={p.id}
                                            className={`planner-plan ${isNow ? "is-now" : ""} ${p.end <= clock ? "is-past" : ""} ${p.plan.isDone ? "is-done" : ""} ${hoveredId === p.id ? "is-hovered" : ""}`}
                                            onMouseEnter={() => setHoveredId(p.id)}
                                            onMouseLeave={() => setHoveredId(null)}
                                            onClick={(event) => {
                                                // the tick and the delete button keep their own jobs
                                                if ((event.target as HTMLElement).closest("button, input, label")) return;
                                                openPlan?.(p.plan);
                                            }}
                                            style={{
                                                "--row-color": /^#f{3}(f{3})?$/i.test(p.plan.containerColor || "") || !p.plan.containerColor
                                                    ? `color-mix(in srgb, ${p.ink} 18%, transparent)`
                                                    : p.plan.containerColor,
                                                // writing on that fill: paper-white on dark colours
                                                "--row-text": readableInk(p.plan.containerColor || "#ffffff"),
                                            } as React.CSSProperties}
                                        >
                                            <PlanDoneToggle
                                                done={Boolean(p.plan.isDone)}
                                                ink={p.mark}
                                                title={p.plan.title}
                                                onToggle={() => toggleDone(p.plan)}
                                    locked={!canTick}
                                    lockedReason={isPastDay ? "Only today's and yesterday's plans can be changed" : "Only today's plans can be ticked off"}
                                                disabled={!p.plan._id}
                                            />
                                            <span className="planner-plan-time">
                                                {/* the user's Time Format; 12-hour gets a wider column (is-12h) */}
                                                {formatHHMM(p.plan.startTime)}–{formatHHMM(p.plan.endTime)}
                                            </span>
                                            <span className="planner-plan-title"><span>{p.plan.title}</span></span>
                                            {p.plan._id && (
                                                <button
                                                    type="button"
                                                    className="planner-icon-btn planner-icon-btn--danger"
                                                    onClick={() => removePlan(p.plan)}
                                                    aria-label={`Delete ${p.plan.title}`}
                                                    data-tooltip="Delete plan"
                                                >
                                                    <Icons.Delete aria-hidden="true" />
                                                </button>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    </div>
                </div>
            </div>

            <SaveRoutineModal
                open={namingDay}
                plans={plans}
                defaultName={dayRoutine.name ?? ""}
                existingNames={routines.map((r) => r.name)}
                onClose={() => setNamingDay(false)}
                onSave={saveDayAsRoutine}
            />

            <PlanEditor
                open={editor.open}
                date={date}
                preset={editor.preset}
                startTime={editor.start}
                endTime={editor.end}
                plan={editor.plan ?? null}
                onClose={() => setEditor({ open: false, preset: null })}
                onSaved={changed}
            />
        </>,
        document.body
    );
};

export default DailyPlanModal;
