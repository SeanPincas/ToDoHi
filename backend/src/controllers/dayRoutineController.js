// ============================================================================
// dayRoutineController.js
// Day Routines (models/dayRoutineModel.js), under /api/daily-plans/routines:
//   GET    /routines                list (most recently used first)
//   POST   /routines                { name, date } save that day's plans as a routine
//   DELETE /routines/:id
//   POST   /routines/:id/apply      { date, mode: "add" | "replace" }
//          add:     the routine's plans go around the day's plans (overlaps
//                   are trimmed or replaced, like adding a plan by hand)
//          replace: the day's plans (and their tasks) are cleared first
// Every plan put on a day gets its own To-Do task when the day is today.
// ============================================================================
const DayRoutine = require("../models/dayRoutineModel.js");
const DailyPlan = require("../models/dailyPlanModel.js");
const { timeToMinutes } = require("../utils/helpers.js");
const { deleteTaskForPlan } = require("../utils/itemLinks.js");
const { addPlanToDay } = require("./dailyPlanController.js");

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROUTINES = 30;

const toRoutine = (doc) => ({
    _id: String(doc._id),
    name: doc.name,
    plans: doc.plans,
    usedAt: doc.usedAt,
    createdAt: doc.createdAt,
});

exports.getRoutines = async (req, res) => {
    try {
        const docs = await DayRoutine.find({ userId: req.user._id }).sort({ usedAt: -1, createdAt: -1 }).lean();
        res.json({ routines: docs.map(toRoutine) });
    } catch (err) {
        res.status(500).json({ message: "Error fetching day routines", error: err.message });
    }
};

exports.saveRoutine = async (req, res) => {
    try {
        const name = String(req.body?.name ?? "").trim().slice(0, 60);
        const date = String(req.body?.date ?? "");
        if (!name) return res.status(400).json({ message: "A routine needs a name." });
        if (!DATE_KEY.test(date)) return res.status(400).json({ message: "Pick the day to save." });

        const day = await DailyPlan.findOne({ userId: req.user._id, date }).lean();
        const plans = (day?.dailyPlan ?? [])
            .slice()
            .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime))
            .map((p) => ({
                title: p.title,
                description: p.description ?? "",
                startTime: p.startTime,
                endTime: p.endTime,
                category: p.category,
                containerColor: p.containerColor,
            }));
        if (!plans.length) return res.status(400).json({ message: "That day has no plans to save." });

        // same name again: update that routine instead of making a twin
        const existing = await DayRoutine.findOne({ userId: req.user._id, name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
        // the day it came from now carries the routine's name
        const nameDay = () => DailyPlan.updateOne(
            { userId: req.user._id, date },
            { $set: { routineName: name, routineEdited: false } }
        );

        if (existing) {
            existing.plans = plans;
            await existing.save();
            await nameDay();
            return res.json({ routine: toRoutine(existing) });
        }

        const count = await DayRoutine.countDocuments({ userId: req.user._id });
        if (count >= MAX_ROUTINES) return res.status(400).json({ message: `You can keep up to ${MAX_ROUTINES} day routines.` });

        const doc = await DayRoutine.create({ userId: req.user._id, name, plans });
        await nameDay();
        res.status(201).json({ routine: toRoutine(doc) });
    } catch (err) {
        res.status(500).json({ message: "Error saving day routine", error: err.message });
    }
};

exports.deleteRoutine = async (req, res) => {
    try {
        const result = await DayRoutine.deleteOne({ _id: req.params.id, userId: req.user._id });
        if (!result.deletedCount) return res.status(404).json({ message: "Day routine not found." });
        res.json({ message: "Day routine deleted" });
    } catch (err) {
        res.status(500).json({ message: "Error deleting day routine", error: err.message });
    }
};

exports.applyRoutine = async (req, res) => {
    try {
        const userId = req.user._id;
        const date = String(req.body?.date ?? "");
        const mode = req.body?.mode === "replace" ? "replace" : "add";
        if (!DATE_KEY.test(date)) return res.status(400).json({ message: "Pick a day." });

        const routine = await DayRoutine.findOne({ _id: req.params.id, userId });
        if (!routine) return res.status(404).json({ message: "Day routine not found." });

        const before = await DailyPlan.findOne({ userId, date }).select("dailyPlan").lean();
        const hadPlans = Boolean(before?.dailyPlan?.length);

        if (mode === "replace") {
            const day = await DailyPlan.findOne({ userId, date });
            if (day) {
                for (const plan of day.dailyPlan) await deleteTaskForPlan(userId, plan);
                day.dailyPlan = [];
                day.updatedAt = new Date();
                await day.save();
            }
        }

        let added = 0;
        for (const plan of routine.plans) {
            await addPlanToDay(userId, { date, ...plan.toObject() });
            added += 1;
        }

        // the day carries the routine's name ("edited" when it went around other plans)
        await DailyPlan.updateOne(
            { userId, date },
            { $set: { routineName: routine.name, routineEdited: mode === "add" && hadPlans } }
        );

        routine.usedAt = new Date();
        await routine.save();

        res.json({ message: "Day routine applied", added, mode });
    } catch (err) {
        res.status(500).json({ message: "Error applying day routine", error: err.message });
    }
};
