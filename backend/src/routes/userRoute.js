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
// TEMPORARY (testing): guests may change their profile photo too. To block
// them again, put guestGuard back after authMiddleware. A guest's photos are
// deleted with the rest of their data when the guest expires.
router.patch("/upload-profile", authMiddleware, upload.single("profilePicture"), userController.uploadProfilePicture);

module.exports = router;
