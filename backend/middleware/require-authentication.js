
/* This makes sure the website is secure, and the content is inaccessible
UNLESS a user account is logged in. */
const User = require("../models/user");

// Clear the session cookie when the session no longer belongs to an existing account.
function clearInvalidSession(request, response, callback) {
    request.session.destroy((error) => {
        if (error) {
            console.error("Failed to destroy an invalid session:", error.name);
        }

        response.clearCookie("creativeAuthoringSession", {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production"
        });

        callback();
    });
}

// Verify the current session and attach the authenticated user to the request.
async function verifyAuthentication(request, response, next, redirectToLogin) {
    try {
        const userId = request.session.userId;

        if (!userId) {
            if (redirectToLogin) {
                return response.redirect("/index.html#/login");
            }

            return response.status(401).json({
                status: "error",
                message: "Authentication required."
            });
        }

        const user = await User.findById(userId);

        if (!user) {
            return clearInvalidSession(request, response, () => {
                if (redirectToLogin) {
                    return response.redirect("/index.html#/login");
                }

                return response.status(401).json({
                    status: "error",
                    message: "Your session is no longer valid. Please log in again."
                });
            });
        }

        request.user = user;

        next();
    } catch (error) {
        console.error("Authentication verification failed:", error.name);

        if (redirectToLogin) {
            return response.status(500).send(
                "Unable to verify your authentication. Please try again."
            );
        }

        return response.status(500).json({
            status: "error",
            message: "Unable to verify your authentication."
        });
    }
}

// Authentication middleware for API endpoints.
function requireAuthentication(request, response, next) {
    return verifyAuthentication(request, response, next, false);
}

// Authentication middleware for protected HTML pages.
function requirePageAuthentication(request, response, next) {
    return verifyAuthentication(request, response, next, true);
}

module.exports = requireAuthentication;
module.exports.requirePageAuthentication = requirePageAuthentication;