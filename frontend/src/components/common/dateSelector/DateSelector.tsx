import React, { useState } from "react";
import "./DateSelector.css";

import { Icons } from "../../../styles/iconLibrary";
import { localDateKey } from "../../../api/dailyPlanApi";
import CalendarModal from "./CalendarModal";
import WheelDateModal from "./WheelDateModal";

/* ==========================================================================
   DateSelector: ‹ [ Today ] ›
   Steps one day back or forward; the middle label opens the calendar
   (WheelDateModal: spin wheels; from there, CalendarModal: the month with each day's ring of plans). When the day isn't today, a "Today" link
   jumps back. Value and onChange use YYYY-MM-DD keys (local time).
   ========================================================================== */

interface Props {
    value: string;
    onChange: (dateKey: string) => void;
    /** Accessible name for the whole control, e.g. "Schedule date". */
    label?: string;
    className?: string;
    /** Show the "Today" jump inside the selector (default). Turn off when the
     *  page puts its own Today button elsewhere. */
    showToday?: boolean;
}

const keyToDate = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
};

const shiftKey = (key: string, days: number) => {
    const d = keyToDate(key);
    d.setDate(d.getDate() + days);
    return localDateKey(d);
};

const describe = (key: string) => {
    const today = localDateKey();
    if (key === today) return "Today";
    if (key === shiftKey(today, -1)) return "Yesterday";
    if (key === shiftKey(today, 1)) return "Tomorrow";
    const d = keyToDate(key);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        ...(sameYear ? {} : { year: "numeric" }),
    });
};

const DateSelector: React.FC<Props> = ({ value, onChange, label = "Date", className = "", showToday = true }) => {
    // the label opens the spin wheels; they can switch to the month calendar
    const [isWheelOpen, setIsWheelOpen] = useState(false);
    const [isCalendarOpen, setIsCalendarOpen] = useState(false);
    const isToday = value === localDateKey();
    const full = keyToDate(value).toLocaleDateString([], {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
    });

    return (
        <div className={`date-selector ${className}`} role="group" aria-label={label}>
            <button
                type="button"
                className="btn btn--secondary btn--icon date-selector-step"
                onClick={() => onChange(shiftKey(value, -1))}
                aria-label="Previous day"
                data-tooltip="Previous day"
            >
                <Icons.ArrowLeft />
            </button>

            <button
                type="button"
                className={`date-selector-label ${isToday ? "is-today" : ""}`}
                onClick={() => setIsWheelOpen(true)}
                aria-haspopup="dialog"
                aria-label={`${full}. Choose a date`}
                data-tooltip={full}
            >
                <Icons.Calendar aria-hidden="true" />
                <span>{describe(value)}</span>
            </button>

            <WheelDateModal
                open={isWheelOpen}
                value={value}
                onClose={() => setIsWheelOpen(false)}
                onPick={onChange}
                onCalendar={() => {
                    setIsWheelOpen(false);
                    setIsCalendarOpen(true);
                }}
            />

            <CalendarModal
                open={isCalendarOpen}
                value={value}
                onClose={() => setIsCalendarOpen(false)}
                onPick={onChange}
            />

            <button
                type="button"
                className="btn btn--secondary btn--icon date-selector-step date-selector-next"
                onClick={() => onChange(shiftKey(value, 1))}
                aria-label="Next day"
                data-tooltip="Next day"
            >
                <Icons.ArrowLeft />
            </button>

            {showToday && !isToday && (
                <button
                    type="button"
                    className="btn btn--link date-selector-today"
                    onClick={() => onChange(localDateKey())}
                >
                    <span>Today</span>
                </button>
            )}
        </div>
    );
};

export default DateSelector;
