// Short notes on how ToDoHi works, for the "how do I…" questions.
// Kept in step with the in-app guides (frontend/src/components/common/guide/guides.tsx).
// Only facts that are true of the app go here: the helper answers from these
// and says "I'm not sure" for anything else.

const APP_HELP = {
    "to-do": [
        "The To-Do card on the dashboard holds today's tasks. Add Task opens Task Presets: tap a saved preset to add it right away, or press Add Task there to make a new one (title, description, category, colour). Tick \"Save as a Preset Task?\" to keep it for next time.",
        "Tick a task to mark it done. Category tabs filter the list.",
        "Tasks still pending when the day resets count as missed and wait in Review Last Active Day.",
    ],
    "daily planner": [
        "The Daily Planner holds time blocks for a day (start and end time, title, category), shown on a dial and a list.",
        "Press Add Plan to add a block. Blocks can't overlap.",
        "Tick a plan when it's done. Switching the day to Day: Done marks the whole day done.",
        "A day's plans can be saved as a routine (for example a weekday routine) and reused.",
        "Use the arrows by the date to see other days.",
    ],
    memos: [
        "Memos live on the Memo Board: notes, lists with tick boxes, and pinned pictures.",
        "Press Add Memo to make one. Memos can be dragged, turned, resized and brought forward or sent back.",
        "The dashboard's Memos card previews them in a grid or a list.",
    ],
    review: [
        "When a new day starts, the tasks from your last active day wait in Review Last Active Day for a decision.",
        "Pick tasks to bring back as fresh tasks today, or press Repeat All. The rest go to the Task Archive for 30 days.",
        "Delete All sends none back. Later closes it; tick Remind me again in 3 hours to see it again.",
    ],
    archive: [
        "Finished and missed tasks rest in the Task Archive for 30 days, then delete themselves.",
        "Tap a task to read it. The green Repeat button brings tasks back as fresh tasks today; the red Delete button removes them now.",
        "Filters, the sort buttons and All · Done · Missed help find a task.",
    ],
    streak: [
        "The streak counts the days in a row you kept your plan.",
        "A day counts once 80% of its plans are ticked off, or when it is switched to Day: Done. A day with no plans never counts.",
        "Yesterday's plans can still be ticked today. On the calendar, the cells ringed in red are your longest streak.",
    ],
    "reset hour": [
        "Reset Hour (in User Settings) is when your day ends and a new one begins; it doesn't have to be midnight.",
        "It never deletes anything. Tasks still pending at the reset count as missed.",
        "Stats and the streak count by these days. Changing it never marks old tasks as missed.",
    ],
    stats: [
        "The Stats page (Insights) shows at-a-glance counters and weekly charts: calendar heatmap with the streak, this week vs last, and more.",
    ],
    "dark mode": [
        "Dark mode is its own look: a black leather notebook on a dark wood desk with slate pages. Light-mode picks stay saved.",
    ],
    settings: [
        "User Settings (from the bookmark or the More menu on phones) hold your profile, Reset Hour, theme and notebook looks.",
    ],
    guest: [
        "Try as guest opens a temporary notebook with sample data. It is deleted with all its data after 24 hours.",
    ],
    helper: [
        "Todo-kun (the AI helper) can answer questions about your tasks, plans, memos and stats, and explain how the app works.",
        "Guests get 3 messages a day, signed-in users 10. Messages can be up to 300 characters.",
        "It can add tasks, plans and memos (each with Undo), but can't tick, edit or delete things yet.",
        "When it adds something, an Add card (the little form) pops up above the typing box: change the title, category and colour there (a plan's start and end, a memo's paper and pin), type a description in its bottom row, then press Add. Nothing is saved until Add.",
    ],
};

const TOPICS = Object.keys(APP_HELP);

function appHelp(topic) {
    const key = String(topic || "").toLowerCase().trim();
    const hit = TOPICS.find((t) => t === key) || TOPICS.find((t) => key && (t.includes(key) || key.includes(t)));
    if (!hit) return { topics: TOPICS };
    return { topic: hit, notes: APP_HELP[hit] };
}

module.exports = { appHelp, TOPICS };
