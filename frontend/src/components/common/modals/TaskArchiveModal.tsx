import React, { useEffect, useMemo, useState } from "react";
import { useAuthContext } from "../../../context/AuthContext";
import { useTodo } from "../../../context/TodoContext";
import {
    deleteTaskArchiveEntryApi,
    getRepeatReviewApi,
    getTaskArchiveApi,
    repeatTaskArchiveEntryApi,
    type TaskArchiveEntry,
} from "../../../api/taskApi";
import { Icons } from "../../../styles/iconLibrary";
import {
    getTaskCategoryIconKey,
    getTaskStatusIconKey,
    safeCategoryLabel,
} from "../../../utils/taskUtils";
import { REPEAT_REVIEW_REFRESH_EVENT } from "../../../utils/repeatReview";
import { CATEGORY_FILTER_OPTIONS, COLOR_FILTER_OPTIONS, matchesTaskFilter } from "../../../utils/taskFilterOptions";
import TodoFilterModal from "../../dashboard/TodoFilterModal";
import { rowInk } from "./RepeatTaskModal";
import { turnClasses, usePageTurn, withoutTurn } from "../../../utils/pageTurn";

import "../../dashboard/TodoFilterModal.css"; // the dashed chips
import "./TaskReviewPages.css";

type ArchiveStatusTab = "all" | "completed" | "failed";
type ArchiveDaysLeftSort = "none" | "highToLow" | "lowToHigh";
type ArchiveSelectionMode = "none" | "repeat" | "delete";
type ArchiveLayoutMode = "list" | "grid";

const ARCHIVE_TABS: ArchiveStatusTab[] = ["all", "completed", "failed"];

const ARCHIVE_TAB_LABELS: Record<ArchiveStatusTab, string> = {
    all: "All",
    completed: "Done",
    failed: "Missed",
};

const TaskArchiveModal: React.FC = () => {
    const { refreshUser } = useAuthContext();
    const { modal, closeModal, fetchTasks, openModal } = useTodo();

    const [entries, setEntries] = useState<TaskArchiveEntry[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
    const [busyBulkAction, setBusyBulkAction] = useState<"repeat" | "delete" | null>(null);
    const [selectionMode, setSelectionMode] = useState<ArchiveSelectionMode>("none");
    const [selectedArchiveIds, setSelectedArchiveIds] = useState<Set<string>>(new Set());

    const [activeTab, setActiveTab] = useState<ArchiveStatusTab>("all");
    const [filters, setFilters] = useState<{ category: string; color: string }>({ category: "all", color: "all" });
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const { isTurningAway, turnAway } = usePageTurn();
    const [daysLeftSort, setDaysLeftSort] = useState<ArchiveDaysLeftSort>("none");
    const [layoutMode, setLayoutMode] = useState<ArchiveLayoutMode>("list");

    const isOpen = modal.isOpen && modal.type === "taskArchive";
    const modalData = modal.type === "taskArchive" ? modal.data ?? {} : {};

    const loadArchive = async () => {
        try {
            setLoading(true);
            setError("");

            const response = await getTaskArchiveApi({
                archiveType: "all",
                limit: 200,
            });

            setEntries(response.entries);
        } catch (err) {
            console.error("[TaskArchiveModal] Failed loading archive:", err);
            setError("Could not load the archive right now.");
            setEntries([]);
        } finally {
            setLoading(false);
        }
    };

    const getDaysLeftValue = (retentionDeleteAt?: string | null) => {
        if (!retentionDeleteAt) return Number.POSITIVE_INFINITY;

        const diffMs = new Date(retentionDeleteAt).getTime() - Date.now();
        return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    };

    const filteredEntries = useMemo(() => {
        const nextEntries = entries.filter((entry) => {
            const statusMatch = activeTab === "all" ? true : entry.archiveType === activeTab;
            return statusMatch && matchesTaskFilter(entry, filters);
        });

        if (daysLeftSort === "none") return nextEntries;

        return [...nextEntries].sort((a, b) => {
            const aDaysLeft = getDaysLeftValue(a.retentionDeleteAt);
            const bDaysLeft = getDaysLeftValue(b.retentionDeleteAt);

            return daysLeftSort === "highToLow"
                ? bDaysLeft - aDaysLeft
                : aDaysLeft - bDaysLeft;
        });
    }, [entries, activeTab, filters, daysLeftSort]);

    const summary = useMemo(() => ({
        total: entries.length,
        completed: entries.filter((entry) => entry.archiveType === "completed").length,
        failed: entries.filter((entry) => entry.archiveType === "failed").length,
    }), [entries]);

    const actionableArchiveEntries = useMemo(
        () => filteredEntries,
        [filteredEntries]
    );

    useEffect(() => {
        if (!isOpen) return;
        setActiveTab("all");
        setFilters({ category: "all", color: "all" });
        setDaysLeftSort("none");
        setLayoutMode("list");
        setSelectionMode("none");
        setSelectedArchiveIds(new Set());
        loadArchive();
    }, [isOpen]);

    useEffect(() => {
        if (selectionMode === "none") return;

        const visibleIds = new Set(filteredEntries.map((entry) => entry._id));
        setSelectedArchiveIds((prev) => {
            const next = new Set(Array.from(prev).filter((id) => visibleIds.has(id)));
            return next.size === prev.size ? prev : next;
        });
    }, [filteredEntries, selectionMode]);

    const handleClose = () => {
        if (modalData?.returnTo === "repeat" && modalData?.returnContext) {
            // back to the review: this page turns over, like any next page
            const context = modalData.returnContext;
            turnAway(() => openModal("repeat", { ...context, turnIn: "forward" }));
            return;
        }

        closeModal();
    };

    const handleViewEntry = (entry: TaskArchiveEntry) => {
        openModal("view", {
            task: {
                _id: entry._id,
                userId: entry.userId,
                title: entry.title,
                description: entry.description ?? "",
                category: entry.category,
                status: entry.archiveType,
                completedAt: entry.completedAt ?? null,
                failedAt: entry.failedAt ?? null,
                repeatedAt: entry.repeatedAt ?? null,
                createdAt: entry.createdAt,
                updatedAt: entry.archivedAt,
                deadline: entry.deadline ?? null,
                orderIndex: entry.orderIndex ?? 0,
                isExpired: entry.isExpired,
                memoId: entry.memoId ?? null,
                containerColor: entry.containerColor,
            },
            returnTo: "taskArchive",
            returnContext: withoutTurn(modal.data),
        });
    };

    // Escape closes (the Filter modal closes itself first)
    useEffect(() => {
        if (!isOpen || isFilterOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") handleClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, isFilterOpen]);

    if (!isOpen) return null;

    const getDaysLeftLabel = (retentionDeleteAt?: string | null) => {
        if (!retentionDeleteAt) return "No expiry";

        const diffDays = getDaysLeftValue(retentionDeleteAt);
        return `${diffDays} day${diffDays === 1 ? "" : "s"} left`;
    };

    const handleToggleDaysLeftSort = () => {
        setDaysLeftSort((prev) => {
            if (prev === "none") return "highToLow";
            if (prev === "highToLow") return "lowToHigh";
            return "none";
        });
    };

    const handleToggleLayoutMode = () => {
        setLayoutMode((prev) => (prev === "list" ? "grid" : "list"));
    };

    const handleOpenReviewLastActiveDayTasks = async () => {
        // Always turns to the review page: with nothing to review it says so,
        // instead of the button silently doing nothing.
        let review: Awaited<ReturnType<typeof getRepeatReviewApi>> | null = null;
        try {
            review = await getRepeatReviewApi();
        } catch (err) {
            console.error("[TaskArchiveModal] Failed loading the last active day review:", err);
        }

        // this page turns over onto the review
        turnAway(() => openModal("repeat", {
            tasks: review?.tasks ?? [],
            cycleKey: review?.cycleKey,
            retentionDays: review?.retentionDays ?? 30,
            archiveLabel: review?.archiveLabel ?? "Task Archive",
            reviewSource: review?.reviewSource ?? "archive",
            summary: review?.summary ?? { total: 0, completed: 0, failed: 0 },
            loadError: review ? undefined : "Couldn't load the last active day.",
            turnIn: "forward",
        }));
    };

    const handleRepeatEntry = async (archiveEntryId: string) => {
        try {
            setBusyEntryId(archiveEntryId);
            await repeatTaskArchiveEntryApi(archiveEntryId);
            await Promise.all([fetchTasks(), refreshUser(), loadArchive()]);
            window.dispatchEvent(new CustomEvent(REPEAT_REVIEW_REFRESH_EVENT));
        } catch (err) {
            console.error("[TaskArchiveModal] Failed repeating archive entry:", err);
        } finally {
            setBusyEntryId(null);
        }
    };

    const handleDeleteEntry = async (archiveEntryId: string) => {
        try {
            setBusyEntryId(archiveEntryId);
            await deleteTaskArchiveEntryApi(archiveEntryId);
            await Promise.all([refreshUser(), loadArchive()]);
            window.dispatchEvent(new CustomEvent(REPEAT_REVIEW_REFRESH_EVENT));
        } catch (err) {
            console.error("[TaskArchiveModal] Failed deleting archive entry:", err);
        } finally {
            setBusyEntryId(null);
        }
    };

    const handleBulkRepeat = async () => {
        if (selectedArchiveIds.size === 0 || busyBulkAction) return;

        try {
            setBusyBulkAction("repeat");
            for (const archiveEntryId of selectedArchiveIds) {
                await repeatTaskArchiveEntryApi(archiveEntryId);
            }
            await Promise.all([fetchTasks(), refreshUser(), loadArchive()]);
            window.dispatchEvent(new CustomEvent(REPEAT_REVIEW_REFRESH_EVENT));
        } catch (err) {
            console.error("[TaskArchiveModal] Failed bulk repeating archive entries:", err);
        } finally {
            setBusyBulkAction(null);
            setSelectionMode("none");
            setSelectedArchiveIds(new Set());
        }
    };

    const handleBulkDelete = async () => {
        if (selectedArchiveIds.size === 0 || busyBulkAction) return;

        try {
            setBusyBulkAction("delete");
            for (const archiveEntryId of selectedArchiveIds) {
                await deleteTaskArchiveEntryApi(archiveEntryId);
            }
            await Promise.all([refreshUser(), loadArchive()]);
            window.dispatchEvent(new CustomEvent(REPEAT_REVIEW_REFRESH_EVENT));
        } catch (err) {
            console.error("[TaskArchiveModal] Failed bulk deleting archive entries:", err);
        } finally {
            setBusyBulkAction(null);
            setSelectionMode("none");
            setSelectedArchiveIds(new Set());
        }
    };

    const toggleSelectionMode = (mode: Exclude<ArchiveSelectionMode, "none">) => {
        setSelectedArchiveIds(new Set());
        setSelectionMode((prev) => prev === mode ? "none" : mode);
    };

    const toggleArchiveSelection = (archiveEntryId: string) => {
        if (selectionMode === "none") return;

        setSelectedArchiveIds((prev) => {
            const next = new Set(prev);
            if (next.has(archiveEntryId)) {
                next.delete(archiveEntryId);
            } else {
                next.add(archiveEntryId);
            }
            return next;
        });
    };

    const turn = turnClasses(modalData?.turnIn, isTurningAway);
    const filterCount = (filters.category !== "all" ? 1 : 0) + (filters.color !== "all" ? 1 : 0);
    const busy = busyBulkAction !== null;
    const sortLabel =
        daysLeftSort === "highToLow" ? "Most days left first" : daysLeftSort === "lowToHigh" ? "Fewest days left first" : "Sort by days left";

    return (
        <>
        <div className={`review-overlay ${turn.overlay}`} onMouseDown={handleClose}>
            <div
                className={`spiral-page ruled-paper rule-scope review-page archive-page ${turn.page}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="archive-title"
                style={{ "--spiral-rows": 23 } as React.CSSProperties}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="spiral-page-head">
                    <h3 id="archive-title" className="spiral-page-title">
                        <Icons.Archive aria-hidden="true" />
                        <span>Task Archive</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon spiral-page-close"
                        onClick={handleClose}
                        aria-label="Close"
                        data-tooltip="Close"
                    >
                        <Icons.Close />
                    </button>
                </header>

                <p className="review-intro">
                    Finished and missed tasks rest here until their days run out, then delete themselves. Bring any back as a fresh
                    task, or delete it now.
                </p>

                <p className="review-summary">
                    <span className="review-stamp"><b>{summary.total}</b> archived</span>
                    <span className="review-stamp review-stamp--completed"><Icons.Check aria-hidden="true" /><b>{summary.completed}</b> done</span>
                    <span className="review-stamp review-stamp--failed"><Icons.Warning aria-hidden="true" /><b>{summary.failed}</b> missed</span>
                    {selectionMode !== "none" && (
                        <span className="review-summary-note">
                            {selectedArchiveIds.size} selected to {selectionMode === "repeat" ? "repeat" : "delete"}
                        </span>
                    )}
                </p>

                <div className="review-toolbar">
                    <div className="todo-filter-chips" role="radiogroup" aria-label="Show">
                        {ARCHIVE_TABS.map((tab) => (
                            <button
                                type="button"
                                key={tab}
                                role="radio"
                                aria-checked={activeTab === tab}
                                className={`todo-filter-chip ${activeTab === tab ? "is-on" : ""}`}
                                onClick={() => setActiveTab(tab)}
                            >
                                {ARCHIVE_TAB_LABELS[tab]}
                            </button>
                        ))}
                    </div>
                    {/* centre of the row: the way to the other page */}
                    <div className="review-jump">
                        <button
                            type="button"
                            className="btn btn--primary"
                            onClick={handleOpenReviewLastActiveDayTasks}
                            disabled={loading || busy || busyEntryId !== null || isTurningAway}
                            data-tooltip="Back to the last active day's tasks"
                        >
                            <Icons.Repeat aria-hidden="true" />
                            <span>Review Last Active Day</span>
                        </button>
                    </div>
                    <div className="review-tools">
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
                        <button
                            type="button"
                            className={`btn btn--secondary btn--icon ${daysLeftSort !== "none" ? "is-pressed" : ""}`}
                            onClick={handleToggleDaysLeftSort}
                            aria-label={sortLabel}
                            data-tooltip={sortLabel}
                        >
                            {daysLeftSort === "none" ? <Icons.Clock /> : <Icons.ArrowUp className={daysLeftSort === "highToLow" ? "is-flipped" : ""} />}
                        </button>
                        <button
                            type="button"
                            className="btn btn--secondary btn--icon"
                            onClick={handleToggleLayoutMode}
                            aria-label={layoutMode === "grid" ? "Show as a list" : "Show as cards"}
                            data-tooltip={layoutMode === "grid" ? "Show as a list" : "Show as cards"}
                        >
                            {layoutMode === "grid" ? <Icons.Todo /> : <Icons.Shapes />}
                        </button>
                        <button
                            type="button"
                            className={`btn btn--success btn--icon ${selectionMode === "repeat" ? "is-pressed" : ""}`}
                            onClick={() => toggleSelectionMode("repeat")}
                            disabled={actionableArchiveEntries.length === 0 || busy}
                            aria-pressed={selectionMode === "repeat"}
                            aria-label={selectionMode === "repeat" ? "Stop selecting" : "Select several to repeat"}
                            data-tooltip={selectionMode === "repeat" ? "Stop selecting" : "Select several to repeat"}
                        >
                            {selectionMode === "repeat" ? <Icons.Close /> : <Icons.Repeat />}
                        </button>
                        <button
                            type="button"
                            className={`btn btn--danger btn--icon ${selectionMode === "delete" ? "is-pressed" : ""}`}
                            onClick={() => toggleSelectionMode("delete")}
                            disabled={actionableArchiveEntries.length === 0 || busy}
                            aria-pressed={selectionMode === "delete"}
                            aria-label={selectionMode === "delete" ? "Stop selecting" : "Select several to delete"}
                            data-tooltip={selectionMode === "delete" ? "Stop selecting" : "Select several to delete"}
                        >
                            {selectionMode === "delete" ? <Icons.Close /> : <Icons.Delete />}
                        </button>
                    </div>
                </div>

                <ul className={`review-list ${layoutMode === "grid" ? "is-grid" : ""}`}>
                    {loading && entries.length === 0 && <li className="review-empty">Opening the archive…</li>}
                    {!loading && error && <li className="review-empty">{error}</li>}
                    {!loading && !error && filteredEntries.length === 0 && (
                        <li className="review-empty">{entries.length ? "No archived tasks match these filters." : "The archive is empty."}</li>
                    )}
                    {!error && filteredEntries.map((entry) => {
                        const CategoryIcon = Icons[getTaskCategoryIconKey(entry.category)];
                        const StatusIcon = Icons[getTaskStatusIconKey(entry.archiveType)];
                        const isDone = entry.archiveType === "completed";
                        const isBusy = busyEntryId === entry._id;
                        const picking = selectionMode !== "none";
                        const isSelected = selectedArchiveIds.has(entry._id);
                        const daysLeft = getDaysLeftValue(entry.retentionDeleteAt);
                        return (
                            <li
                                key={entry._id}
                                className={`review-row ${isSelected ? "is-selected" : ""}`}
                                style={{ "--row-ink": rowInk(entry.containerColor) } as React.CSSProperties}
                                onClick={() => (picking ? toggleArchiveSelection(entry._id) : handleViewEntry(entry))}
                            >
                                {picking && (
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        aria-label={`Select ${entry.title}`}
                                        onClick={(event) => event.stopPropagation()}
                                        onChange={() => toggleArchiveSelection(entry._id)}
                                    />
                                )}
                                <span className="review-row-title">{entry.title}</span>
                                <span className="review-row-meta review-row-meta--category">
                                    <CategoryIcon aria-hidden="true" />
                                    <span>{safeCategoryLabel(entry.category)}</span>
                                </span>
                                <span className={`review-row-meta review-row-status ${isDone ? "is-completed" : "is-failed"}`}>
                                    <StatusIcon aria-hidden="true" />
                                    <span>{isDone ? "Done" : "Missed"}</span>
                                </span>
                                <span className={`review-row-meta review-row-days ${daysLeft <= 2 ? "is-soon" : ""}`}>
                                    <Icons.Clock aria-hidden="true" />
                                    <span>{getDaysLeftLabel(entry.retentionDeleteAt)}</span>
                                </span>
                                {!picking && (
                                    <span className="review-row-actions">
                                        <button
                                            type="button"
                                            className="review-icon-btn review-icon-btn--repeat"
                                            disabled={isBusy}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                handleRepeatEntry(entry._id);
                                            }}
                                            aria-label={`Repeat ${entry.title} today`}
                                            data-tooltip="Repeat today"
                                        >
                                            <Icons.Repeat aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            className="review-icon-btn review-icon-btn--delete"
                                            disabled={isBusy}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                handleDeleteEntry(entry._id);
                                            }}
                                            aria-label={`Delete ${entry.title}`}
                                            data-tooltip="Delete now"
                                        >
                                            <Icons.Delete aria-hidden="true" />
                                        </button>
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>

                {/* FOOT: the red line, then the tick / hint line, then the buttons */}
                <div className="review-foot">
                {/* one-line hint in place of the review page's tick */}
                <p className="review-tick archive-hint">
                    <Icons.Info aria-hidden="true" />
                    <span>
                        {selectionMode === "none"
                            ? "Tap a task to read it. Use the green or red buttons above to select several at once."
                            : "Tap tasks to select them, then press the button on the right."}
                    </span>
                </p>

                <div className="review-actions">
                    <div className="review-actions-end">
                        {selectionMode === "repeat" && (
                            <button type="button" className="btn btn--success" disabled={selectedArchiveIds.size === 0 || busy} onClick={handleBulkRepeat}>
                                <Icons.Repeat aria-hidden="true" />
                                <span>{busyBulkAction === "repeat" ? "Repeating…" : `Repeat Selected (${selectedArchiveIds.size})`}</span>
                            </button>
                        )}
                        {selectionMode === "delete" && (
                            <button type="button" className="btn btn--danger" disabled={selectedArchiveIds.size === 0 || busy} onClick={handleBulkDelete}>
                                <Icons.Delete aria-hidden="true" />
                                <span>{busyBulkAction === "delete" ? "Deleting…" : `Delete Selected (${selectedArchiveIds.size})`}</span>
                            </button>
                        )}
                        {selectionMode === "none" && (
                            <button type="button" className="btn btn--ghost" onClick={handleClose}>
                                <span>Close</span>
                            </button>
                        )}
                    </div>
                </div>
                </div>
            </div>
        </div>

        {/* outside the overlay: its backdrop clicks must not close the archive */}
        <TodoFilterModal
            open={isFilterOpen}
            onClose={() => setIsFilterOpen(false)}
            title="Filter archive"
            lastDay="all"
            lastDayOptions={[]}
            category={filters.category}
            categoryOptions={CATEGORY_FILTER_OPTIONS}
            color={filters.color}
            colorOptions={COLOR_FILTER_OPTIONS}
            onApply={(draft) => setFilters({ category: draft.category, color: draft.color })}
            countFor={(draft) =>
                entries.filter((entry) => (activeTab === "all" || entry.archiveType === activeTab) && matchesTaskFilter(entry, draft)).length
            }
        />
        </>
    );
};

export default TaskArchiveModal;
