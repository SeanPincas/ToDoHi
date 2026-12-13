// ============================================================================
// File Name: taskArchiveCleanup.js
// Purpose:
// - Deletes expired TaskArchive records whose retention window has ended.
// - Used by the scheduler as the retention cleanup job.
// ============================================================================

const TaskArchive = require("../models/taskArchiveModel");

const User = require("../models/userModel");

const DAY_MS = 24 * 60 * 60 * 1000;
const ALLOWED_RETENTION_DAYS = [3, 7, 15, 30];

/**
 * Gives a delete date to archive entries that have none (older builds and
 * the old guest seed wrote some without one, so they never expired).
 *   - a guest's entries end with the guest (guestExpiresAt)
 *   - anyone else's: archivedAt + their retention days (default 30)
 * Cheap once caught up: it only looks at entries missing the date.
 */
async function backfillMissingRetention(now = new Date(), batchSize = 500) {
    const missing = await TaskArchive.find(
        { $or: [{ retentionDeleteAt: null }, { retentionDeleteAt: { $exists: false } }] },
        "_id userId archivedAt createdAt"
    )
        .limit(batchSize)
        .lean();
    if (!missing.length) return { backfilledCount: 0 };

    const userIds = [...new Set(missing.map((entry) => String(entry.userId)))];
    const users = await User.find({ _id: { $in: userIds } }, "_id isGuest guestExpiresAt preference.dayTaskDelete").lean();
    const byId = new Map(users.map((user) => [String(user._id), user]));

    const operations = missing.map((entry) => {
        const user = byId.get(String(entry.userId));
        let deleteAt;
        if (!user) {
            deleteAt = now; // the owner is gone: clean it up now
        } else if (user.isGuest && user.guestExpiresAt) {
            deleteAt = new Date(user.guestExpiresAt);
        } else {
            const days = ALLOWED_RETENTION_DAYS.includes(Number(user.preference?.dayTaskDelete))
                ? Number(user.preference.dayTaskDelete)
                : 30;
            const from = new Date(entry.archivedAt ?? entry.createdAt ?? now);
            deleteAt = new Date(from.getTime() + days * DAY_MS);
        }
        return { updateOne: { filter: { _id: entry._id }, update: { $set: { retentionDeleteAt: deleteAt } } } };
    });

    const result = await TaskArchive.bulkWrite(operations, { ordered: false });
    return { backfilledCount: result.modifiedCount ?? 0 };
}

async function cleanupExpiredTaskArchives(now = new Date()) {
    await backfillMissingRetention(now);

    // Cleanup only follows each archive record's stored retentionDeleteAt.
    // It does not recalculate retention from the user's current preference.
    const result = await TaskArchive.deleteMany({
        retentionDeleteAt: {
            $exists: true,
            $ne: null,
            $lte: now
        }
    });

    return {
        deletedCount: result.deletedCount ?? result.nDeleted ?? 0
    };
}

module.exports = {
    backfillMissingRetention,
    cleanupExpiredTaskArchives
};
