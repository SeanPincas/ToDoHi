// ============================================================================
// TaskPresetModal.tsx: what the To-Do list's "Add Task" opens first.
// The saved Preset Tasks as memo strips (the same look as the Daily Planner's
// Plan Presets): tap one to add it to the To-Do list right away, with the
// usual deadline (the next day reset). The "Add Task" button at the top opens
// the full Create Task form for something new.
// ============================================================================

import React, { useEffect, useState } from "react";

import { useAuthContext } from "../../context/AuthContext";
import { useTodo } from "../../context/TodoContext";
import { deleteTaskPreset, getTaskPresets, type TaskPreset } from "../../api/taskPresetApi";
import { computeDeadline } from "../../utils/computeDeadline";
import { CATEGORY_LABELS, TASK_COLORS, type TaskCategory } from "../../utils/taskUtils";
import { inkFor } from "../../utils/categoryInk";
import { isPaleColor } from "../../utils/colorInk";
import { apiErrorMessage } from "../../utils/apiError";
import { Icons } from "../../styles/iconLibrary";
import { modalOverlayStyle } from "../../styles/modalStyles";
import "../common/modals/modalBaseTheme.css";
import "../common/modals/taskManagementModalTheme.css";
import "../../styles/ButtonStyles.css";
import "./AddTaskModal.css";
import "../dailyPlan/DailyPlanModal.css"; // the memo-strip preset rows
import "./TaskPresetModal.css";

type Status = "loading" | "ready" | "error";

/**
 * The strip's paper: the light shade of the preset's colour (any shade picked
 * maps to its family's light one), so the dark writing always reads.
 * Colours outside the palette get a light wash of themselves.
 */
const paperFor = (hex: string): string => {
    const h = hex.toLowerCase();
    const family = Object.values(TASK_COLORS).find((shades) => Object.values(shades).some((c) => c.toLowerCase() === h));
    return family ? family.light : `color-mix(in srgb, ${hex} 25%, #fffef9)`;
};

const TaskPresetModal: React.FC = () => {
    const { modal, openModal, closeModal, addTask } = useTodo();
    const { user } = useAuthContext();
    const isOpen = modal.isOpen && modal.type === "presets";

    const [presets, setPresets] = useState<TaskPreset[]>([]);
    const [status, setStatus] = useState<Status>("loading");
    const [busyId, setBusyId] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    // load the presets each time the list opens
    useEffect(() => {
        if (!isOpen) return;
        let alive = true;
        setStatus("loading");
        setErrorMsg(null);
        getTaskPresets()
            .then((list) => {
                if (!alive) return;
                setPresets(list);
                setStatus("ready");
            })
            .catch(() => alive && setStatus("error"));
        return () => {
            alive = false;
        };
    }, [isOpen]);

    // Escape closes
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !busyId) closeModal();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, busyId, closeModal]);

    if (!isOpen) return null;

    const handleClose = () => {
        if (!busyId) closeModal();
    };

    /** tap a preset: it goes on the To-Do list straight away */
    const addFromPreset = async (preset: TaskPreset) => {
        if (busyId) return;
        setBusyId(preset._id);
        setErrorMsg(null);
        const resetHour = typeof user?.preference?.resetHour === "number" ? user.preference.resetHour : 0;
        try {
            await addTask({
                title: preset.title,
                description: preset.description,
                category: preset.category as TaskCategory,
                containerColor: preset.containerColor,
                deadline: computeDeadline(resetHour),
            });
            setBusyId(null);
            closeModal();
        } catch (err) {
            setBusyId(null);
            setErrorMsg(apiErrorMessage(err, "Couldn't add the task. Try again."));
        }
    };

    const removePreset = async (preset: TaskPreset) => {
        if (busyId) return;
        setBusyId(preset._id);
        setErrorMsg(null);
        try {
            await deleteTaskPreset(preset._id);
            setPresets((list) => list.filter((p) => p._id !== preset._id));
        } catch (err) {
            setErrorMsg(apiErrorMessage(err, "Couldn't delete the preset. Try again."));
        }
        setBusyId(null);
    };

    // newest first: the tasks saved lately are the likeliest to come back
    const shown = [...presets].reverse();

    return (
        <div className="todo-modal-overlay" style={modalOverlayStyle} onMouseDown={handleClose}>
            <div
                className="spiral-page ruled-paper rule-scope add-task-page task-preset-page"
                role="dialog"
                aria-modal="true"
                aria-labelledby="task-preset-title"
                style={{ "--spiral-rows": 18 } as React.CSSProperties}
                onMouseDown={(e) => e.stopPropagation()}
            >
                <header className="spiral-page-head">
                    <h3 id="task-preset-title" className="spiral-page-title">
                        <Icons.Todo aria-hidden="true" />
                        <span>Task Presets</span>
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

                <p className="task-preset-hint">Tap a preset to add it to your To-Do list.</p>

                <ul className="planner-rows planner-preset-list task-preset-list">
                    {status === "loading" && presets.length === 0 && <li className="planner-note">Opening presets…</li>}
                    {status === "error" && <li className="planner-note">Couldn't load the presets.</li>}
                    {status === "ready" && shown.length === 0 && (
                        <li className="planner-note">
                            No presets yet. Tick "Save as a Preset Task?" when you add a task.
                        </li>
                    )}
                    {shown.map((preset) => {
                        const ink = inkFor(preset.category);
                        const label = CATEGORY_LABELS[preset.category as TaskCategory] ?? preset.category;
                        const colour = preset.containerColor || "#ffffff";
                        return (
                            <li
                                key={preset._id}
                                className={`planner-preset ${busyId === preset._id ? "is-busy" : ""}`}
                                // light paper, dark writing; the bright colour only on the tape
                                style={{
                                    "--strip": isPaleColor(colour) ? ink : colour,
                                    "--strip-fill": paperFor(colour),
                                    "--strip-ink": "#1b2a4a",
                                } as React.CSSProperties}
                            >
                                <button
                                    type="button"
                                    className="planner-preset-use"
                                    onClick={() => void addFromPreset(preset)}
                                    disabled={Boolean(busyId)}
                                    data-tooltip="Add to To-Do list"
                                >
                                    <span className="planner-preset-tape" aria-hidden="true" />
                                    <span className="planner-preset-text">
                                        <b>{preset.title}</b>
                                        <small>
                                            <i style={{ background: ink }} aria-hidden="true" />
                                            {label}
                                            {preset.description ? ` · ${preset.description}` : ""}
                                        </small>
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    className="planner-icon-btn planner-icon-btn--danger"
                                    onClick={() => void removePreset(preset)}
                                    disabled={Boolean(busyId)}
                                    aria-label={`Delete preset ${preset.title}`}
                                    data-tooltip="Delete preset"
                                >
                                    <Icons.Delete aria-hidden="true" />
                                </button>
                            </li>
                        );
                    })}
                </ul>

                {/* something new: the full Create Task form */}
                <button
                    type="button"
                    className="btn btn--success btn--block task-preset-new"
                    onClick={() => openModal("add")}
                    disabled={Boolean(busyId)}
                >
                    <Icons.Add aria-hidden="true" />
                    <span>New task</span>
                </button>

                {errorMsg && (
                    <p className="task-preset-error" role="alert">
                        {errorMsg}
                    </p>
                )}
            </div>
        </div>
    );
};

export default TaskPresetModal;
