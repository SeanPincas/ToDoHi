const express = require("express");
const router = express.Router();
const AuthController = require("../controllers/authController.js");
const AuthMiddleware = require("../middleware/authMiddleware.js");
const { authLimiter, guestLimiter } = require("../middleware/rateLimiter.js");

router.post("/register", authLimiter, AuthController.register);
router.post("/login", authLimiter ,AuthController.login);
router.post("/guest", guestLimiter, AuthController.guestLogin);

// Protected Route
router.get("/me", AuthMiddleware, AuthController.me);

module.exports = router;