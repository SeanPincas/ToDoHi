// ============================================================================
// AssistantReceipt.tsx: a paper strip under Todo-kun's reply for each thing he
// added: "✓ Added Buy rice · tomorrow 9:00 PM · Undo". Undo is one-shot.
// ============================================================================
import React from "react";

import type { AssistantAction } from "../../api/assistantApi";
import { Icons } from "../../styles/iconLibrary";

interface Props {
    action: AssistantAction;
    state: "idle" | "undoing" | "undone";
    onUndo: () => void;
}

const KIND: Record<string, string> = { task: "task", plan: "plan", memo: "memo" };

const AssistantReceipt: React.FC<Props> = ({ action, state, onUndo }) => (
    <div className={`assistant-receipt${state === "undone" ? " is-undone" : ""}`}>
        <Icons.Confirm className="assistant-receipt-tick" aria-hidden="true" />
        <span className="assistant-receipt-text">
            {state === "undone" ? "Removed " : "Added "}
            {KIND[action.type] ? `${KIND[action.type]} ` : ""}
            <b>{action.label}</b>
            {action.when ? <span className="assistant-receipt-when"> · {action.when}</span> : null}
        </span>
        {action.undo && state !== "undone" && (
            <button
                type="button"
                className="assistant-receipt-undo"
                onClick={onUndo}
                disabled={state === "undoing"}
                aria-label={`Undo: remove ${action.label}`}
            >
                {state === "undoing" ? "Undoing…" : "Undo"}
            </button>
        )}
        {state === "undone" && <span className="assistant-receipt-done">Undone</span>}
    </div>
);

export default AssistantReceipt;
