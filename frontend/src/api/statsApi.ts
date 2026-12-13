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
    memos: HistoryMemo[];
    plans: HistoryPlan[];
}

// ------------------------------ API CALLS ------------------------------
/** Raw history for the dashboard charts; the client groups it into days. */
export const getStatsHistory = async (params: { since: string; from: string; to: string }): Promise<StatsHistory> => {
    const res = await axios.get(`${API_URL}/history`, { ...authHeaders(), params });
    return {
        tasks: res.data?.tasks ?? [],
        memos: res.data?.memos ?? [],
        plans: res.data?.plans ?? [],
    };
};
