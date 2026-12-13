const express = require("express");
const router = express.Router();

const auth = require("../middleware/authMiddleware.js");

const {
    createDailyPlanEntry,
    getDailyPlan,
    editDailyPlan,
    renameDay,
    updatePlanTime,
    deletePlan,
    copyDailyPlan,
    markDayComplete,
    setPlanDone
} = require("../controllers/dailyPlanController.js");
const {
    getPlanPresets,
    savePlanPreset,
    pinPlanPreset,
    deletePlanPreset
} = require("../controllers/planPresetController.js");

const {
    getRoutines,
    saveRoutine,
    deleteRoutine,
    applyRoutine
} = require("../controllers/dayRoutineController.js");

// Day Routines (a whole day saved under a name): before "/:date" too
router.get("/routines", auth, getRoutines);
router.post("/routines", auth, saveRoutine);
router.delete("/routines/:id", auth, deleteRoutine);
router.post("/routines/:id/apply", auth, applyRoutine);

// Plan Presets first: "/presets" would otherwise match "/:date"
router.get("/presets", auth, getPlanPresets);
router.post("/presets", auth, savePlanPreset);
router.patch("/presets/:id", auth, pinPlanPreset);
router.delete("/presets/:id", auth, deletePlanPreset);


router.post("/create", auth, createDailyPlanEntry);
router.patch("/name/:date", auth, renameDay);
router.get("/:date", auth, getDailyPlan);
router.put("/edit/:date/:planId", auth, editDailyPlan);
router.put("/time/:date/:planId", auth, updatePlanTime);
router.patch("/done/:date/:planId", auth, setPlanDone);
router.delete("/:date/:planId", auth, deletePlan);
router.post("/copy", auth, copyDailyPlan);
router.post("/complete", auth, markDayComplete);

module.exports = router;