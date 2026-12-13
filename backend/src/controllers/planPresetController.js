// ============================================================================
// planPresetController.js
// "Plan Presets": Daily Planner plans a user saves to plan again on any day.
// Kept in the PlanHistory collection (older builds saved a copy there on
// every create/edit, so reads de-duplicate by title and keep the newest).
// A preset keeps everything but the time; its usual length (defaultDuration)
// lets the Add Plan modal fill the end time from the start.
// ============================================================================

const PlanHistory = require("../models/planHistoryModel.js");
const { validCategories } = require("../utils/helpers.js");

const MAX_PRESETS = 100;
const HEX = /^#([0-9A-F]{3}){1,2}$/i;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const titleQuery = (userId, title) => ({ userId, title: new RegExp(`^${escapeRegex(title)}$`, "i") });

const toPreset = (doc) => ({
    _id: String(doc._id),
    title: doc.title,
    description: doc.description || "",
    category: doc.category,
    containerColor: doc.containerColor,
    duration: Number(doc.defaultDuration) || 60,
    isFavorite: !!doc.isFavorite,
    usedAt: doc.usedAt || doc.createdAt,
});

/** Newest first, one per title (case-insensitive). */
const dedupe = (docs) => {
    const seen = new Set();
    return docs.filter((doc) => {
        const key = String(doc.title || "").trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

/**
 * Save (or update) the preset with this title. Used by POST /presets and by
 * creating a plan with saveAsPreset. Returns the preset, or null when full.
 */
const upsertPlanPreset = async (userId, input) => {
    const title = String(input.title ?? "").trim();
    if (!title) return null;
    const duration = Math.round(Number(input.duration));
    const fields = {
        title,
        description: String(input.description ?? "").trim(),
        category: validCategories.includes(input.category) ? input.category : "others",
        containerColor: HEX.test(String(input.containerColor ?? "")) ? input.containerColor : "#ffffff",
        defaultDuration: duration > 0 && duration <= 1440 ? duration : 60,
        usedAt: new Date(),
    };

    const existing = await PlanHistory.find(titleQuery(userId, title)).sort({ createdAt: -1 });
    if (existing.length) {
        const [keep, ...extra] = existing;
        Object.assign(keep, fields);
        await keep.save();
        if (extra.length) await PlanHistory.deleteMany({ _id: { $in: extra.map((d) => d._id) } });
        return toPreset(keep);
    }

    const count = (await PlanHistory.distinct("title", { userId })).length;
    if (count >= MAX_PRESETS) return null;
    const created = await PlanHistory.create({ userId, ...fields });
    return toPreset(created);
};
exports.upsertPlanPreset = upsertPlanPreset;

// GET /api/daily-plans/presets
exports.getPlanPresets = async (req, res) => {
    try {
        const docs = await PlanHistory.find({ userId: req.user._id }).sort({ usedAt: -1, createdAt: -1 }).lean();
        return res.json({ presets: dedupe(docs).map(toPreset) });
    } catch (err) {
        return res.status(500).json({ message: "Error fetching plan presets", error: err.message });
    }
};

// POST /api/daily-plans/presets { title, description?, category?, containerColor?, duration? }
exports.savePlanPreset = async (req, res) => {
    try {
        if (!String(req.body?.title ?? "").trim()) return res.status(400).json({ message: "A preset needs a title." });
        const preset = await upsertPlanPreset(req.user._id, req.body || {});
        if (!preset) return res.status(400).json({ message: `You can keep up to ${MAX_PRESETS} plan presets.` });
        return res.status(201).json({ preset });
    } catch (err) {
        return res.status(500).json({ message: "Error saving plan preset", error: err.message });
    }
};

// PATCH /api/daily-plans/presets/:id { isFavorite }
exports.pinPlanPreset = async (req, res) => {
    try {
        const doc = await PlanHistory.findOne({ _id: req.params.id, userId: req.user._id });
        if (!doc) return res.status(404).json({ message: "Plan preset not found." });
        doc.isFavorite = !!req.body?.isFavorite;
        await doc.save();
        return res.json({ preset: toPreset(doc) });
    } catch (err) {
        return res.status(500).json({ message: "Error updating plan preset", error: err.message });
    }
};

// DELETE /api/daily-plans/presets/:id  (removes older copies with that title too)
exports.deletePlanPreset = async (req, res) => {
    try {
        const doc = await PlanHistory.findOne({ _id: req.params.id, userId: req.user._id });
        if (!doc) return res.status(404).json({ message: "Plan preset not found." });
        await PlanHistory.deleteMany(titleQuery(req.user._id, doc.title));
        return res.json({ message: "Plan preset deleted" });
    } catch (err) {
        return res.status(500).json({ message: "Error deleting plan preset", error: err.message });
    }
};
