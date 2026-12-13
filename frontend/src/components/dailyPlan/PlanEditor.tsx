// ============================================================================
// PlanEditor.tsx: the Add Plan modal (spiral notebook page, like Create Task)
// Opened empty from "Add plan", or from a Plan Preset: then everything but
// the time is filled in, and picking a start fills the end from the preset's
// usual length. Warns before a new plan overlaps (and replaces) others.
// ============================================================================

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import {
    addMinutes,
    createPlan,
    getDailyPlan,
    timeToMinutes,
    type PlanEntry,
    type PlanPreset,
    editPlan,
    savePlanPreset,
    deletePlan,
} from "../../api/dailyPlanApi";
import { localDateKey } from "../../utils/dateKeys";
import {
    TASK_CATEGORIES,
    CATEGORY_LABELS,
    TASK_COLOR_OPTIONS,
    TASK_CATEGORY_ICON_MAP,
    type TaskCategory,
} from "../../utils/taskUtils";
import { capitalizeFirst } from "../../utils/textCase";
import { Icons } from "../../styles/iconLibrary";
import { PEN_CIRCLE, PEN_ZIGZAGS } from "../common/penSwatch/PenSwatch";
import { formatLeft } from "./DailyPlanPie";
import CalendarModal from "../common/dateSelector/CalendarModal";
import TimeWheelModal from "../common/dateSelector/TimeWheelModal";

import "../todo/AddTaskModal.css";
import "./PlanEditor.css";
import { apiErrorMessage } from "../../utils/apiError";

// Category menu in A-Z order by label, with "Others" always last.
const CATEGORIES_AZ: TaskCategory[] = [...TASK_CATEGORIES].sort((a, b) => {
    if (a === "others") return 1;
    if (b === "others") return -1;
    return CATEGORY_LABELS[a].localeCompare(CATEGORY_LABELS[b]);
});

const isCategory = (value: string): value is TaskCategory => (TASK_CATEGORIES as readonly string[]).includes(value);

/** [start, end) in minutes, end past 1440 when it runs over midnight. */
const span = (start: string, end: string) => {
    const s = timeToMinutes(start);
    let e = timeToMinutes(end);
    if (e <= s) e += 1440;
    return [s, e] as const;
};

const overlaps = (a: readonly [number, number], b: readonly [number, number]) =>
    // compare on the same day and shifted a day, for plans crossing midnight
    [0, 1440, -1440].some((shift) => a[0] < b[1] + shift && b[0] + shift < a[1]);

/** "HH:mm" of a minute (wraps past midnight) */
const hhmm = (min: number) => {
    const m = ((min % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** the part of `a` that `b` covers (b shifted a day either way), or null */
const intersect = (a: readonly [number, number], b: readonly [number, number]) => {
    for (const shift of [0, 1440, -1440]) {
        const s = Math.max(a[0], b[0] + shift);
        const e = Math.min(a[1], b[1] + shift);
        if (s < e) return [s, e] as const;
    }
    return null;
};

/** free stretches of `range` once `busy` is taken out (each at least 5 min) */
const freeParts = (range: readonly [number, number], busy: (readonly [number, number])[]) => {
    let free: [number, number][] = [[range[0], range[1]]];
    for (const b of busy) {
        for (const shift of [0, 1440, -1440]) {
            const [bs, be] = [b[0] + shift, b[1] + shift];
            free = free.flatMap(([fs, fe]) => {
                if (be <= fs || bs >= fe) return [[fs, fe]];
                const parts: [number, number][] = [];
                if (bs > fs) parts.push([fs, bs]);
                if (be < fe) parts.push([be, fe]);
                return parts;
            });
        }
    }
    return free.filter(([fs, fe]) => fe - fs >= 5);
};

/** `b` moved a day either way so it lines up with `a` (when they overlap) */
const alignTo = (a: readonly [number, number], b: readonly [number, number]) => {
    for (const shift of [0, 1440, -1440]) {
        if (a[0] < b[1] + shift && b[0] + shift < a[1]) return [b[0] + shift, b[1] + shift] as const;
    }
    return b;
};

type Seg = { s: number; e: number; ghost?: boolean };
interface TimelineRow {
    key: string;
    name: string;
    /** "new": the plan being added (green); "old": a plan already there (blue) */
    role: "new" | "old";
    /** the plan's own colour, a dot in its bar */
    dot: string;
    segs: Seg[];
    removed?: boolean;
}

/**
 * The conflict picture: one row per plan, the new plan on top, red lines where
 * the overlap starts and ends. Ghost parts (dashed, faded) are time a plan
 * loses with that choice.
 */
function ConflictTimeline({ rows, lo, hi, bands, axis = false }: { rows: TimelineRow[]; lo: number; hi: number; bands: (readonly [number, number])[]; axis?: boolean }) {
    const at = (m: number) => `${((m - lo) / (hi - lo)) * 100}%`;
    const cuts = [...new Set(bands.flat())];
    const ticks: number[] = [];
    const step = hi - lo > 360 ? 180 : hi - lo > 180 ? 120 : 60;
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
    return (
        <span className="plan-conflict-timeline">
            <span className="plan-conflict-rows">
                {rows.map((row) => (
                    <span key={row.key} className="plan-conflict-row">
                        {row.segs.map((seg, i) => {
                            const label = `${row.name} ${hhmm(seg.s)}–${hhmm(seg.e)}`;
                            return (
                                <span
                                    key={i}
                                    className={`plan-conflict-bar plan-conflict-bar--${row.role}${seg.ghost ? " is-ghost" : ""}`}
                                    style={{ left: at(seg.s), width: `calc(${at(seg.e)} - ${at(seg.s)})` }}
                                    data-tooltip={seg.ghost ? `${label}: ${row.removed ? "removed" : "given up"}` : label}
                                >
                                    {!seg.ghost && (
                                        <>
                                            <i className="plan-conflict-bar-dot" style={{ background: row.dot }} aria-hidden="true" />
                                            <span className="plan-conflict-bar-text">{label}</span>
                                        </>
                                    )}
                                </span>
                            );
                        })}
                    </span>
                ))}
                {bands.map(([bs, be]) => (
                    <span key={`${bs}-${be}`} className="plan-conflict-band" style={{ left: at(bs), width: `calc(${at(be)} - ${at(bs)})` }} aria-hidden="true" />
                ))}
                {cuts.map((c) => (
                    <span key={c} className="plan-conflict-cut" style={{ left: at(c) }} aria-hidden="true" />
                ))}
            </span>
            {axis && (
                <span className="plan-conflict-axis" aria-hidden="true">
                    {ticks.map((t) => (
                        <span key={t} style={{ left: at(t) }}>{hhmm(t)}</span>
                    ))}
                </span>
            )}
        </span>
    );
}

interface Props {
    open: boolean;
    /** the day it goes on (YYYY-MM-DD) */
    date: string;
    /** fill the form from this preset (everything but the time) */
    preset?: PlanPreset | null;
    /** times picked on the dial ("HH:mm"); still editable */
    startTime?: string;
    endTime?: string;
    /** edit this plan (of `date`) instead of adding one: the form starts filled from it */
    plan?: PlanEntry | null;
    onClose: () => void;
    /** after it was added (refresh the day and the presets) */
    onSaved: () => void;
}

const PlanEditor: React.FC<Props> = ({ open, date, preset, startTime: pickedStart, endTime: pickedEnd, plan: editing = null, onClose, onSaved }) => {
    const isEdit = Boolean(editing?._id);
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [category, setCategory] = useState<TaskCategory>("others");
    const [containerColor, setContainerColor] = useState("#ffffff");
    const [planDate, setPlanDate] = useState(date);
    const [startTime, setStartTime] = useState("");
    const [endTime, setEndTime] = useState("");
    const [endTouched, setEndTouched] = useState(false);
    const [saveAsPreset, setSaveAsPreset] = useState(true);
    const [fromPreset, setFromPreset] = useState<PlanPreset | null>(null);

    const [dayPlans, setDayPlans] = useState<PlanEntry[]>([]);
    const [isCatOpen, setIsCatOpen] = useState(false);
    const [isCalendarOpen, setIsCalendarOpen] = useState(false);
    const [timeWheel, setTimeWheel] = useState<"start" | "end" | null>(null);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    // the time overlaps other plans: the warning asks who keeps it
    const [conflictOpen, setConflictOpen] = useState(false);

    // fill the form each time it opens (from the preset, if any)
    useEffect(() => {
        if (!open) return;
        const from = editing ?? preset; // editing: the plan itself fills the form
        setTitle(from?.title ?? "");
        setDescription(from?.description ?? "");
        setCategory(from && isCategory(from.category) ? from.category : "others");
        setContainerColor(from?.containerColor ?? "#ffffff");
        setPlanDate(date);
        setStartTime(editing?.startTime ?? pickedStart ?? "");
        setEndTime(editing?.endTime ?? pickedEnd ?? "");
        setEndTouched(Boolean(editing || pickedEnd)); // a set end stays put when the start moves
        setSaveAsPreset(!editing); // editing: only when asked
        setFromPreset(editing ? null : preset ?? null);
        setIsCatOpen(false);
        setIsCalendarOpen(false);
        setTimeWheel(null);
        setErrorMsg(null);
    }, [open, preset, editing, date, pickedStart, pickedEnd]);

    // the chosen day's plans, to warn about overlaps
    useEffect(() => {
        if (!open || !planDate) return;
        let alive = true;
        getDailyPlan(planDate)
            .then((list) => alive && setDayPlans(editing && planDate === date ? list.filter((p) => String(p._id) !== String(editing._id)) : list))
            .catch(() => alive && setDayPlans([]));
        return () => { alive = false; };
    }, [open, planDate, editing, date]);

    // Escape closes the category menu first, then the modal
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || isCalendarOpen || timeWheel) return; // a picker closes itself first
            if (conflictOpen) {
                event.stopPropagation();
                setConflictOpen(false);
                return;
            }
            event.stopPropagation();
            if (isCatOpen) setIsCatOpen(false);
            else if (!loading) onClose();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [open, isCatOpen, isCalendarOpen, timeWheel, conflictOpen, loading, onClose]);

    const usualLength = fromPreset?.duration;

    const clashes = useMemo(() => {
        if (!startTime || !endTime || startTime === endTime) return [];
        const mine = span(startTime, endTime);
        return dayPlans.filter((plan) => overlaps(mine, span(plan.startTime, plan.endTime)));
    }, [startTime, endTime, dayPlans]);

    if (!open) return null;

    const onStart = (value: string) => {
        setStartTime(value);
        if (errorMsg) setErrorMsg(null);
        // the end follows the start by the usual length, until set by hand
        if (value && !endTouched) setEndTime(addMinutes(value, usualLength ?? 60));
    };

    const clearPreset = () => {
        setFromPreset(null);
        setTitle("");
        setDescription("");
        setCategory("others");
        setContainerColor("#ffffff");
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!title.trim()) return setErrorMsg("A plan needs a title.");
        if (!startTime || !endTime) return setErrorMsg("Pick a start and an end time.");
        if (startTime === endTime) return setErrorMsg("The end time must differ from the start.");

        // overlaps other plans: ask who keeps that time before saving
        if (clashes.length) {
            setConflictOpen(true);
            return;
        }
        await save(startTime, endTime);
    };

    const save = async (start: string, end: string) => {
        setLoading(true);
        setErrorMsg(null);
        try {
            const fields = { title: title.trim(), description: description.trim(), startTime: start, endTime: end, category, containerColor };
            if (editing?._id && planDate === date) {
                await editPlan(date, editing._id, fields);
                if (saveAsPreset) await savePlanPreset({ ...fields, duration: (timeToMinutes(end) - timeToMinutes(start) + 1440) % 1440 || 1440 });
            } else if (editing?._id) {
                // moved to another day: added there, then taken off this one
                await createPlan({ date: planDate, ...fields, saveAsPreset });
                await deletePlan(date, editing._id);
            } else {
                await createPlan({ date: planDate, ...fields, saveAsPreset });
            }
            setConflictOpen(false);
            onSaved();
            onClose();
        } catch (err) {
            console.error(`[PlanEditor] Failed ${isEdit ? "saving" : "adding"} the plan:`, err);
            setConflictOpen(false);
            setErrorMsg(apiErrorMessage(err, isEdit ? "Couldn't save the plan." : "Couldn't add the plan."));
        }
        setLoading(false);
    };

    // ---- the conflict warning's numbers ----
    const mine = startTime && endTime && startTime !== endTime ? span(startTime, endTime) : null;
    const conflictRows = mine
        ? clashes.map((plan) => {
              const theirs = alignTo(mine, span(plan.startTime, plan.endTime));
              const part = intersect(mine, theirs);
              const wholeGone = part ? part[0] <= theirs[0] && part[1] >= theirs[1] : false;
              return { plan, theirs, part, wholeGone };
          })
        : [];
    const fitted = mine ? freeParts(mine, dayPlans.map((p) => span(p.startTime, p.endTime))) : [];
    // keep existing plans: the new plan takes the free stretch at its start, else the first one
    const fit = fitted.find(([fs]) => fs === mine?.[0]) ?? fitted[0] ?? null;

    // ---- the conflict pictures: now, "give it to the new plan", "keep existing" ----
    const newName = title.trim() || "New plan";
    const newRow = (segs: Seg[]): TimelineRow => ({ key: "new", name: newName, role: "new", dot: containerColor, segs });
    const oldRow = (plan: PlanEntry, segs: Seg[], removed = false): TimelineRow => ({
        key: plan._id ?? plan.startTime,
        name: plan.title,
        role: "old",
        dot: plan.containerColor || "#ffffff",
        segs,
        removed,
    });
    const view = mine
        ? (() => {
              const all = [mine[0], mine[1], ...conflictRows.flatMap((r) => [r.theirs[0], r.theirs[1]])];
              const lo = Math.floor((Math.min(...all) - 15) / 15) * 15;
              const hi = Math.ceil((Math.max(...all) + 15) / 15) * 15;
              const bands = conflictRows.flatMap((r) => (r.part ? [r.part] : []));

              const now = [newRow([{ s: mine[0], e: mine[1] }]), ...conflictRows.map((r) => oldRow(r.plan, [{ s: r.theirs[0], e: r.theirs[1] }]))];

              // give the time to the new plan (as the server trims: utils/helpers.js overwriteExistingPlans)
              const giveNotes: string[] = [];
              const give = [
                  newRow([{ s: mine[0], e: mine[1] }]),
                  ...conflictRows.map(({ plan, theirs: [ps, pe] }) => {
                      const [ns, ne] = mine;
                      if (ns <= ps && ne >= pe) {
                          giveNotes.push(`${plan.title} is removed (with its task).`);
                          return oldRow(plan, [{ s: ps, e: pe, ghost: true }], true);
                      }
                      if (ns <= ps) {
                          giveNotes.push(`${plan.title} becomes ${hhmm(ne)}–${hhmm(pe)}.`);
                          return oldRow(plan, [{ s: ps, e: ne, ghost: true }, { s: ne, e: pe }]);
                      }
                      if (ne >= pe) {
                          giveNotes.push(`${plan.title} becomes ${hhmm(ps)}–${hhmm(ns)}.`);
                          return oldRow(plan, [{ s: ps, e: ns }, { s: ns, e: pe, ghost: true }]);
                      }
                      // the new plan sits inside it: only the part after is kept
                      giveNotes.push(`${plan.title} becomes ${hhmm(ne)}–${hhmm(pe)} (its part before ${hhmm(ns)} goes too).`);
                      return oldRow(plan, [{ s: ps, e: ne, ghost: true }, { s: ne, e: pe }]);
                  }),
              ];

              // keep the existing plans: the new plan shrinks to its free stretch
              const keepSegs: Seg[] = fit
                  ? [
                        ...(fit[0] > mine[0] ? [{ s: mine[0], e: fit[0], ghost: true }] : []),
                        { s: fit[0], e: fit[1] },
                        ...(fit[1] < mine[1] ? [{ s: fit[1], e: mine[1], ghost: true }] : []),
                    ]
                  : [{ s: mine[0], e: mine[1], ghost: true }];
              const keep = [newRow(keepSegs), ...conflictRows.map((r) => oldRow(r.plan, [{ s: r.theirs[0], e: r.theirs[1] }]))];
              const keepNote = fit ? `${newName} becomes ${hhmm(fit[0])}–${hhmm(fit[1])}; the others stay as they are.` : "There's no free time in that range.";

              return { lo, hi, bands, now, give, giveNotes, keep, keepNote };
          })()
        : null;

    const CategoryIcon = Icons[TASK_CATEGORY_ICON_MAP[category]];
    const dateLabel = (() => {
        const [y, m, d] = planDate.split("-").map(Number);
        const when = new Date(y, (m || 1) - 1, d || 1);
        const label = when.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
        return planDate === localDateKey() ? `Today · ${label}` : label;
    })();
    const [s, e] = startTime && endTime ? span(startTime, endTime) : [0, 0];
    const length = e - s;
    const timeGuide = [
        length > 0 ? `This plan: ${formatLeft(length)}${length > 1440 - s ? ", past midnight" : ""}.` : "",
        usualLength
            ? `Usually ${formatLeft(usualLength)}: the end fills in once you pick a start.`
            : "Pick a start: the end follows an hour later until you change it.",
    ].filter(Boolean).join(" ");

    // rows: title 1, (preset note 1), title 3, description 3,
    // category|date 3, start|end 3, hint 1, colours 4, tick 1, buttons 2
    return createPortal(
        <>
        <div className="plan-editor-overlay" onMouseDown={() => !loading && onClose()}>
            <div
                className="spiral-page ruled-paper rule-scope add-task-page plan-editor-page"
                role="dialog"
                aria-modal="true"
                aria-labelledby="plan-editor-title"
                style={{ "--spiral-rows": fromPreset ? 23 : 22 } as React.CSSProperties}
                onMouseDown={(event) => {
                    event.stopPropagation();
                    if (isCatOpen && !(event.target as HTMLElement).closest(".add-task-category")) setIsCatOpen(false);
                }}
            >
                <header className="spiral-page-head">
                    <h3 id="plan-editor-title" className="spiral-page-title">
                        {isEdit ? <Icons.Edit aria-hidden="true" /> : <Icons.Add aria-hidden="true" />}
                        <span>{isEdit ? "Edit Plan" : "Add Plan"}</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon spiral-page-close"
                        onClick={onClose}
                        aria-label="Close"
                        data-tooltip="Close"
                    >
                        <Icons.Close />
                    </button>
                </header>

                <form className="add-task-form" onSubmit={handleSubmit} noValidate>
                    {fromPreset && (
                        <p className="rule-row plan-editor-from">
                            <Icons.Check aria-hidden="true" />
                            <span>
                                Filled in from <b>{fromPreset.title}</b>, just pick the time.
                            </span>
                            <button type="button" className="btn btn--link plan-editor-clear" onClick={clearPreset}>
                                <span>clear</span>
                            </button>
                        </p>
                    )}

                    <div className="field">
                        <label className="field-label" htmlFor="plan-editor-name">Title *</label>
                        <div className="field-control">
                            <input
                                id="plan-editor-name"
                                className="field-input"
                                value={title}
                                autoCapitalize="sentences"
                                onChange={(event) => {
                                    setTitle(capitalizeFirst(event.target.value));
                                    if (errorMsg) setErrorMsg(null);
                                }}
                                placeholder="Plan name"
                                autoFocus={!fromPreset}
                            />
                        </div>
                    </div>

                    <div className="field">
                        <label className="field-label" htmlFor="plan-editor-description">Description</label>
                        <div className="field-control">
                            <input
                                id="plan-editor-description"
                                className="field-input"
                                value={description}
                                autoCapitalize="sentences"
                                onChange={(event) => setDescription(capitalizeFirst(event.target.value))}
                                placeholder="Details (optional)"
                            />
                        </div>
                    </div>

                    {/* CATEGORY | DATE */}
                    <div className="plan-editor-pair">
                        <div className="field add-task-category">
                            <span className="field-label" id="plan-editor-category-label">Category</span>
                            <div className="add-task-select-wrap">
                                <button
                                    type="button"
                                    className="field-control field-select"
                                    aria-haspopup="listbox"
                                    aria-expanded={isCatOpen}
                                    aria-labelledby="plan-editor-category-label"
                                    onClick={() => setIsCatOpen((v) => !v)}
                                >
                                    <span className="add-task-select-value">
                                        {CategoryIcon && <CategoryIcon className="field-icon" aria-hidden="true" />}
                                        {CATEGORY_LABELS[category]}
                                    </span>
                                    <Icons.DropdownArrow className="field-select-caret" aria-hidden="true" />
                                </button>
                                {isCatOpen && (
                                    <div className="field-menu" role="listbox" aria-labelledby="plan-editor-category-label">
                                        {CATEGORIES_AZ.map((cat) => {
                                            const Icon = Icons[TASK_CATEGORY_ICON_MAP[cat]];
                                            return (
                                                <div
                                                    key={cat}
                                                    role="option"
                                                    aria-selected={cat === category}
                                                    className="field-menu-item"
                                                    onClick={() => {
                                                        setCategory(cat);
                                                        setIsCatOpen(false);
                                                    }}
                                                >
                                                    <span className="add-task-select-value">
                                                        {Icon && <Icon className="field-icon" aria-hidden="true" />}
                                                        {CATEGORY_LABELS[cat]}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="field">
                            <span className="field-label" id="plan-editor-date-label">Date *</span>
                            {/* opens the Daily Planner calendar (rings of plans per day) */}
                            <button
                                type="button"
                                className="field-control field-select"
                                aria-haspopup="dialog"
                                aria-labelledby="plan-editor-date-label"
                                onClick={() => setIsCalendarOpen(true)}
                            >
                                <span className="add-task-select-value">
                                    <Icons.Calendar className="field-icon" aria-hidden="true" />
                                    {dateLabel}
                                </span>
                                <Icons.DropdownArrow className="field-select-caret" aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    {/* START | END (guide in the hint beside Start), then a clash line if any */}
                    <div className={`plan-editor-pair plan-editor-times ${fromPreset ? "is-needed" : ""}`}>
                        <div className="field">
                            <div className="field-label-row">
                                <label className="field-label" htmlFor="plan-editor-start">Start *</label>
                                <button type="button" className="field-hint" data-tooltip={timeGuide} aria-label={timeGuide}>
                                    <Icons.Info aria-hidden="true" />
                                </button>
                            </div>
                            <div className="plan-editor-time-slot">
                                <button
                                    type="button"
                                    id="plan-editor-start"
                                    className={`field-control field-select plan-editor-time ${startTime ? "" : "is-empty"}`}
                                    onClick={() => setTimeWheel("start")}
                                    aria-haspopup="dialog"
                                >
                                    <span className="add-task-select-value">
                                        <Icons.Clock className="field-icon" aria-hidden="true" />
                                        {startTime || "--:--"}
                                    </span>
                                    <Icons.DropdownArrow className="field-select-caret" aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                        <div className="field">
                            <label className="field-label" htmlFor="plan-editor-end">End *</label>
                            <div className="plan-editor-time-slot">
                                <button
                                    type="button"
                                    id="plan-editor-end"
                                    className={`field-control field-select plan-editor-time ${endTime ? "" : "is-empty"}`}
                                    onClick={() => setTimeWheel("end")}
                                    aria-haspopup="dialog"
                                >
                                    <span className="add-task-select-value">
                                        <Icons.Clock className="field-icon" aria-hidden="true" />
                                        {endTime || "--:--"}
                                    </span>
                                    <Icons.DropdownArrow className="field-select-caret" aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* only a clash takes a row; the guide lives in the Start hint */}
                    {clashes.length > 0 && (
                        <p className="rule-row plan-editor-hint is-warning" role="alert">
                            <Icons.Warning aria-hidden="true" />
                            <span>
                                Overlaps {clashes.map((c) => `${c.title} (${c.startTime}–${c.endTime})`).join(", ")}
                            </span>
                        </p>
                    )}

                    <div className="field">
                        <span className="field-label" id="plan-editor-color-label">Plan Color</span>
                        <div className="add-task-swatches field-box" role="radiogroup" aria-labelledby="plan-editor-color-label">
                            {TASK_COLOR_OPTIONS.map((c, index) => (
                                <button
                                    type="button"
                                    key={c.hex}
                                    role="radio"
                                    aria-checked={containerColor === c.hex}
                                    aria-label={c.name.replace("-", " ")}
                                    data-tooltip={c.name.replace("-", " ")}
                                    className={`add-task-swatch ${containerColor === c.hex ? "is-on" : ""}`}
                                    onClick={() => setContainerColor(c.hex)}
                                >
                                    <svg viewBox="0 0 36 20" aria-hidden="true">
                                        <path className="add-task-swatch-edge" d={PEN_ZIGZAGS[index % 3]} />
                                        <path className="add-task-swatch-ink" d={PEN_ZIGZAGS[index % 3]} stroke={c.hex} />
                                    </svg>
                                    {containerColor === c.hex && (
                                        <svg className="add-task-swatch-circle" viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden="true">
                                            <path d={PEN_CIRCLE} />
                                        </svg>
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>

                    <label className="rule-row add-task-tick">
                        <input type="checkbox" checked={saveAsPreset} onChange={(event) => setSaveAsPreset(event.target.checked)} />
                        <span>{fromPreset ? "Update this Plan Preset?" : "Save as a Plan Preset?"}</span>
                        <small className="add-task-tick-hint">plan it again any day</small>
                    </label>

                    {errorMsg && (
                        <p className="field-message field-message--danger add-task-error" role="alert">
                            {errorMsg}
                        </p>
                    )}

                    <div className="add-task-actions">
                        <button type="button" className="btn btn--ghost" onClick={onClose} disabled={loading}>
                            <span>Cancel</span>
                        </button>
                        <button type="submit" className="btn btn--success" disabled={loading}>
                            {isEdit ? <Icons.Check aria-hidden="true" /> : <Icons.Add aria-hidden="true" />}
                            <span>{loading ? (isEdit ? "Saving..." : "Adding...") : isEdit ? "Save Changes" : "Add Plan"}</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
        {/* the time is already planned: who keeps it? (a flash card over Add Plan) */}
        {conflictOpen && mine && (
            <div className="plan-conflict-overlay" onMouseDown={() => !loading && setConflictOpen(false)}>
                <div
                    className="flash-card plan-conflict-card"
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby="plan-conflict-title"
                    onMouseDown={(event) => event.stopPropagation()}
                >
                    <header className="flash-card-head">
                        <h3 id="plan-conflict-title" className="flash-card-title">
                            <Icons.Warning aria-hidden="true" />
                            <span>Time already planned</span>
                        </h3>
                        <button type="button" className="btn btn--secondary btn--icon flash-card-close" onClick={() => setConflictOpen(false)} aria-label="Back" data-tooltip="Back">
                            <Icons.Close />
                        </button>
                    </header>

                    <p className="plan-conflict-intro">
                        <b>{newName}</b> ({hhmm(mine[0])}–{hhmm(mine[1])}) overlaps{" "}
                        {conflictRows.map((r, i) => (
                            <span key={r.plan._id ?? i}>
                                {i > 0 && (i === conflictRows.length - 1 ? " and " : ", ")}
                                <b>{r.plan.title}</b>
                                {r.part && ` at ${hhmm(r.part[0])}–${hhmm(r.part[1])}`}
                            </span>
                        ))}
                        . Who keeps that time?
                    </p>
                    {view && (
                        <div className="plan-conflict-now">
                            <span className="plan-conflict-legend" aria-hidden="true">
                                <span><i className="is-new" /> New plan</span>
                                <span><i className="is-old" /> Already planned</span>
                                <span><i className="is-clash" /> Overlap</span>
                            </span>
                            <ConflictTimeline rows={view.now} lo={view.lo} hi={view.hi} bands={view.bands} axis />
                        </div>
                    )}

                    {view && (
                        <div className="plan-conflict-choices">
                            <button type="button" className="plan-conflict-choice plan-conflict-choice--new" onClick={() => save(startTime, endTime)} disabled={loading}>
                                <b>
                                    <span className="plan-conflict-badge">A</span>Give the time to {newName}
                                </b>
                                <ConflictTimeline rows={view.give} lo={view.lo} hi={view.hi} bands={view.bands} />
                                <small>{view.giveNotes.join(" ")}</small>
                            </button>
                            <button
                                type="button"
                                className="plan-conflict-choice plan-conflict-choice--old"
                                onClick={() => fit && save(hhmm(fit[0]), hhmm(fit[1]))}
                                disabled={loading || !fit}
                            >
                                <b>
                                    <span className="plan-conflict-badge">B</span>Keep the existing plans
                                </b>
                                <ConflictTimeline rows={view.keep} lo={view.lo} hi={view.hi} bands={view.bands} />
                                <small>{view.keepNote}</small>
                            </button>
                            <p className="plan-conflict-key">
                                <i aria-hidden="true" /> Faded, dashed parts are the time a plan gives up.
                            </p>
                        </div>
                    )}

                    <div className="flash-card-foot">
                        <button type="button" className="btn btn--ghost" onClick={() => setConflictOpen(false)} disabled={loading}>
                            <span>Back to edit</span>
                        </button>
                    </div>
                </div>
            </div>
        )}

        {/* outside the overlay: its backdrop clicks must not close Add Plan */}
        <TimeWheelModal
            open={timeWheel !== null}
            title={timeWheel === "end" ? "End time" : "Start time"}
            value={timeWheel === "end" ? endTime : startTime}
            fallback={timeWheel === "end" && startTime ? addMinutes(startTime, usualLength ?? 60) : undefined}
            onClose={() => setTimeWheel(null)}
            onPick={(hhmm) => {
                if (timeWheel === "end") {
                    setEndTime(hhmm);
                    setEndTouched(true);
                    if (errorMsg) setErrorMsg(null);
                } else onStart(hhmm);
            }}
        />
        <CalendarModal
            open={isCalendarOpen}
            value={planDate}
            onClose={() => setIsCalendarOpen(false)}
            onPick={setPlanDate}
        />
        </>,
        document.body
    );
};

export default PlanEditor;
