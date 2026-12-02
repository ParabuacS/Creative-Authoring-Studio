const loginScreen = document.getElementById("loginScreen");
const registrationScreen = document.getElementById("registrationScreen");
const universeScreen = document.getElementById("universeScreen");
// Note that there is zero communication with Mongoose yet
// This is screen switch testing between login and registration with the main screen
function handleAuthRouteChange() {
    const currentRoute = window.location.hash;

    const isLoginRoute = currentRoute === "#/login";
    const isRegistrationRoute = currentRoute === "#/register";

    loginScreen.hidden = !isLoginRoute;
    registrationScreen.hidden = !isRegistrationRoute;
    universeScreen.hidden = isLoginRoute || isRegistrationRoute;
}

window.addEventListener("hashchange", handleAuthRouteChange);

handleAuthRouteChange();