// ============================================================================
// assistantController.js: Todo-kun, the in-app AI helper (mascot: a boy with round glasses).
//   POST /api/assistant         { message, history?, timeZone? } -> { reply, actions, clarify?, remaining }
//   POST /api/assistant/confirm { items } -> { reply, actions }  (the person clicked "Add")
//   GET  /api/assistant/status  -> { enabled, remaining?, maxLength, isGuest }
// remaining = { free: { limit, remaining }, ai: { limit, remaining } }:
//   free = quick questions the rules engine answers, ai = answers from Claude.
//   GET  /api/assistant/budget  -> owner-only AI spend report (404 for everyone else)
// Plan: context/ai-assistant-plan.md. Logs hold counts only, never message text.
// ============================================================================
const { getEngine } = require("../assistant/engines/index.js");
const { runTool, dayContext, prepareWrite, WRITE_TOOLS } = require("../assistant/tools.js");
const budget = require("../assistant/budget.js");
const { callController } = require("../assistant/callController.js");
const dailyPlanController = require("./dailyPlanController.js");

const MAX_MESSAGE = 300;
const HISTORY_TURNS = 4;
const HISTORY_CHARS = 1500;
const RESTING = "Todo-kun is resting for now. Please try again later.";

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

/** A clarify question we sent earlier, echoed back by the client: keep only its known, small fields. */
function cleanClarify(c) {
    if (!c || typeof c !== "object" || !Array.isArray(c.options)) return undefined;
    const options = c.options.slice(0, 4)
        .map((o) => {
            const clean = { label: str(o?.label, 60), message: str(o?.message, MAX_MESSAGE + 20) };
            const description = str(o?.description, 120);
            if (description) clean.description = description;
            return clean;
        })
        .filter((o) => o.label && o.message);
    const raw = str(c.raw, 60);
    const original = str(c.original, MAX_MESSAGE);
    // "What should the memo be called?": no options, just the kind
    if (raw === "need-title") {
        const kind = ["task", "plan", "memo"].includes(c.kind) ? c.kind : null;
        return kind && original ? { raw, original, options: [], kind } : undefined;
    }
    // "What time will it end?": no options, just the plan waiting for its end
    if (raw === "end-time") {
        const p = c.plan || {};
        const ok = /^\d{4}-\d{2}-\d{2}$/.test(p.date) && /^\d{2}:\d{2}$/.test(p.start) && str(p.title, 60);
        return ok && original ? { raw, original, options: [], plan: { title: str(p.title, 60), date: p.date, start: p.start, ...(p.both ? { both: true } : {}) } } : undefined;
    }
    if (!raw || !original || options.length < 2) return undefined;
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
                prepareWrite,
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
            proposal: out.proposal?.items?.length ? { items: out.proposal.items.slice(0, 3) } : undefined,
            remaining: left ?? undefined,
        });
    } catch (err) {
        await releaseAll();
        console.error("[Assistant] reply failed:", err?.message);
        return res.status(500).json({ message: "Todo-kun tripped over something. Please try again." });
    }
};

// --------------------------- CONFIRM (the "Add" button) ---------------------------
// Saves what Todo-kun prepared, after the person clicked Add on the confirm
// card. No AI call and it doesn't use up a message. Each item goes through the
// same checks again (a plan is re-checked for clashes), then the app's own
// create controller.
const DESCRIBE = {
    task: (a) => `the task "${a.label}"`,
    plan: (a) => `"${a.label}" to your planner`,
    memo: (a) => `the memo "${a.label}"`,
};

exports.confirmActions = async (req, res) => {
    if (!budget.isEnabled()) return res.status(503).json({ message: RESTING, enabled: false });
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 3) : [];
    if (!items.length || items.some((i) => !i || !WRITE_TOOLS.has(i.tool) || typeof i.input !== "object")) {
        return res.status(400).json({ message: "Nothing to add." });
    }
    const ctx = {
        user: req.user,
        timeZone: typeof req.body?.timeZone === "string" ? req.body.timeZone.slice(0, 64) : undefined,
        now: new Date(),
    };
    try {
        // check all of them first: times changed on the card can now clash.
        // Then nothing is saved and the clash card comes back; every choice
        // on it keeps the other items.
        const checks = [];
        for (const item of items) checks.push(await prepareWrite(item.tool, item.input, ctx));
        const clashAt = checks.findIndex((c) => !c.ok && c.error === "conflict" && c.data?.options?.length);
        if (clashAt >= 0) {
            const others = checks.filter((c, i) => i !== clashAt && c.ok).map((c) => c.item);
            const clash = checks[clashAt].data;
            const options = clash.options.map((o) => (o.proposal ? { ...o, proposal: { items: [...o.proposal.items, ...others] } } : o));
            return res.json({
                reply: clash.question,
                actions: [],
                clarify: { raw: "conflict", original: String(items[clashAt].input?.title || ""), question: clash.question, options },
            });
        }

        const actions = [];
        const problems = [];
        for (const item of items) {
            const out = await runTool(item.tool, item.input, ctx);
            if (out.ok && out.action) actions.push(out.action);
            else problems.push(out.error === "conflict" ? out.data?.message : `${String(item.input?.title || "One item")}: ${out.error}`);
        }
        const added = actions.map((a) => (DESCRIBE[a.type] || ((x) => `"${x.label}"`))(a));
        const reply = [
            added.length ? `Done! Added ${added.join(" and ")}.` : "",
            problems.length ? `I couldn't add everything: ${problems.join(" ")}` : "",
        ].filter(Boolean).join(" ");
        console.log(`[Assistant] confirm added=${actions.length} failed=${problems.length}`);
        return res.json({ reply, actions });
    } catch (err) {
        console.error("[Assistant] confirm failed:", err?.message);
        return res.status(500).json({ message: "Todo-kun tripped over something. Please try again." });
    }
};

// --------------------------- UNDO A PLAN ---------------------------
// POST /api/assistant/undo-plan { date, planId, restore: [{ id, title, … }] }
// Undo for a plan that trimmed or removed others ("Use the new plan"): the new
// plan goes, then each old plan gets its own times back (trimmed ones keep
// their id; removed ones are planned again). Only the person's own day.
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
exports.undoPlan = async (req, res) => {
    const { date, planId } = req.body || {};
    const restore = Array.isArray(req.body?.restore) ? req.body.restore.slice(0, 6) : [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !/^[a-f\d]{24}$/i.test(String(planId))) {
        return res.status(400).json({ message: "Nothing to undo." });
    }
    const valid = restore.every((p) => p && HHMM.test(p.startTime) && HHMM.test(p.endTime) && str(p.title, 100));
    if (!valid) return res.status(400).json({ message: "Nothing to undo." });
    const user = req.user;
    try {
        // 1. the plan Todo-kun added (already deleted in the app is fine)
        const gone = await callController(dailyPlanController.deletePlan, { user, params: { date, planId } });
        if (gone.status >= 400 && gone.status !== 404) return res.status(gone.status).json(gone.data);

        // 2. the old plans, back to their own times
        const day = await callController(dailyPlanController.getDailyPlan, { user, params: { date } });
        const now = new Map((day.data?.dailyPlan || []).map((p) => [String(p._id), p]));
        for (const p of restore) {
            const still = p.id && now.get(String(p.id));
            if (still) {
                if (still.startTime !== p.startTime || still.endTime !== p.endTime) {
                    await callController(dailyPlanController.updatePlanTime, {
                        user,
                        params: { date, planId: String(p.id) },
                        body: { startTime: p.startTime, endTime: p.endTime },
                    });
                }
            } else {
                await callController(dailyPlanController.createDailyPlanEntry, {
                    user,
                    body: {
                        date,
                        title: str(p.title, 100),
                        description: str(p.description, 500),
                        startTime: p.startTime,
                        endTime: p.endTime,
                        category: p.category,
                        containerColor: /^#[0-9a-f]{6}$/i.test(String(p.containerColor)) ? p.containerColor : "#ffffff",
                    },
                });
            }
        }
        return res.json({ message: "Undone" });
    } catch (err) {
        console.error("[Assistant] undo plan failed:", err?.message);
        return res.status(500).json({ message: "Couldn't undo that. Please try again." });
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
