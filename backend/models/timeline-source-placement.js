/* Timeline placements reference existing source records from the other
modules. They can be dragged between story days, and are removed when their
original source record is deleted. */
const mongoose = require("mongoose");

// Grabs the entries from other core functions
const TIMELINE_SOURCE_TYPES = [
    "Character",
    "WorldArchiveEntry",
    "Chapter"
];

// Defining the rules for a source card to exist and be used
const timelineSourcePlacementSchema = new mongoose.Schema(
    {
        // All source cards belong to an existing Universe ID
        // This references the exact information from functions of that same universe
        universe: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Universe",
            required: [
                true,
                "A Timeline source placement must belong to a Universe."
            ]
        },

        sourceType: {
            type: String,
            required: [true, "A source type is required."],
            enum: {
                values: TIMELINE_SOURCE_TYPES,
                message: "Invalid Timeline source type."
            }
        },

        // The API must still verify that the source belongs to this Universe
        sourceId: {
            type: mongoose.Schema.Types.ObjectId,
            required: [true, "A source record is required."],
            refPath: "sourceType"
        },

        storyDay: {
            type: Number,
            required: [true, "A source placement must have a story day."],
            min: [1, "Story day must be at least Day 1."],
            validate: {
                validator: Number.isInteger,
                message: "Story day must be a whole number."
            }
        }
    },
    {
        timestamps: true
    }
);

// Prevent the same source from being placed more than once on the same day
timelineSourcePlacementSchema.index(
    {
        universe: 1,
        sourceType: 1,
        sourceId: 1,
        storyDay: 1
    },
    {
        unique: true
    }
);

timelineSourcePlacementSchema.index({
    universe: 1,
    storyDay: 1
});

const TimelineSourcePlacement = mongoose.model(
    "TimelineSourcePlacement",
    timelineSourcePlacementSchema
);

module.exports = TimelineSourcePlacement;