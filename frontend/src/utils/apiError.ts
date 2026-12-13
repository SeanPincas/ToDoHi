// ============================================================================
// apiError.ts: the words to show a person when a request fails.
// The server's own message when it sent one ("Username is taken."),
// otherwise the caller's fallback. Never axios's technical text
// ("Request failed with status code 400").
// ============================================================================
import { isAxiosError } from "axios";

export const apiErrorMessage = (err: unknown, fallback: string): string => {
    if (isAxiosError(err)) {
        const message = (err.response?.data as { message?: unknown } | undefined)?.message;
        if (typeof message === "string" && message.trim()) return message;
    }
    return fallback;
};
