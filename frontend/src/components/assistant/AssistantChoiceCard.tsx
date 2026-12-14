// ============================================================================
// AssistantChoiceCard.tsx: the pop-up card above the typing box, like Claude's
// question cards. Two kinds:
//   - choose:  numbered options with a short description, the best guess
//              marked "(Recommended)", and a last row to type your own reply
//   - confirm: what Todo-kun is about to add -> Add / Cancel (nothing is saved
//              until Add), plus a row to type a change instead
// ============================================================================
import React, { useEffect, useId, useRef, useState } from "react";

import type { AssistantClarifyOption, AssistantProposalItem } from "../../api/assistantApi";
import { Icons } from "../../styles/iconLibrary";

export type AssistantChoice =
    | { kind: "choose"; question: string; options: AssistantClarifyOption[]; typeHint?: string }
    | { kind: "confirm"; question: string; items: AssistantProposalItem[] };

interface Props {
    choice: AssistantChoice;
    busy: boolean;
    onPick: (option: AssistantClarifyOption) => void;
    onConfirm: () => void;
    onCancel: () => void;
    /** the "Type something else" row: sent as a normal message */
    onType: (text: string) => void;
    maxLength: number;
}

const TYPE_ICON = { task: Icons.Todo, plan: Icons.Planner, memo: Icons.Memo } as const;
const TYPE_NAME = { task: "To-Do task", plan: "Daily Plan", memo: "Memo" } as const;

const AssistantChoiceCard: React.FC<Props> = ({ choice, busy, onPick, onConfirm, onCancel, onType, maxLength }) => {
    const firstRef = useRef<HTMLButtonElement>(null);
    const otherId = useId();
    const [other, setOther] = useState("");

    // bring the card's first button into reach for keyboard users
    useEffect(() => {
        setOther("");
        firstRef.current?.focus({ preventScroll: true });
    }, [choice]);

    const sendOther = () => {
        const text = other.trim();
        if (text && !busy) onType(text);
    };

    const typeRow = (
        <div className="assistant-choice-other">
            <span className="assistant-choice-num" aria-hidden="true">
                <Icons.Edit />
            </span>
            <label htmlFor={otherId} className="assistant-sr">Type another reply</label>
            <input
                id={otherId}
                className="assistant-choice-other-input"
                placeholder={choice.kind === "confirm" ? "Or type a change…" : choice.typeHint || "Type something else…"}
                value={other}
                maxLength={maxLength}
                disabled={busy}
                onChange={(event) => setOther(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        sendOther();
                    }
                }}
            />
            {other.trim() && (
                <button type="button" className="assistant-choice-other-send" onClick={sendOther} aria-label="Send" disabled={busy}>
                    <Icons.Send aria-hidden="true" />
                </button>
            )}
        </div>
    );

    return (
        <section className="assistant-choice" role="group" aria-label={choice.question}>
            <header className="assistant-choice-head">
                <span>{choice.kind === "confirm" ? "Add this?" : choice.question}</span>
                <button type="button" className="assistant-choice-x" onClick={onCancel} aria-label="Dismiss" disabled={busy}>
                    <Icons.Close aria-hidden="true" />
                </button>
            </header>

            {choice.kind === "choose" ? (
                <div className="assistant-choice-options">
                    {choice.options.map((option, i) => (
                        <button
                            key={option.label}
                            ref={i === 0 ? firstRef : undefined}
                            type="button"
                            className={`assistant-choice-option${option.recommended ? " is-recommended" : ""}`}
                            onClick={() => onPick(option)}
                            disabled={busy}
                        >
                            <span className="assistant-choice-num" aria-hidden="true">{i + 1}</span>
                            <span className="assistant-choice-text">
                                <span className="assistant-choice-label">
                                    {option.label}
                                    {option.recommended && <small className="assistant-choice-rec"> (Recommended)</small>}
                                </span>
                                {option.description && <span className="assistant-choice-desc">{option.description}</span>}
                            </span>
                        </button>
                    ))}
                    {typeRow}
                </div>
            ) : (
                <>
                    <ul className="assistant-choice-items">
                        {choice.items.map((item, i) => {
                            const Icon = TYPE_ICON[item.type] ?? Icons.Todo;
                            return (
                                <li key={`${item.tool}-${i}`}>
                                    <Icon aria-hidden="true" />
                                    <span>
                                        <small>{TYPE_NAME[item.type] ?? "Item"}</small> <b>{item.label}</b>
                                        {item.when ? <span className="assistant-choice-when"> · {item.when}</span> : null}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                    <div className="assistant-choice-actions">
                        <button type="button" className="btn btn--secondary assistant-choice-btn" onClick={onCancel} disabled={busy}>
                            Cancel
                        </button>
                        <button
                            ref={firstRef}
                            type="button"
                            className="btn btn--success assistant-choice-btn"
                            onClick={onConfirm}
                            disabled={busy}
                        >
                            <Icons.Confirm aria-hidden="true" />
                            {busy ? "Adding…" : choice.items.length > 1 ? `Add ${choice.items.length}` : "Add"}
                        </button>
                    </div>
                    {typeRow}
                </>
            )}
        </section>
    );
};

export default AssistantChoiceCard;
