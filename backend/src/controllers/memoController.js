const Memo = require("../models/memoModel.js");
const { syncTaskFromMemo } = require("../utils/itemLinks.js");
const Task = require("../models/taskModel.js");
const User = require("../models/userModel.js");

const { getNextZIndex } = require("../utils/memoBoard");
const {
    PICTURE_KINDS,
    memoImageLimitFor,
    deleteMemoImageFile,
} = require("../utils/memoImages");
const { saveUpload, deleteStoredFile } = require("../utils/storedFiles");
const { validCategories } = require("../utils/helpers");
const {
    MEMO_TITLE_MAX_LENGTH,
    MEMO_CONTENT_MAX_LENGTH,
    normalizeMemoTitle,
    normalizeMemoContent,
    validateMemoLengths,
    CREATABLE_KINDS,
    normalizeListItems,
    validateListItems,
} = require("../utils/memoLimits");

// --------------------------- CREATE MEMO MANUALLY ---------------------------
exports.createMemo = async (req, res) => {
    try {
        const { title, content, category, containerColor, pinColor, position } = req.body
        const kind = CREATABLE_KINDS.includes(req.body.kind) ? req.body.kind : "memo";
        const normalizedTitle = normalizeMemoTitle(title);
        // a list keeps its words in rows, not in content
        const normalizedContent = kind === "list" ? "" : normalizeMemoContent(content);
        const listItems = kind === "list" ? normalizeListItems(req.body.listItems) : [];
        const memoLengthError =
            validateMemoLengths({ title: normalizedTitle, content: normalizedContent }) ||
            validateListItems(listItems);

        if (memoLengthError) {
            return res.status(400).json({ message: memoLengthError });
        }

        const nextZ = await getNextZIndex(req.user._id);

        const newMemo = await Memo.create({
            userId: req.user._id,
            kind,
            listItems,
            title: normalizedTitle,
            content: normalizedContent,
            category: validCategories.includes(category) ? category : "others",
            containerColor: containerColor || "#ffffff",
            pinColor: pinColor || "#d32f2f",
            position: {
                xPct: position?.xPct ?? 50,
                yPct: position?.yPct ?? 50,
                z: nextZ
            }
        });

        // ---------------- STATS: increment totalMemosCreated ----------------
        await User.findByIdAndUpdate(
            req.user._id,
            { $inc: { "stats.totalMemosCreated": 1 } }
        );

        res.status(201).json({ message: "Memo Created Successfully", memo: newMemo })
    } catch (err) {
        console.error("[memoController] createMemo failed:", err);
        res.status(500).json({ message: "Error Creating Memo", error: err.message })
    }
}

const HEX_COLOR = /^#([0-9A-F]{3}){1,2}$/i;

// --------------------------- CREATE A PICTURE ---------------------------
// The file came through memoImageUpload (in memory); it's only stored once
// every check has passed, and removed again if creating the memo fails.
exports.createImageMemo = async (req, res) => {
    let imageUrl = null;
    try {
        if (!req.file) return res.status(400).json({ message: "Choose a picture to pin." });

        const kind = PICTURE_KINDS.includes(req.body.kind) ? req.body.kind : null;
        if (!kind) {
            return res.status(400).json({ message: "That kind of picture can't be pinned." });
        }
        // a sticker is a cut-out: PNG only (it keeps the see-through parts)
        if (kind === "sticker" && req.file.mimetype !== "image/png") {
            return res.status(400).json({ message: "Stickers must be PNG pictures." });
        }

        const limit = memoImageLimitFor(req.user);
        const used = await Memo.countDocuments({ userId: req.user._id, kind: { $in: PICTURE_KINDS } });
        if (used >= limit) {
            return res.status(400).json({
                message: `You've pinned ${limit} pictures, the most ${req.user.isGuest ? "a guest" : "an account"} can have. Delete one to add another.`,
            });
        }

        const normalizedTitle = normalizeMemoTitle(req.body.title);
        const lengthError = validateMemoLengths({ title: normalizedTitle, content: "" });
        if (lengthError) {
            return res.status(400).json({ message: lengthError });
        }

        const aspect = Number(req.body.aspect);
        const pinColor = /^#([0-9A-F]{3}){1,2}$/i.test(req.body.pinColor || "") ? req.body.pinColor : "#d32f2f";
        const nextZ = await getNextZIndex(req.user._id);
        imageUrl = await saveUpload(req.file, req.user._id, "memo");

        const memo = await Memo.create({
            userId: req.user._id,
            kind,
            title: normalizedTitle,
            content: "",
            imageUrl,
            // a polaroid's photo is square (Classic) or 3:4 (Mini)
            imageAspect:
                kind === "polaroid"
                    ? aspect < 0.9 ? 0.75 : 1
                    : Number.isFinite(aspect) ? Math.min(2.5, Math.max(0.4, aspect)) : 1,
            ...(kind === "polaroid" && HEX_COLOR.test(req.body.captionColor || "") ? { captionColor: req.body.captionColor } : {}),
            category: validCategories.includes(req.body.category) ? req.body.category : "others",
            pinColor,
            position: { xPct: 50, yPct: 50, z: nextZ },
        });

        await User.findByIdAndUpdate(req.user._id, { $inc: { "stats.totalMemosCreated": 1 } });

        res.status(201).json({ message: "Picture Pinned", memo });
    } catch (err) {
        if (imageUrl) await deleteStoredFile(imageUrl);
        console.error("[memoController] createImageMemo failed:", err);
        res.status(500).json({ message: "Error Pinning Picture", error: err.message });
    }
};

// --------------------------- CREATE MEMO FROM TASK ---------------------------
exports.createMemoFromTask = async (req, res) => {
    try {
        const { taskId, pinColor } = req.body;

        const task = await Task.findOne({
            _id: taskId,
            userId: req.user._id
        });

        if (!task) return res.status(404).json({ message: "Task Not Found" });

        const category = validCategories.includes(task.category)
            ? task.category
            : "others";

        // Determine next zIndex
        const nextZ = await getNextZIndex(req.user._id);
        const normalizedTitle = normalizeMemoTitle(task.title).slice(0, MEMO_TITLE_MAX_LENGTH);
        const normalizedContent = normalizeMemoContent(task.description).slice(0, MEMO_CONTENT_MAX_LENGTH);

        // Copy the Task data into the Memo
        const newMemo = await Memo.create({
            userId: req.user._id,
            taskSourceId: task._id,
            title: normalizedTitle,
            content: normalizedContent,
            category: category,
            containerColor: task.containerColor || "#fff2b3",
            pinColor: pinColor || "#d32f2f",
            position: {
                xPct: 50,
                yPct: 50,
                z: nextZ
            }
        });

        // ---------------- STATS: increment totalMemosCreated ----------------
        await User.findByIdAndUpdate(
            req.user._id,
            { $inc: { "stats.totalMemosCreated": 1 } }
        );

        // the task remembers its memo (two-way description <-> note)
        await Task.updateOne({ _id: task._id, userId: req.user._id }, { $set: { memoId: newMemo._id } });

        res.status(201).json({ message: "Memo Created From Task", memo: newMemo });
    } catch (err) {
        console.error("[memoController] createMemoFromTask failed:", err);
        res.status(500).json({ message: " Error Creating Memo From Task", error: err.message })
    };
}

// -------------------------------- GET ALL MEMOS --------------------------------
exports.getAllMemos = async (req, res) => {
    try {
        const memos = await Memo.find({ userId: req.user._id })
            .sort({ "position.z": 1, createdAt: -1 });
        res.json(memos);
    } catch (err) {
        console.error("[memoController] getAllMemos failed:", err);
        res.status(500).json({ message: "Error Fetching Memos", error: err.message })
    }
}

// ------------------------------ UPDATE MEMO CONTENT ------------------------------
exports.updateMemo = async (req, res) => {
    try {
        const { id } = req.params;

        const {
            title,
            content,
            category,
            containerColor,
            pinColor
        } = req.body
        const existing = await Memo.findOne({ _id: id, userId: req.user._id }).select("kind");
        if (!existing) return res.status(404).json({ message: "Memo Not Found" });
        const isList = existing.kind === "list";

        const normalizedTitle = normalizeMemoTitle(title);
        const normalizedContent = isList ? "" : normalizeMemoContent(content);
        // rows change only when they're sent (a list's kind never changes)
        const listItems = isList && Array.isArray(req.body.listItems) ? normalizeListItems(req.body.listItems) : null;
        const memoLengthError =
            validateMemoLengths({ title: normalizedTitle, content: normalizedContent }) ||
            (listItems ? validateListItems(listItems) : null);

        if (memoLengthError) {
            return res.status(400).json({ message: memoLengthError });
        }

        const updateMemo = await Memo.findOneAndUpdate(
            { _id: id, userId: req.user._id },
            {
                title: normalizedTitle,
                content: normalizedContent,
                ...(listItems ? { listItems } : {}),
                ...(HEX_COLOR.test(req.body.captionColor || "") ? { captionColor: req.body.captionColor } : {}),
                category,
                containerColor,
                pinColor
            },
            { new: true, runValidators: true }
        )

        if (!updateMemo) return res.status(404).json({ message: "Memo Not Found" });

        // a memo made from a task: its note is the task's description too
        await syncTaskFromMemo(updateMemo);

        res.json({ message: "Memo Updated Successfully", memo: updateMemo });
    } catch (err) {
        console.error("[memoController] updateMemo failed:", err);
        res.status(500).json({ message: "Error Updating Memo", error: err.message });
    }
};

// ------------------------------ UPDATE MEMO LAYOUT -----------------------------
// Edit mode's rotate / resize / flip, when the layout item carries them
// (clamped to the model's limits; anything missing stays as it is).
const layoutTransformUpdate = (item) => {
    const update = {};
    if (typeof item.rotation === "number" && Number.isFinite(item.rotation)) {
        let r = ((item.rotation % 360) + 360) % 360;
        if (r > 180) r -= 360;
        update["transform.rotation"] = Math.round(r * 10) / 10;
    }
    if (typeof item.scale === "number" && Number.isFinite(item.scale)) {
        update["transform.scale"] = Math.round(Math.min(1.8, Math.max(0.6, item.scale)) * 100) / 100;
    }
    if (typeof item.flipX === "boolean") {
        update["transform.flipX"] = item.flipX;
    }
    return update;
};

exports.updateMemoLayout = async (req, res) => {
    try {
        const userId = req.user._id;
        const { layout } = req.body;

        // ---------------------------------------------------------------------
        // 1️⃣ VALIDATION
        // ---------------------------------------------------------------------

        if (!Array.isArray(layout)) {
            return res.status(400).json({
                message: "Layout must be an array"
            });
        }

        if (layout.length === 0) {
            return res.status(400).json({
                message: "Layout cannot be empty"
            });
        }

        // Validate each item shape
        for (const item of layout) {
            if (
                !item.id ||
                typeof item.xPct !== "number" ||
                typeof item.yPct !== "number" ||
                typeof item.z !== "number"
            ) {
                return res.status(400).json({
                    message: "Invalid layout item structure"
                });
            }

            if (
                item.xPct < 0 || item.xPct > 100 ||
                item.yPct < 0 || item.yPct > 100
            ) {
                return res.status(400).json({
                    message: "xPct / yPct must be between 0 and 100"
                });
            }
        }

        // ---------------------------------------------------------------------
        // 2️⃣ OWNERSHIP CHECK
        // ---------------------------------------------------------------------

        const memoIds = layout.map(item => item.id);

        const existingMemos = await Memo.find({
            _id: { $in: memoIds },
            userId
        });

        if (existingMemos.length !== layout.length) {
            return res.status(403).json({
                message: "One or more memos do not belong to user"
            });
        }

        // ---------------------------------------------------------------------
        // 3️⃣ SORT + COMPACT Z (BACKEND SAFETY NET)
        // ---------------------------------------------------------------------

        // Sort by z ascending (bottom → top)
        const sortedLayout = [...layout].sort((a, b) => a.z - b.z);

        // ---------------------------------------------------------------------
        // 4️⃣ BULK UPDATE (ATOMIC)
        // ---------------------------------------------------------------------

        const bulkOps = sortedLayout.map((item, index) => ({
            updateOne: {
                filter: { _id: item.id, userId },
                update: {
                    "position.xPct": item.xPct,
                    "position.yPct": item.yPct,
                    "position.z": index, // compacted, authoritative
                    ...layoutTransformUpdate(item),
                }
            }
        }));

        await Memo.bulkWrite(bulkOps);

        res.json({
            message: "Memo layout updated successfully"
        });

    } catch (err) {
        console.error("[memoController] updateMemoLayout failed:", err);
        res.status(500).json({
            message: "Failed to update memo layout",
            error: err.message
        });
    }
};

// -------------------------------- DELETE MEMO ----------------------------------
exports.deleteMemo = async (req, res) => {
    try {
        const { id } = req.params;

        const deleted = await Memo.findOneAndDelete({
            _id: id,
            userId: req.user._id
        });

        if (!deleted) return res.status(404).json({ message: "Memo Not Found" });

        // a picture's file goes with it
        await deleteMemoImageFile(deleted.imageUrl);

        res.json({ message: "Memo Deleted Successfully" });

    } catch (err) {
        console.error("[memoController] deleteMemo failed:", err);
        res.status(500).json({ message: "Error Deleting Memo", error: err.message });
    }
};
