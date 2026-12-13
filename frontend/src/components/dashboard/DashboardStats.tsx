import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import "./DashboardStats.css";

import { useAuthContext } from "../../context/AuthContext";
import { useTodo } from "../../context/TodoContext";
import { useMemoContext } from "../../context/MemoContext";
import { Icons } from "../../styles/iconLibrary";

import { computeDailyDashboardStats } from "../../utils/statsUtils";

const DashboardStats: React.FC = () => {
    const { user } = useAuthContext();
    const { tasks } = useTodo();
    const { memos } = useMemoContext();

    const daily = useMemo(() => {
        if (!user || !tasks) return null;

        return computeDailyDashboardStats(tasks, user);
    }, [tasks, user?.preference?.resetHour]);

    // ------------------ BASE STATS FROM BACKEND ------------------
    const todoStats = [
        {
            label: "Total Tasks Created",
            value: user?.stats?.totalTasksCreated ?? 0,
            icon: Icons.Todo,
            tone: "blue",
        },
        {
            label: "Total Tasks Completed",
            value: user?.stats?.totalTasksCompleted ?? 0,
            icon: Icons.Check,
            tone: "green",
        },
        {
            label: "Total Tasks Today",
            value: daily?.totalTasksToday ?? 0,
            icon: Icons.Sun,
            tone: "amber",
        },
        {
            label: "Ongoing Tasks Today",
            value: daily?.ongoingTasksToday ?? 0,
            icon: Icons.Repeat,
            tone: "blue",
        },
        {
            label: "Failed Tasks Last Active Day",
            value: user?.stats?.tasksFailedYesterday ?? 0,
            icon: Icons.Alert,
            tone: "red",
        },
    ];

    const plannerMemoStats = [
        {
            label: "Total Memos Created",
            value: user?.stats?.totalMemosCreated ?? 0,
            icon: Icons.Note,
            tone: "violet",
        },
        {
            label: "Total Memos",
            value: memos?.length ?? 0,
            icon: Icons.Memo,
            tone: "violet",
        },

        {
            label: "Daily Plan Current Streak",
            value: user?.stats?.dailyStreak ?? 0,
            icon: Icons.Flame,
            tone: "olive",
        },
        {
            label: "Daily Plan Longest Streak",
            value: user?.stats?.longestStreak ?? 0,
            icon: Icons.Star,
            tone: "gold",
        },
        {
            label: "Total Completed Daily Plan",
            value: user?.stats?.totalDailyPlanCompleted ?? 0,
            icon: Icons.Target,
            tone: "blue",
        },
    ];

    /** a row's bar length: its number against its column's biggest (6% at least, so a 1 still shows) */
    const barWidth = (value: number, column: { value: number }[]) => {
        const max = Math.max(1, ...column.map((c) => c.value));
        return value <= 0 ? 0 : Math.max(6, Math.round((value / max) * 100));
    };

    // ------------------ STAMPS (the four numbers worth a glance) ------------------
    const doneToday = daily?.totalTasksCompletedToday ?? 0;
    const openToday = daily?.ongoingTasksToday ?? 0;
    const plannedToday = doneToday + openToday;
    const progress = plannedToday > 0 ? doneToday / plannedToday : 0;
    const failed = user?.stats?.tasksFailedYesterday ?? 0;

    const [ledgerOpen, setLedgerOpen] = useState(false);
    const ledgerId = useId();
    // (a tap opens it too; a tap anywhere else, or Esc, closes it)
    const glanceRef = useRef<HTMLDivElement | null>(null);

    // hovering the tickets (or the open ledger) shows it; leaving hides it
    // after a moment, so the pointer can travel from a ticket to the panel.
    // A click / tap still toggles it (touch screens, keyboard).
    const hideTimer = useRef<number | null>(null);
    const cancelHide = () => {
        if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
        hideTimer.current = null;
    };
    const showLedger = () => {
        cancelHide();
        setLedgerOpen(true);
    };
    const hideLedgerSoon = () => {
        cancelHide();
        hideTimer.current = window.setTimeout(() => setLedgerOpen(false), 180);
    };
    useEffect(() => cancelHide, []);

    // the floating ledger closes on Escape or a click outside the tickets / ledger
    useEffect(() => {
        if (!ledgerOpen) return;
        const onDown = (event: MouseEvent) => {
            if (glanceRef.current && !glanceRef.current.contains(event.target as Node)) setLedgerOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") setLedgerOpen(false);
        };
        document.addEventListener("mousedown", onDown);
        window.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            window.removeEventListener("keydown", onKey);
        };
    }, [ledgerOpen]);
    const stampTip = undefined; // the ledger opens on hover: no tooltip needed

    // ring geometry (viewBox 0 0 40 40)
    const RING_R = 16;
    const RING_C = 2 * Math.PI * RING_R;

    const stamps = [
        {
            key: "today",
            tone: "green",
            label: "Done today",
            value: `${doneToday}/${plannedToday}`,
            visual: (
                <svg className="stats-stamp-ring" viewBox="0 0 40 40" aria-hidden="true">
                    <circle className="stats-stamp-ring-track" cx="20" cy="20" r={RING_R} />
                    <circle
                        className="stats-stamp-ring-fill"
                        cx="20"
                        cy="20"
                        r={RING_R}
                        strokeDasharray={RING_C}
                        strokeDashoffset={RING_C * (1 - progress)}
                    />
                </svg>
            ),
        },
        {
            key: "streak",
            tone: "amber",
            label: "Day streak",
            value: user?.stats?.dailyStreak ?? 0,
            visual: <Icons.Flame className="stats-stamp-icon" aria-hidden="true" />,
        },
        {
            key: "memos",
            tone: "violet",
            label: "Memos",
            value: memos?.length ?? 0,
            visual: <Icons.Memo className="stats-stamp-icon" aria-hidden="true" />,
        },
        {
            key: "failed",
            tone: failed > 0 ? "red" : "muted",
            label: "Missed last day",
            value: failed,
            visual: <Icons.Alert className="stats-stamp-icon" aria-hidden="true" />,
        },
    ];

    // --------------------------- RENDER -------------------------------------
    return (
        <div
            ref={glanceRef}
            className={`stats-glance ${ledgerOpen ? "is-ledger-open" : ""}`}
            onMouseEnter={showLedger}
            onMouseLeave={hideLedgerSoon}
        >
            <div className="stats-stamps">
                {stamps.map((stamp, i) => (
                    <button
                        type="button"
                        key={stamp.key}
                        className={`stats-stamp stats-ticket stats-stamp--${stamp.tone}`}
                        onClick={showLedger}
                        aria-expanded={ledgerOpen}
                        aria-controls={ledgerId}
                        data-tooltip={stampTip}
                    >
                        <span className="stats-stamp-visual">{stamp.visual}</span>
                        <span className="stats-stamp-text">
                            <span className="stats-stamp-value">{stamp.value}</span>
                            <span className="stats-stamp-label">{stamp.label}</span>
                        </span>
                        {/* the tear-off stub, past the perforation */}
                        <span className="stats-ticket-stub" aria-hidden="true">
                            No.{101 + i}
                        </span>
                    </button>
                ))}
            </div>

            <div className="stats-ledger" id={ledgerId} inert={!ledgerOpen}>
            <div className="stats-ledger-inner">
        <div className="stats-bar">
            <div className="stats-column">
                {todoStats.map((item) => (
                    <div className={`stats-item stats-item-${item.tone}`} key={item.label}>
                        <div className="stats-label-row">
                            <item.icon className="stats-item-icon" />
                            <span className="stats-label">{item.label}</span>
                        </div>
                        {/* a bar: this number against the column's biggest */}
                        <span className="stats-meter" aria-hidden="true">
                            <span style={{ width: `${barWidth(item.value, todoStats)}%` }} />
                        </span>
                        <span className="stats-value">{item.value}</span>
                    </div>
                ))}
            </div>

            <div className="stats-column">
                {plannerMemoStats.map((item) => (
                    <div className={`stats-item stats-item-${item.tone}`} key={item.label}>
                        <div className="stats-label-row">
                            <item.icon className="stats-item-icon" />
                            <span className="stats-label">{item.label}</span>
                        </div>
                        {/* a bar: this number against the column's biggest */}
                        <span className="stats-meter" aria-hidden="true">
                            <span style={{ width: `${barWidth(item.value, plannerMemoStats)}%` }} />
                        </span>
                        <span className="stats-value">{item.value}</span>
                    </div>
                ))}
            </div>
        </div>
            </div>
            </div>
        </div>
    );
};

export default DashboardStats;
