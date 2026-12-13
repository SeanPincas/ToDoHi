// ============================================================================
// File Name: failedTaskYesterdayStats.js
// Purpose:
// - Keeps the failed-task stat aligned with the latest unresolved review cycle.
// - Counts failed tasks from the last active day review bucket in TaskArchive.
// - Avoids dropping the stat after previous-cycle tasks move into the archive.
// ============================================================================

const User = require("../models/userModel");
const { getRepeatReviewForUser } = require("./repeatReview");

async function countFailedTasksYesterdayForUser({ userId, resetHour = 0, now = new Date() }) {
    const review = await getRepeatReviewForUser({ userId });
    return review?.summary?.failed ?? 0;
}

async function reconcileUserFailedTasksYesterdayStat(userId, resetHour = 0, now = new Date()) {
    const failedTasksYesterday = await countFailedTasksYesterdayForUser({
        userId,
        resetHour,
        now
    });

    await User.findByIdAndUpdate(userId, {
        $set: { "stats.tasksFailedYesterday": failedTasksYesterday }
    });

    return failedTasksYesterday;
}

module.exports = {
    countFailedTasksYesterdayForUser,
    reconcileUserFailedTasksYesterdayStat
};
