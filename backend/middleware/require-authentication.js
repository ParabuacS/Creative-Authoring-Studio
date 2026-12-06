/* This makes sure the website is secure, and the content is inaccessible
UNLESS a user account is logged in */
const User = require("../models/user");

// Verify the current session and attach the authenticated user to the request.
// These are endpoints for error handling, only showing up when the user is not logged in
async function requireAuthentication(request, response, next) {
    try {
        const userId = request.session.userId;

        if (!userId) {
            return response.status(401).json({
                status: "error",
                message: "Authentication required."
            });
        }

        const user = await User.findById(userId);

        if (!user) {
            request.session.destroy((error) => {
                if (error) {
                    console.error("Failed to destroy an invalid session:", error.name);
                }

                response.clearCookie("creativeAuthoringSession", {
                    httpOnly: true,
                    sameSite: "lax",
                    secure: process.env.NODE_ENV === "production"
                });

                return response.status(401).json({
                    status: "error",
                    message: "Your session is no longer valid. Please log in again."
                });
            });

            return;
        }

        request.user = user;

        next();
    } catch (error) {
        console.error("Authentication verification failed:", error.name);

        response.status(500).json({
            status: "error",
            message: "Unable to verify your authentication."
        });
    }
}

module.exports = requireAuthentication;
