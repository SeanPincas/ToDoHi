const express = require("express");
const router = express.Router();

const { getStats, getStatsHistory } = require("../controllers/statsController");
const protect = require("../middleware/authMiddleware");

// ------------------------------
// USER STATS (READ ONLY)
// ------------------------------

router.get("/", protect, getStats);

// raw history for the dashboard charts (the client groups it into days)
router.get("/history", protect, getStatsHistory);

module.exports = router;