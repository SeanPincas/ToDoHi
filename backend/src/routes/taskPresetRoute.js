const express = require("express");
const router = express.Router();

const auth = require("../middleware/authMiddleware.js");
const { getPresets, savePreset, deletePreset } = require("../controllers/taskPresetController.js");

// Preset Tasks: saved tasks to add again on any day
router.get("/", auth, getPresets);
router.post("/", auth, savePreset);
router.delete("/:id", auth, deletePreset);

module.exports = router;
