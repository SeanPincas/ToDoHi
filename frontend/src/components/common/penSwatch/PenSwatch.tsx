import React from "react";
import "./PenSwatch.css";

/* ==========================================================================
   PenSwatch: a task colour shown as a pen zigzag (a marker line climbing to
   the right, like testing a pen in the margin). The chosen one is circled by
   hand: an ink loop tilted to the north-east whose two ends cross.
   Used by every task colour picker (Create Task, Filter tasks).
   ========================================================================== */

export const PEN_ZIGZAGS = [
    "M2 17 L9 10 L14 14 L21 6 L26 10 L34 2",
    "M2 16 L8 12 L13 15 L20 7 L25 11 L34 3",
    "M2 18 L10 11 L15 13 L22 5 L27 9 L34 1",
];

export const PEN_CIRCLE = "M13.2 9.8 L15.7 8.3 L18.1 7.0 L20.7 5.9 L23.2 5.0 L25.7 4.4 L28.2 4.0 L30.5 3.6 L32.8 3.2 L35.1 3.1 L37.4 3.1 L39.5 3.3 L41.5 3.7 L43.4 4.3 L45.2 5.1 L46.7 6.1 L48.1 7.3 L49.2 8.6 L50.1 10.0 L50.8 11.5 L51.2 13.2 L51.4 14.9 L51.3 16.7 L51.0 18.6 L50.4 20.4 L49.6 22.2 L48.5 24.1 L47.2 25.8 L45.8 27.5 L44.1 29.1 L42.2 30.6 L40.3 32.0 L38.1 33.3 L35.9 34.3 L33.7 35.2 L31.3 36.0 L29.0 36.5 L26.7 36.8 L24.4 37.0 L22.2 36.9 L20.1 36.6 L18.0 36.2 L16.2 35.5 L14.5 34.7 L13.0 33.7 L11.7 32.5 L10.6 31.2 L9.7 29.7 L9.1 28.1 L8.7 26.5 L8.6 24.7 L8.7 22.9 L9.1 21.1 L9.7 19.2 L10.6 17.4 L11.7 15.6 L13.1 13.8 L14.6 12.1 L16.1 10.4 L17.7 8.7 L19.6 7.0 L21.7 5.4 L23.9 3.9 L26.4 2.5 L29.0 1.3";

interface Props {
    color: string;
    label: string;
    selected: boolean;
    /** which zigzag shape (alternate down a column) */
    shape?: number;
    onSelect: () => void;
    className?: string;
}

const PenSwatch: React.FC<Props> = ({ color, label, selected, shape = 0, onSelect, className = "" }) => (
    <button
        type="button"
        role="radio"
        aria-checked={selected}
        aria-label={label}
        data-tooltip={label}
        className={`pen-swatch ${selected ? "is-on" : ""} ${className}`}
        onClick={onSelect}
    >
        <svg className="pen-swatch-zigzag" viewBox="0 0 36 20" aria-hidden="true">
            <path className="pen-swatch-edge" d={PEN_ZIGZAGS[shape % PEN_ZIGZAGS.length]} />
            <path className="pen-swatch-ink" d={PEN_ZIGZAGS[shape % PEN_ZIGZAGS.length]} stroke={color} />
        </svg>
        {selected && (
            <svg className="pen-swatch-circle" viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden="true">
                <path d={PEN_CIRCLE} />
            </svg>
        )}
    </button>
);

export default PenSwatch;
