import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./CalendarModal.css";

import { Icons } from "../../../styles/iconLibrary";
import { localDateKey, timeToMinutes } from "../../../api/dailyPlanApi";
import { getStatsHistory, type HistoryPlan } from "../../../api/statsApi";
import { inkFor } from "../../../utils/categoryInk";
import { PEN_CIRCLE } from "../penSwatch/PenSwatch";

/* ==========================================================================
   CalendarModal: the Daily Planner calendar, on a flash card (small modal)
   torn off a pad along its top edge.
   Every day is a "ring of plans": each plan is an arc at its hours round the
   date (the planner dial's colours), empty hours stay paper. The grid is
   always 6 weeks, so the last and next month's days fill the edges.
   Hover or focus a day for its details. Tapping a day only picks it (pen
   circle); "Select Day" shows it in the planner, "Today" jumps back to today.
   ========================================================================== */

interface Props {
    open: boolean;
    value: string; // YYYY-MM-DD
    onClose: () => void;
    onPick: (dateKey: string) => void;
}

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const keyToDate = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
};

const fmtMinutes = (total: number) => {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
};

/** The day's plans as a conic gradient: an arc per plan, paper elsewhere. */
const ringFor = (plan?: HistoryPlan) => {
    const arcs: { from: number; to: number; ink: string }[] = [];
    (plan?.entries ?? []).forEach((entry) => {
        if (!entry.startTime || !entry.endTime) return;
        const start = timeToMinutes(entry.startTime);
        let end = timeToMinutes(entry.endTime);
        if (end === 0) end = 1440;
        const ink = inkFor(entry.category);
        if (end > start) arcs.push({ from: start, to: end, ink });
        else if (end < start) {
            // runs past midnight: split into the two ends of the ring
            arcs.push({ from: start, to: 1440, ink });
            arcs.push({ from: 0, to: end, ink });
        }
    });
    if (!arcs.length) return undefined;
    arcs.sort((a, b) => a.from - b.from);
    const stops: string[] = [];
    let cur = 0;
    arcs.forEach(({ from, to, ink }) => {
        const a = Math.max(from, cur);
        if (to <= a) return;
        if (a > cur) stops.push(`transparent ${cur / 4}deg ${a / 4}deg`);
        stops.push(`${ink} ${a / 4}deg ${to / 4}deg`);
        cur = to;
    });
    if (cur < 1440) stops.push(`transparent ${cur / 4}deg 360deg`);
    return `conic-gradient(${stops.join(", ")})`;
};

const CalendarModal: React.FC<Props> = ({ open, value, onClose, onPick }) => {
    const cardRef = useRef<HTMLDivElement>(null);
    const gridRef = useRef<HTMLDivElement>(null);
    const todayKey = localDateKey();

    const [picked, setPicked] = useState(value);
    const [month, setMonth] = useState(() => {
        const d = keyToDate(value);
        return new Date(d.getFullYear(), d.getMonth(), 1);
    });
    const [plans, setPlans] = useState<Record<string, HistoryPlan>>({});
    const [hover, setHover] = useState<{ key: string; x: number; y: number; below: boolean } | null>(null);

    // each opening starts from the planner's current day
    useEffect(() => {
        if (!open) return;
        setPicked(value);
        const d = keyToDate(value);
        setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
        setHover(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // 6 weeks, starting on the Sunday on/before the 1st
    const days = useMemo(() => {
        const start = new Date(month);
        start.setDate(1 - month.getDay());
        return Array.from({ length: 42 }, (_, i) => {
            const d = new Date(start);
            d.setDate(start.getDate() + i);
            return { key: localDateKey(d), day: d.getDate(), inMonth: d.getMonth() === month.getMonth() };
        });
    }, [month]);

    // the plans for the 6 weeks on show
    useEffect(() => {
        if (!open) return;
        let alive = true;
        const from = days[0].key;
        const to = days[days.length - 1].key;
        getStatsHistory({ since: new Date().toISOString(), from, to })
            .then((history) => {
                if (!alive) return;
                setPlans((prev) => {
                    const next = { ...prev };
                    history.plans.forEach((plan) => { next[plan.date] = plan; });
                    return next;
                });
            })
            .catch(() => { /* rings simply stay empty */ });
        return () => { alive = false; };
    }, [open, days]);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        cardRef.current?.focus();
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    if (!open) return null;

    const stepMonth = (by: number) => {
        setHover(null);
        setMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1));
    };

    const pick = (key: string, inMonth: boolean) => {
        setPicked(key);
        if (!inMonth) {
            const d = keyToDate(key);
            setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
            setHover(null);
        }
    };

    const goToday = () => {
        setPicked(todayKey);
        const d = keyToDate(todayKey);
        setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
        setHover(null);
    };

    const showDetails = (key: string, target: HTMLElement) => {
        const grid = gridRef.current;
        if (!grid) return;
        const g = grid.getBoundingClientRect();
        const c = target.getBoundingClientRect();
        const below = c.top - g.top < c.height * 2; // top rows: open underneath
        // keep the slip inside the card (its torn edge is a mask that would clip it)
        const half = Math.min(120, g.width / 2);
        const x = Math.min(Math.max(c.left - g.left + c.width / 2, half), g.width - half);
        setHover({ key, x, y: below ? c.bottom - g.top : c.top - g.top, below });
    };

    const details = hover ? plans[hover.key] : undefined;
    const detailEntries = [...(details?.entries ?? [])]
        .filter((e) => e.startTime)
        .sort((a, b) => timeToMinutes(a.startTime!) - timeToMinutes(b.startTime!));
    const detailMinutes = detailEntries.reduce((n, e) => n + (e.minutes || 0), 0);

    const monthTitle = month.toLocaleDateString([], { month: "long", year: "numeric" });

    return createPortal(
        <div className="calendar-overlay" onMouseDown={onClose}>
            {/* the shadow sits on this wrapper: the card's torn edge is a mask */}
            <div className="calendar-card-wrap" onMouseDown={(event) => event.stopPropagation()}>
            <div
                ref={cardRef}
                className="flash-card calendar-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="calendar-title"
                tabIndex={-1}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id="calendar-title" className="flash-card-title">
                        <Icons.Planner aria-hidden="true" />
                        <span>Pick a day</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon flash-card-close"
                        onClick={onClose}
                        aria-label="Close calendar"
                        data-tooltip="Close"
                    >
                        <Icons.Close />
                    </button>
                </header>

                <div className="calendar-nav">
                    <button type="button" className="btn btn--secondary btn--icon" onClick={() => stepMonth(-1)} aria-label="Previous month" data-tooltip="Previous month">
                        <Icons.ArrowLeft />
                    </button>
                    <span className="calendar-month" aria-live="polite"><span>{monthTitle}</span></span>
                    <button type="button" className="btn btn--secondary btn--icon calendar-next" onClick={() => stepMonth(1)} aria-label="Next month" data-tooltip="Next month">
                        <Icons.ArrowLeft />
                    </button>
                </div>

                <div className="calendar-weekdays" aria-hidden="true">
                    {WEEKDAYS.map((w, i) => <span key={i}>{w}</span>)}
                </div>

                <div ref={gridRef} className="calendar-grid" role="grid" onMouseLeave={() => setHover(null)}>
                    {days.map(({ key, day, inMonth }) => {
                        const ring = ringFor(plans[key]);
                        const isPicked = key === picked;
                        const full = keyToDate(key).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
                        return (
                            <button
                                type="button"
                                key={key}
                                role="gridcell"
                                aria-selected={isPicked}
                                aria-label={full}
                                className={[
                                    "calendar-day",
                                    inMonth ? "" : "is-outside",
                                    key === todayKey ? "is-today" : "",
                                    isPicked ? "is-picked" : "",
                                ].join(" ")}
                                onClick={() => pick(key, inMonth)}
                                onDoubleClick={() => { onPick(key); onClose(); }}
                                onMouseEnter={(e) => showDetails(key, e.currentTarget)}
                                onFocus={(e) => showDetails(key, e.currentTarget)}
                                onBlur={() => setHover(null)}
                            >
                                <span className="calendar-day-track" aria-hidden="true" />
                                {ring && <span className="calendar-day-ring" style={{ background: ring }} aria-hidden="true" />}
                                <span className="calendar-day-num">{day}</span>
                                {isPicked && (
                                    <svg className="calendar-day-loop" viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden="true">
                                        <path d={PEN_CIRCLE} />
                                    </svg>
                                )}
                            </button>
                        );
                    })}

                    {hover && (
                        <div
                            className={`calendar-details ${hover.below ? "is-below" : ""}`}
                            style={{ left: hover.x, top: hover.y }}
                            role="tooltip"
                        >
                            <strong>
                                {keyToDate(hover.key).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
                                {hover.key === todayKey && " · Today"}
                            </strong>
                            {detailEntries.length ? (
                                <>
                                    <small>
                                        {detailEntries.length} {detailEntries.length === 1 ? "plan" : "plans"} · {fmtMinutes(detailMinutes)}
                                    </small>
                                    <ul>
                                        {detailEntries.slice(0, 5).map((e, i) => (
                                            <li key={i}>
                                                <i style={{ background: inkFor(e.category) }} />
                                                <span className="calendar-details-time">{e.startTime}–{e.endTime}</span>
                                                <span className="calendar-details-title">{e.title || e.category}</span>
                                            </li>
                                        ))}
                                    </ul>
                                    {detailEntries.length > 5 && <small>+{detailEntries.length - 5} more</small>}
                                </>
                            ) : (
                                <small>No plans yet</small>
                            )}
                        </div>
                    )}
                </div>

                <div className="flash-card-foot calendar-foot">
                    <button type="button" className="btn btn--ghost" onClick={goToday} data-tooltip="Show this month and pick today">
                        <span>Today</span>
                    </button>
                    <button
                        type="button"
                        className="btn btn--success"
                        onClick={() => { onPick(picked); onClose(); }}
                        data-tooltip="Show this day in the Daily Planner"
                    >
                        <span>Select Day</span>
                    </button>
                </div>
            </div>
            </div>
        </div>,
        document.body
    );
};

export default CalendarModal;
