const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");// Used to store session data, meaning users only get a set duration to stay logged in
const connectDatabase = require("./config/database");
const authRoutes = require("./routes/auth");
/* The line above this allows accesses to authentication logic from the auth.js file in backend/routes, 
different from frontend/js/auth.js, which handles redirection and display of screens */

const app = express();
const port = 3000;

// Define the location of the frontend directory.
const frontendPath = path.join(__dirname, "../frontend");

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

// Health-check route to confirm that the backend server is running, this is for testing only
app.get("/api/health", (request, response) => {
    response.status(200).json({
        status: "success",
        message: "Creative Authoring Studio API is running."
    });
});

// Serve the frontend files through the Express server.
app.use(express.static(frontendPath));

// Connect to MongoDB, Express, and starting the server
async function startServer() {
    try {
        await connectDatabase();

        configureSessions();
        
        // Register the authentication API routes.
        app.use("/api/auth", authRoutes);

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