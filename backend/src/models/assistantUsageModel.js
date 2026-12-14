// ============================================================================
// assistantUsageModel.js: how many assistant messages one key sent on one day.
//   key: "user:<id>" for every account, and "net:<hash>" for guests, so a
//        visitor who logs out and opens a new guest notebook still shares one
//        daily allowance per network. The hash is an HMAC of the IP with a
//        server secret; the raw IP is never stored.
// Rows delete themselves (TTL index) a day after their day ends.
// ============================================================================
const mongoose = require("mongoose");

const assistantUsageSchema = new mongoose.Schema({
    key: { type: String, required: true },
    dayKey: { type: String, required: true }, // YYYY-MM-DD in the app time zone
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
});

assistantUsageSchema.index({ key: 1, dayKey: 1 }, { unique: true });
assistantUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("AssistantUsage", assistantUsageSchema);
