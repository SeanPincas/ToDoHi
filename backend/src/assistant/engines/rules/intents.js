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
    ["privacy", /\bprivacy\b|\bpersonal (?:data|info\w*)\b|\bmy (?:data|info\w*)\b|\bsell\w* (?:my |our )?(?:data|info\w*)|\b(?:delete|deleting|deletion of) (?:my |the )?(?:account|data)\b|\baccount deletion\b|\bthird[- ]part(?:y|ies)\b|\banthropic\b|\bwho (?:can )?sees?\b|\b(?:saved|stored|store|kept|keep|record\w*|log\w*)\b.*\b(?:chats?|messages?|conversations?)\b|\b(?:chats?|messages?|conversations?)\b.*\b(?:saved|stored|kept|recorded|logged|private)\b/],
    ["terms", /\bterms\b|\bconditions\b|\bt&c\b|\btos\b|\bacceptable use\b|\bliabilit\w*|\bsuspend\w*|\bterminat\w*|\bwho owns\b/],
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
/** "Tue, Dec 15, 2026": the day spelled out, so an answer is never vague about which day */
function fullDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return `${WEEKDAY_NAMES[weekdayOf(key)]}, ${MONTH_NAMES[m - 1]} ${d}, ${y}`;
}
/** a day other than today in the question ("tomorrow", "friday", "dec 20", "last week") */
const OTHER_DAY = /\b(tomorrow|tmrw|tonight's|next|last week|this week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2})\b/;
const span = (p) => `${timeLabel(p.start)}–${timeLabel(p.end)}`;
const bullets = (lines) => lines.map((l) => `• ${l}`).join("\n");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const SORRY = "I couldn't read that part of your notebook just now. Please try again in a moment.";

/**
 * A task the message names: a quoted title, or a title whose words are all in
 * the message ("water plants" finds "Water the plants"). The longest match wins.
 * -> the task (from list_tasks) | null
 */
const SMALL_WORDS = new Set(["the", "a", "an", "my", "to", "of", "and", "for", "on", "in", "at", "with"]);
const wordsOf = (t) => t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w && !SMALL_WORDS.has(w));
async function namedTask(text, runTool) {
    const res = await runTool("list_tasks", {});
    if (!res.ok) return null;
    const tasks = res.data.tasks || [];
    const quoted = text.match(/["“]([^"“”]+)["”]/);
    if (quoted) {
        const q = quoted[1].trim().toLowerCase();
        const hit = tasks.find((t) => t.title.toLowerCase() === q) || tasks.find((t) => t.title.toLowerCase().includes(q));
        if (hit) return hit;
    }
    const said = new Set(wordsOf(text));
    const hits = tasks.filter((t) => {
        const w = wordsOf(t.title);
        return w.length && w.every((x) => said.has(x) || said.has(x.replace(/s$/, "")) || said.has(`${x}s`));
    });
    if (hits.length) return hits.sort((a, b) => wordsOf(b.title).length - wordsOf(a.title).length)[0];
    // fallback: a word of the question that only ONE task has ("resume" -> "Update my resume")
    const QUESTION_WORDS = new Set(["is", "are", "what", "about", "task", "tasks", "done", "yet", "today", "did", "i", "finish", "finished", "completed", "complete", "open", "still", "pending", "it", "how", "status", "check", "has", "been", "was", "me", "show", "this", "that"]);
    const keys = [...said].filter((w) => w.length > 2 && !QUESTION_WORDS.has(w));
    const partial = tasks.filter((t) => wordsOf(t.title).some((w) =>
        keys.includes(w) || keys.includes(w.replace(/s$/, "")) || keys.some((k) => k.length >= 3 && w.startsWith(k))));
    return partial.length === 1 ? partial[0] : null;
}

/** one task's status, in a sentence: done / still open (and when it's due) / missed */
function describeTask(task, day) {
    const name = `"${task.title}"`;
    if (task.status === "completed") return `Yes, ${name} is done for today. ✓`;
    if (task.status === "failed") return `${name} was missed. You can bring it back from Review Last Active Day.`;
    // a task made from a plan: say when that plan is, relative to now
    if (task.plan?.start && task.plan?.end) {
        const now = toMinutes(day.nowTime);
        const s = toMinutes(task.plan.start);
        const e = toMinutes(task.plan.end);
        const span = `${timeLabel(task.plan.start)}–${timeLabel(task.plan.end)}`;
        const onDay = task.plan.date && task.plan.date !== day.todayKey ? dayName(task.plan.date, day.todayKey) : "today";
        const left = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);
        const when = onDay !== "today" ? `planned ${onDay}, ${span}`
            : now < s ? `planned ${span} today, starts in ${left(s - now)}`
                : now < e ? `on now (${span}), ${left(e - now)} left`
                    : `its plan time (${span}) has passed; still due today`;
        return `Not yet: ${name} is still open: ${when}.`;
    }
    // every task ends at the day's reset: "no deadline" still means due today
    const reset = timeLabel(`${String(day.resetHour ?? 0).padStart(2, "0")}:00`);
    let due = `due today (by the ${reset} reset)`;
    if (!task.deadline || task.deadline === "end of today") due = `due today (by the ${reset} reset)`;
    else if (task.deadline) {
        const [date, time] = String(task.deadline).split(" ");
        const when = date === day.todayKey ? "today" : dayName(date, day.todayKey);
        due = `due ${when}${time ? ` at ${timeLabel(time)}` : ""}`;
    }
    return `Not yet: ${name} is still open, ${due}.`;
}

/** what to search for: a quoted phrase, else the words after "word", "named", "for"… */
function searchTerm(text) {
    const quoted = text.match(/["“']([^"“”']{1,60})["”']/);
    if (quoted) return quoted[1].trim();
    const m = text.match(/\b(?:the words?|named|called|titled|containing|contains|about|with|for)\s+(.+?)[\s?.!]*$/);
    if (!m) return null;
    let term = m[1];
    // "the word online" -> "online" (strip every leading small word)
    while (/^(?:a|an|the|word|words|named|called|titled)\s+/i.test(term)) term = term.replace(/^(?:a|an|the|word|words|named|called|titled)\s+/i, "");
    term = term.replace(/\s+(?:in it|in them|please|pls)$/i, "").trim();
    return term && term.length <= 60 && !/^(tasks?|plans?|memos?|notes?|anything|something)$/.test(term) ? term : null;
}

/** a task's status in a few words, for lists: "open, due today at 7:10 PM" */
function taskState(task, day) {
    if (task.status === "completed") return "done";
    if (task.status === "failed") return "missed";
    if (task.plan?.start) return `open, planned ${timeLabel(task.plan.start)}–${timeLabel(task.plan.end)}`;
    if (!task.deadline || task.deadline === "end of today") return "open, due today";
    const [date, time] = String(task.deadline).split(" ");
    return `open, due ${date === day.todayKey ? "today" : dayName(date, day.todayKey)}${time ? ` at ${timeLabel(time)}` : ""}`;
}

// "which task should I do first?", "what should I do now?": ONE task, the closest in time
const { formatRange } = require("../../timeFormat.js");

// (formatRange: "8–9:30 PM")
const DO_FIRST = /\b(which|what)\b[^?]*\b(do|start|work on|tackle|focus on|begin)\b[^?]*\b(first|next|now)\b|\bwhat'?s my (first|top) (task|priority)\b|\bwhere (do|should) i (start|begin)\b/;

/** the open task to do first: one whose plan is on now, else the nearest time ahead, else the app's first */
function firstTask(tasks, day) {
    const now = toMinutes(day.nowTime);
    const today = (t) => !t.plan?.date || t.plan.date === day.todayKey;
    const onNow = tasks.find((t) => t.plan?.start && today(t) && toMinutes(t.plan.start) <= now && now < toMinutes(t.plan.end));
    if (onNow) return { task: onNow, why: `its plan is on now (${formatRange(onNow.plan.start, onNow.plan.end)}), ${toMinutes(onNow.plan.end) - now >= 60 ? `${Math.floor((toMinutes(onNow.plan.end) - now) / 60)}h ${(toMinutes(onNow.plan.end) - now) % 60}m` : `${toMinutes(onNow.plan.end) - now}m`} left` };
    // the next time each task has today: its plan start, or its due time
    const ahead = tasks.map((t) => {
        if (t.plan?.start && today(t) && toMinutes(t.plan.start) > now) return { task: t, at: toMinutes(t.plan.start), why: `its plan starts at ${timeLabel(t.plan.start)}` };
        const [date, time] = String(t.deadline || "").split(" ");
        if (date === day.todayKey && time && toMinutes(time) > now) return { task: t, at: toMinutes(time), why: `it's due today at ${timeLabel(time)}` };
        return null;
    }).filter(Boolean).sort((x, y) => x.at - y.at);
    if (ahead.length) return ahead[0];
    return { task: tasks[0], why: "it's next in your list, due today" };
}

const intents = [
    {
        id: "do_first",
        match: (t) => !isWrite(t) && DO_FIRST.test(t) && !/\b(memos?|notes?)\b/.test(t),
        async run({ day, runTool }) {
            const res = await runTool("list_tasks", { status: "pending" });
            if (!res.ok) return SORRY;
            if (!res.data.tasks.length) return "No open tasks right now. All clear!";
            const { task, why } = firstTask(res.data.tasks, day);
            return `Start with "${task.title}": ${why}.`;
        },
    },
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
            !["privacy", "terms"].includes(helpTopicOf(t)) && // those: the "legal" intent, shorter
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
                const shown = pending.slice(0, 8);
                const more = tasks.data.total > shown.length ? `\n…and ${tasks.data.total - shown.length} more.` : "";
                parts.push(`${plural(tasks.data.total, "To-Do task")} still open:\n${bullets(shown.map((t) => t.title))}${more}`);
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
            (/\bwhat did i (miss|do|finish|get done)\b|\blast active day\b|\bhow did yesterday go\b|\byesterday'?s tasks\b|\bmissed\b/.test(t) ||
                (/\byesterday\b/.test(t) && /\b(tasks?|to-?dos?|done|finished|completed?|missed|did)\b/.test(t))),
        async run({ day, runTool }) {
            const res = await runTool("get_last_active_day", {});
            if (!res.ok) return SORRY;
            const { day: key, tasks } = res.data;
            if (!tasks.length) return "Nothing to review from your last active day.";
            const done = tasks.filter((t) => t.status === "completed");
            const missed = tasks.filter((t) => t.status === "failed");
            // the real date: the last active day isn't always yesterday
            const name = key ? `${capital(dayName(key, day.todayKey))}${dayName(key, day.todayKey).includes(",") ? "" : ` (${fullDate(key)})`}` : "Your last active day";
            const lines = [`${name}: ${done.length} done, ${missed.length} missed.`];
            // bullets, one task per line (8 at most, then "…and N more")
            const list = (items) => `${bullets(items.slice(0, 8).map((t) => t.title))}${items.length > 8 ? `\n…and ${items.length - 8} more.` : ""}`;
            if (done.length) lines.push(`Done:\n${list(done)}`);
            if (missed.length) lines.push(`Missed:\n${list(missed)}`);
            if (missed.length) lines.push("You can bring them back from Review Last Active Day.");
            return lines.join("\n");
        },
    },
    {
        // privacy / terms questions ("do you sell my data?", "can I delete my
        // account?", "what are the terms?"): the summaries, free
        id: "legal",
        // ("how do I delete my account?" is a question, not a request to delete)
        match: (t) => (!isWrite(t) || /^(?:how|can|could|do|does|is|will|what|where)\b/.test(t)) && ["privacy", "terms"].includes(helpTopicOf(t)) &&
            (/\?\s*$/.test(t) || /^(?:what|how|can|do|does|is|are|will|who|where|tell|show|explain)\b/.test(t) || /\b(privacy policy|terms)\b/.test(t)),
        async run({ text }) {
            const topic = helpTopicOf(text);
            const { notes } = appHelp(topic);
            if (!notes) return null;
            // the most relevant lines first: those sharing words with the question
            // word stems (first 4 letters): "sell" finds "sells", "delete" finds "deleted"
            const stem = (w) => w.slice(0, 4);
            const said = new Set(text.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !["what", "your", "does", "with", "about", "from", "this", "that", "have"].includes(w)).map(stem));
            const score = (n) => new Set(n.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3).map(stem).filter((w) => said.has(w))).size;
            // about the AI (Anthropic, Claude, Todo-kun): the Todo-kun line first
            const aboutAi = /\b(anthropic|claude|ai|todo-?kun|chat|assistant|helper)\b/.test(text);
            const boost = (n) => (aboutAi && /Todo-kun/.test(n) ? 10 : 0);
            const picked = notes.slice(1).map((n, i) => ({ n, i, s: score(n) + boost(n) }))
                .sort((a, b) => b.s - a.s || a.i - b.i).slice(0, 3).map((x) => x.n); // best match first
            return `${topic === "privacy" ? "From ToDoHi's Privacy Policy" : "From ToDoHi's Terms and Conditions"}:\n${bullets(picked)}\n${notes[0]}`;
        },
    },
    {
        // "search tasks for online", "any task named birthday?", "find memos about rice":
        // every match, in tasks / memos / today's plans (or only the kind named)
        id: "search",
        match: (t) => !isWrite(t) &&
            (/^(?:can you\s+|could you\s+|please\s+)?(?:search|find|look for|look up|lookup)\b/.test(t) ||
                /\b(?:any|are there|is there|do i have)\b.*\b(?:tasks?|plans?|memos?|notes?)\b.*\b(?:named|called|titled|with the word|containing|about)\b/.test(t) ||
                /\bwith the words?\b/.test(t)),
        async run({ text, day, runTool }) {
            const term = searchTerm(text);
            if (!term) return "What should I search for? For example: search tasks for \"online\".";
            const q = term.toLowerCase();
            const only = /\btasks?\b/.test(text) ? "task" : /\b(memos?|notes?)\b/.test(text) ? "memo" : /\bplans?\b/.test(text) ? "plan" : null;
            const has = (s) => String(s || "").toLowerCase().includes(q);
            const sections = [];
            let count = 0;
            if (!only || only === "task") {
                const res = await runTool("list_tasks", {});
                const hits = res.ok ? res.data.tasks.filter((t) => has(t.title)) : [];
                count += hits.length;
                if (hits.length) sections.push(`Tasks:\n${bullets(hits.slice(0, 8).map((t) => `${t.title} (${taskState(t, day)})`))}`);
            }
            if (!only || only === "memo") {
                const res = await runTool("list_memos", { search: q });
                const hits = res.ok ? res.data.memos : [];
                count += hits.length;
                if (hits.length) sections.push(`Memos:\n${bullets(hits.slice(0, 8).map((m) => `${m.title}${m.kind === "list" ? " (checklist)" : ""}`))}`);
            }
            if (!only || only === "plan") {
                const res = await runTool("get_day_plan", { date: day.todayKey });
                const hits = res.ok ? res.data.plans.filter((p) => has(p.title)) : [];
                count += hits.length;
                if (hits.length) sections.push(`Today's plans:\n${bullets(hits.slice(0, 8).map((p) => `${p.title} (${span(p)})`))}`);
            }
            const where = only ? `${only}s` : "tasks, memos or today's plans";
            if (!count) return `Nothing in your ${only === "plan" ? "today's plans" : where} matches "${term}".`;
            return `${count === 1 ? "1 match" : `${count} matches`} for "${term}":\n${sections.join("\n")}`;
        },
    },
    {
        // "show me Caldereta Recipe", "what does my grocery memo say?", "open the workout memo"
        id: "memo_detail",
        match: (t) => !isWrite(t) &&
            (/\b(?:show|open|read|see|view|display)\b.*\b(?:memo|note|description|recipe|list|content)\b/.test(t) ||
                /\bwhat(?:'s| is| does)\b.*\b(?:memo|note)\b.*\b(?:say|says|in it)?/.test(t) ||
                /\b(?:memo|note)\b.*\b(?:says?|description|content|details)\b/.test(t)),
        async run({ text, runTool }) {
            const res = await runTool("list_memos", {});
            if (!res.ok) return null;
            const said = new Set(wordsOf(text));
            const quoted = text.match(/["“]([^"“”]+)["”]/)?.[1]?.toLowerCase();
            const pick = res.data.memos
                .map((m) => ({ m, w: wordsOf(m.title) }))
                .filter(({ m, w }) => (quoted ? m.title.toLowerCase().includes(quoted) : w.length && w.every((x) => said.has(x) || said.has(x.replace(/s$/, "")))))
                .sort((a, b) => b.w.length - a.w.length)[0]?.m;
            if (!pick) return null; // no memo of theirs named: the next intent / Claude
            const full = await runTool("list_memos", { search: pick.title.toLowerCase(), full: true });
            const memo = (full.ok ? full.data.memos.find((m) => m.title === pick.title) : null) || pick;
            if (memo.kind === "list") {
                const items = memo.items || [];
                return `"${memo.title}" (checklist):\n${items.length ? items.map((i) => `${i.done ? "✓" : "•"} ${i.text}`).join("\n") : "No items yet."}`;
            }
            return `"${memo.title}":\n${memo.text || "(no text, just its title)"}`;
        },
    },
    {
        // "what about dinner with fam?", "is gym done?", "did i finish the laundry?":
        // ONE task, named without the word "task". Not one of theirs: run gives
        // null and the message goes on to the next intent (or Claude).
        id: "one_task",
        match: (t) => !isWrite(t) && !ADVICE.test(t) &&
            /^(?:and\s+|so\s+|ok\s+)?(?:what about|how about|is|did i|have i|has|status of|check)\b/.test(t) &&
            !/\b(plan|plans|planner|memo|memos|streak|stats?|today|tomorrow|yesterday|week)\b\s*\??$/.test(t),
        async run({ text, day, runTool }) {
            const one = await namedTask(text, runTool);
            return one ? describeTask(one, day) : null;
        },
    },
    {
        id: "tasks",
        // a question or a "show me" about tasks, not a sentence that mentions one
        match: (t) => !ADVICE.test(t) && !isWrite(t) && /\b(tasks?|to-?dos?|to do list)\b/.test(t) &&
            (/\?\s*$/.test(t) || /\b(what|which|show|list|any|how many|do i have|my|left|pending|open|done|missed)\b/.test(t)) &&
            !/\b(because|there is no|there's no|isn't|is not|just a)\b/.test(t) &&
            // today's list only: yesterday goes to the last active day, other days to Claude
            !/\byesterday\b/.test(t) && !OTHER_DAY.test(t),
        async run({ text, day, runTool }) {
            // one task named ("is my task "Bedtime" done?", "what about water plants task?"): just that one
            const one = await namedTask(text, runTool);
            if (one) return describeTask(one, day);
            const status = /\b(done|completed?|finished)\b/.test(text) ? "completed"
                : /\b(failed|missed|overdue)\b/.test(text) ? "failed"
                    : "pending";
            const res = await runTool("list_tasks", { status });
            if (!res.ok) return SORRY;
            const { tasks, total } = res.data;
            const word = { pending: "open", completed: "done", failed: "missed" }[status];
            const when = `Today (${fullDate(day.todayKey)})`;
            if (!total) return status === "pending" ? `${when}: no open To-Do tasks. All clear!` : `${when}: no ${word} tasks yet.`;
            const shown = tasks.slice(0, 8);
            const more = total > shown.length ? `\n…and ${total - shown.length} more.` : "";
            return `${when}, you have ${plural(total, `${word} task`)}:\n${bullets(shown.map((t) => t.title))}${more}`;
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

const THANKS = /^(?:(?:ok(?:ay)?|great|nice|cool|perfect|awesome|got it|alright|sweet)[\s,!.]*)?(?:thanks*|thank\s+you+|thx+|ty+|tysm+|salamat(?:\s+po)?|ok(?:ay)?|great|nice|cool|perfect|awesome|got it|alright|sweet)(?:\s+(?:so much|a lot|todo-?kun|po))?[\s!.:)d]*$/i;
const THANKS_REPLIES = [
    "You're welcome!",
    "Anytime! Anything else to add?",
    "Glad to help!",
    "No problem! What's next?",
    "You're welcome. Your notebook's all set.",
];
/** a thank-you or "ok": answered for free, with no AI call */
const thanksReply = (t) => (THANKS.test(t.trim()) ? THANKS_REPLIES[Math.floor(Math.random() * THANKS_REPLIES.length)] : null);

const isGreetingOrHelp = (t) =>
    (/^(hi|hello|hey|yo|hiya|good (morning|afternoon|evening))\b/.test(t) && t.length < 30) ||
    /\b(help|what can you do|how do you work|what can i ask)\b/.test(t);

module.exports = { intents, isGreetingOrHelp, HELP_TEXT, WRITE_VERB, dayName, thanksReply };
