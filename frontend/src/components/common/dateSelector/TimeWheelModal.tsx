import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./CalendarModal.css"; // the torn receipt paper, red lines and footer
import "./WheelDateModal.css"; // the wheels

import { Icons } from "../../../styles/iconLibrary";
import { useTimeFormat } from "../../../utils/timeFormat";
import Wheel, { WHEEL_ITEM, WHEEL_ROWS } from "./Wheel";

/* ==========================================================================
   TimeWheelModal: a spin-wheel time picker on the torn receipt paper:
   Hour | Minute (24-hour), or Hour | Minute | AM-PM when the user's Time
   Format is 12-hour. It always hands back "HH:mm". Nothing changes until
   "Select Time"; Cancel or a tap outside keeps the old time.
   ========================================================================== */

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i === 0 ? 12 : i)); // 12, 1 … 11
const MERIDIEM = ["AM", "PM"];

const parse = (hhmm: string, fallback: string) => {
    const [h, m] = (hhmm || fallback).split(":").map(Number);
    return { h: Number.isFinite(h) ? h : 0, m: Number.isFinite(m) ? m : 0 };
};

const nowHHMM = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

interface Props {
    open: boolean;
    /** "HH:mm", or "" for none yet */
    value: string;
    /** where the wheels start when value is empty (default: now) */
    fallback?: string;
    title: string;
    onClose: () => void;
    onPick: (hhmm: string) => void;
    /** open inside this box (e.g. Todo-kun's chat panel) instead of over the whole page */
    within?: HTMLElement | null;
}

const TimeWheelModal: React.FC<Props> = ({ open, value, fallback, title, onClose, onPick, within }) => {
    const cardRef = useRef<HTMLDivElement>(null);
    const twelve = useTimeFormat() === "12h";
    const [pick, setPick] = useState(() => parse(value, fallback ?? nowHHMM()));

    useEffect(() => {
        if (open) setPick(parse(value, fallback ?? nowHHMM()));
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

    if (!open) return null;

    const hhmm = `${HOURS[pick.h]}:${MINUTES[pick.m]}`;

    return createPortal(
        <div
            className={`calendar-overlay${within ? " is-within" : ""}`}
            onMouseDown={onClose}
            onKeyDown={(event) => {
                // Escape closes only the wheel, not the box it opened in
                if (event.key === "Escape") {
                    event.stopPropagation();
                    onClose();
                }
            }}
        >
            <div className="calendar-card-wrap" onMouseDown={(event) => event.stopPropagation()}>
                <div
                    ref={cardRef}
                    className="flash-card calendar-card wheel-card wheel-card--time"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="time-wheel-title"
                    tabIndex={-1}
                >
                    <header className="flash-card-head">
                        <h3 id="time-wheel-title" className="flash-card-title">
                            <Icons.Clock aria-hidden="true" />
                            <span>{title}</span>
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


                    <div className="wheel-set wheel-set--time" style={{ "--wheel-item": `${WHEEL_ITEM}px`, "--wheel-rows": WHEEL_ROWS } as React.CSSProperties}>
                        <span className="wheel-band" aria-hidden="true" />
                        {twelve ? (
                            <Wheel
                                label="Hour"
                                unit="HR"
                                items={HOURS_12}
                                index={pick.h % 12}
                                onChange={(i) => setPick((p) => ({ ...p, h: i + (p.h >= 12 ? 12 : 0) }))}
                                className="wheel--hour"
                            />
                        ) : (
                            <Wheel label="Hour" unit="HR" items={HOURS} index={pick.h} onChange={(i) => setPick((p) => ({ ...p, h: i }))} className="wheel--hour" />
                        )}
                        <span className="wheel-colon" aria-hidden="true">:</span>
                        <Wheel label="Minute" unit="MIN" items={MINUTES} index={pick.m} onChange={(i) => setPick((p) => ({ ...p, m: i }))} className="wheel--minute" />
                        {twelve && (
                            <Wheel
                                label="AM or PM"
                                items={MERIDIEM}
                                index={pick.h >= 12 ? 1 : 0}
                                onChange={(i) => setPick((p) => ({ ...p, h: (p.h % 12) + (i === 1 ? 12 : 0) }))}
                                className="wheel--meridiem"
                            />
                        )}
                    </div>

                    <div className="flash-card-foot calendar-foot">
                        <button type="button" className="btn btn--ghost" onClick={onClose}>
                            <span>Cancel</span>
                        </button>
                        <button type="button" className="btn btn--success" onClick={() => { onPick(hhmm); onClose(); }}>
                            <span>Select Time</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        within ?? document.body
    );
};

export default TimeWheelModal;
