// The main routes file for Writing Workspace
const express = require("express");
const mongoose = require("mongoose");
const sanitizeHtml = require("sanitize-html"); // Grabs the sanitize-html package
// Grabbing model data needed to run the route
const Universe = require("../models/universe");
const Chapter = require("../models/chapter");
const TimelineSourcePlacement = require("../models/timeline-source-placement");
// Security data
const requireAuthentication = require("../middleware/require-authentication");
const validateCsrfToken = require("../middleware/validate-csrf-token");

const router = express.Router();

const CHAPTER_STATUSES = [
    "Draft",
    "In Progress",
    "Complete"
];
// Content within the Writing Workspace is restricted using sanitize-html
const ALLOWED_CONTENT_TAGS = [
    "p",
    "br",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "ul",
    "ol",
    "li"
];

// Validating correct ID for MongoDB
function isValidId(id) {
    return mongoose.isValidObjectId(id);
}

// Finds the universe a user requests to open
async function findOwnedUniverse(universeId, userId) {
    return Universe.findOne({
        _id: universeId,
        owner: userId
    });
}

// Restricting the HTML tags to what was defined earlier 
function sanitiseChapterContent(content) {
    return sanitizeHtml(content, {
        allowedTags: ALLOWED_CONTENT_TAGS,
        allowedAttributes: {},
        disallowedTagsMode: "discard"
    });
}

// Calculate the word count from the manuscript HTML
function calculateWordCount(content) {
    const plainText = sanitizeHtml(content || "", {
        allowedTags: [],
        allowedAttributes: {}
    }).replace(/&nbsp;/gi, " ");

    const trimmedText = plainText.trim();

    if (!trimmedText) {
        return 0;
    }

    return trimmedText.split(/\s+/).length;
}

// Include a derived word count when returning a Chapter
function formatChapter(chapter) {
    const chapterData = chapter.toObject
        ? chapter.toObject()
        : chapter;

    return {
        ...chapterData,
        wordCount: calculateWordCount(chapterData.content)
    };
}

// Throwing error messages to patch endpoints
function sendApiError(response, error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
        return response.status(400).json({
            status: "error",
            message: error.message
        });
    }

    console.error("Chapter API error:", error);

    return response.status(500).json({
        status: "error",
        message: "An unexpected server error occurred."
    });
}

// Beginning of CRUD
// Gets all the chapters belonging to a specific Universe ID
router.get(
    "/:universeId/chapters",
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

            const chapters = await Chapter.find({
                universe: universeId
            }).sort({
                orderIndex: 1,
                createdAt: 1
            });

            return response.status(200).json({
                status: "success",
                chapters: chapters.map(formatChapter)
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Creates a chapter within a Universe
router.post(
    "/:universeId/chapters",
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

            if (
                !request.body ||
                typeof request.body !== "object" ||
                Array.isArray(request.body)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A valid request body is required."
                });
            }

            const allowedFields = [
                "title",
                "content",
                "status",
                "note"
            ];

            const unknownFields = Object.keys(request.body).filter(
                field => !allowedFields.includes(field)
            );

            if (unknownFields.length > 0) {
                return response.status(400).json({
                    status: "error",
                    message: "The request contains unsupported fields."
                });
            }

            const {
                title,
                content = "",
                status = "Draft",
                note = ""
            } = request.body;

            if (
                typeof title !== "string" ||
                !title.trim()
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A Chapter title is required."
                });
            }

            if (
                typeof content !== "string" ||
                typeof note !== "string"
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Chapter content and Story Notes must be text."
                });
            }

            if (!CHAPTER_STATUSES.includes(status)) {
                return response.status(400).json({
                    status: "error",
                    message: "Please select a valid Chapter status."
                });
            }

            const lastChapter = await Chapter.findOne({
                universe: universeId
            }).sort({
                orderIndex: -1
            });

            const nextOrderIndex = lastChapter
                ? lastChapter.orderIndex + 1
                : 0;

            const chapter = await Chapter.create({
                universe: universeId,
                title: title.trim(),
                content: sanitiseChapterContent(content),
                orderIndex: nextOrderIndex,
                status,
                note: note.trim()
            });

            return response.status(201).json({
                status: "success",
                message: "Chapter created successfully.",
                chapter: formatChapter(chapter)
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Reordering chapters via HTML Drag and Drop API
router.patch(
    "/:universeId/chapters/reorder",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        let session;

        try {
            session = await mongoose.startSession();

            const { universeId } = request.params;
            const { chapterIds } = request.body || {};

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

            if (
                !Array.isArray(chapterIds) ||
                !chapterIds.every(isValidId)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A valid array of Chapter IDs is required."
                });
            }

            if (new Set(chapterIds.map(String)).size !== chapterIds.length) {
                return response.status(400).json({
                    status: "error",
                    message: "Duplicate Chapter IDs are not allowed."
                });
            }

            const chapters = await Chapter.find({
                universe: universeId
            }).select("_id");

            if (chapters.length !== chapterIds.length) {
                return response.status(400).json({
                    status: "error",
                    message: "The submitted order must include every Chapter in this Universe."
                });
            }

            const existingIds = new Set(
                chapters.map(chapter => String(chapter._id))
            );

            if (!chapterIds.every(id => existingIds.has(String(id)))) {
                return response.status(400).json({
                    status: "error",
                    message: "One or more Chapters do not belong to this Universe."
                });
            }

            await session.withTransaction(async () => {
                const operations = chapterIds.map((chapterId, index) => ({
                    updateOne: {
                        filter: {
                            _id: chapterId,
                            universe: universeId
                        },
                        update: {
                            $set: {
                                orderIndex: index
                            }
                        }
                    }
                }));

                if (operations.length > 0) {
                    await Chapter.bulkWrite(operations, { session });
                }
            });

            const reorderedChapters = await Chapter.find({
                universe: universeId
            }).sort({
                orderIndex: 1
            });

            return response.status(200).json({
                status: "success",
                message: "Chapter order updated successfully.",
                chapters: reorderedChapters.map(formatChapter)
            });
        } catch (error) {
            return sendApiError(response, error);
        } finally {
            if (session) {
                await session.endSession();
            }
        }
    }
);

// Gets one specific chapter
router.get(
    "/:universeId/chapters/:chapterId",
    requireAuthentication,
    async (request, response) => {
        try {
            const { universeId, chapterId } = request.params;

            if (!isValidId(universeId) || !isValidId(chapterId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Chapter ID."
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

            const chapter = await Chapter.findOne({
                _id: chapterId,
                universe: universeId
            });

            if (!chapter) {
                return response.status(404).json({
                    status: "error",
                    message: "Chapter not found."
                });
            }

            return response.status(200).json({
                status: "success",
                chapter: formatChapter(chapter)
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Updating the content of an existing chapter
router.patch(
    "/:universeId/chapters/:chapterId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, chapterId } = request.params;

            if (!isValidId(universeId) || !isValidId(chapterId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Chapter ID."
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
                !request.body ||
                typeof request.body !== "object" ||
                Array.isArray(request.body)
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A valid request body is required."
                });
            }

            const allowedFields = [
                "title",
                "content",
                "status",
                "note"
            ];

            const fields = Object.keys(request.body);

            if (
                fields.length === 0 ||
                fields.some(field => !allowedFields.includes(field))
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "The request contains no valid changes or unsupported fields."
                });
            }

            const chapter = await Chapter.findOne({
                _id: chapterId,
                universe: universeId
            });

            if (!chapter) {
                return response.status(404).json({
                    status: "error",
                    message: "Chapter not found."
                });
            }

            const updates = {};

            if (Object.hasOwn(request.body, "title")) {
                if (
                    typeof request.body.title !== "string" ||
                    !request.body.title.trim()
                ) {
                    return response.status(400).json({
                        status: "error",
                        message: "Chapter title cannot be empty."
                    });
                }

                updates.title = request.body.title.trim();
            }

            if (Object.hasOwn(request.body, "content")) {
                if (typeof request.body.content !== "string") {
                    return response.status(400).json({
                        status: "error",
                        message: "Chapter content must be text."
                    });
                }

                updates.content = sanitiseChapterContent(
                    request.body.content
                );
            }

            if (Object.hasOwn(request.body, "note")) {
                if (typeof request.body.note !== "string") {
                    return response.status(400).json({
                        status: "error",
                        message: "Story Notes must be text."
                    });
                }

                updates.note = request.body.note.trim();
            }

            if (Object.hasOwn(request.body, "status")) {
                if (!CHAPTER_STATUSES.includes(request.body.status)) {
                    return response.status(400).json({
                        status: "error",
                        message: "Please select a valid Chapter status."
                    });
                }

                updates.status = request.body.status;
            }

            Object.assign(chapter, updates);

            await chapter.save();

            return response.status(200).json({
                status: "success",
                message: "Chapter updated successfully.",
                chapter: formatChapter(chapter)
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

// Deletes a chapter entirely, reflect the data between MongoDB and the web page
router.delete(
    "/:universeId/chapters/:chapterId",
    requireAuthentication,
    validateCsrfToken,
    async (request, response) => {
        try {
            const { universeId, chapterId } = request.params;

            if (!isValidId(universeId) || !isValidId(chapterId)) {
                return response.status(400).json({
                    status: "error",
                    message: "Invalid Universe or Chapter ID."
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

            const chapter = await Chapter.findOne({
                _id: chapterId,
                universe: universeId
            });

            if (!chapter) {
                return response.status(404).json({
                    status: "error",
                    message: "Chapter not found."
                });
            }

            const session = await mongoose.startSession();

            try {
                await session.withTransaction(async () => {
                    await Chapter.deleteOne({
                        _id: chapter._id,
                        universe: universe._id
                    }).session(session);

                    await TimelineSourcePlacement.deleteMany({
                        universe: universe._id,
                        sourceType: "Chapter",
                        sourceId: chapter._id
                    }).session(session);
                });
            } finally {
                await session.endSession();
            }

            return response.status(200).json({
                status: "success",
                message: "Chapter deleted successfully."
            });
        } catch (error) {
            return sendApiError(response, error);
        }
    }
);

module.exports = router; 