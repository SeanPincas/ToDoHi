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
    getAssistantStatus,
    sendAssistantMessage,
    type AssistantClarify,
    type AssistantRemaining,
    type AssistantTurn,
} from "../../api/assistantApi";
import { useAuthContext } from "../../context/AuthContext";
import { Icons } from "../../styles/iconLibrary";
import GuideButton from "../common/guide/GuideButton";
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
    /** an error or limit note: shown, but never sent back as history */
    tone?: "error" | "limit";
}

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

const AssistantWidget: React.FC = () => {
    const { user } = useAuthContext();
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

    // talk for a moment (longer replies, longer talk), then smile
    const talkThenSmile = useCallback((reply: string) => {
        window.clearTimeout(moodTimer.current);
        setMood("talking");
        const ms = Math.min(4000, Math.max(1200, reply.length * 30));
        moodTimer.current = window.setTimeout(() => setMood("happy"), ms);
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

    const close = useCallback(() => {
        setOpen(false);
        requestAnimationFrame(() => launcherRef.current?.focus());
    }, []);

    const addNote = (note: Omit<Note, "id">) => setNotes((list) => [...list, { ...note, id: nextId.current++ }]);

    const send = async (raw: string, fromDraft: boolean) => {
        const text = raw.trim().slice(0, ASSISTANT_MAX_LENGTH);
        if (!text || sending) return;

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
            addNote({ role: "assistant", text: answer, clarify: reply.clarify });
            if (reply.remaining) setRemaining(reply.remaining);
            talkThenSmile(answer);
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
    const lastId = notes.length ? notes[notes.length - 1].id : 0;

    const panel = (
        <div
            className={`assistant-panel spiral-page ruled-paper rule-scope${compact ? " is-compact" : ""}`}
            role="dialog"
            aria-modal={compact}
            aria-labelledby={titleId}
            onKeyDown={(event) => {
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
                            {note.clarify && note.id === lastId && (
                                <div className="assistant-chips">
                                    {note.clarify.options.map((option) => (
                                        <button
                                            key={option.label}
                                            type="button"
                                            className="assistant-chip"
                                            onClick={() => void send(option.message, false)}
                                            disabled={sending}
                                        >
                                            {option.label}
                                        </button>
                                    ))}
                                </div>
                            )}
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

            <form
                className="assistant-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    void send(draft, true);
                }}
            >
                <div className="assistant-box">
                    <label htmlFor={inputId} className="assistant-sr">Message</label>
                    <textarea
                        id={inputId}
                        ref={inputRef}
                        className="assistant-input"
                        rows={compact ? 1 : 2}
                        maxLength={ASSISTANT_MAX_LENGTH}
                        placeholder={compact ? "Ask about your day…" : "Ask about your day, or how ToDoHi works…"}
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
                    <AssistantUsageRing
                        remaining={remaining}
                        isGuest={isGuest}
                        length={draft.length}
                        maxLength={ASSISTANT_MAX_LENGTH}
                    />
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
