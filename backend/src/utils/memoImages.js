// ============================================================================
// memoImages.js: pictures pinned on the Memo Board (image / polaroid /
// sticker items). The picture itself is stored in MongoDB
// (utils/storedFiles.js); the memo keeps its URL (/api/files/<id>).
//   - limits: 12 pictures per account, 5 per guest
//   - a picture is deleted with its memo (and with a guest's data)
// ============================================================================
const { deleteStoredFile } = require("./storedFiles");

const PICTURE_KINDS = ["image", "polaroid", "sticker"];
const MEMO_IMAGE_LIMIT_USER = 12;
const MEMO_IMAGE_LIMIT_GUEST = 5;
const MEMO_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

const memoImageLimitFor = (user) => (user?.isGuest ? MEMO_IMAGE_LIMIT_GUEST : MEMO_IMAGE_LIMIT_USER);

/** delete a memo's picture (a stored one, or an older one on disk) */
const deleteMemoImageFile = (imageUrl) => deleteStoredFile(imageUrl);

module.exports = {
    PICTURE_KINDS,
    MEMO_IMAGE_LIMIT_USER,
    MEMO_IMAGE_LIMIT_GUEST,
    MEMO_IMAGE_MAX_BYTES,
    memoImageLimitFor,
    deleteMemoImageFile,
};
