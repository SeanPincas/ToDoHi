// ============================================================================
// ViewMemoModal.tsx: a board item, taken down and held up close.
//   Memo → the B sheet, big: a glossy pin, a slight tilt, a curled corner,
//          the note written on faint rules, the category · date footer.
//   List → the M3 torn notebook page, big: red margin, blue rules with a
//          row on each line. Tap a row to cross it off (saved straight
//          away); tap again to bring it back.
// Under the paper: stitched Edit (blue) and Delete (red) buttons. Escape or
// a click outside the paper closes it.
// ============================================================================

import React, { useEffect, useState } from "react";
import "./ViewMemoModal.css";

import { useMemoContext } from "../../context/MemoContext";
import { Icons } from "../../styles/iconLibrary";
import { getMemoCategoryIconKey } from "../../utils/memoUtils/memoUtils";
import { CATEGORY_LABELS, type TaskCategory } from "../../utils/taskUtils";
import type { MemoListItem } from "../../api/memoApi";
import { resolveUploadUrl } from "../../utils/uploadUrl";
import { useOutlinedSticker } from "../../hooks/useOutlinedSticker";

const formatDay = (iso?: string) => {
    if (!iso) return "";
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
        ? ""
        : date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
};

const ViewMemoModal: React.FC = () => {
    const { memos, activeModal, activeMemoId, closeModal, openModal, updateMemoContent } = useMemoContext();
    const memo = memos.find((m) => m._id === activeMemoId) ?? null;
    const open = activeModal === "view" && Boolean(memo);

    // a list's rows, ticked here before the save comes back
    const [rows, setRows] = useState<MemoListItem[]>([]);
    const [saveError, setSaveError] = useState(false);
    const outlinedSticker = useOutlinedSticker(memo?.imageUrl ? resolveUploadUrl(memo.imageUrl) : undefined, memo?.kind === "sticker");
    useEffect(() => {
        setRows(memo?.listItems ?? []);
        setSaveError(false);
    }, [memo?._id, memo?.listItems]);

    // Escape closes
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            closeModal();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [open, closeModal]);

    if (!open || !memo) return null;

    const isList = memo.kind === "list";
    // pictures: a photo print, a polaroid or a sticker
    const isImage = memo.kind === "image" || memo.kind === "polaroid" || memo.kind === "sticker";
    const CategoryIcon = Icons[getMemoCategoryIconKey(memo.category)];
    const categoryLabel = CATEGORY_LABELS[memo.category as TaskCategory] ?? memo.category;
    const day = formatDay(memo.createdAt);
    const doneCount = rows.filter((r) => r.done).length;

    const toggleRow = async (index: number) => {
        const previous = rows;
        const next = rows.map((row, i) => (i === index ? { ...row, done: !row.done } : row));
        setRows(next);
        setSaveError(false);
        try {
            await updateMemoContent(memo._id, {
                title: memo.title,
                listItems: next,
                category: memo.category,
                pinColor: memo.pinColor,
                containerColor: memo.containerColor,
            });
        } catch (err) {
            console.error("[ViewMemoModal] Failed saving the ticked row, reverted:", err);
            setRows(previous);
            setSaveError(true);
        }
    };

    const paperStyle = { "--memo-paper": memo.containerColor, "--memo-pin": memo.pinColor } as React.CSSProperties;

    return (
        <div className="memo-view-overlay" onMouseDown={closeModal}>
            <div
                className={`memo-view-stage ${isList ? "memo-view-stage--list" : ""} ${isImage ? "memo-view-stage--image" : ""}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="memo-view-title"
                onMouseDown={(e) => e.stopPropagation()}
            >
                {isImage ? (
                    /* ---------------- IMAGE: the photo print, big ---------------- */
                    <figure
                        className={`memo-view-photo memo-view-photo--${memo.kind}`}
                        style={{ ...paperStyle, "--marker": memo.captionColor, "--img-aspect": memo.imageAspect ?? 1 } as React.CSSProperties}
                    >
                        {memo.kind !== "sticker" && <span className="memo-view-pin" aria-hidden="true" />}
                        <img
                            className={memo.kind === "sticker" && !outlinedSticker ? "is-outline-pending" : undefined}
                            src={outlinedSticker ?? resolveUploadUrl(memo.imageUrl)}
                            alt={memo.title || "Pinned picture"}
                        />
                        <figcaption id="memo-view-title" className="memo-view-caption">
                            {memo.title || (
                                <span className="memo-view-caption-empty">
                                    {memo.kind === "polaroid" ? "No caption" : "Untitled picture"}
                                </span>
                            )}
                            <small>{day}</small>
                        </figcaption>
                    </figure>
                ) : isList ? (
                    /* ---------------- LIST: the torn notebook page ---------------- */
                    <article className="memo-view-paper memo-view-list" style={paperStyle}>
                        <span className="memo-view-pin" aria-hidden="true" />
                        <header className="memo-view-head">
                            <h2 id="memo-view-title" className="memo-view-title">
                                {memo.title}
                            </h2>
                            <span className="memo-view-progress" aria-label={`${doneCount} of ${rows.length} crossed off`}>
                                {doneCount}/{rows.length}
                            </span>
                        </header>

                        <ul className="memo-view-rows">
                            {rows.map((row, i) => (
                                <li key={i}>
                                    <button
                                        type="button"
                                        className={`memo-view-row ${row.done ? "is-done" : ""}`}
                                        aria-pressed={Boolean(row.done)}
                                        onClick={() => toggleRow(i)}
                                    >
                                        <span className="memo-view-tick" aria-hidden="true">
                                            {row.done && <Icons.Confirm />}
                                        </span>
                                        <span className="memo-view-row-text">{row.text}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>

                        <footer className="memo-view-foot">
                            <span>
                                <CategoryIcon aria-hidden="true" /> {categoryLabel}
                            </span>
                            <span>{day}</span>
                        </footer>
                    </article>
                ) : (
                    /* ---------------- MEMO: the board sheet, big ---------------- */
                    <article className="memo-view-paper memo-view-memo" style={paperStyle}>
                        <span className="memo-view-pin" aria-hidden="true" />
                        <header className="memo-view-head">
                            <h2 id="memo-view-title" className="memo-view-title">
                                {memo.title}
                            </h2>
                        </header>
                        <div className="memo-view-note">{memo.content?.trim() || "No note written."}</div>
                        <footer className="memo-view-foot">
                            <span>
                                <CategoryIcon aria-hidden="true" /> {categoryLabel}
                            </span>
                            <span>{day}</span>
                        </footer>
                    </article>
                )}

                {/* ---------------- under the paper ---------------- */}
                <div className="memo-view-bar">
                    <p className="memo-view-hint" role={saveError ? "alert" : undefined}>
                        {saveError
                            ? "Couldn't save that tick. Try again."
                            : isList
                              ? "Tap a row to cross it off · Esc to close"
                              : isImage
                              ? "Click outside or press Esc to close"
                              : "Click outside or press Esc to close"}
                    </p>
                    <div className="memo-view-actions">
                        <button type="button" className="btn btn--primary memo-view-btn" onClick={() => openModal("edit", memo._id)}>
                            <Icons.Edit aria-hidden="true" />
                            <span>Edit</span>
                        </button>
                        <button type="button" className="btn btn--danger memo-view-btn" onClick={() => openModal("deleteConfirm", memo._id)}>
                            <Icons.Delete aria-hidden="true" />
                            <span>Delete</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ViewMemoModal;
