// ============================================================================
// AddMemoModal.tsx: the memo / list form on a spiral notebook page (the
// big-modal standard, like Create Task). One page for four jobs:
//   Add Memo · Add List   (activeModal "add", payload kind memo | list)
//   Edit Memo · Edit List (activeModal "edit", the memo's own kind)
// Fields: title, the note (memo) or the rows (list), category, pin colour
// and paper colour. A leather tab on the page's left edge opens a live
// preview: the item as it will hang on the board (a memo sheet, or a torn
// notebook page for a list).
// ============================================================================

import React, { useEffect, useRef, useState } from "react";
import type { MemoKind, MemoListItem } from "../../api/memoApi";
import { useMemoContext } from "../../context/MemoContext";
import { useToast } from "../../context/ToastContext";
import { modalOverlayStyle } from "../../styles/modalStyles";
import { Icons } from "../../styles/iconLibrary";
import { capitalizeFirst } from "../../utils/textCase";
import { CATEGORY_LABELS, TASK_CATEGORIES, TASK_CATEGORY_ICON_MAP, type TaskCategory } from "../../utils/taskUtils";
import {
    MEMO_CONTENT_MAX_LENGTH,
    MEMO_TITLE_MAX_LENGTH,
    memoPinColors,
    getDefaultMemoPinColor,
    getMemoCategoryIconKey,
    resolveMemoContainerColor,
    MEMO_CONTAINER_COLORS,
    LIST_MAX_ITEMS,
    LIST_ITEM_MAX_LENGTH,
} from "../../utils/memoUtils/memoUtils";

import "../todo/AddTaskModal.css"; // the shared spiral-page form rows (.add-task-page)
import "./AddMemoModal.css";
import { apiErrorMessage } from "../../utils/apiError";

const CATEGORIES_AZ: TaskCategory[] = [...TASK_CATEGORIES].sort((a, b) => {
    if (a === "others") return 1;
    if (b === "others") return -1;
    return CATEGORY_LABELS[a].localeCompare(CATEGORY_LABELS[b]);
});

const PAPER_NAMES: Record<string, string> = {
    blue: "Blue", red: "Rose", yellow: "Yellow", green: "Mint", orange: "Peach", purple: "Lilac",
    pink: "Pink", teal: "Aqua", beige: "Cream", white: "White", grey: "Grey", black: "Charcoal",
};

// ----------------------------- LIST ROWS -----------------------------------
// one input per bullet, each on a ruled line: Enter adds a row below,
// Backspace on an empty row removes it, ✕ removes a row.
interface ListRowsFieldProps {
    rows: MemoListItem[];
    onChange: (rows: MemoListItem[]) => void;
    invalid?: boolean;
}

const ListRowsField: React.FC<ListRowsFieldProps> = ({ rows, onChange, invalid }) => {
    const inputs = useRef<(HTMLInputElement | null)[]>([]);
    const focusRow = (index: number) => requestAnimationFrame(() => inputs.current[index]?.focus());
    const filled = rows.filter((r) => r.text.trim()).length;
    const canAdd = rows.length < LIST_MAX_ITEMS;

    const setText = (index: number, text: string) =>
        onChange(rows.map((row, i) => (i === index ? { ...row, text: capitalizeFirst(text) } : row)));
    const addAfter = (index: number) => {
        if (!canAdd) return;
        const next = [...rows];
        next.splice(index + 1, 0, { text: "", done: false });
        onChange(next);
        focusRow(index + 1);
    };
    const remove = (index: number) => {
        if (rows.length === 1) {
            onChange([{ text: "", done: false }]);
            focusRow(0);
            return;
        }
        onChange(rows.filter((_, i) => i !== index));
        focusRow(Math.max(0, index - 1));
    };

    return (
        <div className="field">
            <div className="field-label-row add-memo-label-row">
                <span className="field-label" id="add-list-rows-label">Rows *</span>
                <small className="add-memo-count">
                    {filled}/{LIST_MAX_ITEMS}
                </small>
            </div>
            <ul className={`add-list-rows field-box ${invalid ? "is-invalid" : ""}`} aria-labelledby="add-list-rows-label">
                {rows.map((row, i) => (
                    <li key={i} className="add-list-row">
                        <span className="add-list-bullet" aria-hidden="true" />
                        <input
                            ref={(el) => {
                                inputs.current[i] = el;
                            }}
                            className="add-list-input"
                            value={row.text}
                            maxLength={LIST_ITEM_MAX_LENGTH}
                            placeholder={i === 0 ? "First thing…" : "Next thing…"}
                            aria-label={`Row ${i + 1}`}
                            onChange={(e) => setText(i, e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    addAfter(i);
                                } else if (e.key === "Backspace" && !row.text && rows.length > 1) {
                                    e.preventDefault();
                                    remove(i);
                                }
                            }}
                        />
                        <button
                            type="button"
                            className="add-list-remove"
                            onClick={() => remove(i)}
                            aria-label={`Remove row ${i + 1}`}
                            data-tooltip="Remove row"
                        >
                            <Icons.Close aria-hidden="true" />
                        </button>
                    </li>
                ))}
            </ul>
            <button type="button" className="btn btn--link add-list-add" onClick={() => addAfter(rows.length - 1)} disabled={!canAdd}>
                <Icons.Add aria-hidden="true" />
                <span>{canAdd ? "Add a row" : `${LIST_MAX_ITEMS} rows at most`}</span>
            </button>
        </div>
    );
};

const EMPTY_ROWS = (): MemoListItem[] => [{ text: "", done: false }];

// ----------------------------- COMPONENT -----------------------------------
const AddMemoModal: React.FC = () => {
    const { activeModal, activeModalData, activeMemoId, memos, closeModal, addMemo, updateMemoContent } = useMemoContext();
    const toast = useToast();

    // add or edit, memo or list
    const isEdit = activeModal === "edit";
    const editing = isEdit ? memos.find((m) => m._id === activeMemoId) ?? null : null;
    const kind: MemoKind = isEdit ? editing?.kind ?? "memo" : activeModalData?.kind ?? "memo";
    const isList = kind === "list";
    const noun = isList ? "List" : "Memo";

    const [title, setTitle] = useState("");
    const [content, setContent] = useState("");
    const [rows, setRows] = useState<MemoListItem[]>(EMPTY_ROWS);
    const [category, setCategory] = useState<string>("others");
    const [containerColor, setContainerColor] = useState<string>(resolveMemoContainerColor());
    const [pinColor, setPinColor] = useState<string>(getDefaultMemoPinColor());
    const [isPreviewOpen, setIsPreviewOpen] = useState(false);
    const [isCatOpen, setIsCatOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    // memos and lists (pictures have their own page)
    const open = (kind === "memo" || kind === "list") && (activeModal === "add" || (isEdit && Boolean(editing)));
    const editingId = editing?._id;

    // fresh for "add"; filled from the item for "edit"
    useEffect(() => {
        if (!open) return;
        setTitle(editing?.title ?? "");
        setContent(editing?.content ?? "");
        setRows(editing?.listItems?.length ? editing.listItems.map((r) => ({ text: r.text, done: Boolean(r.done) })) : EMPTY_ROWS());
        setCategory(editing?.category ?? "others");
        setContainerColor(editing?.containerColor ?? resolveMemoContainerColor());
        setPinColor(editing?.pinColor ?? getDefaultMemoPinColor());
        setIsPreviewOpen(false);
        setIsCatOpen(false);
        setErrorMsg(null);
        setLoading(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, editingId]);

    // Escape: the category menu first, then the page
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            if (isCatOpen) setIsCatOpen(false);
            else if (!loading) closeModal();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [open, isCatOpen, loading, closeModal]);

    if (!open) return null;

    const handleClose = () => {
        if (!loading) closeModal();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) {
            setErrorMsg(`Give the ${noun.toLowerCase()} a title.`);
            return;
        }
        const listItems = rows.map((r) => ({ text: r.text.trim(), done: Boolean(r.done) })).filter((r) => r.text);
        if (isList && listItems.length === 0) {
            setErrorMsg("Write at least one row.");
            return;
        }
        setLoading(true);
        setErrorMsg(null);
        const fields = {
            title: title.trim(),
            ...(isList ? { listItems } : { content: content.trim() }),
            category,
            pinColor,
            containerColor,
        };
        try {
            if (editing) await updateMemoContent(editing._id, fields);
            else await addMemo({ kind, ...fields });
            closeModal();
            toast.success(editing ? `${noun} saved` : `${noun} pinned`, `“${fields.title}” is on the board.`);
        } catch (err) {
            console.error(`[AddMemoModal] Failed ${editing ? "saving" : "adding"} the ${noun.toLowerCase()}:`, err);
            setErrorMsg(apiErrorMessage(err, `Couldn't ${editing ? "save" : "add"} the ${noun.toLowerCase()}. Try again.`));
            setLoading(false);
        }
    };

    const CategoryIcon = Icons[getMemoCategoryIconKey(category)];
    const categoryLabel = CATEGORY_LABELS[category as TaskCategory] ?? category;
    const today = new Date().toLocaleDateString([], { month: "short", day: "numeric" });

    return (
        <div className="todo-modal-overlay" style={modalOverlayStyle} onMouseDown={handleClose}>
            <div className="add-memo-stage" onMouseDown={(e) => e.stopPropagation()}>
                {/* the live preview: the memo as it will hang on the board */}
                <aside className={`add-memo-preview ${isPreviewOpen ? "is-open" : ""}`} aria-hidden={!isPreviewOpen}>
                    <span className="add-memo-preview-label">Preview</span>
                    <article
                        className={`add-memo-preview-memo ${isList ? "add-memo-preview-memo--list" : ""}`}
                        style={{ "--memo-paper": containerColor, "--memo-pin": pinColor } as React.CSSProperties}
                    >
                        <span className="add-memo-preview-pin" aria-hidden="true" />
                        <h4>{title.trim() || `Untitled ${noun.toLowerCase()}`}</h4>
                        {isList ? (
                            <ul>
                                {(rows.some((r) => r.text.trim()) ? rows.filter((r) => r.text.trim()) : [{ text: "Your rows go here." }]).map((r, i) => (
                                    <li key={i}>{r.text}</li>
                                ))}
                            </ul>
                        ) : (
                            <p>{content.trim() || "Your note goes here."}</p>
                        )}
                        <footer>
                            <span>
                                <CategoryIcon aria-hidden="true" /> {categoryLabel}
                            </span>
                            <span>{today}</span>
                        </footer>
                    </article>
                </aside>

                <div
                    className="spiral-page ruled-paper rule-scope add-task-page add-memo-page"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="add-memo-title"
                    style={{ "--spiral-rows": isList ? 23 : 21 } as React.CSSProperties}
                    onMouseDown={(e) => {
                        if (isCatOpen && !(e.target as HTMLElement).closest(".add-task-category")) setIsCatOpen(false);
                    }}
                >
                    {/* the preview tab, sticking out of the page's left edge */}
                    <button
                        type="button"
                        className={`add-memo-tab ${isPreviewOpen ? "is-open" : ""}`}
                        aria-pressed={isPreviewOpen}
                        aria-label={isPreviewOpen ? "Hide the preview" : "Show a preview"}
                        data-tooltip={isPreviewOpen ? "Hide preview" : "Preview"}
                        data-tooltip-side="left"
                        onClick={() => setIsPreviewOpen((v) => !v)}
                    >
                        <Icons.ShowPassword aria-hidden="true" />
                    </button>

                    <header className="spiral-page-head">
                        <h3 id="add-memo-title" className="spiral-page-title">
                            {isList ? <Icons.BulletList aria-hidden="true" /> : <Icons.Memo aria-hidden="true" />}
                            <span>
                                {editing ? "Edit" : "Add"} {noun}
                            </span>
                        </h3>
                        <button type="button" className="btn btn--secondary btn--icon spiral-page-close" onClick={handleClose} aria-label="Close" data-tooltip="Close">
                            <Icons.Close />
                        </button>
                    </header>

                    <form className="add-task-form" onSubmit={handleSubmit} noValidate>
                        {/* TITLE */}
                        <div className="field">
                            <div className="field-label-row add-memo-label-row">
                                <label className="field-label" htmlFor="add-memo-name">Title *</label>
                                <small className="add-memo-count">{title.length}/{MEMO_TITLE_MAX_LENGTH}</small>
                            </div>
                            <div className={`field-control ${errorMsg ? "is-invalid" : ""}`}>
                                <input
                                    id="add-memo-name"
                                    className="field-input"
                                    value={title}
                                    maxLength={MEMO_TITLE_MAX_LENGTH}
                                    autoCapitalize="sentences"
                                    onChange={(e) => {
                                        setTitle(capitalizeFirst(e.target.value));
                                        if (errorMsg) setErrorMsg(null);
                                    }}
                                    placeholder={`${noun} title`}
                                    autoFocus
                                    aria-invalid={Boolean(errorMsg)}
                                />
                            </div>
                        </div>

                        {isList ? (
                            /* LIST: one bullet per row, on the lines */
                            <ListRowsField
                                rows={rows}
                                onChange={(next) => {
                                    setRows(next);
                                    if (errorMsg) setErrorMsg(null);
                                }}
                                invalid={Boolean(errorMsg) && Boolean(title.trim())}
                            />
                        ) : (
                            <>
                            {/* CONTENT: four rows written on the lines */}
                            <div className="field">
                                <div className="field-label-row add-memo-label-row">
                                    <label className="field-label" htmlFor="add-memo-content">Note</label>
                                    <small className="add-memo-count">{content.length}/{MEMO_CONTENT_MAX_LENGTH}</small>
                                </div>
                                <div className="field-control field-control--multiline" style={{ "--field-rows": 4 } as React.CSSProperties}>
                                    <textarea
                                        id="add-memo-content"
                                        className="field-input"
                                        value={content}
                                        maxLength={MEMO_CONTENT_MAX_LENGTH}
                                        autoCapitalize="sentences"
                                        onChange={(e) => setContent(capitalizeFirst(e.target.value))}
                                        placeholder="Write something…"
                                    />
                                </div>
                            </div>

                            </>
                        )}

                        {/* CATEGORY: the standard dropdown */}
                        <div className="field add-task-category">
                            <span className="field-label" id="add-memo-category-label">Category</span>
                            <div className="add-task-select-wrap">
                                <button
                                    type="button"
                                    className="field-control field-select"
                                    aria-haspopup="listbox"
                                    aria-expanded={isCatOpen}
                                    aria-labelledby="add-memo-category-label"
                                    onClick={() => setIsCatOpen((v) => !v)}
                                >
                                    <span className="add-task-select-value">
                                        <CategoryIcon className="field-icon" aria-hidden="true" />
                                        {categoryLabel}
                                    </span>
                                    <Icons.DropdownArrow className="field-select-caret" aria-hidden="true" />
                                </button>
                                {isCatOpen && (
                                    <div className="field-menu" role="listbox" aria-labelledby="add-memo-category-label">
                                        {CATEGORIES_AZ.map((cat) => {
                                            const Icon = Icons[TASK_CATEGORY_ICON_MAP[cat]];
                                            return (
                                                <div
                                                    key={cat}
                                                    role="option"
                                                    aria-selected={cat === category}
                                                    className="field-menu-item"
                                                    onClick={() => {
                                                        setCategory(cat);
                                                        setIsCatOpen(false);
                                                    }}
                                                >
                                                    <span className="add-task-select-value">
                                                        {Icon && <Icon className="field-icon" aria-hidden="true" />}
                                                        {CATEGORY_LABELS[cat]}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* PIN COLOUR: glossy push pins */}
                        <div className="field">
                            <span className="field-label" id="add-memo-pin-label">Pin Color</span>
                            <div className="add-memo-swatches field-box" role="radiogroup" aria-labelledby="add-memo-pin-label">
                                {memoPinColors.map((color) => (
                                    <button
                                        key={color}
                                        type="button"
                                        role="radio"
                                        aria-checked={pinColor === color}
                                        aria-label={`Pin ${color}`}
                                        className={`add-memo-pin-swatch ${pinColor === color ? "is-on" : ""}`}
                                        style={{ "--memo-pin": color } as React.CSSProperties}
                                        onClick={() => setPinColor(color)}
                                    />
                                ))}
                            </div>
                        </div>

                        {/* PAPER COLOUR: little memo papers with a folded corner */}
                        <div className="field">
                            <span className="field-label" id="add-memo-paper-label">{noun} Color</span>
                            <div className="add-memo-swatches field-box" role="radiogroup" aria-labelledby="add-memo-paper-label">
                                {Object.entries(MEMO_CONTAINER_COLORS).map(([key, color]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        role="radio"
                                        aria-checked={containerColor === color}
                                        aria-label={PAPER_NAMES[key] ?? key}
                                        data-tooltip={PAPER_NAMES[key] ?? key}
                                        className={`add-memo-paper-swatch ${containerColor === color ? "is-on" : ""}`}
                                        style={{ "--memo-paper": color } as React.CSSProperties}
                                        onClick={() => setContainerColor(color)}
                                    />
                                ))}
                            </div>
                        </div>

                        {errorMsg && (
                            <p className="field-message field-message--danger add-task-error" role="alert">
                                {errorMsg}
                            </p>
                        )}

                        <div className="add-task-actions">
                            <button type="button" className="btn btn--ghost" onClick={handleClose} disabled={loading}>
                                <span>Cancel</span>
                            </button>
                            <button type="submit" className="btn btn--success" disabled={loading}>
                                {editing ? <Icons.Check aria-hidden="true" /> : <Icons.Add aria-hidden="true" />}
                                <span>
                                    {editing
                                        ? loading ? "Saving..." : "Save"
                                        : loading ? "Adding..." : `Add ${noun}`}
                                </span>
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
};

export default AddMemoModal;
