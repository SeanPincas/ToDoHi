// ============================================================================
// File Name: scheduler.js
// Purpose:
// - Orchestrates scheduled backend jobs.
// - Owns task expiry, per-user reset-cycle handling, and archive cleanup.
// - Should coordinate time-based jobs, not become the single home of every
//   date utility used elsewhere in the repeat/archive domain.
// ============================================================================

const cron = require("node-cron");
const Task = require("../models/taskModel.js");
const User = require("../models/userModel.js");
const { runDailyStats } = require("./dailyStats.js");
const { cleanupExpiredTaskArchives } = require("./taskArchiveCleanup.js");
const { computeRepeatCycleKey } = require("./resetCycle.js");
const { archiveExpiredReviewWindowTasks } = require("./taskArchiveSync.js");
const { cleanupExpiredGuests } = require("./guestAccounts.js");

// ============================================================================
// JOB #1: EXPIRE TASKS
// Rule:
//   - status === "pending"
//   - deadline exists
//   - deadline <= now
// ============================================================================
async function expireTasks(now) {
    const res = await Task.updateMany(
        {
            status: "pending",
            deadline: { $exists: true, $ne: null, $lte: now }
        },
        {
            $set: { status: "failed", isExpired: true, failedAt: now, completedAt: null }
        }
    );

    // quiet when nothing expired: the tick runs every 5 minutes
    const expired = res.modifiedCount ?? res.nModified ?? 0;
    if (expired > 0) console.log(`[Scheduler] Task Expiry @ ${now.toISOString()} | Missed: ${expired}`);
}

// ============================================================================
// JOB #2: PER-USER DAILY RESET
// - Finds the users whose reset boundary has been crossed since their last
//   reset (each user has their own reset hour)
// - Marks them reset for this cycle, then runs their daily stats ONCE, for
//   those users only (stats are idempotent, so a crash mid-way is safe to rerun)
// ============================================================================
async function handleDailyReset(now) {
    const users = await User.find({}, "_id preference.resetHour lastResetCycleKey").lean();

    const due = [];
    for (const user of users) {
        const cycleKey = computeRepeatCycleKey(user.preference?.resetHour ?? 0, now);
        if (user.lastResetCycleKey !== cycleKey) due.push({ _id: user._id, cycleKey });
    }
    if (!due.length) return;

    await User.bulkWrite(
        due.map(({ _id, cycleKey }) => ({
            updateOne: { filter: { _id }, update: { $set: { lastResetCycleKey: cycleKey } } }
        }))
    );

    const updated = await runDailyStats(due.map(({ _id }) => _id));

    // one line per tick: "3 users -> 2026-12-12@0, 1 user -> 2026-12-12@6"
    const byCycle = new Map();
    for (const { cycleKey } of due) byCycle.set(cycleKey, (byCycle.get(cycleKey) ?? 0) + 1);
    const summary = [...byCycle]
        .map(([key, count]) => `${count} ${count === 1 ? "user" : "users"} -> ${key}`)
        .join(", ");
    console.log(`[Scheduler] Daily reset: ${summary} | stats updated: ${updated}`);
}

// ============================================================================
// JOB #3: CLEAN EXPIRED TASK ARCHIVES
// Rule:
//   - retentionDeleteAt exists
//   - retentionDeleteAt <= now
// ============================================================================
async function cleanupTaskArchives(now) {
    const { deletedCount } = await cleanupExpiredTaskArchives(now);

    if (deletedCount > 0) console.log(`[Scheduler] Task Archive Cleanup @ ${now.toISOString()} | Deleted: ${deletedCount}`);
}

// ============================================================================
// JOB #4: ARCHIVE STALE REVIEW-WINDOW TASKS
// Rule:
//   - status === "completed" or "failed"
//   - task event time is older than the active "yesterday" review window
// ============================================================================
async function syncTaskArchives(now) {
    const { archivedCount } = await archiveExpiredReviewWindowTasks(now);

    if (archivedCount > 0) console.log(`[Scheduler] Task Archive Sync @ ${now.toISOString()} | Archived: ${archivedCount}`);
}

// ============================================================================
// MAIN SCHEDULER TICK
// ============================================================================
async function schedulerTick() {
    try {
        const now = new Date();

        // 1. Expire overdue tasks
        await expireTasks(now);

        // 2. Handle per-user daily reset
        await handleDailyReset(now);

        // 3. Move stale completed/failed live tasks into archive
        await syncTaskArchives(now);

        // 4. Clean expired task archives
        await cleanupTaskArchives(now);

        // 5. Delete expired guest notebooks and everything in them
        await cleanupExpiredGuests(now);

    } catch (err) {
        console.error("[Scheduler] Error:", err);
    }
}

// ============================================================================
// START SCHEDULER
// ============================================================================
function startScheduler(options = {}) {
    const {
        enabled = true,
        schedule = "*/5 * * * *"
    } = options;

    if (!enabled) {
        console.log("[Scheduler] Disabled.");
        return;
    }

    schedulerTick();

    cron.schedule(
        schedule,
        schedulerTick,
        {
            scheduled: true,
            timezone: "Asia/Manila"
        }
    );

    console.log(`[Scheduler] Started: every ${schedule} (Asia/Manila)`);
}

module.exports = {
    startScheduler,
    schedulerTick
};
