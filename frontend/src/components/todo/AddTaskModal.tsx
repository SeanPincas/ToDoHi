// ============================================================================
// AddTaskModal.tsx — Refactored with iconLibrary + modalStyles + taskUtils
// ============================================================================

import React, { useState, useEffect } from "react";
import { useAuthContext } from "../../context/AuthContext";
import { useTodo } from "../../context/TodoContext";
import { useMemoContext } from "../../context/MemoContext";
import {
    TASK_CATEGORIES,
    CATEGORY_LABELS,
    TASK_COLOR_OPTIONS,
    TASK_CATEGORY_ICON_MAP,
    type TaskCategory,
} from "../../utils/taskUtils";

import { computeDeadline } from "../../utils/computeDeadline";
import { saveTaskPreset } from "../../api/taskPresetApi";
import { capitalizeFirst } from "../../utils/textCase";
import { Icons } from "../../styles/iconLibrary";
import { modalOverlayStyle } from "../../styles/modalStyles";
import "../common/modals/modalBaseTheme.css";
import "../common/modals/taskManagementModalTheme.css";
import "../../styles/ButtonStyles.css";

import "./AddTaskModal.css";
import { apiErrorMessage } from "../../utils/apiError";

// Colour swatches are pen zigzags: a marker line climbing to the right,
// like testing a pen in the margin. Three shapes alternate down each column.
const PEN_ZIGZAGS = [
    "M2 17 L9 10 L14 14 L21 6 L26 10 L34 2",
    "M2 16 L8 12 L13 15 L20 7 L25 11 L34 3",
    "M2 18 L10 11 L15 13 L22 5 L27 9 L34 1",
];

// The chosen colour is circled by hand: one slightly oval ink loop tilted to
// the north-east; the stroke starts outside and its tail flicks outward, so
// the two ends cross in a small X at the top left.
const PEN_CIRCLE = "M13.2 9.8 L15.7 8.3 L18.1 7.0 L20.7 5.9 L23.2 5.0 L25.7 4.4 L28.2 4.0 L30.5 3.6 L32.8 3.2 L35.1 3.1 L37.4 3.1 L39.5 3.3 L41.5 3.7 L43.4 4.3 L45.2 5.1 L46.7 6.1 L48.1 7.3 L49.2 8.6 L50.1 10.0 L50.8 11.5 L51.2 13.2 L51.4 14.9 L51.3 16.7 L51.0 18.6 L50.4 20.4 L49.6 22.2 L48.5 24.1 L47.2 25.8 L45.8 27.5 L44.1 29.1 L42.2 30.6 L40.3 32.0 L38.1 33.3 L35.9 34.3 L33.7 35.2 L31.3 36.0 L29.0 36.5 L26.7 36.8 L24.4 37.0 L22.2 36.9 L20.1 36.6 L18.0 36.2 L16.2 35.5 L14.5 34.7 L13.0 33.7 L11.7 32.5 L10.6 31.2 L9.7 29.7 L9.1 28.1 L8.7 26.5 L8.6 24.7 L8.7 22.9 L9.1 21.1 L9.7 19.2 L10.6 17.4 L11.7 15.6 L13.1 13.8 L14.6 12.1 L16.1 10.4 L17.7 8.7 L19.6 7.0 L21.7 5.4 L23.9 3.9 L26.4 2.5 L29.0 1.3";

// Category menu in A-Z order by label, with "Others" always last.
const CATEGORIES_AZ: TaskCategory[] = [...TASK_CATEGORIES].sort((a, b) => {
    if (a === "others") return 1;
    if (b === "others") return -1;
    return CATEGORY_LABELS[a].localeCompare(CATEGORY_LABELS[b]);
});

const AddTaskModal: React.FC = () => {
    const { modal, closeModal, addTask } = useTodo();
    const { user } = useAuthContext();
    const { addMemoFromTask } = useMemoContext();

    // ------------------ FORM FIELDS ------------------
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [category, setCategory] = useState<TaskCategory>("others");
    const [containerColor, setContainerColor] = useState("#ffffff");

    const [createMemoToo, setCreateMemoToo] = useState(false);
    const [saveAsPreset, setSaveAsPreset] = useState(true); // on by default

    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    // Dropdown state
    const [isCatDropdownOpen, setIsCatDropdownOpen] = useState(false);

    // close the category menu with Escape (Escape on the page closes the modal)
    useEffect(() => {
        if (!modal.isOpen || modal.type !== "add") return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            if (isCatDropdownOpen) setIsCatDropdownOpen(false);
            else if (!loading) closeModal();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [modal.isOpen, modal.type, isCatDropdownOpen, loading, closeModal]);

    // ------------------ RESET FORM WHEN OPEN ------------------
    useEffect(() => {
        if (modal.isOpen && modal.type === "add") {
            setTitle("");
            setDescription("");
            setCategory("others");
            setContainerColor("#ffffff");

            setCreateMemoToo(false);
            setSaveAsPreset(true);

            setIsCatDropdownOpen(false);
            setErrorMsg(null);
        }
    }, [modal.isOpen, modal.type]);

    // ------------------ DO NOT RENDER IF NOT OPEN ------------------
    if (!modal.isOpen || modal.type !== "add") return null;

    const handleClose = () => {
        if (!loading) closeModal();
    };

    // ------------------ FORM SUBMIT ------------------
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!title.trim()) {
            setErrorMsg("Task Title is required.");
            return;
        }

        setLoading(true);
        setErrorMsg(null);

        // READ User Preference ResetHour
        const resetHour =
            typeof user?.preference?.resetHour === "number"
                ? user.preference.resetHour
                : 0; // default midnight

        // compute final deadline based on rules
        const deadline = computeDeadline(resetHour);

        const payload = {
            title: title.trim(),
            description: description.trim(),
            category,
            containerColor,
            deadline,
        };

        try {
            const createdTask = await addTask(payload);

            if (createMemoToo && createdTask?._id) {
                await addMemoFromTask(createdTask._id);
            }

            if (saveAsPreset) {
                await saveTaskPreset({
                    title: payload.title,
                    description: payload.description,
                    category: payload.category,
                    containerColor: payload.containerColor,
                });
            }

            closeModal();
        } catch (err) {
            console.error("[AddTaskModal] Failed adding the task:", err);
            setErrorMsg(apiErrorMessage(err, "Couldn't add the task. Try again."));
        }

        setLoading(false);
    };

    // ======================================================================
    //                              UI RENDER
    // ======================================================================
    const CategoryIcon = Icons[TASK_CATEGORY_ICON_MAP[category]];

    // A spiral notebook page (design-system/modals.css): every row sits on
    // the ruled lines (title 1 row, label 1, control 2, description 3, colours
    // 3, tick 1, buttons 2). Fields are the fountain-pen gold standard.
    return (
        <div
            className="todo-modal-overlay"
            style={modalOverlayStyle}
            onMouseDown={handleClose}
        >
            <div
                className="spiral-page ruled-paper rule-scope add-task-page"
                role="dialog"
                aria-modal="true"
                aria-labelledby="add-task-title"
                style={{ "--spiral-rows": 22 } as React.CSSProperties}
                onMouseDown={(e) => {
                    e.stopPropagation();
                    if (isCatDropdownOpen && !(e.target as HTMLElement).closest(".add-task-category")) {
                        setIsCatDropdownOpen(false);
                    }
                }}
            >
                {/* ------------------ TITLE ROW ------------------ */}
                <header className="spiral-page-head">
                    <h3 id="add-task-title" className="spiral-page-title">
                        <Icons.Todo aria-hidden="true" />
                        <span>Create Task</span>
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

                <form className="add-task-form" onSubmit={handleSubmit} noValidate>
                    {/* TITLE */}
                    <div className="field">
                        <label className="field-label" htmlFor="add-task-name">Title *</label>
                        <div className={`field-control ${errorMsg ? "is-invalid" : ""}`}>
                            <input
                                id="add-task-name"
                                className="field-input"
                                value={title}
                                autoCapitalize="sentences"
                                onChange={(e) => {
                                    setTitle(capitalizeFirst(e.target.value));
                                    if (errorMsg) setErrorMsg(null);
                                }}
                                placeholder="Task name"
                                autoFocus
                                aria-invalid={Boolean(errorMsg)}
                                aria-describedby={errorMsg ? "add-task-error" : undefined}
                            />
                        </div>
                    </div>

                    {/* DESCRIPTION: three rows written on the lines */}
                    <div className="field">
                        <label className="field-label" htmlFor="add-task-description">Description</label>
                        <div className="field-control field-control--multiline">
                            <textarea
                                id="add-task-description"
                                className="field-input"
                                value={description}
                                autoCapitalize="sentences"
                                onChange={(e) => setDescription(capitalizeFirst(e.target.value))}
                                placeholder="Description details (optional)"
                            />
                        </div>
                    </div>

                    {/* CATEGORY */}
                    <div className="field add-task-category">
                        <span className="field-label" id="add-task-category-label">Category</span>
                        <div className="add-task-select-wrap">
                            <button
                                type="button"
                                className="field-control field-select"
                                aria-haspopup="listbox"
                                aria-expanded={isCatDropdownOpen}
                                aria-labelledby="add-task-category-label"
                                onClick={() => setIsCatDropdownOpen((open) => !open)}
                            >
                                <span className="add-task-select-value">
                                    {CategoryIcon && <CategoryIcon className="field-icon" aria-hidden="true" />}
                                    {CATEGORY_LABELS[category]}
                                </span>
                                <Icons.DropdownArrow className="field-select-caret" aria-hidden="true" />
                            </button>

                            {isCatDropdownOpen && (
                                <div className="field-menu" role="listbox" aria-labelledby="add-task-category-label">
                                    {CATEGORIES_AZ.map((cat: TaskCategory) => {
                                        const Icon = Icons[TASK_CATEGORY_ICON_MAP[cat]];
                                        return (
                                            <div
                                                key={cat}
                                                role="option"
                                                aria-selected={cat === category}
                                                className="field-menu-item"
                                                onClick={() => {
                                                    setCategory(cat);
                                                    setIsCatDropdownOpen(false);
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

                    {/* TASK COLOUR: one swatch row per ruled row */}
                    <div className="field">
                        <span className="field-label" id="add-task-color-label">Task Color</span>
                        <div className="add-task-swatches field-box" role="radiogroup" aria-labelledby="add-task-color-label">
                            {TASK_COLOR_OPTIONS.map((c, index) => (
                                <button
                                    type="button"
                                    key={c.hex}
                                    role="radio"
                                    aria-checked={containerColor === c.hex}
                                    aria-label={c.name.replace("-", " ")}
                                    data-tooltip={c.name.replace("-", " ")}
                                    className={`add-task-swatch ${containerColor === c.hex ? "is-on" : ""}`}
                                    onClick={() => setContainerColor(c.hex)}
                                >
                                    <svg viewBox="0 0 36 20" aria-hidden="true">
                                        {/* faint edge so pale colours still show on paper */}
                                        <path className="add-task-swatch-edge" d={PEN_ZIGZAGS[index % 3]} />
                                        <path className="add-task-swatch-ink" d={PEN_ZIGZAGS[index % 3]} stroke={c.hex} />
                                    </svg>
                                    {containerColor === c.hex && (
                                        <svg className="add-task-swatch-circle" viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden="true">
                                            <path d={PEN_CIRCLE} />
                                        </svg>
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* OPTIONS: one row each */}
                    <label className="rule-row add-task-tick">
                        <input
                            type="checkbox"
                            checked={createMemoToo}
                            onChange={(e) => setCreateMemoToo(e.target.checked)}
                        />
                        <span>Add Memo from this Task?</span>
                    </label>

                    <label className="rule-row add-task-tick">
                        <input
                            type="checkbox"
                            checked={saveAsPreset}
                            onChange={(e) => setSaveAsPreset(e.target.checked)}
                        />
                        <span>Save as a Preset Task?</span>
                        <small className="add-task-tick-hint">reuse it any day</small>
                    </label>

                    {/* the error takes the tick row's place below it, never adds height */}
                    {errorMsg && (
                        <p id="add-task-error" className="field-message field-message--danger add-task-error" role="alert">
                            {errorMsg}
                        </p>
                    )}

                    {/* BUTTONS: two-row slot, quiet left, main action right */}
                    <div className="add-task-actions">
                        <button
                            type="button"
                            className="btn btn--ghost"
                            onClick={handleClose}
                            disabled={loading}
                        >
                            <span>Cancel</span>
                        </button>
                        <button
                            type="submit"
                            className="btn btn--success"
                            disabled={loading}
                        >
                            <Icons.Add aria-hidden="true" />
                            <span>{loading ? "Creating..." : "Create Task"}</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AddTaskModal;
