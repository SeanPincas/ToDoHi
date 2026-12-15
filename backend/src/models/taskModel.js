const mongoose = require("mongoose");
const { categoryList, hexColorPattern } = require("../utils/taskConstants");

// Define the Task schema
const taskSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        default: ''
    },
    // Category is now purely text-based
    category: {
        type: String,
        enum: categoryList,
        default: 'others'
    },
    status: {
        type: String,
        enum: ['pending', 'completed', 'failed'],
        default: 'pending'
    },
    completedAt: {
        type: Date,
        default: null
    },
    completedOnce: {
        type: Boolean,
        default: false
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
        type: Number, // Useful for drag-and-drop UI ordering
        default: 0
    },
    isExpired: {
        type: Boolean,
        default: false
    },
    // A plan's own To-Do task (utils/itemLinks.js): the plan's day + its id
    linkedPlanDate: {
        type: String, // YYYY-MM-DD
        default: null
    },
    linkedPlanId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    },
    // Optional: link between a Task and a Memo entry
    memoId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Memo",
        default: null
    },
    // Visual customization (color theme for frontend display)
    containerColor: {
        type: String,
        default: '#ffffff',
        match: hexColorPattern
    }
});

// Ensure virtuals are included when converting documents to JSON
taskSchema.set('toJSON', { virtuals: true });


// A new task goes to the TOP of the list: one place before the user's current
// first task (Add Task, presets, Todo-kun, plans and repeats alike). Only when
// the creator didn't set a place itself (the guest seed does).
taskSchema.pre("validate", async function placeNewTaskFirst() {
    if (!this.isNew || !this.$isDefault("orderIndex")) return;
    const first = await this.constructor.findOne({ userId: this.userId }).sort({ orderIndex: 1 }).select("orderIndex").lean();
    this.orderIndex = first ? (first.orderIndex ?? 0) - 1 : 0;
});

module.exports = mongoose.model("Task", taskSchema);
