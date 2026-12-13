// ============================================================================
// fileRoute.js: GET /api/files/:id serves a stored picture (memo pictures,
// profile photos). Public like the old /uploads folder was, since <img> tags
// can't send a login token; ids are unguessable enough for a portfolio app.
// A picture never changes (a new upload gets a new id), so browsers may
// keep it for a year.
// ============================================================================
const express = require("express");
const mongoose = require("mongoose");
const StoredFile = require("../models/storedFileModel");

const router = express.Router();

router.get("/:id", async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();
        const file = await StoredFile.findById(req.params.id).select("contentType data");
        if (!file) return res.status(404).end();

        res.set({
            "Content-Type": file.contentType,
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "cross-origin",
        });
        // a full (not .lean()) document gives data as a Node Buffer of exactly the picture's bytes
        res.send(file.data);
    } catch (err) {
        console.error("[fileRoute] serving a file failed:", err);
        res.status(500).end();
    }
});

module.exports = router;
