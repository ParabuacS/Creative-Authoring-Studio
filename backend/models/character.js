const mongoose = require("mongoose");
const { STORY_ROLES } = require("../config/character-options");

// Define the structure and validation rules for Character records.
const characterSchema = new mongoose.Schema(
    {
        // The parent Universe this character belongs to
        // This field also supports the existing universe deletion
        // If a universe is deleted, all children will disappear too
        universe: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Universe",
            required: [true, "A Character must belong to a Universe."]
        },

        name: {
            type: String,
            required: [true, "Character name is required."],
            trim: true
        },

        age: {
            type: Number,
            min: [0, "Age cannot be negative."],
            default: null
        },

        pronouns: {
            type: String,
            trim: true,
            default: ""
        },

        storyRole: {
            type: String,
            required: [true, "A story role is required."],
            enum: {
                values: STORY_ROLES,
                message: "Please select a valid story role."
            },
            trim: true
        },

        occupation: {
            type: String,
            trim: true,
            default: ""
        },

        affiliations: {
            type: [{
                type: String,
                trim: true
            }],
            default: []
        },

        profileImage: {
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

        appearance: {
            type: String,
            trim: true,
            default: ""
        },

        description: {
            type: String,
            trim: true,
            default: ""
        },

        personality: {
            type: String,
            trim: true,
            default: ""
        },

        strengths: {
            type: String,
            trim: true,
            default: ""
        },

        weaknesses: {
            type: String,
            trim: true,
            default: ""
        },

        motivations: {
            type: String,
            trim: true,
            default: ""
        },

        personalityTags: {
            type: [{
                type: String,
                trim: true
            }],
            default: []
        },

        backstory: {
            type: String,
            trim: true,
            default: ""
        },

        importantHistory: {
            type: String,
            trim: true,
            default: ""
        },

        additionalBackground: {
            type: String,
            trim: true,
            default: ""
        },

        notes: {
            type: String,
            trim: true,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

// Support efficient retrieval of Characters within a Universe.
characterSchema.index({
    universe: 1
});

// Create the Character model.
const Character = mongoose.model("Character", characterSchema);

module.exports = Character;