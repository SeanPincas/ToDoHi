// ------------------------------ DAILY PLAN API (CONNECTS FRONTEND ↔ BACKEND) ------------------------------
import axios from "axios";
import { authHeaders } from "../utils/authHeaders";

const API_URL = "http://localhost:3500/api/daily-plans";

// ------------------------------ TYPES ------------------------------
export interface PlanEntry {
    _id: string;
    title: string;
    description?: string;
    startTime: string; // "HH:mm"
    endTime: string; // "HH:mm"
    duration: number; // minutes
    category: string;
    containerColor: string;
    linkedTaskId?: string | null;
    linkedMemoId?: string | null;
    /** ticked off by the user (never automatic) */
    isDone?: boolean;
    doneAt?: string | null;
}

// ------------------------------ HELPERS ------------------------------
/** The user's local calendar day as YYYY-MM-DD (the key the backend stores). */
export const localDateKey = (d: Date = new Date()): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "HH:mm" → minutes since midnight. */
/** Plans of today, and of yesterday (a grace day), can be ticked off or undone. */
export const canTickDay = (date: string, todayKey: string = localDateKey()): boolean => {
    const [y, m, d] = todayKey.split("-").map(Number);
    return date === todayKey || date === localDateKey(new Date(y, m - 1, d - 1));
};

export const timeToMinutes = (hhmm: string): number => {
    const [h, m] = hhmm.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
};

// ------------------------------ API CALLS ------------------------------
/** One day's plans, sorted by start time. An empty day returns []. */
export const getDailyPlan = async (date: string = localDateKey()): Promise<PlanEntry[]> => {
    const res = await axios.get(`${API_URL}/${date}`, authHeaders());
    return res.data?.dailyPlan ?? [];
};

// ------------------------------ PLANS ------------------------------
export interface NewPlanInput {
    date: string; // YYYY-MM-DD
    title: string;
    description?: string;
    startTime: string; // "HH:mm"
    endTime: string; // "HH:mm"
    category: string;
    containerColor: string; // hex
    /** also save it as a Plan Preset (one per title) */
    saveAsPreset?: boolean;
}

/** Adds a plan. Plans it overlaps are trimmed or replaced by the server. */
export const createPlan = async (input: NewPlanInput): Promise<void> => {
    await axios.post(`${API_URL}/create`, input, authHeaders());
};

/** Edit a plan (its time, title, colour...). Overlapped plans are trimmed. */
export const editPlan = async (date: string, planId: string, input: Omit<NewPlanInput, "date" | "saveAsPreset">): Promise<void> => {
    await axios.put(`${API_URL}/edit/${date}/${planId}`, input, authHeaders());
};

/** Save (or update, by title) a Plan Preset. */
export const savePlanPreset = async (input: { title: string; description?: string; category: string; containerColor?: string; duration: number }): Promise<void> => {
    await axios.post(`${API_URL}/presets`, input, authHeaders());
};

export const deletePlan = async (date: string, planId: string): Promise<void> => {
    await axios.delete(`${API_URL}/${date}/${planId}`, authHeaders());
};

// ------------------------------ PLAN PRESETS ------------------------------
export interface PlanPreset {
    _id: string;
    title: string;
    description: string;
    category: string;
    containerColor: string;
    /** usual length in minutes: fills the end time from the start */
    duration: number;
    isFavorite: boolean;
    usedAt?: string;
}

export const getPlanPresets = async (): Promise<PlanPreset[]> => {
    const res = await axios.get(`${API_URL}/presets`, authHeaders());
    return res.data?.presets ?? [];
};

export const pinPlanPreset = async (id: string, isFavorite: boolean): Promise<PlanPreset> => {
    const res = await axios.patch(`${API_URL}/presets/${id}`, { isFavorite }, authHeaders());
    return res.data?.preset;
};

export const deletePlanPreset = async (id: string): Promise<void> => {
    await axios.delete(`${API_URL}/presets/${id}`, authHeaders());
};

/** "HH:mm" + minutes → "HH:mm" (wraps past midnight). */
export const addMinutes = (hhmm: string, minutes: number): string => {
    const total = (((timeToMinutes(hhmm) + minutes) % 1440) + 1440) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

// ------------------------------ DONE (MANUAL) ------------------------------
/** Tick one plan off (or back on). Time passing never does this. */
export const setPlanDone = async (date: string, planId: string, isDone: boolean): Promise<void> => {
    await axios.patch(`${API_URL}/done/${date}/${planId}`, { isDone }, authHeaders());
};

/** A day's plans plus the day's own status ("completed" once marked done). */
export interface DayPlan {
    plans: PlanEntry[];
    status: string;
    /** the Day Routine this day was filled from (null: planned by hand) */
    routineName: string | null;
    /** plans changed after the routine went on */
    routineEdited: boolean;
}

/** Rename the day (the name above its clock); empty goes back to "Day Plan". */
export const renameDay = async (date: string, name: string): Promise<string | null> => {
    const res = await axios.patch(`${API_URL}/name/${date}`, { name }, authHeaders());
    return res.data?.routineName ?? null;
};

export const getDayPlan = async (date: string = localDateKey()): Promise<DayPlan> => {
    const res = await axios.get(`${API_URL}/${date}`, authHeaders());
    return {
        plans: res.data?.dailyPlan ?? [],
        status: res.data?.status ?? "pending",
        routineName: res.data?.routineName ?? null,
        routineEdited: Boolean(res.data?.routineEdited),
    };
};

/** Mark today done, or undo it. The streak is recomputed from the plan history. */
export const toggleDayDone = async (date: string): Promise<{ status: string; dailyStreak: number; longestStreak: number }> => {
    const res = await axios.post(`${API_URL}/complete`, { date }, authHeaders());
    return res.data;
};

// ------------------------------ DAY ROUTINES ------------------------------
export interface RoutinePlan {
    title: string;
    description?: string;
    startTime: string; // "HH:mm"
    endTime: string;
    category: string;
    containerColor: string;
}

export interface DayRoutine {
    _id: string;
    name: string;
    plans: RoutinePlan[];
    usedAt?: string | null;
}

export const getDayRoutines = async (): Promise<DayRoutine[]> => {
    const res = await axios.get(`${API_URL}/routines`, authHeaders());
    return res.data?.routines ?? [];
};

/** Save a day's plans as a routine (same name again updates it). */
export const saveDayRoutine = async (name: string, date: string): Promise<DayRoutine> => {
    const res = await axios.post(`${API_URL}/routines`, { name, date }, authHeaders());
    return res.data?.routine;
};

export const deleteDayRoutine = async (id: string): Promise<void> => {
    await axios.delete(`${API_URL}/routines/${id}`, authHeaders());
};

/** Put a routine on a day: around its plans ("add") or in place of them ("replace"). */
export const applyDayRoutine = async (id: string, date: string, mode: "add" | "replace"): Promise<{ added: number }> => {
    const res = await axios.post(`${API_URL}/routines/${id}/apply`, { date, mode }, authHeaders());
    return res.data;
};
