
"use strict";

// Reads the Universe ID of the URLs
const parameters = new URLSearchParams(window.location.search);
const universeId = parameters.get("id");

// Defining the categories of world archive
const WORLD_ARCHIVE_CATEGORIES = [
    "Locations",
    "Factions",
    "Cultures",
    "Lore & History",
    "Objects"
];

// Restricting the image and text upload file sizes
const MAX_WORLD_ARCHIVE_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_WORLD_ARCHIVE_TEXT_SIZE = 2 * 1024 * 1024;
// Also restricting file types
const ALLOWED_WORLD_ARCHIVE_IMAGE_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/webp"
]);

const worldArchiveBaseUrl = universeId
    ? `/api/universes/${encodeURIComponent(universeId)}/world-archive`
    : null;

// Connecting the backend elements to their respective HTML fields.
const worldArchiveElements = {
    universeName: document.querySelector(".universe-name"),

    entryList: document.getElementById("archive-entry-list"),
    entryCount: document.getElementById("archive-entry-count"),
    listFooter: document.getElementById("archive-browser-footer"),

    searchInput: document.getElementById("archive-search-input"),
    categoryFilter: document.getElementById("archive-category-filter"),

    newEntryButton: document.getElementById("archive-new-entry-button"),

    editorHeader: document.getElementById("archive-editor-header"),
    editorTitle: document.getElementById("archive-editor-title"),
    editorSubtitle: document.getElementById("archive-editor-subtitle"),
    editorStatus: document.getElementById("archive-editor-status"),
    editorContent: document.getElementById("archive-editor-content"),
    emptyState: document.getElementById("archive-empty-state"),

    titleInput: document.getElementById("archive-entry-title"),
    categoryInput: document.getElementById("archive-entry-category"),
    descriptionInput: document.getElementById("archive-entry-description"),

    saveEntryButton: document.getElementById("archive-save-entry-button"),
    deleteEntryButton: document.getElementById("archive-delete-entry-button"),

    imageInput: document.getElementById("archive-image-input"),
    imagePreview: document.getElementById("archive-image-preview"),
    imagePlaceholder: document.getElementById("archive-image-placeholder"),
    chooseImageButton: document.getElementById("archive-choose-image-button"),
    saveImageButton: document.getElementById("archive-save-image-button"),
    removeImageButton: document.getElementById("archive-remove-image-button"),
    imageMessage: document.getElementById("archive-image-message"),

    importInput: document.getElementById("archive-import-input"),
    importButton: document.getElementById("archive-import-button"),

    copyTitleButton: document.getElementById("archive-copy-title-button"),
    copyDescriptionButton: document.getElementById("archive-copy-description-button")
};

// Keep the current browser and editor state in one place.
let worldArchiveEntries = [];
let selectedEntryId = null;
let isCreatingEntry = false;
let hasUnsavedChanges = false;
let isSavingEntry = false;
let isSavingImage = false;
let isRemovingImage = false;

let selectedImageFile = null;
let previewImageObjectUrl = null;
let savedImageExists = false;

// Return whether the essential World Archive HTML elements are present.
function validateWorldArchiveElements() {
    const requiredElements = [
        worldArchiveElements.entryList,
        worldArchiveElements.entryCount,
        worldArchiveElements.listFooter,
        worldArchiveElements.searchInput,
        worldArchiveElements.categoryFilter,
        worldArchiveElements.newEntryButton,
        worldArchiveElements.editorHeader,
        worldArchiveElements.editorTitle,
        worldArchiveElements.editorSubtitle,
        worldArchiveElements.editorStatus,
        worldArchiveElements.editorContent,
        worldArchiveElements.emptyState,
        worldArchiveElements.titleInput,
        worldArchiveElements.categoryInput,
        worldArchiveElements.descriptionInput,
        worldArchiveElements.saveEntryButton,
        worldArchiveElements.deleteEntryButton,
        worldArchiveElements.imageInput,
        worldArchiveElements.imagePreview,
        worldArchiveElements.imagePlaceholder,
        worldArchiveElements.chooseImageButton,
        worldArchiveElements.saveImageButton,
        worldArchiveElements.removeImageButton,
        worldArchiveElements.imageMessage,
        worldArchiveElements.importInput,
        worldArchiveElements.importButton,
        worldArchiveElements.copyTitleButton,
        worldArchiveElements.copyDescriptionButton
    ];

    return requiredElements.every(Boolean);
}

// Retrieving data from JSON and error handling
async function getWorldArchiveResponseData(response) {
    const contentType = response.headers.get("content-type") || "";

    let data;

    if (contentType.includes("application/json")) {
        data = await response.json();
    } else {
        data = await response.text();
    }

    if (!response.ok) {
        const message = typeof data === "object" && data !== null
            ? data.message
            : data;

        throw new Error(
            message || "The World Archive request could not be completed."
        );
    }

    return data;
}

// Request a CSRF token associated with the current browser session to allow data handling
// Reminder that the CSRF token is the main security measure
async function getSessionCsrfToken() {
    const response = await fetch("/api/auth/csrf-token", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
    });

    const data = await getWorldArchiveResponseData(response);

    if (!data.csrfToken) {
        throw new Error(
            "Unable to verify your session. Please try again."
        );
    }

    return data.csrfToken;
}

// Sending requests to the backend for the CRUD to work
async function sendWorldArchiveRequest(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const headers = { ...(options.headers || {}) };

    if (["POST", "PATCH", "PUT", "DELETE"].includes(method)) {
        headers["X-CSRF-Token"] = await getSessionCsrfToken();
    }

    const response = await fetch(url, {
        ...options,
        method,
        headers,
        credentials: "same-origin"
    });

    return getWorldArchiveResponseData(response);
}

// Retrieving the Universe ID that a specific World Archive belongs to.
// Plugs that Universe ID into the sidebar URLs for easy navigation
async function loadUniverseName() {
    const response = await fetch(
        `/api/universes/${encodeURIComponent(universeId)}`,
        {
            method: "GET",
            credentials: "same-origin"
        }
    );

    const data = await getWorldArchiveResponseData(response);

    if (!data.universe) {
        throw new Error("The selected Universe could not be loaded.");
    }

    if (worldArchiveElements.universeName) {
        worldArchiveElements.universeName.textContent =
            data.universe.title;
    }
}

// Preserve the selected Universe ID in the function navigation links.
function updateWorldArchiveNavigationLinks() {
    const moduleLinks = document.querySelectorAll(
        ".universe-navigation a[href$='.html']"
    );

    moduleLinks.forEach(link => {
        const moduleUrl = new URL(
            link.getAttribute("href"),
            window.location.href
        );

        moduleUrl.searchParams.set("id", universeId);

        link.href =
            moduleUrl.pathname.split("/").pop() +
            moduleUrl.search;
    });
}

// The two functions below this message is error handling
function showWorldArchiveImageMessage(message, isError = false) {
    worldArchiveElements.imageMessage.textContent = message;

    worldArchiveElements.imageMessage.classList.toggle(
        "error",
        isError
    );
}

function showWorldArchiveEditorStatus(message, isError = false) {
    worldArchiveElements.editorStatus.textContent = message;

    worldArchiveElements.editorStatus.classList.toggle(
        "error",
        isError
    );
}

// Gets rid of the temporary object URL used by an image preview.
function revokeWorldArchiveImageObjectUrl() {
    if (previewImageObjectUrl) {
        URL.revokeObjectURL(previewImageObjectUrl);
        previewImageObjectUrl = null;
    }
}

// Display an image preview using a supplied image URL.
function displayWorldArchiveImagePreview(imageUrl) {
    worldArchiveElements.imagePreview.src = imageUrl;
    worldArchiveElements.imagePreview.hidden = false;
    worldArchiveElements.imagePlaceholder.hidden = true;
}

// Clear the image preview and reset the image controls.
function clearWorldArchiveImagePreview(message = "PNG, JPG, JPEG or WebP. Maximum file size: 5 MB.") {
    revokeWorldArchiveImageObjectUrl();

    selectedImageFile = null;
    savedImageExists = false;

    worldArchiveElements.imageInput.value = "";
    worldArchiveElements.imagePreview.removeAttribute("src");

    worldArchiveElements.imagePreview.hidden = true;
    worldArchiveElements.imagePlaceholder.hidden = false;

    worldArchiveElements.saveImageButton.hidden = true;
    worldArchiveElements.saveImageButton.disabled = true;

    worldArchiveElements.removeImageButton.hidden = true;
    worldArchiveElements.removeImageButton.disabled = true;

    showWorldArchiveImageMessage(message);
}

// Display a locally selected image file in the editor.
// This is the main usage of File API for images
function createWorldArchiveImagePreview(file) {
    revokeWorldArchiveImageObjectUrl();

    previewImageObjectUrl = URL.createObjectURL(file);

    displayWorldArchiveImagePreview(previewImageObjectUrl);

    worldArchiveElements.imagePreview.onload = () => {
        showWorldArchiveImageMessage(
            `${file.name} selected. Select Save Image to upload it.`
        );
    };

    worldArchiveElements.imagePreview.onerror = () => {
        clearWorldArchiveImagePreview(
            "The selected file could not be displayed."
        );

        showWorldArchiveImageMessage(
            "The selected file could not be displayed as an image. Please choose another file.",
            true
        );
    };

    worldArchiveElements.imagePreview.src = previewImageObjectUrl;
}

// Handle image selection from the user's device.
function handleWorldArchiveImageSelection() {
    const file = worldArchiveElements.imageInput.files[0];

    if (!file) {
        return;
    }

    if (!selectedEntryId && !isCreatingEntry) {
        worldArchiveElements.imageInput.value = "";

        showWorldArchiveImageMessage(
            "Create or select an entry before choosing an image.",
            true
        );

        return;
    }

    if (!ALLOWED_WORLD_ARCHIVE_IMAGE_TYPES.has(file.type)) {
        worldArchiveElements.imageInput.value = "";

        showWorldArchiveImageMessage(
            "Unsupported image format. Please choose PNG, JPG, JPEG or WebP.",
            true
        );

        return;
    }

    if (file.size > MAX_WORLD_ARCHIVE_IMAGE_SIZE) {
        worldArchiveElements.imageInput.value = "";

        showWorldArchiveImageMessage(
            "The selected image exceeds the 5 MB file size limit.",
            true
        );

        return;
    }

    selectedImageFile = file;

    createWorldArchiveImagePreview(file);

    if (isCreatingEntry) {
        worldArchiveElements.saveImageButton.hidden = true;
        worldArchiveElements.saveImageButton.disabled = true;

        showWorldArchiveImageMessage(
            "Image selected. Save the new entry to create its record, then the image will upload automatically."
        );

        return;
    }

    worldArchiveElements.saveImageButton.hidden = false;
    worldArchiveElements.saveImageButton.disabled = false;
    worldArchiveElements.saveImageButton.textContent = "Save Image";
}

// Retrieve and display the saved image belonging to an entry.
async function loadSavedWorldArchiveImage(entryId) {
    try {
        const response = await fetch(
            `${worldArchiveBaseUrl}/${encodeURIComponent(entryId)}/image`,
            {
                method: "GET",
                credentials: "same-origin",
                cache: "no-store"
            }
        );

        if (response.status === 404) {
            savedImageExists = false;

            worldArchiveElements.removeImageButton.hidden = true;
            worldArchiveElements.removeImageButton.disabled = true;

            showWorldArchiveImageMessage(
                "No image saved. Choose an image to add one."
            );

            return;
        }

        if (!response.ok) {
            await getWorldArchiveResponseData(response);

            throw new Error(
                "The saved World Archive image could not be retrieved."
            );
        }

        const imageBlob = await response.blob();

        revokeWorldArchiveImageObjectUrl();

        previewImageObjectUrl = URL.createObjectURL(imageBlob);

        worldArchiveElements.imagePreview.onload = () => {
            showWorldArchiveImageMessage(
                "Saved World Archive image loaded."
            );
        };

        worldArchiveElements.imagePreview.src =
            previewImageObjectUrl;

        worldArchiveElements.imagePreview.hidden = false;
        worldArchiveElements.imagePlaceholder.hidden = true;

        selectedImageFile = null;
        savedImageExists = true;

        worldArchiveElements.saveImageButton.hidden = true;
        worldArchiveElements.saveImageButton.disabled = true;

        worldArchiveElements.removeImageButton.hidden = false;
        worldArchiveElements.removeImageButton.disabled = false;

    } catch (error) {
        console.error("World Archive image retrieval error:", error);

        savedImageExists = false;

        worldArchiveElements.removeImageButton.hidden = true;
        worldArchiveElements.removeImageButton.disabled = true;

        showWorldArchiveImageMessage(
            "Unable to load the saved image. You can still choose another image.",
            true
        );
    }
}

// Upload or replace the selected entry image, depending on what the user does.
async function saveWorldArchiveImage() {
    if (
        !selectedEntryId ||
        !selectedImageFile ||
        isSavingImage
    ) {
        return;
    }

    isSavingImage = true;

    worldArchiveElements.saveImageButton.disabled = true;
    worldArchiveElements.chooseImageButton.disabled = true;
    worldArchiveElements.removeImageButton.disabled = true;

    worldArchiveElements.saveImageButton.textContent = "Saving...";

    showWorldArchiveImageMessage("Uploading World Archive image...");

    try {
        const formData = new FormData();

        formData.append("image", selectedImageFile);

        await sendWorldArchiveRequest(
            `${worldArchiveBaseUrl}/${encodeURIComponent(selectedEntryId)}/image`,
            {
                method: "PUT",
                body: formData
            }
        );

        selectedImageFile = null;
        savedImageExists = true;

        worldArchiveElements.saveImageButton.hidden = true;
        worldArchiveElements.saveImageButton.disabled = true;

        worldArchiveElements.removeImageButton.hidden = false;
        worldArchiveElements.removeImageButton.disabled = false;

        worldArchiveElements.imageInput.value = "";

        showWorldArchiveImageMessage(
            "World Archive image saved successfully."
        );
        return true;

    } catch (error) {
        console.error("World Archive image upload error:", error);

        showWorldArchiveImageMessage(
            error.message || "Unable to save the image. Please try again.",
            true
        );
        worldArchiveElements.saveImageButton.hidden = false;
        worldArchiveElements.saveImageButton.disabled = false;

        return false;

    } finally {
        isSavingImage = false;

        worldArchiveElements.saveImageButton.textContent = "Save Image";
        worldArchiveElements.chooseImageButton.disabled = false;

        if (savedImageExists) {
            worldArchiveElements.removeImageButton.disabled = false;
        }
    }
}

/* Remove the currently saved image from the selected entry.
this will show the placeholder image again. */
async function removeWorldArchiveImage() {
    if (
        !selectedEntryId ||
        !savedImageExists ||
        isRemovingImage
    ) {
        return;
    }

    const confirmed = window.confirm(
        "Are you sure you want to remove this World Archive image?"
    );

    if (!confirmed) {
        return;
    }

    isRemovingImage = true;

    worldArchiveElements.removeImageButton.disabled = true;
    worldArchiveElements.saveImageButton.disabled = true;
    worldArchiveElements.chooseImageButton.disabled = true;

    showWorldArchiveImageMessage("Removing saved image...");

    try {
        await sendWorldArchiveRequest(
            `${worldArchiveBaseUrl}/${encodeURIComponent(selectedEntryId)}/image`,
            {
                method: "DELETE"
            }
        );

        savedImageExists = false;

        worldArchiveElements.removeImageButton.hidden = true;
        worldArchiveElements.removeImageButton.disabled = true;

        if (selectedImageFile) {
            showWorldArchiveImageMessage(
                "Saved image removed. Your newly selected image is still available to save."
            );
        } else {
            clearWorldArchiveImagePreview(
                "Saved image removed. Choose an image to add another."
            );
        }

    } catch (error) {
        console.error("World Archive image removal error:", error);

        showWorldArchiveImageMessage(
            error.message || "Unable to remove the image. Please try again.",
            true
        );

        worldArchiveElements.removeImageButton.disabled = false;

    } finally {
        isRemovingImage = false;

        worldArchiveElements.chooseImageButton.disabled = false;

        if (selectedImageFile) {
            worldArchiveElements.saveImageButton.disabled = false;
        }
    }
}

// When searching an entry by name, make it case-insensitive
function normaliseWorldArchiveSearchText(value) {
    return String(value ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase()
        .trim();
}

// Return the entries matching the active search and category filter.
function getFilteredWorldArchiveEntries() {
    const searchTerm = normaliseWorldArchiveSearchText(
        worldArchiveElements.searchInput.value
    );

    const selectedCategory =
        worldArchiveElements.categoryFilter.value;

    return worldArchiveEntries.filter(entry => {
        const titleMatches = normaliseWorldArchiveSearchText(
            entry.title
        ).includes(searchTerm);

        const descriptionMatches = normaliseWorldArchiveSearchText(
            entry.description
        ).includes(searchTerm);

        const categoryMatches =
            selectedCategory === "all" ||
            entry.category === selectedCategory;

        return (
            (titleMatches || descriptionMatches) &&
            categoryMatches
        );
    });
}

// Render the entry list again using the current search and category filters.
function renderWorldArchiveEntryList() {
    worldArchiveElements.entryList.replaceChildren();

    const filteredEntries = getFilteredWorldArchiveEntries();

    worldArchiveElements.entryCount.textContent =
        worldArchiveEntries.length;

    if (worldArchiveEntries.length === 0) {
        worldArchiveElements.listFooter.textContent =
            "No entries have been created yet.";

        const emptyMessage = document.createElement("p");
        emptyMessage.className = "archive-list-empty";
        emptyMessage.textContent =
            "Create a new entry to begin building your World Archive.";

        worldArchiveElements.entryList.appendChild(emptyMessage);

        return;
    }

    if (filteredEntries.length === 0) {
        const noResults = document.createElement("p");

        noResults.className = "archive-list-empty";
        noResults.textContent =
            "No entries match your search or selected category.";

        worldArchiveElements.entryList.appendChild(noResults);
    } else {
        filteredEntries.forEach(entry => {
            const entryButton = document.createElement("button");

            entryButton.type = "button";
            entryButton.className = "archive-entry";
            entryButton.dataset.entryId = entry._id;

            const title = document.createElement("span");
            title.className = "archive-entry-title";
            title.textContent = entry.title;

            const category = document.createElement("span");
            category.className = "archive-entry-category";
            category.textContent = entry.category;

            entryButton.append(title, category);

            entryButton.addEventListener("click", () => {
                if (!confirmDiscardWorldArchiveChanges()) {
                    return;
                }

                loadWorldArchiveEntry(entry._id);
            });

            worldArchiveElements.entryList.appendChild(entryButton);
        });
    }

    worldArchiveElements.listFooter.textContent =
        `Showing ${filteredEntries.length} of ${worldArchiveEntries.length} entries`;

    updateActiveWorldArchiveEntry();
}

// Highlight the selected entry in the browser list.
function updateActiveWorldArchiveEntry() {
    const entryButtons =
        worldArchiveElements.entryList.querySelectorAll(
            ".archive-entry"
        );

    entryButtons.forEach(entryButton => {
        const isActive =
            entryButton.dataset.entryId === selectedEntryId;

        entryButton.classList.toggle("active", isActive);

        if (isActive) {
            entryButton.setAttribute("aria-current", "true");
        } else {
            entryButton.removeAttribute("aria-current");
        }
    });
}

// Display an entry's last updated date for the editor header.
function formatWorldArchiveUpdatedDate(dateValue) {
    if (!dateValue) {
        return "No edit date available";
    }

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "No edit date available";
    }

    return `Last edited ${date.toLocaleDateString()}`;
}

// Display the editor and hide the empty state.
function showWorldArchiveEditor() {
    worldArchiveElements.editorHeader.hidden = false;
    worldArchiveElements.editorContent.hidden = false;
    worldArchiveElements.emptyState.hidden = true;
}

// Display an empty state when no entry is selected.
function showWorldArchiveEmptyState(message) {
    worldArchiveElements.editorHeader.hidden = true;
    worldArchiveElements.editorContent.hidden = true;

    worldArchiveElements.emptyState.textContent = message;
    worldArchiveElements.emptyState.hidden = false;
}

// Populate the editor fields using a retrieved entry.
function renderWorldArchiveEntry(entry) {
    worldArchiveElements.titleInput.value = entry.title || "";
    worldArchiveElements.categoryInput.value = entry.category || "";
    worldArchiveElements.descriptionInput.value =
        entry.description || "";

    worldArchiveElements.editorTitle.textContent =
        entry.title || "Untitled Entry";

    worldArchiveElements.editorSubtitle.textContent =
        `${entry.category} | ${formatWorldArchiveUpdatedDate(entry.updatedAt)}`;

    worldArchiveElements.saveEntryButton.hidden = false;
    worldArchiveElements.saveEntryButton.disabled = false;
    worldArchiveElements.saveEntryButton.textContent = "Save Entry";

    worldArchiveElements.deleteEntryButton.hidden = false;

    worldArchiveElements.copyTitleButton.disabled = false;
    worldArchiveElements.copyDescriptionButton.disabled = false;

    worldArchiveElements.chooseImageButton.disabled = false;

    showWorldArchiveEditor();
}

// Clear all editor fields in preparation for a new entry.
function clearWorldArchiveEditorFields() {
    worldArchiveElements.titleInput.value = "";
    worldArchiveElements.categoryInput.value = "";
    worldArchiveElements.descriptionInput.value = "";

    worldArchiveElements.titleInput.setCustomValidity("");
    worldArchiveElements.categoryInput.setCustomValidity("");

    clearWorldArchiveImagePreview(
        "Create the entry before uploading an image. You can select an image now and it will upload after the entry is created."
    );
}

// Retrieve all entries belonging to the selected Universe and display them.
async function loadWorldArchiveEntries(preferredEntryId = null) {
    try {
        showWorldArchiveEditorStatus("Loading World Archive entries...");

        const response = await fetch(worldArchiveBaseUrl, {
            method: "GET",
            credentials: "same-origin"
        });

        const data = await getWorldArchiveResponseData(response);

        if (!Array.isArray(data.worldArchiveEntries)) {
            throw new Error(
                "The World Archive API returned an unexpected entries response."
            );
        }

        worldArchiveEntries = data.worldArchiveEntries;

        worldArchiveEntries.sort((first, second) =>
            first.title.localeCompare(second.title)
        );

        renderWorldArchiveEntryList();

        if (worldArchiveEntries.length === 0) {
            selectedEntryId = null;
            isCreatingEntry = false;
            hasUnsavedChanges = false;

            clearWorldArchiveEditorFields();

            worldArchiveElements.deleteEntryButton.hidden = true;
            worldArchiveElements.saveEntryButton.textContent = "Save Entry";

            worldArchiveElements.copyTitleButton.disabled = true;
            worldArchiveElements.copyDescriptionButton.disabled = true;

            showWorldArchiveEmptyState(
                "Your World Archive is empty. Create an entry to get started."
            );

            showWorldArchiveEditorStatus(
                "No World Archive entries found."
            );

            return;
        }

        const entryToSelect = worldArchiveEntries.find(
            entry => entry._id === preferredEntryId
        ) || worldArchiveEntries[0];

        await loadWorldArchiveEntry(entryToSelect._id);

    } catch (error) {
        console.error("World Archive loading error:", error);

        showWorldArchiveEmptyState(
            "Unable to load the World Archive. Please refresh the page or try again."
        );

        showWorldArchiveEditorStatus(
            error.message || "Unable to load World Archive entries.",
            true
        );
    }
}

// Retrieve one entry and display it in the editor, this happens when a user clicks an entry in the left panel.
async function loadWorldArchiveEntry(entryId) {
    try {
        clearWorldArchiveImagePreview();

        showWorldArchiveEditorStatus(
            "Loading World Archive entry..."
        );

        const response = await fetch(
            `${worldArchiveBaseUrl}/${encodeURIComponent(entryId)}`,
            {
                method: "GET",
                credentials: "same-origin"
            }
        );

        const data = await getWorldArchiveResponseData(response);

        if (!data.worldArchiveEntry || !data.worldArchiveEntry._id) {
            throw new Error(
                "World Archive entry details could not be retrieved."
            );
        }

        const entry = data.worldArchiveEntry;

        selectedEntryId = entry._id;
        isCreatingEntry = false;
        hasUnsavedChanges = false;

        selectedImageFile = null;

        renderWorldArchiveEntry(entry);
        updateActiveWorldArchiveEntry();

        await loadSavedWorldArchiveImage(entry._id);

        showWorldArchiveEditorStatus(
            "World Archive entry loaded."
        );

    } catch (error) {
        console.error("World Archive entry retrieval error:", error);

        showWorldArchiveEditorStatus(
            error.message || "Unable to load this entry.",
            true
        );
    }
}

// Begin creating a new entry without saving it immediately.
function beginWorldArchiveEntryCreation() {
    if (!confirmDiscardWorldArchiveChanges()) {
        return;
    }

    selectedEntryId = null;
    isCreatingEntry = true;
    hasUnsavedChanges = false;

    clearWorldArchiveEditorFields();
    updateActiveWorldArchiveEntry();

    worldArchiveElements.editorTitle.textContent = "New Entry";

    worldArchiveElements.editorSubtitle.textContent =
        `Create an entry in ${worldArchiveElements.universeName?.textContent || "this Universe"}.`;

    worldArchiveElements.saveEntryButton.hidden = false;
    worldArchiveElements.saveEntryButton.disabled = false;
    worldArchiveElements.saveEntryButton.textContent = "Create Entry";

    worldArchiveElements.deleteEntryButton.hidden = true;

    worldArchiveElements.copyTitleButton.disabled = true;
    worldArchiveElements.copyDescriptionButton.disabled = true;

    worldArchiveElements.chooseImageButton.disabled = false;
    worldArchiveElements.saveImageButton.hidden = true;
    worldArchiveElements.saveImageButton.disabled = true;

    showWorldArchiveEditor();

    showWorldArchiveEditorStatus(
        "Complete the entry details, then select Create Entry to save."
    );

    worldArchiveElements.titleInput.focus();
}

// Warn the user before discarding unsaved entry or image changes.
function confirmDiscardWorldArchiveChanges() {
    if (isCreatingEntry && selectedImageFile) {
        return window.confirm(
            "Discard this unfinished entry and its selected image? Neither has been saved."
        );
    }

    if (isCreatingEntry) {
        return window.confirm(
            "Discard this unfinished World Archive entry? Any details entered will be lost."
        );
    }

    if (hasUnsavedChanges && selectedImageFile) {
        return window.confirm(
            "Discard your unsaved entry changes and selected image? The image has not been uploaded."
        );
    }

    if (hasUnsavedChanges) {
        return window.confirm(
            "Discard your unsaved changes to this World Archive entry?"
        );
    }

    if (selectedImageFile) {
        return window.confirm(
            "Discard the selected image preview? The image has not been uploaded."
        );
    }

    return true;
}

// Read the current editor fields into a World Archive entry payload.
function buildWorldArchiveEntryPayload() {
    return {
        title: worldArchiveElements.titleInput.value.trim(),
        category: worldArchiveElements.categoryInput.value,
        description: worldArchiveElements.descriptionInput.value.trim()
    };
}

// Validate the required World Archive entry fields.
function validateWorldArchiveEntryPayload(payload) {
    const titleInput = worldArchiveElements.titleInput;
    const categoryInput = worldArchiveElements.categoryInput;

    titleInput.setCustomValidity("");
    categoryInput.setCustomValidity("");

    if (!payload.title) {
        titleInput.setCustomValidity(
            "Please enter a title for this entry."
        );

        titleInput.reportValidity();
        titleInput.setCustomValidity("");

        return false;
    }

    if (!WORLD_ARCHIVE_CATEGORIES.includes(payload.category)) {
        categoryInput.setCustomValidity(
            "Please select one of the five World Archive categories."
        );

        categoryInput.reportValidity();
        categoryInput.setCustomValidity("");

        return false;
    }

    return true;
}

// Create a new entry and upload a selected image afterwards if present.
async function createWorldArchiveEntry() {
    if (!isCreatingEntry || isSavingEntry) {
        return;
    }

    const payload = buildWorldArchiveEntryPayload();

    if (!validateWorldArchiveEntryPayload(payload)) {
        return;
    }

    isSavingEntry = true;

    worldArchiveElements.saveEntryButton.disabled = true;
    worldArchiveElements.newEntryButton.disabled = true;

    worldArchiveElements.saveEntryButton.textContent = "Creating...";

    showWorldArchiveEditorStatus("Creating World Archive entry...");

    try {
        const data = await sendWorldArchiveRequest(
            worldArchiveBaseUrl,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        if (!data.worldArchiveEntry || !data.worldArchiveEntry._id) {
            throw new Error(
                "The entry was created, but its details could not be retrieved."
            );
        }

        const createdEntryId = data.worldArchiveEntry._id;

        isCreatingEntry = false;
        hasUnsavedChanges = false;

        selectedEntryId = createdEntryId;

        showWorldArchiveEditorStatus(
            "Entry created successfully."
        );

        let imageSaved = true;

        if (selectedImageFile) {
            imageSaved = await saveWorldArchiveImage();
        }

        if (!imageSaved) {
            worldArchiveEntries.push(data.worldArchiveEntry);

            worldArchiveEntries.sort((first, second) =>
                first.title.localeCompare(second.title)
            );

            renderWorldArchiveEntryList();
            renderWorldArchiveEntry(data.worldArchiveEntry);
            updateActiveWorldArchiveEntry();

            showWorldArchiveEditorStatus(
                "Entry created successfully, but its image could not be uploaded. Your selected image is still available. Select Save Image to retry.",
                true
            );

            return;
        }

        await loadWorldArchiveEntries(createdEntryId);

        showWorldArchiveEditorStatus(
            "World Archive entry created successfully."
        );

    } catch (error) {
        console.error("World Archive creation error:", error);

        showWorldArchiveEditorStatus(
            error.message || "Unable to create the entry. Please try again.",
            true
        );

        worldArchiveElements.saveEntryButton.disabled = false;

    } finally {
        isSavingEntry = false;

        worldArchiveElements.newEntryButton.disabled = false;

        if (isCreatingEntry) {
            worldArchiveElements.saveEntryButton.textContent =
                "Create Entry";
        }
    }
}

// Save changes to the currently selected World Archive entry.
async function updateWorldArchiveEntry() {
    if (!selectedEntryId || isCreatingEntry || isSavingEntry) {
        return;
    }

    const payload = buildWorldArchiveEntryPayload();

    if (!validateWorldArchiveEntryPayload(payload)) {
        return;
    }

    isSavingEntry = true;

    worldArchiveElements.saveEntryButton.disabled = true;
    worldArchiveElements.saveEntryButton.textContent = "Saving...";

    showWorldArchiveEditorStatus("Saving entry changes...");

    try {
        const data = await sendWorldArchiveRequest(
            `${worldArchiveBaseUrl}/${encodeURIComponent(selectedEntryId)}`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        if (!data.worldArchiveEntry || !data.worldArchiveEntry._id) {
            throw new Error(
                "The entry was updated, but its details could not be retrieved."
            );
        }

        hasUnsavedChanges = false;

        worldArchiveEntries = worldArchiveEntries.map(entry =>
            entry._id === data.worldArchiveEntry._id
                ? data.worldArchiveEntry
                : entry
        );

        worldArchiveEntries.sort((first, second) =>
            first.title.localeCompare(second.title)
        );

        renderWorldArchiveEntryList();
        renderWorldArchiveEntry(data.worldArchiveEntry);
        updateActiveWorldArchiveEntry();

        showWorldArchiveEditorStatus(
            "World Archive entry saved successfully."
        );

    } catch (error) {
        console.error("World Archive update error:", error);

        hasUnsavedChanges = true;

        showWorldArchiveEditorStatus(
            error.message || "Unable to save changes. Your edits are still here; please try again.",
            true
        );

    } finally {
        isSavingEntry = false;

        worldArchiveElements.saveEntryButton.disabled = false;
        worldArchiveElements.saveEntryButton.textContent = "Save Entry";
    }
}

// Delete the currently selected World Archive entry.
async function deleteWorldArchiveEntry() {
    if (
        !selectedEntryId ||
        isCreatingEntry ||
        isSavingEntry
    ) {
        return;
    }

    const entry = worldArchiveEntries.find(
        item => item._id === selectedEntryId
    );

    if (!entry) {
        showWorldArchiveEditorStatus(
            "The selected entry could not be found.",
            true
        );

        return;
    }

    const confirmed = window.confirm(
        `Are you sure you want to delete "${entry.title}"? This action cannot be undone.`
    );

    if (!confirmed) {
        return;
    }

    const entryIdToDelete = selectedEntryId;

    worldArchiveElements.deleteEntryButton.disabled = true;
    worldArchiveElements.saveEntryButton.disabled = true;
    worldArchiveElements.newEntryButton.disabled = true;

    showWorldArchiveEditorStatus("Deleting World Archive entry...");

    try {
        await sendWorldArchiveRequest(
            `${worldArchiveBaseUrl}/${encodeURIComponent(entryIdToDelete)}`,
            {
                method: "DELETE"
            }
        );

        selectedEntryId = null;
        isCreatingEntry = false;
        hasUnsavedChanges = false;

        clearWorldArchiveImagePreview();

        showWorldArchiveEditorStatus(
            "World Archive entry deleted successfully."
        );

        await loadWorldArchiveEntries();

        if (worldArchiveEntries.length === 0) {
            showWorldArchiveEditorStatus(
                "World Archive entry deleted successfully."
            );
        }

    } catch (error) {
        console.error("World Archive deletion error:", error);

        showWorldArchiveEditorStatus(
            error.message || "Unable to delete this entry. Please try again.",
            true
        );

    } finally {
        worldArchiveElements.deleteEntryButton.disabled = false;
        worldArchiveElements.saveEntryButton.disabled = false;
        worldArchiveElements.newEntryButton.disabled = false;
    }
}

// Use the Save Entry button for either creation or updating.
function handleWorldArchiveSaveAction() {
    if (isCreatingEntry) {
        createWorldArchiveEntry();
    } else {
        updateWorldArchiveEntry();
    }
}

// Track changes to the title, category, and description fields.
function initialiseWorldArchiveChangeTracking() {
    const editableFields = [
        worldArchiveElements.titleInput,
        worldArchiveElements.categoryInput,
        worldArchiveElements.descriptionInput
    ];

    editableFields.forEach(element => {
        element.addEventListener("input", () => {
            if (!isCreatingEntry && selectedEntryId) {
                hasUnsavedChanges = true;

                showWorldArchiveEditorStatus(
                    "Unsaved changes."
                );
            }

            if (isCreatingEntry) {
                hasUnsavedChanges = true;
            }
        });

        element.addEventListener("change", () => {
            if (!isCreatingEntry && selectedEntryId) {
                hasUnsavedChanges = true;

                showWorldArchiveEditorStatus(
                    "Unsaved changes."
                );
            }

            if (isCreatingEntry) {
                hasUnsavedChanges = true;
            }
        });
    });
}

// Connect the image controls to the browser File API and image endpoints.
function initialiseWorldArchiveImageControls() {
    worldArchiveElements.chooseImageButton.addEventListener(
        "click",
        () => {
            worldArchiveElements.imageInput.click();
        }
    );

    worldArchiveElements.imageInput.addEventListener(
        "change",
        handleWorldArchiveImageSelection
    );

    worldArchiveElements.saveImageButton.addEventListener(
        "click",
        saveWorldArchiveImage
    );

    worldArchiveElements.removeImageButton.addEventListener(
        "click",
        removeWorldArchiveImage
    );
}

// Import a plain-text (.txt) file into the description field.
// NO EXPORTING INVOLVED
async function importWorldArchiveTextFile() {
    const file = worldArchiveElements.importInput.files[0];

    if (!file) {
        return;
    }

    if (!file.name.toLocaleLowerCase().endsWith(".txt")) {
        showWorldArchiveEditorStatus(
            "Please select a plain-text .txt file.",
            true
        );

        worldArchiveElements.importInput.value = "";

        return;
    }

    if (file.size > MAX_WORLD_ARCHIVE_TEXT_SIZE) {
        showWorldArchiveEditorStatus(
            "The selected text file exceeds the 2 MB file size limit.",
            true
        );

        worldArchiveElements.importInput.value = "";

        return;
    }

    try {
        const importedText = await file.text();

        worldArchiveElements.descriptionInput.value =
            importedText;

        hasUnsavedChanges = true;

        showWorldArchiveEditorStatus(
            `${file.name} imported into the description. Save the entry to keep these changes.`
        );

    } catch (error) {
        console.error("World Archive text import error:", error);

        showWorldArchiveEditorStatus(
            "Unable to read the selected text file.",
            true
        );

    } finally {
        worldArchiveElements.importInput.value = "";
    }
}

/* Open the plain-text file picker, automatically shows in the user device
file explorer that only plain-text files can be chosen. */
function openWorldArchiveTextImport() {
    worldArchiveElements.importInput.click();
}

// Copy the current entry title to the clipboard, otherwise known as Clipboard API
async function copyWorldArchiveTitle() {
    const title = worldArchiveElements.titleInput.value.trim();

    if (!title) {
        showWorldArchiveEditorStatus(
            "There is no entry title to copy.",
            true
        );

        return;
    }

    try {
        await navigator.clipboard.writeText(title);

        showWorldArchiveEditorStatus(
            "Entry title copied successfully."
        );

    } catch (error) {
        console.error("World Archive title clipboard error:", error);

        showWorldArchiveEditorStatus(
            "Unable to copy the title. Check your browser's clipboard permissions.",
            true
        );
    }
}

// Copy the current entry description to the clipboard.
async function copyWorldArchiveDescription() {
    const description =
        worldArchiveElements.descriptionInput.value.trim();

    if (!description) {
        showWorldArchiveEditorStatus(
            "There is no description to copy.",
            true
        );

        return;
    }

    try {
        await navigator.clipboard.writeText(description);

        showWorldArchiveEditorStatus(
            "Entry description copied successfully."
        );

    } catch (error) {
        console.error(
            "World Archive description clipboard error:",
            error
        );

        showWorldArchiveEditorStatus(
            "Unable to copy the description. Check your browser's clipboard permissions.",
            true
        );
    }
}

// Connect the search input and category filter to the entry list.
function initialiseWorldArchiveFilters() {
    worldArchiveElements.searchInput.addEventListener(
        "input",
        renderWorldArchiveEntryList
    );

    worldArchiveElements.categoryFilter.addEventListener(
        "change",
        renderWorldArchiveEntryList
    );
}

// Connect all World Archive buttons and utility controls.
function initialiseWorldArchiveEventListeners() {
    worldArchiveElements.newEntryButton.addEventListener(
        "click",
        beginWorldArchiveEntryCreation
    );

    worldArchiveElements.saveEntryButton.addEventListener(
        "click",
        handleWorldArchiveSaveAction
    );

    worldArchiveElements.deleteEntryButton.addEventListener(
        "click",
        deleteWorldArchiveEntry
    );

    worldArchiveElements.importButton.addEventListener(
        "click",
        openWorldArchiveTextImport
    );

    worldArchiveElements.importInput.addEventListener(
        "change",
        importWorldArchiveTextFile
    );

    worldArchiveElements.copyTitleButton.addEventListener(
        "click",
        copyWorldArchiveTitle
    );

    worldArchiveElements.copyDescriptionButton.addEventListener(
        "click",
        copyWorldArchiveDescription
    );
}

// Warn before the user leaves the page with unsaved changes.
function initialiseWorldArchiveNavigationWarning() {
    window.addEventListener("beforeunload", event => {
        if (
            hasUnsavedChanges ||
            selectedImageFile ||
            isCreatingEntry
        ) {
            event.preventDefault();
            event.returnValue = "";
        }
    });
}

// Load the World Archive page and its initial data.
async function initialiseWorldArchive() {
    if (!universeId) {
        showWorldArchiveEditorStatus(
            "No Universe was selected. Return to your projects and open a Universe first.",
            true
        );

        showWorldArchiveEmptyState(
            "A Universe must be selected before opening the World Archive."
        );

        return;
    }

    if (!validateWorldArchiveElements()) {
        console.error(
            "World Archive initialisation failed. One or more required HTML elements are missing. Update world-archive.html to include the expected element IDs."
        );

        return;
    }

    updateWorldArchiveNavigationLinks();

    initialiseWorldArchiveFilters();
    initialiseWorldArchiveImageControls();
    initialiseWorldArchiveEventListeners();
    initialiseWorldArchiveChangeTracking();
    initialiseWorldArchiveNavigationWarning();

    worldArchiveElements.deleteEntryButton.hidden = true;

    worldArchiveElements.saveEntryButton.disabled = true;
    worldArchiveElements.copyTitleButton.disabled = true;
    worldArchiveElements.copyDescriptionButton.disabled = true;

    worldArchiveElements.saveImageButton.hidden = true;
    worldArchiveElements.saveImageButton.disabled = true;

    worldArchiveElements.removeImageButton.hidden = true;
    worldArchiveElements.removeImageButton.disabled = true;

    try {
        await loadUniverseName();
        await loadWorldArchiveEntries();

    } catch (error) {
        console.error("World Archive initialisation error:", error);

        showWorldArchiveEditorStatus(
            error.message || "Unable to initialise the World Archive.",
            true
        );

        showWorldArchiveEmptyState(
            "The World Archive could not be loaded. Please refresh the page and try again."
        );
    }
}

// Start the World Archive when the document has finished loading.
document.addEventListener("DOMContentLoaded", initialiseWorldArchive);