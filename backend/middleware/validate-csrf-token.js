
const crypto = require("crypto");

// Validate the CSRF token supplied with a state-changing request.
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
