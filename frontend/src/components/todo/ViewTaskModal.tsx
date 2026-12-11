// ============================================================================
// ViewTaskModal.tsx: a task's details on a spiral notebook page.
// Coloured by the task's own colour field. From the To-Do list it can mark
// the task done / ongoing, edit or delete it; opened from the review or the
// Task Archive it is read-only and returns there.
// ============================================================================
import React, { useEffect, useState } from "react";
import { useTodo } from "../../context/TodoContext";

import { Icons } from "../../styles/iconLibrary";
import { Switch } from "../common/switch/Switch";
import { PEN_ZIGZAGS } from "../common/penSwatch/PenSwatch";
import { isPaleColor } from "../../utils/colorInk";
import "../common/modals/TaskReviewPages.css"; // the washi tape stamps
import "./ViewTaskPage.css";

// Utilities
import {
    formatDateTime,
    getTaskCategoryIconKey,
    getContainerHex,
    getTaskStatusIconKey,
    safeCategoryLabel,
    toggleStatus,
    createStatusLock,
    type TaskStatus,
} from "../../utils/taskUtils";


const ViewTaskModal = () => {

    const { modal, closeModal, updateTask, openModal } = useTodo();
    // ====================== 1️⃣ EXTRACT DATA (NO RETURNS) ======================
    const task = modal?.data?.task ?? null;
    const returnTo = modal?.data?.returnTo ?? null;
    const returnContext = modal?.data?.returnContext ?? null;
    // ====================== 2️⃣ HOOKS (SAFE DEFAULTS) ==========================
    const [localStatus, setLocalStatus] = useState<TaskStatus>("pending");

    // Anti-spam lock (prevents rapid status toggling)
    const lock = createStatusLock(300);

    // ====================== 3️⃣ SYNC EFFECT ===================================
    useEffect(() => {
        if (!task) return;
        setLocalStatus(task.status);
    }, [task?.status])

    // Escape closes (returns to the review / archive when it came from there)
    useEffect(() => {
        if (!modal.isOpen || modal.type !== "view") return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            if (returnTo === "repeat") openModal("repeat", returnContext);
            else if (returnTo === "taskArchive") openModal("taskArchive", returnContext);
            else closeModal();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [modal.isOpen, modal.type, returnTo, returnContext, openModal, closeModal]);

    // ====================== 4️⃣ GUARD (RETURNS ALLOWED HERE) ====================
    if (!modal.isOpen || modal.type !== "view" || !task) return null;

    const isFailed = localStatus === "failed";
    const isFromRepeat = returnTo === "repeat";
    const isLiveTaskView = !isFromRepeat && returnTo !== "taskArchive";
    const shouldShowRepeatedAt = returnTo === "repeat" || returnTo === "taskArchive";
    // The task's own colour field runs through the page: the tape across the
    // top, the title line, the category stamp, the pen strokes beside each
    // detail and the notes outline. White / very pale colours fall back to ink
    // where a line must stay visible; the swatch still shows the real colour.
    const taskHex = task.containerColor?.startsWith("#") ? task.containerColor : getContainerHex(task.containerColor ?? "");
    const isPale = isPaleColor(taskHex);
    const taskInk = isPale ? "#1b2a4a" : taskHex;
    const repeatedAtValue = task.repeatedAt ?? null;
    const CategoryIcon = Icons[getTaskCategoryIconKey(task.category)];
    const StatusIcon = Icons[getTaskStatusIconKey(localStatus)];

    // ====================== HANDLERS ==========================================
    const handleToggleStatus = async () => {
        if (!lock()) return;

        const newStatus = toggleStatus(localStatus);

        setLocalStatus(newStatus);

        await updateTask(task._id, { status: newStatus });
    };

    const handleClose = () => {
        if (returnTo === "repeat") {
            openModal("repeat", returnContext);
        } else if (returnTo === "taskArchive") {
            openModal("taskArchive", returnContext);
        } else {
            closeModal();
        }
    };

    const statusText = localStatus === "completed" ? "Done" : localStatus === "failed" ? "Missed" : "Ongoing";
    const details: { label: string; value: string | null; show: boolean }[] = [
        { label: "Created", value: task.createdAt ?? null, show: true },
        { label: "Due", value: task.deadline ?? null, show: true },
        { label: "Done", value: task.completedAt ?? null, show: localStatus === "completed" || Boolean(task.completedAt) },
        { label: "Missed", value: task.failedAt ?? null, show: localStatus === "failed" || Boolean(task.failedAt) },
        { label: "Repeated", value: repeatedAtValue, show: shouldShowRepeatedAt },
    ];
    const notes = task.description?.trim();

    return (
        <div className="view-task-overlay" onMouseDown={handleClose}>
            <div
                className="spiral-page ruled-paper rule-scope view-task-page"
                role="dialog"
                aria-modal="true"
                aria-labelledby="view-task-title"
                style={{ "--spiral-rows": 18, "--task-ink": taskInk, "--task-color": taskHex || "#ffffff" } as React.CSSProperties}
                onMouseDown={(event) => event.stopPropagation()}
            >
                {/* a strip of washi tape in the task's colour across the top */}
                <span className="view-task-tape" aria-hidden="true" />

                <header className="spiral-page-head">
                    <h3 id="view-task-title" className="spiral-page-title view-task-title">
                        <CategoryIcon aria-hidden="true" />
                        <span className="view-task-name">{task.title}</span>
                        {/* the task colour as a pen line, beside the name */}
                        <span className="view-task-swatch" data-tooltip="Task colour" aria-label="Task colour">
                            <svg viewBox="0 0 36 20" aria-hidden="true">
                                <path className="view-task-swatch-edge" d={PEN_ZIGZAGS[0]} />
                                <path d={PEN_ZIGZAGS[0]} stroke={taskHex || "#ffffff"} />
                            </svg>
                        </span>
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

                {/* STATUS: [tape]   CATEGORY: [tape]  (under the task-colour line) */}
                <div className="view-task-stamps">
                    <span className="field-title">Status</span>
                    <span className={`review-stamp view-task-stamp--${localStatus}`}>
                        <StatusIcon aria-hidden="true" />
                        <b>{statusText}</b>
                    </span>
                    <span className="field-title">Category</span>
                    <span className="review-stamp view-task-stamp--category">
                        <CategoryIcon aria-hidden="true" />
                        <b>{safeCategoryLabel(task.category)}</b>
                    </span>
                </div>

                {/* DETAILS: one per ruled line */}
                <dl className="view-task-details">
                    {details.filter((d) => d.show).map((d) => (
                        <div key={d.label} className="view-task-detail">
                            <dt className="field-title">{d.label}</dt>
                            <dd className={d.value ? "" : "is-empty"}>{d.value ? formatDateTime(d.value) : "—"}</dd>
                        </div>
                    ))}
                </dl>

                {/* NOTES: written straight on the ruled lines */}
                <div className="view-task-notes-head">
                    <span className="field-title">Notes</span>
                </div>
                <div className={`view-task-notes ${notes ? "" : "is-empty"}`}>
                    {notes || "No notes for this task."}
                </div>

                {/* FOOT: red line, then the actions */}
                <div className="view-task-actions">
                    {isLiveTaskView ? (
                        <>
                            {/* the standard switch: Done / Ongoing (missed tasks are locked) */}
                            <span className="view-task-switch">
                                <Switch
                                    checked={localStatus === "completed"}
                                    onToggle={handleToggleStatus}
                                    disabled={isFailed}
                                    disabledReason="Missed tasks are locked."
                                    onLabel="Done"
                                    offLabel={isFailed ? "Missed" : "Ongoing"}
                                    ariaLabel="Task done"
                                />
                            </span>
                            <div className="view-task-actions-end">
                                <button
                                    type="button"
                                    className="btn btn--secondary"
                                    onClick={() => openModal("edit", { task, returnTo: "view" })}
                                >
                                    <Icons.Edit aria-hidden="true" />
                                    <span>Edit</span>
                                </button>
                                <button
                                    type="button"
                                    className="btn btn--danger btn--icon"
                                    onClick={() => openModal("deleteConfirm", { taskIds: [task._id] })}
                                    aria-label="Delete task"
                                    data-tooltip="Delete task"
                                >
                                    <Icons.Delete />
                                </button>
                            </div>
                        </>
                    ) : (
                        <div className="view-task-actions-end">
                            <button type="button" className="btn btn--ghost" onClick={handleClose}>
                                <Icons.ArrowLeft aria-hidden="true" />
                                <span>{returnTo === "taskArchive" ? "Back to Archive" : "Back to Review"}</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default ViewTaskModal;
