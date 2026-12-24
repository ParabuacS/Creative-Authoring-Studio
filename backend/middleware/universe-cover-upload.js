const multer = require("multer");

// Restricting the file types users can submit through File API
const allowedMimeTypes = new Set([
    "image/png",
    "image/jpeg",
    "image/webp"
]);

// Multer package restricts the file size and number of files per submission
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