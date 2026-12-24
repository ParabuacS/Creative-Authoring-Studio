/* A CSRF (Cross-Site Request Forgery) token is the main form of security for the web app,
allowing users to verify an ongoing session on their browser that
lets them access data in the web app. Without one, users can't use
the web app at all, they'll be blocked by the middleware */

const crypto = require("crypto");

// Validating the CSRF token given to the user
function validateCsrfToken(request, response, next) {
    const sessionToken = request.session?.csrfToken;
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

module.exports = validateCsrfToken;