// ============================================================================
// dayRoutineModel.js
// Day Routines: a whole day's schedule saved under a name ("Weekday
// routine"), to put on any day in one go. Each plan keeps its times; applying
// a routine creates real plans (and their To-Do tasks) on that day.
// ============================================================================
const mongoose = require("mongoose");
const { validCategories } = require("../utils/helpers.js");

const routinePlanSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    startTime: { type: String, required: true }, // HH:mm
    endTime: { type: String, required: true }, // HH:mm
    category: { type: String, enum: validCategories, default: "others" },
    containerColor: { type: String, default: "#ffffff", match: /^#([0-9A-F]{3}){1,2}$/i },
}, { _id: false });

const dayRoutineSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    plans: { type: [routinePlanSchema], default: [] },
    usedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("DayRoutine", dayRoutineSchema);
