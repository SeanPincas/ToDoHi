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
const ADD_TASK = new RegExp(`${LEAD}(?:add|remind me to|new task:?|create (?:a )?(?:new )?task:?|to-?do:)\\s+(.+)$`, "i");
const ADD_PLAN = new RegExp(`${LEAD}(?:plan|schedule|block(?: out)?)\\s+(.+)$`, "i");
const ADD_BOTH = new RegExp(`${LEAD}add and plan\\s+(.+)$`, "i");
const ADD_MEMO = new RegExp(`${LEAD}(?:(?:make|write|create|add|save)\\s+(?:a\\s+)?(?:new\\s+)?(?:memo|note)(?:\\s+(?:that says|saying|about|:))?|memo|note)\\s*[:\\-–]?\\s+(.+)$`, "i");

/** leave these to Claude: colours, categories, several things, quoted titles */
const COMPLEX = /\b(colou?r|category|categories|and also|as well)\b|["“”]|,|\band\b/i;

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function cut(text, part) {
    if (!part) return text;
    const at = text.toLowerCase().indexOf(part.toLowerCase());
    return at < 0 ? text : `${text.slice(0, at)} ${text.slice(at + part.length)}`;
}

/** "a task to buy rice tomorrow at 9pm to my list" -> "Buy rice" */
function titleFrom(rest, when) {
    let t = cut(cut(` ${rest} `, when.dateText), when.timeText);
    t = t
        .replace(/\s+(?:to|on|in|into)\s+(?:my\s+|the\s+)?(?:to-?do(?:\s+list)?|list|planner|tasks?|memo board)\s+/gi, " ")
        .replace(/^\s*(?:a\s+|new\s+)?(?:task|plan|block)\s+(?:to|called|named|for)?\s*/i, " ")
        .replace(/^\s*to\s+/i, " ")
        .replace(/\s+/g, " ")
        .trim();
    // dangling connectors left by the cut-out date / time
    for (let i = 0; i < 3; i += 1) {
        t = t.replace(/\s+(?:at|on|by|for|from|this|next|till|until|in)$/i, "").replace(/^(?:at|on|by|for|from)\s+/i, "");
    }
    return capital(t.replace(/[.!?]+$/, "").trim());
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
    if (!when.dateText && !when.timeText) return null;
    const bare = !ADD_TASK.test(src) && !ADD_PLAN.test(src) && !ADD_MEMO.test(src) && !ADD_BOTH.test(src);
    const explicitTask = /^\s*(?:please\s+)?(?:remind me|add\s+(?:a\s+)?task\b|(?:create|new)\s+(?:a\s+)?task\b)/i.test(src);
    const addWithRange = ADD_TASK.test(src) && Boolean(when.end) && !explicitTask;
    if (!bare && !addWithRange) return null;
    const body = addWithRange ? src.replace(/^.*?\badd\s+/i, "") : src;
    if (!titleFrom(body, when)) return null;
    const hasTime = Boolean(when.start);
    const date = when.dateKey ?? day.todayKey;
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
            description: `A block in your Daily Planner, ${dayName(date, day.todayKey)} ${timeLabel(when.start)}–${timeLabel(end)}`,
            message: `plan ${body}`,
            recommended: best === "plan",
        });
    }
    options.push({ label: "Memo", description: "A note on your Memo Board", message: `memo: ${body}` });
    // recommended first, like Claude's question cards
    options.sort((a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)));
    return { question: `Add "${titleFrom(body, when)}" to:`, options };
}

function matchAdd(text, original, when, day) {
    const src = original.trim();
    let m;

    // "add and plan …" (the "Both" answer): a task and a planner block
    if ((m = src.match(ADD_BOTH)) && when.start) {
        const title = titleFrom(m[1], when);
        if (!title) return null;
        const date = when.dateKey ?? day.todayKey;
        const start = when.start;
        const end = when.end ?? fromMinutes(Math.min(toMinutes(start) + 60, 23 * 60 + 59));
        return {
            async run(prepare) {
                const task = await prepare("create_task", { title, deadline_date: date, deadline_time: start });
                const plan = await prepare("add_plan", { title, date, start, end });
                const items = [task.ok && task.item, plan.ok && plan.item].filter(Boolean);
                if (!items.length) return { reply: `I couldn't add that: ${task.error || plan.error}` };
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
        if (COMPLEX.test(src.replace(m[1], ""))) return null;
        const words = m[1].trim().replace(/[.!]+$/, "");
        if (!words) return null;
        const title = words.length <= 60 ? words : `${words.slice(0, 57).replace(/\s+\S*$/, "")}…`;
        return {
            async run(prepare) {
                const res = await prepare("create_memo", { title: capital(title), text: words.length <= 60 ? "" : words });
                if (!res.ok) return { reply: `I couldn't add that memo: ${res.error}` };
                return { reply: `Add a memo "${res.item.label}" to your Memo Board?`, proposal: { items: [res.item] } };
            },
        };
    }

    if ((m = src.match(ADD_PLAN)) && (when.start || when.ambiguous)) {
        if (COMPLEX.test(m[1])) return null;
        const title = titleFrom(m[1], when);
        if (!title) return null;
        const date = when.dateKey ?? day.todayKey;
        const start = when.start;
        const end = when.end ?? fromMinutes(Math.min(toMinutes(start) + 60, 23 * 60 + 59));
        return {
            async run(prepare) {
                const res = await prepare("add_plan", { title, date, start, end });
                if (!res.ok) {
                    if (res.error === "conflict") return { reply: `${res.data.message} Pick another time?` };
                    return { reply: `I couldn't plan that: ${res.error}` };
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
        if (COMPLEX.test(m[1])) return null;
        const title = titleFrom(m[1], when);
        if (!title) return null;
        let date = when.dateKey ?? null;
        const time = when.start ?? null;
        // a time with no day that has already passed today: tomorrow
        if (time && !date) date = toMinutes(time) > toMinutes(day.nowTime) ? day.todayKey : shiftKey(day.todayKey, 1);
        return {
            async run(prepare) {
                const res = await prepare("create_task", {
                    title,
                    deadline_date: date ?? undefined,
                    deadline_time: time ?? undefined,
                });
                if (!res.ok) return { reply: `I couldn't add that task: ${res.error}` };
                return { reply: `Add the task "${title}"${date ? ` for ${whenLabel(date, time, day)}` : ""}?`, proposal: { items: [res.item] } };
            },
        };
    }
    return null;
}

module.exports = { matchAdd, askAddType, titleFrom };
