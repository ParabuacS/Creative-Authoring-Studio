/* This makes sure the website is secure, and the content is inaccessible
UNLESS a user account is logged in. */
const User = require("../models/user");

// A session is defined every time someone logs into an account
// When the sesion stops, this runs to make sure people can't access data again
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

// Verifying the session and user account used for that session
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

// Adding the security middleware for endpoints
function requireAuthentication(request, response, next) {
    return verifyAuthentication(request, response, next, false);
}

// Adding security for other web pages that can be searched via URL manual typing
function requirePageAuthentication(request, response, next) {
    return verifyAuthentication(request, response, next, true);
}

module.exports = requireAuthentication;
module.exports.requirePageAuthentication = requirePageAuthentication;