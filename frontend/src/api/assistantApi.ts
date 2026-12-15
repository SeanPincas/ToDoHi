// ------------------------------ ASSISTANT API (TODO-KUN, THE AI HELPER) ------------------------------
// Talks to /api/assistant (context/ai-assistant-plan.md). The API key and the
// AI calls live only on the backend; the browser only sends the message.
import type { TimelineData } from "../components/dailyPlan/ConflictTimeline";
import axios, { isAxiosError } from "axios";
import { authHeaders } from "../utils/authHeaders";
import { API_BASE } from "../utils/uploadUrl";
import { apiErrorMessage } from "../utils/apiError";

const API_URL = `${API_BASE}/assistant`;

/** Long enough for a sleeping free-tier server to wake up (~30-50 s) plus a reply. */
const SEND_TIMEOUT_MS = 70000;
const STATUS_TIMEOUT_MS = 20000;

export const ASSISTANT_MAX_LENGTH = 300;

// ------------------------------ TYPES ------------------------------
export interface AssistantAllowance {
    limit: number;
    remaining: number;
}

export interface AssistantTokens {
    limit: number;
    used: number;
    /** 0-100 */
    percentLeft: number;
}

/** What's left today: quick questions (free, rules), AI answers, and AI tokens (the ring). */
export interface AssistantRemaining {
    free: AssistantAllowance;
    ai: AssistantAllowance;
    aiTokens: AssistantTokens;
}

export interface AssistantClarifyOption {
    /** shown on the option, e.g. "Daily Plan" or "9:00 PM" */
    label: string;
    /** one line under the label, e.g. "A block in your Daily Planner, 5–6 PM" */
    description?: string;
    /** Todo-kun's best guess: marked "(Recommended)" and listed first */
    recommended?: boolean;
    /** the full message to send when the option is picked */
    message: string;
    /** picking it goes straight to the "Add this?" card (e.g. a plan clash) */
    proposal?: { items: AssistantProposalItem[] };
    /** one short line under the label (a clash choice), shown in place of the description */
    summary?: string;
    /** a plan clash choice: the picture of what it does (like the planner's) */
    timeline?: TimelineData;
    /** "Choose which plans": a checklist of the clashing plans (minutes since midnight) */
    pickPlans?: AssistantPickPlans;
}

/** the data for the "Choose which plans" checklist (a plan clash) */
export interface AssistantPickPlans {
    title: string;
    dot: string;
    /** the asked time, [start, end] in minutes since midnight */
    asked: [number, number];
    /** the new plan's add_plan input (title, date, category…) */
    plan: Record<string, unknown>;
    clashes: { key: string; title: string; start: number; end: number; dot: string }[];
}

/** "Did you mean 9:00 AM or 9:00 PM?": send it back on that turn in `history`. */
export interface AssistantClarify {
    raw: string;
    original: string;
    /** a short title for the card (e.g. a plan clash); else the reply is used */
    question?: string;
    /** a memo with only a title: the card's text row becomes its description */
    memo?: { title: string; category?: string; color?: string };
    /** "What time will it end?": the plan waiting for its end (sent back in history) */
    plan?: { title: string; date: string; start: string; both?: boolean };
    options: AssistantClarifyOption[];
}

/** Something the helper did (Phase 4: add task / plan / memo), with its Undo. */
export interface AssistantAction {
    type: string;
    id: string;
    label: string;
    when?: string;
    /** body: only for "Use the new plan" (the old plans to put back) */
    undo?: { method: "DELETE" | "POST" | "PUT" | "PATCH"; path: string; body?: unknown };
}

/** One addition Todo-kun prepared; nothing is saved until the person clicks Add. */
export interface AssistantProposalItem {
    tool: "create_task" | "add_plan" | "create_memo";
    input: Record<string, unknown>;
    type: "task" | "plan" | "memo";
    label: string;
    when?: string;
}

export interface AssistantTurn {
    role: "user" | "assistant";
    text: string;
    clarify?: AssistantClarify;
}

export interface AssistantReply {
    reply: string;
    actions: AssistantAction[];
    clarify?: AssistantClarify;
    /** additions waiting for the person's "Add" click (the confirm card) */
    proposal?: { items: AssistantProposalItem[] };
    remaining?: AssistantRemaining;
}

export interface AssistantStatus {
    enabled: boolean;
    remaining?: AssistantRemaining;
    maxLength?: number;
    isGuest?: boolean;
}

/** A failed send: `status` 429 = a daily limit, 503 = resting / off, 0 = no connection. */
export class AssistantError extends Error {
    status: number;
    constructor(message: string, status: number) {
        super(message);
        this.name = "AssistantError";
        this.status = status;
    }
}

// ------------------------------ HELPERS ------------------------------
const timeZone = (): string | undefined => {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
    } catch {
        return undefined;
    }
};

/** Only what the server reads: the last few turns, text and clarify only. */
const trimHistory = (history: AssistantTurn[]): AssistantTurn[] =>
    history.slice(-4).map(({ role, text, clarify }) => (clarify ? { role, text, clarify } : { role, text }));

// ------------------------------ API CALLS ------------------------------
/** Is the helper on, and how much is left today? Never throws: off on any error. */
export const getAssistantStatus = async (): Promise<AssistantStatus> => {
    try {
        const res = await axios.get(`${API_URL}/status`, { ...authHeaders(), timeout: STATUS_TIMEOUT_MS });
        return { enabled: Boolean(res.data?.enabled), ...res.data };
    } catch {
        return { enabled: false };
    }
};

/** The person clicked Add: save the prepared items. No AI call, not counted. */
export const confirmAssistantProposal = async (
    items: AssistantProposalItem[],
): Promise<{ reply: string; actions: AssistantAction[]; clarify?: AssistantClarify }> => {
    try {
        const res = await axios.post(
            `${API_URL}/confirm`,
            { items: items.map(({ tool, input }) => ({ tool, input })), timeZone: timeZone() },
            { ...authHeaders(), timeout: SEND_TIMEOUT_MS },
        );
        return {
            reply: String(res.data?.reply ?? ""),
            actions: Array.isArray(res.data?.actions) ? res.data.actions : [],
            // times changed on the card now clash: nothing saved, a clash card instead
            clarify: res.data?.clarify?.options?.length ? res.data.clarify : undefined,
        };
    } catch (err) {
        const status = isAxiosError(err) ? err.response?.status ?? 0 : 0;
        throw new AssistantError(apiErrorMessage(err, "Couldn't add that. Please try again."), status);
    }
};

/** Only the app's own delete routes for things Todo-kun added can be undone. */
const UNDO_PATH = /^\/(?:tasks|memoboard)\/[a-f0-9]{24}$|^\/daily-plans\/\d{4}-\d{2}-\d{2}\/[a-f0-9]{24}$/;

/** Undo one thing Todo-kun added (its receipt's Undo). Throws AssistantError. */
export const undoAssistantAction = async (action: AssistantAction): Promise<void> => {
    const undo = action.undo;
    // a plan that trimmed others: one call removes it and puts them back
    const restorePlans = undo?.method === "POST" && undo.path === "/assistant/undo-plan";
    if (!undo || (!restorePlans && (undo.method !== "DELETE" || !UNDO_PATH.test(undo.path)))) {
        throw new AssistantError("This one can't be undone here. Remove it in the app.", 400);
    }
    try {
        if (restorePlans) await axios.post(`${API_BASE}${undo.path}`, undo.body, { ...authHeaders(), timeout: STATUS_TIMEOUT_MS });
        else await axios.delete(`${API_BASE}${undo.path}`, { ...authHeaders(), timeout: STATUS_TIMEOUT_MS });
    } catch (err) {
        const status = isAxiosError(err) ? err.response?.status ?? 0 : 0;
        // already gone (deleted in the app): nothing left to undo
        if (status === 404) return;
        throw new AssistantError(apiErrorMessage(err, "Couldn't undo that. Please try again."), status);
    }
};

/** Sends one message. Throws AssistantError with a message ready to show. */
export const sendAssistantMessage = async (message: string, history: AssistantTurn[] = []): Promise<AssistantReply> => {
    try {
        const res = await axios.post(
            API_URL,
            { message: message.slice(0, ASSISTANT_MAX_LENGTH), history: trimHistory(history), timeZone: timeZone() },
            { ...authHeaders(), timeout: SEND_TIMEOUT_MS },
        );
        return {
            reply: String(res.data?.reply ?? ""),
            actions: Array.isArray(res.data?.actions) ? res.data.actions : [],
            clarify: res.data?.clarify ?? undefined,
            proposal: res.data?.proposal?.items?.length ? res.data.proposal : undefined,
            remaining: res.data?.remaining ?? undefined,
        };
    } catch (err) {
        if (isAxiosError(err)) {
            if (err.code === "ECONNABORTED") {
                throw new AssistantError("Todo-kun took too long to answer. Please try again.", 0);
            }
            if (!err.response) {
                throw new AssistantError("Couldn't reach Todo-kun. Check your connection and try again.", 0);
            }
            throw new AssistantError(
                apiErrorMessage(err, "Todo-kun is resting for now. Please try again later."),
                err.response.status,
            );
        }
        throw new AssistantError("Something went wrong. Please try again.", 0);
    }
};
