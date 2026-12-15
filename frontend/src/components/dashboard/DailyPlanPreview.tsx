import { useTimeFormat } from "../../utils/timeFormat";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useHalfRowCut } from "../../hooks/useHalfRowCut";
import "./DailyPlanPreview.css";

import { useAuthContext } from "../../context/AuthContext";
import { getDailyPlan, setPlanDone, type PlanEntry, canTickDay } from "../../api/dailyPlanApi";
import { localDateKey } from "../../utils/dateKeys";
import PlanDoneToggle from "../dailyPlan/PlanDoneToggle";
import { announce, PLANS_CHANGED, reportDayProgress } from "../../utils/linkEvents";
import { readableInk } from "../../utils/colorInk";
import "../dailyPlan/PlanDoneToggle.css";
import DailyPlanPie, { DAY, minutesToHHMM, formatLeft, formatTime, nowMinutes, toDialPlans, type DialPlan } from "../dailyPlan/DailyPlanPie";

/* ==========================================================================
   Daily Scheduler preview (dashboard, right page, "Schedule" index card).
   Read-only: a 24-hour clock dial with a red "now" hand, and today's plans
   listed beside it. All editing happens in the Daily Scheduler modal.
   ========================================================================== */


interface Props {
    /** Day to show (YYYY-MM-DD). Defaults to today, following midnight. */
    date?: string;
    /** Opens the Daily Scheduler modal (wired once the modal exists). */
    onOpenPlanner?: () => void;
    /** bump to fetch the day again (after the planner changed it) */
    refreshKey?: number;
    /** empty time on the dial was clicked: open Add Plan with it ("HH:mm") */
    onPickTime?: (start: string, end: string) => void;
    /** the shown day's progress: plans ticked off out of all of them */
    onProgress?: (done: number, total: number) => void;
}

const DailyPlanPreview: React.FC<Props> = ({ date, onOpenPlanner, refreshKey = 0, onPickTime, onProgress }) => {
    useTimeFormat(); // re-render when the Time Format setting changes
    const { token, user, refreshUser } = useAuthContext();
    const [plans, setPlans] = useState<PlanEntry[]>([]);
    const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
    const [now, setNow] = useState(nowMinutes);
    const [dayKey, setDayKey] = useState(localDateKey);
    // the plan under the pointer, shared by the pie slice and its list row
    const [hoveredId, setHoveredId] = useState<string | null>(null);

    // When the list is longer than its space, cut it so the last visible row
    // shows only half: a clear sign there is more to scroll.
    const listRef = useRef<HTMLUListElement>(null);


    // tick every 30s: moves the hand, and rolls over to the new day at midnight
    useEffect(() => {
        const id = window.setInterval(() => {
            setNow(nowMinutes());
            setDayKey(localDateKey());
        }, 30_000);
        return () => window.clearInterval(id);
    }, []);

    const shownKey = date ?? dayKey;
    const isToday = shownKey === dayKey;
    const isPastDay = shownKey < dayKey;
    const canTick = canTickDay(shownKey, dayKey); // today, or yesterday (grace)

    useEffect(() => {
        if (!token) return;
        let alive = true;
        setStatus("loading");
        getDailyPlan(shownKey)
            .then((list) => {
                if (!alive) return;
                setPlans(list);
                setStatus("ready");
            })
            .catch(() => alive && setStatus("error"));
        return () => {
            alive = false;
        };
    }, [token, user?._id, shownKey, refreshKey]);

    const dial: DialPlan[] = useMemo(() => toDialPlans(plans), [plans]);

    // a past day reads as all done, a future day as all ahead; only today has "now"
    const clock = isToday ? now : isPastDay ? 2 * DAY : -1;
    const current = isToday ? dial.find((p) => now >= p.start && now < p.end) : undefined;

    const listHeight = useHalfRowCut(listRef, dial.length);

    // the day's progress for the card header (ticked / all)
    const doneCount = plans.filter((p) => p.isDone).length;
    useEffect(() => {
        onProgress?.(doneCount, plans.length);
    }, [doneCount, plans.length, onProgress]);
    // today's progress, for the streak heatmap (filled in on screen, no server trip)
    useEffect(() => {
        if (isToday && status === "ready") reportDayProgress({ date: shownKey, done: doneCount, total: plans.length });
    }, [isToday, status, shownKey, doneCount, plans.length]);

    // tick a plan off (or back on): optimistic, put back if the save fails
    const toggleDone = async (plan: PlanEntry) => {
        if (!plan._id || !canTick) return; // today's and yesterday's plans
        const next = !plan.isDone;
        setPlans((list) => list.map((p) => (p._id === plan._id ? { ...p, isDone: next } : p)));
        try {
            await setPlanDone(shownKey, plan._id, next);
            await refreshUser(); // 80% ticked counts the day: the streak may move
            // the server ticked the plan's To-Do task too: the list reloads
            announce(PLANS_CHANGED);
        } catch {
            setPlans((list) => list.map((p) => (p._id === plan._id ? { ...p, isDone: !next } : p)));
        }
    };

    if (status === "loading" && plans.length === 0) {
        return <div className="dailyplan-preview is-empty"><p className="preview-placeholder">Opening today's page…</p></div>;
    }

    if (status === "error") {
        return <div className="dailyplan-preview is-empty"><p className="preview-placeholder">Couldn't load today's schedule.</p></div>;
    }

    return (
        <div className="dailyplan-preview">
            <DailyPlanPie
                dial={dial}
                isToday={isToday}
                now={now}
                clock={clock}
                current={current}
                hoveredId={hoveredId}
                onHover={setHoveredId}
                shownKey={shownKey}
                onPickTime={
                    onPickTime && !isPastDay
                        ? (start, end) => onPickTime(minutesToHHMM(start), minutesToHHMM(end))
                        : undefined
                }
            />

            {dial.length === 0 ? (
                <div className="dailyplan-empty">
                    <p>{isPastDay ? "Nothing was planned that day." : "Nothing planned yet."}</p>
                    {onOpenPlanner && !isPastDay && (
                        <button type="button" className="btn btn--primary" onClick={onOpenPlanner}>
                            <span>{isToday ? "Plan today" : "Plan this day"}</span>
                        </button>
                    )}
                </div>
            ) : (
                <ul
                    ref={listRef}
                    className="dailyplan-list"
                    style={listHeight ? { height: listHeight, maxHeight: listHeight, alignSelf: "center" } : undefined}
                >
                    {dial.map((p) => {
                        const isNow = p === current;
                        const isPast = p.end <= clock;
                        return (
                            <li
                                key={p.id}
                                className={`dailyplan-item ${isNow ? "is-now" : ""} ${isPast ? "is-past" : ""} ${p.plan.isDone ? "is-done" : ""} ${hoveredId === p.id ? "is-hovered" : ""}`}
                                onMouseEnter={() => setHoveredId(p.id)}
                                onMouseLeave={() => setHoveredId(null)}
                                style={{
                                    // highlight in the plan's own colour field (white falls back to its ink)
                                    "--row-color": /^#f{3}(f{3})?$/i.test(p.plan.containerColor || "") || !p.plan.containerColor
                                        ? `color-mix(in srgb, ${p.ink} 18%, transparent)`
                                        : p.plan.containerColor,
                                    "--row-ink": p.mark,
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
                                <span className="dailyplan-title">{p.plan.title}</span>
                                <span className="dailyplan-time">
                                    {isNow ? `now · ${formatLeft(p.end - now)} left` : formatTime(p.start)}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
};

export default DailyPlanPreview;
