const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");// Stores session data via CSRF tokens and cookies
const connectDatabase = require("./config/database");
const universeRoutes = require("./routes/universes");// Accessing universe data
const authRoutes = require("./routes/auth");// Accessing authentication routes and logic
const characterRoutes = require("./routes/characters");// Accessing character data
const characterPortraitRoutes = require("./routes/character-portraits"); // Accessing character images
const worldArchiveEntryRoutes = require("./routes/world-archive-entries"); // Accessing World Archive entries
const worldArchiveImageRoutes = require("./routes/world-archive-entry-images"); // Accessing World Archive images
const chapterRoutes = require("./routes/chapters"); // Accessing Chapter data in Writing Workspace
const { requirePageAuthentication } = require("./middleware/require-authentication");
const app = express();
const port = 3000;

// Define the location of the frontend directory.
const frontendPath = path.join(__dirname, "../frontend");

// Protecting the following HTML pages from being accessed via URL searching
// These pages can only be accessed when the browser is logged into an existing user account and valid session
const protectedPages = new Set([
    "/account-settings.html",
    "/character-studio.html",
    "/world-archive.html",
    "/writing-workspace.html",
    "/story-timeline.html",
    "/chosen-universe.html"
]);

// Configure middleware to parse incoming JSON requests.
app.use(express.json());

// Configure MongoDB-backed sessions after the database connection is established.
function configureSessions() {
    const sessionSecret = process.env.SESSION_SECRET;

    if (!sessionSecret) {
        throw new Error("SESSION_SECRET is missing from the backend .env file.");
    }

    app.use(
        session({
            name: "creativeAuthoringSession",
            secret: sessionSecret,
            resave: false,
            saveUninitialized: false,

            store: MongoStore.create({
                client: mongoose.connection.getClient(),
                collectionName: "sessions",
                ttl: 24 * 60 * 60
            }),

            cookie: {
                httpOnly: true,
                sameSite: "lax",
                secure: process.env.NODE_ENV === "production",
                maxAge: 24 * 60 * 60 * 1000
            }
        })
    );
}

// Health-check route to confirm that the backend server is running.
app.get("/api/health", (request, response) => {
    response.status(200).json({
        status: "success",
        message: "Creative Authoring Studio API is running."
    });
});

// Connect the authentication API routes.
function configureRoutes() {
    app.use("/api/auth", authRoutes);

    app.use("/api/universes", characterRoutes);
    app.use("/api/universes", characterPortraitRoutes);

    app.use("/api/universes", worldArchiveEntryRoutes);
    app.use("/api/universes", worldArchiveImageRoutes);
    app.use("/api/universes", chapterRoutes);

    app.use("/api/universes", universeRoutes);
}

// Protect HTML pages before Express serves frontend files.
function configurePageProtection() {
    app.use((request, response, next) => {
        const requestedPage = request.path.toLowerCase();

        if (!protectedPages.has(requestedPage)) {
            return next();
        }

        return requirePageAuthentication(request, response, next);
    });
}

// Serve frontend files through the Express server.
function configureStaticFiles() {
    app.use(express.static(frontendPath));
}

// Connect to MongoDB, configure middleware, and start the server.
async function startServer() {
    try {
        await connectDatabase();

        configureSessions();
        configureRoutes();
        configurePageProtection();
        configureStaticFiles();

        app.listen(port, () => {
            console.log(`Creative Authoring Studio server is running on http://localhost:${port}`);
        });
    } catch (error) {
        console.error("Failed to start the application.");
        console.error("Check your MongoDB connection, environment variables, and session configuration.");
        console.error("Error type:", error.name);
        console.error("Error message:", error.message);

        process.exit(1);
    }
}

startServer();