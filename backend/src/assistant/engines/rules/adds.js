// Add intents for the rules engine (Phase 4): simple "add …", "plan …",
// "memo: …" messages handled free, with no AI call. Anything richer (a colour,
// a category, several items, quoted titles) is left to Claude, which has the
// same tools.
//
// matchAdd(text, original, when, day) -> null | { run(prepare) -> { reply, proposal? } }
// Nothing is saved here: each addition is PREPARED and shown on a confirm card;
// the person's click saves it (POST /api/assistant/confirm).

const { timeLabel, fromMinutes, toMinutes, shiftKey } = require("./when.js");
const { dayName } = require("./intents.js");

const LEAD = String.raw`^(?:please\s+|hey\s+)?(?:todo[-\s]?kun[,!:]?\s+)?(?:can you\s+|could you\s+)?`;
// "add …", "create a task …", "create a task for me …", "make me a task to …",
// "give me a task: …", "new task …", "put … on my list"; the naming words
// ("and name it", "called") are part of the lead, so the rest is the title
const TASK_NAMING = String.raw`(?:\s+(?:for me|for myself))?(?:\s+(?:(?:and\s+)?(?:name|call|title)\s+it|called|named|titled|to|that says|saying|about))?\s*:?`;
const ADD_TASK = new RegExp(`${LEAD}(?:(?:create|make|give|set up|write|put|jot down|add)(?:\\s+me)?\\s+(?:a\\s+|an\\s+|another\\s+)?(?:new\\s+)?(?:task|to-?do)${TASK_NAMING}|new task:?|remind me to|to-?do:|add)\\s+(.+)$`, "i");
// "plan …", "schedule …", "create a plan …", "add a plan for me called …",
// "make me a daily plan to …", "put … in my planner", "block out time for …"
const ADD_PLAN = new RegExp(`${LEAD}(?:(?:create|make|give|set up|add|put|write|schedule)(?:\\s+me)?\\s+(?:a\\s+|an\\s+|another\\s+)?(?:new\\s+)?(?:daily\\s+)?(?:plan|planner\\s+block|block|time\\s+block)${TASK_NAMING}|plan(?:\\s+for\\s+me)?|schedule|block(?: out)?(?:\\s+time\\s+for)?)\\s+(.+)$`, "i");
const ADD_BOTH = new RegExp(`${LEAD}add and plan\\s+(.+)$`, "i");
const ADD_MEMO = new RegExp(`${LEAD}(?:(?:make|write|create|add|save)\\s+(?:a\\s+)?(?:new\\s+)?(?:memo|note)(?:\\s+(?:that says|saying|about|:))?|memo|note)\\s*[:\\-–]?\\s+(.+)$`, "i");

/** a memo request that describes its parts: leave it to Claude */
const MEMO_DETAILS = /\b(title|titled|heading|description|describe|called|named|content|body|text|items?|list|checklist|bullets?|please|entry|with)\b|\.\.\.|…|:.*:/i;

/** leave these to Claude: colours, categories, several things, quoted titles */
const COMPLEX = /\b(colou?r|category|categories|and also|as well)\b|["“”]|,|\band\b/i;

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function cut(text, part) {
    if (!part) return text;
    const at = text.toLowerCase().indexOf(part.toLowerCase());
    return at < 0 ? text : `${text.slice(0, at)} ${text.slice(at + part.length)}`;
}

/** "a task to buy rice tomorrow at 9pm to my list" -> "Buy rice" */
const CHATTER = /(?:\s+(?:for\s+me|please+|pl[sz]+|thanks*|thank\s+you+|thanx+|thx+|ty+|tysm+|lo+l+|ha(?:ha)+h*|he(?:he)+h*|ok(?:ay)?|po|:\)|:d))+[\s!.]*$/i;

/**
 * "groceries: eggs, milk, and rice" -> { title: "groceries", items: ["eggs", "milk", "rice"] }
 * Commas split the items, and "and" before the last one is dropped. "or" never
 * splits: "eggs or milk" stays one item. Needs a comma (one item, or "mac and
 * cheese" alone, is not a list). Anything trickier goes to Claude.
 */
function checklistFrom(body) {
    const m = body.match(/^([^:]{1,40}?)\s*:\s*(.+)$/);
    if (!m || !m[2].includes(",")) return null;
    const title = m[1].trim();
    if (!title || /["“”]/.test(body) || /\b(title|titled|description|called|named)\b/i.test(body)) return null;
    const items = m[2]
        .replace(/[.!]+$/, "")
        .split(/\s*,\s*/)
        .map((t, i, all) => (i === all.length - 1 ? t.replace(/^(?:and|&)\s+/i, "") : t).trim())
        .filter(Boolean);
    // "eggs, milk and rice": the last part without a serial comma
    const last = items[items.length - 1];
    const split = last && last.match(/^(.+?)\s+(?:and|&)\s+(.+)$/i);
    if (split && items.length >= 2) items.splice(items.length - 1, 1, split[1], split[2]);
    if (items.length < 2 || items.some((t) => t.split(/\s+/).length > 8)) return null;
    return { title, items };
}

const KIND = String.raw`(?:a\s+|another\s+)?(?:task|to-?do|plan|memo|note)\b`;
const MULTI_LEAD = new RegExp(`${LEAD}add\\s+(.+)$`, "i");

/**
 * Several things in one message, each as its own simple message:
 * "add task A and task B"            -> ["add task A", "add task B"]
 * "add task A, plan B at 3pm and memo: C" -> ["add task A", "plan B at 3pm", "memo: C"]
 * "add tasks A, B and C"             -> ["add task A", "add task B", "add task C"]
 * A part only splits off where the next one names its kind (or the kind was
 * plural), so "add task buy mac and cheese" stays one task.
 * -> null | string[] (2 or more)
 */
function splitAdds(original) {
    const m = original.trim().match(MULTI_LEAD);
    if (!m) return null;
    const body = m[1].trim();

    // "add tasks A, B and C": every comma / "and" splits
    const plural = body.match(/^(tasks|to-?dos|plans|memos|notes)\s*:?\s+(.+)$/i);
    if (plural) {
        const kind = plural[1].toLowerCase().replace(/s$/, "").replace(/^to-?do$/, "task");
        const parts = plural[2].split(/\s*,\s*(?:and\s+|&\s+)?|\s+(?:and|&)\s+/i).map((p) => p.trim()).filter(Boolean);
        return parts.length >= 2 ? parts.map((p) => asMessage(kind, p)) : null;
    }

    // "add task A and task B": split only before a part that names its kind
    const parts = body.split(new RegExp(String.raw`\s*(?:,\s*(?:and\s+|&\s+)?|\s+(?:and|&)\s+)(?=${KIND})`, "i"));
    if (parts.length < 2) return null;
    const out = [];
    for (const p of parts) {
        const k = p.trim().match(/^(?:a\s+|another\s+)?(task|to-?do|plan|memo|note)\b\s*:?\s*(.+)$/i);
        if (!k) return null; // the first part must name its kind too
        out.push(asMessage(k[1].toLowerCase(), k[2]));
    }
    return out;
}

const asMessage = (kind, rest) =>
    kind === "plan" ? `plan ${rest}` : kind === "memo" || kind === "note" ? `memo: ${rest}` : `add task ${rest}`;

/**
 * The day for a time with no date ("buy rice at 9pm"): today, or tomorrow if
 * that time has already passed. Between midnight and the reset hour, "today"
 * is still yesterday's page, so the clock's date is the day after it.
 */
function dayFor(when, day) {
    if (when.dateKey) return when.dateKey;
    if (!when.start) return day.todayKey;
    const clockDay = Number(day.nowTime.slice(0, 2)) < (day.resetHour || 0) ? shiftKey(day.todayKey, 1) : day.todayKey;
    return toMinutes(when.start) > toMinutes(day.nowTime) ? clockDay : shiftKey(clockDay, 1);
}

/**
 * A time with no day that has already started today ("plan gym 4-7pm" at
 * 5 PM): ask "Today or tomorrow?" on a choice card instead of guessing.
 * Each choice re-sends the message with the day added.
 * -> null | { run } (a choice card)
 */
function askTodayOrTomorrow(src, title, when, day, kind) {
    if (when.dateKey || !when.start) return null;
    const now = toMinutes(day.nowTime);
    // between midnight and the reset hour "today" is still yesterday's page: no question then
    if (Number(day.nowTime.slice(0, 2)) < (day.resetHour || 0)) return null;
    if (toMinutes(when.start) > now) return null;
    const span = when.end ? `${timeLabel(when.start)}–${timeLabel(when.end)}` : timeLabel(when.start);
    const endPassed = kind === "task" || !when.end || toMinutes(when.end) <= now;
    const options = [];
    if (kind === "plan" && when.end && !endPassed) {
        options.push({ label: `Today, ${span}`, description: "It has already started", message: `${src} today` });
    }
    if (kind === "task") {
        const noTime = when.timeText ? src.replace(new RegExp(when.timeText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ").replace(/\s+/g, " ").trim() : src;
        options.push({ label: "Today, no set time", description: "Due by the end of today", message: `${noTime} today` });
    }
    options.push({ label: `Tomorrow, ${span}`, description: kind === "task" ? "Due tomorrow at that time" : "The same time, tomorrow", message: `${src} tomorrow` });
    // "Tomorrow" first: today's time has (partly) gone
    options.sort((a, b) => Number(b.label.startsWith("Tomorrow")) - Number(a.label.startsWith("Tomorrow")));
    options[0].recommended = true;
    const question = `${span} has already ${kind === "plan" && when.end && !endPassed ? "started" : "passed"} today. When is "${title}"?`;
    return { run: async () => ({ reply: question, question, options }) };
}

function titleFrom(rest, when) {
    let t = cut(cut(cut(` ${rest} `, when.dateText), when.timeText), when.endText);
    // "starting", "start time", "begins" left in front of the cut start time
    t = t.replace(/[,\s]+(?:and\s+)?(?:it\s+)?(?:starting|starts?(?:\s+time)?|begins?|beginning)(?:\s+(?:at|from|on))?(?=[,\s]|$)/gi, " ");
    t = t
        .replace(/\s+(?:to|on|in|into)\s+(?:my\s+|the\s+)?(?:to-?do(?:\s+list)?|list|planner|tasks?|memo board)\s+/gi, " ")
        .replace(/^\s*(?:a\s+|new\s+)?(?:task|plan|block)\s+(?:to|called|named|for)?\s*/i, " ")
        .replace(/^\s*to\s+/i, " ")
        .replace(/\s+/g, " ")
        .trim();
    // the title ends at "...", "…" or a sentence break; chit-chat after it is not part of it
    t = t.split(/\s*(?:\.{2,}|…)\s*|[.!?]+\s+/)[0];
    // friendly extras around the title ("please", "thanks", "lol") BEFORE the
    // connectors, so "gym plan at please" loses both
    t = ` ${t} `.replace(/^\s*(?:please|pls|plz|kindly)\s+/i, " ").replace(CHATTER, "").trim();
    // dangling connectors left by the cut-out date / time, and a trailing
    // "plan" / "task" ("a gym plan at 4pm" -> "Gym")
    for (let i = 0; i < 3; i += 1) {
        t = t.replace(/\s+(?:at|on|by|for|from|this|next|till|until|in|deadline(?:\s+is)?|due(?:\s+by)?)$/i, "")
            .replace(/^(?:at|on|by|for|from)\s+/i, "")
            .replace(/\s+(?:plan|task|block|to-?do)$/i, "")
            .replace(/^(?:a|an)\s+/i, "")
            .trim();
    }
    return capital(t.replace(/[.!?,]+$/, "").trim());
}

const whenLabel = (dateKey, start, day) => {
    const name = dayName(dateKey, day.todayKey); // today, tomorrow, or "Fri, Dec 18"
    return start ? `${name} at ${timeLabel(start)}` : name;
};

const QUESTION = /^(what|whats|what's|how|why|when|where|which|who|is|are|am|do|does|did|can|could|should|would|will|any|show|list|tell)\b|\?\s*$/i;

/**
 * A thing plus a day or time, but no "add" / "plan" / "memo" word
 * ("buy rice tomorrow at 9pm", "dentist friday 3pm"), or "add" with a time
 * range: ask what to make of it instead of guessing.
 * -> null | { question, options: [{ label, message }] }
 */
function askAddType(text, original, when, day) {
    const src = original.trim();
    const words = src.split(/\s+/).length;
    if (words < 2 || words > 14 || QUESTION.test(src) || COMPLEX.test(src)) return null;
    // words that point back at the conversation: not a new thing to add
    if (/\b(option|it|that|this|instead|same|again|but|change|make it|end-?time|start-?time)\b/i.test(src)) return null;
    if (!when.dateText && !when.timeText) return null;
    const bare = !ADD_TASK.test(src) && !ADD_PLAN.test(src) && !ADD_MEMO.test(src) && !ADD_BOTH.test(src);
    const explicitTask = /^\s*(?:please\s+)?(?:remind me|add\s+(?:a\s+)?task\b|(?:create|new)\s+(?:a\s+)?task\b)/i.test(src);
    const addWithRange = ADD_TASK.test(src) && Boolean(when.end) && !explicitTask;
    if (!bare && !addWithRange) return null;
    const body = addWithRange ? src.replace(/^.*?\badd\s+/i, "") : src;
    if (!titleFrom(body, when)) return null;
    // a small word left over ("for tomorrow then" -> "Then") is not a title
    if (/^(then|instead|ok|okay|it|that|this|again|same|too|also|please|so)$/i.test(titleFrom(body, when))) return null;
    const hasTime = Boolean(when.start);
    const date = dayFor(when, day);
    const due = when.dateText || hasTime ? `, due ${whenLabel(date, when.start, day)}` : "";
    const end = when.end ?? (hasTime ? fromMinutes(Math.min(toMinutes(when.start) + 60, 23 * 60 + 59)) : null);
    // the best guess: a time range is a plan, anything else a task
    const best = when.end ? "plan" : "task";
    const options = [
        { label: "To-Do task", description: `On your To-Do list${due}`, message: `add task ${body}`, recommended: best === "task" },
    ];
    if (hasTime) {
        options.push({
            label: "Daily Plan",
            description: when.end
                ? `A block in your Daily Planner, ${dayName(date, day.todayKey)} ${timeLabel(when.start)}–${timeLabel(end)}`
                : `A block in your Daily Planner, ${dayName(date, day.todayKey)} from ${timeLabel(when.start)}`,
            message: `plan ${body}`,
            recommended: best === "plan",
        });
    }
    options.push({ label: "Memo", description: "A note on your Memo Board", message: `memo: ${body}` });
    // recommended first, like Claude's question cards
    options.sort((a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)));
    return { question: `Add "${titleFrom(body, when)}" to:`, options };
}

/**
 * A plan with only a start time: check it isn't in the past, then ask when it
 * ends, in words (no card). The answer comes back through clarify "end-time".
 */
async function askEnd(prepare, draft, day) {
    const probeEnd = fromMinutes(Math.min(toMinutes(draft.start) + 1, 23 * 60 + 59));
    const probe = await prepare("add_plan", { title: draft.title, date: draft.date, start: draft.start, end: probeEnd });
    if (probe.past) return { reply: probe.error };
    return {
        reply: `Plan "${draft.title}" for ${whenLabel(draft.date, draft.start, day)}. What time will it end?`,
        askEnd: draft,
    };
}

/**
 * A plan past midnight ("11pm to 1am"): the planner works one day at a time,
 * so it becomes two plans, the same times on two dates:
 * today 11:00 PM–11:59 PM and tomorrow 12:00 AM–1:00 AM.
 * A clash in either half shows the clash card; each choice keeps the other half.
 */
async function planOvernight(prepare, { title, date, start, end }, day) {
    const next = shiftKey(date, 1);
    const first = await prepare("add_plan", { title, date, start, end: "23:59" });
    const second = await prepare("add_plan", { title, date: next, start: "00:00", end });
    if (first.past) return { reply: first.error };
    const split = `"${title}" goes past midnight, so it's split in two: ${whenLabel(date, start, day)}–11:59 PM and ${whenLabel(next, "00:00", day)}–${timeLabel(end)}. Same times, only the date changes.`;
    for (const [clash, other] of [[first, second], [second, first]]) {
        if (!clash.ok && clash.error === "conflict") {
            const options = clash.data.options.map((o) =>
                o.proposal && other.ok ? { ...o, proposal: { items: [...o.proposal.items, other.item] } } : o);
            return { reply: `${split} ${clash.data.question}`, question: clash.data.question, options };
        }
    }
    if (!first.ok || !second.ok) return { reply: `I couldn't plan that: ${first.error || second.error}` };
    return { reply: `${split} Add both?`, proposal: { items: [first.item, second.item] } };
}

const DAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun";
const REPEAT = new RegExp(String.raw`\b(?:(?:every|each)\s+(?:other\s+)?(?:day|morning|afternoon|evening|night|week|weekday|weekend|month|year|${DAYS}|\d+\s+(?:days|weeks|hours))|daily(?!\s+plan)|weekly|monthly|everyday|on\s+(?:${DAYS})s|(?:mon|tues|wednes|thurs|fri|satur|sun)days)\b`, "i");

/**
 * "add task gym every monday": the app has no repeating tasks or plans, so
 * say so (nothing is added) and point to what is reusable: Plan Presets and
 * Day Routines in the Daily Planner. Memos can say "every" freely.
 * -> null | reply text
 */
function repeatReply(original, when) {
    const src = original.trim();
    if (!REPEAT.test(src) || ADD_MEMO.test(src)) return null;
    const isPlan = ADD_PLAN.test(src) || ADD_BOTH.test(src) || Boolean(when.end);
    if (!isPlan && !ADD_TASK.test(src) && !when.start) return null;
    if (!isPlan) {
        return "Todo-kun can't make repeating tasks yet, so I didn't add it. " +
            "Tip: add it once with Add Task and keep \"Save as a Preset Task?\" ticked. " +
            "Next time, press Add Task and tap it in Task Presets to add it again in one tap.";
    }
    return "Todo-kun can't make repeating plans yet, so I didn't add it. " +
        "Tip: add it once to your Daily Planner. Every plan is kept under Plan Presets, so you can tap it to plan it again on any day. " +
        "For a whole day you repeat, save it as a Day Routine and press Use on another day.";
}

/** opts.defaultEnd: several adds in one message, where a plan with no end gets 1 hour */
function matchAdd(text, original, when, day, opts = {}) {
    const src = original.trim();
    let m;

    // "add and plan …" (the "Both" answer): a task and a planner block
    if ((m = src.match(ADD_BOTH)) && when.start) {
        const title = titleFrom(m[1], when);
        if (!title) return null;
        const date = dayFor(when, day);
        const start = when.start;
        if (!when.end && !opts.defaultEnd) {
            return {
                async run(prepare) {
                    const task = await prepare("create_task", { title, deadline_date: date, deadline_time: start });
                    const plan = await prepare("add_plan", { title, date, start });
                    if (plan.past) return { reply: plan.error };
                    const items = [task.ok && task.item, plan.ok && plan.item].filter(Boolean);
                    if (!items.length) return { reply: `I couldn't add that: ${task.error || plan.error}` };
                    return { reply: `Add the task "${title}" and plan it ${whenLabel(date, start, day)}? Set its end on the card.`, proposal: { items } };
                },
            };
        }
        const end = when.end ?? fromMinutes(Math.min(toMinutes(start) + 60, 23 * 60 + 59));
        return {
            async run(prepare) {
                const task = await prepare("create_task", { title, deadline_date: date, deadline_time: start });
                const plan = await prepare("add_plan", { title, date, start, end });
                const items = [task.ok && task.item, plan.ok && plan.item].filter(Boolean);
                if (!items.length) return { reply: task.past || plan.past ? task.error || plan.error : `I couldn't add that: ${task.error || plan.error}` };
                // the task is already on the list: just plan it
                if (task.error === "duplicate" && plan.ok) {
                    return {
                        reply: `You already have the task "${title}", so I'll only plan it for ${whenLabel(date, start, day)}–${timeLabel(end)}. OK?`,
                        proposal: { items },
                    };
                }
                if (!plan.ok) {
                    const why = plan.error === "conflict" ? plan.data.message : plan.error;
                    return { reply: `Add the task "${title}"? I can't plan it: ${why}`, proposal: { items } };
                }
                return {
                    reply: `Add the task "${title}" and plan it for ${whenLabel(date, start, day)}–${timeLabel(end)}?`,
                    proposal: { items },
                };
            },
        };
    }

    if ((m = src.match(ADD_MEMO))) {
        // a checklist: "memo groceries: eggs, milk, and rice"
        const list = checklistFrom(m[1]);
        if (list) {
            return {
                async run(prepare) {
                    const res = await prepare("create_memo", { title: capital(list.title), items: list.items });
                    if (!res.ok) return { reply: `I couldn't add that memo: ${res.error}` };
                    const n = res.item.input.items?.length ?? list.items.length;
                    return { reply: `Add a checklist "${res.item.label}" with ${n} item${n === 1 ? "" : "s"}?`, proposal: { items: [res.item] } };
                },
            };
        }

        // instructions about the memo itself ("title will be…", "description…",
        // a list, quotes) need understanding: Claude, not the phrase rules
        if (COMPLEX.test(m[1]) || MEMO_DETAILS.test(m[1])) return null;
        const words = m[1].trim().replace(/[.!]+$/, "");
        if (!words) return null;
        const title = words.length <= 60 ? words : `${words.slice(0, 57).replace(/\s+\S*$/, "")}…`;
        return {
            async run(prepare) {
                // "memo: call mom": the words ARE the note, so no description question
                const res = await prepare("create_memo", { title: capital(title), text: words.length <= 60 ? "" : words, skip_description: true });
                if (!res.ok) return { reply: `I couldn't add that memo: ${res.error}` };
                return { reply: `Add a memo "${res.item.label}" to your Memo Board?`, proposal: { items: [res.item] } };
            },
        };
    }

    // "create a plan for me and name it "X"" with no time: the Add card opens
    // with empty Start / End fields to fill in (no question in words)
    if ((m = src.match(ADD_PLAN)) && !when.start && !when.ambiguous && !when.end &&
        /\b(create|make|give|add|set up|put|write|schedule)\b(?:\s+me)?\s+(?:a\s+|an\s+|another\s+)?(?:new\s+)?(?:daily\s+)?plan\b/i.test(src)) {
        const quoted = [...m[1].matchAll(/["“]([^"“”]{1,100})["”]/g)];
        const title = quoted.length === 1 ? capital(quoted[0][1].replace(/\s+/g, " ").trim()) : titleFrom(m[1], when);
        if (!title || (quoted.length !== 1 && COMPLEX.test(title))) return null;
        const date = when.dateKey ?? day.todayKey;
        return {
            async run(prepare) {
                const res = await prepare("add_plan", { title, date });
                if (!res.ok && res.error === "conflict") return { reply: res.data.question, question: res.data.question, options: res.data.options };
                if (!res.ok) return { reply: res.past ? res.error : `I couldn't plan that: ${res.error}` };
                return { reply: `Plan "${title}" for ${res.item.when}? Set its start and end on the card.`, proposal: { items: [res.item] } };
            },
        };
    }

    if ((m = src.match(ADD_PLAN)) && (when.start || when.ambiguous)) {
        // a quoted title: the quotes say exactly where it is; times outside them count
        const quoted = [...m[1].matchAll(/["“]([^"“”]{1,100})["”]/g)];
        let title;
        if (quoted.length === 1) {
            const outside = m[1].replace(/["“][^"“”]*["”]/g, " ").toLowerCase();
            if (/\b(task|memo|note)\b/.test(outside)) return null;
            if (when.timeText && !outside.includes(when.timeText)) return null; // the time is inside the title
            title = capital(quoted[0][1].replace(/\s+/g, " ").trim());
        } else {
            // "complicated" is judged on what's left once the day and times are
            // cut out ("gym starting at 3pm and ending at 5pm" is simple)
            const rest = titleFrom(m[1], when);
            if (!rest || COMPLEX.test(rest)) return null;
            title = rest;
        }
        if (!title) return null;
        // a time with no day that has already started today: ask, don't guess
        const askDay = askTodayOrTomorrow(src, title, when, day, "plan");
        if (askDay) return askDay;
        const date = dayFor(when, day);
        const start = when.start;
        if (start && !when.end && !opts.defaultEnd) {
            // "plan gym until 8pm": the one time given is its END, not its start
            const before = src.toLowerCase().slice(0, Math.max(0, src.toLowerCase().indexOf(when.timeText ?? "\u0000")));
            const isEnd = /\b(?:until|till|til|ending|ends?(?:\s+time)?|finish(?:es|ing)?|deadline(?:\s+is)?|done\s+by|up\s+to)\s*(?:at|by|is|:)?\s*$/.test(before);
            const given = isEnd ? { end: when.start } : { start };
            return {
                async run(prepare) {
                    const res = await prepare("add_plan", { title, date, ...given });
                    if (!res.ok) return { reply: res.past ? res.error : `I couldn't plan that: ${res.error}` };
                    const what = isEnd ? `until ${timeLabel(given.end)}` : `from ${timeLabel(start)}`;
                    return {
                        reply: `Plan "${title}" for ${res.item.when} ${what}? Set its ${isEnd ? "start" : "end"} on the card.`,
                        proposal: { items: [res.item] },
                    };
                },
            };
        }
        if (start && when.end && toMinutes(when.end) <= toMinutes(start)) {
            return { run: (prepare) => planOvernight(prepare, { title, date, start, end: when.end }, day) };
        }
        const end = when.end ?? fromMinutes(Math.min(toMinutes(start) + 60, 23 * 60 + 59));
        return {
            async run(prepare) {
                const res = await prepare("add_plan", { title, date, start, end });
                if (!res.ok) {
                    // a clash: let the person choose on the card (keep / use the new one)
                    if (res.error === "conflict") return { reply: res.data.question, question: res.data.question, options: res.data.options };
                    return { reply: res.past ? res.error : `I couldn't plan that: ${res.error}` };
                }
                const length = when.end ? "" : " (1 hour; you can change it in the planner)";
                return {
                    reply: `Plan "${title}" for ${whenLabel(date, start, day)}–${timeLabel(end)}${length}?`,
                    proposal: { items: [res.item] },
                };
            },
        };
    }

    if ((m = src.match(ADD_TASK))) {
        // a quoted title: "add a task and name it "Buy Milk for Later" thanks".
        // The quotes say exactly where the title is, so no guessing (and no AI).
        const quoted = [...m[1].matchAll(/["“]([^"“”]{1,100})["”]/g)];
        const outside = m[1].replace(/["“][^"“”]*["”]/g, " ");
        let quotedWhen = null;
        // ("task" may be in the matched lead, as in "create a task …": check the whole message)
        if (quoted.length === 1 && /\b(task|to-?do)\b/i.test(src.replace(/["“][^"“”]*["”]/g, " ")) &&
            !/\b(plan|planner|memo|note|and (?:a |another )?(?:task|plan|memo))\b/i.test(outside)) {
            // a day / time counts only when it's outside the quotes
            const out = outside.toLowerCase();
            const dateOut = when.dateText && out.includes(when.dateText);
            const timeOut = when.timeText && out.includes(when.timeText);
            quotedWhen = { ...when, dateKey: dateOut ? when.dateKey : null, start: timeOut ? when.start : null, end: null };
        }
        if (!quotedWhen && COMPLEX.test(m[1])) return null;
        const title = quotedWhen ? capital(quoted[0][1].replace(/\s+/g, " ").trim()) : titleFrom(m[1], when);
        if (!title) return null;
        if (quotedWhen) when = quotedWhen;
        // a time with no day that has already passed today: ask, don't guess
        const askDay = askTodayOrTomorrow(src, title, when, day, "task");
        if (askDay) return askDay;
        const time = when.start ?? null;
        // a time with no day: today, or tomorrow if it has passed
        const date = when.dateKey ?? (time ? dayFor(when, day) : null);
        return {
            async run(prepare) {
                const res = await prepare("create_task", {
                    title,
                    deadline_date: date ?? undefined,
                    deadline_time: time ?? undefined,
                });
                // same title already on the list: "Add anyway?" card
                if (!res.ok && res.error === "duplicate") return { reply: res.data.question, question: res.data.question, options: res.data.options };
                if (!res.ok) return { reply: res.past ? res.error : `I couldn't add that task: ${res.error}` };
                return { reply: `Add the task "${title}"${date ? ` for ${whenLabel(date, time, day)}` : ""}?`, proposal: { items: [res.item] } };
            },
        };
    }
    return null;
}

module.exports = { matchAdd, askAddType, titleFrom, checklistFrom, splitAdds, planOvernight, repeatReply };
