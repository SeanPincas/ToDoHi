// ============================================================================
// itemLinks.js
// Keeps linked items in step (README "Linked Tasks, Memos and Plans").
//
//   Task <-> Memo   a memo made from a task (memo.taskSourceId / task.memoId):
//                   the task's description and the memo's note are the same
//                   text; editing either updates the other.
//
//   Plan <-> Task   every Daily Planner plan has its own To-Do task
//                   (plan.linkedTaskId / task.linkedPlanDate + linkedPlanId).
//                   Fully linked: ticking, editing or deleting either one does
//                   the same to the other.
//                   - a plan for today gets its task right away
//                   - a plan for a later day gets its task on that day
//                     (ensureTodayPlanTasks runs whenever tasks are fetched)
//
// These helpers write straight to the other collection (no controller calls),
// so a sync never bounces back and forth.
// ============================================================================

const Task = require("../models/taskModel.js");
const Memo = require("../models/memoModel.js");
const DailyPlan = require("../models/dailyPlanModel.js");
const User = require("../models/userModel.js");
const { computeRepeatDeadline } = require("./resetCycle.js");
const { localDateKey } = require("./planStreaks.js");
const { MEMO_CONTENT_MAX_LENGTH, normalizeMemoContent } = require("./memoLimits.js");

// ---------------------------------------------------------------------------
// Task <-> Memo
// ---------------------------------------------------------------------------

/** The task's description changed: its memo(s) get the same note. */
async function syncMemoFromTask(task) {
    if (!task) return;
    const content = normalizeMemoContent(task.description ?? "").slice(0, MEMO_CONTENT_MAX_LENGTH);
    const or = [{ taskSourceId: task._id }];
    if (task.memoId) or.push({ _id: task.memoId });
    await Memo.updateMany({ userId: task.userId, $or: or }, { $set: { content } });
}

/** The memo's note changed: the task it came from gets the same description. */
async function syncTaskFromMemo(memo) {
    if (!memo?.taskSourceId) return;
    await Task.updateOne(
        { _id: memo.taskSourceId, userId: memo.userId },
        { $set: { description: memo.content ?? "" } }
    );
}

// ---------------------------------------------------------------------------
// Plan <-> Task
// ---------------------------------------------------------------------------

const resetHourOf = async (userId) => {
    const user = await User.findById(userId, "preference.resetHour").lean();
    return user?.preference?.resetHour ?? 0;
};

/**
 * Make the To-Do task for a plan on `date` (only when `date` is today) and
 * remember the link on the plan. Saves nothing itself: the caller saves `doc`.
 * Returns the task, or null when the day isn't today yet.
 */
async function createTaskForPlan({ userId, date, plan, resetHour }) {
    if (date !== localDateKey()) return null;
    const hour = resetHour ?? (await resetHourOf(userId));
    const task = await Task.create({
        userId,
        title: plan.title,
        description: plan.description ?? "",
        category: plan.category,
        containerColor: plan.containerColor || "#ffffff",
        deadline: computeRepeatDeadline(hour),
        status: plan.isDone ? "completed" : "pending",
        completedAt: plan.isDone ? new Date() : null,
        linkedPlanDate: date,
        linkedPlanId: plan._id,
    });
    plan.linkedTaskId = task._id;
    await User.findByIdAndUpdate(userId, { $inc: { "stats.totalTasksCreated": 1 } });
    return task;
}

/**
 * Today's plans that have no task yet (planned on an earlier day, or older
 * data) get one now.
 *
 * Safe to run many times at once (page loads fetch tasks several times in
 * parallel): one run per user at a time, a plan's existing task is found by
 * its link before anything is created, links are written with an atomic
 * update (no whole-document save to race), and any duplicate tasks for the
 * same plan (left by older versions) are removed.
 */
const ensureLocks = new Map();

async function ensureTodayPlanTasks(userId) {
    const key = String(userId);
    const previous = ensureLocks.get(key) ?? Promise.resolve();
    let release;
    const current = new Promise((resolve) => { release = resolve; });
    ensureLocks.set(key, current);
    try {
        await previous;
        return await runEnsureTodayPlanTasks(userId);
    } finally {
        release();
        if (ensureLocks.get(key) === current) ensureLocks.delete(key);
    }
}

async function runEnsureTodayPlanTasks(userId) {
    const today = localDateKey();
    const doc = await DailyPlan.findOne({ userId: String(userId), date: today }).lean();
    if (!doc || !doc.dailyPlan?.length) return 0;

    // every live task that points at one of today's plans
    const linked = await Task.find({ userId, linkedPlanDate: today }).sort({ createdAt: 1 });
    const byPlan = new Map();
    for (const task of linked) {
        const planKey = String(task.linkedPlanId);
        if (!byPlan.has(planKey)) byPlan.set(planKey, []);
        byPlan.get(planKey).push(task);
    }

    let resetHour = null;
    let created = 0;

    for (const plan of doc.dailyPlan) {
        const planKey = String(plan._id);
        const tasks = byPlan.get(planKey) ?? [];

        // keep one task per plan: the one the plan points at, else the oldest
        let keep = tasks.find((t) => String(t._id) === String(plan.linkedTaskId)) ?? tasks[0] ?? null;
        const extras = tasks.filter((t) => t !== keep);
        if (extras.length) await Task.deleteMany({ _id: { $in: extras.map((t) => t._id) }, userId });

        if (!keep && !plan.linkedTaskId) {
            if (resetHour === null) resetHour = await resetHourOf(userId);
            const planCopy = { ...plan };
            keep = await createTaskForPlan({ userId, date: today, plan: planCopy, resetHour });
            if (keep) created += 1;
        }

        if (keep && String(plan.linkedTaskId) !== String(keep._id)) {
            await DailyPlan.updateOne(
                { _id: doc._id, "dailyPlan._id": plan._id },
                { $set: { "dailyPlan.$.linkedTaskId": keep._id } }
            );
        }
    }
    return created;
}

/** The plan was edited / ticked: its task follows. */
async function syncTaskFromPlan(userId, plan) {
    if (!plan?.linkedTaskId) return;
    const task = await Task.findOne({ _id: plan.linkedTaskId, userId });
    if (!task) return;
    task.title = plan.title;
    task.description = plan.description ?? "";
    task.category = plan.category;
    task.containerColor = plan.containerColor || task.containerColor;
    if (task.status !== "failed") {
        const done = Boolean(plan.isDone);
        if (done && task.status !== "completed") {
            task.status = "completed";
            task.completedAt = new Date();
            task.completedOnce = true;
        } else if (!done && task.status === "completed") {
            task.status = "pending";
            task.completedAt = null;
        }
    }
    await task.save();
    await syncMemoFromTask(task);
}

/** The plan was deleted: so is its task (if it's still in today's list). */
async function deleteTaskForPlan(userId, plan) {
    if (!plan?.linkedTaskId) return;
    await Task.deleteOne({ _id: plan.linkedTaskId, userId });
}

/** Find the plan a task belongs to. Returns { doc, plan } or null. */
async function findPlanForTask(task) {
    if (!task?.linkedPlanDate || !task?.linkedPlanId) return null;
    const doc = await DailyPlan.findOne({ userId: String(task.userId), date: task.linkedPlanDate });
    if (!doc) return null;
    const plan = doc.dailyPlan.find((p) => String(p._id) === String(task.linkedPlanId));
    return plan ? { doc, plan } : null;
}

/** The task was edited / ticked: its plan follows. */
async function syncPlanFromTask(task) {
    const found = await findPlanForTask(task);
    if (!found) return;
    const { doc, plan } = found;
    plan.title = task.title;
    plan.description = task.description ?? "";
    plan.category = task.category;
    if (task.containerColor) plan.containerColor = task.containerColor;
    const done = task.status === "completed";
    if (Boolean(plan.isDone) !== done) {
        plan.isDone = done;
        plan.doneAt = done ? new Date() : null;
    }
    doc.updatedAt = new Date();
    await doc.save();
    // a plan ticked from its task counts toward the day's 80% too
    await require("./planStreaks.js").syncPlanStreaks(task.userId);
}

/** The task was deleted: so is its plan. */
async function deletePlanForTask(task) {
    const found = await findPlanForTask(task);
    if (!found) return;
    const { doc, plan } = found;
    doc.dailyPlan = doc.dailyPlan.filter((p) => String(p._id) !== String(plan._id));
    await doc.save();
}

module.exports = {
    createTaskForPlan,
    deletePlanForTask,
    deleteTaskForPlan,
    ensureTodayPlanTasks,
    syncMemoFromTask,
    syncPlanFromTask,
    syncTaskFromMemo,
    syncTaskFromPlan,
};
