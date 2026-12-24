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

// The three constants below handle image uploads to a private directory
const universeCoverDirectory = path.join(
    __dirname,
    "../uploads/universe-covers"
);

const characterPortraitDirectory = path.join(
    __dirname,
    "../uploads/character-portraits"
);

const worldArchiveImageDirectory = path.join(
    __dirname,
    "../uploads/world-archive-images"
);

// Handling Multer errors for images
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

// Double checking if the submitted image meets all requirements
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

// Upload or replace a universe image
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

            // Verifying if the image is JPEG, PNG, or WEBP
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

            // Generates a separate file name for the image on server side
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

            // Updating the metadata to MongoDB, not the actual image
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
                // This makes sure the file isn't left if metadata upload fails
                await fs.unlink(newFilePath).catch(() => {});
                newFilePath = null;
                throw error;
            }

            // Removing the old image once new one is uploaded safely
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

// Grabbing an existing universe image and display it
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

// Deleting a cover image entirely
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

            // Deleting the metadata before handling the image
            universe.coverImage = {
                filename: null,
                originalName: null,
                mimeType: null,
                size: null,
                uploadedAt: null
            };

            await universe.save();

            // Only delete the image after the metadata is dealt with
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

// Delete an entire universe, INCLUDING all data from Character Studio, World Archive, Writing Workspace, and Timeline
router.delete(
    "/:id",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        let session;

        try {
            const { id } = request.params;

            // Validating the Universe ID
            if (!mongoose.isValidObjectId(id)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            // Starts talking to MongoDB to get all associated data with deletion
            session = await mongoose.startSession();

            let deletionCompleted = false;
            let coverFilenameToDelete = null;
            let characterPortraitFilenamesToDelete = [];
            let worldArchiveImageFilenamesToDelete = [];

            await session.withTransaction(async () => {
                // Verifying that the Universe ID belongs to the correct user
                const universe = await Universe.findOne({
                    _id: id,
                    owner: request.user._id
                }).session(session);

                if (!universe) {
                    return;
                }
                // Collecting image file names for every function before deletion
                coverFilenameToDelete = universe.coverImage?.filename || null;

                const characters = await Character.find({
                    universe: universe._id
                    })
                    .select("profileImage.filename")
                    .session(session);

                characterPortraitFilenamesToDelete = characters
                    .map(character => character.profileImage?.filename)
                    .filter(Boolean);

                const worldArchiveEntries = await WorldArchiveEntry.find({
                    universe: universe._id
                })
                    .select("image.filename")
                    .session(session);

                worldArchiveImageFilenamesToDelete = worldArchiveEntries
                    .map(entry => entry.image?.filename)
                    .filter(Boolean);

                // Deletes all data from the four functions
                for (const ChildModel of universeChildModels) {
                    await ChildModel.deleteMany({
                        universe: universe._id
                    }).session(session);
                }

                // Deleting the universe itself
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

            // Removing the images after successful universe deletion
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
            // Removing all images from the four functions after deletion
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

// Updating an existing universe
router.patch(
    "/:id",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { id } = request.params;
            const body = request.body || {};

            if (!mongoose.isValidObjectId(id)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe ID."
                });
            }

            if (
                typeof body !== "object" ||
                Array.isArray(body)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid request data."
                });
            }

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

            if (body.isPinned !== undefined) {
                if (typeof body.isPinned !== "boolean") {
                    return response.status(400).json({
                        status: "error",
                        message: "Pinned state must be a Boolean value."
                    });
                }

                updates.isPinned = body.isPinned;
            }

            if (body.isArchived !== undefined) {
                if (typeof body.isArchived !== "boolean") {
                    return response.status(400).json({
                        status: "error",
                        message: "Archived state must be a Boolean value."
                    });
                }

                updates.isArchived = body.isArchived;
            }

            // Makes sure that the Universe ID actually belongs to the correct user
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


// Grabbing an existing universe to open it
router.get(
    "/:id",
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

// Grabbing EVERY universe belonging to one user account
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

// Creating a new Universe ID
router.post(
    "/",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const body = request.body || {};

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

            if (
                typeof title !== "string" ||
                title.trim().length === 0
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A Universe title is required."
                });
            }

            if (
                typeof description !== "string" ||
                description.trim().length === 0
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A Universe description is required."
                });
            }

            if (
                category !== undefined &&
                typeof category !== "string"
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Universe category must be valid text."
                });
            }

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