// ============================================================================
// dateKeys.ts: calendar days as "YYYY-MM-DD" keys, in the user's own time
// zone (the key the backend stores for plans, stats and the guest's day).
// The one copy: the date pickers, the planner, the charts and the guest
// login all use these.
// ============================================================================

const pad = (n: number) => String(n).padStart(2, "0");

/** A date's local calendar day as YYYY-MM-DD (today when no date is given). */
export const localDateKey = (d: Date = new Date()): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "YYYY-MM-DD" → that day at local midnight (a bad part falls back to 1). */
export const keyToDate = (key: string): Date => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
};

/** The key `days` days before (negative) or after (positive) `key`. */
export const shiftKey = (key: string, days: number): string => {
    const d = keyToDate(key);
    d.setDate(d.getDate() + days);
    return localDateKey(d);
};
