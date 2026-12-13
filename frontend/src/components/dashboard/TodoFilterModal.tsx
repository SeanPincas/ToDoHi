import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./TodoFilterModal.css";

import { Icons } from "../../styles/iconLibrary";
import PenSwatch from "../common/penSwatch/PenSwatch";
import type { YesterdayPreviewStatus } from "../../utils/repeatReview";

/* ==========================================================================
   To-Do filters, on a spiral notebook page (design-system/modals.css).
   Taps only change a draft; "Done" applies it. Close, Escape or a tap
   outside discards the draft. "Clear all" resets the draft.
   ========================================================================== */

type IconKey = keyof typeof Icons;

export interface FilterOption {
    value: string;
    label: string;
    iconKey?: IconKey;
    swatch?: string;
}

export interface FilterDraft {
    lastDay: YesterdayPreviewStatus;
    category: string;
    color: string;
}

interface Props {
    open: boolean;
    onClose: () => void;

    lastDay: YesterdayPreviewStatus;
    lastDayOptions: readonly { value: YesterdayPreviewStatus; label: string }[];

    category: string;
    categoryOptions: FilterOption[];

    color: string;
    colorOptions: FilterOption[];

    onApply: (draft: FilterDraft) => void;
    /** modal title (default "Filter tasks") */
    title?: string;
    countFor: (draft: FilterDraft) => number;
}

const TodoFilterModal: React.FC<Props> = ({
    open,
    onClose,
    lastDay,
    lastDayOptions,
    category,
    categoryOptions,
    color,
    colorOptions,
    onApply,
    countFor,
    title = "Filter tasks",
}) => {
    const cardRef = useRef<HTMLDivElement>(null);
    const [draft, setDraft] = useState<FilterDraft>({ lastDay, category, color });

    // Start each opening from the filters currently applied
    useEffect(() => {
        if (open) setDraft({ lastDay, category, color });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const set = (patch: Partial<FilterDraft>) => setDraft((prev) => ({ ...prev, ...patch }));
    const shownCount = countFor(draft);
    const apply = () => {
        onApply(draft);
        onClose();
    };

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

    return createPortal(
        <div className="todo-filter-overlay" onMouseDown={onClose}>
            <div
                ref={cardRef}
                className="spiral-page ruled-paper rule-scope todo-filter-card"
                style={{ "--spiral-rows": lastDayOptions.length > 0 ? 19 : 16 } as React.CSSProperties}
                role="dialog"
                aria-modal="true"
                aria-labelledby="todo-filter-title"
                tabIndex={-1}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="spiral-page-head todo-filter-head">
                    <h3 id="todo-filter-title" className="spiral-page-title todo-filter-title">
                        <Icons.Filter aria-hidden="true" />
                        <span>{title}</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon spiral-page-close"
                        onClick={onClose}
                        aria-label="Close filters"
                        data-tooltip="Close"
                    >
                        <Icons.Close />
                    </button>
                </header>

                <div className="todo-filter-body">
                    {lastDayOptions.length > 0 && (
                    <section className="todo-filter-section" aria-labelledby="todo-filter-lastday">
                        <h4 id="todo-filter-lastday">Last active day</h4>
                        <div className="todo-filter-chips" role="radiogroup" aria-labelledby="todo-filter-lastday">
                            {lastDayOptions.map((option) => (
                                <button
                                    type="button"
                                    key={option.value}
                                    role="radio"
                                    aria-checked={draft.lastDay === option.value}
                                    className={`todo-filter-chip ${draft.lastDay === option.value ? "is-on" : ""}`}
                                    onClick={() => set({ lastDay: option.value })}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>
                    </section>
                    )}

                    <section className="todo-filter-section" aria-labelledby="todo-filter-category">
                        <h4 id="todo-filter-category">Category</h4>
                        <div className="todo-filter-chips" role="radiogroup" aria-labelledby="todo-filter-category">
                            {categoryOptions.map((option) => {
                                const IconComp = option.iconKey ? Icons[option.iconKey] : null;
                                return (
                                    <button
                                        type="button"
                                        key={option.value}
                                        role="radio"
                                        aria-checked={draft.category === option.value}
                                        className={`todo-filter-chip ${draft.category === option.value ? "is-on" : ""}`}
                                        onClick={() => set({ category: option.value })}
                                    >
                                        {IconComp && <IconComp aria-hidden="true" />}
                                        {option.label}
                                    </button>
                                );
                            })}
                        </div>
                    </section>

                    <section className="todo-filter-section" aria-labelledby="todo-filter-color">
                        <h4 id="todo-filter-color">Colour</h4>
                        {/* "All colours" as a chip, then the pens (same picker as Create Task) */}
                        <div className="todo-filter-chips" role="radiogroup" aria-labelledby="todo-filter-color">
                            <button
                                type="button"
                                role="radio"
                                aria-checked={draft.color === "all"}
                                className={`todo-filter-chip ${draft.color === "all" ? "is-on" : ""}`}
                                onClick={() => set({ color: "all" })}
                            >
                                All colours
                            </button>
                        </div>
                        <div className="todo-filter-pens field-box" role="radiogroup" aria-labelledby="todo-filter-color">
                            {colorOptions
                                .filter((option) => option.value !== "all")
                                .map((option, index) => (
                                    <PenSwatch
                                        key={option.value}
                                        color={option.swatch ?? "#ffffff"}
                                        label={option.label}
                                        shape={index}
                                        selected={draft.color === option.value}
                                        onSelect={() => set({ color: option.value })}
                                    />
                                ))}
                        </div>
                    </section>
                </div>

                <div className="todo-filter-foot">
                    <button type="button" className="btn btn--ghost" onClick={() => setDraft({ lastDay: "all", category: "all", color: "all" })}>
                        <span>Clear all</span>
                    </button>
                    <span className="todo-filter-count">
                        {shownCount} {shownCount === 1 ? "task" : "tasks"} shown
                    </span>
                    <button type="button" className="btn btn--success" onClick={apply}>
                        <span>Done</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default TodoFilterModal;
