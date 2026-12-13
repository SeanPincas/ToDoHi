// ============================================================================
// DropdownMenu.tsx
// Reusable custom dropdown with scrollable menu (no layout push)
// ============================================================================

import { useState, useRef, useEffect } from "react";
import { Icons } from "../../../styles/iconLibrary";
import "./DropdownMenu.css";
import type { ReactNode } from "react";

// --------------------------- TYPES ---------------------------

export interface DropdownOption {
    value: string;
    label: string;
    iconKey?: keyof typeof Icons;
    swatch?: string;
}

interface DropdownMenuProps {
    label: string;
    value: string;
    options: DropdownOption[];
    onChange: (value: string) => void;
    maxHeight?: number; // px
    selectedValue?: string;
    menuClassName?: string;
    itemClassName?: string;
    renderValue?: (selected: DropdownOption | null) => ReactNode;
    renderOption?: (option: DropdownOption, isActive: boolean) => ReactNode;
    /** beside the label, e.g. a <GuideButton> */
    labelExtra?: ReactNode;
}

// --------------------------- COMPONENT ---------------------------

const DropdownMenu = ({
    label,
    value,
    options,
    onChange,
    maxHeight = 140,
    selectedValue,
    menuClassName = "",
    itemClassName = "",
    renderValue,
    renderOption,
    labelExtra,
}: DropdownMenuProps) => {
    const [open, setOpen] = useState(false);
    // opens upward when there isn't room below (inside its scrolling box)
    const [upward, setUpward] = useState<number | null>(null);
    const wrapperRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    const toggle = () => {
        if (open) {
            setOpen(false);
            return;
        }
        const trigger = triggerRef.current;
        const wrapper = wrapperRef.current;
        if (trigger && wrapper) {
            // the nearest box that clips (overflow other than visible), else the window
            let clipBottom = window.innerHeight;
            let clipTop = 0;
            for (let el = wrapper.parentElement; el; el = el.parentElement) {
                const style = getComputedStyle(el);
                if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
                    const r = el.getBoundingClientRect();
                    clipBottom = Math.min(clipBottom, r.bottom);
                    clipTop = Math.max(clipTop, r.top);
                    break;
                }
            }
            const t = trigger.getBoundingClientRect();
            const need = Math.min(maxHeight, options.length * 38) + 10;
            const below = clipBottom - t.bottom;
            const above = t.top - clipTop;
            setUpward(below < need && above > below ? wrapper.offsetHeight - trigger.offsetTop + 6 : null);
        }
        setOpen(true);
    };
    const activeValue = selectedValue ?? value;
    const selectedOption = options.find((opt) => opt.value === activeValue) ?? null;

    // ------------------ CLOSE ON OUTSIDE CLICK ------------------
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (
                wrapperRef.current &&
                !wrapperRef.current.contains(e.target as Node)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    // --------------------------- RENDER ---------------------------
    return (
        <div className="dropdown-wrapper" ref={wrapperRef}>
            {label ? (
                labelExtra ? (
                    <div className="dropdown-label-row">
                        <label className="dropdown-label">{label}</label>
                        {labelExtra}
                    </div>
                ) : (
                    <label className="dropdown-label">{label}</label>
                )
            ) : null}

            {/* ---------- CLOSED VIEW ---------- */}
            <button
                type="button"
                ref={triggerRef}
                className="dropdown-trigger"
                onClick={toggle}
            >
                <span className="dropdown-trigger-value-wrap">
                    {renderValue ? renderValue(selectedOption) : <span className="dropdown-trigger-text">{value}</span>}
                </span>
                <Icons.DropdownArrow
                    className={`dropdown-arrow ${open ? "open" : ""}`}
                />
            </button>

            {/* ---------- OPEN MENU ---------- */}
            {open && (
                <div
                    className={`dropdown-menu ${upward !== null ? "dropdown-menu--up" : ""} ${menuClassName}`.trim()}
                    style={{
                        maxHeight: `${maxHeight}px`,
                        ...(upward !== null ? { top: "auto", bottom: `${upward}px` } : {}),
                    }}
                >
                    {options.map((opt) => (
                        <div
                            key={opt.value}
                            className={`dropdown-item ${
                                opt.value === activeValue ? "active" : ""
                            } ${itemClassName}`.trim()}
                            onClick={() => {
                                onChange(opt.value);
                                setOpen(false);
                            }}
                        >
                            {renderOption ? renderOption(opt, opt.value === activeValue) : opt.label}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default DropdownMenu;
