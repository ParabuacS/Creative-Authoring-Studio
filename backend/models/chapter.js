
const mongoose = require("mongoose");

const CHAPTER_STATUSES = [
    "Draft",
    "In Progress",
    "Complete"
];

// Define the structure and validation rules for Chapter records.
const chapterSchema = new mongoose.Schema(
    {
        // The parent Universe this Chapter belongs to.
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

        // Stores restricted HTML content.
        // Sanitisation and HTML allowlist enforcement happen in the API.
        content: {
            type: String,
            default: ""
        },

        // Determines the Chapter's position in the manuscript.
        // Lower orderIndex values appear before higher values.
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

        // Chapter-specific Story Notes.
        note: {
            type: String,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

// Support efficient retrieval and ordering of Chapters
// within a Universe.
chapterSchema.index({
    universe: 1,
    orderIndex: 1
});

// Create the Chapter model.
const Chapter = mongoose.model("Chapter", chapterSchema);

module.exports = Chapter;