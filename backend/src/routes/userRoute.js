const express = require("express");
const router = express.Router();
const userController = require("../controllers/userController.js");
const authMiddleware = require("../middleware/authMiddleware.js");
const upload = require("../middleware/uploadMiddleware.js");
const guestGuard = require("../middleware/guestGuard.js");

router.patch("/preference", authMiddleware, userController.updatePreference);
// account details: not for guest notebooks
router.patch("/profile", authMiddleware, guestGuard, userController.updateProfile);
router.patch("/change-password", authMiddleware, guestGuard, userController.changePassword);
router.patch("/upload-profile", authMiddleware, guestGuard, upload.single("profilePicture"), userController.uploadProfilePicture);

module.exports = router;
