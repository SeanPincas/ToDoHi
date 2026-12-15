// =================================================================================
//                            TODO PREVIEW (DASHBOARD)
// =================================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHalfRowCut } from "../../hooks/useHalfRowCut";
import "./TodoPreview.css";

// dnd-kit imports
import {
    DndContext,
    closestCenter,
    PointerSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";

import {
    SortableContext,
    arrayMove,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";

import {
    restrictToVerticalAxis,
    restrictToParentElement,
} from "@dnd-kit/modifiers";

import { useTodo } from "../../context/TodoContext";
import type { Task } from "../../api/taskApi";
import { SortableTaskItem } from "../todo/SortableTaskItem";
import { Icons } from "../../styles/iconLibrary";
import TodoFilterModal from "./TodoFilterModal";
import bougainvilleaImage from "../../assets/bougainvillea.webp";
import {
    getYesterdayTasksPreview,
    REPEAT_REVIEW_REFRESH_EVENT,
    type YesterdayPreviewStatus,
    type YesterdayPreviewTask,
} from "../../utils/repeatReview";

// Task utilities
import {
    TASK_CATEGORIES,
    CATEGORY_LABELS,
    TASK_CATEGORY_ICON_MAP,
    TASK_COLORS,
    resolveTaskContainerColorToHex,
    type TaskCategory,
} from "../../utils/taskUtils";

import "../../styles/ButtonStyles.css"

const TODO_PREVIEW_TABS = ["all", "pending", "completed", "missed"] as const;
type TodoPreviewTab = (typeof TODO_PREVIEW_TABS)[number];

const TODO_PREVIEW_TAB_LABELS: Record<TodoPreviewTab, string> = {
    all: "All",
    pending: "Ongoing",
    completed: "Done",
    missed: "Missed",
};

const YESTERDAY_FILTER_OPTIONS = [
    { value: "hide", label: "Hide" },
    { value: "all", label: "All" },
    { value: "completed", label: "Completed" },
    { value: "failed", label: "Failed" },
] as const;

// ------------------------------ COMPONENT START ------------------------------
/** list order by status: pending, then done, then missed */
const statusRank = (status: Task["status"]): number => (status === "pending" ? 0 : status === "completed" ? 1 : 2);

const TodoPreview: React.FC = () => {
    const {
        filterAll,
        filterPending,
        filterCompleted,
        reorderTasks,
        updateTask,
        openModal,
    } = useTodo();

    // =====================================================================
    //                              UI STATES
    // =====================================================================
    const [activeTab, setActiveTab] = useState<TodoPreviewTab>("all");
    const [activeCategory, setActiveCategory] = useState<"all" | TaskCategory>("all");
    const [activeContainerColor, setActiveContainerColor] = useState<"all" | string>("all");
    const [activeYesterdayFilter, setActiveYesterdayFilter] = useState<YesterdayPreviewStatus>("all");
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const [yesterdayTasks, setYesterdayTasks] = useState<YesterdayPreviewTask[]>([]);

    const [isRearrangeMode, setIsRearrangeMode] = useState(false);
    const [isDeleteMode, setIsDeleteMode] = useState(false);
    const [selectedToDelete, setSelectedToDelete] = useState<string[]>([]);

    // =====================================================================
    //                              FILTER LOGIC
    // =====================================================================
    const getActiveList = (): Task[] => {
        switch (activeTab) {
            case "all": return filterAll;
            case "pending": return filterPending;
            case "completed": return filterCompleted;
            case "missed": return []; // Missed lists last active day's failed tasks only
            default: return filterPending;
        }
    };

    const todayTasks = getActiveList().filter((task) => {
        const categoryMatch = activeCategory === "all" ? true : task.category === activeCategory;
        const colorMatch = activeContainerColor === "all"
            ? true
            : resolveTaskContainerColorToHex(task.containerColor) === resolveTaskContainerColorToHex(activeContainerColor);
        return categoryMatch && colorMatch;
    });

    const filteredYesterdayTasks = useMemo(() => (
        yesterdayTasks.filter((task) => {
            const statusMatch = activeTab === "missed"
                ? task.status === "failed"
                : activeYesterdayFilter === "hide"
                ? false
                : activeYesterdayFilter === "all"
                    ? true
                    : task.status === activeYesterdayFilter;
            const categoryMatch = activeCategory === "all" ? true : task.category === activeCategory;
            const colorMatch = activeContainerColor === "all"
                ? true
                : resolveTaskContainerColorToHex(task.containerColor) === resolveTaskContainerColorToHex(activeContainerColor);
            return statusMatch && categoryMatch && colorMatch;
        })
    ), [activeCategory, activeContainerColor, activeTab, activeYesterdayFilter, yesterdayTasks]);

    // Today's tasks as every mode shows them: pending first, then done, then
    // missed (a stable sort, so each group keeps the saved order). Rearrange
    // mode uses this same order, so the list doesn't change when it opens.
    const prioritizedTodayTasks = useMemo(() => [...todayTasks].sort((a, b) => statusRank(a.status) - statusRank(b.status)), [todayTasks]);

    const displayTasks = useMemo(() => {
        if (isRearrangeMode || isDeleteMode) {
            return prioritizedTodayTasks;
        }

        return [...prioritizedTodayTasks, ...filteredYesterdayTasks];
    }, [filteredYesterdayTasks, isDeleteMode, isRearrangeMode, prioritizedTodayTasks]);

    const colorOptions = Object.entries(TASK_COLORS).flatMap(([colorName, shades]) => ([
        { value: `${colorName}-light`, label: `${colorName} light`, swatch: shades.light },
        { value: `${colorName}-normal`, label: `${colorName} normal`, swatch: shades.normal },
        { value: `${colorName}-dark`, label: `${colorName} dark`, swatch: shades.dark },
    ]));

    const categoryOptions = [
        { value: "all", label: "All", iconKey: "List" as const },
        ...[...TASK_CATEGORIES]
            .sort((a, b) => (a === "others" ? 1 : b === "others" ? -1 : CATEGORY_LABELS[a].localeCompare(CATEGORY_LABELS[b])))
            .map((cat) => ({
                value: cat,
                label: CATEGORY_LABELS[cat],
                iconKey: TASK_CATEGORY_ICON_MAP[cat],
            })),
    ];

    // Preview count for the Filter modal's draft (nothing applies until Done)
    const countForFilters = (draft: { lastDay: YesterdayPreviewStatus; category: string; color: string }) => {
        const matches = (task: Task) =>
            (draft.category === "all" || task.category === draft.category) &&
            (draft.color === "all" ||
                resolveTaskContainerColorToHex(task.containerColor) === resolveTaskContainerColorToHex(draft.color));
        const today = getActiveList().filter(matches).length;
        if (isDeleteMode) return today;
        const yesterday = yesterdayTasks.filter((task) => {
            const statusMatch = activeTab === "missed"
                ? task.status === "failed"
                : draft.lastDay === "hide"
                ? false
                : draft.lastDay === "all"
                    ? true
                    : task.status === draft.lastDay;
            return statusMatch && matches(task);
        }).length;
        return isRearrangeMode ? today : today + yesterday;
    };

    const tabCounts: Record<TodoPreviewTab, number> = {
        all: filterAll.length,
        pending: filterPending.length,
        completed: filterCompleted.length,
        missed: yesterdayTasks.filter((task) => task.status === "failed").length,
    };

    // filters that differ from their defaults (shown on the Filters button)
    const activeFilterCount =
        (activeYesterdayFilter !== "all" ? 1 : 0) +
        (activeCategory !== "all" ? 1 : 0) +
        (activeContainerColor !== "all" ? 1 : 0);

    const closeFilters = useCallback(() => setIsFilterOpen(false), []);

    // scroll-list rule: the last visible task shows half when more are below
    const todoListRef = useRef<HTMLDivElement>(null);
    const todoListHeight = useHalfRowCut(todoListRef, displayTasks.length, ".task-item-container", true);

    useEffect(() => {
        const loadYesterdayTasks = async () => {
            try {
                const preview = await getYesterdayTasksPreview("all");
                setYesterdayTasks(preview);
            } catch (err) {
                console.error("[TodoPreview] Failed loading yesterday tasks preview:", err);
                setYesterdayTasks([]);
            }
        };

        const handleRepeatReviewRefresh = () => {
            loadYesterdayTasks();
        };

        loadYesterdayTasks();
        window.addEventListener(REPEAT_REVIEW_REFRESH_EVENT, handleRepeatReviewRefresh);

        return () => {
            window.removeEventListener(REPEAT_REVIEW_REFRESH_EVENT, handleRepeatReviewRefresh);
        };
    }, []);

    // =====================================================================
    //                            DND-KIT SETUP
    // =====================================================================
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: isRearrangeMode
                ? { distance: 2 }   // short drag threshold when rearranging
                : { distance: 9999 } // effectively disables drag in normal mode
        })
    );
    const [justDropped, setJustDropped] = useState<string | null>(null);
    const dropTimer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(dropTimer.current), []);

    const handleDragEnd = (event: DragEndEvent) => {
        if (!isRearrangeMode) return;

        const { active, over } = event;
        if (!over || active.id === over.id) return;

        // moves happen in the order shown (pending, done, missed), and only
        // within a group: a done task dropped among pending ones would jump
        // back down once the list is sorted again
        const oldIndex = prioritizedTodayTasks.findIndex((t) => t._id === active.id);
        const newIndex = prioritizedTodayTasks.findIndex((t) => t._id === over.id);
        if (oldIndex < 0 || newIndex < 0) return;
        if (statusRank(prioritizedTodayTasks[oldIndex].status) !== statusRank(prioritizedTodayTasks[newIndex].status)) return;

        const newOrder = arrayMove(prioritizedTodayTasks, oldIndex, newIndex);
        reorderTasks(newOrder);
        // the dropped row glows for a moment where it landed
        setJustDropped(String(active.id));
        window.clearTimeout(dropTimer.current);
        dropTimer.current = window.setTimeout(() => setJustDropped(null), 700);
    };

    // =====================================================================
    //                        TOGGLE COMPLETION STATUS
    // =====================================================================
    // A tick is shown for a moment ("tick"), then the row slides out to the
    // right ("leave"), and only then is the status saved and the row moves to
    // its new place (pending first, done after).
    const TICK_MS = 1000;
    const LEAVE_MS = 450;
    const [ticking, setTicking] = useState<Record<string, { status: Task["status"]; phase: "tick" | "leave" }>>({});
    const tickTimers = useRef<number[]>([]);
    useEffect(() => () => tickTimers.current.forEach((t) => window.clearTimeout(t)), []);

    const toggleCompletion = (task: Task) => {
        if (ticking[task._id]) return; // already on its way
        const newStatus: Task["status"] = task.status === "completed" ? "pending" : "completed";
        setTicking((prev) => ({ ...prev, [task._id]: { status: newStatus, phase: "tick" } }));
        tickTimers.current.push(
            window.setTimeout(() => {
                setTicking((prev) => (prev[task._id] ? { ...prev, [task._id]: { ...prev[task._id], phase: "leave" } } : prev));
            }, TICK_MS),
            window.setTimeout(async () => {
                // the row stays folded away until the save lands, then shows in its new place
                await updateTask(task._id, { status: newStatus });
                setTicking((prev) => {
                    const next = { ...prev };
                    delete next[task._id];
                    return next;
                });
            }, TICK_MS + LEAVE_MS)
        );
    };

    // =====================================================================
    //                        DELETE SELECTION TOGGLE
    // =====================================================================
    const toggleDeleteSelection = (taskId: string) => {
        setSelectedToDelete(prev =>
            prev.includes(taskId)
                ? prev.filter((id) => id !== taskId)
                : [...prev, taskId]
        );
    };

    // =====================================================================
    //                        OPEN DELETE CONFIRM MODAL
    // =====================================================================
    const openDeleteConfirm = () => {
        if (selectedToDelete.length === 0) return;

        openModal("deleteConfirm", {
            taskIds: selectedToDelete,
            onAfterDelete: () => {
                setIsDeleteMode(false);
                setSelectedToDelete([]);
            },
        });
    };

    // =====================================================================
    //                        OPEN VIEW TASK MODAL
    // =====================================================================
    const openViewTask = (task: Task) => {
        if (isRearrangeMode || isDeleteMode) return;
        openModal("view", { task });
    };

    // =====================================================================
    //                                 RENDER
    // =====================================================================
    return (
        <div
            className={`todo-preview-container index-card
            ${isDeleteMode ? "delete-mode" : ""}
            ${isRearrangeMode ? "rearrange-mode" : ""}
            `}
        >
            {/* =============================================================== */}
            {/*                          HEADER                                 */}
            {/* =============================================================== */}
            {/* divider tabs sticking up off the card's top edge */}
            <div className="todo-divider-tabs" role="tablist" aria-label="Task status">
                {TODO_PREVIEW_TABS.map((tab) => (
                    <button
                        type="button"
                        key={tab}
                        role="tab"
                        aria-selected={activeTab === tab}
                        className={`todo-divider-tab todo-divider-tab--${tab} ${activeTab === tab ? "is-on" : ""}`}
                        onClick={() => setActiveTab(tab)}
                    >
                        {TODO_PREVIEW_TAB_LABELS[tab]}
                        <span className="todo-divider-tab-count">{tabCounts[tab]}</span>
                    </button>
                ))}
            </div>

            <div className="todo-preview-header">
                <h2 className="todo-preview-title">
                    <Icons.Todo className="todo-preview-title-icon" />
                    <span>To-Do List</span>
                </h2>

                <div
                    aria-hidden="true"
                    className="todo-preview-header-flower sticker sticker--placed"
                    style={{ backgroundImage: `url(${bougainvilleaImage})` }}
                />

                <div className="todo-mode-label-slot">
                    {isDeleteMode && <span className="mode-label delete">Delete Mode</span>}
                    {isRearrangeMode && <span className="mode-label rearrange">Rearrange Mode</span>}
                </div>

                <div className="todo-preview-actions">
                    <button
                        type="button"
                        className={`btn btn--secondary todo-filter-button ${activeFilterCount ? "is-active" : ""}`}
                        onClick={() => setIsFilterOpen(true)}
                        aria-haspopup="dialog"
                        data-tooltip="Filter tasks"
                    >
                        <Icons.Filter aria-hidden="true" />
                        <span>Filters</span>
                        {activeFilterCount > 0 && <span className="todo-filter-button-count">{activeFilterCount}</span>}
                    </button>

                    {/* REARRANGE BUTTON */}
                    <button
                        className={`btn btn--icon btn--primary ${isRearrangeMode ? "is-pressed" : ""}`}
                        aria-pressed={isRearrangeMode}
                        data-tooltip={isRearrangeMode ? "Cancel rearrange" : "Rearrange tasks"}
                        aria-label={isRearrangeMode ? "Cancel rearrange mode" : "Enable rearrange mode"}
                        onClick={() => {
                            setIsRearrangeMode(prev => {
                                const next = !prev;

                                // If turning rearrange mode ON → force delete OFF
                                if (next) {
                                    setIsDeleteMode(false);
                                }

                                return next;
                            });

                            setSelectedToDelete([]);
                        }}
                    >
                        {isRearrangeMode ? <Icons.Close /> : <Icons.Drag />}
                    </button>

                    {/* DELETE BUTTON */}
                    <button
                        className={`btn btn--icon ${isDeleteMode ? "btn--primary" : "btn--danger"}`}
                        aria-label={isDeleteMode ? "Cancel delete mode" : "Delete tasks"}
                        data-tooltip={isDeleteMode ? "Cancel delete" : "Delete tasks"}
                        onClick={() => {
                            setIsDeleteMode(prev => {
                                const next = !prev;

                                // if Turning Delete Mode On > force Rearrange Off
                                if (next) {
                                    setIsRearrangeMode(false);
                                }

                                return next;
                            });

                            setSelectedToDelete([]);
                        }}
                    >
                        {isDeleteMode ? <Icons.Close /> : <Icons.Delete />}
                    </button>
                </div>
            </div>

            <TodoFilterModal
                open={isFilterOpen}
                onClose={closeFilters}
                lastDay={activeYesterdayFilter}
                lastDayOptions={YESTERDAY_FILTER_OPTIONS}
                category={activeCategory}
                categoryOptions={categoryOptions}
                color={activeContainerColor}
                colorOptions={[{ value: "all", label: "All colours" }, ...colorOptions]}
                onApply={(draft) => {
                    setActiveYesterdayFilter(draft.lastDay);
                    setActiveCategory(draft.category as "all" | TaskCategory);
                    setActiveContainerColor(draft.color);
                }}
                countFor={countForFilters}
            />

            {/* =============================================================== */}
            {/*                     TASK LIST + DRAG & DROP                     */}
            {/* =============================================================== */}
            <div className="todo-list-container">
                <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    modifiers={[
                        restrictToVerticalAxis,
                        restrictToParentElement,
                    ]}
                    onDragEnd={handleDragEnd}
                >
                    <SortableContext
                        items={displayTasks.map((t) => t._id)}
                        strategy={verticalListSortingStrategy}
                    >
                        <div
                            ref={todoListRef}
                            className="todo-list"
                            style={todoListHeight ? { height: todoListHeight, maxHeight: todoListHeight, flex: "0 0 auto" } : undefined}
                        >
                            {displayTasks.map(task => {
                                const isYesterdayTask = (task as YesterdayPreviewTask).previewOrigin === "yesterday";
                                const renderKey = isYesterdayTask
                                    ? `${(task as YesterdayPreviewTask).previewSource}:${task._id}`
                                    : task._id;

                                return (
                                <SortableTaskItem
                                    key={renderKey}
                                    task={ticking[task._id] && !isYesterdayTask ? { ...task, status: ticking[task._id].status } : task}
                                    phase={isYesterdayTask ? null : ticking[task._id]?.phase ?? null}
                                    justDropped={justDropped === task._id}
                                    isRearrangeMode={isRearrangeMode}
                                    isDeleteMode={isDeleteMode}
                                    isReadOnly={isYesterdayTask}
                                    badgeLabel={isYesterdayTask ? "Last Active Day" : undefined}
                                    selectedToDelete={selectedToDelete}
                                    toggleDeleteSelection={toggleDeleteSelection}
                                    toggleCompletion={toggleCompletion}
                                    onOpenView={() => openViewTask(task)}
                                />
                                );
                            })}
                        </div>
                    </SortableContext>
                </DndContext>

                {/* ==================== ADD TASK ===================== */}
                {!isDeleteMode && !isRearrangeMode && (
                    <button
                        type="button"
                        className="btn btn--success btn--block todo-list-add-btn"
                        // the Task Presets list first; its own Add Task opens the form
                        onClick={() => openModal("presets")}
                    >
                        <Icons.Add />
                        <span className="todo-main-action-text">Add Task</span>
                    </button>
                )}

                {isDeleteMode && (
                    <button
                        type="button"
                        className="btn btn--danger btn--block todo-list-add-btn todo-list-mode-btn"
                        disabled={selectedToDelete.length === 0}
                        onClick={openDeleteConfirm}
                    >
                        <Icons.Delete />
                        <span className="todo-main-action-text">Delete Selected ({selectedToDelete.length})</span>
                    </button>
                )}

                {!isDeleteMode && isRearrangeMode && (
                    <button
                        type="button"
                        className="btn btn--success btn--block todo-list-add-btn todo-list-mode-btn"
                        onClick={() => {
                            setIsRearrangeMode(false)
                        }}
                    >
                        <Icons.Check />
                        <span className="todo-main-action-text">Confirm order</span>
                    </button>
                )}
            </div>

        </div >
    );
};

export default TodoPreview;
