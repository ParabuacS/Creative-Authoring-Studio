// The main model for Timeline's weekly showcase side
const mongoose = require("mongoose");

// Defining the rules for Timeline
const timelineEventSchema = new mongoose.Schema(
    {
        // Each timeline belongs to a Universe ID
        // Each Universe only gets ONE timeline
        universe: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Universe",
            required: [true, "A Timeline event must belong to a Universe."]
        },

        title: {
            type: String,
            required: [true, "Timeline event title is required."],
            trim: true
        },

        description: {
            type: String,
            trim: true,
            default: "",
            maxlength: [
                500,
                "Timeline event description cannot exceed 500 characters."
            ]
        },

        storyDay: {
            type: Number,
            required: [true, "A Timeline event must have a story day."],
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

timelineEventSchema.index({
    universe: 1,
    storyDay: 1
});

const TimelineEvent = mongoose.model(
    "TimelineEvent",
    timelineEventSchema
);

module.exports = TimelineEvent;