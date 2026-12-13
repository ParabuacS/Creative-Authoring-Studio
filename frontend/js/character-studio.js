/* This file uses two different CRUD workflows, one for character data,
and the other is for character portraits/images submitted through File API */

const parameters = new URLSearchParams(window.location.search);
const universeId = parameters.get("id");

/* These constants are used for dynamic data loading to pass to the HTML file
and showcase the data in the web page, styled by CSS */
const characterList = document.getElementById("character-list");
const characterCount = document.getElementById("character-count");
const characterListFooter = document.getElementById("character-list-footer");
const characterSearchInput = document.getElementById("character-search-input");
const characterRoleFilter = document.getElementById("character-role-filter");
const newCharacterButton = document.getElementById("new-character-button");
const createCharacterButton = document.getElementById("create-character-button");
/* Makes sure the character data is called into a specific universe */
const universeName = document.querySelector(".universe-name");

const editorHeader = document.getElementById("character-editor-header");
const editorStatus = document.getElementById("character-profile-status");
const editorTabs = document.getElementById("character-editor-tabs");
const editorContent = document.querySelector(".character-tab-content");
const emptyState = document.getElementById("character-empty-state");

const editorTitle = document.getElementById("character-editor-title");
const editorSubtitle = document.getElementById("character-editor-subtitle");
const saveStatus = document.getElementById("character-save-status");
/* Used for a progress bar on character sheets */
const completionValue = document.getElementById("profile-completion-value");
const completionProgress = document.getElementById("profile-completion-progress");

/* Character image selection */
const characterPortraitInput = document.getElementById("character-portrait-input");
const characterPortraitPreview = document.getElementById("character-portrait-preview");
const characterPortraitPlaceholder = document.getElementById("character-portrait-placeholder");
const chooseCharacterPortraitButton = document.getElementById("choose-character-portrait-button");
const saveCharacterPortraitButton = document.getElementById("save-character-portrait-button");
const removeCharacterPortraitButton = document.getElementById("remove-character-portrait-button");
const characterPortraitMessage = document.getElementById("character-portrait-message");
/* Used to integrate Clipboard API, it allows direct copy pasting
of descriptions and character information without having to use Select All */
const copyCharacterProfileButton = document.getElementById("copy-character-profile-button");
const copyCharacterDescriptionButton = document.getElementById("copy-character-description-button");

/* Makes sure the files are PNG, JPG, or WEBP only, 5MB total size per file */
const MAX_CHARACTER_PORTRAIT_SIZE = 5 * 1024 * 1024;
const ALLOWED_CHARACTER_PORTRAIT_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/webp"
]);

let selectedCharacterPortraitFile = null;
let previewCharacterPortraitObjectUrl = null;
let savedCharacterPortraitExists = false;

// Reuse the existing Delete Character button in the editor header
const deleteCharacterButton = editorHeader.querySelector(".secondary-button");

let characters = [];
let selectedCharacterId = null;
let isCreatingCharacter = false;
let hasUnsavedChanges = false;

// Text fields for character information, these are the data points MongoDB will use
const characterFields = {
    name: "character-full-name",
    age: "character-age",
    pronouns: "character-pronouns",
    storyRole: "character-story-role",
    occupation: "character-occupation",
    affiliations: "character-affiliations",
    appearance: "character-appearance",
    description: "character-description",
    personality: "character-personality",
    strengths: "character-strengths",
    weaknesses: "character-weaknesses",
    motivations: "character-motivations",
    personalityTags: "character-personality-tags",
    backstory: "character-backstory",
    importantHistory: "character-important-history",
    additionalBackground: "character-additional-background",
    notes: "character-notes"
};

const profileFieldsToCheck = Object.keys(characterFields);


// Display feedback beneath the portrait controls
function showCharacterPortraitMessage(message, isError = false) {
    characterPortraitMessage.textContent = message;
    characterPortraitMessage.classList.toggle("error", isError);
}


// Revoke a temporary portrait preview URL when it is no longer needed
function revokeCharacterPortraitObjectUrl() {
    if (previewCharacterPortraitObjectUrl) {
        URL.revokeObjectURL(previewCharacterPortraitObjectUrl);
        previewCharacterPortraitObjectUrl = null;
    }
}

// Clear the current portrait preview and reset the portrait controls
function clearCharacterPortraitPreview(message = "PNG, JPG, JPEG or WebP. Maximum file size: 5 MB.") {
    revokeCharacterPortraitObjectUrl();

    selectedCharacterPortraitFile = null;
    savedCharacterPortraitExists = false;

    characterPortraitInput.value = "";
    characterPortraitPreview.removeAttribute("src");
    characterPortraitPreview.hidden = true;
    characterPortraitPlaceholder.hidden = false;

    saveCharacterPortraitButton.hidden = true;
    saveCharacterPortraitButton.disabled = true;

    removeCharacterPortraitButton.hidden = true;
    removeCharacterPortraitButton.disabled = true;

    showCharacterPortraitMessage(message);
}

// Handle a file selected from the user's device
function handleCharacterPortraitSelection() {
    const file = characterPortraitInput.files[0];

    if (!file) {
        return;
    }

    if (!selectedCharacterId || isCreatingCharacter) {
        characterPortraitInput.value = "";

        showCharacterPortraitMessage(
            "Create the Character before selecting a portrait.",
            true
        );

        return;
    }

    if (!ALLOWED_CHARACTER_PORTRAIT_TYPES.has(file.type)) {
        characterPortraitInput.value = "";

        showCharacterPortraitMessage(
            "Unsupported image format. Please choose a PNG, JPG, JPEG or WebP image.",
            true
        );

        return;
    }

    if (file.size > MAX_CHARACTER_PORTRAIT_SIZE) {
        characterPortraitInput.value = "";

        showCharacterPortraitMessage(
            "The selected image exceeds the 5 MB file size limit.",
            true
        );

        return;
    }

    revokeCharacterPortraitObjectUrl();

    selectedCharacterPortraitFile = file;
    previewCharacterPortraitObjectUrl = URL.createObjectURL(file);

    characterPortraitPreview.onload = () => {
        showCharacterPortraitMessage(
            `${file.name} selected. Select Save Portrait to upload and save this image.`
        );
    };

    characterPortraitPreview.onerror = () => {
        clearCharacterPortraitPreview(
            "The selected file could not be displayed as an image."
        );

        showCharacterPortraitMessage(
            "The selected file could not be displayed as an image. Please choose another file.",
            true
        );
    };

    characterPortraitPreview.src = previewCharacterPortraitObjectUrl;
    characterPortraitPreview.hidden = false;
    characterPortraitPlaceholder.hidden = true;

    saveCharacterPortraitButton.hidden = false;
    saveCharacterPortraitButton.disabled = false;

    saveCharacterPortraitButton.textContent = "Save Portrait";

    showCharacterPortraitMessage("Loading image preview...");
}

// Retrieve and display a Character's saved portrait from the backend
async function loadSavedCharacterPortrait(characterId) {
    try {
        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}/characters/${encodeURIComponent(characterId)}/profile-image`,
            {
                method: "GET",
                credentials: "same-origin",
                cache: "no-store"
            }
        );

        if (response.status === 404) {
            savedCharacterPortraitExists = false;

            removeCharacterPortraitButton.hidden = true;
            removeCharacterPortraitButton.disabled = true;

            showCharacterPortraitMessage(
                "No portrait saved. Choose an image to add one."
            );

            return;
        }

        if (!response.ok) {
            await getResponseData(response);
            throw new Error("The saved Character portrait could not be retrieved.");
        }

        const imageBlob = await response.blob();

        revokeCharacterPortraitObjectUrl();

        previewCharacterPortraitObjectUrl = URL.createObjectURL(imageBlob);

        characterPortraitPreview.src = previewCharacterPortraitObjectUrl;
        characterPortraitPreview.hidden = false;
        characterPortraitPlaceholder.hidden = true;

        selectedCharacterPortraitFile = null;
        savedCharacterPortraitExists = true;

        saveCharacterPortraitButton.hidden = true;
        saveCharacterPortraitButton.disabled = true;

        removeCharacterPortraitButton.hidden = false;
        removeCharacterPortraitButton.disabled = false;

        showCharacterPortraitMessage("Saved Character portrait loaded.");

    } catch (error) {
        console.error("Character portrait retrieval error:", error);

        savedCharacterPortraitExists = false;

        removeCharacterPortraitButton.hidden = true;
        removeCharacterPortraitButton.disabled = true;

        showCharacterPortraitMessage(
            "Unable to load the saved portrait. You can still choose another image.",
            true
        );
    }
}

// Upload and save the selected Character portrait
async function saveCharacterPortrait() {
    if (
        !selectedCharacterId ||
        !selectedCharacterPortraitFile ||
        saveCharacterPortraitButton.disabled
    ) {
        return;
    }

    saveCharacterPortraitButton.disabled = true;
    chooseCharacterPortraitButton.disabled = true;

    saveCharacterPortraitButton.textContent = "Saving...";
    showCharacterPortraitMessage("Uploading Character portrait...");

    try {
        const csrfToken = await getSessionCsrfToken();

        const formData = new FormData();

        formData.append(
            "profileImage",
            selectedCharacterPortraitFile
        );

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}/characters/${encodeURIComponent(selectedCharacterId)}/profile-image`,
            {
                method: "PUT",
                credentials: "same-origin",
                headers: {
                    "X-CSRF-Token": csrfToken
                },
                body: formData
            }
        );

        const data = await getResponseData(response);

        if (data.status !== "success") {
            throw new Error(
                data.message || "The Character portrait could not be saved."
            );
        }

        selectedCharacterPortraitFile = null;
        savedCharacterPortraitExists = true;

        saveCharacterPortraitButton.hidden = true;
        saveCharacterPortraitButton.disabled = true;

        removeCharacterPortraitButton.hidden = false;
        removeCharacterPortraitButton.disabled = false;

        showCharacterPortraitMessage(
            "Character portrait saved successfully."
        );

    } catch (error) {
        console.error("Character portrait upload error:", error);

        showCharacterPortraitMessage(
            error.message || "Unable to save the Character portrait. Please try again.",
            true
        );

        saveCharacterPortraitButton.disabled = false;

    } finally {
        saveCharacterPortraitButton.textContent = "Save Portrait";
        chooseCharacterPortraitButton.disabled = false;
    }
}

// Remove the currently saved Character portrait
async function removeCharacterPortrait() {
    if (!selectedCharacterId || !savedCharacterPortraitExists) {
        return;
    }

    const confirmed = window.confirm(
        "Are you sure you want to remove this Character's saved portrait?"
    );

    if (!confirmed) {
        return;
    }

    removeCharacterPortraitButton.disabled = true;
    saveCharacterPortraitButton.disabled = true;
    chooseCharacterPortraitButton.disabled = true;

    showCharacterPortraitMessage("Removing saved portrait...");

    try {
        const csrfToken = await getSessionCsrfToken();

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}/characters/${encodeURIComponent(selectedCharacterId)}/profile-image`,
            {
                method: "DELETE",
                credentials: "same-origin",
                headers: {
                    "X-CSRF-Token": csrfToken
                }
            }
        );

        const data = await getResponseData(response);

        if (data.status !== "success") {
            throw new Error(
                data.message || "The Character portrait could not be removed."
            );
        }

        savedCharacterPortraitExists = false;

        removeCharacterPortraitButton.hidden = true;
        removeCharacterPortraitButton.disabled = true;

        if (selectedCharacterPortraitFile) {
            // Keep a newly selected preview if one is waiting to be saved
            showCharacterPortraitMessage(
                "Saved portrait removed. Your selected image is still available to save."
            );
        } else {
            clearCharacterPortraitPreview(
                "Saved portrait removed. Choose an image to add another."
            );
        }

    } catch (error) {
        console.error("Character portrait removal error:", error);

        showCharacterPortraitMessage(
            error.message || "Unable to remove the Character portrait. Please try again.",
            true
        );

        removeCharacterPortraitButton.disabled = false;

        if (selectedCharacterPortraitFile) {
            saveCharacterPortraitButton.disabled = false;
        }

    } finally {
        chooseCharacterPortraitButton.disabled = false;
    }
}

// Retrieve JSON from an API response
async function getResponseData(response) {
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "The request could not be completed.");
    }

    return data;
}


// Preserve the selected Universe ID in the Character Studio sidebar links
function updateCharacterStudioNavigationLinks() {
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
            moduleUrl.pathname.split("/").pop() + moduleUrl.search;
    });
}


// Display the selected Universe's name
async function loadUniverseName() {
    const response = await fetch(
        `/api/universes/${encodeURIComponent(universeId)}`,
        {
            method: "GET",
            credentials: "same-origin"
        }
    );

    const data = await getResponseData(response);

    if (!data.universe) {
        throw new Error("The selected Universe could not be loaded.");
    }

    universeName.textContent = data.universe.title;
}


// Retrieve all Characters belonging to the selected Universe
async function loadCharacters(preferredCharacterId = null) {
    const response = await fetch(
        `/api/universes/${encodeURIComponent(universeId)}/characters`,
        {
            method: "GET",
            credentials: "same-origin"
        }
    );

    const data = await getResponseData(response);

    characters = data.characters || [];
    characterCount.textContent = characters.length;

    renderCharacterList();

    if (characters.length === 0) {
        clearCharacterPortraitPreview(
            "Create a Character before adding a portrait."
        );

        chooseCharacterPortraitButton.disabled = true;
        selectedCharacterId = null;
        createCharacterButton.hidden = true;
        deleteCharacterButton.hidden = true;

        showEmptyState(
            "No characters have been created in this Universe yet."
        );
        return;
    }

    const characterToSelect = characters.find(
        character => character._id === preferredCharacterId
    ) || characters[0];

    await loadCharacterProfile(characterToSelect._id);
}


// Normalise names for case-insensitive and accent-insensitive searching
function normaliseSearchText(value) {
    return String(value ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase()
        .trim();
}


// Return Characters matching both active list filters
function getFilteredCharacters() {
    const searchTerm = normaliseSearchText(characterSearchInput.value);
    const selectedRole = normaliseSearchText(characterRoleFilter.value);

    return characters.filter(character => {
        const nameMatches = normaliseSearchText(character.name)
            .includes(searchTerm);

        const roleMatches = selectedRole === "all" ||
            normaliseSearchText(character.storyRole) === selectedRole;

        return nameMatches && roleMatches;
    });
}


// Generate the Character list from the API response and active filters
function renderCharacterList() {
    characterList.replaceChildren();

    if (characters.length === 0) {
        characterListFooter.textContent = "No characters to display.";
        return;
    }

    const filteredCharacters = getFilteredCharacters();

    if (filteredCharacters.length === 0) {
        const noResults = document.createElement("p");
        noResults.className = "character-list-empty";
        noResults.textContent =
            "No characters match your search or selected role.";

        characterList.appendChild(noResults);
    } else {
        filteredCharacters.forEach(character => {
            const entry = document.createElement("button");
            entry.type = "button";
            entry.className = "character-list-entry";
            entry.dataset.characterId = character._id;

            const name = document.createElement("span");
            name.className = "character-entry-name";
            name.textContent = character.name;

            const description = document.createElement("span");
            description.className = "character-entry-description";

            const occupation = character.occupation || "No occupation added";
            description.textContent =
                `${character.storyRole} | ${occupation}`;

            entry.append(name, description);

            entry.addEventListener("click", () => {
                if (!confirmDiscardPendingChanges()) {
                    return;
                }

                loadCharacterProfile(character._id);
            });

            characterList.appendChild(entry);
        });
    }

    characterListFooter.textContent =
        `Showing ${filteredCharacters.length} of ${characters.length} characters`;

    updateActiveCharacterEntry();
}


// Connect the search and role controls to the same in-memory filtering function
function initialiseCharacterFilters() {
    characterSearchInput.addEventListener("input", renderCharacterList);
    characterRoleFilter.addEventListener("change", renderCharacterList);
}


// Retrieve one Character and display its profile
async function loadCharacterProfile(characterId) {
    try {
        clearCharacterPortraitPreview();
        saveStatus.textContent = "Loading character details...";

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}/characters/${encodeURIComponent(characterId)}`,
            {
                method: "GET",
                credentials: "same-origin"
            }
        );

        const data = await getResponseData(response);

        if (!data.character) {
            throw new Error("Character details could not be retrieved.");
        }

        const character = data.character;

        isCreatingCharacter = false;
        hasUnsavedChanges = false;
        selectedCharacterId = character._id;

        copyCharacterProfileButton.hidden = false;
        copyCharacterProfileButton.disabled = false;
        copyCharacterDescriptionButton.disabled = false;
        createCharacterButton.hidden = false;
        createCharacterButton.disabled = false;
        createCharacterButton.textContent = "Save Changes";
        deleteCharacterButton.hidden = false;
        deleteCharacterButton.disabled = false;

        renderCharacterProfile(character);
        updateActiveCharacterEntry();
        showEditor();

        chooseCharacterPortraitButton.disabled = false;

        await loadSavedCharacterPortrait(character._id);

        saveStatus.textContent = "Character details loaded.";

    } catch (error) {
        console.error("Character profile error:", error);
        saveStatus.textContent = error.message;
    }
}


// Populate the existing editor fields with existing character data of the user request
function renderCharacterProfile(character) {
    Object.entries(characterFields).forEach(([field, elementId]) => {
        const element = document.getElementById(elementId);

        if (!element) {
            return;
        }

        let value = character[field];

        if (field === "affiliations") {
            value = Array.isArray(value) ? value.join("\n") : "";
        }

        if (field === "personalityTags") {
            value = Array.isArray(value) ? value.join(", ") : "";
        }

        if (field === "age") {
            value = value ?? "";
        }

        element.value = value ?? "";
    });

    editorTitle.textContent = character.name;
    editorSubtitle.textContent =
        `${character.storyRole} | ${formatUpdatedDate(character.updatedAt)}`;

    updateProfileCompletion(character);
}


// Calculate profile completion from populated fields
function updateProfileCompletion(character) {
    const completedFields = profileFieldsToCheck.filter(field => {
        const value = character[field];

        if (Array.isArray(value)) {
            return value.length > 0;
        }

        return value !== null &&
            value !== undefined &&
            String(value).trim() !== "";
    }).length;

    const percentage = Math.round(
        (completedFields / profileFieldsToCheck.length) * 100
    );

    completionValue.textContent = `${percentage}%`;
    completionProgress.value = percentage;
    completionProgress.setAttribute(
        "aria-label",
        `Profile completion: ${percentage} percent`
    );
}


// Format the last-updated date
function formatUpdatedDate(dateValue) {
    if (!dateValue) {
        return "No edit date available";
    }

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "No edit date available";
    }

    return `Last edited ${date.toLocaleDateString()}`;
}


// Highlight the selected Character in the list
function updateActiveCharacterEntry() {
    const entries = characterList.querySelectorAll(
        ".character-list-entry"
    );

    entries.forEach(entry => {
        const isActive =
            entry.dataset.characterId === selectedCharacterId;

        entry.classList.toggle("active", isActive);

        if (isActive) {
            entry.setAttribute("aria-current", "true");
        } else {
            entry.removeAttribute("aria-current");
        }
    });
}


// Display the editor
function showEditor() {
    editorHeader.hidden = false;
    editorStatus.hidden = false;
    editorTabs.hidden = false;
    editorContent.hidden = false;
    emptyState.hidden = true;
}


// Display an empty or error state
function showEmptyState(message) {
    editorHeader.hidden = true;
    editorStatus.hidden = true;
    editorTabs.hidden = true;
    editorContent.hidden = true;

    emptyState.textContent = message;
    emptyState.hidden = false;
}


// Switch to the requested editor tab
function activateTab(tabId) {
    const selectedTab = document.getElementById(tabId);

    if (!selectedTab) {
        return;
    }

    document.querySelectorAll(".character-tab").forEach(tab => {
        const isSelected = tab === selectedTab;

        tab.classList.toggle("active", isSelected);
        tab.setAttribute("aria-selected", String(isSelected));
        tab.tabIndex = isSelected ? 0 : -1;
    });

    document.querySelectorAll(".character-tab-panel").forEach(panel => {
        panel.hidden = panel.id !== selectedTab.getAttribute("aria-controls");
    });
}


// Handle the existing Overview, Background and Notes tabs for screen switching
function initialiseTabs() {
    document.querySelectorAll(".character-tab").forEach(tab => {
        tab.addEventListener("click", () => {
            activateTab(tab.id);
        });
    });
}


/* When creating a new character while looking at an existing one,
this gets rid of all the entries on the screen, but DOES NOT delete that data */
function clearCharacterFields() {
    clearCharacterPortraitPreview();

    Object.values(characterFields).forEach(elementId => {
        const element = document.getElementById(elementId);

        if (element) {
            element.value = "";
            element.setCustomValidity("");
        }
    });

    completionValue.textContent = "0%";
    completionProgress.value = 0;
    completionProgress.setAttribute(
        "aria-label",
        "Profile completion: 0 percent"
    );
}


// Creates a new character 
function beginCharacterCreation() {
    if (!confirmDiscardPendingChanges()) {
        return;
    }

    isCreatingCharacter = true;
    hasUnsavedChanges = false;
    selectedCharacterId = null;

    copyCharacterProfileButton.hidden = true;
    copyCharacterProfileButton.disabled = true;
    copyCharacterDescriptionButton.disabled = true;

    clearCharacterFields();
    updateActiveCharacterEntry();
    activateTab("overview-tab");

    chooseCharacterPortraitButton.disabled = true;

    saveCharacterPortraitButton.hidden = true;
    saveCharacterPortraitButton.disabled = true;

    removeCharacterPortraitButton.hidden = true;
    removeCharacterPortraitButton.disabled = true;

    editorTitle.textContent = "New Character";
    editorSubtitle.textContent =
        `Create a character in ${universeName.textContent}.`;
    saveStatus.textContent =
        "Complete the profile, then select Create Character to save it.";

    createCharacterButton.hidden = false;
    createCharacterButton.disabled = false;
    createCharacterButton.textContent = "Create Character";
    deleteCharacterButton.hidden = true;

    showEditor();
    document.getElementById(characterFields.name).focus();
}

// Shows a warning message when discarding unsaved changes
function confirmDiscardPendingChanges() {
    if (isCreatingCharacter && selectedCharacterPortraitFile) {
        return window.confirm(
            "Discard this unfinished Character and its selected portrait preview? Neither has been saved."
        );
    }

    if (isCreatingCharacter) {
        return window.confirm(
            "Discard this unfinished Character? Any details entered will be lost."
        );
    }

    if (hasUnsavedChanges && selectedCharacterPortraitFile) {
        return window.confirm(
            "Discard your unsaved Character changes and selected portrait preview? The image has not been uploaded."
        );
    }

    if (hasUnsavedChanges) {
        return window.confirm(
            "Discard your unsaved changes to this Character?"
        );
    }

    if (selectedCharacterPortraitFile) {
        return window.confirm(
            "Discard the selected portrait preview? The image has not been uploaded."
        );
    }

    return true;
}

// All comma based values OUTSIDE descriptions are converted into an array of strings
// Character description/notes is exempted from this for obvious paragraph reasons
function parseStringArray(value, separatorPattern) {
    return [...new Set(
        value.split(separatorPattern)
            .map(item => item.trim())
            .filter(Boolean)
    )];
}

// Reads all entries of each filled field
function buildCharacterPayload() {
    const readValue = field =>
        document.getElementById(characterFields[field]).value.trim();

    const ageValue = readValue("age");

    return {
        name: readValue("name"),
        age: ageValue === "" ? null : Number(ageValue),
        pronouns: readValue("pronouns"),
        storyRole: readValue("storyRole"),
        occupation: readValue("occupation"),
        affiliations: parseStringArray(
            document.getElementById(characterFields.affiliations).value,
            /\r?\n/
        ),
        appearance: readValue("appearance"),
        description: readValue("description"),
        personality: readValue("personality"),
        strengths: readValue("strengths"),
        weaknesses: readValue("weaknesses"),
        motivations: readValue("motivations"),
        personalityTags: parseStringArray(
            document.getElementById(characterFields.personalityTags).value,
            /,/
        ),
        backstory: readValue("backstory"),
        importantHistory: readValue("importantHistory"),
        additionalBackground: readValue("additionalBackground"),
        notes: readValue("notes")
    };
}

// Copy the selected Character's populated profile fields as plain text
// Uses the built-in Clipboard API of JS
async function copyCharacterProfile() {
    if (!selectedCharacterId || isCreatingCharacter) {
        return;
    }

    const payload = buildCharacterPayload();

    const fieldLabels = {
        name: "Name",
        age: "Age",
        pronouns: "Pronouns",
        storyRole: "Story Role",
        occupation: "Occupation",
        affiliations: "Affiliations",
        appearance: "Appearance",
        description: "General Description",
        personality: "Personality",
        strengths: "Strengths",
        weaknesses: "Weaknesses",
        motivations: "Motivations",
        personalityTags: "Personality Tags",
        backstory: "Backstory",
        importantHistory: "Important History",
        additionalBackground: "Additional Background",
        notes: "Notes"
    };

    const sections = [
        {
            heading: "Character Profile",
            fields: [
                "name",
                "age",
                "pronouns",
                "storyRole",
                "occupation",
                "affiliations"
            ]
        },
        {
            heading: "Overview",
            fields: [
                "appearance",
                "description",
                "personality",
                "strengths",
                "weaknesses",
                "motivations",
                "personalityTags"
            ]
        },
        {
            heading: "Background",
            fields: [
                "backstory",
                "importantHistory",
                "additionalBackground"
            ]
        },
        {
            heading: "Notes",
            fields: ["notes"]
        }
    ];

    const output = sections.map(section => {
        const populatedFields = section.fields
            .filter(field => {
                const value = payload[field];

                return Array.isArray(value)
                    ? value.length > 0
                    : value !== null &&
                      value !== undefined &&
                      String(value).trim() !== "";
            })
            .map(field => {
                const value = payload[field];

                const formattedValue = Array.isArray(value)
                    ? value.join(", ")
                    : value;

                return `${fieldLabels[field]}:\n${formattedValue}`;
            });

        if (populatedFields.length === 0) {
            return "";
        }

        return `${section.heading}\n\n${populatedFields.join("\n\n")}`;
    }).filter(Boolean);

    if (output.length === 0) {
        saveStatus.textContent = "There is no profile information to copy.";
        return;
    }

    const profileText = output.join("\n\n");

    try {
        await navigator.clipboard.writeText(profileText);

        saveStatus.textContent = "Character profile copied successfully.";

    } catch (error) {
        console.error("Character profile clipboard error:", error);

        saveStatus.textContent =
            "Unable to copy the profile. Check your browser's clipboard permissions.";
    }
}


// Copy only the selected Character's general description
async function copyCharacterDescription() {
    if (!selectedCharacterId || isCreatingCharacter) {
        return;
    }

    const description = document.getElementById(
        characterFields.description
    ).value.trim();

    if (!description) {
        saveStatus.textContent = "There is no description to copy.";
        return;
    }

    try {
        await navigator.clipboard.writeText(description);

        saveStatus.textContent = "Character description copied successfully.";

    } catch (error) {
        console.error("Character description clipboard error:", error);

        saveStatus.textContent =
            "Unable to copy the description. Check your browser's clipboard permissions.";
    }
}

// Validating that all required entries were filled before sending the data to MongoDB
function validateCharacterPayload(payload) {
    const nameField = document.getElementById(characterFields.name);
    const storyRoleField = document.getElementById(characterFields.storyRole);
    const ageField = document.getElementById(characterFields.age);

    nameField.setCustomValidity("");

    if (!payload.name) {
        nameField.setCustomValidity("Please enter the character's name.");
        nameField.reportValidity();
        nameField.setCustomValidity("");
        return false;
    }

    if (!storyRoleField.checkValidity()) {
        storyRoleField.reportValidity();
        return false;
    }

    if (!ageField.checkValidity()) {
        ageField.reportValidity();
        return false;
    }

    return true;
}


// When making or editing characters, the CSRF token validates that the user is allowed to make changes
// Made for security reasons, same as universe creation
async function getSessionCsrfToken() {
    const response = await fetch("/api/auth/csrf-token", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
    });

    const data = await getResponseData(response);

    if (!data.csrfToken) {
        throw new Error("Unable to verify your session. Please try again.");
    }

    return data.csrfToken;
}


// Send the new Character to the backend.
async function createCharacter() {
    if (!isCreatingCharacter || createCharacterButton.disabled) {
        return;
    }

    const payload = buildCharacterPayload();

    if (!validateCharacterPayload(payload)) {
        return;
    }

    createCharacterButton.disabled = true;
    createCharacterButton.textContent = "Creating...";
    newCharacterButton.disabled = true;

    characterList.querySelectorAll(".character-list-entry").forEach(entry => {
        entry.disabled = true;
    });

    saveStatus.textContent = "Creating Character...";

    try {
        const csrfToken = await getSessionCsrfToken();

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}/characters`,
            {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken
                },
                body: JSON.stringify(payload)
            }
        );

        const data = await getResponseData(response);

        if (!data.character || !data.character._id) {
            throw new Error("The Character was created, but its details could not be retrieved.");
        }

        isCreatingCharacter = false;
        hasUnsavedChanges = false;
        createCharacterButton.hidden = true;
        newCharacterButton.disabled = false;
        saveStatus.textContent = "Character created successfully.";

        await loadCharacters(data.character._id);

    } catch (error) {
        console.error("Character creation error:", error);

        createCharacterButton.disabled = false;
        createCharacterButton.textContent = "Create Character";
        newCharacterButton.disabled = false;

        characterList.querySelectorAll(".character-list-entry").forEach(entry => {
            entry.disabled = false;
        });

        saveStatus.textContent =
            error.message || "Unable to create the Character. Please try again.";
    }
}


// Save changes of the selected character via editing
async function updateCharacter() {
    if (isCreatingCharacter || !selectedCharacterId || createCharacterButton.disabled) {
        return;
    }

    const payload = buildCharacterPayload();

    if (!validateCharacterPayload(payload)) {
        return;
    }

    createCharacterButton.disabled = true;
    createCharacterButton.textContent = "Saving...";
    saveStatus.textContent = "Saving changes...";

    try {
        const csrfToken = await getSessionCsrfToken();

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}/characters/${encodeURIComponent(selectedCharacterId)}`,
            {
                method: "PATCH",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken
                },
                body: JSON.stringify(payload)
            }
        );

        const data = await getResponseData(response);

        if (!data.character || !data.character._id) {
            throw new Error("The Character was updated, but its details could not be retrieved.");
        }

        hasUnsavedChanges = false;
        selectedCharacterId = data.character._id;

        characters = characters.map(character =>
            character._id === data.character._id ? data.character : character
        ).sort((first, second) => first.name.localeCompare(second.name));

        renderCharacterList();
        renderCharacterProfile(data.character);
        updateActiveCharacterEntry();
        showEditor();

        saveStatus.textContent = "Changes saved successfully.";

    } catch (error) {
        console.error("Character update error:", error);

        hasUnsavedChanges = true;
        saveStatus.textContent =
            error.message || "Unable to save changes. Your edits are still here; please try again.";

    } finally {
        createCharacterButton.disabled = false;
        createCharacterButton.textContent = "Save Changes";
    }
}


// Delete the currently selected Character
async function deleteCharacter() {
    if (
        isCreatingCharacter ||
        !selectedCharacterId ||
        deleteCharacterButton.disabled
    ) {
        return;
    }

    const character = characters.find(
        item => item._id === selectedCharacterId
    );

    if (!character) {
        saveStatus.textContent = "The selected Character could not be found.";
        return;
    }

    const confirmed = window.confirm(
        `Are you sure you want to delete "${character.name}"? This action cannot be undone.`
    );

    if (!confirmed) {
        return;
    }

    const characterIdToDelete = selectedCharacterId;

    deleteCharacterButton.disabled = true;
    createCharacterButton.disabled = true;
    newCharacterButton.disabled = true;

    characterList.querySelectorAll(".character-list-entry").forEach(entry => {
        entry.disabled = true;
    });

    saveStatus.textContent = "Deleting Character...";

    try {
        const csrfToken = await getSessionCsrfToken();

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}/characters/${encodeURIComponent(characterIdToDelete)}`,
            {
                method: "DELETE",
                credentials: "same-origin",
                headers: {
                    "X-CSRF-Token": csrfToken
                }
            }
        );

        await getResponseData(response);

        selectedCharacterId = null;
        hasUnsavedChanges = false;
        isCreatingCharacter = false;

        saveStatus.textContent = "Character deleted successfully.";

        await loadCharacters();

        if (characters.length === 0) {
            saveStatus.textContent = "Character deleted successfully.";
        }

    } catch (error) {
        console.error("Character deletion error:", error);

        saveStatus.textContent =
            error.message || "Unable to delete this Character. Please try again.";

        characterList.querySelectorAll(".character-list-entry").forEach(entry => {
            entry.disabled = false;
        });

    } finally {
        newCharacterButton.disabled = false;
        createCharacterButton.disabled = false;

        if (!isCreatingCharacter && selectedCharacterId) {
            deleteCharacterButton.disabled = false;
        }
    }
}

// Creating a character and editing an existing one will share the same button
// If you press New Character, it'll appear as Create, if editing an existing one, appears as Edit
function handleEditorAction() {
    if (isCreatingCharacter) {
        createCharacter();
    } else {
        updateCharacter();
    }
}

// Track edits so users are warned before switching profiles with unsaved changes
// This appears as a warning like "Unsaved Changes"
function initialiseChangeTracking() {
    Object.values(characterFields).forEach(elementId => {
        const element = document.getElementById(elementId);

        if (!element) {
            return;
        }

        element.addEventListener("input", () => {
            if (!isCreatingCharacter && selectedCharacterId) {
                hasUnsavedChanges = true;
                saveStatus.textContent = "Unsaved changes.";
            }
        });
    });
}

// Connect the portrait controls to the browser File API and backend
function initialiseCharacterPortraitControls() {
    // Portrait selection remains unavailable until a Character is selected
    chooseCharacterPortraitButton.disabled = true;

    chooseCharacterPortraitButton.addEventListener("click", () => {
        if (selectedCharacterId && !isCreatingCharacter) {
            characterPortraitInput.click();
        }
    });

    characterPortraitInput.addEventListener(
        "change",
        handleCharacterPortraitSelection
    );

    saveCharacterPortraitButton.addEventListener(
        "click",
        saveCharacterPortrait
    );

    removeCharacterPortraitButton.addEventListener(
        "click",
        removeCharacterPortrait
    );

    window.addEventListener("beforeunload", () => {
        revokeCharacterPortraitObjectUrl();
    });
}

// Start Character Studio
async function initialiseCharacterStudio() {
    initialiseTabs();
    initialiseChangeTracking();
    initialiseCharacterFilters();
    initialiseCharacterPortraitControls();

    showEmptyState("Loading Character Studio...");

    newCharacterButton.addEventListener("click", beginCharacterCreation);
    createCharacterButton.addEventListener("click", handleEditorAction);
    deleteCharacterButton.addEventListener("click", deleteCharacter);

    if (!universeId) {
        newCharacterButton.disabled = true;
        characterList.replaceChildren();

        characterCount.textContent = "0";
        characterListFooter.textContent = "No Universe selected.";

        showEmptyState(
            "No Universe was selected. Return to My Projects and open a Universe."
        );

        return;
    }

    // Keep the selected Universe ID when navigating to another module.
    updateCharacterStudioNavigationLinks();

    try {
        await Promise.all([
            loadUniverseName(),
            loadCharacters()
        ]);

    } catch (error) {
        console.error("Character Studio loading error:", error);

        newCharacterButton.disabled = true;
        characterList.replaceChildren();

        characterCount.textContent = "0";
        characterListFooter.textContent = "Unable to load characters.";

        showEmptyState(
            error.message || "Character Studio could not be loaded."
        );
    }
    // When clicking Copy, all text fields in the character data is copied to clipboard
    // Uses Clipboard API
    copyCharacterProfileButton.addEventListener(
        "click",
        copyCharacterProfile
    );

    copyCharacterDescriptionButton.addEventListener(
        "click",
        copyCharacterDescription
    );
}

initialiseCharacterStudio();