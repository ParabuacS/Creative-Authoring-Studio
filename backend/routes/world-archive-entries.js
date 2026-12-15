
const express = require("express");
const mongoose = require("mongoose");
const fs = require("fs/promises");
const path = require("path");

const Universe = require("../models/universe");
const WorldArchiveEntry = require("../models/world-archive-entry");

const requireAuthentication = require("../middleware/require-authentication");
const validateCsrfToken = require("../middleware/validate-csrf-token");

const router = express.Router();

// Store World Archive images outside the public frontend directory.
const worldArchiveImageDirectory = path.join(
    __dirname,
    "../uploads/world-archive-images"
);

// Only these fields can be created or updated through this router.
const allowedFields = [
    "title",
    "category",
    "description"
];

// Validate and prepare submitted entry fields.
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

    if (submittedFields.length === 0) {
        return {
            error: "At least one entry field must be provided."
        };
    }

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

        if (typeof value !== "string") {
            return {
                error: `${field} must be a string.`
            };
        }

        updates[field] = value.trim();
    }

    return { updates };
}

// Handle validation errors consistently.
function sendValidationError(response, error) {
    if (error.name === "ValidationError") {
        return response.status(400).json({
            status: "error",
            message: error.message
        });
    }

    console.error("World Archive API error:", error);

    return response.status(500).json({
        status: "error",
        message: "An unexpected error occurred."
    });
}

// Confirm that the requested Universe belongs to the authenticated user.
async function findOwnedUniverse(universeId, userId) {
    return Universe.findOne({
        _id: universeId,
        owner: userId
    });
}

// Build a safe path using a server-generated image filename.
function getWorldArchiveImagePath(filename) {
    return path.join(
        worldArchiveImageDirectory,
        path.basename(filename)
    );
}

// Create a World Archive entry.
router.post(
    "/:universeId/world-archive",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId } = request.params;

            if (!mongoose.isValidObjectId(universeId)) {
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

            const worldArchiveEntry = new WorldArchiveEntry({
                ...result.updates,
                universe: universe._id
            });

            await worldArchiveEntry.save();

            return response.status(201).json({
                status: "success",
                message: "World Archive entry created successfully.",
                worldArchiveEntry
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Retrieve all World Archive entries in a Universe.
router.get(
    "/:universeId/world-archive",
    requireAuthentication,
    async (request, response) => {
        try {
            const { universeId } = request.params;

            if (!mongoose.isValidObjectId(universeId)) {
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

            const worldArchiveEntries = await WorldArchiveEntry.find({
                universe: universe._id
            }).sort({ title: 1 });

            return response.json({
                status: "success",
                count: worldArchiveEntries.length,
                worldArchiveEntries
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Retrieve one World Archive entry.
router.get(
    "/:universeId/world-archive/:entryId",
    requireAuthentication,
    async (request, response) => {
        try {
            const { universeId, entryId } = request.params;

            if (
                !mongoose.isValidObjectId(universeId) ||
                !mongoose.isValidObjectId(entryId)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or World Archive entry ID."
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

            const worldArchiveEntry = await WorldArchiveEntry.findOne({
                _id: entryId,
                universe: universe._id
            });

            if (!worldArchiveEntry) {
                return response.status(404).json({
                    status: "error",
                    message: "World Archive entry not found."
                });
            }

            return response.json({
                status: "success",
                worldArchiveEntry
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Update a World Archive entry.
router.patch(
    "/:universeId/world-archive/:entryId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, entryId } = request.params;

            if (
                !mongoose.isValidObjectId(universeId) ||
                !mongoose.isValidObjectId(entryId)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or World Archive entry ID."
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

            const worldArchiveEntry = await WorldArchiveEntry.findOne({
                _id: entryId,
                universe: universe._id
            });

            if (!worldArchiveEntry) {
                return response.status(404).json({
                    status: "error",
                    message: "World Archive entry not found."
                });
            }

            const result = getAllowedUpdates(request.body);

            if (result.error) {
                return response.status(400).json({
                    status: "error",
                    message: result.error
                });
            }

            worldArchiveEntry.set(result.updates);

            await worldArchiveEntry.save();

            return response.json({
                status: "success",
                message: "World Archive entry updated successfully.",
                worldArchiveEntry
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

// Delete a World Archive entry and its associated image file.
router.delete(
    "/:universeId/world-archive/:entryId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, entryId } = request.params;

            if (
                !mongoose.isValidObjectId(universeId) ||
                !mongoose.isValidObjectId(entryId)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or World Archive entry ID."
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

            const worldArchiveEntry = await WorldArchiveEntry.findOne({
                _id: entryId,
                universe: universe._id
            });

            if (!worldArchiveEntry) {
                return response.status(404).json({
                    status: "error",
                    message: "World Archive entry not found."
                });
            }

            const imageFilename =
                worldArchiveEntry.image?.filename || null;

            await WorldArchiveEntry.deleteOne({
                _id: worldArchiveEntry._id,
                universe: universe._id
            });

            // Remove the associated image after the database record is deleted.
            if (imageFilename) {
                await fs.unlink(
                    getWorldArchiveImagePath(imageFilename)
                ).catch(error => {
                    if (error.code !== "ENOENT") {
                        console.error(
                            "World Archive image cleanup failed:",
                            error.message
                        );
                    }
                });
            }

            return response.json({
                status: "success",
                message: "World Archive entry deleted successfully."
            });
        } catch (error) {
            return sendValidationError(response, error);
        }
    }
);

module.exports = router;