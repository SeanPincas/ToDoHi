// ============================================================================
// AssistantUsageRing.tsx: the small ring in the typing box (like Claude's
// context ring). It fills as today's AI is used up. Hover (mouse) or click /
// tap opens a card that speaks one language, what's LEFT: AI left today (%),
// then AI answers and quick questions left as plain counts.
// ============================================================================
import React, { useEffect, useId, useRef, useState } from "react";

import type { AssistantRemaining } from "../../api/assistantApi";

interface Props {
    remaining: AssistantRemaining | null;
    isGuest: boolean;
}

/**
 * AI left today, 0-100: the lower of "answers left" and "AI words left"
 * (long answers use more words, so either can run out first). One number,
 * so the ring and the card never disagree.
 */
const aiLeftPct = (r: AssistantRemaining | null): number => {
    if (!r) return 100;
    const answers = r.ai.limit > 0 ? (100 * r.ai.remaining) / r.ai.limit : 0;
    return Math.round(Math.min(100, Math.max(0, Math.min(answers, r.aiTokens.percentLeft))));
};

const tone = (pct: number) => (pct >= 90 ? "danger" : pct >= 70 ? "warn" : "ok");

const Ring: React.FC<{ pct: number; size: number; stroke: number }> = ({ pct, size, stroke }) => {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    return (
        <svg className="assistant-ring-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
            <circle className="assistant-ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
            <circle
                className="assistant-ring-fill"
                cx={size / 2}
                cy={size / 2}
                r={r}
                strokeWidth={stroke}
                strokeDasharray={`${(c * pct) / 100} ${c}`}
            />
        </svg>
    );
};

const AssistantUsageRing: React.FC<Props> = ({ remaining, isGuest }) => {
    const [open, setOpen] = useState(false);
    const [pinned, setPinned] = useState(false); // opened by a click: stays until closed
    const wrapRef = useRef<HTMLDivElement>(null);
    const cardId = useId();
    const left = aiLeftPct(remaining);
    const pct = 100 - left; // the ring fills as it's used up
    const aiDone = Boolean(remaining) && (remaining!.ai.remaining <= 0 || left <= 0);
    const quickDone = Boolean(remaining) && remaining!.free.remaining <= 0;

    // close on Esc or a click outside
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                setOpen(false);
                setPinned(false);
            }
        };
        const onDown = (event: MouseEvent | TouchEvent) => {
            if (!wrapRef.current?.contains(event.target as Node)) {
                setOpen(false);
                setPinned(false);
            }
        };
        document.addEventListener("keydown", onKey, true);
        document.addEventListener("mousedown", onDown);
        document.addEventListener("touchstart", onDown);
        return () => {
            document.removeEventListener("keydown", onKey, true);
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("touchstart", onDown);
        };
    }, [open]);

    const hoverCapable = () => window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

    return (
        <div
            ref={wrapRef}
            className={`assistant-usage assistant-usage--${tone(pct)}`}
            onMouseEnter={() => { if (hoverCapable()) setOpen(true); }}
            onMouseLeave={() => { if (hoverCapable() && !pinned) setOpen(false); }}
        >
            <button
                type="button"
                className="assistant-ring-btn"
                aria-label={`Todo-kun today: ${left}% of AI left`}
                aria-expanded={open}
                aria-controls={cardId}
                onClick={() => {
                    if (open && pinned) {
                        setOpen(false);
                        setPinned(false);
                    } else {
                        setOpen(true);
                        setPinned(true);
                    }
                }}
            >
                <Ring pct={pct} size={26} stroke={3.4} />
            </button>

            {open && (
                <div id={cardId} className="assistant-usage-card" role="dialog" aria-label="Todo-kun today">
                    <div className="assistant-usage-head">
                        <Ring pct={pct} size={40} stroke={4.5} />
                        <div>
                            <strong>AI left today</strong>
                            <span>{left}%</span>
                        </div>
                    </div>
                    {remaining ? (
                        <dl className="assistant-usage-rows">
                            <div>
                                <dt>AI answers</dt>
                                <dd><b>{Math.max(0, remaining.ai.remaining)}</b> of {remaining.ai.limit} left</dd>
                            </div>
                            <div>
                                <dt>Quick questions</dt>
                                <dd><b>{Math.max(0, remaining.free.remaining)}</b> of {remaining.free.limit} left</dd>
                            </div>
                        </dl>
                    ) : (
                        <p className="assistant-usage-note">Checking today's use…</p>
                    )}
                    <p className="assistant-usage-note">
                        Quick questions are instant answers about your tasks and plans. AI answers handle everything else.
                    </p>
                    <p className="assistant-usage-note">
                        {aiDone && quickDone
                            ? "Both are used up for today. "
                            : aiDone
                                ? "AI answers are used up; quick questions still work. "
                                : quickDone
                                    ? "Quick questions are used up for today. "
                                    : ""}
                        Everything resets at midnight.{isGuest ? " Sign up for more." : ""}
                    </p>
                </div>
            )}
        </div>
    );
};

export default AssistantUsageRing;
