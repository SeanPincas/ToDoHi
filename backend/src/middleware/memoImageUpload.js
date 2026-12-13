// ============================================================================
// memoImageUpload.js: multer for Memo Board pictures (field "image").
// JPG, PNG, WebP or GIF up to 8 MB, held in memory: the controller saves it
// into MongoDB (utils/storedFiles.js), so nothing is written to disk.
// ============================================================================
const multer = require("multer");
const { MEMO_IMAGE_MAX_BYTES } = require("../utils/memoImages");

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) return cb(null, true);
    const err = new Error("Pictures must be JPG, PNG, WebP or GIF.");
    err.status = 400;
    cb(err);
};

const upload = multer({ storage, fileFilter, limits: { fileSize: MEMO_IMAGE_MAX_BYTES, files: 1 } });

/** upload.single("image"), with multer's errors answered as 400s */
const memoImageUpload = (req, res, next) =>
    upload.single("image")(req, res, (err) => {
        if (!err) return next();
        const message =
            err.code === "LIMIT_FILE_SIZE" ? "That picture is over 8 MB." : err.message || "Couldn't upload that picture.";
        res.status(400).json({ message });
    });

module.exports = memoImageUpload;
