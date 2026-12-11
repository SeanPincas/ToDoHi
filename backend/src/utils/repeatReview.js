// ============================================================================
// File Name: repeatReview.js
// Purpose:
// - Builds the backend payload for the daily repeat/review step.
// - Returns repeatable completed/failed tasks plus review metadata.
// - Supports a calmer review flow without embedding UI-specific copy here.
// ============================================================================

const Task = require("../models/taskModel");
const TaskArchive = require("../models/taskArchiveModel");
const User = require("../models/userModel");
const { getCycleWindow } = require("./resetCycle");
const { computeRepeatCycleKey } = require("./resetCycle");
const { DEFAULT_ARCHIVE_LABEL, DEFAULT_REVIEW_LIMIT } = require("./repeatReviewConstants");
const { syncPreviousCycleTasksToArchiveForUser } = require("./taskArchiveSync");
// Only entries still waiting for a decision are offered for review. Once the
// user acts on a day (repeat some / all), the rest become "review-done" on the
// server, so no device asks about that day again.
const REVIEWABLE_ARCHIVE_REASONS = ["review-pending"];
const UNDECIDED_ARCHIVE_REASONS = ["review-pending", "repeat-unselected"];
// The last active day's list (also shown under the To-Do card) keeps decided
// entries, so yesterday's tasks stay visible after the user acts.
const REVIEW_LIST_REASONS = ["review-pending", "repeat-unselected", "review-done"];

function buildRepeatReviewSummary(tasks) {
    const summary = {
        total: tasks.length,
        completed: 0,
        failed: 0
    };

    for (const task of tasks) {
        if (task.status === "completed") {
            summary.completed += 1;
        } else if (task.status === "failed") {
            summary.failed += 1;
        }
    }

    return summary;
}

function getTaskCycleEventAt(task) {
    if (!task) return null;

    if (task.status === "completed") {
        return task.completedAt ?? task.createdAt ?? null;
    }

    if (task.status === "failed") {
        return task.deadline
            ?? task.failedAt
            ?? task.createdAt
            ?? null;
    }

    return null;
}

function isWithinPreviousCycle(dateValue, cycleWindow) {
    if (!dateValue) return false;

    const eventAt = new Date(dateValue);

    if (Number.isNaN(eventAt.getTime())) {
        return false;
    }

    // Treat the exact reset boundary as part of the cycle that just ended.
    // This keeps tasks that fail/complete exactly at resetHour visible in the
    // previous-cycle review instead of dropping into a gap between cycles.
    return eventAt >= cycleWindow.previousCycleStart && eventAt <= cycleWindow.currentCycleStart;
}

function mapArchiveEntryToReviewTask(entry) {
    return {
        _id: entry._id,
        userId: entry.userId,
        title: entry.title,
        description: entry.description ?? "",
        category: entry.category,
        status: entry.archiveType,
        completedAt: entry.completedAt ?? null,
        failedAt: entry.failedAt ?? null,
        createdAt: entry.createdAt,
        updatedAt: entry.archivedAt ?? entry.createdAt,
        deadline: entry.deadline ?? null,
        orderIndex: entry.orderIndex ?? 0,
        isExpired: entry.isExpired ?? false,
        memoId: entry.memoId ?? null,
        containerColor: entry.containerColor
    };
}

function dedupeArchiveEntriesByOriginalTask(entries = []) {
    const seenOriginalTaskIds = new Set();

    return entries.filter((entry) => {
        const originalTaskId = entry.originalTaskId ? String(entry.originalTaskId) : String(entry._id);

        if (seenOriginalTaskIds.has(originalTaskId)) {
            return false;
        }

        seenOriginalTaskIds.add(originalTaskId);
        return true;
    });
}

async function getLatestReviewCycleKeyForUser(userId) {
    const latestReviewEntry = await TaskArchive.findOne({
        userId,
        repeatedAt: null,
        archiveReason: { $in: REVIEW_LIST_REASONS },
    })
        .sort({ sourceCycleKey: -1, archivedAt: -1, createdAt: -1 })
        .select("sourceCycleKey");

    return latestReviewEntry?.sourceCycleKey ?? null;
}

function matchesReviewCycle(entry, reviewCycleKey, resetHour) {
    if (!entry || !reviewCycleKey) {
        return false;
    }

    if (entry.sourceCycleKey) {
        return entry.sourceCycleKey === reviewCycleKey;
    }

    // Legacy fallback:
    // older archive rows may not have sourceCycleKey yet, so we derive their
    // bucket from the event timestamps only when the source key is missing.
    return getLastActiveDayCycleKeyForArchiveEntry(entry, resetHour) === reviewCycleKey;
}

function getLastActiveDayCycleKeyForArchiveEntry(entry, resetHour) {
    if (!entry) return null;

    let cycleReferenceDate = null;

    if (entry.archiveType === "failed") {
        if (entry.deadline) {
            cycleReferenceDate = new Date(new Date(entry.deadline).getTime() - 1);
        } else {
            cycleReferenceDate = entry.failedAt ?? entry.createdAt ?? null;
        }
    } else if (entry.archiveType === "completed") {
        cycleReferenceDate = entry.completedAt ?? entry.createdAt ?? null;
    }

    if (!cycleReferenceDate) {
        return null;
    }

    return computeRepeatCycleKey(resetHour, new Date(cycleReferenceDate));
}

function resolveLatestLastActiveDayCycleKey(entries = [], resetHour = 0) {
    const cycleKeys = entries
        .map((entry) => getLastActiveDayCycleKeyForArchiveEntry(entry, resetHour))
        .filter(Boolean)
        .sort();

    return cycleKeys.length > 0 ? cycleKeys[cycleKeys.length - 1] : null;
}

async function getRepeatableTasksForUser({
    userId,
    resetHour,
    limit = DEFAULT_REVIEW_LIMIT
}) {
    const cycleWindow = getCycleWindow(resetHour, new Date());

    const candidateTasks = await Task.find({
        userId,
        status: { $in: ["completed", "failed"] }
    }).sort({ createdAt: 1, orderIndex: 1 });

    const tasks = candidateTasks
        .filter((task) => isWithinPreviousCycle(getTaskCycleEventAt(task), cycleWindow))
        .sort((a, b) => {
            const aTime = new Date(getTaskCycleEventAt(a) ?? a.createdAt ?? 0).getTime();
            const bTime = new Date(getTaskCycleEventAt(b) ?? b.createdAt ?? 0).getTime();

            if (aTime !== bTime) {
                return aTime - bTime;
            }

            return (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
        })
        .slice(0, limit);

    return {
        cycleWindow,
        tasks
    };
}

async function getRepeatReviewForUser({ userId, limit = DEFAULT_REVIEW_LIMIT }) {
    const user = await User.findById(userId);

    if (!user) {
        throw new Error("User not found");
    }

    const resetHour = user.preference?.resetHour ?? 0;
    const retentionDays = user.preference?.dayTaskDelete ?? 30;
    const { cycleWindow } = await syncPreviousCycleTasksToArchiveForUser({
        userId,
        resetHour,
        userPreference: user.preference
    });

    const archivedEntries = await TaskArchive.find({
        userId,
        repeatedAt: null,
        archiveReason: { $in: REVIEW_LIST_REASONS }
    })
        .sort({ archivedAt: -1, createdAt: -1, orderIndex: 1 })
        .limit(Math.max(limit * 10, 200));

    const latestSourceCycleKey = await getLatestReviewCycleKeyForUser(userId);
    const reviewCycleKey = latestSourceCycleKey
        ?? resolveLatestLastActiveDayCycleKey(archivedEntries, resetHour)
        ?? cycleWindow.currentCycleKey;

    const reviewTasks = dedupeArchiveEntriesByOriginalTask(
        archivedEntries
            .filter((entry) => matchesReviewCycle(entry, reviewCycleKey, resetHour))
            .sort((a, b) => {
                const aTime = new Date(getTaskCycleEventAt({
                    status: a.archiveType,
                    completedAt: a.completedAt,
                    failedAt: a.failedAt,
                    deadline: a.deadline,
                    createdAt: a.createdAt
                }) ?? a.createdAt ?? 0).getTime();
                const bTime = new Date(getTaskCycleEventAt({
                    status: b.archiveType,
                    completedAt: b.completedAt,
                    failedAt: b.failedAt,
                    deadline: b.deadline,
                    createdAt: b.createdAt
                }) ?? b.createdAt ?? 0).getTime();

                if (aTime !== bTime) {
                    return aTime - bTime;
                }

                return (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
            })
    )
        .slice(0, limit);
    // ask only while something in that day is still undecided
    const reviewRequired = reviewTasks.some((entry) => REVIEWABLE_ARCHIVE_REASONS.includes(entry.archiveReason));
    const mappedTasks = reviewTasks.map(mapArchiveEntryToReviewTask);
    const summary = buildRepeatReviewSummary(mappedTasks);

    return {
        reviewRequired,
        cycleKey: reviewCycleKey,
        retentionDays,
        archiveLabel: DEFAULT_ARCHIVE_LABEL,
        reviewSource: "archive",
        summary,
        tasks: mappedTasks
    };
}

/**
 * The user decided on a review: every listed entry not repeated becomes
 * "review-done" (stays in the archive until retention, not reviewable).
 */
async function completeRepeatReviewForUser({ userId, archiveEntryIds = [] }) {
    const ids = (Array.isArray(archiveEntryIds) ? archiveEntryIds : [])
        .map(String)
        .filter((id) => /^[a-f0-9]{24}$/i.test(id));
    if (ids.length === 0) return { completedCount: 0 };
    const result = await TaskArchive.updateMany(
        {
            userId,
            _id: { $in: ids },
            repeatedAt: null,
            archiveReason: { $in: UNDECIDED_ARCHIVE_REASONS }
        },
        { $set: { archiveReason: "review-done" } }
    );
    return { completedCount: result.modifiedCount ?? 0 };
}

module.exports = {
    completeRepeatReviewForUser,
    DEFAULT_ARCHIVE_LABEL,
    DEFAULT_REVIEW_LIMIT,
    buildRepeatReviewSummary,
    getTaskCycleEventAt,
    isWithinPreviousCycle,
    mapArchiveEntryToReviewTask,
    REVIEWABLE_ARCHIVE_REASONS,
    getLatestReviewCycleKeyForUser,
    matchesReviewCycle,
    getLastActiveDayCycleKeyForArchiveEntry,
    resolveLatestLastActiveDayCycleKey,
    getRepeatableTasksForUser,
    getRepeatReviewForUser
};
