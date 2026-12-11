const mongoose = require("mongoose");
const { categoryList, hexColorPattern } = require("../utils/taskConstants");
const { archiveTypeList, archiveReasonList } = require("../utils/taskArchiveConstants");

const taskArchiveSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    originalTaskId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Task",
        required: true,
        index: true
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        default: ""
    },
    category: {
        type: String,
        enum: categoryList,
        default: "others"
    },
    status: {
        type: String,
        enum: archiveTypeList,
        required: true
    },
    completedAt: {
        type: Date,
        default: null
    },
    failedAt: {
        type: Date,
        default: null
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    deadline: {
        type: Date,
        default: null
    },
    orderIndex: {
        type: Number,
        default: 0
    },
    isExpired: {
        type: Boolean,
        default: false
    },
    memoId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Memo",
        default: null
    },
    containerColor: {
        type: String,
        default: "#ffffff",
        match: hexColorPattern
    },
    archivedAt: {
        type: Date,
        default: Date.now,
        index: true
    },
    archiveType: {
        type: String,
        enum: archiveTypeList,
        required: true
    },
    archiveReason: {
        type: String,
        enum: archiveReasonList,
        required: true
    },
    sourceCycleKey: {
        type: String,
        default: null
    },
    repeatedAt: {
        type: Date,
        default: null,
        index: true
    },
    repeatedIntoTaskId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Task",
        default: null
    },
    retentionDeleteAt: {
        type: Date,
        default: null,
        index: true
    }
}, {
    versionKey: false
});

taskArchiveSchema.set("toJSON", { virtuals: true });

// Safety net: every archive entry must expire. Code that builds entries
// through utils/taskArchive.js already sets retentionDeleteAt; anything that
// doesn't (a direct create / insertMany) gets the default retention here, so
// no entry can sit in the archive forever.
const DEFAULT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
taskArchiveSchema.pre("validate", function setDefaultRetention(next) {
    if (!this.retentionDeleteAt) {
        const from = this.archivedAt ? new Date(this.archivedAt) : new Date();
        this.retentionDeleteAt = new Date(from.getTime() + DEFAULT_RETENTION_MS);
    }
    next();
});

module.exports = mongoose.model("TaskArchive", taskArchiveSchema);
