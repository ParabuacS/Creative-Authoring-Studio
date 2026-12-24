const mongoose = require("mongoose");

// Defining the rules for a universe
const universeSchema = new mongoose.Schema(
    {
        // All universes belong to a user account
        owner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "A Universe must belong to a user account."]
        },
        // Below are all the required fields of info for a universe to exist
        coverImage: {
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
        },

        title: {
            type: String,
            required: [true, "Universe title is required."],
            trim: true
        },

        description: {
            type: String,
            required: [true, "Universe description is required."],
            trim: true
        },

        category: {
            type: String,
            trim: true,
            default: ""
        },

        status: {
            type: String,
            enum: {
                values: ["planning", "drafting", "revising"],
                message: "Invalid Universe status."
            },
            default: "planning"
        },

        isPinned: {
            type: Boolean,
            default: false
        },

        isArchived: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);

universeSchema.index({
    owner: 1
});

const Universe = mongoose.model("Universe", universeSchema);

module.exports = Universe;