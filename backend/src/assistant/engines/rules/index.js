// The rules engine: answers common read questions from phrase patterns,
// with no AI call and no cost. Also asks "9:00 AM or 9:00 PM?" when a time
// has no am/pm, instead of guessing.
//
// reply({ message, history, ctx }) -> { matched, reply, actions, clarify? }
//   ctx: { user, timeZone, now, runTool, dayContext }
//   clarify: { raw, original, options: [{ label, message }] }
//     The client sends `clarify` back on that assistant turn in `history`, so
//     a typed "pm" / "evening" / "9:30 pm" can finish the question.

const { parseWhen, applyAnswer } = require("./when.js");
const { intents, isGreetingOrHelp, HELP_TEXT } = require("./intents.js");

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

/** A typed answer to our last "AM or PM?" question -> the full message, or null. */
function answerToClarify(message, history, day) {
    const last = Array.isArray(history) ? history[history.length - 1] : null;
    const c = last && last.role === "assistant" ? last.clarify : null;
    if (!c || typeof c.original !== "string" || typeof c.raw !== "string" || !Array.isArray(c.options)) return null;
    const text = message.trim().toLowerCase().replace(/[.!]+$/, "");
    if (AM_WORDS.test(text)) return c.options[0]?.message ?? null;
    if (PM_WORDS.test(text)) return c.options[1]?.message ?? null;
    const picked = c.options.find((o) => o.label.toLowerCase() === text);
    if (picked) return picked.message;
    // a full time instead ("9:30 pm", "21:00"): put it where the unclear one was
    const typed = parseWhen(text, day);
    if (typed.start && !typed.ambiguous && !typed.dateKey && text.length <= 20) {
        const lead = /^(at|by|around|before)\s/.exec(c.raw)?.[0] ?? "";
        return applyAnswer(c.original, c.raw, `${lead}${text}`);
    }
    return null;
}

async function reply({ message, history, ctx }) {
    const day = ctx.dayContext(ctx.user, ctx.timeZone, ctx.now);
    const runTool = (name, input) => ctx.runTool(name, input, ctx);

    const resolved = answerToClarify(message, history, day);
    const msg = resolved ?? message;
    const text = msg.toLowerCase().replace(/\s+/g, " ").trim();

    if (!resolved && isGreetingOrHelp(text)) {
        return { matched: true, reply: HELP_TEXT, actions: [] };
    }

    const when = parseWhen(text, day);
    for (const intent of intents) {
        if (!intent.match(text)) continue;
        if (intent.usesTime) {
            if (when.ambiguous) return clarifyReply(msg, when.ambiguous);
            if (!when.start) continue;
        }
        const answer = await intent.run({ text, when, day, runTool });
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

module.exports = { reply, FALLBACK_TEXT };
