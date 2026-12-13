// ============================================================================
// DeleteConfirmMemoModal.tsx: "Delete … memos?" on a flash card, the danger
// version (the same card as DeleteConfirmModal: design-system/modals.css).
// Shows each memo going as a little strip of its own paper colour.
// ============================================================================

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { useMemoContext } from "../../context/MemoContext";
import { useToast } from "../../context/ToastContext";
import { Icons } from "../../styles/iconLibrary";

import "../common/modals/DeleteConfirmModal.css";
import "./DeleteConfirmMemoModal.css";

const SHOWN = 4; // memos listed; the rest are "and N more"

const DeleteConfirmMemoModal = () => {
    const { memos, activeModal, activeModalData, activeMemoId, closeModal, removeMemo } = useMemoContext();
    const toast = useToast();

    const memoIds: string[] = activeModalData?.memoIds?.length
        ? activeModalData.memoIds
        : activeMemoId
            ? [activeMemoId]
            : [];
    const selectedMemos = memoIds
        .map((memoId) => memos.find((m) => m._id === memoId) ?? null)
        .filter((m): m is NonNullable<typeof m> => Boolean(m));
    const count = memoIds.length;
    const isOpen = activeModal === "deleteConfirm" && count > 0;
    const [isDeleting, setIsDeleting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        setIsDeleting(false);
        setErrorMsg(null);
    }, [isOpen]);

    // Escape = Cancel
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            if (!isDeleting) closeModal();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [isOpen, isDeleting, closeModal]);

    if (!isOpen) return null;

    const memosWord = `${count} ${count === 1 ? "memo" : "memos"}`;
    const shown = selectedMemos.slice(0, SHOWN);
    const more = count - shown.length;

    const handleConfirm = async () => {
        if (isDeleting) return;
        setIsDeleting(true);
        setErrorMsg(null);
        try {
            for (const memoId of memoIds) {
                await removeMemo(memoId);
            }
            activeModalData?.onConfirmSuccess?.();
            closeModal();
            toast.success(memoIds.length === 1 ? "Unpinned" : `${memoIds.length} items unpinned`, "Taken off the board.");
        } catch (err) {
            console.error("[DeleteConfirmMemoModal] Delete failed:", err);
            setErrorMsg("Couldn't delete everything. Try again.");
            setIsDeleting(false);
        }
    };

    return createPortal(
        <div className="delete-confirm-overlay" onMouseDown={() => !isDeleting && closeModal()}>
            <div
                className="flash-card flash-card--ruled flash-card--danger delete-confirm-card"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="delete-memo-title"
                aria-describedby="delete-memo-warning"
                onMouseDown={(e) => e.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id="delete-memo-title" className="flash-card-title">
                        <Icons.Delete aria-hidden="true" />
                        <span>{count === 1 ? "Delete this memo?" : `Delete ${count} memos?`}</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon flash-card-close"
                        onClick={closeModal}
                        disabled={isDeleting}
                        aria-label="Cancel"
                        data-tooltip="Cancel"
                    >
                        <Icons.Close />
                    </button>
                </header>

                {/* each memo going: a strip of its own paper */}
                <ul className="delete-memo-strips">
                    {shown.map((memo) => (
                        <li key={memo._id} style={{ background: memo.containerColor || "#fff6c9" }}>
                            <span>{memo.title || (memo.kind === "image" || memo.kind === "polaroid" || memo.kind === "sticker" ? "Untitled picture" : "Untitled")}</span>
                        </li>
                    ))}
                    {more > 0 && <li className="is-more">and {more} more</li>}
                </ul>

                <p id="delete-memo-warning" className="delete-confirm-warning">
                    <Icons.Warning aria-hidden="true" />
                    <span>This can't be undone.</span>
                </p>

                {errorMsg && (
                    <p className="field-message field-message--danger delete-confirm-error" role="alert">
                        {errorMsg}
                    </p>
                )}

                <div className="flash-card-foot">
                    <button type="button" className="btn btn--ghost" onClick={closeModal} disabled={isDeleting}>
                        <span>Cancel</span>
                    </button>
                    <button type="button" className="btn btn--danger" onClick={handleConfirm} disabled={isDeleting}>
                        <Icons.Delete aria-hidden="true" />
                        <span>{isDeleting ? "Deleting..." : `Delete ${memosWord}`}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default DeleteConfirmMemoModal;
