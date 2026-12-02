const loginScreen = document.getElementById("loginScreen");
const registrationScreen = document.getElementById("registrationScreen");
const projectsScreen = document.getElementById("projectsScreen");

// Displays the account-level screen corresponding to the current URL hash.
function handleAuthRouteChange() {
    const currentRoute = window.location.hash;

    const isLoginRoute = currentRoute === "#/login" || currentRoute === "";
    const isRegistrationRoute = currentRoute === "#/register";
    const isProjectsRoute = currentRoute === "#/projects";

    loginScreen.hidden = !isLoginRoute;
    registrationScreen.hidden = !isRegistrationRoute;
    projectsScreen.hidden = !isProjectsRoute;

    // Unknown routes return the user to the Login screen.
    if (!isLoginRoute && !isRegistrationRoute && !isProjectsRoute) {
        window.location.hash = "#/login";
    }
}

// Listen for changes to the account-level navigation route.
window.addEventListener("hashchange", handleAuthRouteChange);

// Display the correct account-level screen when the page loads.
handleAuthRouteChange();