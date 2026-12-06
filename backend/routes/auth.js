/* This file defines authentication for backend, NOT screen switching
like in frontend/js/auth.js does. This is for security, authentication, and session management
via cookies and CSRF tokens */
const express = require("express");
const crypto = require("crypto");
const argon2 = require("argon2");
const User = require("../models/user");
const requireAuthentication = require("../middleware/require-authentication");
const router = express.Router();

// Generate a CSRF token and associate it with the visitor's session.
router.get("/csrf-token", (request, response) => {
    const csrfToken = crypto.randomBytes(32).toString("hex");

    request.session.csrfToken = csrfToken;

    response.status(200).json({
        status: "success",
        csrfToken
    });
});

// Validate the CSRF token supplied with a state-changing request.
function validateCsrfToken(request, response, next) {
    const sessionToken = request.session.csrfToken;
    const requestToken = request.get("X-CSRF-Token");

    if (
        typeof sessionToken !== "string" ||
        typeof requestToken !== "string"
    ) {
        return response.status(403).json({
            status: "error",
            message: "Your session could not be verified. Please try again."
        });
    }

    const sessionBuffer = Buffer.from(sessionToken);
    const requestBuffer = Buffer.from(requestToken);

    if (
        sessionBuffer.length !== requestBuffer.length ||
        !crypto.timingSafeEqual(sessionBuffer, requestBuffer)
    ) {
        return response.status(403).json({
            status: "error",
            message: "Your session could not be verified. Please try again."
        });
    }

    next();
}

// Validate the username and password without modifying the password.
function validateRegistrationInput(username, password) {
    if (typeof username !== "string" || typeof password !== "string") {
        return "A valid username and password are required.";
    }

    const normalizedUsername = username.trim().toLowerCase();

    if (!/^[a-z0-9_]{3,20}$/.test(normalizedUsername)) {
        return "Username must be 3–20 characters and contain only letters, numbers, and underscores.";
    }

    const passwordLength = Array.from(password).length;

    if (passwordLength < 8 || passwordLength > 72) {
        return "Password must contain between 8 and 72 characters.";
    }

    return null;
}

// Regenerate the session ID and establish the authenticated user session.
function createAuthenticatedSession(request, userId) {
    return new Promise((resolve, reject) => {
        request.session.regenerate((regenerateError) => {
            if (regenerateError) {
                return reject(regenerateError);
            }

            request.session.userId = userId;

            request.session.save((saveError) => {
                if (saveError) {
                    return reject(saveError);
                }

                resolve();
            });
        });
    });
}

// Register a new user account and automatically establish an authenticated session.
router.post("/register", validateCsrfToken, async (request, response) => {
    try {
        const { username, password } = request.body;

        const validationError = validateRegistrationInput(username, password);

        if (validationError) {
            return response.status(400).json({
                status: "error",
                message: validationError
            });
        }

        const normalizedUsername = username.trim().toLowerCase();

        const existingUser = await User.findOne({
            username: normalizedUsername
        });

        if (existingUser) {
            return response.status(409).json({
                status: "error",
                message: "That username is already taken."
            });
        }

        const passwordHash = await argon2.hash(password, {
            type: argon2.argon2id
        });

        const user = await User.create({
            username: normalizedUsername,
            passwordHash
        });

        await createAuthenticatedSession(request, user._id.toString());

        response.status(201).json({
            status: "success",
            message: "Your account has been created successfully.",
            user: {
                id: user._id,
                username: user.username
            }
        });
    } catch (error) {
        if (error.code === 11000) {
            return response.status(409).json({
                status: "error",
                message: "That username is already taken."
            });
        }

        console.error("Registration failed:", error.name);

        response.status(500).json({
            status: "error",
            message: "An unexpected error occurred while creating your account."
        });
    }
});


// Authenticate an existing user and establish a new authenticated session.
router.post("/login", validateCsrfToken, async (request, response) => {
    try {
        const { username, password } = request.body || {};

        if (
            typeof username !== "string" ||
            typeof password !== "string" ||
            username.trim().length === 0 ||
            password.length === 0
        ) {
            return response.status(400).json({
                status: "error",
                message: "Username and password are required."
            });
        }

        const normalizedUsername = username.trim().toLowerCase();

        const user = await User.findOne({
            username: normalizedUsername
        }).select("+passwordHash");

        if (!user) {
            return response.status(401).json({
                status: "error",
                message: "Invalid username or password."
            });
        }

        const passwordMatches = await argon2.verify(
            user.passwordHash,
            password
        );

        if (!passwordMatches) {
            return response.status(401).json({
                status: "error",
                message: "Invalid username or password."
            });
        }

        await createAuthenticatedSession(request, user._id.toString());

        response.status(200).json({
            status: "success",
            message: "Login successful.",
            user: {
                id: user._id,
                username: user.username
            }
        });
    } catch (error) {
        console.error("Login failed:", error.name);

        response.status(500).json({
            status: "error",
            message: "An unexpected error occurred while logging in."
        });
    }
});

// Return the account details associated with the current authenticated session.
router.get("/me", requireAuthentication, (request, response) => {
    response.status(200).json({
        status: "success",
        user: {
            id: request.user._id,
            username: request.user.username
        }
    });
});


// Destroy the authenticated session and clear its browser cookie.
router.post("/logout", validateCsrfToken, (request, response) => {
    request.session.destroy((error) => {
        if (error) {
            console.error("Logout failed:", error.name);

            return response.status(500).json({
                status: "error",
                message: "Unable to log out. Please try again."
            });
        }

        response.clearCookie("creativeAuthoringSession", {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production"
        });

        return response.status(200).json({
            status: "success",
            message: "Logged out successfully."
        });
    });
});

module.exports = router;