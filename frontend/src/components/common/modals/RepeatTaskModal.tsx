// ============================================================================
// RepeatTaskModal.tsx: Review Last Active Day Tasks
// The last active day's finished and missed tasks (Task Archive entries,
// see README "Last Active Day Review"). Tick tasks to bring back as fresh
// tasks today; whatever isn't brought back stays in the Task Archive until
// its retention ends. Spiral notebook page; filters in the shared Filter modal.
// ============================================================================

import React, { useEffect, useMemo, useState } from "react";
import { useTodo } from "../../../context/TodoContext";

import { Icons } from "../../../styles/iconLibrary";
import type { Task } from "../../../api/taskApi";
import {
    getContainerHex,
    getTaskCategoryIconKey,
    getTaskStatusIconKey,
    safeCategoryLabel,
} from "../../../utils/taskUtils";
import {
    markTaskReviewCycleHandled,
    REPEAT_REVIEW_REFRESH_EVENT,
    setTaskReviewSnooze,
} from "../../../utils/repeatReview";
import { CATEGORY_FILTER_OPTIONS, COLOR_FILTER_OPTIONS, matchesTaskFilter } from "../../../utils/taskFilterOptions";
import { isPaleColor } from "../../../utils/colorInk";
import TodoFilterModal, { type FilterDraft } from "../../dashboard/TodoFilterModal";
import { turnClasses, usePageTurn, withoutTurn } from "../../../utils/pageTurn";

import "../../dashboard/TodoFilterModal.css"; // the dashed chips
import "./TaskReviewPages.css";

const TASK_REVIEW_MODAL_SNOOZE_MS = 3 * 60 * 60 * 1000;

type StatusTab = "all" | "completed" | "failed";
const STATUS_TABS: { value: StatusTab; label: string }[] = [
    { value: "all", label: "All" },
    { value: "completed", label: "Done" },
    { value: "failed", label: "Missed" },
];

/** the task's colour as ink (pale or white colours fall back to the pen) */
export const rowInk = (containerColor?: string) => {
    const hex = containerColor?.startsWith("#") ? containerColor : getContainerHex(containerColor ?? "");
    return isPaleColor(hex) ? "var(--ink-pen, #1b2a4a)" : hex;
};

const RepeatTaskModal: React.FC = () => {
    const { modal, openModal, closeModal } = useTodo();

    const [activeTab, setActiveTab] = useState<StatusTab>("all");
    const [filters, setFilters] = useState<{ category: string; color: string }>({ category: "all", color: "all" });
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [snoozeReminder, setSnoozeReminder] = useState(true); // on by default
    const { isTurningAway, turnAway } = usePageTurn();

    const isOpen = modal.isOpen && modal.type === "repeat";
    const modalData = modal.type === "repeat" ? modal.data : null;
    const tasks = (modalData?.tasks ?? []) as Task[];
    const archiveLabel = modalData?.archiveLabel ?? "Task Archive";
    const retentionDays = modalData?.retentionDays ?? 30;
    const reviewSource = modalData?.reviewSource ?? "live";
    const summary = modalData?.summary ?? {
        total: tasks.length,
        completed: tasks.filter((task) => task.status === "completed").length,
        failed: tasks.filter((task) => task.status === "failed").length,
    };

    const visibleTasks = useMemo(
        () => tasks.filter((task) => (activeTab === "all" || task.status === activeTab) && matchesTaskFilter(task, filters)),
        [tasks, activeTab, filters]
    );

    const filterCount = (filters.category !== "all" ? 1 : 0) + (filters.color !== "all" ? 1 : 0);

    useEffect(() => {
        if (isOpen) setSnoozeReminder(true);
    }, [isOpen]);

    const handleDismiss = () => {
        if (snoozeReminder) setTaskReviewSnooze(TASK_REVIEW_MODAL_SNOOZE_MS);
        closeModal();
    };

    // Escape dismisses (the Filter modal closes itself first)
    useEffect(() => {
        if (!isOpen || isFilterOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") handleDismiss();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, isFilterOpen, snoozeReminder]);

    if (!isOpen) return null;

    const turn = turnClasses(modalData?.turnIn, isTurningAway);

    const toggleTask = (taskId: string) => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(taskId)) next.delete(taskId);
            else next.add(taskId);
            return next;
        });
    };

    const allVisibleSelected = visibleTasks.length > 0 && visibleTasks.every((task) => selected.has(task._id));
    const toggleAllVisible = () => {
        setSelected((prev) => {
            const next = new Set(prev);
            visibleTasks.forEach((task) => (allVisibleSelected ? next.delete(task._id) : next.add(task._id)));
            return next;
        });
    };

    const handleViewTask = (task: Task) => {
        openModal("view", { task, returnTo: "repeat", returnContext: withoutTurn(modal.data) });
    };

    const handleDeleteAll = () => {
        openModal("deleteConfirm", {
            taskIds: tasks.map((task) => task._id),
            items: tasks.map((task) => ({ title: task.title, containerColor: task.containerColor })),
            // the review lists Task Archive entries: delete those, not live tasks
            fromArchive: reviewSource === "archive",
            cycleKey: modalData?.cycleKey,
            returnContext: withoutTurn(modal.data),
            onAfterDelete: async () => {
                if (modalData?.cycleKey) markTaskReviewCycleHandled(modalData.cycleKey);
                window.dispatchEvent(new CustomEvent(REPEAT_REVIEW_REFRESH_EVENT));
            },
        });
    };

    const handleRepeatAll = () => {
        openModal("repeatConfirm", {
            mode: "repeatAll",
            allTaskIds: tasks.map((task) => task._id),
            cycleKey: modalData?.cycleKey,
            reviewSource,
            returnContext: withoutTurn(modal.data),
        });
    };

    const handleConfirmSelected = () => {
        if (selected.size === 0) return;
        openModal("repeatConfirm", {
            mode: "confirmSelected",
            selectedIds: Array.from(selected),
            allTaskIds: tasks.map((task) => task._id),
            cycleKey: modalData?.cycleKey,
            reviewSource,
            returnContext: withoutTurn(modal.data),
        });
    };

    return (
        <>
        <div className={`review-overlay ${turn.overlay}`} onMouseDown={handleDismiss}>
            <div
                className={`spiral-page ruled-paper rule-scope review-page ${turn.page}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="review-title"
                style={{ "--spiral-rows": 23 } as React.CSSProperties}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="spiral-page-head">
                    <h3 id="review-title" className="spiral-page-title">
                        <Icons.Repeat aria-hidden="true" />
                        <span>Review Last Active Day</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon spiral-page-close"
                        onClick={handleDismiss}
                        aria-label="Close"
                        data-tooltip="Close"
                    >
                        <Icons.Close />
                    </button>
                </header>

                {/* INTRO: two ruled lines */}
                <p className="review-intro">
                    Select the tasks to bring back as fresh tasks today. The rest stay in the <strong>{archiveLabel}</strong> for{" "}
                    <strong>{retentionDays} days</strong>, then delete themselves.
                </p>

                {/* SUMMARY: one line */}
                <p className="review-summary">
                    <span className="review-stamp"><b>{summary.total}</b> tasks</span>
                    <span className="review-stamp review-stamp--completed"><Icons.Check aria-hidden="true" /><b>{summary.completed}</b> done</span>
                    <span className="review-stamp review-stamp--failed"><Icons.Warning aria-hidden="true" /><b>{summary.failed}</b> missed</span>
                    {selected.size > 0 && <span className="review-summary-note">{selected.size} selected</span>}
                </p>

                {/* TOOLBAR: status chips | select all, filters */}
                <div className="review-toolbar">
                    <div className="todo-filter-chips" role="radiogroup" aria-label="Show">
                        {STATUS_TABS.map((tab) => (
                            <button
                                type="button"
                                key={tab.value}
                                role="radio"
                                aria-checked={activeTab === tab.value}
                                className={`todo-filter-chip ${activeTab === tab.value ? "is-on" : ""}`}
                                onClick={() => setActiveTab(tab.value)}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                    {/* centre of the row: the way to the other page */}
                    <div className="review-jump">
                        <button
                            type="button"
                            className="btn btn--primary"
                            onClick={() =>
                                turnAway(() =>
                                    openModal("taskArchive", { returnTo: "repeat", returnContext: withoutTurn(modal.data), turnIn: "forward" })
                                )
                            }
                            disabled={isTurningAway}
                            data-tooltip="Every archived task"
                        >
                            <Icons.Archive aria-hidden="true" />
                            <span>Task Archive</span>
                        </button>
                    </div>
                    <div className="review-tools">
                        <button
                            type="button"
                            className={`btn btn--secondary btn--icon ${allVisibleSelected ? "is-pressed" : ""}`}
                            onClick={toggleAllVisible}
                            disabled={visibleTasks.length === 0}
                            aria-pressed={allVisibleSelected}
                            aria-label={allVisibleSelected ? "Clear selection" : "Select all shown"}
                            data-tooltip={allVisibleSelected ? "Clear selection" : "Select all shown"}
                        >
                            <Icons.Confirm />
                        </button>
                        <button
                            type="button"
                            className={`btn btn--secondary ${filterCount ? "is-pressed" : ""}`}
                            onClick={() => setIsFilterOpen(true)}
                            data-tooltip="Filter by category and colour"
                        >
                            <Icons.Filter aria-hidden="true" />
                            <span>Filters</span>
                            {filterCount > 0 && <span className="review-badge">{filterCount}</span>}
                        </button>
                    </div>
                </div>

                {/* THE LIST: one task per ruled line */}
                <ul className="review-list">
                    {visibleTasks.length === 0 && (
                        <li className="review-empty">{modalData?.loadError ?? (tasks.length ? "No tasks match these filters." : "Nothing to review from the last active day.")}</li>
                    )}
                    {visibleTasks.map((task) => {
                        const isSelected = selected.has(task._id);
                        const CategoryIcon = Icons[getTaskCategoryIconKey(task.category)];
                        const StatusIcon = Icons[getTaskStatusIconKey(task.status)];
                        const isDone = task.status === "completed";
                        return (
                            <li
                                key={task._id}
                                className={`review-row ${isSelected ? "is-selected" : ""}`}
                                style={{ "--row-ink": rowInk(task.containerColor) } as React.CSSProperties}
                                onClick={() => handleViewTask(task)}
                            >
                                <input
                                    type="checkbox"
                                    checked={isSelected}
                                    aria-label={`Select ${task.title}`}
                                    onClick={(event) => event.stopPropagation()}
                                    onChange={() => toggleTask(task._id)}
                                />
                                <span className="review-row-title">{task.title}</span>
                                <span className="review-row-meta review-row-meta--category">
                                    <CategoryIcon aria-hidden="true" />
                                    <span>{safeCategoryLabel(task.category)}</span>
                                </span>
                                <span className={`review-row-meta review-row-status ${isDone ? "is-completed" : "is-failed"}`}>
                                    <StatusIcon aria-hidden="true" />
                                    <span>{isDone ? "Done" : "Missed"}</span>
                                </span>
                            </li>
                        );
                    })}
                </ul>

                {/* FOOT: the red line, then the tick / hint line, then the buttons */}
                <div className="review-foot">
                <label className="review-tick">
                    <input type="checkbox" checked={snoozeReminder} onChange={(event) => setSnoozeReminder(event.target.checked)} />
                    <span>Remind me again in 3 hours?</span>
                </label>

                {/* BUTTONS: quiet left, the day's choices right */}
                <div className="review-actions">
                    <button type="button" className="btn btn--ghost" onClick={handleDismiss}>
                        <span>Later</span>
                    </button>
                    <div className="review-actions-end">
                        <button type="button" className="btn btn--danger" onClick={handleDeleteAll} disabled={tasks.length === 0}>
                            <Icons.Delete aria-hidden="true" />
                            <span>Delete All</span>
                        </button>
                        <button type="button" className="btn btn--success" onClick={handleRepeatAll} disabled={tasks.length === 0}>
                            <Icons.Repeat aria-hidden="true" />
                            <span>Repeat All</span>
                        </button>
                        <button type="button" className="btn btn--primary" onClick={handleConfirmSelected} disabled={selected.size === 0}>
                            <Icons.Confirm aria-hidden="true" />
                            <span>Repeat Selected{selected.size ? ` (${selected.size})` : ""}</span>
                        </button>
                    </div>
                </div>
                </div>
            </div>
        </div>

        {/* outside the overlay: its backdrop clicks must not dismiss the review */}
        <TodoFilterModal
                open={isFilterOpen}
                onClose={() => setIsFilterOpen(false)}
                title="Filter review"
                lastDay="all"
                lastDayOptions={[]}
                category={filters.category}
                categoryOptions={CATEGORY_FILTER_OPTIONS}
                color={filters.color}
                colorOptions={COLOR_FILTER_OPTIONS}
                onApply={(draft: FilterDraft) => setFilters({ category: draft.category, color: draft.color })}
                countFor={(draft) =>
                    tasks.filter((task) => (activeTab === "all" || task.status === activeTab) && matchesTaskFilter(task, draft)).length
                }
            />
        </>
    );
};

export default RepeatTaskModal;
