const mongoose = require("mongoose");
const {
    WORLD_ARCHIVE_CATEGORIES
} = require("../config/world-archive-options"); // Grabs the entry options from config directory

// Defining the rules for world archive entries
const worldArchiveEntrySchema = new mongoose.Schema(
    {
        // All entries belong to an existing Universe ID
        universe: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Universe",
            required: [true, "A World Archive entry must belong to a Universe."]
        },

        title: {
            type: String,
            required: [true, "An entry title is required."],
            trim: true
        },

        category: {
            type: String,
            required: [true, "An entry category is required."],
            enum: {
                values: WORLD_ARCHIVE_CATEGORIES,
                message: "Please select a valid World Archive category."
            },
            trim: true
        },

        description: {
            type: String,
            trim: true,
            default: ""
        },

        image: {
            filename: {
                type: String,
                default: null
            },

            originalName: {
                type: String,
                default: null
            },

            mimeType: {
                type: String,
                enum: ["image/png", "image/jpeg", "image/webp"],
                default: null
            },

            size: {
                type: Number,
                default: null
            },

            uploadedAt: {
                type: Date,
                default: null
            }
        }
    },
    {
        timestamps: true
    }
);

worldArchiveEntrySchema.index({
    universe: 1,
    category: 1,
    title: 1
});

const WorldArchiveEntry = mongoose.model(
    "WorldArchiveEntry",
    worldArchiveEntrySchema
);

module.exports = WorldArchiveEntry;