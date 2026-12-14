// ------------------------------ ASSISTANT API (NOTEBOOK HELPER) ------------------------------
// Talks to /api/assistant (context/ai-assistant-plan.md). The API key and the
// AI calls live only on the backend; the browser only sends the message.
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
    /** shown on the chip, e.g. "9:00 PM" */
    label: string;
    /** the full message to send when the chip is picked */
    message: string;
}

/** "Did you mean 9:00 AM or 9:00 PM?": send it back on that turn in `history`. */
export interface AssistantClarify {
    raw: string;
    original: string;
    options: AssistantClarifyOption[];
}

/** Something the helper did (Phase 4: add task / plan / memo), with its Undo. */
export interface AssistantAction {
    type: string;
    id: string;
    label: string;
    when?: string;
    undo?: { method: "DELETE" | "POST" | "PUT" | "PATCH"; path: string };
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
            remaining: res.data?.remaining ?? undefined,
        };
    } catch (err) {
        if (isAxiosError(err)) {
            if (err.code === "ECONNABORTED") {
                throw new AssistantError("The helper took too long to answer. Please try again.", 0);
            }
            if (!err.response) {
                throw new AssistantError("Couldn't reach the helper. Check your connection and try again.", 0);
            }
            throw new AssistantError(
                apiErrorMessage(err, "The helper is resting for now. Please try again later."),
                err.response.status,
            );
        }
        throw new AssistantError("Something went wrong. Please try again.", 0);
    }
};
