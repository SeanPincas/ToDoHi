// Picks the assistant engine from ASSISTANT_ENGINE:
//   rules  - the free rule-based engine only
//   hybrid - rules first, then Claude for anything they don't catch (default)
//   claude - Claude for everything
//
// Every engine: reply({ message, history, ctx }) -> { reply, actions, clarify?, usage?, engine }
// To swap the AI provider, add engines/<name>/ with the same reply() and
// register it below. To remove AI entirely, use ASSISTANT_ENGINE=rules or
// delete engines/claude/ and its line here.

const rules = require("./rules/index.js");

function loadClaude() {
    try {
        return require("./claude/index.js");
    } catch (err) {
        if (err?.code !== "MODULE_NOT_FOUND") console.error("[Assistant] Claude engine failed to load:", err?.message);
        return null; // not added yet (Phase 2.6) or removed
    }
}

const ENGINE_NAMES = ["rules", "hybrid", "claude"];

function engineName() {
    const name = String(process.env.ASSISTANT_ENGINE || "hybrid").trim().toLowerCase();
    return ENGINE_NAMES.includes(name) ? name : "hybrid";
}

/** A rules answer uses one of the person's free quick questions (asking AM/PM doesn't). */
async function chargeFree(out, args) {
    if (out.clarify || !args.ctx.takeSlot) return { ...out, engine: "rules" };
    const slot = await args.ctx.takeSlot("free");
    if (!slot.ok) return { failed: true, status: slot.status, message: slot.message, engine: "rules" };
    return { ...out, engine: "rules" };
}

async function rulesOnly(args) {
    const out = await rules.reply(args);
    if (out.matched) return chargeFree(out, args);
    return { reply: rules.FALLBACK_TEXT, actions: [], engine: "rules" };
}

async function hybrid(args) {
    const out = await rules.reply(args);
    if (out.matched) return chargeFree(out, args);
    const claude = loadClaude();
    if (!claude) return { reply: rules.FALLBACK_TEXT, actions: [], engine: "rules" };
    // a typed clarification answer has been folded into out.message
    return { ...(await claude.reply({ ...args, message: out.message ?? args.message })), engine: "claude" };
}

async function claudeOnly(args) {
    const claude = loadClaude();
    if (!claude) return rulesOnly(args);
    return { ...(await claude.reply(args)), engine: "claude" };
}

function getEngine() {
    const name = engineName();
    const reply = name === "rules" ? rulesOnly : name === "claude" ? claudeOnly : hybrid;
    return { name, reply };
}

module.exports = { getEngine, engineName };
