// ============================================================================
// assistantBudgetModel.js: app-wide AI spend counters (AI calls only; the
// free rules engine never touches these).
//   key "month:YYYY-MM"  -> tokens and AI messages this month (monthly cap)
//   key "day:YYYY-MM-DD" -> AI messages today, across everyone (daily cap)
// Day rows expire after a few days; month rows are kept as a small spend log.
// ============================================================================
const mongoose = require("mongoose");

const assistantBudgetSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    messages: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    tokens: { type: Number, default: 0 }, // input + output
    expiresAt: { type: Date, default: null },
});

assistantBudgetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("AssistantBudget", assistantBudgetSchema);
