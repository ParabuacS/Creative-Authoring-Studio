/* This file defines the backend route for Universe information
in MongoDB, and will communicae with frontend/js/chosen-universe.js, as well as 
backend/models/universe.js to dynamically load the data */
const express = require("express");
const Universe = require("../models/universe");
const requireAuthentication = require("../middleware/require-authentication");
const validateCsrfToken = require("../middleware/validate-csrf-token");
const universeChildModels = require("../models/universe-child-models");
const mongoose = require("mongoose");
const router = express.Router();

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

            // Start a MongoDB communication route
            session = await mongoose.startSession();

            let deletionCompleted = false;

            await session.withTransaction(async () => {
                // Verify that the Universe belongs to the authenticated user, if not, will display error
                const universe = await Universe.findOne({
                    _id: id,
                    owner: request.user._id
                }).session(session);

                if (!universe) {
                    return;
                }

                // Delete every registered child record belonging to this Universe
                // This includes all information from the four core functions of that Universe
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
                    "_id title description category status isPinned isArchived createdAt updatedAt"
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

            // Validate the required title.
            if (
                typeof title !== "string" ||
                title.trim().length === 0
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A Universe title is required."
                });
            }

            // Validate the required description.
            if (
                typeof description !== "string" ||
                description.trim().length === 0
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "A Universe description is required."
                });
            }

            // Validate the optional category.
            if (
                category !== undefined &&
                typeof category !== "string"
            ) {
                return response.status(400).json({
                    status: "error",
                    message: "Universe category must be valid text."
                });
            }

            // Validate the optional status.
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

            // Create the Universe using the authenticated user's ID.
            // Never accept an owner ID supplied by the frontend.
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