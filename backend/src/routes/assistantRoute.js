const express = require("express");
const router = express.Router();

const { sendMessage, getStatus, getBudget, confirmActions, undoPlan } = require("../controllers/assistantController");
const protect = require("../middleware/authMiddleware");
const { assistantLimiter } = require("../middleware/rateLimiter.js");

// ------------------------------
// NOTEBOOK HELPER (context/ai-assistant-plan.md)
// ------------------------------

router.get("/status", protect, getStatus);
router.get("/budget", protect, getBudget);
router.post("/", protect, assistantLimiter, sendMessage);
router.post("/confirm", protect, assistantLimiter, confirmActions);
router.post("/undo-plan", protect, assistantLimiter, undoPlan);

module.exports = router;
