/* This file defines the backend route for Universe information
in MongoDB, and will communicate with frontend/js/chosen-universe.js, as well as 
backend/models/universe.js to dynamically load the data */
const express = require("express");
const Universe = require("../models/universe");
const requireAuthentication = require("../middleware/require-authentication");
const validateCsrfToken = require("../middleware/validate-csrf-token");
const universeChildModels = require("../models/universe-child-models");
const mongoose = require("mongoose");
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const uploadUniverseCover = require("../middleware/universe-cover-upload");
const Character = require("../models/character");
const WorldArchiveEntry = require("../models/world-archive-entry");
const router = express.Router();

// Store Universe cover images outside the public frontend directory.
const universeCoverDirectory = path.join(
    __dirname,
    "../uploads/universe-covers"
);

// Store Character portraits for specific character in a target Universe
const characterPortraitDirectory = path.join(
    __dirname,
    "../uploads/character-portraits"
);

// Store World Archive entry images outside the public frontend directory.
const worldArchiveImageDirectory = path.join(
    __dirname,
    "../uploads/world-archive-images"
);

// Handle Multer errors for cover-image uploads.
function handleUniverseCoverUpload(request, response, next) {
    uploadUniverseCover.single("coverImage")(
        request,
        response,
        (error) => {
            if (error) {
                if (error.code === "LIMIT_FILE_SIZE") {
                    return response.status(413).json({
                        status: "error",
                        message: "The cover image must not exceed 5 MB."
                    });
                }

                return response.status(400).json({
                    status: "error",
                    message: error.message ||
                        "The cover image could not be uploaded."
                });
            }

            next();
        }
    );
}

// Check the actual file signature rather than trusting its MIME type.
function getVerifiedImageType(buffer) {
    if (
        buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(
            Buffer.from([
                0x89, 0x50, 0x4E, 0x47,
                0x0D, 0x0A, 0x1A, 0x0A
            ])
        )
    ) {
        return {
            mimeType: "image/png",
            extension: ".png"
        };
    }

    if (
        buffer.length >= 3 &&
        buffer[0] === 0xFF &&
        buffer[1] === 0xD8 &&
        buffer[2] === 0xFF
    ) {
        return {
            mimeType: "image/jpeg",
            extension: ".jpg"
        };
    }

    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
        return {
            mimeType: "image/webp",
            extension: ".webp"
        };
    }

    return null;
}

// Upload or replace a Universe cover image.
router.put(
    "/:id/cover-image",
    requireAuthentication,
    validateCsrfToken,
    handleUniverseCoverUpload,
    async (request, response) => {
        let newFilePath = null;

        try {
            const { id } = request.params;

            if (!mongoose.isValidObjectId(id)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            if (!request.file) {
                return response.status(400).json({
                    status: "error",
                    message: "Please select a cover image."
                });
            }

            const universe = await Universe.findOne({
                _id: id,
                owner: request.user._id
            });

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            // Verify the actual image format.
            const verifiedImage = getVerifiedImageType(
                request.file.buffer
            );

            if (
                !verifiedImage ||
                verifiedImage.mimeType !== request.file.mimetype
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "The selected file is not a valid supported image."
                });
            }

            await fs.mkdir(universeCoverDirectory, {
                recursive: true
            });

            // Generate a server-controlled filename.
            const filename =
                `${crypto.randomUUID()}${verifiedImage.extension}`;

            newFilePath = path.join(
                universeCoverDirectory,
                filename
            );

            await fs.writeFile(
                newFilePath,
                request.file.buffer,
                { flag: "wx" }
            );

            const previousFilename =
                universe.coverImage?.filename;

            // Update MongoDB with metadata only.
            universe.coverImage = {
                filename,
                originalName: path.basename(request.file.originalname),
                mimeType: verifiedImage.mimeType,
                size: request.file.size,
                uploadedAt: new Date()
            };

            try {
                await universe.save();
            } catch (error) {
                // Do not leave the newly uploaded file behind
                // if saving its metadata fails.
                await fs.unlink(newFilePath).catch(() => {});
                newFilePath = null;
                throw error;
            }

            // Remove the previous image only after the new one is saved.
            if (previousFilename) {
                const previousFilePath = path.join(
                    universeCoverDirectory,
                    previousFilename
                );

                await fs.unlink(previousFilePath).catch((error) => {
                    if (error.code !== "ENOENT") {
                        console.error(
                            "Previous cover image cleanup failed:",
                            error.message
                        );
                    }
                });
            }

            return response.status(200).json({
                status: "success",
                message: "Universe cover image saved successfully.",
                coverImage: {
                    originalName: universe.coverImage.originalName,
                    mimeType: universe.coverImage.mimeType,
                    size: universe.coverImage.size,
                    uploadedAt: universe.coverImage.uploadedAt
                }
            });
        } catch (error) {
            if (newFilePath) {
                await fs.unlink(newFilePath).catch(() => {});
            }

            console.error("Universe cover upload failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while saving the cover image."
            });
        }
    }
);

// Retrieve a Universe cover image.
router.get(
    "/:id/cover-image",
    requireAuthentication,
    async (request, response) => {
        try {
            const { id } = request.params;

            if (!mongoose.isValidObjectId(id)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            const universe = await Universe.findOne({
                _id: id,
                owner: request.user._id
            }).select("coverImage");

            if (!universe || !universe.coverImage?.filename) {
                return response.status(404).json({
                    status: "error",
                    message: "Cover image not found."
                });
            }

            const imagePath = path.join(
                universeCoverDirectory,
                universe.coverImage.filename
            );

            const imageBuffer = await fs.readFile(imagePath);

            response.set("Content-Type", universe.coverImage.mimeType);
            response.set("Content-Length", imageBuffer.length);
            response.set("Cache-Control", "private, no-store");

            return response.status(200).send(imageBuffer);
        } catch (error) {
            if (error.code === "ENOENT") {
                return response.status(404).json({
                    status: "error",
                    message: "Cover image file not found."
                });
            }

            console.error("Universe cover retrieval failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while retrieving the cover image."
            });
        }
    }
);

// Remove a Universe cover image.
router.delete(
    "/:id/cover-image",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { id } = request.params;

            if (!mongoose.isValidObjectId(id)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            const universe = await Universe.findOne({
                _id: id,
                owner: request.user._id
            });

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const previousFilename =
                universe.coverImage?.filename;

            if (!previousFilename) {
                return response.status(200).json({
                    status: "success",
                    message: "This Universe has no cover image to remove."
                });
            }

            // Clear the metadata first.
            universe.coverImage = {
                filename: null,
                originalName: null,
                mimeType: null,
                size: null,
                uploadedAt: null
            };

            await universe.save();

            // Delete the file after the metadata update succeeds.
            const previousFilePath = path.join(
                universeCoverDirectory,
                previousFilename
            );

            await fs.unlink(previousFilePath).catch((error) => {
                if (error.code !== "ENOENT") {
                    console.error(
                        "Cover image removal cleanup failed:",
                        error.message
                    );
                }
            });

            return response.status(200).json({
                status: "success",
                message: "Universe cover image removed successfully."
            });
        } catch (error) {
            console.error("Universe cover removal failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while removing the cover image."
            });
        }
    }
);

// Permanently delete a Universe and all its registered child records.

router.delete(
    "/:id",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        let session;

        try {
            const { id } = request.params;

            // Validate the supplied database ID.
            if (!mongoose.isValidObjectId(id)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            // Start a MongoDB communication route.
            session = await mongoose.startSession();

            let deletionCompleted = false;
            let coverFilenameToDelete = null;
            let characterPortraitFilenamesToDelete = [];
            let worldArchiveImageFilenamesToDelete = [];

            await session.withTransaction(async () => {
                // Verify that the Universe belongs to the authenticated user.
                const universe = await Universe.findOne({
                    _id: id,
                    owner: request.user._id
                }).session(session);

                if (!universe) {
                    return;
                }

                // Remember the cover image filename before deleting the Universe.
                coverFilenameToDelete = universe.coverImage?.filename || null;

                // Collect Character portrait filenames before deleting child records.
                const characters = await Character.find({
                    universe: universe._id
                    })
                    .select("profileImage.filename")
                    .session(session);

                characterPortraitFilenamesToDelete = characters
                    .map(character => character.profileImage?.filename)
                    .filter(Boolean);

                    // Collect World Archive image filenames before deleting child records.
                const worldArchiveEntries = await WorldArchiveEntry.find({
                    universe: universe._id
                })
                    .select("image.filename")
                    .session(session);

                worldArchiveImageFilenamesToDelete = worldArchiveEntries
                    .map(entry => entry.image?.filename)
                    .filter(Boolean);

                // Delete every registered child record belonging to this Universe.
                // This includes all information from the four core functions of that Universe.
                for (const ChildModel of universeChildModels) {
                    await ChildModel.deleteMany({
                        universe: universe._id
                    }).session(session);
                }

                // Delete the parent Universe after its children.
                await Universe.deleteOne({
                    _id: universe._id,
                    owner: request.user._id
                }).session(session);

                deletionCompleted = true;
            });

            if (!deletionCompleted) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            // Remove the cover image only after the database transaction succeeds.
            if (coverFilenameToDelete) {
                const coverImagePath = path.join(
                    universeCoverDirectory,
                    coverFilenameToDelete
                );

                await fs.unlink(coverImagePath).catch((error) => {
                    console.error(
                        "Failed to remove deleted Universe cover image:",
                        error
                    );
                });
            }

            // Remove Character portraits only after the database transaction succeeds.
            for (const filename of characterPortraitFilenamesToDelete) {
                const portraitPath = path.join(
                    characterPortraitDirectory,
                    path.basename(filename)
                );

                await fs.unlink(portraitPath).catch((error) => {
                    if (error.code !== "ENOENT") {
                        console.error(
                            "Failed to remove deleted Universe Character portrait:",
                            error.message
                        );
                    }
                });
            }

            // Remove World Archive images only after the database transaction succeeds.
            for (const filename of worldArchiveImageFilenamesToDelete) {
                const imagePath = path.join(
                    worldArchiveImageDirectory,
                    path.basename(filename)
                );

                await fs.unlink(imagePath).catch((error) => {
                    if (error.code !== "ENOENT") {
                        console.error(
                            "Failed to remove deleted Universe World Archive image:",
                            error.message
                        );
                    }
                });
            }

            return response.status(200).json({
                status: "success",
                message: "Universe and its associated data were deleted successfully."
            });
        } catch (error) {
            console.error("Universe deletion failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while deleting the Universe."
            });
        } finally {
            if (session) {
                await session.endSession();
            }
        }
    }
);

// Update an existing Universe belonging to the authenticated user.
router.patch(
    "/:id",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { id } = request.params;
            const body = request.body || {};

            // Validate the supplied database ID.
            if (!mongoose.isValidObjectId(id)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            // Ensure the request contains a valid object.
            if (
                typeof body !== "object" ||
                Array.isArray(body)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid request data."
                });
            }

            // Only these fields may be edited in Chunk 4.4.
            const allowedFields = [
                "title",
                "description",
                "category",
                "status",
                "isPinned",
                "isArchived"
            ];

            const suppliedFields = Object.keys(body);

            if (
                suppliedFields.length === 0 ||
                suppliedFields.some(
                    (field) => !allowedFields.includes(field)
                )
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "No valid editable Universe fields were supplied."
                });
            }

            // Validate and prepare the supplied changes.
            const updates = {};

            if (body.title !== undefined) {
                if (
                    typeof body.title !== "string" ||
                    body.title.trim().length === 0
                ) {
                    return response.status(400).json({
                        status: "error",
                        message: "Universe title cannot be empty."
                    });
                }

                updates.title = body.title.trim();
            }

            if (body.description !== undefined) {
                if (
                    typeof body.description !== "string" ||
                    body.description.trim().length === 0
                ) {
                    return response.status(400).json({
                        status: "error",
                        message: "Universe description cannot be empty."
                    });
                }

                updates.description = body.description.trim();
            }

            if (body.category !== undefined) {
                if (typeof body.category !== "string") {
                    return response.status(400).json({
                        status: "error",
                        message: "Universe category must be valid text."
                    });
                }

                updates.category = body.category.trim();
            }

            if (body.status !== undefined) {
                const allowedStatuses = [
                    "planning",
                    "drafting",
                    "revising"
                ];

                if (!allowedStatuses.includes(body.status)) {
                    return response.status(400).json({
                        status: "error",
                        message: "Invalid Universe status."
                    });
                }

                updates.status = body.status;
            }

            // Validate the pinned state.
            if (body.isPinned !== undefined) {
                if (typeof body.isPinned !== "boolean") {
                    return response.status(400).json({
                        status: "error",
                        message: "Pinned state must be a Boolean value."
                    });
                }

                updates.isPinned = body.isPinned;
            }

            // Validate the archived state.
            if (body.isArchived !== undefined) {
                if (typeof body.isArchived !== "boolean") {
                    return response.status(400).json({
                        status: "error",
                        message: "Archived state must be a Boolean value."
                    });
                }

                updates.isArchived = body.isArchived;
            }

            // Find the Universe using both its ID and authenticated owner.
            // This prevents users from editing another account's records.
            const universe = await Universe.findOne({
                _id: id,
                owner: request.user._id
            });

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            // Apply the permitted changes and save them to MongoDB.
            Object.assign(universe, updates);

            await universe.save();

            return response.status(200).json({
                status: "success",
                message: "Universe updated successfully.",
                universe: {
                    id: universe._id,
                    title: universe.title,
                    description: universe.description,
                    category: universe.category,
                    status: universe.status,
                    isPinned: universe.isPinned,
                    isArchived: universe.isArchived,
                    createdAt: universe.createdAt,
                    updatedAt: universe.updatedAt
                }
            });
        } catch (error) {
            if (error.name === "ValidationError") {
                return response.status(400).json({
                    status: "error",
                    message: "The supplied Universe information is invalid."
                });
            }

            console.error("Universe update failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while updating the Universe."
            });
        }
    }
);


// Retrieve one Universe belonging to the authenticated user.
router.get(
    "/:id",
    requireAuthentication,
    async (request, response) => {
        try {
            const { id } = request.params;

            // Validate the supplied database ID.
            if (!mongoose.isValidObjectId(id)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            // Find the Universe using both its ID and authenticated owner.
            const universe = await Universe.findOne({
                _id: id,
                owner: request.user._id
            })
                .select(
                    "_id title description category status isPinned isArchived coverImage.filename createdAt updatedAt"
                )
                .lean();

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            return response.status(200).json({
                status: "success",
                universe: {
                    id: universe._id,
                    title: universe.title,
                    description: universe.description,
                    category: universe.category,
                    status: universe.status,
                    isPinned: universe.isPinned,
                    isArchived: universe.isArchived,
                    hasCoverImage: Boolean(universe.coverImage?.filename),
                    createdAt: universe.createdAt,
                    updatedAt: universe.updatedAt
                }
            });
        } catch (error) {
            console.error("Single Universe retrieval failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while retrieving the Universe."
            });
        }
    }
);

// Retrieve all Universes belonging to the authenticated user.
router.get(
    "/",
    requireAuthentication,
    async (request, response) => {
        try {
            const universes = await Universe.find({
                owner: request.user._id
            })
                .select(
                    "_id title description category status isPinned isArchived createdAt updatedAt"
                )
                .sort({ updatedAt: -1 })
                .lean();

            return response.status(200).json({
                status: "success",
                count: universes.length,
                universes: universes.map((universe) => ({
                    id: universe._id,
                    title: universe.title,
                    description: universe.description,
                    category: universe.category,
                    status: universe.status,
                    isPinned: universe.isPinned,
                    isArchived: universe.isArchived,
                    createdAt: universe.createdAt,
                    updatedAt: universe.updatedAt
                }))
            });
        } catch (error) {
            console.error("Universe retrieval failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while retrieving your Universes."
            });
        }
    }
);

// Create a new Universe belonging to the authenticated user.

// Create a new Universe and its three initial Acts.

// Create a new Universe belonging to the authenticated user.
router.post(
    "/",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const body = request.body || {};

            // Validate the request body.
            if (
                typeof body !== "object" ||
                Array.isArray(body)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid request data."
                });
            }

            const { title, description, category, status } = body;

            // Validate Universe title.
            if (
                typeof title !== "string" ||
                title.trim().length === 0
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A Universe title is required."
                });
            }

            // Validate Universe description.
            if (
                typeof description !== "string" ||
                description.trim().length === 0
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A Universe description is required."
                });
            }

            // Validate optional category.
            if (
                category !== undefined &&
                typeof category !== "string"
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Universe category must be valid text."
                });
            }

            // Validate Universe status.
            const allowedStatuses = [
                "planning",
                "drafting",
                "revising"
            ];

            const universeStatus = status === undefined
                ? "planning"
                : status;

            if (!allowedStatuses.includes(universeStatus)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe status."
                });
            }

            // Create the Universe directly.
            // No Act records or additional transaction are required.
            const universe = await Universe.create({
                owner: request.user._id,
                title: title.trim(),
                description: description.trim(),
                category: category === undefined
                    ? ""
                    : category.trim(),
                status: universeStatus
            });

            return response.status(201).json({
                status: "success",
                message: "Universe created successfully.",
                universe: {
                    id: universe._id,
                    title: universe.title,
                    description: universe.description,
                    category: universe.category,
                    status: universe.status,
                    isPinned: universe.isPinned,
                    isArchived: universe.isArchived,
                    createdAt: universe.createdAt,
                    updatedAt: universe.updatedAt
                }
            });
        } catch (error) {
            if (error.name === "ValidationError") {
                return response.status(400).json({
                    status: "error",
                    message: "The supplied Universe information is invalid."
                });
            }

            console.error("Universe creation failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while creating the Universe."
            });
        }
    }
);

module.exports = router;