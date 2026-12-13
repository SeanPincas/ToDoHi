// ============================================================================
// File Name: dailyStats.js
// Purpose:
// - Computes backend reset-hour-based stats and streak values.
// - Called by the scheduler at each detected reset cycle.
// - Uses the shared reset-cycle utility so stats follow the same timezone-aware
//   boundary rules as repeat review and repeated-task deadlines.
// ============================================================================

const Task = require("../models/taskModel.js");
const User = require("../models/userModel.js");
const DailyPlan = require("../models/dailyPlanModel.js");
const { getCycleWindow } = require("./resetCycle.js");
const { reconcileUserCompletedTaskStat } = require("./completedTaskStats.js");
const { reconcileUserFailedTasksYesterdayStat } = require("./failedTaskYesterdayStats.js");
const { computePlanStreaks } = require("./planStreaks.js");

/** One user's reset-hour stats and streaks. Idempotent: $set only. */
async function updateUserDailyStats(user, now) {
    const userId = user._id;
    const resetHour = user.preference?.resetHour ?? 0;
    const { currentCycleStart: start, nextCycleStart: end } = getCycleWindow(resetHour, now);

    const tasksCompletedToday = await Task.countDocuments({
        userId,
        status: "completed",
        updatedAt: { $gte: start, $lt: end }
    });

    // streaks from the plan history (local dates, idempotent: running this
    // twice in a night changes nothing)
    const { dailyStreak, longestStreak } = await computePlanStreaks(userId);

    const completedTaskStats = await reconcileUserCompletedTaskStat(userId, resetHour, now);
    const tasksFailedYesterday = await reconcileUserFailedTasksYesterdayStat(userId, resetHour, now);

    await User.findByIdAndUpdate(userId, {
        $set: {
            "stats.tasksFailedYesterday": tasksFailedYesterday,
            "stats.totalTasksCompleted":
                completedTaskStats?.totalTasksCompleted ?? user.stats?.totalTasksCompleted ?? 0,
            "stats.tasksCompletedToday":
                completedTaskStats?.tasksCompletedToday ?? tasksCompletedToday,
            "stats.dailyStreak": dailyStreak,
            "stats.longestStreak": longestStreak
        }
    });
}

/**
 * Reset-hour stats for the given users (ids), or for everyone when no list
 * is passed. The scheduler passes only the users whose reset just happened,
 * so each user is worked out once per cycle (not once per other user's reset).
 * Returns how many users were updated.
 */
exports.runDailyStats = async (userIds = null) => {
    try {
        const filter = Array.isArray(userIds) ? { _id: { $in: userIds } } : {};
        const users = await User.find(filter, "_id preference.resetHour stats");
        const now = new Date();

        for (const user of users) {
            try {
                await updateUserDailyStats(user, now);
            } catch (err) {
                // one user's bad data must not stop the others
                console.error(`[DailyStats] Error for user ${user._id}:`, err);
            }
        }
        return users.length;
    } catch (err) {
        console.error("[DailyStats] Error:", err);
        return 0;
    }
};
