// ============================================================================
// AssistantUsageRing.tsx: the small ring in the typing box (like Claude's
// context ring). It fills as today's AI tokens are used; the character count
// sits under it. Hover (mouse) or click / tap opens a card with the details:
// AI today %, AI answers left, quick questions left.
// ============================================================================
import React, { useEffect, useId, useRef, useState } from "react";

import type { AssistantRemaining } from "../../api/assistantApi";

interface Props {
    remaining: AssistantRemaining | null;
    isGuest: boolean;
    /** characters typed / allowed, shown under the ring */
    length: number;
    maxLength: number;
}

const usedPct = (r: AssistantRemaining | null): number =>
    r ? Math.min(100, Math.max(0, 100 - r.aiTokens.percentLeft)) : 0;

/** share of one allowance already used today */
const allowancePct = (a: { limit: number; remaining: number } | undefined): number =>
    a && a.limit > 0 ? Math.round((100 * (a.limit - a.remaining)) / a.limit) : 0;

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

const AssistantUsageRing: React.FC<Props> = ({ remaining, isGuest, length, maxLength }) => {
    const [open, setOpen] = useState(false);
    const [pinned, setPinned] = useState(false); // opened by a click: stays until closed
    const wrapRef = useRef<HTMLDivElement>(null);
    const cardId = useId();
    const pct = usedPct(remaining);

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
                aria-label={`AI usage today: ${pct}% used`}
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
            <span className={`assistant-count ${length > maxLength * 0.9 ? "is-near" : ""}`} aria-live="off">
                {length}/{maxLength}
            </span>

            {open && (
                <div id={cardId} className="assistant-usage-card" role="dialog" aria-label="AI usage today">
                    <div className="assistant-usage-head">
                        <Ring pct={pct} size={40} stroke={4.5} />
                        <div>
                            <strong>Today's AI use</strong>
                            <span>{pct}% used</span>
                        </div>
                    </div>
                    {remaining ? (
                        <dl className="assistant-usage-rows">
                            <div>
                                <dt>AI answers left</dt>
                                <dd><small>{allowancePct(remaining.ai)}% used</small><b>{remaining.ai.remaining} of {remaining.ai.limit}</b></dd>
                            </div>
                            <div>
                                <dt>Quick questions left</dt>
                                <dd><small>{allowancePct(remaining.free)}% used</small><b>{remaining.free.remaining} of {remaining.free.limit}</b></dd>
                            </div>
                        </dl>
                    ) : (
                        <p className="assistant-usage-note">Checking today's use…</p>
                    )}
                    <p className="assistant-usage-note">
                        {pct >= 100 ? "AI answers are done for today. Quick questions still work. " : ""}
                        Resets at midnight.{isGuest ? " Sign up for more." : ""}
                    </p>
                </div>
            )}
        </div>
    );
};

export default AssistantUsageRing;
