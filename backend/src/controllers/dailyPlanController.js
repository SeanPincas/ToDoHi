const mongoose = require("mongoose");
const DailyPlan = require("../models/dailyPlanModel.js");
const PlanHistory = require("../models/planHistoryModel.js");
const Task = require("../models/taskModel.js");
const Memo = require("../models/memoModel.js");
const User = require("../models/userModel.js");
const { upsertPlanPreset } = require("./planPresetController.js");
const { localDateKey, shiftKey, syncPlanStreaks } = require("../utils/planStreaks.js");
const { createTaskForPlan, deleteTaskForPlan, syncTaskFromPlan } = require("../utils/itemLinks.js");
const { fillGuestDay } = require("../utils/guestAccounts.js");

const {
    validCategories,
    isValidTimeFormat,
    timeToMinutes,
    minutesToTime,
    splitOverMidnight,
    overwriteExistingPlans,
    getNextDay
} = require("../utils/helpers.js");

// ======================================================================
// --------------------------- CREATE PLAN FOR A GIVEN DATE ------------
// ======================================================================
/**
 * Put one plan on a day (two pieces when it runs past midnight). Plans it
 * overlaps are trimmed, or removed together with their To-Do tasks. The new
 * plan gets its own task when its day is today (utils/itemLinks.js).
 * Shared by POST /create and applying a Day Routine. Returns the new plan(s).
 */
async function addPlanToDay(userId, input, { resetHour } = {}) {
    const { date, title, description, startTime, endTime, category, containerColor } = input;
    const startMin = timeToMinutes(startTime);
    const endMin = timeToMinutes(endTime);
    const chunks = splitOverMidnight(startMin, endMin);
    const created = [];

    for (const chunk of chunks) {
        const chunkDate = chunk.isNextDay ? getNextDay(date) : date;

        let doc = await DailyPlan.findOne({ userId, date: chunkDate });
        if (!doc) {
            doc = await DailyPlan.create({ userId, date: chunkDate, dailyPlan: [] });
        }

        // overlapped plans: trimmed, or removed (and their tasks with them)
        const before = doc.dailyPlan.map((p) => ({ id: String(p._id), linkedTaskId: p.linkedTaskId }));
        doc.dailyPlan = overwriteExistingPlans(doc.dailyPlan, chunk.start, chunk.end);
        const kept = new Set(doc.dailyPlan.map((p) => String(p._id)));
        for (const removed of before.filter((p) => !kept.has(p.id))) {
            await deleteTaskForPlan(userId, removed);
        }

        const newPlan = {
            title,
            description,
            startTime: minutesToTime(chunk.start),
            endTime: minutesToTime(chunk.end),
            duration: chunk.end - chunk.start,
            category,
            containerColor
        };

        if (chunk.isNextDay) doc.dailyPlan.unshift(newPlan);
        else doc.dailyPlan.push(newPlan);

        if (doc.routineName) doc.routineEdited = true;

        const saved = chunk.isNextDay ? doc.dailyPlan[0] : doc.dailyPlan[doc.dailyPlan.length - 1];
        await createTaskForPlan({ userId, date: chunkDate, plan: saved, resetHour });
        await doc.save();
        created.push(saved);
    }

    return created;
}
exports.addPlanToDay = addPlanToDay;

exports.createDailyPlanEntry = async (req, res) => {
    try {
        const {
            date,
            title,
            description,
            startTime,
            endTime,
            category,
            containerColor,
            saveAsPreset
        } = req.body;

        const userId = req.user._id;

        // ---------- VALIDATIONS ----------
        if (!String(title ?? "").trim()) {
            return res.status(400).json({ message: "A plan needs a title." });
        }
        if (!isValidTimeFormat(startTime) || !isValidTimeFormat(endTime)) {
            return res.status(400).json({ message: "Invalid Time Format. Use HH:mm" });
        }

        if (!validCategories.includes(category)) {
            return res.status(400).json({ message: "Invalid Category" });
        }

        // the plan (and, for today, its To-Do task)
        await addPlanToDay(userId, { date, title, description, startTime, endTime, category, containerColor });
        await syncPlanStreaks(userId); // one more plan: the day's share changes

        // Save as a Plan Preset (one per title) when asked
        if (saveAsPreset) {
            const startMin = timeToMinutes(startTime);
            const endMin = timeToMinutes(endTime);
            const length = endMin > startMin ? endMin - startMin : 1440 - startMin + endMin;
            await upsertPlanPreset(userId, { title, description, category, containerColor, duration: length });
        }

        res.status(201).json({ message: "Daily plan created successfully" });
    } catch (err) {
        res.status(500).json({ message: "Error Creating Daily Plan", error: err.message });
    }
};

/**
 * Plans saved before the plan schema was wired in have no _id, so they
 * couldn't be ticked, edited or deleted. Give them one (once), and point their
 * linked To-Do task at it.
 */
async function ensurePlanIds(userId, date) {
    const raw = await DailyPlan.findOne({ userId, date }).lean();
    if (!raw || !raw.dailyPlan?.some((p) => !p._id)) return;
    const fixed = raw.dailyPlan.map((p) => (p._id ? p : { ...p, _id: new mongoose.Types.ObjectId() }));
    await DailyPlan.collection.updateOne({ _id: raw._id }, { $set: { dailyPlan: fixed } });
    for (const plan of fixed) {
        if (plan.linkedTaskId) {
            await Task.updateOne({ _id: plan.linkedTaskId, userId }, { $set: { linkedPlanId: plan._id, linkedPlanDate: date } });
        }
    }
}

// ======================================================================
// --------------------------- GET DAILY PLAN (SORTED) ------------------
// ======================================================================
exports.getDailyPlan = async (req, res) => {
    try {
        const { date } = req.params;
        const userId = req.user._id;

        // a guest back on a new day gets that day's routine (seeded day only otherwise)
        await fillGuestDay(req.user, date);

        await ensurePlanIds(userId, date);

        const doc = await DailyPlan.findOne({ userId, date });

        if (!doc) {
            return res.status(200).json({ dailyPlan: [], status: "pending", routineName: null, routineEdited: false, message: "No Plans Yet" });
        }

        const sorted = doc.dailyPlan.sort(
            (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
        );

        // status: the whole day ("completed" once the user marks the day done)
        res.json({
            dailyPlan: sorted,
            status: doc.status,
            routineName: doc.routineName ?? null,
            routineEdited: Boolean(doc.routineEdited)
        });

    } catch (err) {
        res.status(500).json({ message: "Error Fetching Plans", error: err.message });
    }
};

// ======================================================================
// --------------------------- EDIT DAILY PLAN --------------------------
// ======================================================================
exports.editDailyPlan = async (req, res) => {
    try {
        const { date, planId } = req.params;
        const userId = req.user._id;

        const {
            title,
            description,
            startTime,
            endTime,
            category,
            containerColor,
            addToTask,
            addToMemo
        } = req.body;

        if (!isValidTimeFormat(startTime) || !isValidTimeFormat(endTime)) {
            return res.status(400).json({ message: "Invalid Time Format. Use HH:mm" });
        }

        if (!validCategories.includes(category)) {
            return res.status(400).json({ message: "Invalid Category" });
        }

        const startMin = timeToMinutes(startTime);
        const endMin = timeToMinutes(endTime);
        const newChunks = splitOverMidnight(startMin, endMin);

        let currentDoc = await DailyPlan.findOne({ userId, date });
        if (!currentDoc) return res.status(404).json({ message: "Day Not Found" });

        const oldPlan = currentDoc.dailyPlan.id(planId);
        if (!oldPlan) return res.status(404).json({ message: "Plan Not Found" });

        const linkedTaskId = oldPlan.linkedTaskId || null;
        const linkedMemoId = oldPlan.linkedMemoId || null;
        const isDone = Boolean(oldPlan.isDone);
        const doneAt = oldPlan.doneAt || null;

        // Remove old plan
        currentDoc.dailyPlan = currentDoc.dailyPlan.filter(p => p._id.toString() !== planId);
        if (currentDoc.routineName) currentDoc.routineEdited = true;
        await currentDoc.save();

        // Insert updated chunks
        for (const chunk of newChunks) {
            const chunkDate = chunk.isNextDay ? getNextDay(date) : date;

            let doc = await DailyPlan.findOne({ userId, date: chunkDate });
            if (!doc) {
                doc = await DailyPlan.create({
                    userId,
                    date: chunkDate,
                    dailyPlan: []
                });
            }

            // overlapped plans: trimmed, or removed (and their tasks with them)
            const before = doc.dailyPlan.map((p) => ({ id: String(p._id), linkedTaskId: p.linkedTaskId }));
            doc.dailyPlan = overwriteExistingPlans(doc.dailyPlan, chunk.start, chunk.end);
            const kept = new Set(doc.dailyPlan.map((p) => String(p._id)));
            for (const removed of before.filter((p) => !kept.has(p.id))) {
                await deleteTaskForPlan(userId, removed);
            }

            const updatedPlan = {
                _id: planId,
                title,
                description,
                startTime: minutesToTime(chunk.start),
                endTime: minutesToTime(chunk.end),
                duration: chunk.end - chunk.start,
                category,
                containerColor,
                linkedTaskId,
                linkedMemoId,
                isDone,
                doneAt,
                updatedAt: new Date()
            };

            doc.dailyPlan.push(updatedPlan);
            await doc.save();
        }

        // its To-Do task follows the edit
        await syncTaskFromPlan(userId, { linkedTaskId, title, description, category, containerColor, isDone });

        res.json({ message: "Daily Plan Updated Successfully" });

    } catch (err) {
        res.status(500).json({ message: "Error Updating Plan", error: err.message });
    }
};

// ======================================================================
// --------------------------- UPDATE PLAN TIME --------------------------
// ======================================================================
exports.updatePlanTime = async (req, res) => {
    try {
        const { date, planId } = req.params;
        const { startTime, endTime } = req.body;
        const userId = req.user._id;

        if (!isValidTimeFormat(startTime) || !isValidTimeFormat(endTime)) {
            return res.status(400).json({ message: "Invalid Time Format" });
        }

        const startMin = timeToMinutes(startTime);
        const endMin = timeToMinutes(endTime);
        const newChunks = splitOverMidnight(startMin, endMin);

        let currentDoc = await DailyPlan.findOne({ userId, date });
        if (!currentDoc) return res.status(404).json({ message: "Day Not Found" });

        const oldPlan = currentDoc.dailyPlan.id(planId);
        if (!oldPlan) return res.status(404).json({ message: "Plan Not Found" });

        const linkedTaskId = oldPlan.linkedTaskId || null;
        const linkedMemoId = oldPlan.linkedMemoId || null;
        const isDone = Boolean(oldPlan.isDone);
        const doneAt = oldPlan.doneAt || null;

        currentDoc.dailyPlan = currentDoc.dailyPlan.filter(p => p._id.toString() !== planId);
        await currentDoc.save();

        for (const chunk of newChunks) {
            const chunkDate = chunk.isNextDay ? getNextDay(date) : date;

            let doc = await DailyPlan.findOne({ userId, date: chunkDate });
            if (!doc) {
                doc = await DailyPlan.create({
                    userId,
                    date: chunkDate,
                    dailyPlan: []
                });
            }

            // overlapped plans: trimmed, or removed (and their tasks with them)
            const before = doc.dailyPlan.map((p) => ({ id: String(p._id), linkedTaskId: p.linkedTaskId }));
            doc.dailyPlan = overwriteExistingPlans(doc.dailyPlan, chunk.start, chunk.end);
            const kept = new Set(doc.dailyPlan.map((p) => String(p._id)));
            for (const removed of before.filter((p) => !kept.has(p.id))) {
                await deleteTaskForPlan(userId, removed);
            }

            const updatedPlan = {
                _id: planId,
                title: oldPlan.title,
                description: oldPlan.description,
                startTime: minutesToTime(chunk.start),
                endTime: minutesToTime(chunk.end),
                duration: chunk.end - chunk.start,
                category: oldPlan.category,
                containerColor: oldPlan.containerColor,
                linkedTaskId,
                linkedMemoId,
                isDone,
                doneAt,
                updatedAt: new Date()
            };

            doc.dailyPlan.push(updatedPlan);
            await doc.save();
        }

        res.json({ message: "Plan Time Updated" });

    } catch (err) {
        res.status(500).json({ message: "Error Updating Plan Time", error: err.message });
    }
};

// ======================================================================
// --------------------------- PLAN DONE (MANUAL) ------------------------
// PATCH /api/daily-plans/done/:date/:planId  { isDone }
// Ticking a plan off is the user's call; time passing never does it.
// ======================================================================
exports.setPlanDone = async (req, res) => {
    try {
        const { date, planId } = req.params;
        const isDone = Boolean(req.body?.isDone);

        // today's plans, and yesterday's as a grace day, can be ticked or
        // unticked; older days are a record
        const todayKey = localDateKey();
        if (date !== todayKey && date !== shiftKey(todayKey, -1)) {
            return res.status(400).json({ message: "Only today's and yesterday's plans can be ticked off or undone." });
        }
        const doc = await DailyPlan.findOne({ userId: req.user._id, date });
        if (!doc) return res.status(404).json({ message: "Day Not Found" });

        const plan = doc.dailyPlan.find((p) => p._id.toString() === planId);
        if (!plan) return res.status(404).json({ message: "Plan Not Found" });

        plan.isDone = isDone;
        plan.doneAt = isDone ? new Date() : null;
        doc.updatedAt = new Date();
        await doc.save();

        // its To-Do task is ticked (or unticked) too
        await syncTaskFromPlan(req.user._id, plan);

        // 80% of the day's plans ticked counts the day for the streak
        const streaks = await syncPlanStreaks(req.user._id);

        res.json({ message: isDone ? "Plan Done" : "Plan Not Done", plan, ...streaks });
    } catch (err) {
        res.status(500).json({ message: "Error Updating Plan", error: err.message });
    }
};

// ======================================================================
// --------------------------- DELETE PLAN -------------------------------
// ======================================================================
exports.deletePlan = async (req, res) => {
    try {
        const { date, planId } = req.params;
        const userId = req.user._id;

        const doc = await DailyPlan.findOne({ userId, date });
        if (!doc) return res.status(404).json({ message: "Day Not Found" });

        const exists = doc.dailyPlan.some(p => p._id.toString() === planId);
        if (!exists) return res.status(404).json({ message: "Plan Not Found" });

        const removed = doc.dailyPlan.find(p => p._id.toString() === planId);
        doc.dailyPlan = doc.dailyPlan.filter(p => p._id.toString() !== planId);
        if (doc.routineName) doc.routineEdited = true;
        await doc.save();

        // its To-Do task goes too (fully linked)
        await deleteTaskForPlan(userId, removed);

        await syncPlanStreaks(userId); // one plan fewer: the day's share changes
        res.json({ message: "Plan Deleted" });

    } catch (err) {
        res.status(500).json({ message: "Error Deleting Plan", error: err.message });
    }
};

// ======================================================================
// --------------------------- COPY DAILY PLAN ---------------------------
// ======================================================================
exports.copyDailyPlan = async (req, res) => {
    try {
        const { fromDate, toDates, range } = req.body;
        const userId = req.user._id;

        const from = await DailyPlan.findOne({ userId, date: fromDate });
        if (!from) return res.status(404).json({ message: "Source Day Not Found" });

        let targetDays = [];

        if (Array.isArray(toDates) && toDates.length > 0) {
            targetDays.push(...toDates);
        }

        if (range?.start && range?.end) {
            let current = new Date(range.start);
            const end = new Date(range.end);

            while (current <= end) {
                targetDays.push(current.toISOString().split("T")[0]);
                current.setDate(current.getDate() + 1);
            }
        }

        if (targetDays.length === 0) {
            return res.status(400).json({ message: "No valid target dates provided" });
        }

        targetDays = [...new Set(targetDays)].filter(d => d !== fromDate);

        if (targetDays.length === 0) {
            return res.status(400).json({ message: "Cannot copy to the same day" });
        }

        // fresh copies: new ids, not ticked, no task yet (each gets its own)
        const clonePlans = () => JSON.parse(JSON.stringify(from.dailyPlan)).map((plan) => {
            const { _id, linkedTaskId, isDone, doneAt, ...rest } = plan;
            return { ...rest, isDone: false, doneAt: null, linkedTaskId: null };
        });

        for (const date of targetDays) {
            let to = await DailyPlan.findOne({ userId, date });

            if (!to) {
                to = await DailyPlan.create({
                    userId,
                    date,
                    dailyPlan: []
                });
            }

            // the day is replaced: its old plans' tasks go with them
            for (const old of to.dailyPlan) {
                await deleteTaskForPlan(userId, old);
            }

            to.dailyPlan = clonePlans();
            to.routineName = from.routineName ?? null;
            to.routineEdited = Boolean(from.routineEdited);
            to.updatedAt = new Date();
            for (const plan of to.dailyPlan) {
                await createTaskForPlan({ userId, date, plan });
            }
            await to.save();
        }

        res.json({
            message: "Copied successfully to multiple days",
            copiedTo: targetDays
        });

    } catch (err) {
        res.status(500).json({
            message: "Error Copying Day",
            error: err.message
        });
    }
};

// ======================================================================
// --------------------------- MARK DAY COMPLETE (TOGGLE) ---------------
// ======================================================================
exports.markDayComplete = async (req, res) => {
    try {
        const { date } = req.body;
        const userId = req.user._id;

        const today = new Date();
        const target = new Date(date);

        const clean = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

        const todayClean = clean(today);
        const targetClean = clean(target);

        const isToday = todayClean.getTime() === targetClean.getTime();

        // --------------------- ONLY TODAY CAN BE MARKED/UNMARKED ---------------------
        if (!isToday) {
            return res.status(400).json({
                message: "Only today's day can be marked or unmarked."
            });
        }

        // Fetch daily plan document
        const doc = await DailyPlan.findOne({ userId, date });
        if (!doc) return res.status(404).json({ message: "Day Not Found" });

        // --------------------- TOGGLE: completed <-> pending ---------------------
        const wasCompleted = doc.status === "completed";
        doc.status = wasCompleted ? "pending" : "completed";
        doc.updatedAt = new Date();
        await doc.save();

        if (!wasCompleted) {
            await User.findByIdAndUpdate(userId, { $inc: { "stats.totalDailyPlanCompleted": 1 } });
        }

        // the streak is worked out from the plan history (utils/planStreaks.js):
        // no +1 / -1 counting, so it can't drift or double count
        const { dailyStreak, longestStreak } = await syncPlanStreaks(userId);

        return res.json({
            message: wasCompleted ? "Day Completion Undone" : "Day Marked as Completed",
            status: doc.status,
            dailyStreak,
            longestStreak
        });
    } catch (err) {
        res.status(500).json({
            message: "Error Completing Day",
            error: err.message
        });
    }
};

// ======================================================================
// --------------------------- RENAME THE DAY ---------------------------
// ======================================================================
/**
 * PATCH /api/daily-plans/name/:date { name }
 * The name shown above the day's clock ("Weekday routine", or "Day Plan" when
 * empty). Only this day changes; the saved Day Routine keeps its own name.
 */
exports.renameDay = async (req, res) => {
    try {
        const { date } = req.params;
        const name = String(req.body?.name ?? "").trim().slice(0, 60) || null;
        const doc = await DailyPlan.findOneAndUpdate(
            { userId: req.user._id, date },
            { $set: { routineName: name, updatedAt: new Date() } },
            { new: true, upsert: true, setDefaultsOnInsert: true }
        );
        res.json({ routineName: doc.routineName ?? null });
    } catch (err) {
        res.status(500).json({ message: "Error Renaming Day", error: err.message });
    }
};
