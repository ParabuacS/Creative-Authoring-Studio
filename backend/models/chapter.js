// Main Chapters model for Writing Workspace
const mongoose = require("mongoose");

const CHAPTER_STATUSES = [
    "Draft",
    "In Progress",
    "Complete"
];

// Defining the rules for a chapter to be created
const chapterSchema = new mongoose.Schema(
    {
        // All chapters belong to an existing Universe ID
        universe: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Universe",
            required: [true, "A Chapter must belong to a Universe."]
        },

        title: {
            type: String,
            required: [true, "Chapter title is required."],
            trim: true
        },

        // Stores restricted HTML content like font styles (bolds, italics, etc)
        // Sanitisation and HTML allowlist enforcement happen in the API
        content: {
            type: String,
            default: ""
        },

        // Determines the chapter order
        // This is for the usage of HTML Drag & Drop API
        // Chapters can be moved up and down, order is updated every time it happens
        orderIndex: {
            type: Number,
            required: [true, "Chapter order is required."],
            min: [0, "Chapter order cannot be negative."],
            validate: {
                validator: Number.isInteger,
                message: "Chapter order must be a whole number."
            }
        },

        status: {
            type: String,
            enum: {
                values: CHAPTER_STATUSES,
                message: "Please select a valid Chapter status."
            },
            default: "Draft"
        },

        // Each chapter gets its own Story Notes section
        note: {
            type: String,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

chapterSchema.index({
    universe: 1,
    orderIndex: 1
});

const Chapter = mongoose.model("Chapter", chapterSchema);

module.exports = Chapter;