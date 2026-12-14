// Shared assistant tools: one handler per tool. Every engine (rules, Claude,
// any later one) calls these, so the assistant can only do what the app's own
// controllers allow. Results are trimmed to the few fields a reply needs,
// which keeps AI calls small and cheap.
//
// Each tool: { name, description, input_schema, run(input, ctx) }
//   ctx: { user, timeZone, now }   (user = req.user from the auth middleware)
// run() resolves { ok: true, data } or { ok: false, error }.

const { callController } = require("./callController.js");
const taskController = require("../controllers/taskController.js");
const dailyPlanController = require("../controllers/dailyPlanController.js");
const memoController = require("../controllers/memoController.js");
const statsController = require("../controllers/statsController.js");
const { DEFAULT_APP_TIME_ZONE, normalizeResetHour } = require("../utils/resetCycle.js");
const { appHelp, TOPICS } = require("./appHelp.js");

const LIMITS = { tasks: 20, memos: 15, reviewTasks: 20, memoText: 120, listItems: 8 };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TASK_STATUSES = ["pending", "completed", "failed"];

// ----------------------------- dates -----------------------------

function safeTimeZone(timeZone) {
    if (typeof timeZone !== "string" || !timeZone) return DEFAULT_APP_TIME_ZONE;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone });
        return timeZone;
    } catch {
        return DEFAULT_APP_TIME_ZONE;
    }
}

function zonedParts(date, timeZone) {
    const parts = {};
    for (const p of new Intl.DateTimeFormat("en-CA", {
        timeZone, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
    }).formatToParts(date)) {
        if (p.type !== "literal") parts[p.type] = p.value;
    }
    return parts;
}

function shiftKey(key, days) {
    const [y, m, d] = key.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + days));
    return t.toISOString().slice(0, 10);
}

function isValidDateKey(key) {
    if (typeof key !== "string" || !DATE_RE.test(key)) return false;
    return shiftKey(key, 0) === key; // rejects 2026-02-31
}

/**
 * "Today" as the app sees it: the user's local date, where the hours before
 * their reset hour still belong to yesterday (same rule as the frontend's
 * todayKeyFor).
 */
function dayContext(user, timeZone, now = new Date()) {
    const tz = safeTimeZone(timeZone);
    const p = zonedParts(now, tz);
    const resetHour = normalizeResetHour(user?.preference?.resetHour ?? 0);
    const calendarKey = `${p.year}-${p.month}-${p.day}`;
    const todayKey = Number(p.hour) < resetHour ? shiftKey(calendarKey, -1) : calendarKey;
    return { timeZone: tz, todayKey, nowTime: `${p.hour}:${p.minute}`, weekday: p.weekday, resetHour };
}

// ----------------------------- helpers -----------------------------

const idOf = (doc) => (doc?._id ? String(doc._id) : doc?.id ? String(doc.id) : undefined);
/** A stored date as the user's local "YYYY-MM-DD HH:mm" (what a reply should say). */
function localStamp(value, timeZone) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const p = zonedParts(date, safeTimeZone(timeZone));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
const clip = (text, max) => {
    const s = String(text ?? "").replace(/\s+/g, " ").trim();
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

async function call(handler, ctx, extra = {}) {
    const { status, data } = await callController(handler, { user: ctx.user, ...extra });
    if (status >= 400) return { ok: false, error: data?.message || "That didn't work" };
    return { ok: true, data };
}

// ----------------------------- tools -----------------------------

const listTasks = {
    name: "list_tasks",
    description: "List the user's To-Do tasks (title, category, status, deadline), optionally only one status.",
    input_schema: {
        type: "object",
        properties: { status: { type: "string", enum: TASK_STATUSES } },
    },
    async run(input = {}, ctx) {
        if (input.status != null && !TASK_STATUSES.includes(input.status)) {
            return { ok: false, error: "status must be pending, completed or failed" };
        }
        const res = await call(taskController.getTasks, ctx);
        if (!res.ok) return res;
        const all = Array.isArray(res.data) ? res.data : [];
        const counts = { pending: 0, completed: 0, failed: 0 };
        for (const t of all) if (counts[t.status] != null) counts[t.status] += 1;
        const picked = input.status ? all.filter((t) => t.status === input.status) : all;
        return {
            ok: true,
            data: {
                counts,
                shown: Math.min(picked.length, LIMITS.tasks),
                total: picked.length,
                tasks: picked.slice(0, LIMITS.tasks).map((t) => ({
                    id: idOf(t),
                    title: t.title,
                    category: t.category,
                    status: t.status,
                    deadline: localStamp(t.deadline, ctx.timeZone),
                })),
            },
        };
    },
};

const getLastActiveDay = {
    name: "get_last_active_day",
    description: "What happened on the user's last active day: tasks done and missed, from Review Last Active Day.",
    input_schema: { type: "object", properties: {} },
    async run(_input, ctx) {
        const res = await call(taskController.getRepeatReview, ctx, { query: { limit: LIMITS.reviewTasks } });
        if (!res.ok) return res;
        const d = res.data || {};
        return {
            ok: true,
            data: {
                day: d.cycleKey ?? null,
                summary: d.summary ?? null,
                tasks: (d.tasks || []).slice(0, LIMITS.reviewTasks).map((t) => ({
                    title: t.title,
                    category: t.category,
                    status: t.status,
                })),
            },
        };
    },
};

const getDayPlan = {
    name: "get_day_plan",
    description: "The Daily Planner for one date (default today): each plan's title, start, end, category and done state.",
    input_schema: {
        type: "object",
        properties: { date: { type: "string", description: "YYYY-MM-DD; omit for today" } },
    },
    async run(input = {}, ctx) {
        const { todayKey, nowTime } = dayContext(ctx.user, ctx.timeZone, ctx.now);
        const date = input.date ?? todayKey;
        if (!isValidDateKey(date)) return { ok: false, error: "date must be YYYY-MM-DD" };
        const res = await call(dailyPlanController.getDailyPlan, ctx, { params: { date } });
        if (!res.ok) return res;
        const d = res.data || {};
        return {
            ok: true,
            data: {
                date,
                isToday: date === todayKey,
                nowTime: date === todayKey ? nowTime : undefined,
                dayStatus: d.status ?? "pending",
                routine: d.routineName ?? null,
                plans: (d.dailyPlan || []).map((p) => ({
                    id: idOf(p),
                    title: p.title,
                    start: p.startTime,
                    end: p.endTime,
                    category: p.category,
                    done: Boolean(p.isDone),
                })),
            },
        };
    },
};

const listMemos = {
    name: "list_memos",
    description: "List the user's memos (title, kind, short text or list items); optional search words.",
    input_schema: {
        type: "object",
        properties: { search: { type: "string", description: "words to look for in titles and text" } },
    },
    async run(input = {}, ctx) {
        const res = await call(memoController.getAllMemos, ctx);
        if (!res.ok) return res;
        let memos = Array.isArray(res.data) ? res.data : [];
        const search = typeof input.search === "string" ? input.search.trim().toLowerCase() : "";
        if (search) {
            memos = memos.filter((m) =>
                [m.title, m.content, ...(m.listItems || []).map((i) => i.text)]
                    .some((s) => String(s || "").toLowerCase().includes(search)));
        }
        return {
            ok: true,
            data: {
                total: memos.length,
                memos: memos.slice(0, LIMITS.memos).map((m) => ({
                    id: idOf(m),
                    title: m.title || "",
                    kind: m.kind,
                    category: m.category,
                    text: m.kind === "list" ? undefined : clip(m.content, LIMITS.memoText),
                    items: m.kind === "list"
                        ? (m.listItems || []).slice(0, LIMITS.listItems).map((i) => ({ text: i.text, done: Boolean(i.done) }))
                        : undefined,
                })),
            },
        };
    },
};

const getStats = {
    name: "get_stats",
    description: "The user's counters: daily streak, longest streak, tasks done today, total done, missed yesterday, memos, days completed.",
    input_schema: { type: "object", properties: {} },
    async run(_input, ctx) {
        const res = await call(statsController.getStats, ctx);
        if (!res.ok) return res;
        const s = res.data?.stats || {};
        return {
            ok: true,
            data: {
                dailyStreak: s.dailyStreak ?? 0,
                longestStreak: s.longestStreak ?? 0,
                tasksCompletedToday: s.tasksCompletedToday ?? 0,
                tasksCreatedToday: s.totalTasksCreatedToday ?? 0,
                totalTasksCompleted: s.totalTasksCompleted ?? 0,
                tasksMissedYesterday: s.tasksFailedYesterday ?? 0,
                totalMemosCreated: s.totalMemosCreated ?? 0,
                daysCompleted: s.totalDailyPlanCompleted ?? 0,
            },
        };
    },
};

const getAppHelp = {
    name: "get_app_help",
    description: "How a ToDoHi feature works. Use for how-to questions; answer only from these notes.",
    input_schema: {
        type: "object",
        properties: { topic: { type: "string", enum: TOPICS } },
        required: ["topic"],
    },
    async run(input = {}) {
        return { ok: true, data: appHelp(input.topic) };
    },
};

const TOOLS = [listTasks, getLastActiveDay, getDayPlan, listMemos, getStats, getAppHelp];
const TOOLS_BY_NAME = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

/** Runs one tool by name; never throws. */
async function runTool(name, input, ctx) {
    const tool = TOOLS_BY_NAME[name];
    if (!tool) return { ok: false, error: `Unknown tool ${name}` };
    try {
        return await tool.run(input || {}, ctx);
    } catch (err) {
        console.error(`[Assistant] tool ${name} failed:`, err?.message);
        return { ok: false, error: "That didn't work" };
    }
}

/** Tool list in the shape the Claude API expects. */
const toolSchemas = () => TOOLS.map(({ name, description, input_schema }) => ({ name, description, input_schema }));

module.exports = {
    TOOLS,
    runTool,
    toolSchemas,
    dayContext,
    shiftKey,
    isValidDateKey,
};
