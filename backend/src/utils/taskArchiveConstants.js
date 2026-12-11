// ============================================================================
// File Name: taskArchiveConstants.js
// Purpose:
// - Central shared archive-domain constants.
// - Defines allowed archive types and archive reasons.
// ============================================================================

const archiveTypeList = ["failed", "completed"];

const archiveReasonList = [
    "review-pending",
    "repeat-unselected",
    "repeat-selected-source",
    "review-window-expired",
    "manual-clear",
    // reviewed but not repeated: kept until retention, never offered again
    "review-done"
];

module.exports = {
    archiveTypeList,
    archiveReasonList
};
