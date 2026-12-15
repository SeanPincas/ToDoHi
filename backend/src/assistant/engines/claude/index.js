// The Claude engine: answers what the rules engine can't, using the shared
// read tools. One Haiku call, up to 3 tool calls, then a short final reply.
// Budget: takeAiSlot() before, recordAi(usage) after, slot handed back if
// nothing was spent. No retries. Logs counts only, never text.

const { createMessage } = require("./client.js");
const { systemPrompt } = require("./prompt.js");
const { toolSchemas, WRITE_TOOLS, prepareWrite } = require("../../tools.js");
const budget = require("../../budget.js");

const MAX_TOOL_CALLS = 3;
const MAX_TOOL_RESULT_CHARS = 2500;
const MESSAGE_TOKEN_CAP = 8000; // past this, answer with what's already known
const MAX_WRITES = 3; // things added per message, at most
const RESTING = "Todo-kun is resting for now. Please try again later.";
const TOTAL_MS = 25000;      // whole reply, all rounds together
const MIN_CALL_MS = 4000;    // don't start a call with less time than this left
const NO_ANSWER = "I couldn't finish that one. Try asking a shorter way.";
const REFUSED = "I can't help with that one. I can help with your tasks, plans, memos and stats.";

/**
 * Words for a failed call, by cause. No retries (cost rule): the person just
 * tries again, and a failed call is never charged or counted.
 */
function friendlyError(err) {
    const status = Number(err?.status) || 0;
    const name = String(err?.name || "");
    if (/Connection|Timeout|Abort/i.test(name) || status === 408) {
        return { status: 503, message: "Todo-kun couldn't connect just now. Please try again." };
    }
    if (status === 429 || status === 529 || status >= 500) {
        return { status: 503, message: "Todo-kun is a bit busy right now. Please try again in a minute." };
    }
    // 400 (e.g. no credit left), 401 / 403 (key), anything else: resting
    return { status: 503, message: RESTING };
}

/** An earlier question card, as words: the options it showed, numbered. */
const withOptions = (t) => {
    const options = t.role === "assistant" && Array.isArray(t.clarify?.options) ? t.clarify.options : [];
    if (!options.length) return t.text;
    // exactly what the person saw on the card: number, name, description
    const list = options.map((o, i) => `${i + 1}. ${o.label}${o.description ? ` (${o.description})` : ""}`).join("\n");
    return `${t.text}\n${list}`;
};

/** History -> Messages API turns: text only, starts with the user, roles alternate. */
function toMessages(history, message) {
    const turns = [];
    for (const t of history || []) {
        if (!t?.text || (t.role !== "user" && t.role !== "assistant")) continue;
        if (!turns.length && t.role !== "user") continue;
        const text = withOptions(t);
        const last = turns[turns.length - 1];
        if (last && last.role === t.role) last.content += `\n${text}`;
        else turns.push({ role: t.role, content: text });
    }
    if (turns.length && turns[turns.length - 1].role === "user") turns.pop(); // keep roles alternating
    turns.push({ role: "user", content: message });
    return turns;
}

/** Tool data for Claude: no ids (read-only answers don't need them), no empty fields. */
const compact = (data) => JSON.stringify(data, (key, value) => {
    if (key === "id") return undefined;
    if (value === null || value === "" || (Array.isArray(value) && !value.length)) return undefined;
    return value;
});

const textOf = (content) => (content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

/**
 * Is this message asking to add something (or answering our own "Should I add
 * …?")? Then Claude MUST call a tool on its first step: it prepares the item and
 * the person fixes details on the Add card, instead of a question in words.
 */
const ADD_WORDS = /\b(add|create|make|plan|schedule|remind me|put|write down|note down|save|memo|jot)\b/i;
function wantsAdd(message, history) {
    if (ADD_WORDS.test(message) && !/\?\s*$/.test(message)) return true;
    const lastTodo = [...(Array.isArray(history) ? history : [])].reverse().find((t) => t.role === "assistant");
    return Boolean(lastTodo && /\b(add|plan)\b[^?]*\?\s*$/i.test(String(lastTodo.text || "")));
}

async function reply({ message, history, ctx }) {
    // the person's own AI allowance first (guests 3, signed-in 10), then the app-wide budget
    if (ctx.takeSlot) {
        const mine = await ctx.takeSlot("ai");
        if (!mine.ok) return { failed: true, status: mine.status, message: mine.message };
    }
    if (ctx.user) {
        const tokensLeft = await budget.checkUserTokens(ctx.user, ctx.ip);
        if (!tokensLeft.ok) return { failed: true, status: tokensLeft.status, message: tokensLeft.message };
    }
    const slot = await budget.takeAiSlot();
    if (!slot.ok) return { failed: true, status: slot.status, message: slot.message };

    const day = ctx.dayContext(ctx.user, ctx.timeZone, ctx.now);
    const system = systemPrompt(day);
    const tools = toolSchemas();
    const messages = toMessages(history, message);
    const usage = { input: 0, output: 0 };
    let toolCalls = 0;
    const proposals = []; // additions prepared this message, for the confirm card
    let conflict = null; // an add_plan clash: shown as a choice card
    const withProposal = (out) => {
        if (proposals.length) return { ...out, proposal: { items: proposals } };
        // a clash: the card says it all, so the reply is the same short line
        if (conflict) {
            return {
                ...out,
                reply: conflict.question,
                clarify: {
                    raw: conflict.kind ? "need-title" : conflict.plan ? "end-time" : conflict.memo ? "memo-desc" : "conflict",
                    original: message,
                    question: conflict.question,
                    options: conflict.options || [],
                    memo: conflict.memo,
                    plan: conflict.plan,
                    kind: conflict.kind,
                },
            };
        }
        return out;
    };
    const trace = []; // per round: stop reason + block types (never text)
    const record = (u) => Promise.all([
        budget.recordAi(u),
        ctx.user ? budget.recordUserTokens(ctx.user, ctx.ip, u) : null,
    ]);
    const deadline = Date.now() + TOTAL_MS;
    const log = (extra = "") => console.log(`[Assistant] claude rounds=${trace.length} tools=${toolCalls} trace=${trace.join("|")}${extra}`);
    // spent tokens are recorded; the person's message is handed back (controller sees failed)
    // prepared additions must still reach the confirm card, even if the final words don't come
    const addedReply = () => withProposal({ reply: "Shall I add this?", actions: [], usage });
    const giveUp = async (why) => {
        await record(usage);
        log(` gaveup=${why}`);
        if (proposals.length) return addedReply();
        return { failed: true, status: 503, message: NO_ANSWER, usage };
    };

    const forceTool = wantsAdd(message, history);
    try {
        for (let round = 0; round <= MAX_TOOL_CALLS; round += 1) {
            const timeLeft = deadline - Date.now();
            if (round > 0 && timeLeft < MIN_CALL_MS) return giveUp("time");
            const lastRound = toolCalls >= MAX_TOOL_CALLS || timeLeft < MIN_CALL_MS * 3
                || usage.input + usage.output >= MESSAGE_TOKEN_CAP;
            const res = await createMessage({
                system,
                tools,
                // an add request: a tool on the first step (no question in words)
                tool_choice: lastRound ? { type: "none" } : round === 0 && forceTool ? { type: "any" } : { type: "auto" },
                messages,
            }, { timeout: timeLeft });
            usage.input += (res.usage?.input_tokens ?? 0)
                + (res.usage?.cache_creation_input_tokens ?? 0)
                + (res.usage?.cache_read_input_tokens ?? 0);
            usage.output += res.usage?.output_tokens ?? 0;
            trace.push(`${res.stop_reason}:${(res.content || []).map((b) => b.type).join("+") || "none"}`);

            const calls = (res.content || []).filter((b) => b.type === "tool_use");
            if (res.stop_reason === "refusal") {
                await record(usage);
                log();
                return { reply: REFUSED, actions: [], usage };
            }
            if (res.stop_reason !== "tool_use" || !calls.length || lastRound) {
                let text = textOf(res.content);
                if (!text) return giveUp("no-text"); // e.g. thinking used the whole max_tokens
                if (res.stop_reason === "max_tokens") text = `${text.replace(/[\s.,;:]+$/, "")}…`;
                await record(usage);
                log();
                return withProposal({ reply: text, actions: [], usage });
            }

            messages.push({ role: "assistant", content: res.content });
            const results = [];
            for (const call of calls) {
                toolCalls += 1;
                const isWrite = WRITE_TOOLS.has(call.name);
                let out;
                if (toolCalls > MAX_TOOL_CALLS) {
                    out = { ok: false, error: "Tool limit reached; answer with what you have." };
                } else if (isWrite && proposals.length >= MAX_WRITES) {
                    out = { ok: false, error: `At most ${MAX_WRITES} additions per message; tell the user to send the rest separately.` };
                } else if (isWrite) {
                    // never saved here: prepared for the person's confirm button
                    // "replace" / "skip_description" are only ever set by the person's own click
                    const { replace: _r, skip_description: _s, allow_duplicate: _d, ...input } = call.input || {};
                    const prep = await prepareWrite(call.name, input, ctx);
                    // a clash, or a memo with only a title: shown as a choice card
                    if (!prep.ok && (prep.error === "conflict" || prep.error === "needs_description" || prep.error === "duplicate") && prep.data?.options) conflict = prep.data;
                    // a plan with only a start: "What time will it end?" (no card)
                    if (!prep.ok && prep.error === "needs_end" && prep.data?.plan) conflict = prep.data;
                    // no real title ("<UNKNOWN>"): ask for it
                    if (!prep.ok && prep.error === "needs_title" && prep.data?.kind) conflict = prep.data;
                    if (prep.ok) {
                        proposals.push(prep.item);
                        out = { ok: true, data: { prepared: prep.item.label, when: prep.item.when, note: "Not added yet: the user confirms with a button. Ask them to confirm in one short line." } };
                    } else {
                        out = prep;
                    }
                } else {
                    out = await ctx.runTool(call.name, call.input, ctx);
                }
                const body = compact(out.ok ? out.data : { error: out.error, ...(out.data || {}) }).slice(0, MAX_TOOL_RESULT_CHARS);
                results.push({ type: "tool_result", tool_use_id: call.id, content: body, is_error: !out.ok });
            }
            messages.push({ role: "user", content: results });
        }
        return giveUp("rounds");
    } catch (err) {
        // failed calls aren't charged; if nothing was spent, the message doesn't count either
        if (usage.input || usage.output) await record(usage).catch(() => {});
        else await slot.release().catch(() => {});
        // the network cause too (ENOTFOUND, ECONNRESET, ENETUNREACH, ETIMEDOUT…): codes only, never message text
        const cause = err?.cause?.code || err?.cause?.cause?.code || err?.cause?.name || "";
        console.error(`[Assistant] claude error status=${err?.status ?? "?"} type=${err?.error?.error?.type ?? err?.name ?? "?"}${cause ? ` cause=${cause}` : ""}`);
        if (proposals.length) return addedReply();
        return { failed: true, ...friendlyError(err) };
    }
}

module.exports = { reply, _toMessages: toMessages };
