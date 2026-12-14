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
const { validCategories } = require("../utils/helpers.js");
const { MEMO_TITLE_MAX_LENGTH, MEMO_CONTENT_MAX_LENGTH, LIST_MAX_ITEMS, LIST_ITEM_MAX_LENGTH } = require("../utils/memoLimits.js");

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

// ============================ write tools (Phase 4) ============================
// Each adds ONE thing through the app's own controller and returns an `action`
// the chat shows as a receipt with Undo (the matching delete route). Plans
// never overwrite: an overlap comes back as a conflict instead.

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const TASK_TITLE_MAX = 80;
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// the app's colour palette (frontend utils/taskUtils.ts TASK_COLORS, "normal" and "light" shades)
const PALETTE = {
    blue: ["#4a90e2", "#cfe7ff"], red: ["#ff6b6b", "#ffdad6"], yellow: ["#ffd93b", "#fff2b3"],
    green: ["#4cd964", "#d3f8df"], orange: ["#ff9f43", "#ffe1c4"], purple: ["#9c6bff", "#e4d6ff"],
    pink: ["#ff6fb5", "#ffd6ec"], teal: ["#32d1c6", "#c8f7f4"], beige: ["#ffd7a0", "#fff3e0"],
    white: ["#f7f7f7", "#ffffff"], black: ["#1f1f1f", "#4a4a4a"], grey: ["#a6a6a6", "#e0e0e0"],
};
const COLOR_NAMES = Object.keys(PALETTE);
// short hints instead of long enums (fewer tokens on every call); anything
// unknown falls back to "others" / the default colour
const CATEGORY_HINT = "e.g. work, study, shopping, fitness, errands, finance, social, others";
const COLOR_HINT = COLOR_NAMES.join(", ");
/** task / plan ink: the normal shade; memo paper: the light one */
const colorHex = (name, { paper = false } = {}) => {
    const key = String(name || "").toLowerCase().replace("gray", "grey");
    return PALETTE[key] ? PALETTE[key][paper ? 1 : 0] : null;
};

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (t) => {
    const h = Number(t.slice(0, 2));
    return `${h % 12 === 0 ? 12 : h % 12}:${t.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
};
function dayLabel(key, todayKey) {
    if (key === todayKey) return "today";
    if (key === shiftKey(todayKey, 1)) return "tomorrow";
    const [y, m, d] = key.split("-").map(Number);
    return `${WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${MONTH[m - 1]} ${d}`;
}

/** a wall-clock time in the user's zone -> ISO (UTC) */
function localToIso(dateKey, hhmm, timeZone) {
    const [y, m, d] = dateKey.split("-").map(Number);
    const [h, mi] = hhmm.split(":").map(Number);
    const guess = Date.UTC(y, m - 1, d, h, mi);
    const p = zonedParts(new Date(guess), safeTimeZone(timeZone));
    const seen = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute));
    return new Date(guess - (seen - guess)).toISOString();
}

const cleanTitle = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const category = (v) => (validCategories.includes(String(v || "").toLowerCase()) ? String(v).toLowerCase() : "others");

// Write tools: `prepare` checks everything (and, for plans, clashes) WITHOUT
// saving and returns what would be added; `run` saves it. Todo-kun only
// prepares; the person confirms with a button (POST /api/assistant/confirm),
// which runs them. Nothing is added without that click.

const createTask = {
    name: "create_task",
    description: "Prepare one To-Do task the user asked for (they confirm with a button).",
    input_schema: {
        type: "object",
        properties: {
            title: { type: "string", description: "short task title" },
            category: { type: "string", description: CATEGORY_HINT },
            deadline_date: { type: "string", description: "YYYY-MM-DD, if a day was given" },
            deadline_time: { type: "string", description: "HH:mm 24-hour, if a time was given" },
            color: { type: "string", description: COLOR_HINT },
        },
        required: ["title"],
    },
    write: true,
    async prepare(input = {}, ctx) {
        const title = cleanTitle(input.title, TASK_TITLE_MAX);
        if (!title) return { ok: false, error: "A task needs a title." };
        const { todayKey } = dayContext(ctx.user, ctx.timeZone, ctx.now);
        let date = input.deadline_date || null;
        const time = input.deadline_time || null;
        if (date && !isValidDateKey(date)) return { ok: false, error: "deadline_date must be YYYY-MM-DD" };
        if (time && !TIME_RE.test(time)) return { ok: false, error: "deadline_time must be HH:mm" };
        if (time && !date) date = todayKey;
        const clean = { title, category: category(input.category) };
        if (date) clean.deadline_date = date;
        if (time) clean.deadline_time = time;
        if (colorHex(input.color)) clean.color = String(input.color).toLowerCase();
        return {
            ok: true,
            item: {
                tool: "create_task",
                input: clean,
                type: "task",
                label: title,
                when: date ? `${dayLabel(date, todayKey)}${time ? ` ${clock(time)}` : ""}` : undefined,
            },
        };
    },
    async run(input = {}, ctx) {
        const prep = await this.prepare(input, ctx);
        if (!prep.ok) return prep;
        const { input: v, label, when } = prep.item;
        const deadline = v.deadline_date ? localToIso(v.deadline_date, v.deadline_time || "23:59", ctx.timeZone) : null;
        const res = await call(taskController.createTask, ctx, {
            body: { title: v.title, category: v.category, containerColor: colorHex(v.color) || undefined, deadline },
        });
        if (!res.ok) return res;
        const id = idOf(res.data?.task);
        return {
            ok: true,
            data: { added: "task", title: v.title },
            action: { type: "task", id, label, when, undo: { method: "DELETE", path: `/tasks/${id}` } },
        };
    },
};

const addPlan = {
    name: "add_plan",
    description: "Prepare one Daily Planner block (same day; the user confirms). An overlap returns a conflict; tell the user.",
    input_schema: {
        type: "object",
        properties: {
            title: { type: "string" },
            date: { type: "string", description: "YYYY-MM-DD; omit for today" },
            start: { type: "string", description: "HH:mm 24-hour" },
            end: { type: "string", description: "HH:mm 24-hour" },
            category: { type: "string", description: CATEGORY_HINT },
            color: { type: "string", description: COLOR_HINT },
        },
        required: ["title", "start", "end"],
    },
    write: true,
    async prepare(input = {}, ctx) {
        const title = cleanTitle(input.title, TASK_TITLE_MAX);
        const { todayKey } = dayContext(ctx.user, ctx.timeZone, ctx.now);
        const date = input.date || todayKey;
        const { start, end } = input;
        if (!title) return { ok: false, error: "A plan needs a title." };
        if (!isValidDateKey(date)) return { ok: false, error: "date must be YYYY-MM-DD" };
        if (!TIME_RE.test(start || "") || !TIME_RE.test(end || "")) return { ok: false, error: "start and end must be HH:mm" };
        if (toMin(end) <= toMin(start)) return { ok: false, error: "A plan has to end after it starts, on the same day." };

        // never overwrite: check the day first
        const day = await call(dailyPlanController.getDailyPlan, ctx, { params: { date } });
        if (!day.ok) return day;
        const clashes = (day.data?.dailyPlan || []).filter((p) => toMin(p.startTime) < toMin(end) && toMin(start) < toMin(p.endTime));
        if (clashes.length) {
            return {
                ok: false,
                error: "conflict",
                data: {
                    conflict: clashes.map((p) => ({ title: p.title, start: p.startTime, end: p.endTime })),
                    message: `That overlaps ${clashes.map((p) => `${p.title} (${clock(p.startTime)}–${clock(p.endTime)})`).join(", ")}.`,
                },
            };
        }
        const clean = { title, date, start, end, category: category(input.category) };
        if (colorHex(input.color)) clean.color = String(input.color).toLowerCase();
        return {
            ok: true,
            item: { tool: "add_plan", input: clean, type: "plan", label: title, when: `${dayLabel(date, todayKey)} ${clock(start)}–${clock(end)}` },
        };
    },
    async run(input = {}, ctx) {
        // prepare again at save time: the day may have changed since the question
        const prep = await this.prepare(input, ctx);
        if (!prep.ok) return prep;
        const { input: v, label, when } = prep.item;
        const res = await call(dailyPlanController.createDailyPlanEntry, ctx, {
            body: { date: v.date, title: v.title, startTime: v.start, endTime: v.end, category: v.category, containerColor: colorHex(v.color) || undefined },
        });
        if (!res.ok) return res;
        // the create route doesn't return the plan: find it for Undo
        const after = await call(dailyPlanController.getDailyPlan, ctx, { params: { date: v.date } });
        const made = (after.data?.dailyPlan || []).filter((p) => p.title === v.title && p.startTime === v.start && p.endTime === v.end).pop();
        const id = idOf(made);
        return {
            ok: true,
            data: { added: "plan", title: v.title, date: v.date, start: v.start, end: v.end },
            action: { type: "plan", id, label, when, undo: id ? { method: "DELETE", path: `/daily-plans/${v.date}/${id}` } : undefined },
        };
    },
};

const createMemo = {
    name: "create_memo",
    description: "Prepare one memo: a note (text) or a checklist (items). The user confirms.",
    input_schema: {
        type: "object",
        properties: {
            title: { type: "string", description: `up to ${MEMO_TITLE_MAX_LENGTH} characters` },
            text: { type: "string", description: "the note's text (omit for a checklist)" },
            items: { type: "array", items: { type: "string" }, description: `checklist rows, up to ${LIST_MAX_ITEMS}` },
            category: { type: "string", description: CATEGORY_HINT },
            color: { type: "string", description: COLOR_HINT },
        },
        required: ["title"],
    },
    write: true,
    async prepare(input = {}) {
        const title = cleanTitle(input.title, MEMO_TITLE_MAX_LENGTH);
        if (!title) return { ok: false, error: "A memo needs a title." };
        const items = Array.isArray(input.items)
            ? input.items.map((t) => cleanTitle(t, LIST_ITEM_MAX_LENGTH)).filter(Boolean).slice(0, LIST_MAX_ITEMS)
            : [];
        const clean = { title, category: category(input.category) };
        if (items.length) clean.items = items;
        else if (String(input.text ?? "").trim()) clean.text = String(input.text).trim().slice(0, MEMO_CONTENT_MAX_LENGTH);
        if (colorHex(input.color)) clean.color = String(input.color).toLowerCase();
        return {
            ok: true,
            item: { tool: "create_memo", input: clean, type: "memo", label: title, when: items.length ? `${items.length} items` : "Memo Board" },
        };
    },
    async run(input = {}, ctx) {
        const prep = await this.prepare(input, ctx);
        if (!prep.ok) return prep;
        const { input: v, label, when } = prep.item;
        const isList = Boolean(v.items?.length);
        const body = {
            kind: isList ? "list" : "memo",
            title: v.title,
            content: isList ? "" : v.text || "",
            listItems: isList ? v.items.map((text) => ({ text })) : [],
            category: v.category,
            containerColor: colorHex(v.color || "yellow", { paper: true }),
            // somewhere in the middle of the board
            position: { xPct: 30 + Math.round(Math.random() * 40), yPct: 30 + Math.round(Math.random() * 40) },
        };
        const res = await call(memoController.createMemo, ctx, { body });
        if (!res.ok) return res;
        const id = idOf(res.data?.memo);
        return {
            ok: true,
            data: { added: isList ? "checklist memo" : "memo", title: v.title },
            action: { type: "memo", id, label, when, undo: { method: "DELETE", path: `/memoboard/${id}` } },
        };
    },
};

const TOOLS = [listTasks, getLastActiveDay, getDayPlan, listMemos, getStats, getAppHelp, createTask, addPlan, createMemo];
const WRITE_TOOLS = new Set(TOOLS.filter((t) => t.write).map((t) => t.name));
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

/** Checks a write without saving (for the confirm card); never throws. */
async function prepareWrite(name, input, ctx) {
    const tool = TOOLS_BY_NAME[name];
    if (!tool || !tool.write) return { ok: false, error: `Unknown write ${name}` };
    try {
        return await tool.prepare(input || {}, ctx);
    } catch (err) {
        console.error(`[Assistant] prepare ${name} failed:`, err?.message);
        return { ok: false, error: "That didn't work" };
    }
}

/** Tool list in the shape the Claude API expects. */
const toolSchemas = () => TOOLS.map(({ name, description, input_schema }) => ({ name, description, input_schema }));

module.exports = {
    TOOLS,
    WRITE_TOOLS,
    prepareWrite,
    localToIso,
    runTool,
    toolSchemas,
    dayContext,
    shiftKey,
    isValidDateKey,
};
