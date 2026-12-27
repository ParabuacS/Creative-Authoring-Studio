(function () {
    "use strict";
    const API_BASE = "/api";

    const universeId = new URLSearchParams(
        window.location.search
    ).get("id");

    const VALID_SOURCE_TYPES = [
        "Character",
        "WorldArchiveEntry",
        "Chapter"
    ];

    const SOURCE_COLLECTION_KEYS = {
        Character: "characters",
        WorldArchiveEntry: "worldArchiveEntries",
        Chapter: "chapters"
    };

    const state = {
        events: [],
        placements: [],

        sources: {
            characters: [],
            worldArchiveEntries: [],
            chapters: []
        },

        // Showing the starting day of the very first week
        // Note that days cannot go under positive integer 1
        currentWeekStart: 1,

        isLoading: false,
        isLoaded: false,
        loadError: null
    };

    let csrfToken = null;

    function getWeekDays() {
        return Array.from(
            { length: 7 },
            (_, index) => state.currentWeekStart + index
        );
    }

    function getCurrentWeekNumber() {
        return Math.floor(
            (state.currentWeekStart - 1) / 7
        ) + 1;
    }
    // Switching to the future weeks
    function goToNextWeek() {
        state.currentWeekStart += 7;

        return getWeekDays();
    }
    // Switching to past weeks, stops until Week 1
    // Button deactivates if you're on Week 1
    function goToPreviousWeek() {
        if (state.currentWeekStart === 1) {
            return getWeekDays();
        }

        state.currentWeekStart = Math.max(
            1,
            state.currentWeekStart - 7
        );

        return getWeekDays();
    }
    // Exact day hunting, note that days CAN be infinite but you need to navigate to them
    function goToWeekContainingDay(storyDay) {
        validateStoryDay(storyDay);

        state.currentWeekStart =
            Math.floor((storyDay - 1) / 7) * 7 + 1;

        return getWeekDays();
    }

    function validateStoryDay(storyDay) {
        if (
            !Number.isInteger(storyDay) ||
            storyDay < 1
        ) {
            throw new Error(
                "Story day must be a positive whole number."
            );
        }
    }

    function validateUniverseId() {
        if (!universeId) {
            throw new Error(
                "No Universe was selected. Please return to your Universe and open Timeline again."
            );
        }
    }

    function getEventById(eventId) {
        return state.events.find(
            event => String(event._id) === String(eventId)
        );
    }

    function getPlacementById(placementId) {
        return state.placements.find(
            placement =>
                String(placement._id) === String(placementId)
        );
    }

    function getSourceById(sourceType, sourceId) {
        const collectionKey =
            SOURCE_COLLECTION_KEYS[sourceType];

        if (!collectionKey) {
            return null;
        }

        return state.sources[collectionKey].find(
            source => String(source._id) === String(sourceId)
        ) || null;
    }
    // Making sure the same source card cannot be placed twice in the same day
    function isSourceAlreadyPlaced(
        sourceType,
        sourceId,
        storyDay,
        excludedPlacementId = null
    ) {
        return state.placements.some(placement => {
            if (
                String(placement.sourceType) !==
                String(sourceType)
            ) {
                return false;
            }

            if (
                String(placement.sourceId) !==
                String(sourceId)
            ) {
                return false;
            }

            if (Number(placement.storyDay) !== storyDay) {
                return false;
            }

            if (
                excludedPlacementId &&
                String(placement._id) ===
                String(excludedPlacementId)
            ) {
                return false;
            }

            return true;
        });
    }

    function replaceItem(collection, updatedItem) {
        const index = collection.findIndex(
            item =>
                String(item._id) ===
                String(updatedItem._id)
        );

        if (index === -1) {
            collection.push(updatedItem);
        } else {
            collection[index] = updatedItem;
        }
    }

    async function refreshCsrfToken() {
        const response = await fetch(
            `${API_BASE}/auth/csrf-token`,
            {
                method: "GET",
                credentials: "same-origin",
                cache: "no-store"
            }
        );

        let data;

        try {
            data = await response.json();
        } catch (error) {
            throw new Error(
                "The server returned an invalid security response."
            );
        }

        if (!response.ok || !data.csrfToken) {
            throw new Error(
                "Unable to obtain a security token. Please refresh the page."
            );
        }

        csrfToken = data.csrfToken;

        return csrfToken;
    }

    async function apiRequest(endpoint, options = {}) {
        const method = (
            options.method || "GET"
        ).toUpperCase();

        const headers = {
            ...(options.headers || {})
        };

        const requestOptions = {
            method,
            credentials: "same-origin",
            cache: "no-store",
            headers
        };

        if (options.body !== undefined) {
            headers["Content-Type"] = "application/json";

            requestOptions.body = JSON.stringify(
                options.body
            );
        }

        if (
            ["POST", "PATCH", "DELETE"].includes(method)
        ) {
            if (!csrfToken) {
                await refreshCsrfToken();
            }

            headers["X-CSRF-Token"] = csrfToken;
        }

        const response = await fetch(
            `${API_BASE}${endpoint}`,
            requestOptions
        );

        let data;

        try {
            data = await response.json();
        } catch (error) {
            throw new Error(
                "The server returned an invalid response."
            );
        }

        if (!response.ok) {
            throw new Error(
                data.message ||
                "The requested operation failed."
            );
        }

        return data;
    }

    function getTimelineEndpoint() {
        validateUniverseId();

        return (
            `/universes/${encodeURIComponent(universeId)}` +
            "/timeline"
        );
    }

    async function loadTimeline() {
        if (state.isLoading) {
            return;
        }

        state.isLoading = true;
        state.loadError = null;

        try {
            const data = await apiRequest(
                getTimelineEndpoint()
            );

            if (data.status !== "success") {
                throw new Error(
                    data.message ||
                    "Unable to retrieve Timeline data."
                );
            }

            state.events = Array.isArray(data.events)
                ? data.events
                : [];

            state.placements = Array.isArray(data.placements)
                ? data.placements
                : [];

            state.sources = {
                characters:
                    data.sources?.characters || [],

                worldArchiveEntries:
                    data.sources?.worldArchiveEntries || [],

                chapters:
                    data.sources?.chapters || []
            };

            state.isLoaded = true;

            return getState();

        } catch (error) {
            state.loadError = error.message;
            throw error;

        } finally {
            state.isLoading = false;
        }
    }

    async function createEvent({
        title,
        description = "",
        storyDay
    }) {
        validateStoryDay(storyDay);

        if (
            typeof title !== "string" ||
            title.trim().length === 0
        ) {
            throw new Error(
                "Please provide an event title."
            );
        }

        if (
            typeof description !== "string" ||
            description.trim().length > 500
        ) {
            throw new Error(
                "Event descriptions cannot exceed 500 characters."
            );
        }

        const data = await apiRequest(
            `${getTimelineEndpoint()}/events`,
            {
                method: "POST",
                body: {
                    title: title.trim(),
                    description: description.trim(),
                    storyDay
                }
            }
        );

        state.events.push(data.event);

        return data.event;
    }

    async function updateEvent(eventId, updates) {
        const allowedFields = [
            "title",
            "description",
            "storyDay"
        ];

        const updateFields = Object.keys(updates);

        if (
            updateFields.length === 0 ||
            updateFields.some(
                field => !allowedFields.includes(field)
            )
        ) {
            throw new Error(
                "Invalid event update information."
            );
        }

        if (updates.storyDay !== undefined) {
            validateStoryDay(updates.storyDay);
        }

        if (updates.title !== undefined) {
            if (
                typeof updates.title !== "string" ||
                updates.title.trim().length === 0
            ) {
                throw new Error(
                    "Please provide an event title."
                );
            }

            updates = {
                ...updates,
                title: updates.title.trim()
            };
        }

        if (updates.description !== undefined) {
            if (
                typeof updates.description !== "string" ||
                updates.description.trim().length > 500
            ) {
                throw new Error(
                    "Event descriptions cannot exceed 500 characters."
                );
            }

            updates = {
                ...updates,
                description: updates.description.trim()
            };
        }

        const data = await apiRequest(
            `${getTimelineEndpoint()}/events/` +
            encodeURIComponent(eventId),
            {
                method: "PATCH",
                body: updates
            }
        );

        replaceItem(state.events, data.event);

        return data.event;
    }

    async function deleteEvent(eventId) {
        await apiRequest(
            `${getTimelineEndpoint()}/events/` +
            encodeURIComponent(eventId),
            {
                method: "DELETE"
            }
        );

        state.events = state.events.filter(
            event =>
                String(event._id) !== String(eventId)
        );
    }

    async function createPlacement({
        sourceType,
        sourceId,
        storyDay
    }) {
        validateStoryDay(storyDay);

        if (!VALID_SOURCE_TYPES.includes(sourceType)) {
            throw new Error(
                "Unsupported source type."
            );
        }

        if (!getSourceById(sourceType, sourceId)) {
            throw new Error(
                "The selected source could not be found in this Universe."
            );
        }

        if (
            isSourceAlreadyPlaced(
                sourceType,
                sourceId,
                storyDay
            )
        ) {
            throw new Error(
                "This source is already placed on that story day."
            );
        }

        const data = await apiRequest(
            `${getTimelineEndpoint()}/placements`,
            {
                method: "POST",
                body: {
                    sourceType,
                    sourceId,
                    storyDay
                }
            }
        );

        const source = getSourceById(sourceType, sourceId);
        const placement = {
            ...data.placement,
            source: {
                _id: source._id,
                sourceType,
                title: getSourceTitleForType(sourceType, source)
            }
        };

        state.placements.push(placement);

        return placement;
    }

    async function movePlacement(
        placementId,
        destinationDay
    ) {
        validateStoryDay(destinationDay);

        const placement = getPlacementById(placementId);

        if (!placement) {
            throw new Error(
                "The source placement could not be found."
            );
        }

        if (
            Number(placement.storyDay) === destinationDay
        ) {
            return placement;
        }

        if (
            isSourceAlreadyPlaced(
                placement.sourceType,
                placement.sourceId,
                destinationDay,
                placementId
            )
        ) {
            throw new Error(
                "This source is already placed on the destination day."
            );
        }

        const data = await apiRequest(
            `${getTimelineEndpoint()}/placements/` +
            encodeURIComponent(placementId),
            {
                method: "PATCH",
                body: {
                    storyDay: destinationDay
                }
            }
        );

        const updatedPlacement = {
            ...data.placement,
            source: placement.source
        };

        replaceItem(state.placements, updatedPlacement);

        return updatedPlacement;
    }

    async function deletePlacement(placementId) {
        await apiRequest(
            `${getTimelineEndpoint()}/placements/` +
            encodeURIComponent(placementId),
            {
                method: "DELETE"
            }
        );

        state.placements = state.placements.filter(
            placement =>
                String(placement._id) !==
                String(placementId)
        );
    }

    const elements = {
        universeName: document.getElementById("universeName"),
        status: document.getElementById("timelineStatus"),

        weekLabel: document.getElementById("timelineWeekLabel"),
        previousWeek: document.getElementById("timelinePreviousWeek"),
        nextWeek: document.getElementById("timelineNextWeek"),

        days: document.getElementById("timelineDays"),

        sourceTabs: document.getElementById("timelineSourceTabs"),
        sourceSearch: document.getElementById("timelineSourceSearch"),
        sourceList: document.getElementById("timelineSourceList"),

        newEventButton: document.getElementById("timelineNewEventButton"),
        eventDialog: document.getElementById("timelineEventDialog"),
        eventForm: document.getElementById("timelineEventForm"),
        eventDialogTitle: document.getElementById("timelineEventDialogTitle"),
        eventTitle: document.getElementById("timelineEventTitle"),
        eventDescription: document.getElementById("timelineEventDescription"),
        eventStoryDay: document.getElementById("timelineEventStoryDay"),
        eventDialogError: document.getElementById("timelineEventDialogError"),
        eventDialogSave: document.getElementById("timelineEventDialogSave"),
        eventDialogClose: document.getElementById("timelineEventDialogClose"),
        eventDialogCancel: document.getElementById("timelineEventDialogCancel"),

        placementDialog: document.getElementById("timelinePlacementDialog"),
        placementForm: document.getElementById("timelinePlacementForm"),
        placementDialogTitle: document.getElementById("timelinePlacementDialogTitle"),
        placementSourceName: document.getElementById("timelinePlacementSourceName"),
        placementStoryDay: document.getElementById("timelinePlacementStoryDay"),
        placementDialogError: document.getElementById("timelinePlacementDialogError"),
        placementDialogSave: document.getElementById("timelinePlacementDialogSave"),
        placementDialogClose: document.getElementById("timelinePlacementDialogClose"),
        placementDialogCancel: document.getElementById("timelinePlacementDialogCancel")
    };

    let activeSourceType = "Character";
    let editingEventId = null;
    let placementDialogMode = "create";
    let selectedPlacementSource = null;
    let selectedPlacementId = null;
    let activeDragPayload = null;

    // Create elements safely using textContent rather than HTML strings.
    function createElement(tagName, className, text = "") {
        const element = document.createElement(tagName);

        if (className) {
            element.className = className;
        }

        if (text !== "") {
            element.textContent = text;
        }

        return element;
    }

    function showTimelineStatus(message, type = "") {
        if (!elements.status) {
            return;
        }

        elements.status.textContent = message;
        elements.status.className = "timeline-status";

        if (type) {
            elements.status.classList.add(type);
        }

        elements.status.hidden = message.length === 0;
    }

    function updateTimelineNavigationLinks() {
        if (!universeId) {
            return;
        }

        const moduleLinks = document.querySelectorAll(
            ".universe-navigation a[href$='.html']"
        );

        moduleLinks.forEach(link => {
            const moduleUrl = new URL(
                link.getAttribute("href"),
                window.location.href
            );

            moduleUrl.searchParams.set(
                "id",
                universeId
            );

            link.href =
                moduleUrl.pathname.split("/").pop() +
                moduleUrl.search;
        });
    }

    async function loadUniverseName() {
        validateUniverseId();

        const response = await fetch(
            `/api/universes/${encodeURIComponent(universeId)}`,
            {
                method: "GET",
                credentials: "same-origin",
                cache: "no-store"
            }
        );

        let data;

        try {
            data = await response.json();
        } catch (error) {
            throw new Error(
                "The selected Universe returned an invalid response."
            );
        }

        if (
            !response.ok ||
            !data.universe ||
            !data.universe.title
        ) {
            throw new Error(
                data.message ||
                "The selected Universe could not be loaded."
            );
        }

        if (elements.universeName) {
            elements.universeName.textContent =
                data.universe.title;
        }

        return data.universe;
    }

    function renderWeekNavigation() {
        const firstDay = state.currentWeekStart;
        const lastDay = firstDay + 6;

        if (elements.weekLabel) {
            elements.weekLabel.textContent =
                `Week ${getCurrentWeekNumber()} · ` +
                `Days ${firstDay}–${lastDay}`;
        }

        if (elements.previousWeek) {
            elements.previousWeek.disabled =
                state.currentWeekStart === 1;
        }

        if (elements.nextWeek) {
            elements.nextWeek.disabled = false;
        }
    }

    function createTimelineEventCard(event) {
        const card = createElement(
            "article",
            "timeline-card timeline-event-card"
        );

        card.dataset.eventId = event._id;

        const title = createElement(
            "h4",
            "timeline-card-title",
            event.title
        );

        card.appendChild(title);

        if (
            typeof event.description === "string" &&
            event.description.trim().length > 0
        ) {
            card.appendChild(
                createElement(
                    "p",
                    "timeline-card-description",
                    event.description
                )
            );
        }

        const actions = createElement(
            "div",
            "timeline-card-actions"
        );

        const editButton = createElement(
            "button",
            "",
            "Edit"
        );
        editButton.type = "button";
        editButton.setAttribute(
            "aria-label",
            `Edit event: ${event.title}`
        );
        editButton.addEventListener("click", () => {
            openEditEventDialog(event._id);
        });

        const deleteButton = createElement(
            "button",
            "danger-text-button",
            "Delete"
        );
        deleteButton.type = "button";
        deleteButton.setAttribute(
            "aria-label",
            `Delete event: ${event.title}`
        );
        deleteButton.addEventListener("click", () => {
            handleDeleteEvent(event._id);
        });

        actions.append(editButton, deleteButton);
        card.appendChild(actions);

        return card;
    }

    function createTimelinePlacementCard(placement) {
        const card = createElement(
            "article",
            "timeline-card timeline-placement-card"
        );

        card.dataset.placementId = placement._id;

        const sourceTitle =
            placement.source?.title || "Unavailable source";

        const sourceTypeLabels = {
            Character: "Character",
            WorldArchiveEntry: "World Archive",
            Chapter: "Chapter"
        };

        card.appendChild(
            createElement(
                "span",
                "timeline-placement-type",
                sourceTypeLabels[placement.sourceType] ||
                "Source"
            )
        );

        card.appendChild(
            createElement(
                "h4",
                "timeline-card-title",
                sourceTitle
            )
        );

        card.draggable = true;
        card.setAttribute(
            "aria-label",
            `${sourceTitle}, placed on Story Day ${placement.storyDay}. Draggable.`
        );

        const actions = createElement("div", "timeline-card-actions");

        const moveButton = createElement("button", "", "Move to Day");
        moveButton.type = "button";
        moveButton.setAttribute(
            "aria-label",
            `Move ${sourceTitle} to another story day`
        );
        moveButton.addEventListener("click", () => {
            openPlacementDialog("move", { placementId: placement._id });
        });

        const removeButton = createElement(
            "button",
            "danger-text-button",
            "Remove"
        );
        removeButton.type = "button";
        removeButton.setAttribute(
            "aria-label",
            `Remove ${sourceTitle} from the Timeline`
        );
        removeButton.addEventListener("click", () => {
            handleDeletePlacement(placement._id);
        });

        actions.append(moveButton, removeButton);
        card.appendChild(actions);

        return card;
    }

    function renderTimelineDays() {
        if (!elements.days) {
            return;
        }

        elements.days.replaceChildren();

        getWeekDays().forEach(storyDay => {
            const day = createElement(
                "section",
                "timeline-day"
            );

            day.dataset.storyDay = storyDay;

            day.setAttribute(
                "aria-label",
                `Story Day ${storyDay}`
            );

            const header = createElement(
                "header",
                "timeline-day-header"
            );

            header.appendChild(
                createElement(
                    "strong",
                    "",
                    `Day ${storyDay}`
                )
            );

            const content = createElement(
                "div",
                "timeline-day-content"
            );

            content.dataset.storyDay = storyDay;
            content.addEventListener("dragover", handleTimelineDragOver);
            content.addEventListener("dragleave", handleTimelineDragLeave);
            content.addEventListener("drop", handleTimelineDrop);

            const dayEvents = state.events.filter(
                event => Number(event.storyDay) === storyDay
            );

            const dayPlacements = state.placements.filter(
                placement =>
                    Number(placement.storyDay) === storyDay
            );

            dayEvents.forEach(event => {
                content.appendChild(
                    createTimelineEventCard(event)
                );
            });

            dayPlacements.forEach(placement => {
                content.appendChild(
                    createTimelinePlacementCard(placement)
                );
            });

            if (
                dayEvents.length === 0 &&
                dayPlacements.length === 0
            ) {
                content.appendChild(
                    createElement(
                        "p",
                        "timeline-day-empty",
                        "No items"
                    )
                );
            }

            day.appendChild(header);
            day.appendChild(content);

            elements.days.appendChild(day);
        });

        renderWeekNavigation();
    }

    function getActiveSourceCollection() {
        const collectionKey =
            SOURCE_COLLECTION_KEYS[activeSourceType];

        return collectionKey
            ? state.sources[collectionKey]
            : [];
    }


    function getSourceTitleForType(sourceType, source) {
        if (!source) {
            return "Unavailable source";
        }

        if (sourceType === "Character") {
            return source.name || "Untitled Character";
        }

        if (sourceType === "WorldArchiveEntry") {
            return source.title || "Untitled World Archive Entry";
        }

        if (sourceType === "Chapter") {
            return source.title || "Untitled Chapter";
        }

        return "Untitled Record";
    }

    function getSourceTitle(source) {
        return getSourceTitleForType(activeSourceType, source);
    }

    function renderSourceTabs() {
        if (!elements.sourceTabs) {
            return;
        }

        const tabs = elements.sourceTabs.querySelectorAll(
            "[data-source-type]"
        );

        tabs.forEach(tab => {
            const isActive =
                tab.dataset.sourceType === activeSourceType;

            tab.classList.toggle("active", isActive);

            tab.setAttribute(
                "aria-selected",
                String(isActive)
            );

            tab.tabIndex = isActive ? 0 : -1;
        });

        const activeTab = Array.from(tabs).find(
            tab =>
                tab.dataset.sourceType === activeSourceType
        );

        if (activeTab && elements.sourceList) {
            elements.sourceList.setAttribute(
                "aria-labelledby",
                activeTab.id
            );
        }
    }

    function renderSourceList() {
        if (!elements.sourceList) {
            return;
        }

        elements.sourceList.replaceChildren();

        const searchTerm = (
            elements.sourceSearch?.value || ""
        ).trim().toLowerCase();

        const filteredSources =
            getActiveSourceCollection().filter(source => {
                return getSourceTitle(source)
                    .toLowerCase()
                    .includes(searchTerm);
            });

        if (filteredSources.length === 0) {
            const emptyMessage = searchTerm
                ? "No records match your search."
                : "No records available in this category.";

            elements.sourceList.appendChild(
                createElement(
                    "p",
                    "timeline-source-empty",
                    emptyMessage
                )
            );

            return;
        }

        filteredSources.forEach(source => {
            const card = createElement(
                "article",
                "timeline-source-card"
            );

            card.dataset.sourceId = source._id;
            card.dataset.sourceType = activeSourceType;

            const sourceTitle = getSourceTitle(source);

            card.appendChild(
                createElement("h4", "", sourceTitle)
            );

            card.draggable = true;
            card.setAttribute(
                "aria-label",
                `${sourceTitle}. Draggable to a Timeline day.`
            );

            const addButton = createElement(
                "button",
                "secondary-button",
                "Add to Timeline"
            );
            addButton.type = "button";
            addButton.addEventListener("click", () => {
                openPlacementDialog("create", {
                    sourceType: activeSourceType,
                    sourceId: source._id
                });
            });

            card.appendChild(addButton);
            elements.sourceList.appendChild(card);
        });
    }

    function renderSourcePanel() {
        renderSourceTabs();
        renderSourceList();
    }

    function renderTimeline() {
        renderTimelineDays();
        renderSourcePanel();
    }

    function clearPlacementDialogError() {
        elements.placementDialogError.textContent = "";
        elements.placementDialogError.hidden = true;
    }


    function showPlacementDialogError(message) {
        elements.placementDialogError.textContent = message;
        elements.placementDialogError.hidden = false;
    }

    function openPlacementDialog(mode, details) {
        if (!elements.placementDialog || !elements.placementForm) {
            showTimelineStatus(
                "The placement editor is unavailable. Please refresh the page.",
                "error"
            );
            return;
        }

        clearPlacementDialogError();
        elements.placementForm.reset();
        placementDialogMode = mode;

        if (mode === "move") {
            const placement = getPlacementById(details.placementId);

            if (!placement) {
                showTimelineStatus(
                    "That source placement could not be found. Please refresh the Timeline.",
                    "error"
                );
                return;
            }

            selectedPlacementId = String(placement._id);
            selectedPlacementSource = {
                sourceType: placement.sourceType,
                sourceId: String(placement.sourceId)
            };

            elements.placementDialogTitle.textContent = "Move Source Placement";
            elements.placementSourceName.textContent =
                placement.source?.title || "Selected source";
            elements.placementStoryDay.value = placement.storyDay;
            elements.placementDialogSave.textContent = "Move Placement";
        } else {
            selectedPlacementId = null;
            selectedPlacementSource = {
                sourceType: details.sourceType,
                sourceId: String(details.sourceId)
            };

            const source = getSourceById(
                details.sourceType,
                details.sourceId
            );

            if (!source) {
                showTimelineStatus(
                    "The selected source could not be found in this Universe.",
                    "error"
                );
                return;
            }

            elements.placementDialogTitle.textContent = "Add to Timeline";
            elements.placementSourceName.textContent =
                getSourceTitleForType(details.sourceType, source);
            elements.placementStoryDay.value = state.currentWeekStart;
            elements.placementDialogSave.textContent = "Add to Timeline";
        }

        elements.placementDialogSave.disabled = false;
        elements.placementDialog.showModal();
        elements.placementStoryDay.focus();
        elements.placementStoryDay.select();
    }

    function closePlacementDialog() {
        if (elements.placementDialog?.open) {
            elements.placementDialog.close();
        }

        selectedPlacementSource = null;
        selectedPlacementId = null;
    }

    async function handlePlacementDialogSubmit(event) {
        event.preventDefault();
        clearPlacementDialogError();

        const storyDay = Number(elements.placementStoryDay.value);

        if (!Number.isInteger(storyDay) || storyDay < 1) {
            showPlacementDialogError(
                "Story day must be a positive whole number."
            );
            elements.placementStoryDay.focus();
            return;
        }

        if (!selectedPlacementSource) {
            showPlacementDialogError(
                "The source record could not be identified. Please close and try again."
            );
            return;
        }

        const isMoving = placementDialogMode === "move";
        const placementId = selectedPlacementId;

        elements.placementDialogSave.disabled = true;
        elements.placementDialogSave.textContent =
            isMoving ? "Moving..." : "Adding...";

        try {
            if (isMoving) {
                await movePlacement(placementId, storyDay);
            } else {
                await createPlacement({
                    ...selectedPlacementSource,
                    storyDay
                });
            }

            goToWeekContainingDay(storyDay);
            renderTimeline();
            closePlacementDialog();

            showTimelineStatus(
                isMoving
                    ? `Source placement moved to Story Day ${storyDay}.`
                    : `Source added to Story Day ${storyDay}.`,
                "success"
            );

        } catch (error) {
            showPlacementDialogError(
                error.message ||
                (isMoving
                    ? "Unable to move this source placement."
                    : "Unable to add this source to the Timeline.")
            );

        } finally {
            elements.placementDialogSave.disabled = false;
            elements.placementDialogSave.textContent =
                isMoving ? "Move Placement" : "Add to Timeline";
        }
    }

    async function handleDeletePlacement(placementId) {
        const placement = getPlacementById(placementId);

        if (!placement) {
            showTimelineStatus(
                "That source placement could not be found. Please refresh the Timeline.",
                "error"
            );
            return;
        }

        const sourceTitle = placement.source?.title || "this source";
        const confirmed = window.confirm(
            `Remove “${sourceTitle}” from Story Day ${placement.storyDay}? The original source record will not be deleted.`
        );

        if (!confirmed) {
            return;
        }

        try {
            await deletePlacement(placementId);
            renderTimelineDays();

            showTimelineStatus(
                `“${sourceTitle}” was removed from the Timeline. The original source remains unchanged.`,
                "success"
            );

        } catch (error) {
            showTimelineStatus(
                error.message || "Unable to remove the source placement.",
                "error"
            );
        }
    }

    function getDragPayload(event) {
        const rawPayload =
            event.dataTransfer.getData("application/x-cas-timeline-item") ||
            event.dataTransfer.getData("text/plain");

        if (!rawPayload) {
            return activeDragPayload;
        }

        try {
            const payload = JSON.parse(rawPayload);

            if (
                payload.kind === "source" &&
                VALID_SOURCE_TYPES.includes(payload.sourceType) &&
                payload.sourceId
            ) {
                return payload;
            }

            if (
                payload.kind === "placement" &&
                payload.placementId
            ) {
                return payload;
            }

        } catch (error) {
            return null;
        }

        return null;
    }

    function handleTimelineDragStart(event) {
        const sourceCard = event.target.closest(".timeline-source-card");
        const placementCard = event.target.closest(".timeline-placement-card");
        let payload;

        if (sourceCard) {
            payload = {
                kind: "source",
                sourceType: sourceCard.dataset.sourceType,
                sourceId: sourceCard.dataset.sourceId
            };
        } else if (placementCard) {
            payload = {
                kind: "placement",
                placementId: placementCard.dataset.placementId
            };
        } else {
            return;
        }

        if (
            (payload.kind === "source" && !payload.sourceId) ||
            (payload.kind === "placement" && !payload.placementId)
        ) {
            event.preventDefault();
            return;
        }

        activeDragPayload = payload;

        event.dataTransfer.effectAllowed =
            payload.kind === "source" ? "copy" : "move";

        const serialized = JSON.stringify(payload);
        event.dataTransfer.setData(
            "application/x-cas-timeline-item",
            serialized
        );
        event.dataTransfer.setData("text/plain", serialized);

        (sourceCard || placementCard).classList.add("dragging");
    }

    function handleTimelineDragEnd(event) {
        const card = event.target.closest(
            ".timeline-source-card, .timeline-placement-card"
        );
        card?.classList.remove("dragging");
        activeDragPayload = null;

        document.querySelectorAll(".timeline-day-content.drag-over")
            .forEach(day => day.classList.remove("drag-over"));
    }

    function handleTimelineDragOver(event) {
        const payload = getDragPayload(event);

        if (!payload) {
            return;
        }

        event.preventDefault();
        event.dataTransfer.dropEffect =
            payload.kind === "source" ? "copy" : "move";
        event.currentTarget.classList.add("drag-over");
    }

    function handleTimelineDragLeave(event) {
        if (event.currentTarget.contains(event.relatedTarget)) {
            return;
        }

        event.currentTarget.classList.remove("drag-over");
    }

    async function handleTimelineDrop(event) {
        event.preventDefault();

        const dayElement = event.currentTarget;
        dayElement.classList.remove("drag-over");

        const destinationDay = Number(dayElement.dataset.storyDay);
        const payload = getDragPayload(event);

        if (!payload) {
            return;
        }

        try {
            if (payload.kind === "source") {
                await createPlacement({
                    sourceType: payload.sourceType,
                    sourceId: payload.sourceId,
                    storyDay: destinationDay
                });

                showTimelineStatus(
                    `Source added to Story Day ${destinationDay}.`,
                    "success"
                );
            } else {
                if (!getPlacementById(payload.placementId)) {
                    throw new Error(
                        "That source placement could not be found. Please refresh the Timeline."
                    );
                }

                await movePlacement(payload.placementId, destinationDay);

                showTimelineStatus(
                    `Source placement moved to Story Day ${destinationDay}.`,
                    "success"
                );
            }

            renderTimelineDays();

        } catch (error) {
            showTimelineStatus(
                error.message ||
                "Unable to place this source on the selected story day.",
                "error"
            );
        }
    }

    function initialiseTimelineDragAndDrop() {
        document.addEventListener("dragstart", handleTimelineDragStart);
        document.addEventListener("dragend", handleTimelineDragEnd);
    }

    function clearEventDialogError() {
        if (!elements.eventDialogError) {
            return;
        }

        elements.eventDialogError.textContent = "";
        elements.eventDialogError.hidden = true;
    }

    function showEventDialogError(message) {
        if (!elements.eventDialogError) {
            return;
        }

        elements.eventDialogError.textContent = message;
        elements.eventDialogError.hidden = false;
    }

    function setEventDialogMode(mode, eventRecord = null) {
        editingEventId = mode === "edit" && eventRecord
            ? String(eventRecord._id)
            : null;

        elements.eventForm.reset();
        clearEventDialogError();

        if (editingEventId) {
            elements.eventTitle.value = eventRecord.title || "";
            elements.eventDescription.value =
                eventRecord.description || "";
            elements.eventStoryDay.value = eventRecord.storyDay;
            elements.eventDialogTitle.textContent =
                "Edit Timeline Event";
            elements.eventDialogSave.textContent = "Save Changes";
        } else {
            elements.eventStoryDay.value = state.currentWeekStart;
            elements.eventDialogTitle.textContent =
                "New Timeline Event";
            elements.eventDialogSave.textContent = "Create Event";
        }

        elements.eventDialogSave.disabled = false;
        elements.eventDialog.showModal();
        elements.eventTitle.focus();
    }

    function openNewEventDialog() {
        if (!elements.eventDialog || !elements.eventForm) {
            showTimelineStatus(
                "The event editor is unavailable. Please refresh the page.",
                "error"
            );
            return;
        }

        setEventDialogMode("create");
    }

    function openEditEventDialog(eventId) {
        const eventRecord = getEventById(eventId);

        if (!eventRecord) {
            showTimelineStatus(
                "That Timeline event could not be found. Please refresh the Timeline.",
                "error"
            );
            return;
        }

        if (!elements.eventDialog || !elements.eventForm) {
            showTimelineStatus(
                "The event editor is unavailable. Please refresh the page.",
                "error"
            );
            return;
        }

        setEventDialogMode("edit", eventRecord);
    }

    function closeEventDialog() {
        if (elements.eventDialog?.open) {
            elements.eventDialog.close();
        }

        editingEventId = null;
    }

    async function handleCreateEventSubmit(event) {
        event.preventDefault();
        clearEventDialogError();

        const title = elements.eventTitle.value.trim();
        const description = elements.eventDescription.value.trim();
        const storyDay = Number(elements.eventStoryDay.value);

        if (!title) {
            showEventDialogError("Please provide an event title.");
            elements.eventTitle.focus();
            return;
        }

        if (description.length > 500) {
            showEventDialogError(
                "The event description cannot exceed 500 characters."
            );
            elements.eventDescription.focus();
            return;
        }

        if (!Number.isInteger(storyDay) || storyDay < 1) {
            showEventDialogError(
                "Story day must be a positive whole number."
            );
            elements.eventStoryDay.focus();
            return;
        }

        const isEditing = Boolean(editingEventId);
        const targetEventId = editingEventId;
        const originalTitle = isEditing
            ? getEventById(targetEventId)?.title
            : null;

        elements.eventDialogSave.disabled = true;
        elements.eventDialogSave.textContent =
            isEditing ? "Saving..." : "Creating...";

        try {
            if (isEditing) {
                await updateEvent(targetEventId, {
                    title,
                    description,
                    storyDay
                });
            } else {
                await createEvent({
                    title,
                    description,
                    storyDay
                });
            }

            goToWeekContainingDay(storyDay);
            renderTimelineDays();
            closeEventDialog();

            showTimelineStatus(
                isEditing
                    ? `“${title}” was updated.`
                    : `“${title}” was added to Story Day ${storyDay}.`,
                "success"
            );

        } catch (error) {
            showEventDialogError(
                error.message ||
                (isEditing
                    ? "Unable to update the Timeline event."
                    : "Unable to create the Timeline event.")
            );

        } finally {
            elements.eventDialogSave.disabled = false;
            elements.eventDialogSave.textContent =
                isEditing ? "Save Changes" : "Create Event";
        }
    }

    async function handleDeleteEvent(eventId) {
        const eventRecord = getEventById(eventId);

        if (!eventRecord) {
            showTimelineStatus(
                "That Timeline event could not be found. Please refresh the Timeline.",
                "error"
            );
            return;
        }

        const confirmed = window.confirm(
            `Delete “${eventRecord.title}” from the Timeline? This cannot be undone.`
        );

        if (!confirmed) {
            return;
        }

        try {
            await deleteEvent(eventId);
            renderTimelineDays();

            showTimelineStatus(
                `“${eventRecord.title}” was deleted.`,
                "success"
            );

        } catch (error) {
            showTimelineStatus(
                error.message ||
                "Unable to delete the Timeline event.",
                "error"
            );
        }
    }

    function initialiseTimelineControls() {
        if (elements.newEventButton) {
            elements.newEventButton.addEventListener(
                "click",
                openNewEventDialog
            );
        }

        if (elements.eventForm) {
            elements.eventForm.addEventListener(
                "submit",
                handleCreateEventSubmit
            );
        }

        [elements.eventDialogClose, elements.eventDialogCancel].forEach(
            button => {
                button?.addEventListener("click", closeEventDialog);
            }
        );

        elements.placementForm?.addEventListener(
            "submit",
            handlePlacementDialogSubmit
        );

        [
            elements.placementDialogClose,
            elements.placementDialogCancel
        ].forEach(button => {
            button?.addEventListener("click", closePlacementDialog);
        });

        if (elements.previousWeek) {
            elements.previousWeek.addEventListener(
                "click",
                () => {
                    goToPreviousWeek();
                    renderTimelineDays();
                }
            );
        }

        if (elements.nextWeek) {
            elements.nextWeek.addEventListener(
                "click",
                () => {
                    goToNextWeek();
                    renderTimelineDays();
                }
            );
        }

        if (elements.sourceTabs) {
            elements.sourceTabs.addEventListener(
                "click",
                event => {
                    const tab = event.target.closest(
                        "[data-source-type]"
                    );

                    if (!tab) {
                        return;
                    }

                    activeSourceType =
                        tab.dataset.sourceType;

                    if (
                        !VALID_SOURCE_TYPES.includes(
                            activeSourceType
                        )
                    ) {
                        return;
                    }

                    renderSourcePanel();
                }
            );
        }

        if (elements.sourceTabs) {
            elements.sourceTabs.addEventListener(
                "keydown",
                event => {
                    const currentTab = event.target.closest(
                        '[role="tab"][data-source-type]'
                    );

                    if (!currentTab) {
                        return;
                    }

                    const tabs = Array.from(
                        elements.sourceTabs.querySelectorAll(
                            '[role="tab"][data-source-type]'
                        )
                    );

                    const currentIndex = tabs.indexOf(currentTab);

                    if (currentIndex === -1 || tabs.length === 0) {
                        return;
                    }

                    let nextIndex = currentIndex;

                    switch (event.key) {
                        case "ArrowRight":
                            nextIndex = (currentIndex + 1) % tabs.length;
                            break;

                        case "ArrowLeft":
                            nextIndex =
                                (currentIndex - 1 + tabs.length) % tabs.length;
                            break;

                        case "Home":
                            nextIndex = 0;
                            break;

                        case "End":
                            nextIndex = tabs.length - 1;
                            break;

                        default:
                            return;
                    }

                    event.preventDefault();

                    const nextTab = tabs[nextIndex];
                    const nextSourceType = nextTab.dataset.sourceType;

                    if (!VALID_SOURCE_TYPES.includes(nextSourceType)) {
                        return;
                    }

                    activeSourceType = nextSourceType;
                    renderSourcePanel();
                    nextTab.focus();
                }
            );
        }

        if (elements.sourceSearch) {
            elements.sourceSearch.addEventListener(
                "input",
                renderSourceList
            );
        }
    }

    async function initialiseTimeline() {
    try {
        validateUniverseId();

        updateTimelineNavigationLinks();

        initialiseTimelineControls();
        initialiseTimelineDragAndDrop();

        showTimelineStatus(
            "Loading Timeline...",
            ""
        );

        await loadUniverseName();
        await loadTimeline();

        renderTimeline();

        showTimelineStatus("");

    } catch (error) {
            console.error(
                "Timeline initialisation failed:",
                error
            );

            showTimelineStatus(
                error.message ||
                "Unable to load the Timeline.",
                "error"
            );
        }
    }

    function getState() {
        return {
            events: [...state.events],

            placements: [...state.placements],

            sources: {
                characters: [...state.sources.characters],

                worldArchiveEntries: [
                    ...state.sources.worldArchiveEntries
                ],

                chapters: [...state.sources.chapters]
            },

            currentWeekStart: state.currentWeekStart,

            currentWeekNumber: getCurrentWeekNumber(),

            weekDays: getWeekDays(),

            isLoading: state.isLoading,

            isLoaded: state.isLoaded,

            loadError: state.loadError
        };
    }

    window.CreativeAuthoringTimeline = {
        loadTimeline,

        getState,

        getWeekDays,
        getCurrentWeekNumber,
        goToNextWeek,
        goToPreviousWeek,
        goToWeekContainingDay,

        getEventById,
        getPlacementById,
        getSourceById,
        isSourceAlreadyPlaced,

        createEvent,
        updateEvent,
        deleteEvent,

        createPlacement,
        movePlacement,
        deletePlacement,

        openPlacementDialog,
        handleDeletePlacement,

        renderTimeline,
        renderTimelineDays,
        renderSourcePanel,
        renderSourceList,
        initialiseTimeline
    };
    document.addEventListener(
        "DOMContentLoaded",
        initialiseTimeline
    );
})();