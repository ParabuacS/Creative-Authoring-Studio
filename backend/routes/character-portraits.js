// The route for allowing image uploads in Character Studio
const express = require("express");
const mongoose = require("mongoose");
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
// Models needed for this route
const Universe = require("../models/universe");
const Character = require("../models/character");
// Security data
const requireAuthentication = require("../middleware/require-authentication");
const validateCsrfToken = require("../middleware/validate-csrf-token");
const uploadCharacterPortrait = require("../middleware/character-portrait-upload");

const router = express.Router();

// Storing the images outside of the public directory
const characterPortraitDirectory = path.join(
    __dirname,
    "../uploads/character-portraits"
);

// Handle Multer restriction errors for image uploads
function handleCharacterPortraitUpload(request, response, next) {
    uploadCharacterPortrait.single("profileImage")(
        request,
        response,
        (error) => {
            if (error) {
                if (error.code === "LIMIT_FILE_SIZE") {
                    return response.status(413).json({
                        status: "error",
                        message: "The Character portrait must not exceed 5 MB."
                    });
                }

                return response.status(400).json({
                    status: "error",
                    message: error.message ||
                        "The Character portrait could not be uploaded."
                });
            }

            next();
        }
    );
}

// Double checking if the submitted file actually follows every rule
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

// A safe path is generated for the image
function getCharacterPortraitPath(filename) {
    return path.join(
        characterPortraitDirectory,
        path.basename(filename)
    );
}

// Uploading or replacing a character image
router.put(
    "/:universeId/characters/:characterId/profile-image",
    requireAuthentication,
    validateCsrfToken,
    handleCharacterPortraitUpload,
    async (request, response) => {
        let newFilePath = null;

        try {
            const { universeId, characterId } = request.params;

            if (
                !mongoose.isValidObjectId(universeId) ||
                !mongoose.isValidObjectId(characterId)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Character ID."
                });
            }

            if (!request.file) {
                return response.status(400).json({
                    status: "error",
                    message: "Please select a Character portrait."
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

            await fs.mkdir(characterPortraitDirectory, {
                recursive: true
            });

            // Generate a server-controlled filename.
            const filename =
                `${crypto.randomUUID()}${verifiedImage.extension}`;

            newFilePath = getCharacterPortraitPath(filename);

            await fs.writeFile(
                newFilePath,
                request.file.buffer,
                { flag: "wx" }
            );

            const previousFilename =
                character.profileImage?.filename;

            // Update MongoDB with metadata only.
            character.profileImage = {
                filename,
                originalName: path.basename(request.file.originalname),
                mimeType: verifiedImage.mimeType,
                size: request.file.size,
                uploadedAt: new Date()
            };

            try {
                await character.save();
            } catch (error) {
                // Remove the new file if saving its metadata fails.
                await fs.unlink(newFilePath).catch(() => {});
                newFilePath = null;
                throw error;
            }

            // Remove the previous portrait only after the new one is saved.
            if (previousFilename) {
                await fs.unlink(
                    getCharacterPortraitPath(previousFilename)
                ).catch((error) => {
                    if (error.code !== "ENOENT") {
                        console.error(
                            "Previous Character portrait cleanup failed:",
                            error.message
                        );
                    }
                });
            }

            return response.status(200).json({
                status: "success",
                message: "Character portrait saved successfully.",
                profileImage: {
                    originalName: character.profileImage.originalName,
                    mimeType: character.profileImage.mimeType,
                    size: character.profileImage.size,
                    uploadedAt: character.profileImage.uploadedAt
                }
            });
        } catch (error) {
            if (newFilePath) {
                await fs.unlink(newFilePath).catch(() => {});
            }

            console.error("Character portrait upload failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while saving the Character portrait."
            });
        }
    }
);

// Retrieves a saved image upon reloading the web page and displays it again
router.get(
    "/:universeId/characters/:characterId/profile-image",
    requireAuthentication,
    async (request, response) => {
        try {
            const { universeId, characterId } = request.params;

            if (
                !mongoose.isValidObjectId(universeId) ||
                !mongoose.isValidObjectId(characterId)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Character ID."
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

            const character = await Character.findOne({
                _id: characterId,
                universe: universe._id
            }).select("profileImage");

            if (!character || !character.profileImage?.filename) {
                return response.status(404).json({
                    status: "error",
                    message: "Character portrait not found."
                });
            }

            const imageBuffer = await fs.readFile(
                getCharacterPortraitPath(
                    character.profileImage.filename
                )
            );

            response.set("Content-Type", character.profileImage.mimeType);
            response.set("Content-Length", imageBuffer.length);
            response.set("Cache-Control", "private, no-store");

            return response.status(200).send(imageBuffer);
        } catch (error) {
            if (error.code === "ENOENT") {
                return response.status(404).json({
                    status: "error",
                    message: "Character portrait file not found."
                });
            }

            console.error("Character portrait retrieval failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while retrieving the Character portrait."
            });
        }
    }
);

// Deleting an image entirely
router.delete(
    "/:universeId/characters/:characterId/profile-image",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, characterId } = request.params;

            if (
                !mongoose.isValidObjectId(universeId) ||
                !mongoose.isValidObjectId(characterId)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Character ID."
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

            const previousFilename =
                character.profileImage?.filename;

            if (!previousFilename) {
                return response.status(200).json({
                    status: "success",
                    message: "This Character has no portrait to remove."
                });
            }

            // Clearing all metadata for MongoDB side
            character.profileImage = {
                filename: null,
                originalName: null,
                mimeType: null,
                size: null,
                uploadedAt: null
            };

            await character.save();

            // Once metadata is gone, then it actually deletes the file
            await fs.unlink(
                getCharacterPortraitPath(previousFilename)
            ).catch((error) => {
                if (error.code !== "ENOENT") {
                    console.error(
                        "Character portrait removal cleanup failed:",
                        error.message
                    );
                }
            });

            return response.status(200).json({
                status: "success",
                message: "Character portrait removed successfully."
            });
        } catch (error) {
            console.error("Character portrait removal failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "An unexpected error occurred while removing the Character portrait."
            });
        }
    }
);

module.exports = router;