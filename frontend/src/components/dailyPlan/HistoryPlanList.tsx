// ============================================================================
// HistoryPlanList.tsx: the Plan Presets column of the Daily Planner modal.
// Saved plans (one per title, from PlanHistory) to plan again on any day.
// Tap one to open Add Plan filled in; pin favourites to the top; delete.
// ============================================================================

import React, { useMemo, useState } from "react";

import type { PlanPreset } from "../../api/dailyPlanApi";
import { inkFor } from "../../utils/categoryInk";
import { CATEGORY_LABELS, type TaskCategory } from "../../utils/taskUtils";
import { Icons } from "../../styles/iconLibrary";
import { formatLeft } from "./DailyPlanPie";
import { readableInk } from "../../utils/colorInk";

type Sort = "all" | "pinned" | "az";
const SORTS: { value: Sort; label: string }[] = [
    { value: "all", label: "Recent" },
    { value: "pinned", label: "Pinned" },
    { value: "az", label: "A–Z" },
];

interface Props {
    presets: PlanPreset[];
    status: "loading" | "ready" | "error";
    onUse: (preset: PlanPreset) => void;
    onPin: (preset: PlanPreset) => void;
    onDelete: (preset: PlanPreset) => void;
    /** replaces the column title (the planner puts its tabs here) */
    header?: React.ReactNode;
    /** a preset started / stopped being dragged (onto the dial) */
    onDragPreset?: (preset: PlanPreset | null) => void;
}

const HistoryPlanList: React.FC<Props> = ({ presets, status, onUse, onPin, onDelete, header, onDragPreset }) => {
    const [sort, setSort] = useState<Sort>("all");

    const shown = useMemo(() => {
        const list = sort === "pinned" ? presets.filter((p) => p.isFavorite) : [...presets];
        if (sort === "az") list.sort((a, b) => a.title.localeCompare(b.title));
        // pinned ones lead the recent list
        if (sort === "all") list.sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite));
        return list;
    }, [presets, sort]);

    return (
        <section className="planner-col planner-presets" aria-labelledby="planner-presets-title">
            {header ?? (
                <h4 id="planner-presets-title" className="planner-col-title">
                    <span>Plan Presets</span>
                    <small>tap or drag onto the clock</small>
                </h4>
            )}

            <div className="planner-chips" role="radiogroup" aria-label="Sort presets">
                {SORTS.map((option) => (
                    <button
                        type="button"
                        key={option.value}
                        role="radio"
                        aria-checked={sort === option.value}
                        className={`todo-filter-chip ${sort === option.value ? "is-on" : ""}`}
                        onClick={() => setSort(option.value)}
                    >
                        {option.value === "pinned" && <Icons.Star aria-hidden="true" />}
                        {option.label}
                    </button>
                ))}
            </div>

            <ul className="planner-rows planner-preset-list">
                {status === "loading" && presets.length === 0 && <li className="planner-note">Opening presets…</li>}
                {status === "error" && <li className="planner-note">Couldn't load the presets.</li>}
                {status === "ready" && shown.length === 0 && (
                    <li className="planner-note">
                        {sort === "pinned" ? "Nothing pinned yet." : "Plans you save as presets show up here."}
                    </li>
                )}
                {shown.map((preset) => {
                    const ink = inkFor(preset.category);
                    const label = CATEGORY_LABELS[preset.category as TaskCategory] ?? preset.category;
                    return (
                        <li
                            key={preset._id}
                            className="planner-preset"
                            // drag onto the dial to plan it at that time
                            draggable={Boolean(onDragPreset)}
                            onDragStart={(event) => {
                                event.dataTransfer.setData("application/x-todohi-plan-preset", preset._id);
                                event.dataTransfer.setData("text/plain", preset.title);
                                event.dataTransfer.effectAllowed = "copy";
                                onDragPreset?.(preset);
                            }}
                            onDragEnd={() => onDragPreset?.(null)}
                            data-tooltip={onDragPreset ? "Tap to plan it, or drag it onto the clock" : undefined}
                            // a long memo strip filled with the preset's own plan colour; the
                            // writing switches to paper-white on dark colours
                            style={{
                                "--strip": preset.containerColor && !/^#f{3}(f{3})?$/i.test(preset.containerColor) ? preset.containerColor : ink,
                                "--strip-fill": preset.containerColor || "#ffffff",
                                "--strip-ink": readableInk(preset.containerColor || "#ffffff"),
                            } as React.CSSProperties}
                        >
                            <button
                                type="button"
                                className="planner-preset-use"
                                onClick={() => onUse(preset)}
                                data-tooltip="Plan this"
                            >
                                <span className="planner-preset-text">
                                    <b>{preset.title}</b>
                                    <small>
                                        <i style={{ background: ink }} aria-hidden="true" />
                                        {label} · usually {formatLeft(preset.duration)}
                                    </small>
                                </span>
                            </button>
                            <button
                                type="button"
                                className={`planner-icon-btn ${preset.isFavorite ? "is-on" : ""}`}
                                onClick={() => onPin(preset)}
                                aria-pressed={preset.isFavorite}
                                aria-label={preset.isFavorite ? `Unpin ${preset.title}` : `Pin ${preset.title}`}
                                data-tooltip={preset.isFavorite ? "Unpin" : "Pin"}
                            >
                                <Icons.Star aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                className="planner-icon-btn planner-icon-btn--danger"
                                onClick={() => onDelete(preset)}
                                aria-label={`Delete preset ${preset.title}`}
                                data-tooltip="Delete preset"
                            >
                                <Icons.Delete aria-hidden="true" />
                            </button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};

export default HistoryPlanList;
