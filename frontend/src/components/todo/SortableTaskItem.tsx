import "./SortableTaskItem.css";
import type { Task } from "../../api/taskApi";

import { useSortable } from "@dnd-kit/sortable";
import { getTaskItemStyle } from "../../styles/taskStyles";
import {
    getContainerHex,
    getTaskCategoryIconKey,
    getTaskStatusIconKey,
    safeCategoryLabel,
    safeStatusLabel,
} from "../../utils/taskUtils";

import { Icons } from "../../styles/iconLibrary";

interface SortableTaskProps {
    task: Task;
    isRearrangeMode: boolean;
    isDeleteMode: boolean;
    isReadOnly?: boolean;
    badgeLabel?: string;
    selectedToDelete: string[];

    toggleDeleteSelection: (taskId: string) => void;
    toggleCompletion: (task: Task) => void;

    onOpenView: () => void;

    /** after a tick: "tick" shows the new state for a moment, "leave" slides
     *  the row out to the right before it moves to its new place */
    phase?: "tick" | "leave" | null;
    /** just dropped in rearrange mode: a short glow where it landed */
    justDropped?: boolean;
}

export const SortableTaskItem = ({
    task,
    isRearrangeMode,
    isDeleteMode,
    isReadOnly = false,
    badgeLabel,
    selectedToDelete,
    toggleDeleteSelection,
    toggleCompletion,
    onOpenView,
    phase = null,
    justDropped = false,
}: SortableTaskProps) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({
        id: task._id,
        // the other rows glide out of the way, and the dropped one glides home
        transition: { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    });

    const containerStyle = getTaskItemStyle(
        transform,
        transition,
        isDragging,
        task.containerColor,
        task.status,
    );

    const getTaskAccentColor = (containerColor: string) => {
        if (!containerColor) return "var(--text-main)";
        if (containerColor.startsWith("#")) return containerColor;

        const resolved = getContainerHex(containerColor);
        return resolved || "var(--text-main)";
    };

    const accentColor = getTaskAccentColor(task.containerColor);

    // The checkbox circle takes the task colour too, except colours too pale
    // to see on the paper (white, light shades), which keep the ink colour.
    const isTooPale = (hex: string) => {
        const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
        if (!m) return false;
        const full = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
        const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.82;
    };
    const checkboxColor = isTooPale(accentColor) ? undefined : accentColor;
    const CategoryIcon = Icons[getTaskCategoryIconKey(task.category)];
    const StatusIcon = Icons[getTaskStatusIconKey(task.status)];

    const rowStyle = {
        transform: containerStyle.transform,
        transition: containerStyle.transition,
        opacity: containerStyle.opacity,
        color: "var(--text-main)",
    };

    const isSelectedForDelete = selectedToDelete.includes(task._id);

    const handleContainerClick = () => {
        if (isReadOnly) return;
        if (isRearrangeMode) return;

        if (isDeleteMode) {
            toggleDeleteSelection(task._id);
            return;
        }

        onOpenView();
    };

    return (
        <div
            ref={setNodeRef}
            style={rowStyle}
            className={`task-item-container ${phase ? `is-${phase}` : ""} ${isDragging ? "dragging" : ""} ${justDropped ? "just-dropped" : ""} ${isRearrangeMode ? "rearrange-row" : ""} ${isReadOnly ? "read-only-row" : ""}`}
            onClick={handleContainerClick}
        >
            <div className="task-left-section">
                {!isDeleteMode && !isRearrangeMode && (
                    <div
                        className={`task-checkbox ${isReadOnly ? "disabled" : ""}`}
                        style={checkboxColor ? { color: checkboxColor } : undefined}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (isReadOnly) return;
                            toggleCompletion(task);
                        }}
                    >
                        {task.status === "completed" ? (
                            <Icons.Check className={`checkbox-icon completed ${phase ? "is-ticked" : ""}`} />
                        ) : (
                            <Icons.Uncheck className="checkbox-icon" />
                        )}
                    </div>
                )}

                {isDeleteMode && (
                    <div
                        className={`delete-select-circle ${isSelectedForDelete ? "selected" : ""}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleDeleteSelection(task._id);
                        }}
                    >
                        {isSelectedForDelete ? (
                            <Icons.CheckboxDeleteTick className="delete-check-icon" />
                        ) : (
                            <Icons.Uncheck className="delete-check-icon" />
                        )}
                    </div>
                )}

                {isRearrangeMode && !isDeleteMode && (
                    <div className="task-drag-handle" {...attributes} {...listeners}>
                        <Icons.Drag />
                    </div>
                )}
            </div>

            <div className="task-body">
                <p className={`task-title ${task.status}`}>{task.title}</p>

                {badgeLabel && (
                    <span className="task-origin-badge">{badgeLabel}</span>
                )}

                <span
                    className="task-color-line"
                    style={{ backgroundColor: accentColor }}
                    aria-hidden="true"
                    data-tooltip={`Task colour: ${task.containerColor}`}
                />

                <div className="task-subinfo-right">
                    <span className="task-meta-label task-category-label">
                        {safeCategoryLabel(task.category)}
                    </span>

                    <CategoryIcon className="task-meta-icon task-category-icon" />

                    <span className={`task-meta-label task-status-label ${task.status}`}>
                        {safeStatusLabel(task.status)}
                    </span>

                    <StatusIcon className={`task-meta-icon task-status-icon ${task.status}`} />
                </div>
            </div>
        </div>
    );
};
