// Main route for Timeline
const express = require("express");
const mongoose = require("mongoose");
// All needed data for the route
const Universe = require("../models/universe");
const TimelineEvent = require("../models/timeline-event");
const TimelineSourcePlacement = require("../models/timeline-source-placement");
// Data from the other models for source cards
const Character = require("../models/character");
const WorldArchiveEntry = require("../models/world-archive-entry");
const Chapter = require("../models/chapter");
// Security data
const requireAuthentication = require("../middleware/require-authentication");
const validateCsrfToken = require("../middleware/validate-csrf-token");

const router = express.Router();

// Source card models taken from universe-child-models.js
const SOURCE_MODELS = {
    Character,
    WorldArchiveEntry,
    Chapter
};

// Validating MongoDB ID
function isValidId(id) {
    return mongoose.isValidObjectId(id);
}

async function findOwnedUniverse(universeId, userId) {
    return Universe.findOne({
        _id: universeId,
        owner: userId
    });
}

function isValidRequestBody(body) {
    return (
        body !== null &&
        typeof body === "object" &&
        !Array.isArray(body)
    );
}

// Validating that the days in timeline are ALWAYS positive
function isValidStoryDay(storyDay) {
    return (
        typeof storyDay === "number" &&
        Number.isInteger(storyDay) &&
        storyDay >= 1
    );
}

// Verifying that the source data exists before making a source card
async function findUniverseSource(sourceType, sourceId, universeId) {
    if (
        typeof sourceType !== "string" ||
        !Object.prototype.hasOwnProperty.call(
            SOURCE_MODELS,
            sourceType
        )
    ) {
        return null;
    }

    const SourceModel = SOURCE_MODELS[sourceType];

    return SourceModel.findOne({
        _id: sourceId,
        universe: universeId
    });
}

// Error handling
function sendApiError(response, error) {
    if (
        error.name === "ValidationError" ||
        error.name === "CastError"
    ) {
        return response.status(400).json({
            status: "error",
            message: error.message
        });
    }
    // When a source card is already on this data, cannot place it again
    if (error.code === 11000) {
        return response.status(409).json({
            status: "error",
            message: "This source is already placed on that story day."
        });
    }

    console.error("Timeline API error:", error);

    return response.status(500).json({
        status: "error",
        message: "An unexpected server error occurred."
    });
}


// Gets all timeline events and source cards at once
router.get(
    "/:universeId/timeline",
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

            // Grabbing the timeline events
            const events = await TimelineEvent.find({
                universe: universe._id
            }).sort({
                storyDay: 1,
                createdAt: 1
            });

            // Grabbing source cards after confirming source data
            const placements = await TimelineSourcePlacement.find({
                universe: universe._id
            }).sort({
                storyDay: 1,
                createdAt: 1
            });

            // Grabbing source cards and putting them in the source panel
            const [
                characters,
                worldArchiveEntries,
                chapters
            ] = await Promise.all([
                Character.find({
                    universe: universe._id
                }).select("_id name"),

                WorldArchiveEntry.find({
                    universe: universe._id
                }).select("_id title"),

                Chapter.find({
                    universe: universe._id
                }).select("_id title")
            ]);

            // Timeline map to place cards without duplicating information
            const sourceMaps = {
                Character: new Map(
                    characters.map(source => [
                        source._id.toString(),
                        source
                    ])
                ),

                WorldArchiveEntry: new Map(
                    worldArchiveEntries.map(source => [
                        source._id.toString(),
                        source
                    ])
                ),

                Chapter: new Map(
                    chapters.map(source => [
                        source._id.toString(),
                        source
                    ])
                )
            };

            // Error handling for placements
            // If a source info in the function is deleted, source card is deleted too
            const resolvedPlacements = placements
                .map(placement => {
                    const sourceMap = sourceMaps[placement.sourceType];

                    if (!sourceMap) {
                        return null;
                    }

                    const source = sourceMap.get(
                        placement.sourceId.toString()
                    );

                    if (!source) {
                        return null;
                    }

                    const sourceData = source.toObject();

                    return {
                        ...placement.toObject(),
                        source: {
                            _id: sourceData._id,
                            sourceType: placement.sourceType,
                            title:
                                placement.sourceType === "Character"
                                    ? sourceData.name
                                    : sourceData.title
                        }
                    };
                })
                .filter(Boolean);

            return response.status(200).json({
                status: "success",
                events,
                placements: resolvedPlacements,
                sources: {
                    characters,
                    worldArchiveEntries,
                    chapters
                }
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Creating timeline events ONLY, not source cards
router.post(
    "/:universeId/timeline/events",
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

            if (!isValidRequestBody(request.body)) {
                return response.status(400).json({
                    status: "error",
                    message: "A valid request body is required."
                });
            }

            const allowedFields = [
                "title",
                "description",
                "storyDay"
            ];

            const hasUnknownFields = Object.keys(request.body).some(
                field => !allowedFields.includes(field)
            );

            if (hasUnknownFields) {
                return response.status(400).json({
                    status: "error",
                    message: "The request contains unsupported fields."
                });
            }

            const { title, description, storyDay } = request.body;

            if (
                typeof title !== "string" ||
                title.trim().length === 0
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A non-empty event title is required."
                });
            }

            if (
                description !== undefined &&
                (
                    typeof description !== "string" ||
                    description.trim().length > 500
                )
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Description must be a string of no more than 500 characters."
                });
            }

            if (!isValidStoryDay(storyDay)) {
                return response.status(400).json({
                    status: "error",
                    message: "Story day must be a positive integer."
                });
            }

            const event = await TimelineEvent.create({
                universe: universe._id,
                title: title.trim(),
                description:
                    description === undefined
                        ? ""
                        : description.trim(),
                storyDay
            });

            return response.status(201).json({
                status: "success",
                message: "Timeline event created successfully.",
                event
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Edit or move an existing timeline event
router.patch(
    "/:universeId/timeline/events/:eventId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, eventId } = request.params;

            if (!isValidId(universeId) || !isValidId(eventId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or event ID."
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

            if (!isValidRequestBody(request.body)) {
                return response.status(400).json({
                    status: "error",
                    message: "A valid request body is required."
                });
            }

            const allowedFields = [
                "title",
                "description",
                "storyDay"
            ];

            const fields = Object.keys(request.body);

            if (
                fields.length === 0 ||
                fields.some(field => !allowedFields.includes(field))
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Provide at least one supported field to update."
                });
            }

            const event = await TimelineEvent.findOne({
                _id: eventId,
                universe: universe._id
            });

            if (!event) {
                return response.status(404).json({
                    status: "error",
                    message: "Timeline event not found."
                });
            }

            if (request.body.title !== undefined) {
                if (
                    typeof request.body.title !== "string" ||
                    request.body.title.trim().length === 0
                ) {
                    return response.status(400).json({
                        status: "error",
                        message: "Event title must be a non-empty string."
                    });
                }

                event.title = request.body.title.trim();
            }

            if (request.body.description !== undefined) {
                if (
                    typeof request.body.description !== "string" ||
                    request.body.description.trim().length > 500
                ) {
                    return response.status(400).json({
                        status: "error",
                        message: "Description must be a string of no more than 500 characters."
                    });
                }

                event.description = request.body.description.trim();
            }

            if (request.body.storyDay !== undefined) {
                if (!isValidStoryDay(request.body.storyDay)) {
                    return response.status(400).json({
                        status: "error",
                        message: "Story day must be a positive integer."
                    });
                }

                event.storyDay = request.body.storyDay;
            }

            await event.save();

            return response.status(200).json({
                status: "success",
                message: "Timeline event updated successfully.",
                event
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Deleting a timeline event
router.delete(
    "/:universeId/timeline/events/:eventId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, eventId } = request.params;

            if (!isValidId(universeId) || !isValidId(eventId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or event ID."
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

            const event = await TimelineEvent.findOneAndDelete({
                _id: eventId,
                universe: universe._id
            });

            if (!event) {
                return response.status(404).json({
                    status: "error",
                    message: "Timeline event not found."
                });
            }

            return response.status(200).json({
                status: "success",
                message: "Timeline event deleted successfully."
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Placing a source card on a certain day in the story
router.post(
    "/:universeId/timeline/placements",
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

            if (!isValidRequestBody(request.body)) {
                return response.status(400).json({
                    status: "error",
                    message: "A valid request body is required."
                });
            }

            const allowedFields = [
                "sourceType",
                "sourceId",
                "storyDay"
            ];

            const fields = Object.keys(request.body);

            if (
                fields.length !== allowedFields.length ||
                fields.some(field => !allowedFields.includes(field))
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Provide sourceType, sourceId, and storyDay only."
                });
            }

            const { sourceType, sourceId, storyDay } = request.body;

            if (
                typeof sourceType !== "string" ||
                !Object.prototype.hasOwnProperty.call(
                    SOURCE_MODELS,
                    sourceType
                )
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Unsupported source type."
                });
            }

            if (!isValidId(sourceId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid source ID."
                });
            }

            if (!isValidStoryDay(storyDay)) {
                return response.status(400).json({
                    status: "error",
                    message: "Story day must be a positive integer."
                });
            }

            const source = await findUniverseSource(
                sourceType,
                sourceId,
                universe._id
            );

            if (!source) {
                return response.status(404).json({
                    status: "error",
                    message: "Source not found in this Universe."
                });
            }

            const placement = await TimelineSourcePlacement.create({
                universe: universe._id,
                sourceType,
                sourceId,
                storyDay
            });

            return response.status(201).json({
                status: "success",
                message: "Source placed on the Timeline successfully.",
                placement
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Moving an existing source card placed on one day, then move it to another
router.patch(
    "/:universeId/timeline/placements/:placementId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, placementId } = request.params;

            if (!isValidId(universeId) || !isValidId(placementId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or placement ID."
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

            if (
                !isValidRequestBody(request.body) ||
                Object.keys(request.body).length !== 1 ||
                !Object.prototype.hasOwnProperty.call(
                    request.body,
                    "storyDay"
                )
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Provide only the storyDay field."
                });
            }

            const { storyDay } = request.body;

            if (!isValidStoryDay(storyDay)) {
                return response.status(400).json({
                    status: "error",
                    message: "Story day must be a positive integer."
                });
            }

            const placement = await TimelineSourcePlacement.findOne({
                _id: placementId,
                universe: universe._id
            });

            if (!placement) {
                return response.status(404).json({
                    status: "error",
                    message: "Source placement not found."
                });
            }

            placement.storyDay = storyDay;

            await placement.save();

            return response.status(200).json({
                status: "success",
                message: "Source placement moved successfully.",
                placement
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Removing the source card placed in the timeline, NOT its actual source information
router.delete(
    "/:universeId/timeline/placements/:placementId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, placementId } = request.params;

            if (!isValidId(universeId) || !isValidId(placementId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or placement ID."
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

            const placement =
                await TimelineSourcePlacement.findOneAndDelete({
                    _id: placementId,
                    universe: universe._id
                });

            if (!placement) {
                return response.status(404).json({
                    status: "error",
                    message: "Source placement not found."
                });
            }

            return response.status(200).json({
                status: "success",
                message: "Source placement removed successfully."
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

module.exports = router;