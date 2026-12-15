// ============================================================================
// taskPresetController.js
// "Preset Tasks": tasks a user saves to add again on any day in one click.
// Stored in the user's TaskCollection named PRESET_COLLECTION (one per user),
// so bundles ("Morning routine") can become more collections later.
// ============================================================================

const TaskCollection = require("../models/taskCollectionModel.js");
const { categoryList, hexColorPattern } = require("../utils/taskConstants");

const { guestTaskPresets } = require("../utils/guestAccounts");

const PRESET_COLLECTION = "Preset Tasks";
const MAX_PRESETS = 100;

const getPresetCollection = (userId) =>
    TaskCollection.findOneAndUpdate(
        { userId, name: PRESET_COLLECTION },
        { $setOnInsert: { userId, name: PRESET_COLLECTION, tasks: [] } },
        { upsert: true, new: true }
    );

const toPreset = (item) => ({
    _id: String(item._id),
    title: item.title,
    description: item.description,
    category: item.category,
    containerColor: item.containerColor,
});

// GET /api/task-presets
exports.getPresets = async (req, res) => {
    try {
        // a guest made before guests got starter presets: give them the set once
        // (only when they've never had a preset list, so deleting all stays empty)
        if (req.user.isGuest && !(await TaskCollection.exists({ userId: req.user._id, name: PRESET_COLLECTION }))) {
            await TaskCollection.updateOne(
                { userId: req.user._id, name: PRESET_COLLECTION },
                { $setOnInsert: { userId: req.user._id, name: PRESET_COLLECTION, tasks: guestTaskPresets(), lastUsedAt: new Date() } },
                { upsert: true }
            );
        }
        const collection = await getPresetCollection(req.user._id);
        return res.json({ presets: collection.tasks.map(toPreset) });
    } catch (err) {
        return res.status(500).json({ message: "Error fetching preset tasks", error: err.message });
    }
};

// POST /api/task-presets  { title, description?, category?, containerColor? }
// Saving the same title again updates that preset instead of duplicating it.
exports.savePreset = async (req, res) => {
    try {
        const title = String(req.body?.title ?? "").trim();
        if (!title) return res.status(400).json({ message: "A preset needs a title." });

        const description = String(req.body?.description ?? "").trim();
        const category = categoryList.includes(req.body?.category) ? req.body.category : "others";
        const containerColor = hexColorPattern.test(String(req.body?.containerColor ?? ""))
            ? req.body.containerColor
            : "#ffffff";

        const collection = await getPresetCollection(req.user._id);
        const existing = collection.tasks.find((item) => item.title.toLowerCase() === title.toLowerCase());

        if (existing) {
            existing.description = description;
            existing.category = category;
            existing.containerColor = containerColor;
        } else {
            if (collection.tasks.length >= MAX_PRESETS) {
                return res.status(400).json({ message: `You can keep up to ${MAX_PRESETS} preset tasks.` });
            }
            collection.tasks.push({
                title,
                description,
                category,
                containerColor,
                defaultOrderIndex: collection.tasks.length,
            });
        }

        collection.lastUsedAt = new Date();
        await collection.save();

        const saved = existing ?? collection.tasks[collection.tasks.length - 1];
        return res.status(existing ? 200 : 201).json({ preset: toPreset(saved) });
    } catch (err) {
        return res.status(500).json({ message: "Error saving preset task", error: err.message });
    }
};

// DELETE /api/task-presets/:id
exports.deletePreset = async (req, res) => {
    try {
        const result = await TaskCollection.updateOne(
            { userId: req.user._id, name: PRESET_COLLECTION },
            { $pull: { tasks: { _id: req.params.id } } }
        );
        if (!result.modifiedCount) return res.status(404).json({ message: "Preset task not found." });
        return res.json({ message: "Preset task deleted" });
    } catch (err) {
        return res.status(500).json({ message: "Error deleting preset task", error: err.message });
    }
};
