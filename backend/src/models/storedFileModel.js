// ============================================================================
// storedFileModel.js: a picture someone uploaded (a pinned memo picture or
// a profile photo), kept in MongoDB itself so it survives redeploys on hosts
// whose disk is wiped. Served at /api/files/<id> (routes/fileRoute.js).
// Pictures are small (the app crops them to ≤1200 px), far under MongoDB's
// 16 MB document limit.
// ============================================================================
const mongoose = require("mongoose");

const storedFileSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        purpose: { type: String, enum: ["memo", "profile"], required: true },
        contentType: { type: String, required: true },
        size: { type: Number, required: true },
        data: { type: Buffer, required: true },
    },
    { timestamps: true },
);

module.exports = mongoose.model("StoredFile", storedFileSchema);
