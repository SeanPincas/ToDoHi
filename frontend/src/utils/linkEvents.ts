// ============================================================================
// linkEvents.ts
// Tasks, memos and plans are linked on the server (backend utils/itemLinks.js):
// changing one can change another. These window events tell the other
// contexts / views to fetch again.
//   TASKS_CHANGED  a task was edited / ticked / deleted -> memos and plans reload
//   MEMOS_CHANGED  a memo was edited                    -> tasks reload
//   PLANS_CHANGED  a plan was added / edited / ticked   -> tasks reload
// ============================================================================
export const TASKS_CHANGED = "todohi:tasks-changed";
export const MEMOS_CHANGED = "todohi:memos-changed";
export const PLANS_CHANGED = "todohi:plans-changed";

/** what changed, so listeners can skip changes that don't concern them */
export interface TaskChangeDetail {
    taskId: string;
    /** the description changed (a memo made from this task shares it) */
    noteChanged?: boolean;
    /** the task belongs to a Daily Planner plan */
    hasPlan?: boolean;
    deleted?: boolean;
}

export const announce = (event: string, detail?: unknown) =>
    window.dispatchEvent(new CustomEvent(event, { detail }));

// ------------------------------ TODAY'S PROGRESS ------------------------------
// The day's plans ticked off, straight from the screen (no server round trip):
// the streak heatmap fills today in from it at once. The server's own count
// takes over at the reset.
export const DAY_PROGRESS = "todohi:day-progress";

export interface DayProgress {
    date: string; // YYYY-MM-DD
    done: number;
    total: number;
}

let lastDayProgress: DayProgress | null = null;

export const reportDayProgress = (progress: DayProgress) => {
    const prev = lastDayProgress;
    if (prev && prev.date === progress.date && prev.done === progress.done && prev.total === progress.total) return;
    lastDayProgress = progress;
    announce(DAY_PROGRESS, progress);
};

export const latestDayProgress = () => lastDayProgress;
