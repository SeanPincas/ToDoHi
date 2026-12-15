// ============================================================================
// AssistantChoiceCard.tsx: the pop-up card above the typing box, like Claude's
// question cards. Two kinds:
//   - choose:  numbered options with a short description, the best guess
//              marked "(Recommended)", and a last row to type your own reply
//   - confirm: a mini add form for what Todo-kun is about to add: category
//              and colour (plans: start / end too, memos: paper + pin), one
//              item at a time (1/3 -> Next -> 3/3 -> Add). The text row adds
//              a description. Nothing is saved until Add, and no AI is used.
// ============================================================================
import React, { useEffect, useId, useRef, useState } from "react";

import type { AssistantClarifyOption, AssistantProposalItem } from "../../api/assistantApi";
import { Icons } from "../../styles/iconLibrary";
import { CATEGORY_LABELS, TASK_CATEGORIES, TASK_COLORS, type TaskCategory } from "../../utils/taskUtils";
import { MEMO_CONTAINER_COLORS, memoPinColors } from "../../utils/memoUtils/memoUtils";

// Category menu A-Z, "Others" last (like Create Task)
const CATEGORIES_AZ: TaskCategory[] = [...TASK_CATEGORIES].sort((a, b) => {
    if (a === "others") return 1;
    if (b === "others") return -1;
    return CATEGORY_LABELS[a].localeCompare(CATEGORY_LABELS[b]);
});
const INK = Object.entries(TASK_COLORS).map(([name, shades]) => ({ name, hex: shades.normal }));
const PAPER = Object.entries(MEMO_CONTAINER_COLORS).map(([name, hex]) => ({ name, hex }));
const PINS = memoPinColors.map((hex) => ({ name: hex, hex }));
const HHMM = /^\d{2}:\d{2}$/;

/** a colour name Todo-kun used ("blue") or a hex -> the swatch's hex */
const swatchHex = (value: unknown, list: { name: string; hex: string }[]) => {
    const v = String(value ?? "").toLowerCase().replace("gray", "grey");
    return list.find((c) => c.name === v || c.hex.toLowerCase() === v)?.hex ?? null;
};

export type AssistantChoice =
    | { kind: "choose"; question: string; options: AssistantClarifyOption[]; typeHint?: string }
    | { kind: "confirm"; question: string; items: AssistantProposalItem[] };

/** an item's input with these fields changed (category, color, start, …) */
export type ItemPatch = Record<string, unknown>;

interface Props {
    choice: AssistantChoice;
    busy: boolean;
    onPick: (option: AssistantClarifyOption) => void;
    onConfirm: () => void;
    onCancel: () => void;
    /** a change made on the mini form (confirm kind) */
    onEdit: (index: number, patch: ItemPatch) => void;
    /** the "Type something else" row: sent as a normal message */
    onType: (text: string) => void;
    maxLength: number;
}

const TYPE_ICON = { task: Icons.Todo, plan: Icons.Planner, memo: Icons.Memo } as const;
const TYPE_NAME = { task: "To-Do task", plan: "Daily Plan", memo: "Memo" } as const;

const AssistantChoiceCard: React.FC<Props> = ({ choice, busy, onPick, onConfirm, onCancel, onEdit, onType, maxLength }) => {
    const firstRef = useRef<HTMLButtonElement>(null);
    const otherId = useId();
    const formId = useId();
    const [other, setOther] = useState("");
    const [step, setStep] = useState(0);

    // a new card (not an edit on this one): back to item 1, focus its first button
    const cardKey = choice.kind === "confirm"
        ? `c|${choice.question}|${choice.items.map((i) => i.tool).join("|")}`
        : `q|${choice.question}|${choice.options.map((o) => o.label).join("|")}`;
    useEffect(() => {
        setOther("");
        setStep(0);
        firstRef.current?.focus({ preventScroll: true });
    }, [cardKey]);

    const items = choice.kind === "confirm" ? choice.items : [];
    const at = Math.min(step, Math.max(items.length - 1, 0));
    const item = items[at];
    const input = (item?.input ?? {}) as Record<string, unknown>;
    const isLast = at >= items.length - 1;
    const titleBad = !String(input.title ?? "").trim();
    const timesBad = item?.type === "plan" &&
        (!HHMM.test(String(input.start)) || !HHMM.test(String(input.end)) || String(input.end) <= String(input.start));

    const sendOther = () => {
        const text = other.trim();
        if (!text || busy) return;
        if (choice.kind === "confirm" && item) {
            // the text row on the mini form: this item's description (no AI)
            const list = Array.isArray(input.items) ? (input.items as string[]) : null;
            onEdit(at, item.type !== "memo" ? { description: text } : list ? { items: [...list, text].slice(0, 15) } : { text });
            setOther("");
            return;
        }
        onType(text);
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
                placeholder={choice.kind === "confirm" ? (item?.type === "memo" ? (Array.isArray(input.items) ? "Type another item…" : "Type the memo's text…") : "Type a description…") : choice.typeHint || "Type something else…"}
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
                <span>
                    {choice.kind === "confirm" ? "Add this?" : choice.question}
                    {items.length > 1 && <small className="assistant-choice-step"> {at + 1}/{items.length}</small>}
                </span>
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
                    {item && (() => {
                        const Icon = TYPE_ICON[item.type] ?? Icons.Todo;
                        const day = item.type === "plan" ? String(item.when ?? "").replace(/\s*\d{1,2}:\d{2}.*$/, "") : item.when;
                        const desc = item.type === "memo" ? (input.text as string | undefined) : (input.description as string | undefined);
                        const list = Array.isArray(input.items) ? (input.items as string[]) : null;
                        const colours = item.type === "memo" ? PAPER : INK;
                        const colour = swatchHex(input.color, colours);
                        const pin = swatchHex(input.pin_color, PINS) ?? PINS[0].hex;
                        return (
                            <div className="assistant-mini" role="group" aria-label={`${TYPE_NAME[item.type] ?? "Item"} ${item.label}`}>
                                <p className="assistant-mini-title">
                                    <Icon aria-hidden="true" />
                                    <span>
                                        <small>{TYPE_NAME[item.type] ?? "Item"}</small>
                                        {day ? <span className="assistant-choice-when"> · {day}</span> : null}
                                    </span>
                                </p>
                                <div className="assistant-mini-row">
                                    <label htmlFor={`${formId}-title`}>Title</label>
                                    <input
                                        id={`${formId}-title`}
                                        type="text"
                                        className="assistant-mini-select assistant-mini-title-input"
                                        value={String(input.title ?? "")}
                                        maxLength={item.type === "memo" ? 65 : 100}
                                        disabled={busy}
                                        aria-invalid={titleBad}
                                        onChange={(e) => onEdit(at, { title: e.target.value })}
                                    />
                                </div>
                                {titleBad && <p className="assistant-mini-error" role="alert">It needs a title.</p>}
                                {list && <p className="assistant-mini-desc">{list.join(" · ")}</p>}
                                {desc && <p className="assistant-mini-desc">“{desc}”</p>}

                                {item.type === "plan" && (
                                    <div className="assistant-mini-row">
                                        <label htmlFor={`${formId}-start`}>Start</label>
                                        <input
                                            id={`${formId}-start`}
                                            type="time"
                                            className="assistant-mini-time"
                                            value={String(input.start ?? "")}
                                            disabled={busy}
                                            onChange={(e) => onEdit(at, { start: e.target.value })}
                                        />
                                        <label htmlFor={`${formId}-end`}>End</label>
                                        <input
                                            id={`${formId}-end`}
                                            type="time"
                                            className="assistant-mini-time"
                                            value={String(input.end ?? "")}
                                            disabled={busy}
                                            onChange={(e) => onEdit(at, { end: e.target.value })}
                                        />
                                    </div>
                                )}
                                {timesBad && (
                                    <p className="assistant-mini-error" role="alert">
                                        {!HHMM.test(String(input.start)) || !HHMM.test(String(input.end))
                                            ? "Set a start and an end time."
                                            : "The end has to be after the start."}
                                    </p>
                                )}

                                <div className="assistant-mini-row">
                                    <label htmlFor={`${formId}-cat`}>Category</label>
                                    <select
                                        id={`${formId}-cat`}
                                        className="assistant-mini-select"
                                        value={CATEGORIES_AZ.includes(input.category as TaskCategory) ? String(input.category) : "others"}
                                        disabled={busy}
                                        onChange={(e) => onEdit(at, { category: e.target.value })}
                                    >
                                        {CATEGORIES_AZ.map((c) => (
                                            <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                                        ))}
                                    </select>
                                </div>

                                <div className="assistant-mini-row" role="radiogroup" aria-label={item.type === "memo" ? "Paper colour" : "Colour"}>
                                    <span className="assistant-mini-label">{item.type === "memo" ? "Paper" : "Colour"}</span>
                                    <span className="assistant-mini-swatches">
                                        {colours.map((c) => (
                                            <button
                                                key={c.hex}
                                                type="button"
                                                role="radio"
                                                aria-checked={colour === c.hex}
                                                aria-label={c.name}
                                                className={`assistant-mini-swatch${item.type === "memo" ? " is-paper" : ""}${colour === c.hex ? " is-on" : ""}`}
                                                style={{ "--swatch": c.hex } as React.CSSProperties}
                                                disabled={busy}
                                                onClick={() => onEdit(at, { color: c.hex })}
                                            />
                                        ))}
                                    </span>
                                </div>

                                {item.type === "memo" && (
                                    <div className="assistant-mini-row" role="radiogroup" aria-label="Pin colour">
                                        <span className="assistant-mini-label">Pin</span>
                                        <span className="assistant-mini-swatches">
                                            {PINS.map((c) => (
                                                <button
                                                    key={c.hex}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={pin === c.hex}
                                                    aria-label={`Pin ${c.hex}`}
                                                    className={`assistant-mini-swatch is-pin${pin === c.hex ? " is-on" : ""}`}
                                                    style={{ "--swatch": c.hex } as React.CSSProperties}
                                                    disabled={busy}
                                                    onClick={() => onEdit(at, { pin_color: c.hex })}
                                                />
                                            ))}
                                        </span>
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                    <div className="assistant-choice-actions">
                        <button type="button" className="btn btn--secondary assistant-choice-btn" onClick={onCancel} disabled={busy}>
                            Cancel
                        </button>
                        {at > 0 && (
                            <button type="button" className="btn btn--secondary assistant-choice-btn" onClick={() => setStep(at - 1)} disabled={busy}>
                                Back
                            </button>
                        )}
                        {isLast ? (
                            <button
                                ref={firstRef}
                                type="button"
                                className="btn btn--success assistant-choice-btn"
                                onClick={onConfirm}
                                disabled={busy || timesBad || titleBad}
                            >
                                <Icons.Confirm aria-hidden="true" />
                                {busy ? "Adding…" : items.length > 1 ? `Add ${items.length}` : "Add"}
                            </button>
                        ) : (
                            <button
                                ref={firstRef}
                                type="button"
                                className="btn btn--success assistant-choice-btn"
                                onClick={() => setStep(at + 1)}
                                disabled={busy || timesBad || titleBad}
                            >
                                Next
                            </button>
                        )}
                    </div>
                    {typeRow}
                </>
            )}
        </section>
    );
};

export default AssistantChoiceCard;
