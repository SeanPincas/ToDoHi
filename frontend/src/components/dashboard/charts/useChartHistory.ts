import { useEffect, useMemo, useState } from "react";

import { useAuthContext } from "../../../context/AuthContext";
import { useTodo } from "../../../context/TodoContext";
import { useMemoContext } from "../../../context/MemoContext";
import { getStatsHistory, type StatsHistory } from "../../../api/statsApi";
import { daysEndingOn, todayKeyFor, type DayBucket } from "../../../utils/chartStats";
import { shiftKey } from "../../../utils/dateKeys";
import { PLANS_CHANGED } from "../../../utils/linkEvents";

/** How far back the charts look: the streak calendar's 5 weeks. */
export const CALENDAR_WEEKS = 14; // the streak heatmap: 14 weeks (columns), about 3 months
const HISTORY_DAYS = CALENDAR_WEEKS * 7 + 7;

export interface ChartHistory {
    status: "loading" | "ready" | "error";
    history: StatsHistory;
    todayKey: string;
    thisWeek: DayBucket[];
    lastWeek: DayBucket[];
}

const EMPTY: StatsHistory = { tasks: [], repeats: [], memos: [], plans: [] };

/**
 * Fetches the raw history once, and again whenever tasks or memos change
 * (so ticking a task moves the bars), and works out this week / last week.
 */
export const useChartHistory = (): ChartHistory => {
    const { token, user } = useAuthContext();
    const { tasks } = useTodo();
    const { memos } = useMemoContext();
    const resetHour = user?.preference?.resetHour ?? 0;

    const [history, setHistory] = useState<StatsHistory>(EMPTY);
    const [status, setStatus] = useState<ChartHistory["status"]>("loading");
    const [todayKey, setTodayKey] = useState(() => todayKeyFor(resetHour));

    // roll over to the new day while the dashboard stays open
    useEffect(() => {
        const tick = () => setTodayKey(todayKeyFor(resetHour));
        tick();
        const id = window.setInterval(tick, 60_000);
        return () => window.clearInterval(id);
    }, [resetHour]);

    // refetch when anything that feeds the charts changes
    const taskSignature = (tasks ?? []).map((task) => `${task._id}:${task.status}`).join("|");
    const memoCount = memos?.length ?? 0;
    // a ticked plan changes the day's share (and maybe the streak): fetch again
    const streakSignature = `${user?.stats?.dailyStreak ?? 0}:${user?.stats?.longestStreak ?? 0}`;
    const [plansBump, setPlansBump] = useState(0);
    useEffect(() => {
        const bump = () => setPlansBump((n) => n + 1);
        window.addEventListener(PLANS_CHANGED, bump);
        return () => window.removeEventListener(PLANS_CHANGED, bump);
    }, []);

    useEffect(() => {
        if (!token) return;
        let alive = true;
        const fromKey = shiftKey(todayKey, -HISTORY_DAYS);
        const since = daysEndingOn(fromKey, 1, resetHour)[0].start.toISOString();

        getStatsHistory({ since, from: fromKey, to: todayKey })
            .then((data) => {
                if (!alive) return;
                setHistory(data);
                setStatus("ready");
            })
            .catch(() => alive && setStatus("error"));

        return () => {
            alive = false;
        };
    }, [token, user?._id, todayKey, resetHour, taskSignature, memoCount, streakSignature, plansBump]);

    const thisWeek = useMemo(() => daysEndingOn(todayKey, 7, resetHour, todayKey), [todayKey, resetHour]);
    const lastWeek = useMemo(() => daysEndingOn(shiftKey(todayKey, -7), 7, resetHour, todayKey), [todayKey, resetHour]);

    return { status, history, todayKey, thisWeek, lastWeek };
};
