// ============================================================================
// timeFormat.ts: how clock times are shown, from the user's Time Format
// setting (User Settings > Preferences): "12h" -> "2:30 PM", "24h" -> "14:30".
// Times are always STORED as "HH:mm" (24-hour); only what's shown changes.
//
// The setting lives here at module level so plain helpers (dial tooltips,
// chart labels) can use it; AuthContext keeps it in step with the signed-in
// user. Components that show times call useTimeFormat() so they re-render
// when the setting changes.
// ============================================================================
import { useAuthContext } from "../context/AuthContext";

export type TimeFormat = "12h" | "24h";

let current: TimeFormat = "12h";

/** AuthContext calls this whenever the user (or their setting) changes */
export const setTimeFormat = (format: TimeFormat | undefined | null) => {
    current = format === "24h" ? "24h" : "12h";
};

export const getTimeFormat = (): TimeFormat => current;

/** the user's Time Format; also re-renders the caller when it changes */
export const useTimeFormat = (): TimeFormat => {
    const { user } = useAuthContext();
    return user?.preference?.timeFormat === "24h" ? "24h" : "12h";
};

/** minutes since midnight -> "2:30 PM" or "14:30" */
export const formatMinutes = (minutes: number, format: TimeFormat = current): string => {
    const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    const h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, "0");
    if (format === "24h") return `${String(h).padStart(2, "0")}:${mm}`;
    return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
};

/** "14:30" -> "2:30 PM" or "14:30"; anything else comes back as it is */
export const formatHHMM = (hhmm: string | null | undefined, format: TimeFormat = current): string => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? ""));
    if (!match) return String(hhmm ?? "");
    return formatMinutes(Number(match[1]) * 60 + Number(match[2]), format);
};

/** an hour on its own, for chart axes: "2 PM" or "14:00" */
export const formatHour = (hour: number, format: TimeFormat = current): string =>
    format === "24h" ? `${String(hour).padStart(2, "0")}:00` : `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;

/** a short range from minutes: "4–7 PM", "4:30–5:30 PM", "11 AM–1 PM" (24-hour "16:00–19:00") */
export const formatRangeMinutes = (a: number, b: number, format: TimeFormat = current): string => {
    if (format === "24h") return `${formatMinutes(a, "24h")}–${formatMinutes(b, "24h")}`;
    const part = (min: number) => {
        const m = ((Math.round(min) % 1440) + 1440) % 1440;
        const h = Math.floor(m / 60);
        const mm = m % 60;
        return { text: `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""}`, mer: h < 12 ? "AM" : "PM" };
    };
    const x = part(a);
    const y = part(b);
    return x.mer === y.mer ? `${x.text}–${y.text} ${y.mer}` : `${x.text} ${x.mer}–${y.text} ${y.mer}`;
};
