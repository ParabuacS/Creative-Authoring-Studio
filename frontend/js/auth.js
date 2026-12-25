// This is the frontend JavaScript responsible for showing user authentication
(function () {
    "use strict";/* Use strict mode for better error handling */
    // Uses the index.html elements for login/registration
    const loginScreen = document.getElementById("loginScreen");
    const registrationScreen = document.getElementById("registrationScreen");
    const projectsScreen = document.getElementById("projectsScreen");
    const registerForm = document.getElementById("registerForm");
    const registerUsername = document.getElementById("registerUsername");
    const registerPassword = document.getElementById("registerPassword");
    const confirmPassword = document.getElementById("confirmPassword");
    const loginForm = document.getElementById("loginForm");
    const loginUsername = document.getElementById("loginUsername");
    const loginPassword = document.getElementById("loginPassword");

    // When showing a certain screen, creates a different URL hash
    async function handleAuthRouteChange() {
        const currentRoute = window.location.hash;
        // For example, logging in will send you to #/login instead of normal index.html
        const isLoginRoute = currentRoute === "#/login" || currentRoute === "";
        const isRegistrationRoute = currentRoute === "#/register";
        const isProjectsRoute = currentRoute === "#/projects";

        // When not logged in and trying to use manual URL searching, automatically sends them back to login screen
        if (!isLoginRoute && !isRegistrationRoute && !isProjectsRoute) {
            window.location.hash = "#/login";
            return;
        }

        // Verifying a confirmed login and CSRF token to start a session
        if (isProjectsRoute) {
            loginScreen.hidden = true;
            registrationScreen.hidden = true;
            projectsScreen.hidden = true;

            try {
                const response = await fetch("/api/auth/me", {
                    method: "GET",
                    credentials: "same-origin",
                    cache: "no-store"
                });

                const data = await response.json();

                // Ignore this result if the user navigated elsewhere during the request.
                if (window.location.hash !== currentRoute) {
                    return;
                }

                if (!response.ok || !data.user || !data.user.username) {
                    window.location.hash = "#/login";
                    return;
                }

                const username = data.user.username;
                const accountUsername = document.getElementById("accountUsername");
                const accountAvatarInitial = document.getElementById("accountAvatarInitial");
                const projectsWelcomeMessage = document.getElementById("projectsWelcomeMessage");

                if (accountUsername) {
                    accountUsername.textContent = username;
                }

                if (accountAvatarInitial) {
                    accountAvatarInitial.textContent = username.charAt(0).toUpperCase();
                }

                if (projectsWelcomeMessage) {
                    projectsWelcomeMessage.textContent = `Welcome back, ${username}`;
                }

                projectsScreen.hidden = false;
            } catch (error) {
                console.error("Session verification failed:", error.message);

                // Only redirect if the user is still trying to access Projects.
                if (window.location.hash === currentRoute) {
                    showLoginMessage("Unable to verify your session. Please try again.");
                    window.location.hash = "#/login";
                }
            }

            return;
        }

        // Display public account screens without requiring authentication.
        loginScreen.hidden = !isLoginRoute;
        registrationScreen.hidden = !isRegistrationRoute;
        projectsScreen.hidden = true;
    }

    // Display a registration message without inserting untrusted HTML.
    function showRegistrationMessage(message, isError = true) {
        let messageElement = document.getElementById("registrationMessage");

        if (!messageElement) {
            messageElement = document.createElement("div");
            messageElement.id = "registrationMessage";
            messageElement.className = "auth-message";
            messageElement.setAttribute("role", "alert");
            messageElement.setAttribute("aria-live", "polite");

            registerForm.insertAdjacentElement("afterend", messageElement);
        }

        messageElement.textContent = message;
        messageElement.dataset.type = isError ? "error" : "success";
    }

    // Request a CSRF token associated with the current browser session.
    async function requestCsrfToken() {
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

    // Submit registration details to the backend and establish an authenticated session.
    async function handleRegistrationSubmit(event) {
        event.preventDefault();

        if (registerPassword.value !== confirmPassword.value) {
            showRegistrationMessage("Your passwords do not match.");
            confirmPassword.focus();
            return;
        }

        const submitButton = registerForm.querySelector(
            'button[type="submit"], input[type="submit"]'
        );

        if (submitButton) {
            submitButton.disabled = true;
        }

        showRegistrationMessage("Creating your account...", false);

        try {
            const csrfToken = await requestCsrfToken();

            const response = await fetch("/api/auth/register", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken
                },
                body: JSON.stringify({
                    username: registerUsername.value,
                    password: registerPassword.value
                })
            });

            const data = await response.json();

            if (!response.ok) {
                showRegistrationMessage(
                    data.message || "Registration failed. Please try again."
                );
                return;
            }

            showRegistrationMessage("Account created successfully. Redirecting...", false);

            window.location.hash = "#/projects";
        } catch (error) {
            console.error("Registration request failed:", error.message);

            showRegistrationMessage(
                "Unable to complete registration. Please check your connection and try again."
            );
        } finally {
            if (submitButton) {
                submitButton.disabled = false;
            }
        }
    }

    // Display a login message without inserting untrusted HTML.
    function showLoginMessage(message, isError = true) {
        let messageElement = document.getElementById("loginMessage");

        if (!messageElement) {
            messageElement = document.createElement("div");
            messageElement.id = "loginMessage";
            messageElement.className = "auth-message";
            messageElement.setAttribute("role", "alert");
            messageElement.setAttribute("aria-live", "polite");

            loginForm.insertAdjacentElement("afterend", messageElement);
        }

        messageElement.textContent = message;
        messageElement.dataset.type = isError ? "error" : "success";
    }

    // Submit login credentials to the backend and establish an authenticated session.
    async function handleLoginSubmit(event) {
        event.preventDefault();

        const submitButton = loginForm.querySelector(
            'button[type="submit"], input[type="submit"]'
        );

        if (submitButton) {
            submitButton.disabled = true;
        }

        showLoginMessage("Signing in...", false);

        try {
            const csrfToken = await requestCsrfToken();

            const response = await fetch("/api/auth/login", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken
                },
                body: JSON.stringify({
                    username: loginUsername.value,
                    password: loginPassword.value
                })
            });

            const data = await response.json();

            if (!response.ok) {
                showLoginMessage(
                    data.message || "Login failed. Please check your credentials."
                );
                return;
            }

            showLoginMessage("Login successful. Redirecting...", false);

            window.location.hash = "#/projects";
        } catch (error) {
            console.error("Login request failed:", error.message);

            showLoginMessage(
                "Unable to complete login. Please check your connection and try again."
            );
        } finally {
            if (submitButton) {
                submitButton.disabled = false;
            }
        }
    }

    // Listen for changes to the account-level navigation route.
    window.addEventListener("hashchange", handleAuthRouteChange);

    // Handle registration form submissions.
    if (registerForm) {
        registerForm.addEventListener("submit", handleRegistrationSubmit);
    }

    // Handle login form submissions.
    if (loginForm) {
        loginForm.addEventListener("submit", handleLoginSubmit);
    }

    // Display the correct account-level screen when the page loads.
    if (loginScreen && registrationScreen && projectsScreen) {
        handleAuthRouteChange();
    }
})();