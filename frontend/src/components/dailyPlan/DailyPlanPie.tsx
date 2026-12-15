import { formatMinutes, useTimeFormat } from "../../utils/timeFormat";
import React from "react";
import "../dashboard/DailyPlanPreview.css";

import { Icons } from "../../styles/iconLibrary";
import { isPaleColor } from "../../utils/colorInk";
import { inkFor } from "../../utils/categoryInk";
import { timeToMinutes, type PlanEntry } from "../../api/dailyPlanApi";

/* ==========================================================================
   DailyPlanPie: the Daily Planner's 24-hour clock dial, shared by the
   dashboard preview and the Daily Planner modal. A slice per plan, hour
   numbers, the parts-of-day ring with its corner icons, and (today) the red
   "now" hand with the time in the middle. Hover is shared with the caller's
   list through hoveredId / onHover.
   ========================================================================== */

export const DAY = 1440;

export interface DialPlan {
    /** stable key for this plan on this day (its _id, or its place in the day) */
    id: string;
    plan: PlanEntry;
    start: number;
    end: number; // may be > 1440 for a plan that runs past midnight
    /** the category's ink (dots, outlines) */
    ink: string;
    /** the slice's colour: the plan's own colour field (white ones: the ink) */
    fill: string;
    /** thin outlines (the tick circle, a row's left edge): the plan's own colour
        when it's strong enough to see as a line, else the category ink */
    mark: string;
}

// dial geometry (viewBox 0 0 200 200): 0:00 at the top, clockwise
const CX = 100;
const CY = 100;
const R = 72; // pie radius; hour numbers, then the parts-of-day ring, sit outside it
const RING_R = R + 18; // centre line of the parts-of-day ring

// parts of the day, drawn as a ring outside the hour numbers
const DAY_PARTS = [
    { key: "midnight", label: "Midnight", start: 0, end: 360 },
    { key: "morning", label: "Morning", start: 360, end: 720 },
    { key: "afternoon", label: "Afternoon", start: 720, end: 1080 },
    { key: "evening", label: "Evening", start: 1080, end: 1440 },
] as const;
const angle = (min: number) => (min / DAY) * 2 * Math.PI - Math.PI / 2;
const point = (min: number, r: number) => [CX + r * Math.cos(angle(min)), CY + r * Math.sin(angle(min))] as const;

/** A pie slice from the centre, start → end minutes. */
const wedgePath = (start: number, end: number) => {
    const span = Math.min(end - start, DAY - 0.5);
    const [x1, y1] = point(start, R);
    const [x2, y2] = point(start + span, R);
    return `M${CX} ${CY} L${x1} ${y1} A${R} ${R} 0 ${span > DAY / 2 ? 1 : 0} 1 ${x2} ${y2} Z`;
};



/** An open arc at radius r, start → end minutes (for the ring). */
const ringPath = (start: number, end: number, r: number) => {
    const [x1, y1] = point(start, r);
    const [x2, y2] = point(end, r);
    return `M${x1} ${y1} A${r} ${r} 0 ${end - start > DAY / 2 ? 1 : 0} 1 ${x2} ${y2}`;
};



/** a time on the dial, in the user's Time Format ("2:30 PM" / "14:30") */
export const formatTime = (min: number) => formatMinutes(min);

export const formatLeft = (min: number) => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
};

export const nowMinutes = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
};

/** Plans → dial slices (end may pass 1440 for a plan running past midnight). */
export const toDialPlans = (plans: PlanEntry[]): DialPlan[] =>
    plans.map((plan, index) => {
        const start = timeToMinutes(plan.startTime);
        let end = timeToMinutes(plan.endTime);
        if (end <= start) end += DAY; // runs past midnight
        // some entries come back without an _id; never let two plans share a key
        const id = plan._id ? String(plan._id) : `plan-${index}-${plan.startTime}`;
        const ink = inkFor(plan.category);
        // the slice takes the plan's own colour field; white plans use their category ink
        const own = plan.containerColor || "";
        const fill = /^#[0-9a-f]{6}$/i.test(own) && !/^#f{3}(f{3})?$/i.test(own) ? own : ink;
        const mark = /^#[0-9a-f]{6}$/i.test(own) && !isPaleColor(own) ? own : ink;
        return { id, plan, start, end, ink, fill, mark };
    });

interface PieProps {
    dial: DialPlan[];
    isToday: boolean;
    /** minutes since midnight now */
    now: number;
    /** slices ending before this read as past (today: now; past day: all; future: none) */
    clock: number;
    current?: DialPlan;
    hoveredId: string | null;
    onHover: (id: string | null) => void;
    shownKey: string;
    className?: string;
    /**
     * Empty time is clickable: each hour's free part is a slot; hovering
     * highlights it, clicking hands back its start / end minutes (e.g. to
     * open Add Plan filled in). Leave out to keep the dial read-only.
     */
    onPickTime?: (start: number, end: number) => void;
    /** a slice was clicked: open that plan (Edit Plan) */
    onOpenPlan?: (plan: PlanEntry) => void;
    /**
     * Something is being dragged over the dial (a Plan Preset): its length in
     * minutes, to preview where it would land. Leave out when nothing is.
     */
    dragLength?: number | null;
    /** it was dropped: the start minute (snapped to 15) */
    onDropAt?: (start: number) => void;
}

/** a point on the dial -> minutes since midnight (0:00 at the top, clockwise) */
const pointToMinutes = (svg: SVGSVGElement, clientX: number, clientY: number) => {
    const box = svg.getBoundingClientRect();
    const x = clientX - (box.left + box.width / 2);
    const y = clientY - (box.top + box.height / 2);
    let turn = Math.atan2(y, x) + Math.PI / 2; // 0 at the top
    if (turn < 0) turn += 2 * Math.PI;
    return (turn / (2 * Math.PI)) * DAY;
};

/** the drop snaps to a quarter of an hour */
export const DROP_SNAP = 15;
const snap = (min: number) => (Math.round(min / DROP_SNAP) * DROP_SNAP) % DAY;

/** Busy minutes of the day as [start, end) ranges within 0..1440. */
const busyRanges = (dial: DialPlan[]) =>
    dial.flatMap((p) =>
        p.end > DAY ? [[p.start, DAY], [0, p.end - DAY]] : [[p.start, p.end]]
    ) as [number, number][];

/** The first free stretch inside hour h (at least 5 minutes), or null. */
const freeInHour = (h: number, busy: [number, number][]): [number, number] | null => {
    let free: [number, number][] = [[h * 60, h * 60 + 60]];
    for (const [bs, be] of busy) {
        free = free.flatMap(([fs, fe]) => {
            if (be <= fs || bs >= fe) return [[fs, fe]];
            const parts: [number, number][] = [];
            if (bs > fs) parts.push([fs, bs]);
            if (be < fe) parts.push([be, fe]);
            return parts;
        });
    }
    return free.find(([fs, fe]) => fe - fs >= 5) ?? null;
};

/** minutes -> "HH:mm" (24 = 23:59, the end of the day) */
export const minutesToHHMM = (min: number) => {
    const m = Math.min(min, DAY - 1);
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const DailyPlanPie: React.FC<PieProps> = ({ dial, isToday, now, clock, current, hoveredId, onHover, shownKey, className = "", onPickTime, onOpenPlan, dragLength, onDropAt }) => {
    useTimeFormat(); // re-render when the Time Format setting changes
    const [slotHover, setSlotHover] = React.useState<number | null>(null);
    // where a dragged preset would start (snapped), while it's over the dial
    const [dropAt, setDropAt] = React.useState<number | null>(null);
    const dropping = Boolean(onDropAt && dragLength);
    const busy = onPickTime ? busyRanges(dial) : [];
    const [handX, handY] = point(now, R);
    return (
            <div className={`dailyplan-dial-wrap ${className}`}>
            {/* a corner icon for each part of the day, beside its ring */}
            <span className="dailyplan-part-icon dailyplan-part-icon--midnight" data-tooltip="Midnight (0:00 – 6:00)"><Icons.CloudMoon aria-hidden="true" /></span>
            <span className="dailyplan-part-icon dailyplan-part-icon--morning" data-tooltip="Morning (6:00 – 12:00)"><Icons.Sun aria-hidden="true" /></span>
            <span className="dailyplan-part-icon dailyplan-part-icon--afternoon" data-tooltip="Afternoon (12:00 – 18:00)"><Icons.Sunset aria-hidden="true" /></span>
            <span className="dailyplan-part-icon dailyplan-part-icon--evening" data-tooltip="Evening (18:00 – 24:00)"><Icons.MoonStars aria-hidden="true" /></span>
            {/* parts-of-day ring: one smooth colour blend round the clock (CSS) */}
            <span className="dailyplan-dial-ring" aria-hidden="true" />
            <svg
                className={`dailyplan-dial ${dropping ? "is-drop-target" : ""} ${dropAt !== null ? "is-dropping" : ""}`}
                onDragOver={(event) => {
                    if (!dropping) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "copy";
                    setDropAt(snap(pointToMinutes(event.currentTarget, event.clientX, event.clientY)));
                }}
                onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropAt(null);
                }}
                onDrop={(event) => {
                    if (!dropping || !onDropAt) return;
                    event.preventDefault();
                    const at = snap(pointToMinutes(event.currentTarget, event.clientX, event.clientY));
                    setDropAt(null);
                    onDropAt(at);
                }}
                viewBox="0 0 200 200" role="img" aria-label={isToday ? `24-hour clock of today's plans, now ${formatTime(now)}` : `24-hour clock of the plans for ${shownKey}`}>
                {/* the empty day: pale paper disc */}
                <circle className="dailyplan-dial-track" cx={CX} cy={CY} r={R} />

                {/* empty time, by the hour: hover highlights it, click plans it */}
                {onPickTime &&
                    Array.from({ length: 24 }, (_, h) => {
                        const free = freeInHour(h, busy);
                        if (!free) return null;
                        const [fs, fe] = free;
                        return (
                            <path
                                key={`slot-${h}`}
                                className={`dailyplan-dial-slot ${slotHover === h ? "is-hovered" : ""}`}
                                d={wedgePath(fs, fe)}
                                role="button"
                                tabIndex={0}
                                aria-label={`Add a plan from ${formatTime(fs)} to ${formatTime(fe)}`}
                                data-tooltip={`Add a plan · ${formatTime(fs)}–${formatTime(fe)}`}
                                onMouseEnter={() => setSlotHover(h)}
                                onMouseLeave={() => setSlotHover(null)}
                                onFocus={() => setSlotHover(h)}
                                onBlur={() => setSlotHover(null)}
                                onClick={() => onPickTime(fs, fe)}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter" || event.key === " ") {
                                        event.preventDefault();
                                        onPickTime(fs, fe);
                                    }
                                }}
                            />
                        );
                    })}

                {/* a slice per plan (name and times in its tooltip and in the list) */}
                {dial.map((p) => {
                    return (
                        <g
                            key={p.id}
                            className={`dailyplan-dial-slice ${onOpenPlan && p.plan._id ? "is-openable" : ""} ${p.end <= clock ? "is-past" : ""} ${p.plan.isDone ? "is-done" : ""} ${p === current ? "is-now" : ""} ${hoveredId === p.id ? "is-hovered" : ""}`}
                            style={{ "--pop-x": `${Math.cos(angle((p.start + p.end) / 2)) * 5}px`, "--pop-y": `${Math.sin(angle((p.start + p.end) / 2)) * 5}px` } as React.CSSProperties}
                            onMouseEnter={() => onHover(p.id)}
                            onMouseLeave={() => onHover(null)}
                            data-tooltip={`${p.plan.title}, ${formatTime(p.start)} to ${formatTime(p.end)}`}
                            {...(onOpenPlan && p.plan._id
                                ? {
                                      role: "button",
                                      tabIndex: 0,
                                      "aria-label": `Edit ${p.plan.title}`,
                                      onClick: () => onOpenPlan(p.plan),
                                      onKeyDown: (event: React.KeyboardEvent) => {
                                          if (event.key === "Enter" || event.key === " ") {
                                              event.preventDefault();
                                              onOpenPlan(p.plan);
                                          }
                                      },
                                  }
                                : {})}
                        >
                            <path d={wedgePath(p.start, p.end)} fill={p.fill} />
                        </g>
                    );
                })}

                {/* where the dragged preset would land: start (snapped) + its usual length */}
                {dropAt !== null && dragLength ? (
                    <g className="dailyplan-dial-drop" pointerEvents="none">
                        <path d={wedgePath(dropAt, dropAt + Math.min(dragLength, DAY - 1))} />
                        <text x={CX} y={CY + 24} textAnchor="middle" dominantBaseline="central">
                            {formatTime(dropAt)}–{formatTime((dropAt + dragLength) % DAY || DAY)}
                        </text>
                    </g>
                ) : null}

                {/* hour numbers 0-23 and ticks around the outside */}
                {Array.from({ length: 24 }, (_, h) => {
                    const [x1, y1] = point(h * 60, R);
                    const [x2, y2] = point(h * 60, R + 3);
                    const [tx, ty] = point(h * 60, R + 9);
                    return (
                        <g key={h}>
                            <line className="dailyplan-dial-tick" x1={x1} y1={y1} x2={x2} y2={y2} />
                            <text className="dailyplan-dial-hour" x={tx} y={ty} textAnchor="middle" dominantBaseline="central">
                                {h}
                            </text>
                        </g>
                    );
                })}

                {/* parts of the day: a ring outside the hour numbers */}
                {DAY_PARTS.map((part) => (
                    <path
                        key={part.key}
                        className={`dailyplan-dial-part dailyplan-dial-part--${part.key}`}
                        d={ringPath(part.start + 3, part.end - 3, RING_R)}
                        data-tooltip={`${part.label}, ${formatTime(part.start)} to ${formatTime(part.end)}`}
                    />
                ))}

                {/* now: a thin red hand and the time in the middle (today only) */}
                {isToday && (
                    <>
                        <line className="dailyplan-dial-hand" x1={CX} y1={CY} x2={handX} y2={handY} />
                        <circle className="dailyplan-dial-pin" cx={CX} cy={CY} r={13} />
                        <text className="dailyplan-dial-now" x={CX} y={CY} dy="0.12em" textAnchor="middle" dominantBaseline="central">
                            {formatMinutes(now)}
                        </text>
                    </>
                )}
            </svg>
            </div>
    );
};

export default DailyPlanPie;
