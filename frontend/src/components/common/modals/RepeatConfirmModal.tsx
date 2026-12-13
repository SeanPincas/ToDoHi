// ============================================================================
// RepeatConfirmModal.tsx: "Repeat … tasks?" on a flash card (the small-modal
// standard in design-system/modals.css). Opened from the Review Last Active
// Day page; Cancel goes back to it, Yes repeats the tasks and closes both.
// ============================================================================
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAuthContext } from "../../../context/AuthContext";
import { useTodo } from "../../../context/TodoContext";
import { useToast } from "../../../context/ToastContext";
import { completeRepeatReviewApi, repeatTaskApi, repeatTaskArchiveEntryApi } from "../../../api/taskApi";
import { Icons } from "../../../styles/iconLibrary";
import {
    markTaskReviewCycleHandled,
    REPEAT_REVIEW_REFRESH_EVENT,
} from "../../../utils/repeatReview";

import "./RepeatConfirmModal.css";

// ------------------------------ TYPES ------------------------------
type RepeatConfirmMode = "repeatAll" | "confirmSelected";

// ------------------------------ COMPONENT ------------------------------
const RepeatConfirmModal: React.FC = () => {
    const { refreshUser } = useAuthContext();
    const { modal, openModal, closeModal, fetchTasks } = useTodo();
    const toast = useToast();
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const isOpen = modal.isOpen && modal.type === "repeatConfirm";

    // a fresh start each time it opens
    useEffect(() => {
        if (!isOpen) return;
        setLoading(false);
        setErrorMsg(null);
    }, [isOpen]);

    // Escape = Cancel (back to the review)
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            if (!loading) openModal("repeat", (modal.data as { returnContext?: unknown })?.returnContext);
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [isOpen, loading, modal.data, openModal]);

    // ------------------ GUARD ------------------
    if (!isOpen) return null;

    const {
        mode,
        selectedIds = [],
        allTaskIds = [],
        cycleKey,
        reviewSource = "live",
        returnContext,
    } = modal.data as {
        mode: RepeatConfirmMode;
        selectedIds?: string[];
        allTaskIds?: string[];
        cycleKey?: string;
        reviewSource?: "live" | "archive";
        returnContext?: any;
    };

    // ------------------ COPY BASED ON MODE ------------------
    const isRepeatAll = mode === "repeatAll";

    const count = isRepeatAll ? allTaskIds.length : selectedIds.length;
    const tasksWord = `${count} ${count === 1 ? "task" : "tasks"}`;
    const title = isRepeatAll ? "Repeat All Tasks?" : "Repeat Selected Tasks?";

    // ------------------ HANDLERS ------------------
    /* Cancel returns user back to RepeatTaskModal. We DO NOT close everything */
    const handleCancel = () => {
        openModal("repeat", returnContext);
    };

    /* Confirm only signals intent. Actual logic is executed by RepeatTaskModal */
    const handleConfirm = async () => {
        if (loading) return;

        try {
            setLoading(true);
            setErrorMsg(null);

            const repeatIds = isRepeatAll ? allTaskIds : selectedIds;

            if (reviewSource === "archive") {
                await Promise.all(repeatIds.map((archiveEntryId) => repeatTaskArchiveEntryApi(archiveEntryId)));
            } else {
                await repeatTaskApi(repeatIds);
            }

            // the rest of the review is decided: the server stops asking (every device)
            if (reviewSource === "archive") {
                await completeRepeatReviewApi(allTaskIds);
            }

            await fetchTasks();
            await refreshUser();
            markTaskReviewCycleHandled(cycleKey ?? returnContext?.cycleKey);
            window.dispatchEvent(new CustomEvent(REPEAT_REVIEW_REFRESH_EVENT));

            // Close everything after success
            closeModal();
            toast.success(
                repeatIds.length === 1 ? "Task brought back" : `${repeatIds.length} tasks brought back`,
                "They're on today's list.",
            );
        } catch (err) {
            console.error("[RepeatConfirmModal] Repeat failed:", err);
            setErrorMsg("Couldn't repeat the tasks. Try again.");
            setLoading(false);
        }
    };

    // ------------------ RENDER ------------------
    return createPortal(
        <div className="repeat-confirm-overlay" onMouseDown={() => !loading && handleCancel()}>
            <div
                className="flash-card flash-card--ruled repeat-confirm-card"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="repeat-confirm-title"
                aria-describedby="repeat-confirm-message"
                onMouseDown={(e) => e.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id="repeat-confirm-title" className="flash-card-title">
                        <Icons.Repeat aria-hidden="true" />
                        <span>{title}</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon flash-card-close"
                        onClick={handleCancel}
                        disabled={loading}
                        aria-label="Back to the review"
                        data-tooltip="Back"
                    >
                        <Icons.Close />
                    </button>
                </header>

                <p id="repeat-confirm-message" className="repeat-confirm-message">
                    {isRepeatAll ? (
                        <>Fresh copies of <b>all {tasksWord}</b> in the review go back on today's To-Do list.</>
                    ) : (
                        <>Fresh copies of the <b>{tasksWord}</b> you selected go back on today's To-Do list.</>
                    )}
                </p>

                {/* what happens to the rest: reassuring, not a warning */}
                <p className="repeat-confirm-note">
                    <Icons.Archive aria-hidden="true" />
                    <span>
                        {isRepeatAll
                            ? "The originals move to the Task Archive, kept for 30 days."
                            : "The ones you don't repeat move to the Task Archive, kept for 30 days."}
                    </span>
                </p>

                {errorMsg && (
                    <p className="field-message field-message--danger repeat-confirm-error" role="alert">
                        {errorMsg}
                    </p>
                )}

                <div className="flash-card-foot">
                    <button type="button" className="btn btn--ghost" onClick={handleCancel} disabled={loading}>
                        <span>Cancel</span>
                    </button>
                    <button type="button" className="btn btn--success" onClick={handleConfirm} disabled={loading || count === 0}>
                        <Icons.Repeat aria-hidden="true" />
                        <span>{loading ? "Repeating..." : `Repeat ${tasksWord}`}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default RepeatConfirmModal;
