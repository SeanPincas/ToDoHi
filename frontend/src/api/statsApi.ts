// ------------------------------ STATS API (CONNECTS FRONTEND ↔ BACKEND) ------------------------------
import axios from "axios";
import { authHeaders } from "../utils/authHeaders";
import { API_BASE } from "../utils/uploadUrl";

const API_URL = `${API_BASE}/stats`;

// ------------------------------ TYPES ------------------------------
export interface HistoryTask {
    id: string;
    category: string;
    status: "completed" | "failed" | string;
    /** when it was completed or missed (ISO) */
    at: string | null;
    /** its deadline, if it had one (ISO) */
    deadline?: string | null;
}

/** a missed task brought back with "Repeat"; done: the copy was then finished */
export interface HistoryRepeat {
    at: string;
    done: boolean;
}

export interface HistoryMemo {
    createdAt: string;
    /** the memo paper's colour (containerColor) */
    color?: string;
    title?: string;
}

export interface HistoryPlanEntry {
    category: string;
    minutes: number;
    startTime?: string; // "HH:mm"
    endTime?: string; // "HH:mm"
    title?: string;
    /** ticked off by the user */
    isDone?: boolean;
}

export interface HistoryPlan {
    date: string; // YYYY-MM-DD
    status: "pending" | "completed" | "expired" | string;
    entries: HistoryPlanEntry[];
}

export interface StatsHistory {
    tasks: HistoryTask[];
    repeats: HistoryRepeat[];
    memos: HistoryMemo[];
    plans: HistoryPlan[];
}

// ------------------------------ API CALLS ------------------------------
/** Raw history for the dashboard charts; the client groups it into days. */
export const getStatsHistory = async (params: { since: string; from: string; to: string }): Promise<StatsHistory> => {
    const res = await axios.get(`${API_URL}/history`, { ...authHeaders(), params });
    return {
        tasks: res.data?.tasks ?? [],
        repeats: res.data?.repeats ?? [],
        memos: res.data?.memos ?? [],
        plans: res.data?.plans ?? [],
    };
};
