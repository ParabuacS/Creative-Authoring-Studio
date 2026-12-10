const multer = require("multer");

// Accepted image MIME types.
const allowedMimeTypes = new Set([
    "image/png",
    "image/jpeg",
    "image/webp"
]);

// Configure Multer for Universe cover image uploads.
const uploadUniverseCover = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024, // 5 MB maximum
        files: 1
    },

    fileFilter: (request, file, callback) => {
        if (!allowedMimeTypes.has(file.mimetype)) {
            return callback(
                new Error("Only PNG, JPG, JPEG, and WebP images are allowed.")
            );
        }

        callback(null, true);
    }
});

module.exports = uploadUniverseCover;