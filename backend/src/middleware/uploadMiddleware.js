// ============================================================================
// uploadMiddleware.js: multer for the profile photo (field "profilePicture").
// Held in memory: the controller saves it into MongoDB (utils/storedFiles.js).
// ============================================================================
const multer = require("multer");
const path = require("path");

// --------------------------- STORAGE CONFIG ---------------------------
const storage = multer.memoryStorage();

// --------------------------- FILE FILTER ---------------------------
// Only allow image file only
const fileFilter = (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif/;
    const ext = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mime = allowedTypes.test(file.mimetype);

    if (ext && mime) {
        cb(null, true);
    } else {
        cb(new Error ("Only Image files (JPG, PNG, GIF) are allowed"));
    }
}

// Only allow image file limit size to 8MB
const upload = multer({
    storage,
    fileFilter,
    limits: { fileSize: 8 * 1024 * 1024 } // 8mb in bytes
});

module.exports = upload;