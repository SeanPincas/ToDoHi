import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useMemoContext } from "../../context/MemoContext";
import { getMemoCategoryIconKey } from "../../utils/memoUtils/memoUtils";
import { Icons } from "../../styles/iconLibrary";
import sampaguitaImage from "../../assets/sampaguita.webp";
import mayaBirdImage from "../../assets/maya.webp";

import "./MemoPreview.css";
import "../../styles/ButtonStyles.css";

const MemoPreview: React.FC = () => {
    const { memos, loading, openModal } = useMemoContext();
    const navigate = useNavigate();
    const [layoutMode, setLayoutMode] = useState<"grid" | "list">("grid");
    // ONE sort at a time: by date (New / Old button) OR by title (A-Z / Z-A button);
    // pressing one button turns the other off
    const [sortMode, setSortMode] = useState<"new" | "old" | "az" | "za">("new");
    const byDate = sortMode === "new" || sortMode === "old";
    const [isMultiDeleteMode, setIsMultiDeleteMode] = useState(false);
    const [selectedMemoIds, setSelectedMemoIds] = useState<Set<string>>(new Set());
    const [busyDelete] = useState(false);

    const selectedCount = selectedMemoIds.size;
    const hasMemos = memos.length > 0;

    const visibleMemos = useMemo(() => {
        // the dashboard card shows memos and lists only (no pictures or stickers)
        const notes = memos.filter((memo) => !memo.kind || memo.kind === "memo" || memo.kind === "list");
        if (sortMode === "new" || sortMode === "old") {
            // by date: newest first (a memo just added shows at the top) or oldest first
            const made = (memo: (typeof notes)[number]) => new Date(memo.createdAt ?? 0).getTime() || 0;
            return [...notes].sort((a, b) => (sortMode === "new" ? made(b) - made(a) : made(a) - made(b)));
        }
        const sorted = [...notes].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
        return sortMode === "az" ? sorted : sorted.reverse();
    }, [sortMode, memos]);

    const formatMemoDate = (value: string) =>
        new Date(value).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
        });

    const toggleLayoutMode = () => {
        setLayoutMode((prev) => (prev === "grid" ? "list" : "grid"));
        setSelectedMemoIds(new Set());
    };

    // the date button: on (newest first), or flip newest / oldest when already on
    const pressDate = () => setSortMode((prev) => (prev === "new" ? "old" : prev === "old" ? "new" : "new"));
    // the title button: on (A-Z), or flip A-Z / Z-A when already on
    const pressTitle = () => setSortMode((prev) => (prev === "az" ? "za" : prev === "za" ? "az" : "az"));

    const toggleMultiDeleteMode = () => {
        setIsMultiDeleteMode((prev) => !prev);
        setSelectedMemoIds(new Set());
    };

    const toggleMemoSelection = (memoId: string) => {
        if (!isMultiDeleteMode) return;

        setSelectedMemoIds((prev) => {
            const next = new Set(prev);
            if (next.has(memoId)) {
                next.delete(memoId);
            } else {
                next.add(memoId);
            }
            return next;
        });
    };

    const handleDeleteSelected = () => {
        if (selectedMemoIds.size === 0 || busyDelete) return;

        openModal("deleteConfirm", {
            memoIds: Array.from(selectedMemoIds),
            onConfirmSuccess: () => {
                setSelectedMemoIds(new Set());
                setIsMultiDeleteMode(false);
            },
        });
    };

    return (
        <div className={`memo-preview-card index-card ${isMultiDeleteMode ? "multi-delete-mode" : ""}`}>
            <div className="memo-preview-header">
                <div className="memo-preview-title">
                    {/* the title's icon is the way into the Memoboard */}
                    <button
                        type="button"
                        className="btn btn--primary btn--icon memo-preview-link-btn"
                        onClick={() => navigate("/memoboard")}
                        aria-label="Go to Memoboard"
                        data-tooltip="Go to Memoboard"
                    >
                        <Icons.Note />
                    </button>
                    <span>Memos</span>
                </div>

                <div
                    aria-hidden="true"
                    className="memo-preview-header-flower sticker sticker--tilt-right sticker--placed"
                    style={{ backgroundImage: `url(${sampaguitaImage})` }}
                />

                <div className="memo-preview-actions">
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon memo-preview-layout-btn"
                        onClick={toggleLayoutMode}
                        aria-label={layoutMode === "grid" ? "Switch memo preview to list layout" : "Switch memo preview to grid layout"}
                        data-tooltip={layoutMode === "grid" ? "List layout" : "Grid layout"}
                    >
                        {layoutMode === "grid" ? <Icons.ListDashes /> : <Icons.SquaresFour />}
                    </button>

                    <button
                        type="button"
                        className={`btn ${byDate ? "btn--primary" : "btn--secondary"} btn--icon memo-preview-alpha-btn`}
                        onClick={pressDate}
                        aria-pressed={byDate}
                        aria-label={byDate ? (sortMode === "new" ? "Newest first; switch to oldest first" : "Oldest first; switch to newest first") : "Sort memos by date, newest first"}
                        data-tooltip={byDate ? (sortMode === "new" ? "Newest first" : "Oldest first") : "Sort by date"}
                    >
                        <span className="memo-preview-sort-label" aria-hidden="true">
                            {sortMode === "old" ? "Old" : "New"}
                        </span>
                    </button>

                    <button
                        type="button"
                        className={`btn ${!byDate ? "btn--primary" : "btn--secondary"} btn--icon memo-preview-alpha-btn`}
                        onClick={pressTitle}
                        aria-pressed={!byDate}
                        aria-label={!byDate ? (sortMode === "az" ? "A to Z; switch to Z to A" : "Z to A; switch to A to Z") : "Sort memos by title, A to Z"}
                        data-tooltip={!byDate ? (sortMode === "az" ? "A to Z" : "Z to A") : "Sort by title"}
                    >
                        <span className="memo-preview-sort-label" aria-hidden="true">
                            {sortMode === "za" ? "Z-A" : "A-Z"}
                        </span>
                    </button>

                    <button
                        type="button"
                        className={`btn btn--icon memo-preview-delete-toggle ${isMultiDeleteMode ? "btn--primary is-pressed" : "btn--danger"}`}
                        aria-pressed={isMultiDeleteMode}
                        onClick={toggleMultiDeleteMode}
                        disabled={!hasMemos || busyDelete}
                        aria-label={isMultiDeleteMode ? "Cancel multi delete mode" : "Enable multi delete mode"}
                        data-tooltip={isMultiDeleteMode ? "Cancel delete" : "Delete memos"}
                    >
                        {isMultiDeleteMode ? <Icons.Close /> : <Icons.Delete />}
                    </button>

                    <button
                        type="button"
                        className="btn btn--success btn--icon memo-preview-add-btn"
                        aria-label="Add memo"
                        data-tooltip="Add memo"
                        onClick={() => navigate("/memoboard", {
                            state: {
                                openAddMemo: true,
                            },
                        })}
                    >
                        <Icons.Add />
                    </button>
                </div>
            </div>

            <div className="memo-preview-list-container">
                <div
                    aria-hidden="true"
                    className="memo-preview-maya-bird sticker"
                    style={{ backgroundImage: `url(${mayaBirdImage})` }}
                />

                <div className="memo-preview-list-wrapper">
                    {loading && (
                        <div className="memo-preview-empty">
                            Loading memos...
                        </div>
                    )}

                    {!loading && memos.length === 0 && (
                        <div className="memo-preview-empty">
                            No memos yet.
                        </div>
                    )}

                    {!loading && memos.length > 0 && (
                        <div className={`memo-preview-list ${layoutMode === "list" ? "list-layout" : "grid-layout"}`}>
                            {visibleMemos.map((memo) => {
                                const CategoryIcon = Icons[getMemoCategoryIconKey(memo.category)];
                                const isSelected = selectedMemoIds.has(memo._id);
                                const formattedCreatedAt = formatMemoDate(memo.createdAt);
                                // a list: the two-row card in the grid has room for 7 rows; 3 in list view
                                const bulletCount = layoutMode === "grid" ? 7 : 3;
                                return (
                                    <div
                                        key={memo._id}
                                        className={`memo-preview-item ${memo.kind === "list" ? "is-list" : ""} ${layoutMode === "list" ? "list-layout" : "grid-layout"} ${isMultiDeleteMode ? "delete-mode" : ""} ${isSelected ? "selected" : ""}`}
                                        style={{ backgroundColor: memo.containerColor, "--memo-paper": memo.containerColor } as React.CSSProperties}
                                        role={isMultiDeleteMode ? "checkbox" : undefined}
                                        aria-checked={isMultiDeleteMode ? isSelected : undefined}
                                        aria-label={isMultiDeleteMode ? `Pick ${memo.title} to delete` : undefined}
                                        tabIndex={isMultiDeleteMode ? 0 : undefined}
                                        onKeyDown={(event) => {
                                            if (isMultiDeleteMode && (event.key === " " || event.key === "Enter")) {
                                                event.preventDefault();
                                                toggleMemoSelection(memo._id);
                                            }
                                        }}
                                        onClick={() => {
                                            if (isMultiDeleteMode) {
                                                toggleMemoSelection(memo._id);
                                                return;
                                            }

                                            navigate("/memoboard", {
                                                state: {
                                                    openMemoId: memo._id,
                                                },
                                            });
                                        }}
                                    >
                                        {/* delete mode: a round tick in the corner (empty ring = not picked) */}
                                        {isMultiDeleteMode && (
                                            <span className={`memo-pick ${isSelected ? "is-on" : ""}`} aria-hidden="true">
                                                {isSelected && <Icons.Confirm />}
                                            </span>
                                        )}

                                        {/* washi tape in the memo's pin colour (was a pin dot) */}
                                        <span
                                            className="memo-preview-pin memo-washi"
                                            style={{ "--washi": memo.pinColor || "#c4453a" } as React.CSSProperties}
                                            aria-hidden="true"
                                        />

                                        <div className="memo-preview-text">
                                            <div className="memo-preview-item-title">
                                                {memo.title}
                                            </div>

                                            <div className="memo-preview-category">
                                                <CategoryIcon /> {memo.category}
                                            </div>

                                            {/* a list: its first rows as bullets */}
                                            {memo.kind === "list" && (memo.listItems?.length ?? 0) > 0 && (
                                                <ul className="memo-preview-bullets">
                                                    {memo.listItems!.slice(0, bulletCount).map((row, i) => (
                                                        <li key={i} className={row.done ? "is-done" : ""}>
                                                            {row.text}
                                                        </li>
                                                    ))}
                                                    {memo.listItems!.length > bulletCount && (
                                                        <li className="memo-preview-bullets-more">+{memo.listItems!.length - bulletCount} more</li>
                                                    )}
                                                </ul>
                                            )}
                                        </div>

                                        <span className="memo-preview-created-at">
                                            {formattedCreatedAt}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {isMultiDeleteMode && (
                    <div className="memo-preview-mode-actions">
                        <button
                            type="button"
                            className="btn btn--danger btn--block memo-preview-delete-btn"
                            disabled={selectedCount === 0 || busyDelete}
                            onClick={handleDeleteSelected}
                        >
                            <Icons.Delete />
                            <span className="memo-main-action-text">
                                {busyDelete
                                    ? "Deleting..."
                                    : selectedCount === 0
                                        ? "Pick memos to delete"
                                        : `Delete ${selectedCount} ${selectedCount === 1 ? "memo" : "memos"}`}
                            </span>
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default MemoPreview;

