// The rules engine: answers common read questions from phrase patterns,
// with no AI call and no cost. Also asks "9:00 AM or 9:00 PM?" when a time
// has no am/pm, instead of guessing.
//
// reply({ message, history, ctx }) -> { matched, reply, actions, clarify? }
//   ctx: { user, timeZone, now, runTool, dayContext }
//   clarify: { raw, original, options: [{ label, message }] }
//     The client sends `clarify` back on that assistant turn in `history`, so
//     a typed "pm" / "evening" / "9:30 pm" can finish the question.

const { parseWhen, applyAnswer, timeLabel } = require("./when.js");
const { intents, isGreetingOrHelp, HELP_TEXT, thanksReply } = require("./intents.js");
const { matchAdd, askAddType, splitAdds, planOvernight, repeatReply } = require("./adds.js");

const MAX_ADDS = 3; // things added per message, at most (same as Claude and /confirm)

const AM_WORDS = /^(am|a\.m\.?|morning|in the morning|the morning|the first one|first)$/;
const PM_WORDS = /^(pm|p\.m\.?|evening|night|afternoon|tonight|in the evening|at night|the second one|second)$/;

function clarifyReply(message, amb) {
    const options = [
        { label: amb.amLabel, message: applyAnswer(message, amb.raw, amb.am) },
        { label: amb.pmLabel, message: applyAnswer(message, amb.raw, amb.pm) },
    ];
    return {
        matched: true,
        reply: `Did you mean ${amb.amLabel} or ${amb.pmLabel}?`,
        actions: [],
        clarify: { raw: amb.raw, original: message, options },
    };
}

/**
 * The end time typed after "What time will it end?": "7pm", "7", "7:30",
 * "until 8", "for 2 hours", "90 mins". Without am/pm, the first such time
 * after the start. -> "HH:mm" | { error } | null (not an end time at all)
 */
function parseEnd(message, start) {
    const t = message.trim().toLowerCase().replace(/[.!]+$/, "")
        .replace(/^(?:it\s+)?(?:will\s+)?(?:ends?(?:\s+time)?|ending|finish(?:es)?|deadline(?:\s+is)?)?\s*(?:at|until|till|til|to|by|around|is|:)?\s*/, "").trim();
    const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
    const from = toMin(start);

    const dur = t.match(/^(?:for\s+)?(?:an?\s+|(\d+(?:\.\d+)?)\s*)(hours?|hrs?|h|minutes?|mins?|m)(?:\s+(?:and\s+)?(?:a\s+)?(half|\d+\s*(?:minutes?|mins?|m)))?$/);
    if (dur) {
        const n = dur[1] ? Number(dur[1]) : 1;
        let minutes = /^h/.test(dur[2]) ? n * 60 : n;
        if (dur[3] === "half") minutes += 30;
        else if (dur[3]) minutes += Number(dur[3].match(/\d+/)[0]);
        const end = from + Math.round(minutes);
        if (minutes <= 0) return null;
        return end > 23 * 60 + 59 ? { overnight: hhmm(end % (24 * 60)) } : hhmm(end);
    }

    const c = t.match(/^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/);
    if (!c) return t === "noon" ? (from < 720 ? "12:00" : { error: "before-start" }) : t === "midnight" ? "23:59" : null;
    let h = Number(c[1]);
    const m = Number(c[2] || 0);
    if (h > 23 || m > 59) return null;
    if (c[3]) {
        if (h > 12 || h === 0) return null;
        h = (h % 12) + (c[3].startsWith("p") ? 12 : 0);
        const end = h * 60 + m;
        if (end > from) return hhmm(end);
        // "1am" after an evening start: past midnight
        return c[3].startsWith("a") && from >= 18 * 60 ? { overnight: hhmm(end) } : { error: "before-start" };
    }
    // no am/pm: the first time after the start (7 after 6:00 PM is 7:00 PM)
    for (const cand of h < 12 ? [h, h + 12] : [h]) {
        if (cand * 60 + m > from) return hhmm(cand * 60 + m);
    }
    // "1" after 11:00 PM: 1:00 AM, past midnight
    return from >= 18 * 60 && h < 12 ? { overnight: hhmm(h * 60 + m) } : { error: "before-start" };
}

/**
 * A follow-up that only gives a new day / time ("for tomorrow then", "make it
 * 7pm instead", "how about friday?") for the person's previous request:
 * that request again, with the new day / time put in. -> message | null
 */
const FILLER = /\b(for|then|instead|at|on|in|from|make it|make that|do it|how about|what about|maybe|please|pls|ok|okay|just|it|that|the|same|but|and|so|rather|no|yes|yeah|sure)\b/g;
function redoWithNewTime(message, history, day) {
    const turns = Array.isArray(history) ? history : [];
    const prev = [...turns].reverse().find((t) => t?.role === "user" && typeof t.text === "string");
    if (!prev || !turns.slice(-3).some((t) => t?.role === "assistant")) return null;
    const cur = message.toLowerCase().trim();
    const w = parseWhen(cur, day);
    if (!w.dateText && !w.timeText) return null;
    // nothing else said: only the day / time and small words
    let rest = cur;
    for (const part of [w.dateText, w.timeText, w.endText]) if (part) rest = rest.replace(part, " ");
    if (rest.replace(FILLER, " ").replace(/[^a-z0-9]+/g, " ").trim()) return null;
    // the previous request must have been an add (a plan, task or memo)
    if (!/\b(add|plan|schedule|create|make|remind|put|task|memo|note)\b/i.test(prev.text)) return null;
    const before = parseWhen(prev.text.toLowerCase(), day);
    let out = ` ${prev.text} `;
    const swap = (oldPart, newPart) => {
        if (!newPart) return;
        const at = oldPart ? out.toLowerCase().indexOf(oldPart) : -1;
        out = at >= 0 ? out.slice(0, at) + newPart + out.slice(at + oldPart.length) : `${out} ${newPart}`;
    };
    swap(before.dateText, w.dateText);
    swap(before.timeText, w.timeText);
    return out.replace(/\s+/g, " ").trim();
}

/**
 * "add a memo for me please", "create a task", "make me a plan": something to
 * add but no title -> "memo" | "task" | "plan" | null
 */
const NO_TITLE = /^(?:please\s+|hey\s+)?(?:todo[-\s]?kun[,!:]?\s+)?(?:can you\s+|could you\s+|i want to\s+|i'd like to\s+|let'?s\s+)?(?:add|create|make|write|give|put|set up|new|start)(?:\s+me)?\s+(?:a\s+|an\s+|another\s+|one\s+)?(?:new\s+)?(memo|note|task|to-?do|daily plan|plan)(?:\s+(?:for me|for myself|please|pls|now))*$/i;
function titleMissing(message) {
    const t = message.toLowerCase()
        .replace(/(?:[\s,.!]+(?:please+|pl[sz]+|thanks*|thank you|thx|ty+|po|lol))+[\s,.!]*$/i, "")
        .replace(/[\s,.!?]+$/, "")
        .trim();
    const m = t.match(NO_TITLE);
    if (!m) return null;
    return /memo|note/.test(m[1]) ? "memo" : /plan/.test(m[1]) ? "plan" : "task";
}

/** Our last turn asked "What should the memo be called?" -> its kind, or null. */
function titleQuestion(history) {
    const last = Array.isArray(history) ? history[history.length - 1] : null;
    const c = last && last.role === "assistant" ? last.clarify : null;
    return c && c.raw === "need-title" && ["task", "plan", "memo"].includes(c.kind) ? c.kind : null;
}

/** Our last turn asked "What time will it end?" -> the plan draft, or null. */
function endQuestion(history) {
    const last = Array.isArray(history) ? history[history.length - 1] : null;
    const c = last && last.role === "assistant" ? last.clarify : null;
    return c && c.raw === "end-time" && c.plan ? c.plan : null;
}

/** A typed answer to our last "AM or PM?" question -> the full message, or null. */
function answerToClarify(message, history, day) {
    const last = Array.isArray(history) ? history[history.length - 1] : null;
    const c = last && last.role === "assistant" ? last.clarify : null;
    if (!c || typeof c.original !== "string" || typeof c.raw !== "string" || !Array.isArray(c.options)) return null;
    const text = message.trim().toLowerCase().replace(/[.!]+$/, "").replace(/^(a|an|as a|as an)\s+/, "");
    const picked = c.options.find((o) => o.label.toLowerCase() === text);
    if (picked) return picked.message;
    // "2", "#2", "option 2", "the second one" (nothing else added)
    const numbered = text.match(/^(?:option|number|no\.?|#)?\s*(\d)$/) ||
        text.match(/^(?:the )?(first|second|third|fourth)(?: one| option)?$/);
    if (numbered) {
        const n = { first: 1, second: 2, third: 3, fourth: 4 }[numbered[1]] ?? Number(numbered[1]);
        if (c.options[n - 1]) return c.options[n - 1].message;
    }
    if (c.raw === "add-type") {
        // "task", "to-do", "plan", "planner", "memo", "note"
        const want = /^(?:to-?do|task)/.test(text) ? "task" : /^(?:daily )?plan/.test(text) ? "plan" : /^(?:memo|note)/.test(text) ? "memo" : null;
        const hit = want && c.options.find((o) => o.label.toLowerCase().includes(want));
        return hit ? hit.message : null;
    }
    if (AM_WORDS.test(text)) return c.options[0]?.message ?? null;
    if (PM_WORDS.test(text)) return c.options[1]?.message ?? null;
    // a full time instead ("9:30 pm", "21:00"): put it where the unclear one was
    const typed = parseWhen(text, day);
    if (typed.start && !typed.ambiguous && !typed.dateKey && text.length <= 20) {
        const lead = /^(at|by|around|before)\s/.exec(c.raw)?.[0] ?? "";
        return applyAnswer(c.original, c.raw, `${lead}${text}`);
    }
    return null;
}

/**
 * A message that builds on the conversation ("option 2 but make it 9:30pm",
 * "make it 8pm instead", "change that to tomorrow") needs the context, so it
 * goes to Claude, never to the phrase rules.
 */
const FOLLOW_UP = /\b(option|options|it|that|this|those|these|them|instead|same|again|also|too|change|changed|make it|move it|but|rather|earlier|later|previous|last one|above|you said|the one)\b/i;

async function reply({ message, history, ctx }) {
    const day = ctx.dayContext(ctx.user, ctx.timeZone, ctx.now);
    const runTool = (name, input) => ctx.runTool(name, input, ctx);
    const prepare = (name, input) => ctx.prepareWrite(name, input, ctx);

    // "What should the memo be called?" -> the answer is the title
    const titleKind = titleQuestion(history);
    if (titleKind) {
        const name = message.trim().replace(/^["“'](.*)["”']$/, "$1").replace(/[.!]+$/, "").trim();
        // a question or a new request instead of a name: handled as usual below
        if (name && name.length <= 100 && !/\?\s*$/.test(name) && !titleMissing(name) &&
            !/^(?:add|create|make|plan|schedule|remind|what|show|list|how|why|when|where|cancel|never ?mind|no)\b/i.test(name)) {
            if (titleKind === "memo") {
                // a named memo: "Any description?" next, as for "add memo title Dancing"
                const memo = await ctx.prepareWrite("create_memo", { title: name }, ctx);
                if (!memo.ok && memo.error === "needs_description") {
                    return {
                        matched: true,
                        reply: memo.data.question,
                        actions: [],
                        clarify: { raw: "memo-desc", original: message, question: memo.data.question, options: memo.data.options, memo: memo.data.memo },
                    };
                }
            }
            const redo = titleKind === "memo" ? `memo: ${name}` : titleKind === "plan" ? `create a plan called "${name}"` : `add task "${name}"`;
            return reply({ message: redo, history: [], ctx });
        }
    }
    // "add a memo for me please": no title yet -> ask for it (free)
    const missing = titleMissing(message);
    if (missing) {
        const question = `What should the ${missing} be called?`;
        return { matched: true, reply: question, actions: [], clarify: { raw: "need-title", original: message, options: [], kind: missing } };
    }

    // the answer to "What time will it end?"
    const draft = endQuestion(history);
    const end = draft && parseEnd(message, draft.start);
    if (draft && end) {
        const again = (reply) => ({ matched: true, reply, actions: [], clarify: { raw: "end-time", original: message, options: [], plan: draft } });
        if (end.error === "before-start") return again(`That's not after ${timeLabel(draft.start)}. What time will "${draft.title}" end?`);
        if (end.overnight) {
            const out = await planOvernight(prepare, { title: draft.title, date: draft.date, start: draft.start, end: end.overnight }, day);
            if (out.options) return { matched: true, reply: out.reply, actions: [], clarify: { raw: "conflict", original: `plan ${draft.title} ${draft.start} to ${end.overnight}`, question: out.question, options: out.options } };
            return { matched: true, reply: out.reply, actions: [], proposal: out.proposal };
        }
        const plan = await prepare("add_plan", { title: draft.title, date: draft.date, start: draft.start, end });
        if (!plan.ok && plan.error === "conflict") {
            return {
                matched: true,
                reply: plan.data.question,
                actions: [],
                clarify: { raw: "conflict", original: `plan ${draft.title} ${draft.start} to ${end}`, question: plan.data.question, options: plan.data.options },
            };
        }
        if (!plan.ok) return { matched: true, reply: plan.past ? plan.error : `I couldn't plan that: ${plan.error}`, actions: [] };
        const items = [plan.item];
        if (draft.both) {
            const task = await prepare("create_task", { title: draft.title, deadline_date: draft.date, deadline_time: draft.start });
            if (task.ok) items.unshift(task.item);
        }
        const what = draft.both ? `Add the task "${draft.title}" and plan it` : `Plan "${draft.title}"`;
        return { matched: true, reply: `${what} for ${plan.item.when}?`, actions: [], proposal: { items } };
    }

    // "for tomorrow then", "make it 7pm", "how about friday?": only a new day
    // or time for the request just before, so redo that request with it
    const resolved = answerToClarify(message, history, day) ?? redoWithNewTime(message, history, day);
    const msg = resolved ?? message;
    const text = msg.toLowerCase().replace(/\s+/g, " ").trim();
    // a follow-up to what was just said (not a plain pick like "2"): Claude
    // Todo-kun spoke in the last few turns (a failed send leaves the person's
    // own message last, so don't look at the very last turn only)
    const afterTodo = Array.isArray(history) && history.slice(-3).some((turn) => turn?.role === "assistant");
    // "thanks", "ok", "great": a friendly reply, free
    const thanks = !resolved && thanksReply(text);
    if (thanks) return { matched: true, reply: thanks, actions: [] };

    if (!resolved && afterTodo && FOLLOW_UP.test(text) && !isGreetingOrHelp(text)) {
        return { matched: false, message: msg };
    }

    if (!resolved && isGreetingOrHelp(text)) {
        return { matched: true, reply: HELP_TEXT, actions: [] };
    }

    const when = parseWhen(text, day);

    // "can you add tasks?" is a question about abilities, not something to add
    const ability = intents.find((intent) => intent.id === "ability");
    if (ability?.match(text)) return { matched: true, reply: await ability.run({ text, when, day, runTool }), actions: [] };

    // "every monday", "daily": no repeating tasks or plans in the app (say so, add nothing)
    const repeat = repeatReply(msg, when);
    if (repeat) return { matched: true, reply: repeat, actions: [] };

    // several things in one message: "add task A and task B" (free, up to 3)
    const many = splitAdds(msg);
    if (many) {
        const items = [];
        for (const part of many.slice(0, MAX_ADDS)) {
            const partWhen = parseWhen(part.toLowerCase(), day);
            const one = !partWhen.ambiguous && matchAdd(part.toLowerCase(), part, partWhen, day, { defaultEnd: true });
            if (!one) return { matched: false, message: msg }; // AM/PM or a tricky part: Claude
            const out = await one.run(prepare);
            if (!out.proposal?.items?.length) return { matched: false, message: msg }; // a clash: Claude
            items.push(...out.proposal.items);
        }
        const list = items.map((it) => `"${it.label}"`).join(items.length === 2 ? " and " : ", ");
        const extra = many.length - MAX_ADDS;
        const reply = extra > 0
            ? `I can add up to ${MAX_ADDS} things per message, so here are the first ${MAX_ADDS}: ${list}. Send the other ${extra} in a new message. Add these?`
            : `Add these ${items.length}: ${list}?`;
        return { matched: true, reply, actions: [], proposal: { items } };
    }

    // a thing with a time but no "add / plan / memo": ask which (free)
    const readQuestion = intents.some((intent) => intent.id !== "ability" && intent.match(text));
    const kind = readQuestion ? null : askAddType(text, msg, when, day);
    if (kind) {
        if (when.ambiguous) return clarifyReply(msg, when.ambiguous); // AM / PM first
        return {
            matched: true,
            reply: kind.question,
            actions: [],
            clarify: { raw: "add-type", original: msg, options: kind.options },
        };
    }

    // adding (Phase 4): simple phrasings handled free; ask AM/PM first
    const add = matchAdd(text, msg, when, day);
    if (add) {
        if (when.ambiguous) return clarifyReply(msg, when.ambiguous);
        const out = await add.run(prepare);
        if (out.askEnd) {
            return { matched: true, reply: out.reply, actions: [], clarify: { raw: "end-time", original: msg, options: [], plan: out.askEnd } };
        }
        return {
            matched: true,
            reply: out.reply,
            actions: [],
            proposal: out.proposal,
            clarify: out.options?.length ? { raw: "conflict", original: msg, question: out.question, options: out.options } : undefined,
            resolvedMessage: resolved ? msg : undefined,
        };
    }

    for (const intent of intents) {
        if (!intent.match(text)) continue;
        if (intent.usesTime) {
            if (when.ambiguous) return clarifyReply(msg, when.ambiguous);
            if (!when.start) continue;
        }
        const answer = await intent.run({ text, when, day, runTool });
        if (answer == null) continue; // not for this intent after all (e.g. no such task)
        return { matched: true, reply: answer, actions: [], resolvedMessage: resolved ? msg : undefined };
    }

    // not a read question we know, but its time is unclear ("add rice at 9"):
    // ask now, before any AI call guesses
    if (when.ambiguous && /^(at|by|around|before|from)\b/.test(when.ambiguous.raw)) {
        return clarifyReply(msg, when.ambiguous);
    }

    return { matched: false, message: msg };
}

/** What "rules" mode says when nothing matched (hybrid sends these to Claude). */
const FALLBACK_TEXT = `I didn't catch that one. ${HELP_TEXT.replace(/^Hi! I'm Todo-kun, your AI helper\. /, "")}`;

module.exports = { reply, FALLBACK_TEXT, redoWithNewTime };
