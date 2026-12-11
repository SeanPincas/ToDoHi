import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./CalendarModal.css"; // the torn receipt paper, red lines and footer
import "./WheelDateModal.css";

import { Icons } from "../../../styles/iconLibrary";
import { localDateKey } from "../../../api/dailyPlanApi";
import Wheel, { WHEEL_ITEM as ITEM, WHEEL_ROWS as VISIBLE } from "./Wheel";

/* ==========================================================================
   WheelDateModal: a spin-wheel date picker (Day | Month | Year) on the same
   torn receipt paper as the calendar. Spin or tap a column; the row in the
   centre band is the pick. Nothing changes until "Select Day". "Calendar"
   switches to the month view (rings of plans).
   ========================================================================== */

const YEARS_AROUND = 5;

const MONTHS = Array.from({ length: 12 }, (_, i) =>
    new Date(2000, i, 1).toLocaleDateString([], { month: "long" })
);

const daysIn = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const fromKey = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return { y, m: (m || 1) - 1, d: d || 1 };
};

/* --------------------------------------------------------------------------- */
interface Props {
    open: boolean;
    value: string; // YYYY-MM-DD
    onClose: () => void;
    onPick: (dateKey: string) => void;
    /** switch to the month calendar */
    onCalendar?: () => void;
}

const WheelDateModal: React.FC<Props> = ({ open, value, onClose, onPick, onCalendar }) => {
    const cardRef = useRef<HTMLDivElement>(null);
    const [pick, setPick] = useState(() => fromKey(value));

    useEffect(() => {
        if (open) setPick(fromKey(value));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        cardRef.current?.focus();
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    const thisYear = new Date().getFullYear();
    const years = useMemo(() => {
        const first = Math.min(thisYear - YEARS_AROUND, pick.y);
        const last = Math.max(thisYear + YEARS_AROUND, pick.y);
        return Array.from({ length: last - first + 1 }, (_, i) => first + i);
    }, [thisYear, pick.y]);
    const dayCount = daysIn(pick.y, pick.m);
    const days = useMemo(() => Array.from({ length: dayCount }, (_, i) => String(i + 1)), [dayCount]);

    if (!open) return null;

    // keep the day valid when the month or year changes (31 Jan → Feb 28/29)
    const set = (next: Partial<typeof pick>) =>
        setPick((prev) => {
            const merged = { ...prev, ...next };
            return { ...merged, d: Math.min(merged.d, daysIn(merged.y, merged.m)) };
        });

    const key = toKey(pick.y, pick.m, pick.d);
    const todayKey = localDateKey();
    const weekday = new Date(pick.y, pick.m, pick.d).toLocaleDateString([], { weekday: "long" });

    return createPortal(
        <div className="calendar-overlay" onMouseDown={onClose}>
            <div className="calendar-card-wrap" onMouseDown={(event) => event.stopPropagation()}>
                <div
                    ref={cardRef}
                    className="flash-card calendar-card wheel-card"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="wheel-title"
                    tabIndex={-1}
                >
                    <header className="flash-card-head">
                        <h3 id="wheel-title" className="flash-card-title">
                            <Icons.Calendar aria-hidden="true" />
                            <span>Pick a day</span>
                        </h3>
                        <button
                            type="button"
                            className="btn btn--secondary btn--icon flash-card-close"
                            onClick={onClose}
                            aria-label="Close"
                            data-tooltip="Close"
                        >
                            <Icons.Close />
                        </button>
                    </header>

                    {/* the pick, written out */}
                    <p className="wheel-readout" aria-live="polite">
                        <span>
                            {key === todayKey ? "Today · " : ""}
                            {weekday}
                        </span>
                    </p>

                    <div className="wheel-set" style={{ "--wheel-item": `${ITEM}px`, "--wheel-rows": VISIBLE } as React.CSSProperties}>
                        <span className="wheel-band" aria-hidden="true" />
                        <Wheel label="Day" items={days} index={pick.d - 1} onChange={(i) => set({ d: i + 1 })} className="wheel--day" />
                        <Wheel label="Month" items={MONTHS} index={pick.m} onChange={(i) => set({ m: i })} className="wheel--month" />
                        <Wheel
                            label="Year"
                            items={years.map(String)}
                            index={years.indexOf(pick.y)}
                            onChange={(i) => set({ y: years[i] })}
                            className="wheel--year"
                        />
                    </div>

                    <div className="flash-card-foot calendar-foot">
                        <div className="wheel-foot-left">
                            <button type="button" className="btn btn--ghost" onClick={() => setPick(fromKey(todayKey))} data-tooltip="Spin back to today">
                                <span>Today</span>
                            </button>
                            {onCalendar && (
                                <button
                                    type="button"
                                    className="btn btn--ghost btn--icon"
                                    onClick={onCalendar}
                                    aria-label="Month calendar"
                                    data-tooltip="Month calendar"
                                >
                                    <Icons.Planner aria-hidden="true" />
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            className="btn btn--success"
                            onClick={() => { onPick(key); onClose(); }}
                            data-tooltip="Show this day"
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

export default WheelDateModal;
