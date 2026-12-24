const multer = require("multer");

// Same principles as universe-cover-upload.js
const allowedMimeTypes = new Set([
    "image/png",
    "image/jpeg",
    "image/webp"
]);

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