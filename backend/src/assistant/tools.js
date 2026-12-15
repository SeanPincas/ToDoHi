// Shared assistant tools: one handler per tool. Every engine (rules, Claude,
// any later one) calls these, so the assistant can only do what the app's own
// controllers allow. Results are trimmed to the few fields a reply needs,
// which keeps AI calls small and cheap.
//
// Each tool: { name, description, input_schema, run(input, ctx) }
//   ctx: { user, timeZone, now }   (user = req.user from the auth middleware)
// run() resolves { ok: true, data } or { ok: false, error }.

const { callController } = require("./callController.js");
const { formatClock, formatRange } = require("./timeFormat.js");
const taskController = require("../controllers/taskController.js");
const dailyPlanController = require("../controllers/dailyPlanController.js");
const memoController = require("../controllers/memoController.js");
const statsController = require("../controllers/statsController.js");
const { DEFAULT_APP_TIME_ZONE, normalizeResetHour, computeRepeatDeadline } = require("../utils/resetCycle.js");
const { appHelp, TOPICS } = require("./appHelp.js");
const { validCategories, overwriteExistingPlans } = require("../utils/helpers.js");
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
    description: "List the user's To-Do tasks in the order the app shows them (title, category, status, deadline, and for a task made from a plan that plan's time), optionally only one status. A deadline of \"end of today\" is the day's reset: due today.",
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
        // the day's reset moment (midnight for most) is how the app writes "due
        // today": say so, not "tomorrow 00:00"
        const resetHour = normalizeResetHour(ctx.user?.preference?.resetHour ?? 0);
        const cycleEnd = new Date(computeRepeatDeadline(resetHour, ctx.now ?? new Date(), safeTimeZone(ctx.timeZone))).getTime();
        const due = (value) => {
            // no deadline set: it still ends at the day's reset, like every task
            if (!value) return "end of today";
            const at = new Date(value).getTime();
            if (Number.isFinite(cycleEnd) && Math.abs(at - cycleEnd) <= 60 * 1000) return "end of today";
            return localStamp(value, ctx.timeZone);
        };
        // a task made from a plan: that plan's time ("Dinner with family" 18:30-19:00)
        const linked = picked.filter((t) => t.linkedPlanId && t.linkedPlanDate);
        const planTimes = new Map();
        for (const date of [...new Set(linked.map((t) => String(t.linkedPlanDate)))].slice(0, 2)) {
            const dayRes = await call(dailyPlanController.getDailyPlan, ctx, { params: { date } });
            for (const p of dayRes.data?.dailyPlan || []) planTimes.set(idOf(p), { date, start: p.startTime, end: p.endTime });
        }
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
                    deadline: due(t.deadline),
                    plan: t.linkedPlanId ? planTimes.get(String(t.linkedPlanId)) : undefined,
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
                // the cycle key is "2026-12-14@0" (date @ reset hour): just the date
                day: d.cycleKey ? String(d.cycleKey).split("@")[0] : null,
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
    description: "List the user's memos (title, kind, short text or list items); optional search words. Set full to get the whole text and every item (to show one memo).",
    input_schema: {
        type: "object",
        properties: {
            search: { type: "string", description: "words to look for in titles and text" },
            full: { type: "boolean", description: "whole text and all items, not a preview" },
        },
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
                memos: memos.slice(0, input.full ? 5 : LIMITS.memos).map((m) => ({
                    id: idOf(m),
                    title: m.title || "",
                    kind: m.kind,
                    category: m.category,
                    // a preview, or (full) the whole note, capped for the chat window
                    text: m.kind === "list" ? undefined : clip(m.content, input.full ? 1500 : LIMITS.memoText),
                    items: m.kind === "list"
                        ? (m.listItems || []).slice(0, input.full ? 30 : LIMITS.listItems).map((i) => ({ text: i.text, done: Boolean(i.done) }))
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
const HEX = /^#[0-9a-f]{6}$/i;
const colorHex = (name, { paper = false } = {}) => {
    if (HEX.test(String(name || ""))) return String(name).toLowerCase(); // picked on the confirm card
    const key = String(name || "").toLowerCase().replace("gray", "grey");
    return PALETTE[key] ? PALETTE[key][paper ? 1 : 0] : null;
};

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** "HH:mm" -> "2:30 PM" or "14:30": the user's Time Format (timeFormat.js) */
const clock = (t) => formatClock(t);
/** a short time range: "4–7 PM", "4:30–5:30 PM", "11 AM–1 PM" (24-hour: "16:00–19:00") */
const range = (a, b) => formatRange(a, b);
/**
 * Is this day (and time) already over? Between midnight and the reset hour,
 * "today" is still yesterday's page, so the clock's date is the day after it.
 * -> null, or a friendly sentence saying it can't be added.
 */
function pastProblem(date, time, ctx, what) {
    const { todayKey, nowTime, resetHour } = dayContext(ctx.user, ctx.timeZone, ctx.now);
    const label = `${dayLabel(date, todayKey)}${time ? ` ${clock(time)}` : ""}`;
    const sorry = `${label.charAt(0).toUpperCase()}${label.slice(1)} has already passed, so I can't add ${what} there. Pick a time from now on.`;
    if (date < todayKey) return sorry;
    if (!time) return null;
    const clockDay = Number(nowTime.slice(0, 2)) < (resetHour || 0) ? shiftKey(todayKey, 1) : todayKey;
    if (date < clockDay || (date === clockDay && toMin(time) <= toMin(nowTime))) return sorry;
    return null;
}

function dayLabel(key, todayKey) {
    if (key === todayKey) return "today";
    if (key === shiftKey(todayKey, 1)) return "tomorrow";
    if (key === shiftKey(todayKey, -1)) return "yesterday";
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

/** "11:30" -> "11:30am", "12:00" -> "12pm" (for option messages the rules engine reads back) */
const spoken = (t) => {
    const h = Number(t.slice(0, 2));
    const m = t.slice(3, 5);
    return `${h % 12 === 0 ? 12 : h % 12}${m === "00" ? "" : `:${m}`}${h < 12 ? "am" : "pm"}`;
};

/**
 * The free part INSIDE the asked-for time: the gap that starts at the asked
 * start (6:30 when Morning walk starts at 7:00), else the longest gap.
 * At least 10 minutes, shorter than asked; else null.
 */
function freePartInside(plans, start, end) {
    const s = toMin(start);
    const e = toMin(end);
    const busy = plans
        .map((p) => [Math.max(s, toMin(p.startTime)), Math.min(e, toMin(p.endTime))])
        .filter(([a, b]) => a < b)
        .sort((x, y) => x[0] - y[0]);
    const gaps = [];
    let cursor = s;
    for (const [a, b] of busy) {
        if (a > cursor) gaps.push([cursor, a]);
        cursor = Math.max(cursor, b);
    }
    if (cursor < e) gaps.push([cursor, e]);
    const usable = gaps.filter(([a, b]) => b - a >= 10 && b - a < e - s);
    if (!usable.length) return null;
    const pick = usable.find(([a]) => a === s) || usable.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
    const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return { start: hhmm(pick[0]), end: hhmm(pick[1]) };
}

/** The nearest free slot of the same length on that day (before or after), or null. */
/**
 * The free gap nearest the asked time when none is as long as asked:
 * at least 30 minutes, not before `now` (today), shorter than asked.
 * -> null | { start, end }
 */
function nearestFreeGap(plans, start, end, now) {
    const busy = plans.map((p) => [toMin(p.startTime), toMin(p.endTime)]).sort((x, y) => x[0] - y[0]);
    const from = now ? Math.ceil((toMin(now) + 1) / 5) * 5 : 0; // from the next 5 minutes
    const gaps = [];
    let at = from;
    for (const [a, b] of busy) {
        if (a > at) gaps.push([at, a]);
        at = Math.max(at, b);
    }
    if (at < 24 * 60 - 1) gaps.push([at, 24 * 60 - 1]);
    const want = toMin(start);
    const usable = gaps.filter(([a, b]) => b - a >= 30);
    if (!usable.length) return null;
    const [a, b] = usable.sort((x, y) => Math.abs(x[0] - want) - Math.abs(y[0] - want))[0];
    const len = Math.min(b - a, toMin(end) - toMin(start));
    const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return { start: hhmm(a), end: hhmm(a + len) };
}

function nearestFreeSlot(plans, start, end) {
    const len = toMin(end) - toMin(start);
    const busy = plans.map((p) => [toMin(p.startTime), toMin(p.endTime)]);
    const free = (s) => s >= 0 && s + len <= 24 * 60 - 1 && busy.every(([a, b]) => s + len <= a || s >= b);
    const want = toMin(start);
    const candidates = [...new Set(busy.flatMap(([a, b]) => [b, a - len]))].filter(free);
    if (!candidates.length) return null;
    const best = candidates.sort((x, y) => Math.abs(x - want) - Math.abs(y - want))[0];
    const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return { start: hhmm(best), end: hhmm(best + len) };
}

// the title ends at "..." / "…"; friendly extras ("thanks", "please", "lol") are dropped
const CHATTER = /(?:\s+(?:for\s+me|please+|pl[sz]+|thanks*|thank\s+you+|thanx+|thx+|ty+|tysm+|lo+l+|ha(?:ha)+h*|he(?:he)+h*|po))+[\s!.]*$/i;
const DESCRIPTION_MAX = 500;
/** a description typed on the confirm card (or given to Claude) */
const cleanDescription = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, DESCRIPTION_MAX);
const cleanTitle = (v, max) => {
    const t = String(v ?? "").replace(/\s+/g, " ").trim();
    const cut = t.split(/\s*(?:\.{2,}|…)\s*/)[0].replace(/^(?:please|pls|plz)\s+/i, "").replace(CHATTER, "").replace(/[.!,]+$/, "").trim();
    return (cut || t).slice(0, max);
};
/** a title that isn't one ("<UNKNOWN>", "untitled", "memo", "n/a"…): ask for it instead */
const PLACEHOLDER = /^(?:<[^>]*>|\[[^\]]*\]|unknown|untitled|no title|none|null|undefined|n\/?a|tbd|tba|something|anything|title|name|new|(?:a |an |new |my )?(?:memo|note|task|to-?do|plan|daily plan|block|item|entry|thing))$/i;
const needsTitle = (title, kind) =>
    !title || PLACEHOLDER.test(title.trim())
        ? { ok: false, error: "needs_title", data: { message: `What should the ${kind} be called?`, question: `What should the ${kind} be called?`, kind } }
        : null;

const category = (v) => (validCategories.includes(String(v || "").toLowerCase()) ? String(v).toLowerCase() : "others");

// Write tools: `prepare` checks everything (and, for plans, clashes) WITHOUT
// saving and returns what would be added; `run` saves it. Todo-kun only
// prepares; the person confirms with a button (POST /api/assistant/confirm),
// which runs them. Nothing is added without that click.

/**
 * The picture for a clash choice, drawn by the app like the planner's own
 * clash screen: one row per plan (the new one first), ghost (dashed) parts
 * for time a plan loses, red bands where the asked time overlaps.
 *   mode "replace": the new plan takes `range`; old plans are trimmed / removed
 *   mode "keep":    old plans stay; the new plan gets `range` (the rest of the
 *                   asked time shows as given up)
 * -> { lo, hi, bands, rows: [{ key, name, role, dot, segs: [{ s, e, ghost? }], removed? }] }
 */
function clashTimeline({ title, dot, asked, range, clashes, mode }) {
    const minus = ([a, b], keep) => {
        // the parts of [a, b] not covered by the `keep` ranges
        const out = [];
        let at = a;
        for (const [ks, ke] of [...keep].sort((x, y) => x[0] - y[0])) {
            if (ke <= at || ks >= b) continue;
            if (ks > at) out.push([at, Math.min(ks, b)]);
            at = Math.max(at, ke);
        }
        if (at < b) out.push([at, b]);
        return out;
    };
    const rows = [];
    const newSegs = [{ s: range[0], e: range[1] }];
    if (mode === "keep") for (const [gs, ge] of minus(asked, [range])) newSegs.push({ s: gs, e: ge, ghost: true });
    rows.push({ key: "new", name: title, role: "new", dot, segs: newSegs });
    for (const p of clashes) {
        const own = [toMin(p.startTime), toMin(p.endTime)];
        if (mode === "keep") {
            rows.push({ key: idOf(p) || p.title, name: p.title, role: "old", dot: p.containerColor || "#a6a6a6", segs: [{ s: own[0], e: own[1] }] });
            continue;
        }
        const left = overwriteExistingPlans([p], range[0], range[1]).map((q) => [toMin(q.startTime), toMin(q.endTime)]);
        const segs = [
            ...left.map(([a, b]) => ({ s: a, e: b })),
            ...minus(own, left).map(([a, b]) => ({ s: a, e: b, ghost: true })),
        ];
        rows.push({ key: idOf(p) || p.title, name: p.title, role: "old", dot: p.containerColor || "#a6a6a6", segs, removed: !left.length || undefined });
    }
    const all = rows.flatMap((r) => r.segs.flatMap((g) => [g.s, g.e])).concat(asked);
    const lo = Math.max(0, Math.min(...all) - 30);
    const hi = Math.min(24 * 60, Math.max(...all) + 30);
    const bands = clashes
        .map((p) => [Math.max(asked[0], toMin(p.startTime)), Math.min(asked[1], toMin(p.endTime))])
        .filter(([a, b]) => b > a);
    return { lo, hi, bands, rows };
}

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
            description: { type: "string", description: "only if the user gave one" },
        },
        required: ["title"],
    },
    write: true,
    async prepare(input = {}, ctx) {
        const title = cleanTitle(input.title, TASK_TITLE_MAX);
        const noTitle = needsTitle(title, "task");
        if (noTitle) return noTitle;
        const { todayKey } = dayContext(ctx.user, ctx.timeZone, ctx.now);
        let date = input.deadline_date || null;
        const time = input.deadline_time || null;
        if (date && !isValidDateKey(date)) return { ok: false, error: "deadline_date must be YYYY-MM-DD" };
        if (time && !TIME_RE.test(time)) return { ok: false, error: "deadline_time must be HH:mm" };
        if (time && !date) date = todayKey;
        // a deadline that is already over: say so instead of adding it
        const past = date && pastProblem(date, time, ctx, "a deadline");
        if (past) return { ok: false, error: past, past: true };
        const clean = { title, category: category(input.category) };
        if (date) clean.deadline_date = date;
        if (time) clean.deadline_time = time;
        if (colorHex(input.color)) clean.color = String(input.color).toLowerCase();
        if (cleanDescription(input.description)) clean.description = cleanDescription(input.description);
        const itemFor = (v) => ({
            tool: "create_task",
            input: v,
            type: "task",
            label: title,
            when: date ? `${dayLabel(date, todayKey)}${time ? ` ${clock(time)}` : ""}` : undefined,
        });

        // the same title already waiting on the To-Do list: ask first
        // (allow_duplicate is only ever set by the person's "Add anyway" click)
        if (input.allow_duplicate) clean.allow_duplicate = true;
        else {
            const list = await call(taskController.getTasks, ctx);
            const same = (Array.isArray(list.data) ? list.data : [])
                .find((t) => t.status === "pending" && String(t.title || "").trim().toLowerCase() === title.toLowerCase());
            if (same) {
                const due = same.deadline ? ` (due ${localStamp(same.deadline, ctx.timeZone)?.slice(5).replace("-", "/")})` : "";
                const question = `You already have "${title}" on your To-Do list${due}. Add it anyway?`;
                return {
                    ok: false,
                    error: "duplicate",
                    data: {
                        message: question,
                        question,
                        options: [
                            {
                                label: "Add anyway",
                                description: "A second task with the same title",
                                message: `add task ${title} anyway`,
                                proposal: { items: [itemFor({ ...clean, allow_duplicate: true })] },
                            },
                        ],
                    },
                };
            }
        }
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
            body: { title: v.title, description: v.description || "", category: v.category, containerColor: colorHex(v.color) || undefined, deadline },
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
            start: { type: "string", description: "HH:mm 24-hour; leave out if the user gave no time (they set it on the card)" },
            end: { type: "string", description: "HH:mm 24-hour; leave out if the user gave no end (they set it on the card)" },
            category: { type: "string", description: CATEGORY_HINT },
            color: { type: "string", description: COLOR_HINT },
            description: { type: "string", description: "only if the user gave one" },
        },
        required: ["title"],
    },
    write: true,
    async prepare(input = {}, ctx) {
        const title = cleanTitle(input.title, TASK_TITLE_MAX);
        const { todayKey } = dayContext(ctx.user, ctx.timeZone, ctx.now);
        const date = input.date || todayKey;
        const { start, end } = input;
        const noTitle = needsTitle(title, "plan");
        if (noTitle) return noTitle;
        if (!isValidDateKey(date)) return { ok: false, error: "date must be YYYY-MM-DD" };

        // no start, no end, or neither: the Add card opens with the time that
        // was given already filled in and the other one empty, both editable.
        // The day and clashes are checked when the person presses Add.
        const hasStart = TIME_RE.test(start || "");
        const hasEnd = TIME_RE.test(end || "");
        if (!hasStart || !hasEnd) {
            if (hasStart) {
                const past = pastProblem(date, start, ctx, "a plan");
                if (past) return { ok: false, error: past, past: true };
            }
            const clean = { title, date, category: category(input.category) };
            if (hasStart) clean.start = start;
            if (hasEnd) clean.end = end;
            if (colorHex(input.color)) clean.color = String(input.color).toLowerCase();
            if (cleanDescription(input.description)) clean.description = cleanDescription(input.description);
            return { ok: true, item: { tool: "add_plan", input: clean, type: "plan", label: title, when: dayLabel(date, todayKey), needsTimes: true } };
        }
        if (!TIME_RE.test(start || "") || !TIME_RE.test(end || "")) return { ok: false, error: "start and end must be HH:mm" };
        if (toMin(end) <= toMin(start)) {
            return { ok: false, error: `Past midnight: call add_plan twice, ${date} ${start}–23:59 and the next day 00:00–${end}, and tell the user it's split in two with the same times, only the date changes.` };
        }
        // a block that is already over (one still going on is fine)
        const past = pastProblem(date, end, ctx, "a plan");
        if (past) return { ok: false, error: pastProblem(date, start, ctx, "a plan") || past, past: true };

        // check the day first: a clash is never overwritten unless the person
        // picked "Use the new plan" on the card (input.replace, set by us)
        const day = await call(dailyPlanController.getDailyPlan, ctx, { params: { date } });
        if (!day.ok) return day;
        const plans = day.data?.dailyPlan || [];
        const clashes = plans.filter((p) => toMin(p.startTime) < toMin(end) && toMin(start) < toMin(p.endTime));
        const clean = { title, date, start, end, category: category(input.category) };
        if (cleanDescription(input.description)) clean.description = cleanDescription(input.description);
        if (colorHex(input.color)) clean.color = String(input.color).toLowerCase();
        const dayName = dayLabel(date, todayKey);
        const itemFor = (v, extra = "") => ({
            tool: "add_plan",
            input: v,
            type: "plan",
            label: title,
            when: `${dayLabel(v.date, todayKey)} ${clock(v.start)}–${clock(v.end)}${extra}`,
        });

        // what the app's own Add Plan does to each old plan: trimmed or removed
        const short = (t) => (t.length > 26 ? `${t.slice(0, 24).trimEnd()}…` : t);
        const effects = clashes.map((p) => {
            const left = overwriteExistingPlans([p], toMin(start), toMin(end));
            return left.length
                ? { title: short(p.title), removed: false, text: `"${short(p.title)}" will run ${clock(left[0].startTime)}–${clock(left[0].endTime)}` }
                : { title: short(p.title), removed: true, text: `"${short(p.title)}" will be removed` };
        });
        const effectText = effects.map((e) => e.text).join(", ");

        if (clashes.length && !input.replace) {
            const slot = nearestFreeSlot(plans, start, end);
            const newName = `"${short(title)}"`;
            const tiny = (t) => t; // the summary line wraps on the card, so no cutting
            // short: one line; the picture on the card shows which plans
            const question = `${newName} ${range(start, end)} clashes with ${clashes.length === 1 ? `"${short(clashes[0].title)}"` : `${clashes.length} plans`}.`;
            // fuller text for Claude's memory of the card (not shown on it)
            const listed = clashes.map((p) => `"${short(p.title)}" ${range(p.startTime, p.endTime)}`).join(", ");
            const one = effects.length === 1 ? effects[0] : null;
            // the pictures (like the planner's clash screen)
            const asked = [toMin(start), toMin(end)];
            const dot = colorHex(clean.color) || "#1b2a4a";
            const picture = (r, mode) => clashTimeline({ title: short(title), dot, asked, range: r, clashes, mode });
            const go = (a, b) => `plan ${title} ${dayName === "today" || dayName === "tomorrow" ? dayName : date} ${spoken(a)}-${spoken(b)}`;

            // 1st: the asked time (old plans trimmed / removed); recommended only when nothing is removed
            const trimmed = effects.filter((e) => !e.removed).map((e) => tiny(e.title));
            const removed = effects.filter((e) => e.removed).map((e) => tiny(e.title));
            const options = [
                {
                    label: one ? `${one.removed ? "Replace" : "Shorten"} "${tiny(one.title)}"` : "Make room",
                    summary: [trimmed.length && `trims ${trimmed.join(", ")}`, removed.length && `removes ${removed.join(", ")}`].filter(Boolean).join(" · "),
                    description: `${newName} takes ${range(start, end)}; ${effectText}.`,
                    recommended: effects.every((e) => !e.removed),
                    message: `use the new plan: ${title} ${clock(start)}–${clock(end)}`,
                    proposal: { items: [itemFor({ ...clean, replace: true }, ` (${effectText})`)] },
                    timeline: picture(asked, "replace"),
                },
            ];
            // 2nd: only the free part of the asked time (nothing else changes)
            const part = freePartInside(plans, start, end);
            if (part) {
                options.push({
                    label: `Fit in ${range(part.start, part.end)}`,
                    summary: "only the free part · others untouched",
                    description: `${newName} at ${range(part.start, part.end)}, the free part of the asked time. Other plans stay.`,
                    message: go(part.start, part.end),
                    proposal: { items: [itemFor({ ...clean, start: part.start, end: part.end })] },
                    timeline: picture([toMin(part.start), toMin(part.end)], "keep"),
                });
            }
            // 3rd: the nearest free time as long as asked, else the nearest shorter gap
            const len = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);
            const gap = slot ? null : nearestFreeGap(plans, start, end, date === todayKey ? dayContext(ctx.user, ctx.timeZone, ctx.now).nowTime : null);
            const move = slot || gap;
            const sameAsFit = part && move && move.start === part.start && move.end === part.end;
            if (move && !sameAsFit) {
                const mins = toMin(move.end) - toMin(move.start);
                options.push({
                    label: `Move to ${range(move.start, move.end)}`,
                    summary: slot ? "nearest free time · others untouched" : `only ${len(mins)} free there · others untouched`,
                    description: `${newName} at ${range(move.start, move.end)}${slot ? ", the nearest free time" : `, the nearest free gap (${len(mins)}, shorter than asked)`}. Other plans stay.`,
                    message: go(move.start, move.end),
                    proposal: { items: [itemFor({ ...clean, start: move.start, end: move.end })] },
                    timeline: picture([toMin(move.start), toMin(move.end)], "keep"),
                });
            }
            // with 2+ clashes: tick which plans it takes time from (the others stay)
            if (clashes.length > 1) {
                options.push({
                    label: "Choose which plans",
                    summary: "tick the plans it takes time from · the rest stay",
                    description: `Choose which of ${listed} "${short(title)}" takes time from; the others stay as they are.`,
                    message: `plan ${title}`,
                    pickPlans: {
                        title: short(title),
                        dot,
                        asked,
                        plan: clean,
                        clashes: clashes.map((p) => ({
                            key: idOf(p) || p.title,
                            title: p.title,
                            start: toMin(p.startTime),
                            end: toMin(p.endTime),
                            dot: p.containerColor || "#a6a6a6",
                        })),
                    },
                });
            }
            // always: set the times yourself on the Add card (like the planner)
            options.push({
                label: "Pick another time",
                summary: "set start and end yourself",
                description: "Set the start and end on the Add card.",
                message: `plan ${title}`,
                proposal: { items: [{ ...itemFor(clean), needsTimes: true }] },
            });
            return {
                ok: false,
                error: "conflict",
                data: {
                    conflict: clashes.map((p) => ({ title: p.title, start: p.startTime, end: p.endTime })),
                    message: `${question} (${listed})`,
                    question,
                    options,
                },
            };
        }
        if (clashes.length) clean.replace = true;
        return { ok: true, item: itemFor(clean, clashes.length ? ` (${effectText})` : "") };
    },
    async run(input = {}, ctx) {
        // prepare again at save time: the day may have changed since the question
        const prep = await this.prepare(input, ctx);
        if (!prep.ok) return prep;
        const { input: v, label, when } = prep.item;
        // the plans this one will trim or remove, as they are now: Undo puts them back
        const beforeDay = await call(dailyPlanController.getDailyPlan, ctx, { params: { date: v.date } });
        const restore = (beforeDay.data?.dailyPlan || [])
            .filter((p) => toMin(p.startTime) < toMin(v.end) && toMin(v.start) < toMin(p.endTime))
            .slice(0, 6)
            .map((p) => ({
                id: idOf(p),
                title: p.title,
                description: p.description || "",
                startTime: p.startTime,
                endTime: p.endTime,
                category: p.category,
                containerColor: p.containerColor || "#ffffff",
            }));
        const res = await call(dailyPlanController.createDailyPlanEntry, ctx, {
            body: { date: v.date, title: v.title, description: v.description || "", startTime: v.start, endTime: v.end, category: v.category, containerColor: colorHex(v.color) || undefined },
        });
        if (!res.ok) return res;
        // the create route doesn't return the plan: find it for Undo
        const after = await call(dailyPlanController.getDailyPlan, ctx, { params: { date: v.date } });
        const made = (after.data?.dailyPlan || []).filter((p) => p.title === v.title && p.startTime === v.start && p.endTime === v.end).pop();
        const id = idOf(made);
        return {
            ok: true,
            data: { added: "plan", title: v.title, date: v.date, start: v.start, end: v.end },
            action: {
                type: "plan",
                id,
                label,
                when,
                undo: !id
                    ? undefined
                    : restore.length
                        // remove the new plan AND put the trimmed / removed ones back
                        ? { method: "POST", path: "/assistant/undo-plan", body: { date: v.date, planId: id, restore } }
                        : { method: "DELETE", path: `/daily-plans/${v.date}/${id}` },
            },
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
        const noTitle = needsTitle(title, "memo");
        if (noTitle) return noTitle;
        const items = Array.isArray(input.items)
            ? input.items.map((t) => cleanTitle(t, LIST_ITEM_MAX_LENGTH)).filter(Boolean).slice(0, LIST_MAX_ITEMS)
            : [];
        const clean = { title, category: category(input.category) };
        if (items.length) clean.items = items;
        else if (String(input.text ?? "").trim()) clean.text = String(input.text).trim().slice(0, MEMO_CONTENT_MAX_LENGTH);
        if (colorHex(input.color)) clean.color = String(input.color).toLowerCase();

        // just a title: ask for a description first (unless the person chose
        // "No description", or the words were the note itself: skip_description)
        if (!clean.items && !clean.text && !input.skip_description) {
            const question = `Any description for "${title}"?`;
            return {
                ok: false,
                error: "needs_description",
                data: {
                    message: question,
                    question,
                    // the card's text row turns the typed words into the memo's text
                    memo: clean,
                    options: [
                        {
                            label: "No description",
                            description: `Add "${title}" with just its title`,
                            message: `memo: ${title}`,
                            proposal: { items: [{ tool: "create_memo", input: { ...clean, skip_description: true }, type: "memo", label: title, when: "Memo Board" }] },
                        },
                    ],
                },
            };
        }
        if (input.skip_description) clean.skip_description = true;
        if (HEX.test(String(input.pin_color || ""))) clean.pin_color = String(input.pin_color).toLowerCase(); // from the card
        return {
            ok: true,
            item: {
                tool: "create_memo",
                input: clean,
                type: "memo",
                label: title,
                // what goes on the note, so the confirm card shows it
                when: items.length
                    ? `${items.length} items: ${items.slice(0, 3).join(", ")}${items.length > 3 ? "…" : ""}`
                    : clean.text
                        ? `"${clean.text.length > 50 ? `${clean.text.slice(0, 48).trimEnd()}…` : clean.text}"`
                        : "Memo Board",
            },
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
            ...(v.pin_color ? { pinColor: v.pin_color } : {}),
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
