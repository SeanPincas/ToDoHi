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

import type { AssistantClarifyOption, AssistantPickPlans, AssistantProposalItem } from "../../api/assistantApi";
import { itemsFor, pictureFor, piecesFor } from "./pickPlans";
import { Icons } from "../../styles/iconLibrary";
import { CATEGORY_LABELS, TASK_CATEGORIES, TASK_CATEGORY_ICON_MAP, TASK_COLORS, type TaskCategory } from "../../utils/taskUtils";
import DropdownMenu, { type DropdownOption } from "../common/dropdownMenu/DropdownMenu";
import { MEMO_CONTAINER_COLORS, memoPinColors } from "../../utils/memoUtils/memoUtils";
import { formatHHMM, formatRangeMinutes, useTimeFormat } from "../../utils/timeFormat";
import TimeWheelModal from "../common/dateSelector/TimeWheelModal";
import ConflictTimeline from "../dailyPlan/ConflictTimeline";

// Category menu A-Z, "Others" last (like Create Task)
const CATEGORIES_AZ: TaskCategory[] = [...TASK_CATEGORIES].sort((a, b) => {
    if (a === "others") return 1;
    if (b === "others") return -1;
    return CATEGORY_LABELS[a].localeCompare(CATEGORY_LABELS[b]);
});
// the app's standard dropdown (like Filters and Settings), with category icons
const CATEGORY_OPTIONS: DropdownOption[] = CATEGORIES_AZ.map((c) => ({ value: c, label: CATEGORY_LABELS[c], iconKey: TASK_CATEGORY_ICON_MAP[c] }));
const INK = Object.entries(TASK_COLORS).map(([name, shades]) => ({ name, hex: shades.normal }));
const PAPER = Object.entries(MEMO_CONTAINER_COLORS).map(([name, hex]) => ({ name, hex }));
const PINS = memoPinColors.map((hex) => ({ name: hex, hex }));
const HHMM = /^\d{2}:\d{2}$/;
/** an hour after "HH:mm", where the End wheel starts (capped at 23:59) */
const addHour = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    const t = Math.min(h * 60 + m + 60, 23 * 60 + 59);
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

/** a colour name Todo-kun used ("blue") or a hex -> the swatch's hex */
const swatchHex = (value: unknown, list: { name: string; hex: string }[]) => {
    const v = String(value ?? "").toLowerCase().replace("gray", "grey");
    return list.find((c) => c.name === v || c.hex.toLowerCase() === v)?.hex ?? null;
};

export type AssistantChoice =
    | { kind: "choose"; question: string; options: AssistantClarifyOption[]; typeHint?: string }
    | { kind: "confirm"; question: string; items: AssistantProposalItem[] }
    /** "Choose which plans": tick the plans the new one takes time from */
    | { kind: "pickPlans"; question: string; data: AssistantPickPlans };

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
    /** "Choose which plans" done: on to the Add card with these parts */
    onPicked?: (items: AssistantProposalItem[]) => void;
    /** the "Type something else" row: sent as a normal message */
    onType: (text: string) => void;
    maxLength: number;
}

const TYPE_ICON = { task: Icons.Todo, plan: Icons.Planner, memo: Icons.Memo } as const;
const TYPE_NAME = { task: "To-Do task", plan: "Daily Plan", memo: "Memo" } as const;

const AssistantChoiceCard: React.FC<Props> = ({ choice, busy, onPick, onConfirm, onCancel, onEdit, onPicked, onType, maxLength }) => {
    const firstRef = useRef<HTMLButtonElement>(null);
    const otherId = useId();
    const formId = useId();
    const [other, setOther] = useState("");
    const [step, setStep] = useState(0);
    // the time wheel (same as Add Plan's), in the user's 12 / 24-hour format
    const [wheel, setWheel] = useState<"start" | "end" | null>(null);
    // a clash card: one picture, of the choice hovered / focused (else the first)
    const [shown, setShown] = useState(0);
    const cardRef = useRef<HTMLElement>(null);
    useTimeFormat(); // re-render when the Time Format setting changes

    // a new card (not an edit on this one): back to item 1, focus its first button
    const cardKey = choice.kind === "confirm"
        ? `c|${choice.question}|${choice.items.map((i) => i.tool).join("|")}`
        : choice.kind === "pickPlans"
            ? `p|${choice.data.title}|${choice.data.clashes.map((c) => c.key).join("|")}`
            : `q|${choice.question}|${choice.options.map((o) => o.label).join("|")}`;
    // "Choose which plans": all ticked to start with (like Make room)
    const [ticked, setTicked] = useState<Set<string>>(new Set());
    useEffect(() => {
        if (choice.kind === "pickPlans") setTicked(new Set(choice.data.clashes.map((c) => c.key)));
    }, [cardKey]);
    useEffect(() => {
        setOther("");
        setStep(0);
        setShown(0);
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
                placeholder={choice.kind === "confirm" ? (item?.type === "memo" ? (Array.isArray(input.items) ? "Type another item…" : "Type the memo's text…") : "Type a description…") : (choice.kind === "choose" && choice.typeHint) || "Type something else…"}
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
        <section ref={cardRef} className="assistant-choice" role="group" aria-label={choice.question}>
            <header className="assistant-choice-head">
                <span>
                    {choice.kind === "confirm" ? "Add this?" : choice.question}
                    {items.length > 1 && <small className="assistant-choice-step"> {at + 1}/{items.length}</small>}
                </span>
                <button type="button" className="assistant-choice-x" onClick={onCancel} aria-label="Dismiss" disabled={busy}>
                    <Icons.Close aria-hidden="true" />
                </button>
            </header>

            {choice.kind === "pickPlans" ? (() => {
                const data = choice.data;
                const pic = pictureFor(data, ticked);
                const parts = piecesFor(data, ticked);
                const toggle = (key: string) => setTicked((now) => {
                    const next = new Set(now);
                    if (next.has(key)) next.delete(key); else next.add(key);
                    return next;
                });
                return (
                    <div className="assistant-choice-options">
                        <div className="assistant-choice-picture" aria-hidden="true">
                            <ConflictTimeline rows={pic.rows} lo={pic.lo} hi={pic.hi} bands={pic.bands} axis names />
                        </div>
                        <fieldset className="assistant-pick-list">
                            <legend className="assistant-sr">Plans to take time from</legend>
                            {data.clashes.map((c) => (
                                <label key={c.key} className="assistant-pick-row">
                                    <input type="checkbox" checked={ticked.has(c.key)} onChange={() => toggle(c.key)} disabled={busy} />
                                    <i style={{ background: c.dot }} aria-hidden="true" />
                                    <span className="assistant-pick-name">{c.title}</span>
                                    <small>{formatRangeMinutes(c.start, c.end)}</small>
                                </label>
                            ))}
                        </fieldset>
                        <p className="assistant-pick-note">
                            {!parts.length
                                ? "No time left for it: tick at least one plan."
                                : parts.length === 1
                                    ? `"${data.title}" gets ${formatRangeMinutes(parts[0][0], parts[0][1])}.`
                                    : `"${data.title}" is split in ${Math.min(parts.length, 3)} parts: ${parts.slice(0, 3).map(([a, b]) => formatRangeMinutes(a, b)).join(", ")}.`}
                            {parts.length > 3 ? " (Only the first 3 fit in one message.)" : ""}
                        </p>
                        <div className="assistant-choice-actions">
                            <button type="button" className="btn btn--secondary assistant-choice-btn" onClick={onCancel} disabled={busy}>
                                Cancel
                            </button>
                            <button
                                ref={firstRef}
                                type="button"
                                className="btn btn--success assistant-choice-btn"
                                onClick={() => onPicked?.(itemsFor(data, ticked))}
                                disabled={busy || !parts.length}
                            >
                                Continue
                            </button>
                        </div>
                    </div>
                );
            })() : choice.kind === "choose" ? (
                <div className="assistant-choice-options">
                    {(() => {
                        const pic = (choice.options[shown] ?? choice.options[0])?.timeline
                            ?? choice.options.find((o) => o.timeline)?.timeline;
                        return pic ? (
                            <div className="assistant-choice-picture" aria-hidden="true">
                                <ConflictTimeline rows={pic.rows} lo={pic.lo} hi={pic.hi} bands={pic.bands} axis names />
                            </div>
                        ) : null;
                    })()}
                    {choice.options.map((option, i) => (
                        <button
                            key={option.label}
                            ref={i === 0 ? firstRef : undefined}
                            type="button"
                            className={`assistant-choice-option${option.recommended ? " is-recommended" : ""}${option.summary ? " is-compact" : ""}${option.timeline && shown === i ? " is-shown" : ""}`}
                            onClick={() => onPick(option)}
                            onMouseEnter={() => option.timeline && setShown(i)}
                            onFocus={() => option.timeline && setShown(i)}
                            disabled={busy}
                        >
                            <span className="assistant-choice-num" aria-hidden="true">{i + 1}</span>
                            <span className="assistant-choice-text">
                                <span className="assistant-choice-label">
                                    {option.label}
                                    {option.recommended && <small className="assistant-choice-rec"> (Recommended)</small>}
                                </span>
                                {option.summary
                                    ? <span className="assistant-choice-summary">{option.summary}</span>
                                    : option.description && <span className="assistant-choice-desc">{option.description}</span>}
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
                                    <>
                                    <div className="assistant-mini-row">
                                        <label htmlFor={`${formId}-start`}>Start</label>
                                        <button
                                            id={`${formId}-start`}
                                            type="button"
                                            className={`assistant-mini-time${input.start ? "" : " is-empty"}`}
                                            disabled={busy}
                                            onClick={() => setWheel("start")}
                                        >
                                            {input.start ? formatHHMM(String(input.start)) : "Set time"}
                                        </button>
                                    </div>
                                    <div className="assistant-mini-row">
                                        <label htmlFor={`${formId}-end`}>End</label>
                                        <button
                                            id={`${formId}-end`}
                                            type="button"
                                            className={`assistant-mini-time${input.end ? "" : " is-empty"}`}
                                            disabled={busy}
                                            onClick={() => setWheel("end")}
                                        >
                                            {input.end ? formatHHMM(String(input.end)) : "Set time"}
                                        </button>
                                    </div>
                                    </>
                                )}
                                {timesBad && (
                                    <p className="assistant-mini-error" role="alert">
                                        {!HHMM.test(String(input.start)) || !HHMM.test(String(input.end))
                                            ? "Set a start and an end time."
                                            : "The end has to be after the start."}
                                    </p>
                                )}

                                <div className="assistant-mini-row">
                                    <span className="assistant-mini-label">Category</span>
                                    <div className="assistant-mini-dropdown" id={`${formId}-cat`}>
                                        <DropdownMenu
                                            label=""
                                            value={CATEGORY_LABELS[(CATEGORIES_AZ.includes(input.category as TaskCategory) ? input.category : "others") as TaskCategory]}
                                            selectedValue={CATEGORIES_AZ.includes(input.category as TaskCategory) ? String(input.category) : "others"}
                                            options={CATEGORY_OPTIONS}
                                            onChange={(value) => onEdit(at, { category: value })}
                                            maxHeight={200}
                                        />
                                    </div>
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
            {item?.type === "plan" && (
                <TimeWheelModal
                    open={wheel !== null}
                    title={wheel === "end" ? "End time" : "Start time"}
                    value={String((wheel === "end" ? input.end : input.start) ?? "")}
                    fallback={wheel === "end" && typeof input.start === "string" ? addHour(input.start) : undefined}
                    onClose={() => setWheel(null)}
                    onPick={(hhmm) => onEdit(at, wheel === "end" ? { end: hhmm } : { start: hhmm })}
                    // over Todo-kun's chat panel, not the middle of the page
                    within={cardRef.current?.closest<HTMLElement>(".assistant-panel") ?? null}
                />
            )}
        </section>
    );
};

export default AssistantChoiceCard;
