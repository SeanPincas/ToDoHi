const mongoose = require("mongoose");
const {
    MEMO_TITLE_MAX_LENGTH,
    MEMO_CONTENT_MAX_LENGTH,
    LIST_ITEM_MAX_LENGTH,
    MEMO_KINDS,
} = require("../utils/memoLimits.js");

const categoryList = [
    'cleaning', 'work', 'study', 'fitness', 'health', 'cooking',
    'relax', 'praying', 'hobby', 'social', 'self-care', 'finance',
    'errands', 'pet-care', 'learning', 'creative', 'maintenance',
    'shopping', 'travel', 'others'
];

const memoSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    // Task Related Memo
    taskSourceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Task",
        default: null
    },
    // what this board item is: a memo (title + note), a list (title + rows);
    // image / polaroid / sticker come in later phases
    kind: {
        type: String,
        enum: MEMO_KINDS,
        default: "memo",
    },
    // a list's rows (kind "list"); content stays empty for lists
    listItems: {
        type: [
            {
                _id: false,
                text: { type: String, trim: true, maxlength: LIST_ITEM_MAX_LENGTH },
                done: { type: Boolean, default: false },
            },
        ],
        default: [],
    },
    // a picture (kind image / polaroid / sticker): its served path and its
    // width ÷ height, so the board can size it before it loads
    imageUrl: {
        type: String,
        default: "",
    },
    // a polaroid's caption ink (the marker colour it's written in)
    captionColor: {
        type: String,
        default: "#1e3a6b",
        match: /^#([0-9A-F]{3}){1,2}$/i,
    },
    imageAspect: {
        type: Number,
        default: 1,
        min: 0.4,
        max: 2.5,
    },
    title: {
        type: String,
        trim: true,
        maxlength: MEMO_TITLE_MAX_LENGTH,
        default: "Untitled Memo"
    },
    content: {
        type: String,
        trim: true,
        maxlength: MEMO_CONTENT_MAX_LENGTH,
        default: ""
    },
    category: {
        type: String,
        enum: categoryList,
        default: "others"
    },
    containerColor: {
        type: String,
        default: '#ffffff', // fallback color
        match: /^#([0-9A-F]{3}){1,2}$/i
    },
    pinColor: {
        type: String,
        default: "#d32f2f",
        match: /^#([0-9A-F]{3}){1,2}$/i
    },
    position: {
        xPct: {
            type: Number,
            require: true,
            default: 50,  // Center of Board Horizontally
            min: 0,
            max: 100,
        },
        yPct: {
            type: Number,
            required: true,
            default: 50, // Center of Board Vertically
            min: 0,
            max: 100
        },
        z: {
            type: Number,
            required: true,
            default: 1
        }
    },
    // How the item hangs on the board, set in Edit mode: turned around its pin
    // (degrees), sized (1 = the board's normal card size, so it scales with
    // the screen) and, for pictures, mirrored.
    transform: {
        rotation: { type: Number, default: 0, min: -180, max: 180 },
        scale: { type: Number, default: 1, min: 0.6, max: 1.8 },
        flipX: { type: Boolean, default: false },
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("Memo", memoSchema);
