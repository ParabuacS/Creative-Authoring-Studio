// Main route for Character Studio
const express = require("express");
const mongoose = require("mongoose");
// All data required for this route
const Universe = require("../models/universe");
const Character = require("../models/character");
const { STORY_ROLES } = require("../config/character-options");
const TimelineSourcePlacement = require("../models/timeline-source-placement");
// Security data
const requireAuthentication = require("../middleware/require-authentication");
const validateCsrfToken = require("../middleware/validate-csrf-token");
const fs = require("fs/promises");
const path = require("path");

const router = express.Router();

const characterPortraitDirectory = path.join(
    __dirname,
    "../uploads/character-portraits"
);

// Fields for a character to be created
const allowedFields = [
    "name",
    "age",
    "pronouns",
    "storyRole",
    "occupation",
    "affiliations",
    "appearance",
    "description",
    "personality",
    "strengths",
    "weaknesses",
    "motivations",
    "backstory",
    "importantHistory",
    "additionalBackground",
    "notes",
    "personalityTags"
];

const arrayFields = ["affiliations", "personalityTags"];

// Fields in the character form reflecting in MongoDB
const textFields = [
    "name",
    "pronouns",
    "storyRole",
    "occupation",
    "appearance",
    "description",
    "personality",
    "strengths",
    "weaknesses",
    "motivations",
    "backstory",
    "importantHistory",
    "additionalBackground",
    "notes"
];

function isValidId(id) {
    return mongoose.isValidObjectId(id);
}

function getAllowedUpdates(body) {
    if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
    ) {
        return {
            error: "Request body must be a valid object."
        };
    }

    const submittedFields = Object.keys(body);
    const invalidFields = submittedFields.filter(
        field => !allowedFields.includes(field)
    );

    if (invalidFields.length > 0) {
        return {
            error: `Unsupported field(s): ${invalidFields.join(", ")}`
        };
    }

    const updates = {};

    for (const field of submittedFields) {
        const value = body[field];

        if (textFields.includes(field)) {
            if (typeof value !== "string") {
                return {
                    error: `${field} must be a string.`
                };
            }

            updates[field] = value.trim();
            continue;
        }

        if (arrayFields.includes(field)) {
            if (
                !Array.isArray(value) ||
                !value.every(item => typeof item === "string")
            ) {
                return {
                    error: `${field} must be an array of strings.`
                };
            }

            updates[field] = [
                ...new Set(
                    value
                        .map(item => item.trim())
                        .filter(Boolean)
                )
            ];

            continue;
        }

        if (field === "age") {
            if (
                value !== null &&
                (
                    typeof value !== "number" ||
                    !Number.isFinite(value) ||
                    value < 0
                )
            ) {
                return {
                    error: "Age must be a non-negative number or null."
                };
            }

            updates.age = value;
        }
    }

    return { updates };
}

function sendValidationError(response, error) {
    if (error.name === "ValidationError") {
        return response.status(400).json({
            status: "error",
            message: error.message
        });
    }

    console.error("Character API error:", error);

    return response.status(500).json({
        status: "error",
        message: "An unexpected error occurred."
    });
}

// Making sure character requests are for the correct user
async function findOwnedUniverse(universeId, userId) {
    return Universe.findOne({
        _id: universeId,
        owner: userId
    });
}

// Story roles predetermined in a closed options field
router.get(
    "/:universeId/characters/options",
    requireAuthentication,
    async (request, response) => {
        try {
            const { universeId } = request.params;

            if (!isValidId(universeId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            const universe = await findOwnedUniverse(
                universeId,
                request.user._id
            );

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            return response.json({
                status: "success",
                storyRoles: STORY_ROLES
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Character creation
router.post(
    "/:universeId/characters",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId } = request.params;

            if (!isValidId(universeId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            const universe = await findOwnedUniverse(
                universeId,
                request.user._id
            );

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const result = getAllowedUpdates(request.body);

            if (result.error) {
                return response.status(400).json({
                    status: "error",
                    message: result.error
                });
            }

            const character = new Character({
                ...result.updates,
                universe: universe._id
            });

            await character.save();

            return response.status(201).json({
                status: "success",
                message: "Character created successfully.",
                character
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Reading information 
router.get(
    "/:universeId/characters",
    requireAuthentication,
    async (request, response) => {
        try {
            const { universeId } = request.params;

            if (!isValidId(universeId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            const universe = await findOwnedUniverse(
                universeId,
                request.user._id
            );

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const characters = await Character.find({
                universe: universe._id
            }).sort({ name: 1 });

            return response.json({
                status: "success",
                count: characters.length,
                characters
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Reading requests and getting character information
router.get(
    "/:universeId/characters/:characterId",
    requireAuthentication,
    async (request, response) => {
        try {
            const { universeId, characterId } = request.params;

            if (!isValidId(universeId) || !isValidId(characterId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Character ID."
                });
            }

            const universe = await findOwnedUniverse(
                universeId,
                request.user._id
            );

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const character = await Character.findOne({
                _id: characterId,
                universe: universe._id
            });

            if (!character) {
                return response.status(404).json({
                    status: "error",
                    message: "Character not found."
                });
            }

            return response.json({
                status: "success",
                character
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Appending character information
router.patch(
    "/:universeId/characters/:characterId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, characterId } = request.params;

            if (!isValidId(universeId) || !isValidId(characterId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Character ID."
                });
            }

            const universe = await findOwnedUniverse(
                universeId,
                request.user._id
            );

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const character = await Character.findOne({
                _id: characterId,
                universe: universe._id
            });

            if (!character) {
                return response.status(404).json({
                    status: "error",
                    message: "Character not found."
                });
            }

            const result = getAllowedUpdates(request.body);

            if (result.error) {
                return response.status(400).json({
                    status: "error",
                    message: result.error
                });
            }

            character.set(result.updates);
            await character.save();

            return response.json({
                status: "success",
                message: "Character updated successfully.",
                character
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Deleting character information in the correct universe for the correct user
router.delete(
    "/:universeId/characters/:characterId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, characterId } = request.params;

            if (!isValidId(universeId) || !isValidId(characterId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Character ID."
                });
            }

            const universe = await findOwnedUniverse(
                universeId,
                request.user._id
            );

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const character = await Character.findOne({
                _id: characterId,
                universe: universe._id
            });

            if (!character) {
                return response.status(404).json({
                    status: "error",
                    message: "Character not found."
                });
            }

            const portraitFilename =
                character.profileImage?.filename;

            const session = await mongoose.startSession();

            try {
                await session.withTransaction(async () => {
                    await Character.deleteOne({
                        _id: character._id,
                        universe: universe._id
                    }).session(session);

                    await TimelineSourcePlacement.deleteMany({
                        universe: universe._id,
                        sourceType: "Character",
                        sourceId: character._id
                    }).session(session);
                });
            } finally {
                await session.endSession();
            }

            // Remove the character image during data deletion
            if (portraitFilename) {
                const portraitPath = path.join(
                    characterPortraitDirectory,
                    path.basename(portraitFilename)
                );

                await fs.unlink(portraitPath).catch((error) => {
                    if (error.code !== "ENOENT") {
                        console.error(
                            "Deleted Character portrait cleanup failed:",
                            error.message
                        );
                    }
                });
            }

            return response.json({
                status: "success",
                message: "Character deleted successfully."
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

module.exports = router;