// Read intents for the rules engine: phrase patterns -> a tool call -> a short
// reply from a template. Free (no AI call). Anything not matched here goes to
// the Claude engine in "hybrid" mode.
//
// Each intent: { id, match(text) -> boolean, usesTime?, run({ text, when, day, runTool }) -> reply }

const { categoryList } = require("../../../utils/taskConstants.js");
const { timeLabel, shiftKey, weekdayOf, toMinutes } = require("./when.js");
const { appHelp, TOPICS } = require("../../appHelp.js");

// "how does the streak work?", "what is reset hour?", "how do I add a memo?"
const HOW_TO = /\bhow (does|do|can|is|are)\b|\bwhat (is|are|does)\b.*\b(mean|work|for)\b|\bwhat is (a |the )?(reset hour|streak|task archive|archive|review)\b|\bexplain\b|\bwhere (is|do|can)\b/;
const HELP_TOPIC_WORDS = [
    ["reset hour", /\breset( hour)?\b/],
    ["streak", /\bstreak\b/],
    ["archive", /\barchive\b/],
    ["review", /\breview|last active day|bring (it|them|tasks?) back\b/],
    ["daily planner", /\bplanner|plans?\b|\broutine|\bday: ?done|time block/],
    ["memos", /\bmemos?\b|\bmemo board|\bnotes?\b/],
    ["to-do", /\btasks?\b|\bto-?dos?\b|\bdeadline|\bcategor/],
    ["stats", /\bstats|\bcharts?\b|\binsights\b|\bheatmap/],
    ["dark mode", /\bdark( mode| theme)?\b|\btheme\b/],
    ["settings", /\bsettings?\b|\bprofile\b/],
    ["guest", /\bguest\b/],
    ["helper", /\b(you|helper|assistant|this chat)\b/],
];
const HOW_TO_DO = /\bhow (do|can|should) i\b/;
const helpTopicOf = (t) => HELP_TOPIC_WORDS.find(([, re]) => re.test(t))?.[0];

// asks for advice or a judgment ("which task should I do first?"): leave it to Claude
const ADVICE = /\b(should|which (one|task|plan|memo)|first|priorit\w*|recommend\w*|suggest\w*|best|why|advice|help me (plan|decide|choose)|urgent|important)\b/;

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// a message that asks to change something (Phase 4 adds these intents)
const WRITE_VERB = /^(please\s+)?(can you\s+|could you\s+)?(add|plan|schedule|create|make|put|remind|set|book|write|note|save|delete|remove|tick|mark|move|change|edit|rename)\b/;
// a change word anywhere ("hey todo, add rice", "…for task addition")
const WRITE_ANY = /\b(add|adding|addition|create|creating|make|remind|delete|deleting|remove|tick|mark|edit|change|rename|move|save|book)\b/;
const isWrite = (t) => WRITE_VERB.test(t) || WRITE_ANY.test(t);

// asking what Todo-kun can do ("can I command you to add…?", "are you connected for adding?")
const ABILITY_ASK = /\b(connected|able to|command (you|u)|can (you|u|i)|could (you|u)|will (you|u)|are (you|u)|do (you|u))\b/;
const ABILITY_TEXT = "Yes! I can add tasks, plans and memos for you. I'll show you what I'm about to add and you click Add, and each one gets an Undo too. Try \u201cadd buy rice tomorrow at 9pm\u201d, \u201cplan gym 5-6pm today\u201d or \u201cmemo: call mom\u201d. I can't tick, edit or delete things yet.";
// only words about abilities, no actual thing to add ("can you add tasks now?")
const GENERIC_WORDS = new Set("can could will would are do you u i me my to add adding addition create creating make task tasks plan plans planner memo memos note notes todo to-do list lists things stuff something anything now yet already in on for this the a an and or project app connected able command ask tell use with of is it be also too please hey kun todo-kun".split(" "));
const onlyAbilityWords = (t) => t.replace(/[^a-z\- ]/g, " ").split(/\s+/).filter(Boolean).every((w) => GENERIC_WORDS.has(w));

function dayName(key, todayKey) {
    if (key === todayKey) return "today";
    if (key === shiftKey(todayKey, 1)) return "tomorrow";
    if (key === shiftKey(todayKey, -1)) return "yesterday";
    const [, m, d] = key.split("-").map(Number);
    return `${WEEKDAY_NAMES[weekdayOf(key)]}, ${MONTH_NAMES[m - 1]} ${d}`;
}
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const span = (p) => `${timeLabel(p.start)}–${timeLabel(p.end)}`;
const bullets = (lines) => lines.map((l) => `• ${l}`).join("\n");
const listNames = (items, max = 5) => {
    const names = items.slice(0, max).map((t) => t.title);
    return items.length > max ? `${names.join(", ")} and ${items.length - max} more` : names.join(", ");
};
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const SORRY = "I couldn't read that part of your notebook just now. Please try again in a moment.";

const intents = [
    {
        // "can you add tasks?", "are you connected for memo addition?": a clear, free answer
        id: "ability",
        match: (t) => ABILITY_ASK.test(t) && WRITE_ANY.test(t) && !HOW_TO_DO.test(t) && onlyAbilityWords(t),
        async run() {
            return ABILITY_TEXT;
        },
    },
    {
        // "what categories are there?", "list the categories" (free)
        id: "categories",
        match: (t) => /\bcategor(?:y|ies)\b/.test(t) && !WRITE_VERB.test(t) &&
            /\b(what|which|list|show|available|options?|there|can|have|exist)\b/.test(t),
        async run() {
            const names = categoryList.map((c) => c.charAt(0).toUpperCase() + c.slice(1));
            return `Tasks and plans can use these categories:\n${names.map((n) => `• ${n}`).join("\n")}\nIf you don't pick one, it goes under Others.`;
        },
    },
    {
        // free answers from the app-help notes (the same notes Claude uses)
        id: "app_help",
        match: (t) => HOW_TO.test(t) && !WRITE_VERB.test(t) && Boolean(helpTopicOf(t)) && !ABILITY_ASK.test(t) &&
            (/\bhow (do|can|should) i\b/.test(t) || !/\b(my|i have|i've|today|tomorrow|left)\b/.test(t)),
        async run({ text }) {
            const { notes } = appHelp(helpTopicOf(text));
            return notes ? notes.join("\n") : null;
        },
    },
    {
        id: "plan_at_time",
        usesTime: true,
        match: (t) => !isWrite(t) &&
            /\b(what'?s|what is|what do i have|what am i doing|anything|am i free|is there anything)\b/.test(t) &&
            /\b(at|around)\s+\d|\b\d{1,2}(:\d{2})?\s*(am|pm)\b|\bnoon\b/.test(t),
        async run({ when, day, runTool }) {
            const date = when.dateKey ?? day.todayKey;
            const res = await runTool("get_day_plan", { date });
            if (!res.ok) return SORRY;
            const t = toMinutes(when.start);
            const label = `${timeLabel(when.start)} ${dayName(date, day.todayKey)}`;
            const hits = res.data.plans.filter((p) => toMinutes(p.start) <= t && t < toMinutes(p.end));
            if (hits.length) return `At ${label}: ${hits.map((p) => `${p.title} (${span(p)})`).join(", ")}.`;
            const next = res.data.plans.find((p) => toMinutes(p.start) > t);
            return `Nothing on your plan at ${label}.` + (next ? ` Next up: ${next.title} at ${timeLabel(next.start)}.` : "");
        },
    },
    {
        id: "left_today",
        match: (t) => !ADVICE.test(t) && !isWrite(t) &&
            /\b(what'?s|what is) (left|next)\b|\bwhat do i (still )?(have|need to do)( left| to do)?\b|\bremaining\b|\b(have|tasks?|plans?) left\b|\bleft (for )?today\b|\bstill (have|to do|left)\b|\bnext (plan|up)\b|\bwhat'?s on (for )?today\b/.test(t),
        async run({ day, runTool }) {
            const [plan, tasks] = await Promise.all([
                runTool("get_day_plan", { date: day.todayKey }),
                runTool("list_tasks", { status: "pending" }),
            ]);
            if (!plan.ok || !tasks.ok) return SORRY;
            const now = toMinutes(day.nowTime);
            const ahead = plan.data.plans.filter((p) => !p.done && toMinutes(p.end) > now);
            const pending = tasks.data.tasks;
            if (!ahead.length && !pending.length) return "You're all clear for today. Nice work!";
            const parts = [];
            parts.push(ahead.length
                ? `Still ahead today:\n${bullets(ahead.map((p) => `${timeLabel(p.start)} ${p.title}`))}`
                : "No plans left today.");
            if (pending.length) {
                parts.push(`${plural(tasks.data.total, "To-Do task")} still open: ${listNames(pending)}.`);
            }
            return parts.join("\n");
        },
    },
    {
        id: "plan_day",
        match: (t) => !ADVICE.test(t) && !isWrite(t) &&
            /\b(plans?|schedule|agenda|planner|day look)\b/.test(t) &&
            /\b(what|what'?s|show|see|my|any|check|how|tell)\b/.test(t),
        async run({ when, day, runTool }) {
            const date = when.dateKey ?? day.todayKey;
            const res = await runTool("get_day_plan", { date });
            if (!res.ok) return SORRY;
            const { plans, dayStatus } = res.data;
            const name = dayName(date, day.todayKey);
            if (!plans.length) return `Nothing on your plan ${name} yet.`;
            const done = plans.filter((p) => p.done).length;
            const head = `${capital(name)} you have ${plural(plans.length, "plan")}` +
                (done ? ` (${done} done)` : "") + (dayStatus === "completed" ? ", and the day is marked done" : "") + ":";
            return `${head}\n${bullets(plans.map((p) => `${span(p)} ${p.title}${p.done ? " ✓" : ""}`))}`;
        },
    },
    {
        id: "last_active_day",
        match: (t) => !isWrite(t) &&
            /\bwhat did i (miss|do|finish|get done)\b|\blast active day\b|\bhow did yesterday go\b|\byesterday'?s tasks\b|\bmissed\b/.test(t),
        async run({ day, runTool }) {
            const res = await runTool("get_last_active_day", {});
            if (!res.ok) return SORRY;
            const { day: key, tasks } = res.data;
            if (!tasks.length) return "Nothing to review from your last active day.";
            const done = tasks.filter((t) => t.status === "completed");
            const missed = tasks.filter((t) => t.status === "failed");
            const name = key ? dayName(key, day.todayKey) : "your last active day";
            const lines = [`${capital(name)}: ${done.length} done, ${missed.length} missed.`];
            if (missed.length) lines.push(`Missed: ${listNames(missed)}.`);
            if (missed.length) lines.push("You can bring them back from Review Last Active Day.");
            return lines.join("\n");
        },
    },
    {
        id: "tasks",
        // a question or a "show me" about tasks, not a sentence that mentions one
        match: (t) => !ADVICE.test(t) && !isWrite(t) && /\b(tasks?|to-?dos?|to do list)\b/.test(t) &&
            (/\?\s*$/.test(t) || /\b(what|which|show|list|any|how many|do i have|my|left|pending|open|done|missed)\b/.test(t)) &&
            !/\b(because|there is no|there's no|isn't|is not|just a)\b/.test(t),
        async run({ text, runTool }) {
            const status = /\b(done|completed?|finished)\b/.test(text) ? "completed"
                : /\b(failed|missed|overdue)\b/.test(text) ? "failed"
                    : "pending";
            const res = await runTool("list_tasks", { status });
            if (!res.ok) return SORRY;
            const { tasks, total } = res.data;
            const word = { pending: "open", completed: "done", failed: "missed" }[status];
            if (!total) return status === "pending" ? "No open To-Do tasks. All clear!" : `No ${word} tasks right now.`;
            const shown = tasks.slice(0, 8);
            const more = total > shown.length ? `\n…and ${total - shown.length} more.` : "";
            return `You have ${plural(total, `${word} task`)}:\n${bullets(shown.map((t) => t.title))}${more}`;
        },
    },
    {
        id: "streak",
        match: (t) => /\bstreak\b/.test(t),
        async run({ runTool }) {
            const res = await runTool("get_stats", {});
            if (!res.ok) return SORRY;
            const { dailyStreak, longestStreak } = res.data;
            if (!dailyStreak) return `No streak right now. Finish a day's plan to start one. Your longest is ${plural(longestStreak, "day")}.`;
            const tie = dailyStreak + 1 === longestStreak ? " One more day ties your record!" : "";
            const beat = dailyStreak === longestStreak ? " That's your best yet!" : "";
            return `You're on a ${dailyStreak}-day streak. Your longest is ${plural(longestStreak, "day")}.${tie || beat}`;
        },
    },
    {
        id: "stats",
        match: (t) => /\b(stats|statistics|how am i doing|my progress|how productive|how was my (week|day))\b/.test(t),
        async run({ runTool }) {
            const res = await runTool("get_stats", {});
            if (!res.ok) return SORRY;
            const s = res.data;
            return [
                "Here's how you're doing:",
                bullets([
                    `${plural(s.tasksCompletedToday, "task")} done today`,
                    `${plural(s.tasksMissedYesterday, "task")} missed yesterday`,
                    `Streak: ${plural(s.dailyStreak, "day")} (longest ${s.longestStreak})`,
                    `${s.totalTasksCompleted} tasks done in total, ${plural(s.daysCompleted, "day")} completed`,
                ]),
                "The Stats page has the weekly charts.",
            ].join("\n");
        },
    },
    {
        id: "memos",
        match: (t) => !ADVICE.test(t) && !isWrite(t) && /\b(memos?|notes?)\b/.test(t),
        async run({ text, runTool }) {
            const found = text.match(/\b(?:about|for|with|containing|called|named|mention(?:s|ing)?)\s+["'“]?([^"'”?]{2,40})/);
            const search = found ? found[1].trim() : undefined;
            const res = await runTool("list_memos", search ? { search } : {});
            if (!res.ok) return SORRY;
            const { memos, total } = res.data;
            if (!total) return search ? `No memos mention "${search}".` : "You don't have any memos yet.";
            const lines = memos.slice(0, 6).map((m) => {
                const title = m.title || "Untitled";
                if (m.kind === "list" && m.items) {
                    return `${title} (list, ${m.items.filter((i) => i.done).length}/${m.items.length} ticked)`;
                }
                return m.text ? `${title}: ${m.text.slice(0, 60)}${m.text.length > 60 ? "…" : ""}` : title;
            });
            const head = search ? `${plural(total, "memo")} ${total === 1 ? "mentions" : "mention"} "${search}":` : `You have ${plural(total, "memo")}:`;
            const more = total > lines.length ? `\n…and ${total - lines.length} more on the Memo Board.` : "";
            return `${head}\n${bullets(lines)}${more}`;
        },
    },
];

const HELP_TEXT = [
    "Hi! I'm Todo-kun, your AI helper. Try asking:",
    bullets([
        "What's left today?",
        "What's on my plan tomorrow?",
        "What do I have at 5pm?",
        "What did I miss?",
        "How's my streak?",
        "Show my memos about books",
    ]),
].join("\n");

const isGreetingOrHelp = (t) =>
    (/^(hi|hello|hey|yo|hiya|good (morning|afternoon|evening))\b/.test(t) && t.length < 30) ||
    /\b(help|what can you do|how do you work|what can i ask)\b/.test(t);

module.exports = { intents, isGreetingOrHelp, HELP_TEXT, WRITE_VERB, dayName };
