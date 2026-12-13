// ============================================================================
// statsController.js
// API-facing controller for USER STATS
// Scheduler owns ALL reset + streak logic
// ============================================================================

const User = require("../models/userModel");
const Task = require("../models/taskModel");
const TaskArchive = require("../models/taskArchiveModel");
const Memo = require("../models/memoModel");
const DailyPlan = require("../models/dailyPlanModel");
const { reconcileUserCompletedTaskStat } = require("../utils/completedTaskStats");
const { reconcileUserFailedTasksYesterdayStat } = require("../utils/failedTaskYesterdayStats");

// ============================================================================
// GET USER STATS (READ-ONLY)
// ============================================================================
exports.getStats = async (req, res) => {
    try {
        const statsUser = await User.findById(req.user._id).select("preference.resetHour");

        if (!statsUser) {
            return res.status(404).json({ message: "User Not Found" });
        }

        const resetHour = statsUser.preference?.resetHour ?? 0;

        await Promise.all([
            reconcileUserCompletedTaskStat(req.user._id, resetHour),
            reconcileUserFailedTasksYesterdayStat(req.user._id, resetHour)
        ]);

        const user = await User.findById(req.user._id).select("stats");

        if (!user) {
            return res.status(404).json({ message: "User Not Found" });
        }

        return res.status(200).json({
            message: "User Stats Fetched",
            stats: user.stats
        });
    } catch (err) {
        console.error("[statsController] getStats failed:", err);
        return res.status(500).json({
            message: "Error Fetching Stats",
            error: err.message
        });
    }
};

// ============================================================================
// INTERNAL UTIL — INCREMENT SIMPLE COUNTERS (NO DATE LOGIC)
// ============================================================================
exports.incrementStats = async (userId, type, amount = 1) => {
    try {
        await User.findByIdAndUpdate(userId, {
            $inc: { [`stats.${type}`]: amount }
        });
    } catch (err) {
        console.error(`Error Incrementing Stat (${type}):`, err);
    }
};

// ============================================================================
// MARK DAILY PLAN COMPLETE (EVENT-BASED ONLY)
// NOTE: streak is handled by scheduler, NOT here
// ============================================================================
exports.markDayCompleteStats = async (userId) => {
    try {
        await User.findByIdAndUpdate(userId, {
            $inc: { "stats.totalDailyPlanCompleted": 1 }
        });
    } catch (err) {
        console.error("Error Updating Daily Plan Stats:", err);
    }
};

// ============================================================================
// GET STATS HISTORY (READ-ONLY) — raw data for the dashboard charts
//   GET /api/stats/history?since=<ISO time>&from=<YYYY-MM-DD>&to=<YYYY-MM-DD>
//   - tasks:  every task finished or missed since `since` (live tasks and the
//             archive, de-duplicated), as { id, category, status, at }
//   - memos:  memo creation times since `since`
//   - plans:  daily plans whose date key is between from..to, with the day's
//             status and each entry's category, minutes, start/end and title
// The client turns this into days using the user's own time zone and reset
// hour (frontend/src/utils/chartStats.ts), so no date maths happens here.
// ============================================================================
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 120;

exports.getStatsHistory = async (req, res) => {
    try {
        const userId = req.user._id;
        const now = new Date();
        let since = new Date(String(req.query.since || ""));
        if (Number.isNaN(since.getTime())) since = new Date(now.getTime() - 35 * 86400000);
        const floor = new Date(now.getTime() - MAX_RANGE_DAYS * 86400000);
        if (since < floor) since = floor;

        const from = DATE_KEY.test(String(req.query.from)) ? String(req.query.from) : null;
        const to = DATE_KEY.test(String(req.query.to)) ? String(req.query.to) : null;

        const finishedSince = {
            $or: [
                { status: "completed", completedAt: { $gte: since } },
                { status: "failed", failedAt: { $gte: since } },
            ],
        };

        const [liveTasks, archived, memos, plans] = await Promise.all([
            Task.find({ userId, ...finishedSince }).select("category status completedAt failedAt").lean(),
            TaskArchive.find({ userId, ...finishedSince }).select("originalTaskId category status completedAt failedAt").lean(),
            Memo.find({ userId, createdAt: { $gte: since } }).select("createdAt containerColor title").lean(),
            from && to
                ? DailyPlan.find({ userId: String(userId), date: { $gte: from, $lte: to } }).select("date status dailyPlan.category dailyPlan.duration dailyPlan.startTime dailyPlan.endTime dailyPlan.title").lean()
                : Promise.resolve([]),
        ]);

        const seen = new Set();
        const tasks = [];
        const push = (id, task) => {
            const key = String(id);
            if (seen.has(key)) return;
            seen.add(key);
            tasks.push({
                id: key,
                category: task.category,
                status: task.status,
                at: task.status === "completed" ? task.completedAt : task.failedAt,
            });
        };
        liveTasks.forEach((task) => push(task._id, task));
        archived.forEach((entry) => push(entry.originalTaskId || entry._id, entry));

        return res.status(200).json({
            tasks,
            memos: memos.map((memo) => ({ createdAt: memo.createdAt, color: memo.containerColor, title: memo.title })),
            plans: plans.map((plan) => ({
                date: plan.date,
                status: plan.status,
                entries: (plan.dailyPlan || []).map((entry) => ({
                    category: entry.category,
                    minutes: Number(entry.duration) || 0,
                    startTime: entry.startTime,
                    endTime: entry.endTime,
                    title: entry.title,
                    isDone: Boolean(entry.isDone),
                })),
            })),
        });
    } catch (err) {
        console.error("[statsController] getStatsHistory failed:", err);
        return res.status(500).json({
            message: "Error Fetching Stats History",
            error: err.message,
        });
    }
};
