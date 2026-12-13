const express = require("express");
const router = express.Router();
const memoController = require("../controllers/memoController.js");
const authMiddleware = require("../middleware/authMiddleware.js");
const memoImageUpload = require("../middleware/memoImageUpload.js");

router.post("/", authMiddleware, memoController.createMemo);
router.post("/from-task", authMiddleware, memoController.createMemoFromTask);
// a picture (multipart: image + title, category, pinColor, aspect, kind)
router.post("/image", authMiddleware, memoImageUpload, memoController.createImageMemo);

router.get("/", authMiddleware, memoController.getAllMemos);

router.put("/:id", authMiddleware, memoController.updateMemo);
router.patch("/layout", authMiddleware, memoController.updateMemoLayout);

router.delete("/:id", authMiddleware, memoController.deleteMemo);

module.exports = router;