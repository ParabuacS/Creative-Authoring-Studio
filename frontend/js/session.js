(function () {
    "use strict";/* Use strict mode for better error handling */

    const logoutButton = document.getElementById("logoutButton");
    const sessionMessage = document.getElementById("sessionMessage");

    const isAccountSettingsPage = Boolean(
        document.querySelector(".account-settings-main")
    );

    // Display session feedback without inserting untrusted HTML.
    function showSessionMessage(message, isError = false) {
        if (!sessionMessage) {
            return;
        }

        sessionMessage.textContent = message;
        sessionMessage.dataset.type = isError ? "error" : "success";
        sessionMessage.hidden = false;
    }

    // Request a CSRF token associated with the current browser session.
    async function getSessionCsrfToken() {
        const response = await fetch("/api/auth/csrf-token", {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store"
        });

        const data = await response.json();

        if (!response.ok || !data.csrfToken) {
            throw new Error("Unable to verify your session. Please try again.");
        }

        return data.csrfToken;
    }

    // End the authenticated session through the backend.
    async function handleLogout() {
        if (!logoutButton) {
            return;
        }

        logoutButton.disabled = true;
        showSessionMessage("Logging out...");

        try {
            const csrfToken = await getSessionCsrfToken();

            const response = await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "X-CSRF-Token": csrfToken
                }
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Unable to log out. Please try again."
                );
            }

            // Return to the public login screen after the backend destroys the session.
            window.location.replace("index.html#/login");
        } catch (error) {
            console.error("Logout request failed:", error.message);

            showSessionMessage(
                error.message || "Unable to log out. Please try again.",
                true
            );

            logoutButton.disabled = false;
        }
    }

    // Verify that the user has an active session before showing Account Settings.
    async function verifyAccountSettingsSession() {
        try {
            const response = await fetch("/api/auth/me", {
                method: "GET",
                credentials: "same-origin",
                cache: "no-store"
            });

            const data = await response.json();

            if (!response.ok || !data.user || !data.user.username) {
                window.location.replace("index.html#/login");
                return;
            }

            const username = data.user.username;
            const accountUsername = document.getElementById("accountUsername");
            const accountAvatarInitial = document.getElementById("accountAvatarInitial");
            const profileAvatarInitial = document.getElementById("profileAvatarInitial");
            const accountUsernameField = document.getElementById("accountUsernameField");

            const usernameInitial = username.charAt(0).toUpperCase();

            if (accountUsername) {
                accountUsername.textContent = username;
            }

            if (accountAvatarInitial) {
                accountAvatarInitial.textContent = usernameInitial;
            }

            if (profileAvatarInitial) {
                profileAvatarInitial.textContent = usernameInitial;
            }

            if (accountUsernameField) {
                accountUsernameField.value = username;
            }
        } catch (error) {
            console.error("Account session verification failed:", error.message);

            window.location.replace("index.html#/login");
        }
    }

    // Attach the logout handler wherever the logout button exists.
    if (logoutButton) {
        logoutButton.addEventListener("click", handleLogout);
    }

    // Verify the session only on the Account Settings page.
    if (isAccountSettingsPage) {
        verifyAccountSettingsSession();
    }
})();