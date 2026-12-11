// ============================================================================
// Switch.tsx: the standard switch (design-system/switch.css)
// A stitched leather strap with a brass stud and its label ("On" / "Off" by
// default, or your own words, e.g. "Done" / "Ongoing"). A disabled switch
// stays focusable and shows its reason in the project tooltip.
// ============================================================================
import React from "react";

interface SwitchProps {
    checked: boolean;
    onToggle: () => void;
    disabled?: boolean;
    /** why it's disabled (tooltip), e.g. "Missed tasks are locked." */
    disabledReason?: string;
    /** words on the strap */
    onLabel?: string;
    offLabel?: string;
    /** accessible name, when no visible label sits beside it */
    ariaLabel?: string;
    size?: "md" | "sm";
    className?: string;
}

export const Switch: React.FC<SwitchProps> = ({
    checked,
    onToggle,
    disabled = false,
    disabledReason,
    onLabel = "On",
    offLabel = "Off",
    ariaLabel,
    size = "md",
    className = "",
}) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        // aria-disabled (not disabled) keeps it hoverable, so the reason can show
        aria-disabled={disabled || undefined}
        aria-label={ariaLabel}
        data-tooltip={disabled ? disabledReason : undefined}
        className={`switch ${size === "sm" ? "switch--sm" : ""} ${className}`}
        onClick={() => {
            if (!disabled) onToggle();
        }}
    >
        <span className="switch-label">{checked ? onLabel : offLabel}</span>
        <span className="switch-stud" aria-hidden="true" />
    </button>
);

export default Switch;
