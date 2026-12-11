const universeSidebarName = document.getElementById("universeSidebarName");
const universeHomeTitle = document.getElementById("universe-home-title");
const universeDescription = document.getElementById("universeDescription");
const universeMeta = document.getElementById("universeMeta");
const universeHome = document.querySelector(".universe-home");
const universeLoadMessage = document.getElementById("universeLoadMessage");

// Universe cover image controls
const universeCoverPlaceholder = document.getElementById(
    "universeCoverPlaceholder"
);
const universeCoverPreview = document.getElementById(
    "universeCoverPreview"
);
const universeCoverInput = document.getElementById("universeCoverInput");
const chooseUniverseCoverButton = document.getElementById(
    "chooseUniverseCoverButton"
);
const saveUniverseCoverButton = document.getElementById(
    "saveUniverseCoverButton"
);
const removeUniverseCoverButton = document.getElementById(
    "removeUniverseCoverButton"
);
const universeCoverMessage = document.getElementById(
    "universeCoverMessage"
);

const MAX_COVER_IMAGE_SIZE = 5 * 1024 * 1024;
const ALLOWED_COVER_IMAGE_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/webp"
]);

let selectedUniverseId = null;
let selectedCoverFile = null;
let savedCoverObjectUrl = null;
let previewCoverObjectUrl = null;
let hasSavedCoverImage = false;
let isCoverImageOperationRunning = false;

// Format a stored status for display.
function formatUniverseStatus(status) {
    if (typeof status !== "string" || status.length === 0) {
        return "Not specified";
    }

    return status.charAt(0).toUpperCase() + status.slice(1);
}

// Display an error without leaving placeholder Universe information visible.
function showUniverseError(message) {
    if (universeHome) {
        universeHome.hidden = true;
    }

    if (universeLoadMessage) {
        universeLoadMessage.textContent = message;
        universeLoadMessage.hidden = false;
    }
}

// Display feedback beneath the cover image controls.
function showCoverMessage(message, isError = false) {
    if (!universeCoverMessage) {
        return;
    }

    universeCoverMessage.textContent = message;
    universeCoverMessage.classList.toggle("error", isError);
}

// Revoke an object URL when it is no longer required.
function revokeCoverObjectUrl(objectUrl) {
    if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
    }
}

// Update the visible cover image and its placeholder.
function displayCoverImage(objectUrl) {
    if (objectUrl) {
        universeCoverPreview.src = objectUrl;
        universeCoverPreview.hidden = false;
        universeCoverPlaceholder.hidden = true;
    } else {
        universeCoverPreview.removeAttribute("src");
        universeCoverPreview.hidden = true;
        universeCoverPlaceholder.hidden = false;
    }
}

// Update the cover image controls based on the current state.
function updateCoverControls() {
    const hasSelectedImage = Boolean(selectedCoverFile);

    chooseUniverseCoverButton.disabled =
        isCoverImageOperationRunning;

    saveUniverseCoverButton.hidden = !hasSelectedImage;
    saveUniverseCoverButton.disabled =
        isCoverImageOperationRunning;

    removeUniverseCoverButton.hidden = !hasSavedCoverImage;
    removeUniverseCoverButton.disabled =
        isCoverImageOperationRunning;
}

// Validate a selected image before previewing or uploading it.
function validateCoverImage(file) {
    if (!file) {
        return "Please select an image.";
    }

    if (!ALLOWED_COVER_IMAGE_TYPES.has(file.type)) {
        return "Only PNG, JPG, JPEG and WebP images are allowed.";
    }

    if (file.size > MAX_COVER_IMAGE_SIZE) {
        return "The cover image must not exceed 5 MB.";
    }

    if (file.size === 0) {
        return "The selected image is empty.";
    }

    return null;
}

// Request a fresh CSRF token for a state-changing request.
async function getUniverseCsrfToken() {
    const response = await fetch("/api/auth/csrf-token", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.csrfToken) {
        throw new Error(
            data.message ||
            "Unable to verify your session. Please try again."
        );
    }

    return data.csrfToken;
}

// Retrieve and display the saved cover image.
async function loadUniverseCoverImage(universeId) {
    try {
        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}/cover-image`,
            {
                method: "GET",
                credentials: "same-origin",
                cache: "no-store"
            }
        );

        // A 404 means the Universe currently has no saved cover image.
        if (response.status === 404) {
            hasSavedCoverImage = false;
            displayCoverImage(null);
            updateCoverControls();
            return;
        }

        if (!response.ok) {
            throw new Error(
                "Unable to retrieve the saved cover image."
            );
        }

        const imageBlob = await response.blob();

        if (!imageBlob.size) {
            throw new Error("The retrieved cover image is empty.");
        }

        const newObjectUrl = URL.createObjectURL(imageBlob);

        // Replace the previous saved image URL safely.
        revokeCoverObjectUrl(savedCoverObjectUrl);
        savedCoverObjectUrl = newObjectUrl;

        hasSavedCoverImage = true;

        // Do not overwrite a new unsaved preview.
        if (!selectedCoverFile) {
            displayCoverImage(savedCoverObjectUrl);
        }

        updateCoverControls();

    } catch (error) {
        console.error("Cover image retrieval failed:", error.message);

        showCoverMessage(
            error.message ||
            "Unable to load the saved cover image.",
            true
        );
    }
}

// Open the native file picker.
function chooseCoverImage() {
    if (isCoverImageOperationRunning) {
        return;
    }

    universeCoverInput.click();
}

// Handle a file selected through the File API.
function handleCoverImageSelection() {
    const file = universeCoverInput.files[0];

    if (!file) {
        return;
    }

    const validationError = validateCoverImage(file);

    if (validationError) {
        selectedCoverFile = null;

        revokeCoverObjectUrl(previewCoverObjectUrl);
        previewCoverObjectUrl = null;

        // Restore the previously saved image, if one exists.
        displayCoverImage(
            savedCoverObjectUrl
        );

        universeCoverInput.value = "";

        showCoverMessage(validationError, true);
        updateCoverControls();
        return;
    }

    selectedCoverFile = file;

    // Release any previous temporary preview.
    revokeCoverObjectUrl(previewCoverObjectUrl);

    // File API provides access to the selected local file.
    previewCoverObjectUrl = URL.createObjectURL(file);

    displayCoverImage(previewCoverObjectUrl);

    showCoverMessage(
        "Image selected. Preview it, then save your changes."
    );

    updateCoverControls();
}

// Upload the selected cover image using Fetch and FormData.
async function saveUniverseCoverImage() {
    if (!selectedCoverFile || isCoverImageOperationRunning) {
        return;
    }

    const validationError = validateCoverImage(selectedCoverFile);

    if (validationError) {
        showCoverMessage(validationError, true);
        return;
    }

    isCoverImageOperationRunning = true;
    updateCoverControls();

    showCoverMessage("Uploading your cover image...");

    try {
        const csrfToken = await getUniverseCsrfToken();

        const formData = new FormData();

        formData.append("coverImage", selectedCoverFile);

        const response = await fetch(
            `/api/universes/${encodeURIComponent(selectedUniverseId)}/cover-image`,
            {
                method: "PUT",
                credentials: "same-origin",
                headers: {
                    "X-CSRF-Token": csrfToken
                },
                body: formData
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message ||
                "Unable to save the cover image."
            );
        }

        // The server has successfully saved the new image.
        hasSavedCoverImage = true;
        selectedCoverFile = null;
        universeCoverInput.value = "";

        // The preview URL now represents the saved image.
        revokeCoverObjectUrl(savedCoverObjectUrl);
        savedCoverObjectUrl = previewCoverObjectUrl;
        previewCoverObjectUrl = null;

        displayCoverImage(savedCoverObjectUrl);

        showCoverMessage(
            "Your Universe cover image has been saved successfully."
        );

    } catch (error) {
        console.error("Cover image upload failed:", error.message);

        showCoverMessage(
            error.message ||
            "Unable to save the cover image. Please try again.",
            true
        );

    } finally {
        isCoverImageOperationRunning = false;
        updateCoverControls();
    }
}

// Remove the currently saved cover image.
async function removeUniverseCoverImage() {
    if (!hasSavedCoverImage || isCoverImageOperationRunning) {
        return;
    }

    const confirmed = window.confirm(
        "Are you sure you want to remove this Universe cover image?"
    );

    if (!confirmed) {
        return;
    }

    isCoverImageOperationRunning = true;
    updateCoverControls();

    showCoverMessage("Removing your cover image...");

    try {
        const csrfToken = await getUniverseCsrfToken();

        const response = await fetch(
            `/api/universes/${encodeURIComponent(selectedUniverseId)}/cover-image`,
            {
                method: "DELETE",
                credentials: "same-origin",
                headers: {
                    "X-CSRF-Token": csrfToken
                }
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message ||
                "Unable to remove the cover image."
            );
        }

        hasSavedCoverImage = false;

        // Release the saved image URL.
        revokeCoverObjectUrl(savedCoverObjectUrl);
        savedCoverObjectUrl = null;

        // Also discard any unsaved preview.
        revokeCoverObjectUrl(previewCoverObjectUrl);
        previewCoverObjectUrl = null;

        selectedCoverFile = null;
        universeCoverInput.value = "";

        displayCoverImage(null);

        showCoverMessage(
            "The Universe cover image has been removed successfully."
        );

    } catch (error) {
        console.error("Cover image removal failed:", error.message);

        showCoverMessage(
            error.message ||
            "Unable to remove the cover image. Please try again.",
            true
        );

    } finally {
        isCoverImageOperationRunning = false;
        updateCoverControls();
    }
}

// Preserve the selected Universe ID in sidebar and module-grid links.
function updateUniverseModuleLinks(universeId) {
    const moduleLinks = document.querySelectorAll(
        ".universe-navigation a[href$='.html'], " +
        ".universe-module-grid a[href$='.html']"
    );

    moduleLinks.forEach(link => {
        if (link.getAttribute("href") === "chosen-universe.html") {
            link.href =
                `chosen-universe.html?id=${encodeURIComponent(universeId)}`;
            return;
        }

        const moduleUrl = new URL(
            link.getAttribute("href"),
            window.location.href
        );

        moduleUrl.searchParams.set("id", universeId);

        link.href =
            moduleUrl.pathname.split("/").pop() + moduleUrl.search;
    });
}

// Load the selected Universe from the backend.
async function loadChosenUniverse() {
    const parameters = new URLSearchParams(window.location.search);
    const universeId = parameters.get("id");

    if (!universeId) {
        showUniverseError(
            "No Universe was selected. Return to My Projects and open a project."
        );
        return;
    }

    selectedUniverseId = universeId;

    try {
        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}`,
            {
                method: "GET",
                credentials: "same-origin"
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to retrieve this Universe."
            );
        }

        if (!data.universe) {
            throw new Error(
                "The requested Universe could not be loaded."
            );
        }

        const universe = data.universe;

        // Display the saved Universe information.
        universeSidebarName.textContent = universe.title;
        universeHomeTitle.textContent = universe.title;
        universeDescription.textContent =
            universe.description || "No description has been added yet.";

        const category = universe.category || "No category";
        const status = formatUniverseStatus(universe.status);

        universeMeta.textContent = `${category} · ${status}`;

        // Preserve the selected Universe ID in sidebar and module navigation.
        updateUniverseModuleLinks(universeId);

        // Load the saved cover image after the Universe is verified.
        await loadUniverseCoverImage(universeId);

    } catch (error) {
        console.error(
            "Chosen Universe loading failed:",
            error.message
        );

        showUniverseError(
            error.message ||
            "Unable to load the selected Universe."
        );
    }
}

// Connect the cover image controls.
chooseUniverseCoverButton.addEventListener(
    "click",
    chooseCoverImage
);

universeCoverInput.addEventListener(
    "change",
    handleCoverImageSelection
);

saveUniverseCoverButton.addEventListener(
    "click",
    saveUniverseCoverImage
);

removeUniverseCoverButton.addEventListener(
    "click",
    removeUniverseCoverImage
);

// Release temporary image URLs when leaving the page.
window.addEventListener("pagehide", () => {
    revokeCoverObjectUrl(savedCoverObjectUrl);
    revokeCoverObjectUrl(previewCoverObjectUrl);

    savedCoverObjectUrl = null;
    previewCoverObjectUrl = null;
});

// Initialise the cover image controls and load the selected Universe.
updateCoverControls();
loadChosenUniverse();