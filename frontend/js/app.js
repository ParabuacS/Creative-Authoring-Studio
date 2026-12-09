"use strict";
// The old health checking code has been removed, app.js is now repurposed
// Content controller for index.html to dynamically load projects as content cards
// Retrieves the authenticated user's Universes and renders their project cards.

const projectsGrid = document.getElementById("projectsGrid");
const allProjectsCount = document.getElementById("allProjectsCount");
const pinnedProjectsCount = document.getElementById("pinnedProjectsCount");
const archivedProjectsCount = document.getElementById("archivedProjectsCount");
const projectsProjectCount = document.getElementById("projectsProjectCount");
const projectTabs = document.querySelectorAll(".projects-tab");
const projectStatusFilter = document.getElementById("projectStatusFilter");
const projectSearch = document.getElementById("projectSearch");
const projectSort = document.getElementById("projectSort");
// Create/Edit Universe form elements.
const projectsMain = document.querySelector(".projects-main");
const universeFormScreen = document.getElementById("universeFormScreen");
const newProjectButton = document.getElementById("newProjectButton");
const universeForm = document.getElementById("universeForm");
const universeFormTitle = document.getElementById("universeFormTitle");
const universeFormDescription = document.getElementById("universeFormDescription");
const universeTitleInput = document.getElementById("universeTitle");
const universeDescriptionInput = document.getElementById("universeDescription");
const universeCategoryInput = document.getElementById("universeCategory");
const universeStatusInput = document.getElementById("universeStatus");
const universeFormMessage = document.getElementById("universeFormMessage");
const universeFormSubmit = document.getElementById("universeFormSubmit");
const cancelUniverseFormButton = document.getElementById("cancelUniverseFormButton");

let editingUniverseId = null;
let isSavingUniverse = false;

let latestRequestId = 0;
let allUniverses = [];
let activeProjectView = "all";
let activeProjectMenu = null;
let isUpdatingProject = false;

// Display a message inside the project grid.
function showProjectsMessage(message, isError = false) {
    projectsGrid.replaceChildren();

    const messageElement = document.createElement("p");
    messageElement.textContent = message;
    messageElement.setAttribute(
        "role",
        isError ? "alert" : "status"
    );

    projectsGrid.appendChild(messageElement);
}

// Format the date of the most recent Universe update.
function formatEditedDate(dateValue) {
    if (!dateValue) {
        return "Date unavailable";
    }

    const editedDate = new Date(dateValue);

    if (Number.isNaN(editedDate.getTime())) {
        return "Date unavailable";
    }

    return `Edited ${editedDate.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric"
    })}`;
}

// Display feedback inside the Create/Edit form.
function showUniverseFormMessage(message, isError = false) {
    universeFormMessage.textContent = message;
    universeFormMessage.dataset.type = isError ? "error" : "success";
    universeFormMessage.hidden = false;
}

// Clear the form and its feedback.
function resetUniverseForm() {
    universeForm.reset();
    universeFormMessage.textContent = "";
    universeFormMessage.hidden = true;
    editingUniverseId = null;
}

// Open the shared form for creating or editing a Universe.
function openUniverseForm(universe = null) {
    resetUniverseForm();

    if (universe) {
        editingUniverseId = universe.id;

        universeFormTitle.textContent = "Edit project";
        universeFormDescription.textContent =
            "Update the details of your fictional universe.";

        universeFormSubmit.textContent = "Save Changes";

        universeTitleInput.value = universe.title;
        universeDescriptionInput.value = universe.description;
        universeCategoryInput.value = universe.category || "";
        universeStatusInput.value = universe.status;
    } else {
        universeFormTitle.textContent = "Create a new project";
        universeFormDescription.textContent =
            "Give your fictional universe a name and some details to get started.";

        universeFormSubmit.textContent = "Create Project";
        universeStatusInput.value = "planning";
    }

    projectsMain.hidden = true;
    universeFormScreen.hidden = false;

    universeTitleInput.focus();
}

// Return to the My Projects content screen.
function closeUniverseForm() {
    if (isSavingUniverse) {
        return;
    }

    resetUniverseForm();

    universeFormScreen.hidden = true;
    projectsMain.hidden = false;
}

// Request a CSRF token associated with the current browser session.
async function getUniverseCsrfToken() {
    const response = await fetch("/api/auth/csrf-token", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.csrfToken) {
        throw new Error(
            data.message || "Unable to verify your session. Please try again."
        );
    }

    return data.csrfToken;
}

// Close the currently open project actions menu.
function closeProjectMenu() {
    if (!activeProjectMenu) {
        return;
    }

    activeProjectMenu.menu.hidden = true;
    activeProjectMenu.button.setAttribute("aria-expanded", "false");
    activeProjectMenu = null;
}

// Send a pinned or archived state update to the backend.
async function updateUniverseState(universe, updates) {
    if (isUpdatingProject) {
        return;
    }

    isUpdatingProject = true;
    closeProjectMenu();

    try {
        const csrfToken = await getUniverseCsrfToken();

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universe.id)}`,
            {
                method: "PATCH",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken
                },
                body: JSON.stringify(updates)
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to update this project."
            );
        }

        await loadProjects();

    } catch (error) {
        console.error("Project state update failed:", error.message);
        window.alert(error.message || "Unable to update this project.");

    } finally {
        isUpdatingProject = false;
    }
}

// Permanently delete a Universe after user confirmation.
async function deleteUniverse(universe) {
    const confirmed = window.confirm(
        `Are you sure you want to permanently delete "${universe.title}"?\n\nThis will also delete its associated data. This action cannot be undone.`
    );

    if (!confirmed || isUpdatingProject) {
        return;
    }

    isUpdatingProject = true;
    closeProjectMenu();

    try {
        const csrfToken = await getUniverseCsrfToken();

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universe.id)}`,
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
                data.message || "Unable to delete this project."
            );
        }

        await loadProjects();

    } catch (error) {
        console.error("Project deletion failed:", error.message);
        window.alert(error.message || "Unable to delete this project.");

    } finally {
        isUpdatingProject = false;
    }
}

// Create a button for one project actions menu item.
function createProjectMenuAction(label, onClick, isDangerous = false) {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "project-menu-action";

    if (isDangerous) {
        button.classList.add("danger");
    }

    button.textContent = label;
    button.addEventListener("click", onClick);

    return button;
}

// Build the actions menu for a project card.
function createProjectActionsMenu(universe) {
    const container = document.createElement("div");
    container.className = "project-card-actions";

    const menuButton = document.createElement("button");
    menuButton.type = "button";
    menuButton.className = "project-menu-toggle";
    menuButton.textContent = "⋯";
    menuButton.setAttribute("aria-label", `Actions for ${universe.title}`);
    menuButton.setAttribute("aria-expanded", "false");

    const menu = document.createElement("div");
    menu.className = "project-actions-menu";
    menu.hidden = true;

    menu.appendChild(
        createProjectMenuAction("Edit", () => {
            closeProjectMenu();
            openUniverseForm(universe);
        })
    );

    menu.appendChild(
        createProjectMenuAction(
            universe.isPinned ? "Unpin" : "Pin",
            () => {
                updateUniverseState(universe, {
                    isPinned: !universe.isPinned
                });
            }
        )
    );

    menu.appendChild(
        createProjectMenuAction(
            universe.isArchived ? "Restore" : "Archive",
            () => {
                updateUniverseState(universe, {
                    isArchived: !universe.isArchived
                });
            }
        )
    );

    menu.appendChild(
        createProjectMenuAction(
            "Delete",
            () => {
                deleteUniverse(universe);
            },
            true
        )
    );

    menuButton.addEventListener("click", () => {
        const isAlreadyOpen = activeProjectMenu?.menu === menu;

        closeProjectMenu();

        if (!isAlreadyOpen) {
            menu.hidden = false;
            menuButton.setAttribute("aria-expanded", "true");

            activeProjectMenu = {
                menu,
                button: menuButton
            };
        }
    });

    container.append(menuButton, menu);

    return container;
}

// Validate and save a new or edited Universe.
async function handleUniverseFormSubmit(event) {
    event.preventDefault();

    if (isSavingUniverse) {
        return;
    }

    const title = universeTitleInput.value.trim();
    const description = universeDescriptionInput.value.trim();
    const category = universeCategoryInput.value.trim();
    const status = universeStatusInput.value;

    // Validate required fields before contacting the backend.
    if (!title) {
        showUniverseFormMessage(
            "Please enter a Universe title.",
            true
        );
        universeTitleInput.focus();
        return;
    }

    if (!description) {
        showUniverseFormMessage(
            "Please enter a description.",
            true
        );
        universeDescriptionInput.focus();
        return;
    }

    if (!["planning", "drafting", "revising"].includes(status)) {
        showUniverseFormMessage(
            "Please select a valid project status.",
            true
        );
        universeStatusInput.focus();
        return;
    }

    isSavingUniverse = true;
    universeFormSubmit.disabled = true;
    cancelUniverseFormButton.disabled = true;

    const isEditing = Boolean(editingUniverseId);

    universeFormSubmit.textContent = isEditing
        ? "Saving Changes..."
        : "Creating Project...";

    showUniverseFormMessage(
        isEditing ? "Saving your changes..." : "Creating your project...",
        false
    );

    try {
        const csrfToken = await getUniverseCsrfToken();

        const endpoint = isEditing
            ? `/api/universes/${encodeURIComponent(editingUniverseId)}`
            : "/api/universes";

        const response = await fetch(endpoint, {
            method: isEditing ? "PATCH" : "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            },
            body: JSON.stringify({
                title,
                description,
                category,
                status
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to save your project."
            );
        }

        // Return newly created projects to the All Projects view.
        if (!isEditing) {
            activeProjectView = "all";

            projectTabs.forEach(tab => {
                const isActive = tab.dataset.view === "all";

                tab.classList.toggle("active", isActive);
                tab.setAttribute(
                    "aria-selected",
                    String(isActive)
                );
            });
        }

        // Close the form and retrieve the latest saved records.
        resetUniverseForm();
        universeFormScreen.hidden = true;
        projectsMain.hidden = false;

        await loadProjects();

    } catch (error) {
        console.error("Universe save failed:", error.message);

        showUniverseFormMessage(
            error.message || "Unable to save your project. Please try again.",
            true
        );

    } finally {
        isSavingUniverse = false;
        universeFormSubmit.disabled = false;
        cancelUniverseFormButton.disabled = false;

        if (editingUniverseId) {
            universeFormSubmit.textContent = "Save Changes";
        } else {
            universeFormSubmit.textContent = "Create Project";
        }
    }
}

// Create one project card using saved Universe information.
// Create one project card using saved Universe information.
function createProjectCard(universe) {
    const card = document.createElement("article");
    card.className = "project-card";

    // Card header.
    const topline = document.createElement("div");
    topline.className = "project-card-topline";

    const category = document.createElement("p");
    category.className = "project-category";
    category.textContent = universe.category || "Uncategorised";

    // Display saved pinned and archived states.
    const stateLabels = document.createElement("div");
    stateLabels.className = "project-state-labels";

    if (universe.isPinned) {
        const pinnedLabel = document.createElement("span");
        pinnedLabel.className = "project-state-label pinned";
        pinnedLabel.textContent = "Pinned";
        stateLabels.appendChild(pinnedLabel);
    }

    if (universe.isArchived) {
        const archivedLabel = document.createElement("span");
        archivedLabel.className = "project-state-label archived";
        archivedLabel.textContent = "Archived";
        stateLabels.appendChild(archivedLabel);
    }

    const status = document.createElement("span");
    status.className = `project-status ${universe.status}`;
    status.textContent =
        universe.status.charAt(0).toUpperCase() +
        universe.status.slice(1);

    const actionsMenu = createProjectActionsMenu(universe);

    topline.append(category, stateLabels, status, actionsMenu);
    // Project title.
    const title = document.createElement("h2");
    title.className = "project-title";
    title.textContent = universe.title;

    // Project description.
    const description = document.createElement("p");
    description.className = "project-description";
    description.textContent =
        universe.description || "No description provided.";

    // Card footer.
    const footer = document.createElement("div");
    footer.className = "project-card-footer";

    const edited = document.createElement("span");
    edited.className = "project-edited";
    edited.textContent = formatEditedDate(universe.updatedAt);

    // Carry this specific Universe ID into Chosen Universe.
    const openButton = document.createElement("a");
    openButton.className = "project-open-button";
    openButton.href =
        `chosen-universe.html?id=${encodeURIComponent(universe.id)}`;
    openButton.textContent = "Open project →";

    footer.append(edited, openButton);

    card.append(topline, title, description, footer);

    return card;
}

// Rendering the project cards for a specific user account
// Render the currently selected project view.

// Render projects using the selected view, search, filters, and sorting.
function renderProjects() {
    projectsGrid.replaceChildren();

    // Update counts using the complete saved Universe list.
    const pinnedUniverses = allUniverses.filter(
        universe => universe.isPinned
    );

    const archivedUniverses = allUniverses.filter(
        universe => universe.isArchived
    );

    allProjectsCount.textContent = allUniverses.length;
    pinnedProjectsCount.textContent = pinnedUniverses.length;
    archivedProjectsCount.textContent = archivedUniverses.length;

    // Select which Universes belong in the current view.
    let visibleUniverses = [...allUniverses];

    if (activeProjectView === "pinned") {
        visibleUniverses = visibleUniverses.filter(
            universe => universe.isPinned
        );
    } else if (activeProjectView === "archived") {
        visibleUniverses = visibleUniverses.filter(
            universe => universe.isArchived
        );
    }

    // Apply the selected status filter.
    const selectedStatus = projectStatusFilter
        ? projectStatusFilter.value
        : "all";

    if (selectedStatus !== "all") {
        visibleUniverses = visibleUniverses.filter(
            universe => universe.status === selectedStatus
        );
    }

    // Search project titles and descriptions.
    const searchTerm = projectSearch
        ? projectSearch.value.trim().toLowerCase()
        : "";

    if (searchTerm) {
        visibleUniverses = visibleUniverses.filter(universe => {
            const title = (universe.title || "").toLowerCase();
            const description = (universe.description || "").toLowerCase();

            return (
                title.includes(searchTerm) ||
                description.includes(searchTerm)
            );
        });
    }

    // Sort the filtered results.
    const selectedSort = projectSort
        ? projectSort.value
        : "last-edited";

    visibleUniverses.sort((first, second) => {
        if (selectedSort === "name") {
            return (first.title || "").localeCompare(
                second.title || "",
                undefined,
                { sensitivity: "base" }
            );
        }

        if (selectedSort === "created") {
            return new Date(second.createdAt).getTime() -
                new Date(first.createdAt).getTime();
        }

        // Default: most recently edited first.
        return new Date(second.updatedAt).getTime() -
            new Date(first.updatedAt).getTime();
    });

    // Build the displayed count description.
    const viewNames = {
        all: "projects",
        pinned: "pinned projects",
        archived: "archived projects"
    };

    const statusNames = {
        all: "",
        planning: "Planning",
        drafting: "Drafting",
        revising: "Revising"
    };

    const statusDescription = selectedStatus === "all"
        ? ""
        : ` with status ${statusNames[selectedStatus]}`;

    projectsProjectCount.textContent =
        `Showing ${visibleUniverses.length} ${viewNames[activeProjectView]}${statusDescription}`;

    // Display an appropriate empty state.
    if (visibleUniverses.length === 0) {
        let emptyMessage;

        if (searchTerm) {
            emptyMessage = "No projects match your search.";
        } else if (selectedStatus !== "all") {
            emptyMessage =
                `No ${statusNames[selectedStatus].toLowerCase()} projects found in this view.`;
        } else {
            const emptyMessages = {
                all: "You haven't created any projects yet. Select New Project to get started.",
                pinned: "You haven't pinned any projects yet.",
                archived: "You don't have any archived projects."
            };

            emptyMessage = emptyMessages[activeProjectView];
        }

        showProjectsMessage(emptyMessage);
        return;
    }

    const fragment = document.createDocumentFragment();

    visibleUniverses.forEach(universe => {
        fragment.appendChild(createProjectCard(universe));
    });

    projectsGrid.appendChild(fragment);
}

// Makes sure that the projects loaded in belong to the specific authenticated user
async function loadProjects() {
    const requestId = ++latestRequestId;

    showProjectsMessage("Loading your projects...");

    try {
        const response = await fetch("/api/universes", {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store"
        });

        const data = await response.json();

        // This ignores outdated responses if another request has started.
        if (requestId !== latestRequestId) {
            return;
        }

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to retrieve your projects."
            );
        }

        if (!Array.isArray(data.universes)) {
            throw new Error("The server returned an invalid project list.");
        }

        allUniverses = data.universes;
        renderProjects();

    } catch (error) {
        if (requestId !== latestRequestId) {
            return;
        }

        console.error("Project retrieval failed:", error.message);

        showProjectsMessage(
            error.message || "Unable to load your projects. Please try again.",
            true
        );

        if (projectsProjectCount) {
            projectsProjectCount.textContent = "Projects unavailable";
        }
    }
}

// Switch between All Projects, Pinned and Archived screens in index.html
projectTabs.forEach(tab => {
    tab.addEventListener("click", () => {
        activeProjectView = tab.dataset.view;

        projectTabs.forEach(projectTab => {
            const isActive = projectTab === tab;

            projectTab.classList.toggle("active", isActive);
            projectTab.setAttribute(
                "aria-selected",
                String(isActive)
            );
        });

        renderProjects();
    });
});

// Open the shared form to create a new Universe.
if (newProjectButton) {
    newProjectButton.addEventListener("click", () => {
        openUniverseForm();
    });
}

// Open the shared form to edit an existing Universe.
if (universeForm) {
    universeForm.addEventListener("submit", handleUniverseFormSubmit);
}

// Return to My Projects without saving.
if (cancelUniverseFormButton) {
    cancelUniverseFormButton.addEventListener("click", closeUniverseForm);
}

// Filter the current project view by status.
if (projectStatusFilter) {
    projectStatusFilter.addEventListener("change", () => {
        renderProjects();
    });
}

// Update project results while the user types.
if (projectSearch) {
    projectSearch.addEventListener("input", () => {
        renderProjects();
    });
}

// Reorder projects when the sorting option changes.
if (projectSort) {
    projectSort.addEventListener("change", () => {
        renderProjects();
    });
}

// Close project menus when clicking elsewhere on the page.
document.addEventListener("click", event => {
    if (
        activeProjectMenu &&
        !activeProjectMenu.menu.parentElement.contains(event.target)
    ) {
        closeProjectMenu();
    }
});

// Close the open project menu with the Escape key.
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && activeProjectMenu) {
        const menuButton = activeProjectMenu.button;

        closeProjectMenu();
        menuButton.focus();
    }
});

// Loads project cards when the main content of index.html is displayed
// This doesn't run if index.html is currently showing login/registration screens
function handleProjectsRoute() {
    if (window.location.hash === "#/projects") {
        loadProjects();
    }
}

window.addEventListener("hashchange", handleProjectsRoute);

handleProjectsRoute();