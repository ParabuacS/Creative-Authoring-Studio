
const mongoose = require("mongoose");

// Define the structure and validation rules for Universe records.
const universeSchema = new mongoose.Schema(
    {
        owner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "A Universe must belong to a user account."]
        },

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

// Index Universe records by owner to support account-specific retrieval.
universeSchema.index({
    owner: 1
});

// Create the Universe model using the universeSchema definition.
const Universe = mongoose.model("Universe", universeSchema);

module.exports = Universe;