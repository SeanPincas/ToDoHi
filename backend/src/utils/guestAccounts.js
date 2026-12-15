// ============================================================================
// File Name: guestAccounts.js
// Purpose:
// - "Try as guest" for portfolio visitors: every guest gets their OWN
//   temporary account (never a shared one), pre-filled with sample data so
//   the dashboard, lists and memo board aren't empty.
// - Guest accounts expire after GUEST_TTL_HOURS; the scheduler deletes them
//   and everything they created.
// ============================================================================

const crypto = require("crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/userModel.js");
const Task = require("../models/taskModel.js");
const Memo = require("../models/memoModel.js");
const { deleteMemoImageFile } = require("./memoImages");
const DailyPlan = require("../models/dailyPlanModel.js");
const PlanHistory = require("../models/planHistoryModel.js");
const DayRoutine = require("../models/dayRoutineModel.js");
const StoredFile = require("../models/storedFileModel.js");
const TaskArchive = require("../models/taskArchiveModel.js");
const TaskCollection = require("../models/taskCollectionModel.js");

const GUEST_TTL_HOURS = 24;
const GUEST_EMAIL_DOMAIN = "guest.todohi.app";

// Every collection that stores per-user data (keyed by userId).
const USER_DATA_MODELS = [Task, Memo, DailyPlan, PlanHistory, TaskArchive, TaskCollection, DayRoutine, StoredFile];

const hoursFromNow = (h, now = new Date()) => new Date(now.getTime() + h * 60 * 60 * 1000);

// ----------------------------------------------------------------------------
// HISTORY: five weeks of past days, so the dashboard charts have a story
// (done vs missed per day, time by category, streak calendar, week vs week,
// memo activity). Deterministic: every guest gets the same believable month.
// ----------------------------------------------------------------------------
const HISTORY_DAYS = 97; // 14 weeks: fills the dashboard streak heatmap
const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD shifted by whole days (pure calendar maths, no time zones). */
const shiftKey = (key, days) => {
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d + days));
    return date.toISOString().slice(0, 10);
};

const weekdayOfKey = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
};

const PAST_TASKS = [
    ["Reply to client emails", "work"], ["Write the weekly report", "work"], ["Fix the login bug", "work"],
    ["Read a chapter", "learning"], ["Practice Spanish", "learning"], ["Morning run", "fitness"],
    ["Stretching", "fitness"], ["Clean the kitchen", "cleaning"], ["Laundry", "cleaning"],
    ["Pay the internet bill", "finance"], ["Buy groceries", "shopping"], ["Call mom", "social"],
    ["Water the plants", "self-care"], ["Meal prep", "cooking"], ["Sketch for 20 minutes", "creative"],
];

// More pre-made Day Routines for guests (besides the weekday / weekend ones)
/**
 * Plan colours: the normal and dark shades of the colour picker (Add Plan's
 * middle and bottom rows), not the pale top row, so the dial and the list
 * look lively. Known plans get their own colour; anything else gets the
 * normal shade of the pale colour it was given.
 */
const PLAN_COLORS = {
    // a few calm, long blocks stay pastel (light shades), the rest are bold
    "Sleep": "#e4d6ff", // purple, pastel
    "Bedtime": "#e4d6ff",
    "Morning walk": "#4cd964", // green
    "Morning run": "#2f9e45", // green, dark
    "Breakfast": "#ff9f43", // orange
    "Lunch break": "#fff2b3", // yellow, pastel
    "Lunch": "#fff2b3",
    "Slow breakfast": "#ff9f43", // orange
    "Deep work: project tasks": "#1f5fa1", // blue, dark
    "Deep work": "#1f5fa1",
    "Emails and meetings": "#4a90e2", // blue
    "Errands and groceries": "#cfa272", // beige, dark
    "Gym": "#ff6b6b", // red
    "Dinner with family": "#ff6fb5", // pink
    "Read and review notes": "#32d1c6", // teal
    "Hobby time": "#2f9e45", // green, dark
    "Wind down": "#e0e0e0", // grey, pastel
    "House chores": "#1a938c", // teal, dark
    "Movie night": "#d14a87", // pink, dark
};
const PALE_TO_NORMAL = {
    "#e4d6ff": "#9c6bff", "#efe3ff": "#9c6bff", // purple
    "#dff0ff": "#4a90e2", "#cfe7ff": "#4a90e2", // blue
    "#e6f5e1": "#4cd964", "#d3f8df": "#4cd964", // green
    "#fff3e0": "#ff9f43", "#ffe1c4": "#ff9f43", // orange / cream
    "#fff6c9": "#ffd93b", "#fff2b3": "#ffd93b", // yellow
    "#ffd6ec": "#ff6fb5", // pink
    "#ffdad6": "#ff6b6b", // red
    "#c8f7f4": "#32d1c6", // teal
    "#e0e0e0": "#a6a6a6", // grey
};
/** a plan with no colour at all (some weekend plans): one by its category */
const CATEGORY_PLAN_COLOR = {
    "self-care": "#e4d6ff", cooking: "#ff9f43", cleaning: "#1a938c", fitness: "#4cd964", social: "#ff6fb5",
    relax: "#9c6bff", hobby: "#2f9e45", errands: "#cfa272", learning: "#32d1c6", study: "#4a90e2", work: "#1f5fa1",
};
const planColor = (title, hex) => PLAN_COLORS[title] ?? PALE_TO_NORMAL[String(hex ?? "").toLowerCase()] ?? hex;

const p = (title, category, startTime, endTime, containerColor, description = "") =>
    ({ title, category, startTime, endTime, containerColor: planColor(title, containerColor), description });
const EXTRA_ROUTINES = [
    {
        name: "Study day",
        plans: [
            p("Sleep", "self-care", "00:00", "07:00", "#e4d6ff"),
            p("Breakfast", "cooking", "07:30", "08:00", "#fff3e0"),
            p("Review yesterday's notes", "study", "08:00", "09:00", "#efe3ff"),
            p("Deep study block", "study", "09:00", "11:30", "#efe3ff", "Phone in another room"),
            p("Lunch", "cooking", "12:00", "13:00", "#fff3e0"),
            p("Practice problems", "learning", "13:00", "15:00", "#fff6c9"),
            p("Walk outside", "fitness", "15:30", "16:00", "#e6f5e1"),
            p("Flashcards", "learning", "16:00", "17:00", "#fff6c9"),
            p("Dinner", "cooking", "18:30", "19:30", "#fff3e0"),
            p("Light reading", "relax", "20:00", "21:00", "#e0e0e0"),
            p("Bedtime", "self-care", "22:30", "23:59", "#e4d6ff"),
        ],
    },
    {
        name: "Work-from-home day",
        plans: [
            p("Sleep", "self-care", "00:00", "06:30", "#e4d6ff"),
            p("Morning stretch", "fitness", "06:45", "07:15", "#e6f5e1"),
            p("Breakfast", "cooking", "07:30", "08:00", "#fff3e0"),
            p("Inbox and planning", "work", "08:30", "09:00", "#dff0ff"),
            p("Focus work", "work", "09:00", "12:00", "#dff0ff", "Notifications off"),
            p("Lunch", "cooking", "12:00", "13:00", "#fff3e0"),
            p("Meetings", "work", "13:00", "15:00", "#dff0ff"),
            p("House chores", "cleaning", "15:00", "15:30", "#c8f7f4"),
            p("Wrap up the day", "work", "15:30", "17:00", "#dff0ff"),
            p("Gym", "fitness", "17:30", "18:30", "#e6f5e1"),
            p("Dinner", "cooking", "19:00", "20:00", "#fff3e0"),
            p("Wind down", "relax", "21:30", "22:30", "#e0e0e0"),
            p("Bedtime", "self-care", "22:30", "23:59", "#e4d6ff"),
        ],
    },
    {
        name: "Rest day",
        plans: [
            p("Sleep in", "self-care", "00:00", "09:00", "#e4d6ff"),
            p("Slow breakfast", "cooking", "09:30", "10:30", "#fff3e0"),
            p("Hobby time", "hobby", "11:00", "13:00", "#c8f7f4"),
            p("Lunch", "cooking", "13:00", "14:00", "#fff3e0"),
            p("Nap", "relax", "14:30", "15:30", "#e0e0e0"),
            p("Call family", "social", "16:00", "17:00", "#ffd6ec"),
            p("Movie night", "relax", "19:30", "22:00", "#e0e0e0"),
            p("Bedtime", "self-care", "23:00", "23:59", "#e4d6ff"),
        ],
    },
    {
        name: "Errands and chores day",
        plans: [
            p("Sleep", "self-care", "00:00", "07:00", "#e4d6ff"),
            p("Breakfast", "cooking", "07:30", "08:00", "#fff3e0"),
            p("Laundry", "cleaning", "08:00", "09:30", "#c8f7f4"),
            p("Clean the kitchen", "cleaning", "09:30", "10:30", "#c8f7f4"),
            p("Pay the bills", "finance", "10:30", "11:00", "#dff0ff"),
            p("Lunch", "cooking", "12:00", "13:00", "#fff3e0"),
            p("Groceries", "shopping", "13:30", "15:00", "#fff3e0"),
            p("Bank and post office", "errands", "15:00", "16:00", "#fff3e0"),
            p("Meal prep for the week", "cooking", "16:30", "18:00", "#fff3e0"),
            p("Dinner", "cooking", "18:30", "19:30", "#fff3e0"),
            p("Bedtime", "self-care", "22:30", "23:59", "#e4d6ff"),
        ],
    },
];

const WEEKEND_PLAN = [
    { title: "Sleep", category: "self-care", startTime: "00:00", endTime: "08:00", duration: 480 },
    { title: "Slow breakfast", category: "cooking", startTime: "08:30", endTime: "09:30", duration: 60 },
    { title: "House chores", category: "cleaning", startTime: "10:00", endTime: "11:30", duration: 90 },
    { title: "Lunch with friends", category: "social", startTime: "12:00", endTime: "14:00", duration: 120 },
    { title: "Hobby time", category: "hobby", startTime: "15:00", endTime: "17:30", duration: 150 },
    { title: "Groceries", category: "shopping", startTime: "18:00", endTime: "19:00", duration: 60 },
    { title: "Movie night", category: "relax", startTime: "20:00", endTime: "22:30", duration: 150 },
    { title: "Bedtime", category: "self-care", startTime: "23:00", endTime: "23:59", duration: 59 },
].map((plan) => ({ ...plan, containerColor: planColor(plan.title, plan.containerColor) ?? CATEGORY_PLAN_COLOR[plan.category] ?? "#4a90e2" }));

async function seedGuestHistory(userId, { today, now, schedule }) {
    // Seeded history is only for the demo charts: it is deleted when the guest
    // expires, not 30 days later (which would also cut the charts' 5th week).
    const guestEndsAt = hoursFromNow(GUEST_TTL_HOURS, now);
    const archive = [];
    const plans = [];
    const states = []; // index k-1: was day k (k days ago) completed?

    for (let k = 1; k <= HISTORY_DAYS; k += 1) {
        const key = shiftKey(today, -k);
        const weekday = weekdayOfKey(key);
        const weekend = weekday === 0 || weekday === 6;

        // tasks finished / missed that day (fewer on weekends)
        const done = weekend ? 2 + (k % 2) : 3 + ((k * 7) % 4);
        const missed = [0, 1, 0, 2, 1, 0, 0][k % 7];
        for (let i = 0; i < done + missed; i += 1) {
            const [title, category] = PAST_TASKS[(k * 3 + i) % PAST_TASKS.length];
            const status = i < done ? "completed" : "failed";
            const at = new Date(now.getTime() - k * DAY_MS - (2 + i * 1.5) * 60 * 60 * 1000);
            archive.push({
                userId,
                originalTaskId: new mongoose.Types.ObjectId(),
                title,
                category,
                status,
                completedAt: status === "completed" ? at : null,
                failedAt: status === "failed" ? at : null,
                createdAt: new Date(at.getTime() - 6 * 60 * 60 * 1000),
                archiveType: status,
                // yesterday is the last active day: waiting for review, so the
                // review modal and the To-Do card's "Last active day" have something
                archiveReason: k === 1 ? "review-pending" : "review-window-expired",
                archivedAt: at,
                // goes with the guest notebook (never "No expiry")
                retentionDeleteAt: guestEndsAt,
            });
        }

        // the day's plan: skipped on a few days, sometimes not finished
        const skipped = [9, 16, 23, 24].includes(k);
        const finished = !skipped && k % 5 !== 4;
        states.push(finished);
        if (!skipped) {
            plans.push({
                userId: String(userId),
                date: key,
                status: finished ? "completed" : "expired",
                // a completed day had its plans ticked off; an unfinished one did not
                dailyPlan: (weekend ? WEEKEND_PLAN : schedule).map((entry) => ({ ...entry, isDone: finished })),
            });
        }
    }

    await TaskArchive.insertMany(archive);
    await DailyPlan.insertMany(plans);

    // streaks from the seeded days (yesterday backwards)
    let currentStreak = 0;
    while (currentStreak < states.length && states[currentStreak]) currentStreak += 1;
    let longestStreak = 0;
    let run = 0;
    states.forEach((ok) => {
        run = ok ? run + 1 : 0;
        longestStreak = Math.max(longestStreak, run);
    });

    return {
        currentStreak,
        longestStreak,
        daysCompleted: states.filter(Boolean).length,
    };
}

/** Creates a fresh guest user with an unguessable password nobody knows. */
async function createGuestUser(now = new Date()) {
    const tag = crypto.randomBytes(4).toString("hex"); // 8 chars
    const password = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);

    return User.create({
        username: `guest-${tag}`,
        email: `guest-${tag}@${GUEST_EMAIL_DOMAIN}`,
        password,
        isGuest: true,
        guestExpiresAt: hoursFromNow(GUEST_TTL_HOURS, now),
    });
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD for the server's local day (fallback when the browser sends none). */
const serverDateKey = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Pre-made data dated TODAY, so the dashboard (which shows the current day)
 * is full the moment a guest lands on it:
 *   - 6 to-do tasks (2 done, 4 to do), created minutes ago
 *   - 3 memos pinned on the memo board
 *   - 3 daily schedule entries on the visitor's own local date
 * @param {string} [todayKey] the visitor's local date (YYYY-MM-DD) from the browser
 */
/** The starter Preset Tasks every guest gets (also given to guests made before them). */
const GUEST_TASK_PRESETS = [
    { title: "Take out the trash", description: "Before the collection truck comes", category: "cleaning", containerColor: "#a6a6a6" },
    { title: "Drink 8 glasses of water", description: "", category: "health", containerColor: "#4cd964" },
    { title: "Check and reply to emails", description: "Inbox to zero", category: "work", containerColor: "#4a90e2" },
    { title: "Review flashcards", description: "15 minutes of spaced repetition", category: "learning", containerColor: "#9c6bff" },
    { title: "Call mom", description: "", category: "social", containerColor: "#ff6fb5" },
    { title: "Log today's expenses", description: "Every peso and every coffee", category: "finance", containerColor: "#ffd93b" },
    { title: "Stretch for 10 minutes", description: "", category: "self-care", containerColor: "#32d1c6" },
];
const guestTaskPresets = () => GUEST_TASK_PRESETS.map((preset, i) => ({ ...preset, defaultOrderIndex: i }));

async function seedGuestData(userId, { todayKey, now = new Date() } = {}) {
    const minute = 60 * 1000;
    const hour = 60 * minute;
    const today = DATE_KEY.test(String(todayKey)) ? todayKey : serverDateKey(now);

    // Everything is created a few minutes ago, so it always belongs to the
    // current day's cycle, even for a visitor arriving just after midnight.
    // Standalone To-Do tasks: one-off things that are NOT on the day's schedule.
    // (Every plan makes its own task, so a task named like a plan would show
    // up twice in the To-Do list.) Keep these names apart from the plans'.
    const tasks = [
        { title: "Plan the week ahead", category: "work", containerColor: "#4a90e2", status: "completed", completedAt: new Date(now - 4 * minute), completedOnce: true },
        { title: "Book a dentist appointment", category: "health", containerColor: "#4cd964", status: "completed", completedAt: new Date(now - 6 * minute), completedOnce: true },
        { title: "Update my resume", category: "work", containerColor: "#ff9f43", status: "pending", deadline: hoursFromNow(2, now) },
        { title: "Sign up for the online course", category: "learning", containerColor: "#9c6bff", status: "pending", deadline: hoursFromNow(5, now) },
        { title: "Order a birthday gift", category: "shopping", containerColor: "#ff6fb5", status: "pending", deadline: hoursFromNow(8, now) },
        { title: "Water the plants", category: "self-care", containerColor: "#32d1c6", status: "pending" },
        { title: "Pay the electricity bill", category: "finance", containerColor: "#ffd93b", status: "pending", deadline: hoursFromNow(6, now) },
        { title: "Tidy up the desk", category: "cleaning", containerColor: "#a6a6a6", status: "pending" },
    ].map((task, i) => ({ ...task, userId, orderIndex: i, createdAt: new Date(now - (20 - i) * minute) }));

    const memos = [
        { title: "Welcome to ToDoHi", pinColor: "#d32f2f", content: "This is a guest notebook filled with sample data. Add tasks, tick them off, move the memos around. It all resets in 24 hours.", category: "others", containerColor: "#fff6c9", position: { xPct: 18, yPct: 22, z: 10 } },
        { title: "Ideas for the weekend", pinColor: "#1f5fa1", content: "Try the new cafe downtown. Finish the puzzle. Call grandma.", category: "relax", containerColor: "#dff0ff", position: { xPct: 48, yPct: 18, z: 9 } },
        { title: "Study notes", pinColor: "#2f9e45", content: "Spaced repetition beats cramming. Review yesterday's notes before starting new ones.", category: "study", containerColor: "#e6f5e1", position: { xPct: 78, yPct: 24, z: 8 } },
        { title: "Grocery list", pinColor: "#cc6b14", content: "Rice, eggs, coffee, bananas, spinach, oat milk, dish soap.", category: "shopping", containerColor: "#ffe1c4", position: { xPct: 28, yPct: 50, z: 7 } },
        { title: "Workout plan", pinColor: "#1a938c", content: "Mon: run 3 km. Wed: push-ups and squats. Fri: yoga. Rest on Sunday.", category: "fitness", containerColor: "#d3f8df", position: { xPct: 58, yPct: 46, z: 6 } },
        { kind: "list", title: "Books to read", pinColor: "#6e3acb", content: "", listItems: [{ text: "Atomic Habits", done: true }, { text: "Deep Work" }, { text: "The Little Prince" }, { text: "Ikigai" }], category: "learning", containerColor: "#e4d6ff", position: { xPct: 84, yPct: 52, z: 5 } },
        { title: "Budget this month", pinColor: "#c9a41c", content: "Rent first, then bills. Put 20% into savings on payday. Track every coffee.", category: "finance", containerColor: "#fff2b3", position: { xPct: 14, yPct: 76, z: 4 } },
        { title: "Recipe: garlic rice", pinColor: "#d14a87", content: "Day-old rice, lots of garlic fried golden, a pinch of salt. Top with a fried egg.", category: "cooking", containerColor: "#ffdad6", position: { xPct: 40, yPct: 78, z: 3 } },
        { title: "Gift ideas", pinColor: "#9c6bff", content: "Mom: a plant. Dad: a good pen. Best friend: concert tickets.", category: "social", containerColor: "#ffd6ec", position: { xPct: 66, yPct: 74, z: 2 } },
        { title: "Quote of the week", pinColor: "#5a5a5a", content: "Small steps every day add up to big results.", category: "others", containerColor: "#c8f7f4", position: { xPct: 88, yPct: 80, z: 1 } },
    // written over the past ~2 weeks (newest first), so memo activity has a history
    ].map((memo, i) => {
        const at = new Date(now - (i === 0 ? 12 * minute : Math.round(i * 1.4 * 24) * hour));
        return { ...memo, userId, createdAt: at, updatedAt: at };
    });

    // A whole day, sleep included (split at midnight so each day stands alone).
    const schedule = [
        { title: "Sleep", category: "self-care", startTime: "00:00", endTime: "06:30", duration: 390, containerColor: "#e4d6ff" },
        { title: "Morning walk", category: "fitness", startTime: "07:00", endTime: "07:30", duration: 30, containerColor: "#e6f5e1" },
        { title: "Breakfast", category: "cooking", startTime: "07:30", endTime: "08:00", duration: 30, containerColor: "#ffe1c4" },
        { title: "Deep work: project tasks", category: "work", startTime: "09:00", endTime: "11:30", duration: 150, containerColor: "#dff0ff" },
        { title: "Lunch break", category: "cooking", startTime: "12:00", endTime: "13:00", duration: 60, containerColor: "#ffe1c4" },
        { title: "Emails and meetings", category: "work", startTime: "13:00", endTime: "15:00", duration: 120, containerColor: "#dff0ff" },
        { title: "Errands and groceries", category: "errands", startTime: "15:30", endTime: "16:30", duration: 60, containerColor: "#fff3e0" },
        { title: "Gym", category: "fitness", startTime: "17:30", endTime: "18:30", duration: 60, containerColor: "#e6f5e1" },
        { title: "Dinner with family", category: "social", startTime: "18:30", endTime: "19:00", duration: 30, containerColor: "#ffd6ec" },
        { title: "Read and review notes", category: "learning", startTime: "19:00", endTime: "20:00", duration: 60, containerColor: "#fff6c9" },
        { title: "Hobby time", category: "hobby", startTime: "20:00", endTime: "21:30", duration: 90, containerColor: "#c8f7f4" },
        { title: "Wind down", category: "relax", startTime: "21:30", endTime: "22:30", duration: 60, containerColor: "#e0e0e0" },
        { title: "Bedtime", category: "self-care", startTime: "22:30", endTime: "23:59", duration: 89, containerColor: "#e4d6ff" },
    ].map((plan) => ({ ...plan, containerColor: planColor(plan.title, plan.containerColor) }));

    await Task.insertMany(tasks);
    await Memo.insertMany(memos);
    // today's plans that already ended are ticked off, like a guest who kept up
    // (done is manual: the demo just starts with the morning already handled)
    const nowParts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .format(now)
        .split(":")
        .map(Number);
    const nowMinutes = nowParts[0] * 60 + nowParts[1];
    const toMinutes = (hhmm) => {
        const [h, m] = hhmm.split(":").map(Number);
        return h * 60 + m;
    };
    const todaysPlan = schedule.map((entry) => {
        const ended = toMinutes(entry.endTime) > toMinutes(entry.startTime) && toMinutes(entry.endTime) <= nowMinutes;
        return { ...entry, isDone: ended, doneAt: ended ? now : null };
    });
    await DailyPlan.create({ userId: String(userId), date: today, dailyPlan: todaysPlan, routineName: "Weekday routine" });

    // Plan Presets: today's plans (minus sleep, one per title) plus a few extras
    const presetSeen = new Set();
    const presets = [
        ...schedule.filter((p) => p.title !== "Sleep" && p.title !== "Bedtime"),
        { title: "Morning run", category: "fitness", duration: 45, containerColor: "#e6f5e1" },
        { title: "Deep work", category: "work", duration: 180, containerColor: "#dff0ff" },
        { title: "House chores", category: "cleaning", duration: 90, containerColor: "#c8f7f4" },
        { title: "Movie night", category: "relax", duration: 150, containerColor: "#e0e0e0" },
    ]
        .filter((p) => !presetSeen.has(p.title) && presetSeen.add(p.title))
        .map((p, i) => ({
            userId,
            title: p.title,
            description: p.description || "",
            category: p.category,
            containerColor: planColor(p.title, p.containerColor || "#ffffff"),
            defaultDuration: p.duration,
            isFavorite: ["Morning run", "Deep work", "Gym"].includes(p.title),
            usedAt: new Date(now.getTime() - i * 3600000),
        }));
    await PlanHistory.insertMany(presets);

    // Day Routines: today's weekday schedule and the weekend one
    const routinePlan = (entry) => ({
        title: entry.title,
        description: entry.description || "",
        startTime: entry.startTime,
        endTime: entry.endTime,
        category: entry.category,
        containerColor: entry.containerColor || "#ffffff",
    });
    await DayRoutine.insertMany([
        { userId, name: "Weekday routine", plans: schedule.map(routinePlan), usedAt: now },
        { userId, name: "Weekend routine", plans: WEEKEND_PLAN.map(routinePlan) },
        ...EXTRA_ROUTINES.map((routine) => ({ userId, name: routine.name, plans: routine.plans })),
    ]);

    // Preset Tasks: everyday to-dos to add again in one tap (Add Task opens them)
    await TaskCollection.create({ userId, name: "Preset Tasks", tasks: guestTaskPresets(), lastUsedAt: now });

    const history = await seedGuestHistory(userId, { today, now, schedule });

    await User.updateOne(
        { _id: userId },
        {
            $set: {
                "stats.totalTasksCreated": tasks.length,
                "stats.totalTasksCreatedToday": tasks.length,
                "stats.totalTasksCompleted": 2,
                "stats.tasksCompletedToday": 2,
                "stats.totalMemosCreated": memos.length,
                "stats.dailyStreak": history.currentStreak,
                "stats.longestStreak": history.longestStreak,
                "stats.totalDailyPlanCompleted": history.daysCompleted,
            },
        }
    );
}

/** Deletes expired guests and everything they created. */
async function cleanupExpiredGuests(now = new Date()) {
    const expired = await User.find({ isGuest: true, guestExpiresAt: { $lte: now } }, "_id");
    if (expired.length === 0) return 0;

    const ids = expired.map((u) => u._id);
    const idStrings = ids.map(String); // DailyPlan stores userId as a string
    // guests' pinned pictures: delete their files before their memos go
    const pictures = await Memo.find({ userId: { $in: ids }, imageUrl: { $nin: ["", null] } }).select("imageUrl").lean();
    await Promise.all(pictures.map((memo) => deleteMemoImageFile(memo.imageUrl)));
    await Promise.all(USER_DATA_MODELS.map((Model) => Model.deleteMany({ userId: { $in: Model === DailyPlan ? idStrings : ids } })));
    await User.deleteMany({ _id: { $in: ids } });

    console.log(`[Guests] Removed ${ids.length} expired guest account(s) and their data.`);
    return ids.length;
}

/**
 * A guest notebook is seeded for the day it was made. When the guest comes
 * back on a NEW day (their 24 hours can span midnight), that day starts empty;
 * fill it from their own Weekday / Weekend routine so the planner isn't blank.
 * Only for a date after every day they already have (past days stay as they
 * are) and no further ahead than tomorrow. Safe to call on every read.
 */
async function fillGuestDay(user, date, now = new Date()) {
    if (!user?.isGuest || !DATE_KEY.test(String(date))) return;

    const userId = String(user._id);
    if (date > shiftKey(serverDateKey(now), 1)) return;

    const latest = await DailyPlan.findOne({ userId }).sort({ date: -1 }).select("date").lean();
    if (!latest || date <= latest.date) return;

    const weekend = [0, 6].includes(weekdayOfKey(date));
    const routineName = weekend ? "Weekend routine" : "Weekday routine";
    const routine = await DayRoutine.findOne({ userId: user._id, name: routineName }).lean();
    if (!routine?.plans?.length) return;

    const toMinutes = (hhmm) => {
        const [h, m] = hhmm.split(":").map(Number);
        return h * 60 + m;
    };
    const dailyPlan = routine.plans.map((p) => ({
        title: p.title,
        description: p.description || "",
        category: p.category,
        startTime: p.startTime,
        endTime: p.endTime,
        duration: Math.max(1, toMinutes(p.endTime) - toMinutes(p.startTime)),
        containerColor: p.containerColor,
        isDone: false,
    }));

    // upsert: two reads at once never make two copies of the day
    await DailyPlan.updateOne(
        { userId, date },
        { $setOnInsert: { userId, date, dailyPlan, routineName } },
        { upsert: true }
    );
    await DayRoutine.updateOne({ _id: routine._id }, { $set: { usedAt: now } });
}

const isExpiredGuest = (user, now = new Date()) =>
    Boolean(user?.isGuest && user.guestExpiresAt && user.guestExpiresAt <= now);

module.exports = {
    GUEST_TTL_HOURS,
    createGuestUser,
    seedGuestData,
    guestTaskPresets,
    fillGuestDay,
    cleanupExpiredGuests,
    isExpiredGuest,
};
