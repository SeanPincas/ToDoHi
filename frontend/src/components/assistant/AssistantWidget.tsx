// ============================================================================
// AssistantWidget.tsx: Todo-kun, the AI helper (context/ai-assistant-plan.md).
// Mascot: TodoKun.tsx (a boy with round glasses).
//   - a round button, bottom-right, on the signed-in pages
//   - desktop (≥1024px): a spiral-page panel above the button
//   - phones / tablets (≤1023px): the same page as a centred modal
// The chat lives in this component's state: it stays while moving between
// pages (SignedInModals stays mounted) and clears on reload or logout.
// ============================================================================
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

import {
    ASSISTANT_MAX_LENGTH,
    AssistantError,
    confirmAssistantProposal,
    getAssistantStatus,
    sendAssistantMessage,
    undoAssistantAction,
    type AssistantAction,
    type AssistantClarify,
    type AssistantClarifyOption,
    type AssistantRemaining,
    type AssistantTurn,
} from "../../api/assistantApi";
import { useAuthContext } from "../../context/AuthContext";
import { useMemoContext } from "../../context/MemoContext";
import { useToast } from "../../context/ToastContext";
import { useTodo } from "../../context/TodoContext";
import { announce, PLANS_CHANGED, TASKS_CHANGED } from "../../utils/linkEvents";
import { Icons } from "../../styles/iconLibrary";
import GuideButton from "../common/guide/GuideButton";
import AssistantChoiceCard, { type AssistantChoice, type ItemPatch } from "./AssistantChoiceCard";
import AssistantReceipt from "./AssistantReceipt";
import AssistantUsageRing from "./AssistantUsageRing";
import TodoKun, { type TodoKunMood } from "./TodoKun";
import "./AssistantWidget.css";

/** pages that show the round button (the signed-in notebook pages) */
const PAGES = ["/", "/memoboard"];
const COMPACT_QUERY = "(max-width: 1023px)";
/** after this long, say the server may be waking up (free hosting sleeps) */
const SLOW_MS = 8000;
const SUGGESTIONS = ["What's left today?", "What's on my plan tomorrow?", "How does the streak work?"];

interface Note {
    id: number;
    role: "user" | "assistant";
    text: string;
    clarify?: AssistantClarify;
    /** things Todo-kun added with this reply (receipts with Undo) */
    actions?: AssistantAction[];
    /** an error or limit note: shown, but never sent back as history */
    tone?: "error" | "limit";
}

/** typed answers to the confirm card */
const YES = /^(yes|yep|yeah|yup|ok|okay|sure|confirm|go ahead|do it|add( it| them)?|please do)\b/i;
const NO = /^(no|nope|nah|cancel|don'?t|stop|never ?mind|skip)\b/i;

/** a reply that apologises or brings bad news: Todo-kun looks sad after it */
const SAD_REPLY = /\b(sorry|apologi[sz]e|unfortunately|i'?m afraid|i can(?:'|no)t|i couldn'?t|i'?m (?:not able|unable)|not able to|unable to)\b/i;

/** plain text only: drop stray markdown bold the model might add */
const cleanReply = (text: string) => text.replace(/\*\*(.+?)\*\*/g, "$1").trim();

const useMediaQuery = (query: string) => {
    const [matches, setMatches] = useState(() => window.matchMedia?.(query).matches ?? false);
    useEffect(() => {
        const media = window.matchMedia?.(query);
        if (!media) return;
        const update = () => setMatches(media.matches);
        update();
        media.addEventListener("change", update);
        return () => media.removeEventListener("change", update);
    }, [query]);
    return matches;
};

/** what Todo-kun says when the Add card is cancelled (one picked at random) */
const CANCEL_REPLIES = [
    "Okay, I won't add it.",
    "Got it, nothing added.",
    "No problem, I'll leave it out.",
    "Alright, scrapped. Your notebook stays as it was.",
    "Sure thing, I didn't add anything.",
    "Okay! Let me know if you change your mind.",
    "Cancelled. Nothing was saved.",
    "Fair enough, I'll skip that one.",
    "No worries, it's not on your list.",
    "Okay, never mind that one. What's next?",
];
const pickOne = (list: string[]) => list[Math.floor(Math.random() * list.length)];

const AssistantWidget: React.FC = () => {
    const { user } = useAuthContext();
    const { fetchTasks } = useTodo();
    const { loadMemos } = useMemoContext();
    const toast = useToast();
    const location = useLocation();
    const compact = useMediaQuery(COMPACT_QUERY);
    const titleId = useId();
    const inputId = useId();

    const [enabled, setEnabled] = useState(false);
    const [isGuest, setIsGuest] = useState(Boolean(user?.isGuest));
    const [remaining, setRemaining] = useState<AssistantRemaining | null>(null);
    const [open, setOpen] = useState(false);
    const [notes, setNotes] = useState<Note[]>([]);
    const [draft, setDraft] = useState("");
    const [sending, setSending] = useState(false);
    const [slow, setSlow] = useState(false);
    // the pop-up card above the typing box: a question with choices, or "Add this?"
    const [choice, setChoice] = useState<AssistantChoice | null>(null);
    // a memo waiting for its description ("Any description for "Dancing"?")
    const memoDraft = useRef<{ title: string; category?: string; color?: string } | null>(null);
    const [choiceBusy, setChoiceBusy] = useState(false);
    // receipt Undo state, by action id
    const [undoState, setUndoState] = useState<Record<string, "undoing" | "undone">>({});
    // Todo-kun's face follows the chat: thinking while waiting, talking while
    // a reply appears, sad on an error or limit, happy otherwise
    const [mood, setMood] = useState<TodoKunMood>("happy");
    const moodTimer = useRef<number | undefined>(undefined);

    // Intro: before the first message, only the greeting shows Todo-kun. On the
    // first send the greeting fades, then his face glides up into the header.
    const [introDone, setIntroDone] = useState(false);
    const [introLeaving, setIntroLeaving] = useState(false);
    const greetingFaceRef = useRef<HTMLSpanElement>(null);
    const titleFaceRef = useRef<HTMLSpanElement>(null);
    const glideFrom = useRef<DOMRect | null>(null);

    const nextId = useRef(1);
    const listRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const launcherRef = useRef<HTMLButtonElement>(null);

    const onPage = PAGES.includes(location.pathname);

    const refreshStatus = useCallback(async () => {
        const status = await getAssistantStatus();
        setEnabled(status.enabled);
        if (status.remaining) setRemaining(status.remaining);
        if (typeof status.isGuest === "boolean") setIsGuest(status.isGuest);
    }, []);

    // is Todo-kun on? (off, missing key or any error: no button at all)
    useEffect(() => {
        void refreshStatus();
    }, [refreshStatus]);

    // focus the message box on open; give focus back to the button on close
    useEffect(() => {
        if (open) {
            void refreshStatus();
            requestAnimationFrame(() => inputRef.current?.focus());
        }
    }, [open, refreshStatus]);

    // the typing box grows with the text (up to its CSS max-height, then scrolls)
    useLayoutEffect(() => {
        const input = inputRef.current;
        if (!input) return;
        input.style.height = "auto";
        input.style.height = `${input.scrollHeight}px`;
    }, [draft, open, compact]);

    // newest note in view
    useEffect(() => {
        const list = listRef.current;
        if (list) list.scrollTop = list.scrollHeight;
    }, [notes, sending, open]);

    // talk for a moment (longer replies, longer talk), then settle: sad after
    // an apology or bad news, happy otherwise. The face keeps that look until
    // the next reply.
    const talkThenSettle = useCallback((reply: string) => {
        window.clearTimeout(moodTimer.current);
        setMood("talking");
        const ms = Math.min(4000, Math.max(1200, reply.length * 30));
        const after: TodoKunMood = SAD_REPLY.test(reply) ? "sad" : "happy";
        moodTimer.current = window.setTimeout(() => setMood(after), ms);
    }, []);

    useEffect(() => () => window.clearTimeout(moodTimer.current), []);

    const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    /** first send: fade the greeting, then glide the face to the header */
    const leaveIntro = () => {
        if (introDone || introLeaving) return;
        if (reducedMotion()) {
            setIntroDone(true);
            return;
        }
        setIntroLeaving(true);
        window.setTimeout(() => {
            glideFrom.current = greetingFaceRef.current?.getBoundingClientRect() ?? null;
            setIntroDone(true);
            setIntroLeaving(false);
        }, 220);
    };

    // the glide (FLIP): start the header face where the greeting face was
    useLayoutEffect(() => {
        const from = glideFrom.current;
        const face = titleFaceRef.current;
        glideFrom.current = null;
        if (!introDone || !from || !face || typeof face.animate !== "function") return;
        const to = face.getBoundingClientRect();
        if (!to.width) return;
        const dx = from.left - to.left;
        const dy = from.top - to.top;
        const scale = from.width / to.width;
        face.animate(
            [
                { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
                { transform: "translate(0, 0) scale(1)" },
            ],
            { duration: 480, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
        );
    }, [introDone]);

    /** what Todo-kun added (or undid) shows on the dashboard at once */
    const refreshFor = useCallback((actions: AssistantAction[]) => {
        const types = new Set(actions.map((a) => a.type));
        if (types.has("task")) void fetchTasks();
        if (types.has("plan")) {
            announce(PLANS_CHANGED); // To-Do list (a plan for today has a task) and charts
            announce(TASKS_CHANGED, { taskId: "", hasPlan: true }); // the Daily Planner card
        }
        if (types.has("memo")) void loadMemos();
    }, [fetchTasks, loadMemos]);

    const undo = async (action: AssistantAction) => {
        if (undoState[action.id]) return;
        setUndoState((s) => ({ ...s, [action.id]: "undoing" }));
        try {
            await undoAssistantAction(action);
            setUndoState((s) => ({ ...s, [action.id]: "undone" }));
            refreshFor([action]);
            toast.success(`Removed “${action.label}”`);
        } catch (err) {
            setUndoState((s) => {
                const next = { ...s };
                delete next[action.id];
                return next;
            });
            toast.error("Couldn't undo", err instanceof Error ? err.message : undefined);
        }
    };

    const close = useCallback(() => {
        setOpen(false);
        requestAnimationFrame(() => launcherRef.current?.focus());
    }, []);

    const addNote = (note: Omit<Note, "id">) => setNotes((list) => [...list, { ...note, id: nextId.current++ }]);

    /** "Add" on the confirm card: save what Todo-kun prepared (no AI call) */
    const confirmChoice = async () => {
        if (!choice || choice.kind !== "confirm" || choiceBusy) return;
        setChoiceBusy(true);
        window.clearTimeout(moodTimer.current);
        setMood("thinking");
        try {
            const done = await confirmAssistantProposal(choice.items);
            if (done.clarify) {
                // the edited times clash: pick on the clash card (nothing saved yet)
                addNote({ role: "assistant", text: done.reply, clarify: done.clarify });
                setChoice({ kind: "choose", question: done.clarify.question || done.reply, options: done.clarify.options });
                talkThenSettle(done.reply);
                return;
            }
            setChoice(null);
            addNote({ role: "assistant", text: done.reply || "Done!", actions: done.actions });
            if (done.actions.length) refreshFor(done.actions);
            talkThenSettle(done.reply);
        } catch (err) {
            addNote({ role: "assistant", text: err instanceof Error ? err.message : "Couldn't add that.", tone: "error" });
            setMood("sad");
        } finally {
            setChoiceBusy(false);
            requestAnimationFrame(() => inputRef.current?.focus());
        }
    };

    /** a change on the mini add form: only this item, nothing sent */
    const editItem = (index: number, patch: ItemPatch) => {
        setChoice((current) => {
            if (!current || current.kind !== "confirm") return current;
            const items = current.items.map((item, i) => {
                if (i !== index) return item;
                const input = { ...item.input, ...patch };
                for (const key of Object.keys(patch)) if (patch[key] === undefined) delete input[key];
                // a memo's typed text replaces its list; the card line follows
                const when = item.type === "memo" && typeof patch.text === "string"
                    ? `"${patch.text.length > 50 ? `${patch.text.slice(0, 48).trimEnd()}…` : patch.text}"`
                    : item.when;
                // the card's title field: the label follows what's typed
                const label = typeof patch.title === "string" ? patch.title.trim() || item.label : item.label;
                return { ...item, input, when, label };
            });
            return { ...current, items };
        });
    };

    /** echo: show the person's "Cancel" (not when they typed "no" themselves) */
    const cancelChoice = (echo = true) => {
        if (!choice || choiceBusy) return;
        memoDraft.current = null;
        const wasConfirm = choice.kind === "confirm";
        setChoice(null);
        // the person's own "Cancel" first, so the reply clearly answers it
        if (echo) addNote({ role: "user", text: "Cancel" });
        addNote({ role: "assistant", text: wasConfirm ? pickOne(CANCEL_REPLIES) : "Okay, never mind." });
        requestAnimationFrame(() => inputRef.current?.focus());
    };

    /** typed words while "Any description?" is up: they become the memo's text */
    const describeMemo = (text: string) => {
        const memo = memoDraft.current;
        if (!memo) return false;
        memoDraft.current = null;
        addNote({ role: "user", text });
        const snippet = text.length > 50 ? `${text.slice(0, 48).trimEnd()}…` : text;
        setChoice({
            kind: "confirm",
            question: "Add this?",
            items: [{ tool: "create_memo", input: { ...memo, text }, type: "memo", label: memo.title, when: `"${snippet}"` }],
        });
        return true;
    };

    /** an option on the choice card: straight to "Add this?" if it carries
        the additions (a plan clash), otherwise sent as a message */
    const pickOption = (option: AssistantClarifyOption) => {
        setChoice(null);
        memoDraft.current = null;
        // "Choose which plans": the checklist card
        if (option.pickPlans) {
            addNote({ role: "user", text: option.label });
            setChoice({ kind: "pickPlans", question: "Take time from which plans?", data: option.pickPlans });
            return;
        }
        if (option.proposal?.items.length) {
            addNote({ role: "user", text: option.label });
            setChoice({ kind: "confirm", question: "Add this?", items: option.proposal.items });
            return;
        }
        void send(option.message, false);
    };

    const send = async (raw: string, fromDraft: boolean) => {
        const text = raw.trim().slice(0, ASSISTANT_MAX_LENGTH);
        if (!text || sending || choiceBusy) return;

        // "yes" / "no" typed while the confirm card is up answers it
        if (choice?.kind === "confirm" && (YES.test(text) || NO.test(text))) {
            addNote({ role: "user", text });
            if (fromDraft) setDraft("");
            if (YES.test(text)) void confirmChoice();
            else cancelChoice(false);
            return;
        }
        // the description for a memo that only had a title
        if (choice?.kind === "choose" && memoDraft.current && !/^(?:option\s*|#)?\d$/i.test(text)) {
            if (fromDraft) setDraft("");
            setChoice(null);
            describeMemo(text);
            return;
        }

        // "1", "2", "option 2" typed while a choice card is up picks it
        const numbered = choice?.kind === "choose" ? text.toLowerCase().match(/^(?:option\s*|#)?(\d)$/) : null;
        if (choice?.kind === "choose" && numbered && choice.options[Number(numbered[1]) - 1]) {
            if (fromDraft) setDraft("");
            pickOption(choice.options[Number(numbered[1]) - 1]);
            return;
        }
        setChoice(null); // a new message replaces any open card

        const history: AssistantTurn[] = notes
            .filter((note) => !note.tone)
            .map(({ role, text: t, clarify }) => (clarify ? { role, text: t, clarify } : { role, text: t }));

        leaveIntro();
        addNote({ role: "user", text });
        if (fromDraft) setDraft("");
        setSending(true);
        window.clearTimeout(moodTimer.current);
        setMood("thinking");
        const slowTimer = window.setTimeout(() => setSlow(true), SLOW_MS);

        try {
            const reply = await sendAssistantMessage(text, history);
            const answer = cleanReply(reply.reply) || "…";
            addNote({ role: "assistant", text: answer, clarify: reply.clarify, actions: reply.actions });
            if (reply.remaining) setRemaining(reply.remaining);
            if (reply.clarify?.options?.length) {
                setChoice({
                    kind: "choose",
                    question: reply.clarify.question || answer,
                    options: reply.clarify.options,
                    typeHint: reply.clarify.memo ? "Type a description…" : undefined,
                });
                memoDraft.current = reply.clarify.memo ?? null;
            } else if (reply.proposal?.items.length) {
                setChoice({ kind: "confirm", question: answer, items: reply.proposal.items });
            }
            if (reply.actions.length) refreshFor(reply.actions);
            talkThenSettle(answer);
        } catch (err) {
            const status = err instanceof AssistantError ? err.status : 0;
            const message = err instanceof Error ? err.message : "Something went wrong. Please try again.";
            addNote({ role: "assistant", text: message, tone: status === 429 ? "limit" : "error" });
            setMood("sad"); // stays sad until the next message
            // keep what they typed, so it can be sent again
            if (fromDraft) setDraft((current) => current || text);
            void refreshStatus();
        } finally {
            window.clearTimeout(slowTimer);
            setSlow(false);
            setSending(false);
            requestAnimationFrame(() => inputRef.current?.focus());
        }
    };

    if (!enabled || !onPage) return null;

    const name = user?.username && !isGuest ? user.username : null;

    const panel = (
        <div
            className={`assistant-panel spiral-page ruled-paper rule-scope${compact ? " is-compact" : ""}`}
            role="dialog"
            aria-modal={compact}
            aria-labelledby={titleId}
            onKeyDown={(event) => {
                // Escape inside a pop-up opened from here (the time wheel lives
                // outside this panel in the page) closes only that pop-up
                if (!event.currentTarget.contains(event.target as Node)) return;
                if (event.key === "Escape") {
                    event.stopPropagation();
                    close();
                }
            }}
            onMouseDown={(event) => event.stopPropagation()}
        >
            <header className="spiral-page-head">
                <h3 id={titleId} className={`spiral-page-title${introDone ? " is-shown" : " is-intro"}`}>
                    <span ref={titleFaceRef} className="todo-kun-slot todo-kun-slot--title">
                        <TodoKun size={50} mood={mood} className="todo-kun--title" />
                    </span>
                    <span className="assistant-title-text">Todo-kun</span>
                    <small className="assistant-ai-tag">AI</small>
                    <GuideButton guide="assistant" className="assistant-title-guide" />
                </h3>
                <button
                    type="button"
                    className="btn btn--secondary btn--icon spiral-page-close"
                    onClick={close}
                    aria-label="Close"
                    data-tooltip="Close"
                >
                    <Icons.Close />
                </button>
            </header>

            <div className="assistant-notes" ref={listRef} aria-live="polite">
                {!introDone && (
                    <div className={`assistant-note assistant-note--helper assistant-greeting${introLeaving ? " is-leaving" : ""}`}>
                        <span ref={greetingFaceRef} className="todo-kun-slot todo-kun-slot--greeting">
                            <TodoKun size={64} mood={mood} className="todo-kun--greeting" />
                        </span>
                        <p>
                            {name ? `Hi ${name}!` : "Hi!"} I'm <b>Todo-kun</b>, your AI helper. Ask about your tasks,
                            plans and memos, or how ToDoHi works.
                        </p>
                        <div className="assistant-chips">
                            {SUGGESTIONS.map((q) => (
                                <button key={q} type="button" className="assistant-chip" onClick={() => void send(q, false)} disabled={sending}>
                                    {q}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {notes.map((note) =>
                    note.role === "user" ? (
                        <p key={note.id} className="assistant-note assistant-note--user">{note.text}</p>
                    ) : (
                        <div
                            key={note.id}
                            className={`assistant-note assistant-note--helper${note.tone ? ` is-${note.tone}` : ""}`}
                            role={note.tone ? "alert" : undefined}
                        >
                            <p>{note.text}</p>
                            {note.actions?.map((action) => (
                                <AssistantReceipt
                                    key={action.id}
                                    action={action}
                                    state={undoState[action.id] ?? "idle"}
                                    onUndo={() => void undo(action)}
                                />
                            ))}
                        </div>
                    ),
                )}

                {sending && (
                    <p className="assistant-thinking" role="status">
                        {slow ? "Waking Todo-kun up, this can take a moment" : "Todo-kun is thinking"}
                        <span className="assistant-dots" aria-hidden="true"><i /><i /><i /></span>
                    </p>
                )}
            </div>

            {choice && (
                <AssistantChoiceCard
                    choice={choice}
                    busy={choiceBusy}
                    onPick={pickOption}
                    onConfirm={() => void confirmChoice()}
                    onCancel={() => cancelChoice()}
                    onEdit={editItem}
                    onPicked={(items) => setChoice({ kind: "confirm", question: "Add this?", items })}
                    onType={(text) => {
                        setChoice(null);
                        if (describeMemo(text)) return;
                        void send(text, false);
                    }}
                    maxLength={ASSISTANT_MAX_LENGTH}
                />
            )}

            <form
                className="assistant-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    void send(draft, true);
                }}
            >
                <div className="assistant-box">
                    {/* characters typed, in the box's bottom-left corner */}
                    <span className={`assistant-count${draft.length > ASSISTANT_MAX_LENGTH * 0.9 ? " is-near" : ""}`} aria-hidden="true">
                        {draft.length}/{ASSISTANT_MAX_LENGTH}
                    </span>
                    <label htmlFor={inputId} className="assistant-sr">Message</label>
                    <textarea
                        id={inputId}
                        ref={inputRef}
                        className="assistant-input"
                        rows={compact ? 1 : 2}
                        maxLength={ASSISTANT_MAX_LENGTH}
                        placeholder="Reply"
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                            // Enter sends, Shift+Enter starts a new line
                            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                                event.preventDefault();
                                void send(draft, true);
                            }
                        }}
                    />
                    <AssistantUsageRing remaining={remaining} isGuest={isGuest} />
                    <button
                        type="submit"
                        className="btn btn--primary btn--icon assistant-send"
                        aria-label="Send"
                        data-tooltip="Send"
                        disabled={!draft.trim() || sending}
                    >
                        <Icons.Send />
                    </button>
                </div>
            </form>
        </div>
    );

    return (
        <>
            {!(compact && open) && (
                <button
                    ref={launcherRef}
                    type="button"
                    className={`assistant-launcher${open ? " is-open" : ""}`}
                    aria-label={open ? "Close Todo-kun" : "Open Todo-kun, the AI helper"}
                    aria-expanded={open}
                    aria-haspopup="dialog"
                    data-tooltip={open ? "Close Todo-kun" : "Todo-kun · AI helper"}
                    onClick={() => (open ? close() : setOpen(true))}
                >
                    {open ? <Icons.Close aria-hidden="true" /> : <TodoKun size={42} mood={mood} />}
                </button>
            )}

            {open && (compact ? (
                <div className="assistant-overlay" onMouseDown={close}>
                    {panel}
                </div>
            ) : panel)}
        </>
    );
};

export default AssistantWidget;
