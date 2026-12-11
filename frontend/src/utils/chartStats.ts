// ============================================================================
// chartStats.ts
// Pure calculations for the dashboard charts ("This week" slideshow).
// No fetching and no React: give it history (api/statsApi.ts) and the days,
// get back plain numbers. Days follow the user's reset hour, the same way
// the rest of the app decides what "today" is (utils/resetCycle.ts).
// ============================================================================

import type { HistoryMemo, HistoryPlan, HistoryTask, StatsHistory } from "../api/statsApi";

// ------------------------------ DAYS ------------------------------

export interface DayBucket {
    key: string; // YYYY-MM-DD (the calendar day the window starts on)
    start: Date; // window start (that day at the reset hour)
    end: Date; // next day at the reset hour
    weekday: string; // "Mon"
    initial: string; // "M"
    isToday: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

export const toDateKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const keyToDate = (key: string): Date => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
};

export const shiftKey = (key: string, days: number): string => {
    const d = keyToDate(key);
    d.setDate(d.getDate() + days);
    return toDateKey(d);
};

const safeHour = (resetHour?: number) =>
    typeof resetHour === "number" && resetHour >= 0 && resetHour <= 23 ? resetHour : 0;

/** The day "today" belongs to: before the reset hour it is still yesterday. */
export const todayKeyFor = (resetHour = 0, now: Date = new Date()): string => {
    const boundary = new Date(now);
    boundary.setHours(safeHour(resetHour), 0, 0, 0);
    if (now < boundary) boundary.setDate(boundary.getDate() - 1);
    return toDateKey(boundary);
};

export const dayBucket = (key: string, resetHour = 0, todayKey?: string): DayBucket => {
    const start = keyToDate(key);
    start.setHours(safeHour(resetHour), 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const weekday = start.toLocaleDateString([], { weekday: "short" });
    return { key, start, end, weekday, initial: weekday.charAt(0), isToday: key === todayKey };
};

/** The last `count` days ending with `endKey` (oldest first). */
export const daysEndingOn = (endKey: string, count: number, resetHour = 0, todayKey = endKey): DayBucket[] =>
    Array.from({ length: count }, (_, i) => dayBucket(shiftKey(endKey, i - count + 1), resetHour, todayKey));

const inDay = (iso: string | null | undefined, day: DayBucket) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return t >= day.start.getTime() && t < day.end.getTime();
};

// ------------------------------ 1. DONE VS MISSED ------------------------------

export interface DoneMissedDay {
    day: DayBucket;
    done: number;
    missed: number;
}

export const doneVsMissedByDay = (tasks: HistoryTask[], days: DayBucket[]): DoneMissedDay[] =>
    days.map((day) => {
        let done = 0;
        let missed = 0;
        tasks.forEach((task) => {
            if (!inDay(task.at, day)) return;
            if (task.status === "completed") done += 1;
            else if (task.status === "failed") missed += 1;
        });
        return { day, done, missed };
    });

// ------------------------------ 2. WHERE MY TIME GOES ------------------------------

export interface CategoryMinutes {
    category: string;
    minutes: number;
    share: number; // 0..1 of all planned time in the range
}

/** Planned minutes per category over the given days, largest first. */
export const minutesByCategory = (plans: HistoryPlan[], days: DayBucket[], topN = 6): CategoryMinutes[] => {
    const keys = new Set(days.map((day) => day.key));
    const totals = new Map<string, number>();
    plans.forEach((plan) => {
        if (!keys.has(plan.date)) return;
        plan.entries.forEach((entry) => {
            totals.set(entry.category, (totals.get(entry.category) ?? 0) + (entry.minutes || 0));
        });
    });

    const all = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    const total = all.reduce((sum, [, minutes]) => sum + minutes, 0);
    const head = all.slice(0, topN);
    const rest = all.slice(topN).reduce((sum, [, minutes]) => sum + minutes, 0);
    if (rest > 0) head.push(["others", rest]);

    return head.map(([category, minutes]) => ({ category, minutes, share: total ? minutes / total : 0 }));
};

// ------------------------------ 3. STREAK CALENDAR ------------------------------

export type StreakState = "completed" | "planned" | "empty" | "today" | "future";

export interface StreakCell {
    key: string;
    dayOfMonth: number;
    state: StreakState;
    /** the day was marked done (today included, whatever its state shows) */
    done: boolean;
}

/**
 * A Monday-first calendar of the last `weeks` weeks ending this week.
 * completed = planned and marked done; planned = planned but not done;
 * empty = no plan; today = today (any state); future = after today.
 */
/** Share of a day's plans that must be ticked for it to count (backend planStreaks.js). */
export const STREAK_SHARE = 0.8;

/** A streak day: 80%+ of its plans ticked, or switched to Day: Done. */
export const countsForStreak = (plan?: HistoryPlan): boolean => {
    if (!plan) return false;
    if (plan.status === "completed") return true;
    if (!plan.entries.length) return false;
    return plan.entries.filter((e) => e.isDone).length / plan.entries.length >= STREAK_SHARE;
};

export const streakCalendar = (
    plans: HistoryPlan[],
    todayKey: string,
    weeks = 5,
    /** today's ticks as shown on screen: they decide whether today counts */
    liveToday?: { date: string; done: number; total: number } | null
): StreakCell[][] => {
    const byDate = new Map(plans.map((plan) => [plan.date, plan]));
    const today = keyToDate(todayKey);
    const mondayOffset = (today.getDay() + 6) % 7; // days since Monday
    const firstKey = shiftKey(todayKey, -mondayOffset - (weeks - 1) * 7);

    return Array.from({ length: weeks }, (_, w) =>
        Array.from({ length: 7 }, (_, d) => {
            const key = shiftKey(firstKey, w * 7 + d);
            const plan = byDate.get(key);
            let state: StreakState;
            if (key > todayKey) state = "future";
            else if (key === todayKey) state = "today";
            else if (countsForStreak(plan)) state = "completed";
            else if (plan && plan.entries.length > 0) state = "planned";
            else state = "empty";
            return {
                key,
                dayOfMonth: keyToDate(key).getDate(),
                state,
                done:
                    key === todayKey && liveToday?.date === key
                        ? plan?.status === "completed" || (liveToday.total > 0 && liveToday.done / liveToday.total >= STREAK_SHARE)
                        : key <= todayKey && countsForStreak(plan),
            };
        })
    );
};

// ------------------------------ 4. THIS WEEK VS LAST WEEK ------------------------------

export interface WeekMetric {
    id: string;
    label: string;
    thisWeek: number;
    lastWeek: number;
    unit?: string;
    /** true when a smaller number is the better result (e.g. missed tasks) */
    lowerIsBetter?: boolean;
}

const plannedHours = (plans: HistoryPlan[], days: DayBucket[]) => {
    const keys = new Set(days.map((day) => day.key));
    const minutes = plans
        .filter((plan) => keys.has(plan.date))
        .reduce((sum, plan) => sum + plan.entries.reduce((s, e) => s + (e.minutes || 0), 0), 0);
    return Math.round(minutes / 60);
};

const daysCompleted = (plans: HistoryPlan[], days: DayBucket[]) => {
    const keys = new Set(days.map((day) => day.key));
    return plans.filter((plan) => keys.has(plan.date) && plan.status === "completed").length;
};

export const weekComparison = (history: StatsHistory, thisWeek: DayBucket[], lastWeek: DayBucket[]): WeekMetric[] => {
    const sum = (rows: DoneMissedDay[], field: "done" | "missed") => rows.reduce((s, r) => s + r[field], 0);
    const nowRows = doneVsMissedByDay(history.tasks, thisWeek);
    const prevRows = doneVsMissedByDay(history.tasks, lastWeek);

    return [
        { id: "done", label: "Tasks done", thisWeek: sum(nowRows, "done"), lastWeek: sum(prevRows, "done") },
        { id: "missed", label: "Tasks missed", thisWeek: sum(nowRows, "missed"), lastWeek: sum(prevRows, "missed"), lowerIsBetter: true },
        { id: "days", label: "Days completed", thisWeek: daysCompleted(history.plans, thisWeek), lastWeek: daysCompleted(history.plans, lastWeek) },
        { id: "hours", label: "Planned hours", thisWeek: plannedHours(history.plans, thisWeek), lastWeek: plannedHours(history.plans, lastWeek), unit: "h" },
        { id: "memos", label: "Memos written", thisWeek: memosByDay(history.memos, thisWeek).reduce((s, d) => s + d.count, 0), lastWeek: memosByDay(history.memos, lastWeek).reduce((s, d) => s + d.count, 0) },
    ];
};

// ------------------------------ 5. MEMO ACTIVITY ------------------------------

export interface MemoDay {
    day: DayBucket;
    count: number;
    /** the day's memos, oldest first (for one stacked bar of paper colours) */
    memos: HistoryMemo[];
}

export const memosByDay = (memos: HistoryMemo[], days: DayBucket[]): MemoDay[] =>
    days.map((day) => {
        const mine = memos
            .filter((memo) => inDay(memo.createdAt, day))
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        return { day, count: mine.length, memos: mine };
    });

// ------------------------------ FORMAT ------------------------------

/** 390 → "6h 30m", 60 → "1h", 45 → "45m" */
export const formatMinutes = (minutes: number): string => {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    if (!h) return `${m}m`;
    return m ? `${h}h ${m}m` : `${h}h`;
};
