const multer = require("multer");

// Accepted image MIME types.
const allowedMimeTypes = new Set([
    "image/png",
    "image/jpeg",
    "image/webp"
]);

// Configure Multer to restrict file types and file size for images
const uploadWorldArchiveImage = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024,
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

module.exports = uploadWorldArchiveImage;