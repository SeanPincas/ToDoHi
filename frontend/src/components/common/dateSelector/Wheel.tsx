import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

/* ---------------------------------------------------------------------------
   One wheel column: a scroll-snapped list. Settling the scroll picks the
   centred row; a tap, the arrow keys, or dragging with the mouse moves it.
   --------------------------------------------------------------------------- */
export const WHEEL_ITEM = 38; // one wheel row, px
export const WHEEL_ROWS = 5; // rows shown (odd: the middle one is picked)

interface WheelProps {
    label: string;
    items: string[];
    index: number;
    onChange: (index: number) => void;
    className?: string;
    /** a small unit label beside the picked row, e.g. "HR" */
    unit?: string;
}

const Wheel: React.FC<WheelProps> = ({ label, items, index, onChange, className = "", unit }) => {
    const ref = useRef<HTMLUListElement>(null);
    const settle = useRef<number | undefined>(undefined);
    const [live, setLive] = useState(index); // the row in the band while spinning

    // follow the picked index (first open, or a change from another column)
    useLayoutEffect(() => {
        const list = ref.current;
        if (!list) return;
        setLive(index);
        if (Math.round(list.scrollTop / WHEEL_ITEM) !== index) list.scrollTop = index * WHEEL_ITEM;
    }, [index, items.length]);

    const onScroll = () => {
        const list = ref.current;
        if (!list) return;
        const at = Math.min(items.length - 1, Math.max(0, Math.round(list.scrollTop / WHEEL_ITEM)));
        setLive(at);
        window.clearTimeout(settle.current);
        settle.current = window.setTimeout(() => {
            if (at !== index) onChange(at);
        }, 120);
    };

    useEffect(() => () => window.clearTimeout(settle.current), []);

    const goTo = (i: number) => {
        const next = Math.min(items.length - 1, Math.max(0, i));
        ref.current?.scrollTo({ top: next * WHEEL_ITEM, behavior: "smooth" });
    };

    // ---- drag with the mouse (touch already scrolls on its own) ----
    const drag = useRef<{ id: number; y: number; top: number; lastY: number; lastT: number; v: number; moved: boolean } | null>(null);
    const [dragging, setDragging] = useState(false);
    const justDragged = useRef(false);

    const onPointerDown = (event: React.PointerEvent<HTMLUListElement>) => {
        const list = ref.current;
        if (!list || event.pointerType !== "mouse" || event.button !== 0) return;
        drag.current = { id: event.pointerId, y: event.clientY, top: list.scrollTop, lastY: event.clientY, lastT: event.timeStamp, v: 0, moved: false };
    };

    const onPointerMove = (event: React.PointerEvent<HTMLUListElement>) => {
        const d = drag.current;
        const list = ref.current;
        if (!d || !list || event.pointerId !== d.id) return;
        const dy = event.clientY - d.y;
        if (!d.moved) {
            if (Math.abs(dy) < 4) return; // a tap, not a drag
            d.moved = true;
            setDragging(true); // snapping off while the hand holds it
            list.setPointerCapture(event.pointerId);
        }
        const dt = Math.max(1, event.timeStamp - d.lastT);
        d.v = 0.8 * ((event.clientY - d.lastY) / dt) + 0.2 * d.v; // px per ms, smoothed
        d.lastY = event.clientY;
        d.lastT = event.timeStamp;
        list.scrollTop = d.top - dy;
    };

    const endDrag = (event: React.PointerEvent<HTMLUListElement>) => {
        const d = drag.current;
        const list = ref.current;
        drag.current = null;
        if (!d || !list || !d.moved) return;
        if (list.hasPointerCapture(event.pointerId)) list.releasePointerCapture(event.pointerId);
        justDragged.current = true; // the click after a drag must not pick a row
        window.setTimeout(() => (justDragged.current = false), 0);
        // a flick keeps spinning a little, then lands on a row
        const fling = event.timeStamp - d.lastT < 80 ? -d.v * 160 : 0;
        setDragging(false);
        goTo(Math.round((list.scrollTop + fling) / WHEEL_ITEM));
    };

    return (
        <div className={`wheel ${className}`}>
            {unit && <span className="wheel-unit" aria-hidden="true">{unit}</span>}
            <ul
                ref={ref}
                className={`wheel-list${dragging ? " is-dragging" : ""}`}
                role="listbox"
                aria-label={label}
                aria-activedescendant={`wheel-${label}-${live}`}
                tabIndex={0}
                onScroll={onScroll}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onDragStart={(event) => event.preventDefault()}
                onKeyDown={(event) => {
                    if (event.key === "ArrowDown") { event.preventDefault(); goTo(live + 1); }
                    if (event.key === "ArrowUp") { event.preventDefault(); goTo(live - 1); }
                }}
            >
                {items.map((item, i) => (
                    <li
                        key={item + i}
                        id={`wheel-${label}-${i}`}
                        role="option"
                        aria-selected={i === live}
                        className={`wheel-item ${i === live ? "is-on" : ""} ${Math.abs(i - live) === 1 ? "is-near" : ""}`}
                        onClick={() => !justDragged.current && goTo(i)}
                    >
                        <span>{item}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default Wheel;
