
const express = require("express");
const mongoose = require("mongoose");
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const Universe = require("../models/universe");
const WorldArchiveEntry = require("../models/world-archive-entry");

const requireAuthentication = require("../middleware/require-authentication");
const validateCsrfToken = require("../middleware/validate-csrf-token");
const uploadWorldArchiveImage = require("../middleware/world-archive-image-upload");

const router = express.Router();

// Store World Archive images outside the public frontend directory.
const worldArchiveImageDirectory = path.join(
    __dirname,
    "../uploads/world-archive-images"
);

// Handle Multer errors for World Archive image uploads.
function handleWorldArchiveImageUpload(request, response, next) {
    uploadWorldArchiveImage.single("image")(
        request,
        response,
        (error) => {
            if (error) {
                if (error.code === "LIMIT_FILE_SIZE") {
                    return response.status(413).json({
                        status: "error",
                        message: "The World Archive image must not exceed 5 MB."
                    });
                }

                return response.status(400).json({
                    status: "error",
                    message: error.message ||
                        "The World Archive image could not be uploaded."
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

// Build a safe path from a server-generated filename.
function getWorldArchiveImagePath(filename) {
    return path.join(
        worldArchiveImageDirectory,
        path.basename(filename)
    );
}

// Upload or replace a World Archive entry image.
router.put(
    "/:universeId/world-archive/:entryId/image",
    requireAuthentication,
    validateCsrfToken,
    handleWorldArchiveImageUpload,
    async (request, response) => {
        let newFilePath = null;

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

            if (!request.file) {
                return response.status(400).json({
                    status: "error",
                    message: "Please select a World Archive image."
                });
            }

            const universe = await Universe.findOne({
                _id: universeId,
                owner: request.user._id
            });

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const entry = await WorldArchiveEntry.findOne({
                _id: entryId,
                universe: universe._id
            });

            if (!entry) {
                return response.status(404).json({
                    status: "error",
                    message: "World Archive entry not found."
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

            await fs.mkdir(worldArchiveImageDirectory, {
                recursive: true
            });

            // Generate a server-controlled filename.
            const filename =
                `${crypto.randomUUID()}${verifiedImage.extension}`;

            newFilePath = getWorldArchiveImagePath(filename);

            await fs.writeFile(
                newFilePath,
                request.file.buffer,
                { flag: "wx" }
            );

            const previousFilename = entry.image?.filename;

            // Update MongoDB with metadata only.
            entry.image = {
                filename,
                originalName: path.basename(request.file.originalname),
                mimeType: verifiedImage.mimeType,
                size: request.file.size,
                uploadedAt: new Date()
            };

            try {
                await entry.save();
            } catch (error) {
                // Remove the new file if saving its metadata fails.
                await fs.unlink(newFilePath).catch(() => {});
                newFilePath = null;
                throw error;
            }

            // Remove the previous image only after the new one is saved.
            if (previousFilename) {
                await fs.unlink(
                    getWorldArchiveImagePath(previousFilename)
                ).catch((error) => {
                    if (error.code !== "ENOENT") {
                        console.error(
                            "Previous World Archive image cleanup failed:",
                            error.message
                        );
                    }
                });
            }

            return response.status(200).json({
                status: "success",
                message: "World Archive image saved successfully.",
                image: {
                    originalName: entry.image.originalName,
                    mimeType: entry.image.mimeType,
                    size: entry.image.size,
                    uploadedAt: entry.image.uploadedAt
                }
            });
        } catch (error) {
            if (newFilePath) {
                await fs.unlink(newFilePath).catch(() => {});
            }

            console.error("World Archive image upload failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while saving the World Archive image."
            });
        }
    }
);

// Retrieve a saved World Archive entry image.
router.get(
    "/:universeId/world-archive/:entryId/image",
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

            const universe = await Universe.findOne({
                _id: universeId,
                owner: request.user._id
            });

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const entry = await WorldArchiveEntry.findOne({
                _id: entryId,
                universe: universe._id
            }).select("image");

            if (!entry || !entry.image?.filename) {
                return response.status(404).json({
                    status: "error",
                    message: "World Archive image not found."
                });
            }

            const imageBuffer = await fs.readFile(
                getWorldArchiveImagePath(entry.image.filename)
            );

            response.set("Content-Type", entry.image.mimeType);
            response.set("Content-Length", imageBuffer.length);
            response.set("Cache-Control", "private, no-store");

            return response.status(200).send(imageBuffer);
        } catch (error) {
            if (error.code === "ENOENT") {
                return response.status(404).json({
                    status: "error",
                    message: "World Archive image file not found."
                });
            }

            console.error("World Archive image retrieval failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while retrieving the World Archive image."
            });
        }
    }
);

// Remove a saved World Archive entry image.
router.delete(
    "/:universeId/world-archive/:entryId/image",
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

            const universe = await Universe.findOne({
                _id: universeId,
                owner: request.user._id
            });

            if (!universe) {
                return response.status(404).json({
                    status: "error",
                    message: "Universe not found."
                });
            }

            const entry = await WorldArchiveEntry.findOne({
                _id: entryId,
                universe: universe._id
            });

            if (!entry) {
                return response.status(404).json({
                    status: "error",
                    message: "World Archive entry not found."
                });
            }

            const previousFilename = entry.image?.filename;

            if (!previousFilename) {
                return response.status(200).json({
                    status: "success",
                    message: "This World Archive entry has no image to remove."
                });
            }

            // Clear the metadata first.
            entry.image = {
                filename: null,
                originalName: null,
                mimeType: null,
                size: null,
                uploadedAt: null
            };

            await entry.save();

            // Delete the file only after the metadata update succeeds.
            await fs.unlink(
                getWorldArchiveImagePath(previousFilename)
            ).catch((error) => {
                if (error.code !== "ENOENT") {
                    console.error(
                        "World Archive image removal cleanup failed:",
                        error.message
                    );
                }
            });

            return response.status(200).json({
                status: "success",
                message: "World Archive image removed successfully."
            });
        } catch (error) {
            console.error("World Archive image removal failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while removing the World Archive image."
            });
        }
    }
);

module.exports = router;