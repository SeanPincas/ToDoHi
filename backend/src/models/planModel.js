const mongoose = require("mongoose");

// Define categories as plain text (no emojis)
const categoryList = [
    'cleaning', 'work', 'study', 'fitness', 'health', 'cooking',
    'relax', 'praying', 'hobby', 'social', 'self-care', 'finance',
    'errands', 'pet-care', 'learning', 'creative', 'maintenance',
    'shopping', 'travel', 'others'
];

const planSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trime: true
    },
    description: {
        type: String,
        default: ""
    },
    // Time Info
    startTime: {
        type: String,
        required: true,
    },                          // HH : mm
    endTime: {
        type: String,
        required: true
    },                          // HH : mm
    // minutes; older and sample entries may not have it (the times are what count)
    duration: {
        type: Number,
        default: 0
    },

    category: {
        type: String,
        enum: categoryList,
        default: "others"
    },
    containerColor: {
        type: String,
        default: "#ffffff"
    },

    // Optional auto-generated links
    linkedTaskId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Task",
        default: null
    },

    linkedMemoId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Memo",
        default: null
    },

    // Done is manual: the user ticks a plan off. A plan whose time has passed
    // is NOT done by itself.
    isDone: { type: Boolean, default: false },
    doneAt: { type: Date, default: null },

    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }

});

// Used as the sub-document schema of DailyPlan.dailyPlan: each plan gets its
// own _id (ticking, editing and deleting a plan all go by it).
module.exports = planSchema;
