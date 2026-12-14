// Limits that keep the assistant cheap. Layers (see context/ai-assistant-plan.md):
//   1. Anthropic console: prepaid credits, auto-reload off, monthly limit (outside the app)
//   2. ASSISTANT_ENABLED kill switch
//   3. app-wide AI messages per day   (ASSISTANT_GLOBAL_DAILY_LIMIT, default 100)
//   4. app-wide AI tokens per month   (ASSISTANT_MONTHLY_TOKEN_CAP, default 300,000)
//   5. per person per day: guests 3 (per account AND per network), signed-in 10
//   6. per minute: middleware/rateLimiter.js assistantLimiter
//
// Slots are taken atomically before the work and handed back if the reply
// fails, so two quick requests can't both slip past a limit.

const crypto = require("crypto");
const AssistantUsage = require("../models/assistantUsageModel.js");
const AssistantBudget = require("../models/assistantBudgetModel.js");
const { DEFAULT_APP_TIME_ZONE } = require("../utils/resetCycle.js");

// Two daily allowances per person (decided with the owner, 2026-12-15):
//   free - questions the rules engine answers (no AI cost): guests 5, signed-in 15
//   ai   - answers that need Claude:                        guests 3, signed-in 10
// Guests are counted per account AND per network for both.
const LIMITS = {
    free: { guest: 5, user: 15 },
    ai: { guest: 3, user: 10 },
};
const KINDS = Object.keys(LIMITS);

const DAY_MS = 24 * 60 * 60 * 1000;

const numberEnv = (name, fallback) => {
    const n = Number(process.env[name]);
    return Number.isFinite(n) && n >= 0 && String(process.env[name] ?? "").trim() !== "" ? n : fallback;
};
const globalDailyLimit = () => numberEnv("ASSISTANT_GLOBAL_DAILY_LIMIT", 100);
const monthlyTokenCap = () => numberEnv("ASSISTANT_MONTHLY_TOKEN_CAP", 300000);
const isEnabled = () => String(process.env.ASSISTANT_ENABLED || "").trim().toLowerCase() === "true";

// AI answers also have a daily TOKEN allowance per person, because one heavy
// answer can cost several light ones (typical ~3,500 tokens, worst ~12,000).
// Whichever runs out first (answers or tokens) stops AI answers for the day.
// Sized for the answer counts (~4,500 tokens each, measured) plus headroom:
// guests 3 answers -> 15,000; signed-in 10 answers -> 50,000. People see this
// as a ring ("AI today: 42% used"), not as counts.
const TOKEN_LIMITS = { guest: 15000, user: 50000 };
const TOKEN_ENV = { guest: "ASSISTANT_GUEST_DAILY_TOKENS", user: "ASSISTANT_USER_DAILY_TOKENS" };
const tokenLimitOf = (isGuest) => {
    const who = isGuest ? "guest" : "user";
    return numberEnv(TOKEN_ENV[who], TOKEN_LIMITS[who]);
};

// local testing only: raise the per-person limits (leave unset on Render)
const LIMIT_ENV = {
    free: { guest: "ASSISTANT_GUEST_FREE_LIMIT", user: "ASSISTANT_USER_FREE_LIMIT" },
    ai: { guest: "ASSISTANT_GUEST_DAILY_LIMIT", user: "ASSISTANT_USER_DAILY_LIMIT" },
};
function limitOf(kind, isGuest) {
    const who = isGuest ? "guest" : "user";
    return numberEnv(LIMIT_ENV[kind][who], LIMITS[kind][who]);
}

// ----------------------------- keys -----------------------------

/** The app's calendar day (counters reset at midnight in the app time zone). */
function appDayKey(now = new Date()) {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: DEFAULT_APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);
}

/** IP -> a short keyed hash. Never store or log the raw IP. */
function networkKey(ip) {
    const secret = process.env.ASSISTANT_IP_SALT || process.env.JWT_SECRET;
    if (!ip || !secret) return null;
    // IPv6: one household / phone gets a whole block, so count the block
    // (the same /56 grouping express-rate-limit uses), not each address
    let network = String(ip);
    try {
        const { ipKeyGenerator } = require("express-rate-limit");
        if (typeof ipKeyGenerator === "function") network = ipKeyGenerator(network);
    } catch { /* keep the address as is */ }
    const hash = crypto.createHmac("sha256", secret).update(network).digest("hex").slice(0, 32);
    return `net:${hash}`;
}

const userKey = (user) => `user:${String(user._id)}`;
const dayExpiry = (now) => new Date(now.getTime() + 2 * DAY_MS);

// ----------------------------- slots -----------------------------

/** Atomically count one more for `key` today if under `limit`. true = taken. */
async function take(key, dayKey, limit, now) {
    try {
        const doc = await AssistantUsage.findOneAndUpdate(
            { key, dayKey, count: { $lt: limit } },
            { $inc: { count: 1 }, $setOnInsert: { expiresAt: dayExpiry(now) } },
            { upsert: true, new: true },
        );
        return Boolean(doc);
    } catch (err) {
        // the row exists but is full: the filter missed and the upsert hit the unique index
        if (err?.code === 11000) return false;
        throw err;
    }
}

async function giveBack(key, dayKey) {
    await AssistantUsage.updateOne({ key, dayKey, count: { $gt: 0 } }, { $inc: { count: -1 } });
}

function limitMessage(kind, isGuest) {
    const n = limitOf(kind, isGuest);
    if (kind === "free") {
        return isGuest
            ? `You've used today's ${n} quick questions. The helper is back tomorrow, or sign up for more.`
            : `You've used today's ${n} quick questions. The helper is back tomorrow.`;
    }
    return isGuest
        ? `You've used today's ${n} AI answers. Quick questions like "What's left today?" still work, or sign up for ${limitOf("ai", false)} a day.`
        : `You've used today's ${n} AI answers. Quick questions like "What's left today?" still work.`;
}

/** The counter keys for one person and kind: their account, plus their network for guests. */
function keysFor(kind, user, ip) {
    const keys = [`${kind}|${userKey(user)}`];
    if (user?.isGuest) {
        const net = networkKey(ip);
        if (net) keys.push(`${kind}|${net}`);
    }
    return keys;
}

/**
 * Takes one of this person's `kind` ("free" or "ai") messages for today.
 * -> { ok: true, release } | { ok: false, status: 429, message }
 * Call release() if the reply fails, so the message doesn't count.
 */
async function takeUserSlot(user, ip, now = new Date(), kind = "ai") {
    if (!KINDS.includes(kind)) throw new Error(`Unknown limit kind ${kind}`);
    const dayKey = appDayKey(now);
    const isGuest = Boolean(user?.isGuest);
    const limit = limitOf(kind, isGuest);

    const taken = [];
    for (const key of keysFor(kind, user, ip)) {
        if (!(await take(key, dayKey, limit, now))) {
            await Promise.all(taken.map((k) => giveBack(k, dayKey)));
            return { ok: false, status: 429, kind, message: limitMessage(kind, isGuest) };
        }
        taken.push(key);
    }
    let released = false;
    return {
        ok: true,
        kind,
        release: async () => {
            if (released) return;
            released = true;
            await Promise.all(taken.map((k) => giveBack(k, dayKey)));
        },
    };
}

// ----------------------------- per-person AI tokens -----------------------------

const tokenKeys = (user, ip) => keysFor("tok", user, ip);

/** Has this person any AI tokens left today? -> { ok } | { ok: false, status: 429, message } */
async function checkUserTokens(user, ip, now = new Date()) {
    const isGuest = Boolean(user?.isGuest);
    const limit = tokenLimitOf(isGuest);
    const rows = await AssistantUsage.find({ key: { $in: tokenKeys(user, ip) }, dayKey: appDayKey(now) }, "count").lean();
    const used = rows.reduce((max, r) => Math.max(max, r.count || 0), 0);
    if (used < limit) return { ok: true };
    return {
        ok: false,
        status: 429,
        message: `You've used today's AI allowance. Quick questions like "What's left today?" still work${isGuest ? ", or sign up for more" : ""}.`,
    };
}

/** After an AI answer: add its tokens to this person's day (account, and network for guests). */
async function recordUserTokens(user, ip, usage, now = new Date()) {
    const tokens = Math.max(0, Number(usage?.input) || 0) + Math.max(0, Number(usage?.output) || 0);
    if (!tokens) return;
    const dayKey = appDayKey(now);
    await Promise.all(tokenKeys(user, ip).map((key) => AssistantUsage.updateOne(
        { key, dayKey },
        { $inc: { count: tokens }, $setOnInsert: { expiresAt: dayExpiry(now) } },
        { upsert: true },
    )));
}

/**
 * What's left today:
 * { free: { limit, remaining }, ai: { limit, remaining }, aiTokens: { limit, used, percentLeft } }
 */
async function remainingFor(user, ip, now = new Date()) {
    const dayKey = appDayKey(now);
    const isGuest = Boolean(user?.isGuest);
    const all = [...KINDS.flatMap((kind) => keysFor(kind, user, ip)), ...tokenKeys(user, ip)];
    const rows = await AssistantUsage.find({ key: { $in: all }, dayKey }, "key count").lean();
    const out = {};
    for (const kind of KINDS) {
        const limit = limitOf(kind, isGuest);
        const used = rows
            .filter((r) => r.key.startsWith(`${kind}|`))
            .reduce((max, r) => Math.max(max, r.count || 0), 0);
        out[kind] = { limit, remaining: Math.max(0, limit - used) };
    }
    const tokenLimit = tokenLimitOf(isGuest);
    const tokensUsed = rows.filter((r) => r.key.startsWith("tok|")).reduce((max, r) => Math.max(max, r.count || 0), 0);
    out.aiTokens = {
        limit: tokenLimit,
        used: tokensUsed,
        percentLeft: tokenLimit ? Math.max(0, Math.round(100 * (1 - tokensUsed / tokenLimit))) : 0,
    };
    // out of tokens means out of AI answers too, whatever the count says
    if (tokensUsed >= tokenLimit) out.ai.remaining = 0;
    return out;
}

// ----------------------------- AI budget -----------------------------

const monthKey = (now) => `month:${appDayKey(now).slice(0, 7)}`;
const dayKeyFor = (now) => `day:${appDayKey(now)}`;
const RESTING = "The helper is resting for now. Please try again later.";

/**
 * Before each AI call: kill switch, monthly token cap, then atomically takes
 * one of today's app-wide AI messages.
 * -> { ok: true, release } | { ok: false, status, message }
 */
async function takeAiSlot(now = new Date()) {
    if (!isEnabled()) return { ok: false, status: 503, message: RESTING };
    if (!process.env.ANTHROPIC_API_KEY) return { ok: false, status: 503, message: RESTING };

    const month = await AssistantBudget.findOne({ key: monthKey(now) }, "tokens").lean();
    if ((month?.tokens ?? 0) >= monthlyTokenCap()) {
        return { ok: false, status: 503, message: "The helper is resting until next month." };
    }

    const limit = globalDailyLimit();
    const key = dayKeyFor(now);
    let doc = null;
    try {
        doc = await AssistantBudget.findOneAndUpdate(
            { key, messages: { $lt: limit } },
            { $inc: { messages: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + 7 * DAY_MS) } },
            { upsert: true, new: true },
        );
    } catch (err) {
        if (err?.code !== 11000) throw err;
    }
    if (!doc) return { ok: false, status: 429, message: "The helper is very busy today. Please try again tomorrow." };

    let released = false;
    return {
        ok: true,
        release: async () => {
            if (released) return;
            released = true;
            await AssistantBudget.updateOne({ key, messages: { $gt: 0 } }, { $inc: { messages: -1 } });
        },
    };
}

/** After an AI call: add its tokens to the month (and today, for the owner's report). */
async function recordAi(usage, now = new Date()) {
    const input = Math.max(0, Number(usage?.input) || 0);
    const output = Math.max(0, Number(usage?.output) || 0);
    if (!input && !output) return;
    const inc = { inputTokens: input, outputTokens: output, tokens: input + output };
    await Promise.all([
        AssistantBudget.updateOne(
            { key: monthKey(now) },
            { $inc: { ...inc, messages: 1 } },
            { upsert: true },
        ),
        AssistantBudget.updateOne({ key: dayKeyFor(now) }, { $inc: inc }),
    ]);
}

/** Owner report: this month's and today's AI use. */
async function budgetReport(now = new Date()) {
    const [month, day] = await Promise.all([
        AssistantBudget.findOne({ key: monthKey(now) }).lean(),
        AssistantBudget.findOne({ key: dayKeyFor(now) }).lean(),
    ]);
    return {
        enabled: isEnabled(),
        engine: process.env.ASSISTANT_ENGINE || "hybrid",
        month: { key: monthKey(now).slice(6), tokens: month?.tokens ?? 0, cap: monthlyTokenCap(), aiMessages: month?.messages ?? 0 },
        today: { key: appDayKey(now), aiMessages: day?.messages ?? 0, limit: globalDailyLimit(), tokens: day?.tokens ?? 0 },
    };
}

module.exports = {
    LIMITS,
    TOKEN_LIMITS,
    limitOf,
    tokenLimitOf,
    checkUserTokens,
    recordUserTokens,
    isEnabled,
    appDayKey,
    networkKey,
    takeUserSlot,
    remainingFor,
    takeAiSlot,
    recordAi,
    budgetReport,
};
