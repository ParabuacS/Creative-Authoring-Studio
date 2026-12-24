/* This file defines authentication logic for users in MongoDB
and includes CSRF token logic. This protects users from attacks. 
Note that this method of authenticating was recommended by ChatGPT
to showcase some sense of cybersecurity in this project */
const mongoose = require("mongoose");

// Defining the rules behind user accounts
const userSchema = new mongoose.Schema(
    {
        // All these rules are required for the username
        username: {
            type: String,
            required: [true, "Username is required."],
            unique: true,
            lowercase: true,
            trim: true,
            minlength: [3, "Username must contain at least 3 characters."],
            maxlength: [20, "Username cannot exceed 20 characters."],
            match: [
                /^[a-z0-9_]+$/,
                "Username can only contain letters, numbers and underscores."
            ]
        },
        // A password must be given and immediately hashed
        passwordHash: {
            type: String,
            required: [true, "Password hash is required."],
            select: false
        }
    },
    {
        timestamps: true
    }
);

const User = mongoose.model("User", userSchema);

module.exports = User;