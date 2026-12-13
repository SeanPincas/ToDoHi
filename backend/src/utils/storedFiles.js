// ============================================================================
// storedFiles.js: save an uploaded picture into MongoDB and delete it again.
//   saveUpload(file, userId, purpose) → "/api/files/<id>"  (the URL to keep)
//   deleteStoredFile(url)             → removes it; also still removes an
//                                       older picture saved on disk under
//                                       /uploads/... (from before this change)
// ============================================================================
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const StoredFile = require("../models/storedFileModel");

const FILE_URL_PREFIX = "/api/files/";
const UPLOADS_DIR = path.resolve("uploads");

/** multer's in-memory file → a StoredFile; returns the URL to save on the memo / user */
const saveUpload = async (file, userId, purpose) => {
    const stored = await StoredFile.create({
        userId,
        purpose,
        contentType: file.mimetype,
        size: file.size,
        data: file.buffer,
    });
    return `${FILE_URL_PREFIX}${stored._id}`;
};

/** the StoredFile id in a "/api/files/<id>" URL, or null */
const storedFileIdFrom = (url) => {
    if (typeof url !== "string" || !url.startsWith(FILE_URL_PREFIX)) return null;
    const id = url.slice(FILE_URL_PREFIX.length);
    return mongoose.isValidObjectId(id) ? id : null;
};

/** delete a picture by the URL it was saved under (never throws) */
const deleteStoredFile = async (url) => {
    try {
        const id = storedFileIdFrom(url);
        if (id) {
            await StoredFile.deleteOne({ _id: id });
            return;
        }
        // an older picture on disk: only ever inside the uploads folder
        if (typeof url === "string" && url.startsWith("/uploads/")) {
            const filePath = path.resolve(UPLOADS_DIR, "." + url.slice("/uploads".length));
            if (!filePath.startsWith(UPLOADS_DIR + path.sep)) return;
            await fs.promises.unlink(filePath);
        }
    } catch (err) {
        if (err.code !== "ENOENT") console.error("[storedFiles] couldn't delete", url, err.message);
    }
};

module.exports = { FILE_URL_PREFIX, saveUpload, storedFileIdFrom, deleteStoredFile };
