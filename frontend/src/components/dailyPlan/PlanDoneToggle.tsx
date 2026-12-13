// ============================================================================
// PlanDoneToggle: the round tick in front of a plan (dashboard card, planner).
// Empty ring in the plan's ink = not done; filled with a tick = done.
// Done is always the user's call: a plan whose time has passed stays unticked.
// ============================================================================
import React from "react";
import { Icons } from "../../styles/iconLibrary";

interface Props {
    done: boolean;
    ink: string;
    title: string;
    onToggle: () => void;
    disabled?: boolean;
    /** can't be changed (not today): stays focusable, the reason in the tooltip */
    locked?: boolean;
    lockedReason?: string;
}

const PlanDoneToggle: React.FC<Props> = ({ done, ink, title, onToggle, disabled = false, locked = false, lockedReason }) => (
    <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mark ${title} not done` : `Mark ${title} done`}
        aria-disabled={locked || undefined}
        data-tooltip={locked ? lockedReason : undefined}
        className={`plan-done-toggle ${done ? "is-done" : ""} ${locked ? "is-locked" : ""}`}
        style={{ "--plan-ink": ink } as React.CSSProperties}
        disabled={disabled}
        onClick={(event) => {
            event.stopPropagation();
            if (!locked) onToggle();
        }}
    >
        {done && <Icons.Confirm aria-hidden="true" />}
    </button>
);

export default PlanDoneToggle;
