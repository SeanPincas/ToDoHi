// ============================================================================
// DeleteConfirmModal.tsx: "Delete … tasks?" on a flash card, its danger
// version (design-system/modals.css). Lists what goes, so nothing is deleted
// by surprise. Opened from the To-Do list, a task's details, or the Review
// Last Active Day page (Cancel goes back there).
// ============================================================================
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTodo } from "../../../context/TodoContext";
import { useToast } from "../../../context/ToastContext";
import { Icons } from "../../../styles/iconLibrary";
import { deleteTaskArchiveEntryApi, type Task } from "../../../api/taskApi";
import { resolveTaskContainerColorToHex } from "../../../utils/taskUtils";

import "./DeleteConfirmModal.css";

/** a task shown in the list of what will be deleted */
interface DeleteItem {
    title: string;
    containerColor?: string;
}

const SHOWN = 4; // names listed; the rest are "and N more"

// ------------------------------ COMPONENT ------------------------------
const DeleteConfirmModal: React.FC = () => {
    const { modal, openModal, closeModal, deleteTask, fetchTasks, tasks } = useTodo();
    const toast = useToast();
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const isOpen = modal.isOpen && modal.type === "deleteConfirm";

    useEffect(() => {
        if (!isOpen) return;
        setLoading(false);
        setErrorMsg(null);
    }, [isOpen]);

    const handleCancel = () => {
        if (modal.data?.returnContext) {
            openModal("repeat", modal.data.returnContext);
        } else {
            closeModal();
        }
    };

    // Escape = Cancel
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            if (!loading) handleCancel();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    });

    // ------------------ GUARD ------------------
    if (!isOpen) return null;

    // fromArchive: the ids are Task Archive entries (the last active day review)
    const { taskIds = [], onAfterDelete, fromArchive = false, items: givenItems } = modal.data || {};
    const count = taskIds.length;
    const tasksWord = `${count} ${count === 1 ? "task" : "tasks"}`;

    // what will be deleted: given by the opener, else looked up in the To-Do list
    const items: DeleteItem[] = Array.isArray(givenItems)
        ? givenItems
        : taskIds
              .map((id: string) => tasks.find((task) => task._id === id))
              .filter((task: Task | undefined): task is Task => Boolean(task))
              .map((task: Task) => ({ title: task.title, containerColor: task.containerColor }));
    const shown = items.slice(0, SHOWN);
    const more = count - shown.length;

    // ------------------ CONFIRM DELETE ------------------
    const handleConfirmDelete = async () => {
        if (count === 0 || loading) return;
        setLoading(true);
        setErrorMsg(null);

        try {
            let failed = 0;
            for (const id of taskIds) {
                if (fromArchive) await deleteTaskArchiveEntryApi(id);
                else if (!(await deleteTask(id))) failed++; // the context already said why
            }

            await fetchTasks();
            if (failed > 0) {
                setErrorMsg(failed === count ? "Couldn't delete the tasks. Try again." : `${failed} of ${tasksWord} couldn't be deleted. Try again.`);
                setLoading(false);
                return;
            }

            if (typeof onAfterDelete === "function") {
                await onAfterDelete();
            }

            closeModal();
            toast.success(count === 1 ? "Task deleted" : `${tasksWord} deleted`, count === 1 && items[0]?.title ? `“${items[0].title}” is gone.` : undefined);
        } catch (err) {
            console.error("[DeleteConfirmModal] Failed to delete tasks:", err);
            setErrorMsg("Couldn't delete everything. Try again.");
            setLoading(false);
        }
    };

    // ------------------ RENDER  ------------------
    return createPortal(
        <div className="delete-confirm-overlay" onMouseDown={() => !loading && handleCancel()}>
            <div
                className="flash-card flash-card--ruled flash-card--danger delete-confirm-card"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="delete-confirm-title"
                aria-describedby="delete-confirm-message"
                onMouseDown={(e) => e.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id="delete-confirm-title" className="flash-card-title">
                        <Icons.Delete aria-hidden="true" />
                        <span>{count === 1 ? "Delete this task?" : `Delete ${count} tasks?`}</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon flash-card-close"
                        onClick={handleCancel}
                        disabled={loading}
                        aria-label="Cancel"
                        data-tooltip="Cancel"
                    >
                        <Icons.Close />
                    </button>
                </header>

                {/* what goes: the task names, each with its colour */}
                {shown.length > 0 && (
                    <ul className="delete-confirm-list">
                        {shown.map((item, i) => (
                            <li key={i}>
                                <i style={{ background: resolveTaskContainerColorToHex(item.containerColor || "#ffffff") }} aria-hidden="true" />
                                <span>{item.title}</span>
                            </li>
                        ))}
                        {more > 0 && <li className="is-more">and {more} more</li>}
                    </ul>
                )}

                <p id="delete-confirm-message" className="delete-confirm-warning">
                    <Icons.Warning aria-hidden="true" />
                    <span>{fromArchive ? "They're removed from the archive too. " : ""}This can't be undone.</span>
                </p>

                {errorMsg && (
                    <p className="field-message field-message--danger delete-confirm-error" role="alert">
                        {errorMsg}
                    </p>
                )}

                <div className="flash-card-foot">
                    <button type="button" className="btn btn--ghost" onClick={handleCancel} disabled={loading}>
                        <span>Cancel</span>
                    </button>
                    <button type="button" className="btn btn--danger" onClick={handleConfirmDelete} disabled={loading || count === 0}>
                        <Icons.Delete aria-hidden="true" />
                        <span>{loading ? "Deleting..." : `Delete ${tasksWord}`}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default DeleteConfirmModal;
