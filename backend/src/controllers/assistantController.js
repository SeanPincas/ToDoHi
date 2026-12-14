// ============================================================================
// assistantController.js: the in-app notebook helper.
//   POST /api/assistant         { message, history?, timeZone? } -> { reply, actions, clarify?, remaining }
//   GET  /api/assistant/status  -> { enabled, remaining?, maxLength, isGuest }
// remaining = { free: { limit, remaining }, ai: { limit, remaining } }:
//   free = quick questions the rules engine answers, ai = answers from Claude.
//   GET  /api/assistant/budget  -> owner-only AI spend report (404 for everyone else)
// Plan: context/ai-assistant-plan.md. Logs hold counts only, never message text.
// ============================================================================
const { getEngine } = require("../assistant/engines/index.js");
const { runTool, dayContext } = require("../assistant/tools.js");
const budget = require("../assistant/budget.js");

const MAX_MESSAGE = 300;
const HISTORY_TURNS = 4;
const HISTORY_CHARS = 1500;
const RESTING = "The helper is resting for now. Please try again later.";

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

/** A clarify question we sent earlier, echoed back by the client: keep only its known, small fields. */
function cleanClarify(c) {
    if (!c || typeof c !== "object" || !Array.isArray(c.options)) return undefined;
    const options = c.options.slice(0, 2)
        .map((o) => ({ label: str(o?.label, 40), message: str(o?.message, MAX_MESSAGE + 20) }))
        .filter((o) => o.label && o.message);
    const raw = str(c.raw, 60);
    const original = str(c.original, MAX_MESSAGE);
    if (!raw || !original || options.length !== 2) return undefined;
    return { raw, original, options };
}

/** Last few turns only, newest kept, ~1,500 characters in all. */
function cleanHistory(history) {
    if (!Array.isArray(history)) return [];
    const turns = [];
    let total = 0;
    for (const turn of history.slice(-HISTORY_TURNS).reverse()) {
        if (!turn || (turn.role !== "user" && turn.role !== "assistant")) continue;
        const text = str(turn.text, 600).trim();
        if (!text || total + text.length > HISTORY_CHARS) break;
        total += text.length;
        const clean = { role: turn.role, text };
        if (turn.role === "assistant") {
            const clarify = cleanClarify(turn.clarify);
            if (clarify) clean.clarify = clarify;
        }
        turns.unshift(clean);
    }
    return turns;
}

// --------------------------- SEND A MESSAGE ---------------------------
exports.sendMessage = async (req, res) => {
    if (!budget.isEnabled()) return res.status(503).json({ message: RESTING, enabled: false });

    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!message) return res.status(400).json({ message: "Type a message first." });
    if (message.length > MAX_MESSAGE) {
        return res.status(400).json({ message: `Messages can be up to ${MAX_MESSAGE} characters.` });
    }

    // engines take the right allowance ("free" or "ai") once they know who answers
    const taken = [];
    const takeSlot = async (kind) => {
        const slot = await budget.takeUserSlot(req.user, req.ip, new Date(), kind).catch((err) => {
            console.error("[Assistant] limit check failed:", err?.message);
            return { ok: false, status: 503, message: RESTING };
        });
        if (slot.ok) taken.push(slot);
        return slot;
    };
    const releaseAll = () => Promise.all(taken.map((s) => s.release().catch(() => {})));

    const started = Date.now();
    try {
        const engine = getEngine();
        const out = await engine.reply({
            message,
            history: cleanHistory(req.body?.history),
            ctx: {
                user: req.user,
                timeZone: typeof req.body?.timeZone === "string" ? req.body.timeZone.slice(0, 64) : undefined,
                now: new Date(),
                runTool,
                dayContext,
                takeSlot,
                ip: req.ip,
            },
        });

        // an engine that couldn't answer (AI resting, provider error): the message doesn't count
        if (out?.failed) {
            await releaseAll();
            console.log(`[Assistant] failed engine=${out.engine ?? engine.name} status=${out.status ?? 503} ms=${Date.now() - started}`);
            return res.status(out.status ?? 503).json({ message: out.message || RESTING });
        }

        // asking "9:00 AM or 9:00 PM?" is free: only the answered message counts
        if (out?.clarify) await releaseAll();

        const left = await budget.remainingFor(req.user, req.ip).catch(() => null);
        console.log(
            `[Assistant] ok engine=${out.engine ?? engine.name} in=${out.usage?.input ?? 0} out=${out.usage?.output ?? 0} ms=${Date.now() - started}`,
        );
        return res.json({
            reply: out.reply,
            actions: Array.isArray(out.actions) ? out.actions : [],
            clarify: out.clarify,
            remaining: left ?? undefined,
        });
    } catch (err) {
        await releaseAll();
        console.error("[Assistant] reply failed:", err?.message);
        return res.status(500).json({ message: "The helper tripped over something. Please try again." });
    }
};

// --------------------------- STATUS ---------------------------
// Cheap call the app makes to show or hide the helper button and the "N left" label.
exports.getStatus = async (req, res) => {
    if (!budget.isEnabled()) return res.json({ enabled: false });
    try {
        const remaining = await budget.remainingFor(req.user, req.ip);
        return res.json({ enabled: true, remaining, maxLength: MAX_MESSAGE, isGuest: Boolean(req.user?.isGuest) });
    } catch (err) {
        console.error("[Assistant] status failed:", err?.message);
        return res.json({ enabled: false });
    }
};

// --------------------------- OWNER BUDGET REPORT ---------------------------
// Only for emails listed in ASSISTANT_OWNER_EMAILS (comma-separated); 404 for everyone else.
exports.getBudget = async (req, res) => {
    const owners = String(process.env.ASSISTANT_OWNER_EMAILS || "")
        .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
    const email = String(req.user?.email || "").toLowerCase();
    if (!email || req.user?.isGuest || !owners.includes(email)) return res.status(404).json({ message: "Not found" });
    try {
        return res.json(await budget.budgetReport());
    } catch (err) {
        return res.status(500).json({ message: "Could not read the budget", error: err.message });
    }
};

// exported for tests
exports._cleanHistory = cleanHistory;
