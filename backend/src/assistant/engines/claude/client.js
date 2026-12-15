// The Anthropic client. The API key stays on the server (backend/.env and
// Render's Environment only); it is never sent to the browser or logged.
//
// ABSOLUTE RULE (owner's decision, 2026-12-14): this app only ever uses a
// Haiku model. Never a larger one (Sonnet, Opus, Fable, Mythos or anything
// else). ASSISTANT_MODEL may pick another Haiku version; anything that isn't
// Haiku is refused and the default Haiku is used instead.
// See context/AI_CONTEXT.md -> AI Assistant Feature: Billing and Cost Rules.

const Anthropic = require("@anthropic-ai/sdk");
const dns = require("node:dns");

// In Docker, a host's IPv6 address is often unreachable: trying it first makes
// a fresh connection fail fast ("couldn't connect"). Look up IPv4 first.
dns.setDefaultResultOrder("ipv4first");

const DEFAULT_MODEL = "claude-haiku-5-5";
const HAIKU_ONLY = /^claude-haiku-[a-z0-9.-]+$/;
// Thinking is OFF (Haiku 5.5 guide: thinking: { type: "disabled" }, allowed at
// low / medium / high effort). Todo-kun's questions are short and the tools do
// the lookups, so thinking only added output tokens, time and blank answers.
// max_tokens stays roomy; the prompt keeps replies to 1-3 sentences.
const MAX_TOKENS = 800;
const EFFORT = "low";
const THINKING = { type: "disabled" };
const TIMEOUT_MS = 20000;

function modelName() {
    const wanted = String(process.env.ASSISTANT_MODEL || "").trim();
    if (!wanted) return DEFAULT_MODEL;
    if (HAIKU_ONLY.test(wanted)) return wanted;
    console.error(`[Assistant] ASSISTANT_MODEL is not a Haiku model; using ${DEFAULT_MODEL} (Haiku only, by rule).`);
    return DEFAULT_MODEL;
}

let client = null;
function getClient() {
    if (!process.env.ANTHROPIC_API_KEY) return null;
    if (!client) {
        const Ctor = Anthropic.default || Anthropic;
        client = new Ctor({
            apiKey: process.env.ANTHROPIC_API_KEY,
            maxRetries: 0, // no retries: fail fast, never pay twice
            timeout: TIMEOUT_MS,
        });
    }
    return client;
}

/** One Messages API call. The model is always checked against the Haiku-only rule. */
async function createMessage(params, { timeout = TIMEOUT_MS } = {}) {
    const c = getClient();
    if (!c) throw Object.assign(new Error("No API key"), { status: 503 });
    const model = modelName();
    if (!HAIKU_ONLY.test(model)) throw new Error("Haiku only"); // belt and braces
    return c.messages.create({
        ...params,
        model,
        max_tokens: Math.min(params.max_tokens ?? MAX_TOKENS, MAX_TOKENS),
        output_config: { effort: EFFORT },
        thinking: THINKING,
    }, { timeout: Math.max(1000, Math.min(timeout, TIMEOUT_MS)) });
}

module.exports = { createMessage, modelName, MAX_TOKENS, HAIKU_ONLY, DEFAULT_MODEL };
