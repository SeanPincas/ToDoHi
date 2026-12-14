// I Offer This Project For the Lord, My God Jesus Christ
const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const connectDB = require("./config/db.js");
const { apiLimiter } = require("./middleware/rateLimiter.js");

// Import Scheduler (new)
const { startScheduler } = require("./utils/scheduler.js");

// Import Routes (use require instead of import)
const authRoutes = require("./routes/authRoute.js");
const userRoutes = require("./routes/userRoute.js");
const taskRoutes = require("./routes/taskRoute.js");
const memoRoutes = require("./routes/memoRoute.js");
const dailyPlanRoutes = require("./routes/dailyPlanRoute.js");
const quoteRoutes = require("./routes/quoteRoute.js");
const statsRoutes = require("./routes/statsRoute.js");
const taskPresetRoutes = require("./routes/taskPresetRoute.js");
const fileRoutes = require("./routes/fileRoute");
const assistantRoutes = require("./routes/assistantRoute.js");

// Environment Setup
dotenv.config();

// Initialize Express App
const app = express();

// Behind a host's proxy (Render, Railway…), the visitor's real IP is in
// X-Forwarded-For: trust that one hop, or the rate limits would count every
// visitor as the same person. (Harmless locally, where there's no proxy.)
app.set("trust proxy", 1);

// CORS first, so even a "too many requests" reply reaches the browser readably.
// FRONTEND_ORIGIN may list several sites, comma-separated, e.g.
// FRONTEND_ORIGIN=https://todohi.vercel.app,http://localhost:5175
const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
app.use(cors({
  origin: allowedOrigins,
  credentials: true
}));

app.use(apiLimiter);
app.use(express.json());

// ---------------- ROUTES ----------------
app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/memoboard", memoRoutes);
app.use("/api/daily-plans", dailyPlanRoutes);
app.use("/api/quotes", quoteRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/task-presets", taskPresetRoutes);
app.use("/api/files", fileRoutes); // stored pictures (memo pictures, profile photos)
app.use("/api/assistant", assistantRoutes); // notebook helper (context/ai-assistant-plan.md)

app.use("/uploads", express.static("uploads")); // older pictures saved on disk, before /api/files

// ---------------- BASE ROUTE ----------------
app.get("/", (req, res) => res.send("ToDoHi Backend Running . . ."));

// ---------------- START SERVER ----------------
const startServer = async () => {
  try {
    // Connect to MongoDB
    await connectDB(); // db.js logs the host and database once connected

    // Start Scheduler after DB connection
    startScheduler({
      enabled: true,
      schedule: "*/5 * * * *", // Every 5 minutes
    });

    // Start listening
    const PORT = process.env.PORT || 3500;
    app.listen(PORT, () =>
      console.log(`[Server] Running on port ${PORT}`)
    );
  } catch (err) {
    console.error("[Server] Failed to start:", err);
  }
};

startServer();
