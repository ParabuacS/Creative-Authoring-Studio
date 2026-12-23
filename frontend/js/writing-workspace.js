(function () {
    "use strict";

    const API_BASE = "/api";

    const CHAPTER_STATUSES = [
        "Draft",
        "In Progress",
        "Complete"
    ];

    const DRAFT_SAVE_DELAY = 800;

    const ALLOWED_EDITOR_TAGS = [
        "P",
        "BR",
        "STRONG",
        "B",
        "EM",
        "I",
        "U",
        "UL",
        "OL",
        "LI"
    ];

    const universeId = new URLSearchParams(
        window.location.search
    ).get("id");

    let currentUser = null;
    let currentChapterId = null;
    let currentChapter = null;

    let chapters = [];

    let csrfToken = null;

    let isInitialised = false;
    let isLoadingChapter = false;
    let isSaving = false;
    let hasUnsavedChanges = false;

    let draftSaveTimer = null;
    let draggedChapterId = null;

    let lastServerSaveTime = null;

    // Tracks edits made while a server save is in progress.
    let editRevision = 0;

    const elements = {
        workspace: document.getElementById(
            "writingWorkspaceScreen"
        ),

        universeName: document.getElementById(
            "currentUniverseName"
        ),

        totalChapterCount: document.getElementById(
            "totalChapterCount"
        ),

        totalUniverseWordCount: document.getElementById(
            "totalUniverseWordCount"
        ),

        chapterList: document.getElementById(
            "chapterList"
        ),

        addChapterButton: document.getElementById(
            "addChapterButton"
        ),

        chapterCount: document.getElementById(
            "chapterCount"
        ),

        manuscriptWordCount: document.getElementById(
            "manuscriptWordCount"
        ),

        chapterTitle: document.getElementById(
            "chapterTitle"
        ),

        chapterNumber: document.getElementById(
            "chapterNumber"
        ),

        chapterContentEditor: document.getElementById(
            "chapterContentEditor"
        ),

        chapterWordCount: document.getElementById(
            "chapterWordCount"
        ),

        chapterWordCountFooter: document.getElementById(
            "chapterWordCountFooter"
        ),

        copyChapterButton: document.getElementById(
            "copyChapterButton"
        ),

        importChapterButton: document.getElementById(
            "importChapterButton"
        ),

        chapterFileInput: document.getElementById(
            "chapterFileInput"
        ),

        saveChapterButton: document.getElementById(
            "saveChapterButton"
        ),

        chapterSaveStatus: document.getElementById(
            "chapterSaveStatus"
        ),

        formatBoldButton: document.getElementById(
            "formatBoldButton"
        ),

        formatItalicButton: document.getElementById(
            "formatItalicButton"
        ),

        formatUnderlineButton: document.getElementById(
            "formatUnderlineButton"
        ),

        formatBulletListButton: document.getElementById(
            "formatBulletListButton"
        ),

        formatNumberedListButton: document.getElementById(
            "formatNumberedListButton"
        ),

        storyNotesEditor: document.getElementById(
            "storyNotesEditor"
        ),

        copyStoryNotesButton: document.getElementById(
            "copyStoryNotesButton"
        ),

        importStoryNotesButton: document.getElementById(
            "importStoryNotesButton"
        ),

        storyNotesFileInput: document.getElementById(
            "storyNotesFileInput"
        ),

        storyNotesSaveStatus: document.getElementById(
            "storyNotesSaveStatus"
        ),

        detailChapterTitle: document.getElementById(
            "detailChapterTitle"
        ),

        detailChapterNumber: document.getElementById(
            "detailChapterNumber"
        ),

        detailChapterStatus: document.getElementById(
            "detailChapterStatus"
        ),

        detailChapterWordCount: document.getElementById(
            "detailChapterWordCount"
        ),

        storyNotesTab: document.getElementById(
            "storyNotesTab"
        ),

        chapterDetailsTab: document.getElementById(
            "chapterDetailsTab"
        ),

        storyNotesPanel: document.getElementById(
            "storyNotesPanel"
        ),

        chapterDetailsPanel: document.getElementById(
            "chapterDetailsPanel"
        ),

        deleteChapterButton: document.getElementById(
            "deleteChapterButton"
        ),

        workspaceNotification: document.getElementById(
            "workspaceNotification"
        )
    };

        function validateRequiredElements() {
        const requiredElements = [
            "workspace",
            "chapterList",
            "addChapterButton",
            "chapterContentEditor",
            "storyNotesEditor",
            "saveChapterButton"
        ];

        const missingElements = requiredElements.filter(
            name => !elements[name]
        );

        if (missingElements.length > 0) {
            console.error(
                "Writing Workspace is missing required HTML elements:",
                missingElements
            );

            return false;
        }

        return true;
    }


    // Preserve the selected Universe ID in all Workspace module links.
    function updateWritingWorkspaceNavigationLinks() {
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

    function showNotification(message, isError = false) {
        const notification = elements.workspaceNotification;

        if (!notification) {
            console.log(message);
            return;
        }

        notification.textContent = message;

        notification.hidden = false;

        notification.classList.toggle(
            "error",
            isError
        );

        notification.classList.add("visible");

        window.clearTimeout(
            notification.notificationTimer
        );

        notification.notificationTimer = window.setTimeout(
            () => {
                notification.classList.remove("visible");
                notification.hidden = true;
            },
            3500
        );
    }


    function setSaveStatus(message, isError = false) {
        if (elements.chapterSaveStatus) {
            elements.chapterSaveStatus.textContent = message;

            elements.chapterSaveStatus.classList.toggle(
                "error",
                isError
            );
        }

        if (elements.storyNotesSaveStatus) {
            elements.storyNotesSaveStatus.textContent = message;

            elements.storyNotesSaveStatus.classList.toggle(
                "error",
                isError
            );
        }
    }


    function formatNumber(number) {
        return Number(number || 0).toLocaleString();
    }


    function getChapterNumber(chapterId) {
        return chapters.findIndex(
            chapter => String(chapter._id) === String(chapterId)
        ) + 1;
    }


    function getChapterById(chapterId) {
        return chapters.find(
            chapter => String(chapter._id) === String(chapterId)
        );
    }


    function getChapterWordCount(content) {
        const temporaryElement = document.createElement("div");

        temporaryElement.innerHTML = content || "";

        const text = temporaryElement.textContent
            .replace(/\u00a0/g, " ")
            .trim();

        if (!text) {
            return 0;
        }

        return text.split(/\s+/).length;
    }


    function getPlainTextFromEditor(editor) {
        return editor ? editor.innerText : "";
    }

    function sanitiseEditorContent(html) {
        const template = document.createElement("template");

        template.innerHTML = html || "";

        function cleanNode(parent) {
            Array.from(parent.childNodes).forEach(node => {
                if (node.nodeType === Node.COMMENT_NODE) {
                    node.remove();
                    return;
                }

                if (node.nodeType !== Node.ELEMENT_NODE) {
                    return;
                }

                if (!ALLOWED_EDITOR_TAGS.includes(node.tagName)) {
                    const fragment = document.createDocumentFragment();

                    while (node.firstChild) {
                        fragment.appendChild(node.firstChild);
                    }

                    node.replaceWith(fragment);

                    return;
                }

                Array.from(node.attributes).forEach(attribute => {
                    node.removeAttribute(attribute.name);
                });

                cleanNode(node);
            });
        }

        cleanNode(template.content);

        return template.innerHTML;
    }

    async function apiRequest(endpoint, options = {}) {
        const requestOptions = {
            method: options.method || "GET",

            credentials: "same-origin",

            cache: "no-store",

            headers: {
                ...(options.headers || {})
            }
        };

        if (options.body !== undefined) {
            requestOptions.headers["Content-Type"] =
                "application/json";

            requestOptions.body = JSON.stringify(options.body);
        }

        if (
            ["POST", "PATCH", "DELETE"].includes(
                requestOptions.method
            )
        ) {
            if (!csrfToken) {
                await refreshCsrfToken();
            }

            requestOptions.headers["X-CSRF-Token"] = csrfToken;
        }

        const response = await fetch(
            `${API_BASE}${endpoint}`,
            requestOptions
        );

        let data = {};

        try {
            data = await response.json();
        } catch (error) {
            throw new Error(
                "The server returned an invalid response."
            );
        }

        if (!response.ok) {
            throw new Error(
                data.message || "The requested operation failed."
            );
        }

        return data;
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

        const data = await response.json();

        if (!response.ok || !data.csrfToken) {
            throw new Error(
                "Unable to obtain a security token. Please refresh the page."
            );
        }

        csrfToken = data.csrfToken;

        return csrfToken;
    }


    async function verifyAuthentication() {
        const data = await apiRequest("/auth/me");

        if (!data.user || !data.user.id) {
            throw new Error(
                "Your session could not be verified."
            );
        }

        currentUser = data.user;

        return currentUser;
    }

    function getDraftStorageKey() {
        return [
            "cas_writing_drafts",
            currentUser.id,
            universeId
        ].join("_");
    }


    function getAllLocalDrafts() {
        try {
            const rawDrafts = localStorage.getItem(
                getDraftStorageKey()
            );

            return rawDrafts
                ? JSON.parse(rawDrafts)
                : {};
        } catch (error) {
            console.error(
                "Unable to read local writing drafts:",
                error.message
            );

            return {};
        }
    }


    function saveLocalDraft(chapterId, draft) {
        if (!currentUser || !chapterId) {
            return;
        }

        try {
            const drafts = getAllLocalDrafts();

            drafts[chapterId] = {
                chapterId,

                title: draft.title,

                content: draft.content,

                note: draft.note,

                status: draft.status,

                localUpdatedAt: Date.now(),

                serverUpdatedAt: draft.serverUpdatedAt || null
            };

            localStorage.setItem(
                getDraftStorageKey(),
                JSON.stringify(drafts)
            );
        } catch (error) {
            console.error(
                "Unable to save local draft:",
                error.message
            );

            showNotification(
                "Local draft backup failed. Check your browser storage.",
                true
            );
        }
    }


    function getLocalDraft(chapterId) {
        const drafts = getAllLocalDrafts();

        return drafts[chapterId] || null;
    }


    function removeLocalDraft(chapterId) {
        if (!currentUser || !chapterId) {
            return;
        }

        const drafts = getAllLocalDrafts();

        delete drafts[chapterId];

        try {
            localStorage.setItem(
                getDraftStorageKey(),
                JSON.stringify(drafts)
            );
        } catch (error) {
            console.error(
                "Unable to update local draft storage:",
                error.message
            );
        }
    }


    function scheduleLocalDraftSave() {
        if (
            !currentChapterId ||
            isLoadingChapter ||
            !currentChapter
        ) {
            return;
        }

        // Every new edit advances the revision.
        editRevision += 1;

        hasUnsavedChanges = true;

        setSaveStatus("Unsaved changes");

        window.clearTimeout(draftSaveTimer);

        draftSaveTimer = window.setTimeout(() => {
            saveCurrentDraftLocally();
        }, DRAFT_SAVE_DELAY);
    }


    function saveCurrentDraftLocally() {
        if (
            !currentChapterId ||
            !currentChapter ||
            isLoadingChapter
        ) {
            return;
        }

        const content = sanitiseEditorContent(
            elements.chapterContentEditor.innerHTML
        );

        const note = elements.storyNotesEditor.value;

        const status = elements.detailChapterStatus
            ? elements.detailChapterStatus.value
            : currentChapter.status;

        saveLocalDraft(currentChapterId, {
            title: currentChapter.title,
            content,
            note,
            status,
            serverUpdatedAt: lastServerSaveTime
        });
    }


    function recoverLocalDraft(chapter) {
        const draft = getLocalDraft(String(chapter._id));

        if (!draft) {
            return chapter;
        }

        const localTime = Number(draft.localUpdatedAt || 0);

        const serverTime = chapter.updatedAt
            ? new Date(chapter.updatedAt).getTime()
            : 0;

        const draftIsNewer = localTime > serverTime;

        const contentDiffers =
            draft.content !== chapter.content ||
            draft.note !== chapter.note ||
            draft.status !== chapter.status;

        if (!draftIsNewer || !contentDiffers) {
            if (!contentDiffers) {
                removeLocalDraft(String(chapter._id));
            }

            return chapter;
        }

        const shouldRecover = window.confirm(
            "A newer unsaved local draft was found for this Chapter.\n\n" +
            "Would you like to recover it?\n\n" +
            "Choose Cancel to use the version currently saved in MongoDB."
        );

        if (!shouldRecover) {
            removeLocalDraft(String(chapter._id));
            return chapter;
        }

        return {
            ...chapter,

            content: draft.content,

            note: draft.note,

            status: draft.status
        };
    }

    async function loadChapters() {
        const data = await apiRequest(
            `/universes/${universeId}/chapters`
        );

        chapters = Array.isArray(data.chapters)
            ? data.chapters
            : [];

        renderChapterList();

        updateWorkspaceStatistics();

        return chapters;
    }


    function renderChapterList() {
        const list = elements.chapterList;

        list.replaceChildren();

        if (chapters.length === 0) {
            const emptyMessage = document.createElement("p");

            emptyMessage.className = "chapter-list-empty";

            emptyMessage.textContent =
                "No Chapters yet. Add your first Chapter to begin.";

            list.appendChild(emptyMessage);

            return;
        }

        chapters.forEach((chapter, index) => {
            const button = document.createElement("button");

            button.type = "button";

            button.className = "chapter-item";

            button.draggable = true;

            button.dataset.chapterId = String(chapter._id);

            button.setAttribute(
                "aria-label",
                `Chapter ${index + 1}: ${chapter.title}`
            );

            if (
                String(chapter._id) === String(currentChapterId)
            ) {
                button.classList.add("active");

                button.setAttribute("aria-current", "true");
            }

            const number = document.createElement("span");

            number.className = "chapter-item-number";

            number.textContent = String(index + 1).padStart(2, "0");

            const information = document.createElement("span");

            information.className = "chapter-item-information";

            const title = document.createElement("strong");

            title.className = "chapter-item-title";

            title.textContent = chapter.title;

            const metadata = document.createElement("small");

            metadata.className = "chapter-item-meta";

            metadata.textContent =
                `${formatNumber(chapter.wordCount)} words · ${chapter.status}`;

            information.append(title, metadata);

            button.append(number, information);

            button.addEventListener("click", () => {
                selectChapter(String(chapter._id));
            });

            button.addEventListener("dragstart", handleDragStart);

            button.addEventListener("dragover", handleDragOver);

            button.addEventListener("drop", handleDrop);

            button.addEventListener("dragend", handleDragEnd);

            list.appendChild(button);
        });
    }

    function updateWorkspaceStatistics() {
        const totalWords = chapters.reduce(
            (total, chapter) => {
                return total + Number(chapter.wordCount || 0);
            },
            0
        );

        const totalChapters = chapters.length;

        if (elements.totalChapterCount) {
            elements.totalChapterCount.textContent =
                formatNumber(totalChapters);
        }

        if (elements.chapterCount) {
            elements.chapterCount.textContent =
                formatNumber(totalChapters);
        }

        if (elements.totalUniverseWordCount) {
            elements.totalUniverseWordCount.textContent =
                formatNumber(totalWords);
        }

        if (elements.manuscriptWordCount) {
            elements.manuscriptWordCount.textContent =
                `${formatNumber(totalWords)} words`;
        }
    }


    function updateCurrentChapterWordCount() {
        if (!elements.chapterContentEditor) {
            return;
        }

        const count = getChapterWordCount(
            elements.chapterContentEditor.innerHTML
        );

        if (elements.chapterWordCount) {
            elements.chapterWordCount.textContent =
                `${formatNumber(count)} words`;
        }

        if (elements.chapterWordCountFooter) {
            elements.chapterWordCountFooter.textContent =
                `${formatNumber(count)} words`;
        }

        if (elements.detailChapterWordCount) {
            elements.detailChapterWordCount.textContent =
                `${formatNumber(count)} words`;
        }

        return count;
    }

    async function selectChapter(chapterId) {
        if (isSaving || isLoadingChapter) {
            showNotification(
                "Please wait for the current operation to finish.",
                true
            );
            return;
        }

        if (
            String(chapterId) === String(currentChapterId)
        ) {
            return;
        }

        if (hasUnsavedChanges) {
            saveCurrentDraftLocally();
        }

        await loadChapter(chapterId);
    }


    async function loadChapter(chapterId) {
        isLoadingChapter = true;

        try {
            const data = await apiRequest(
                `/universes/${universeId}/chapters/${chapterId}`
            );

            if (!data.chapter) {
                throw new Error(
                    "The selected Chapter could not be loaded."
                );
            }

            let chapter = data.chapter;

            chapter = recoverLocalDraft(chapter);

            currentChapter = chapter;

            currentChapterId = String(chapter._id);

            lastServerSaveTime = data.chapter.updatedAt
                ? new Date(data.chapter.updatedAt).getTime()
                : Date.now();

            elements.chapterTitle.textContent =
                chapter.title;

            if (elements.chapterNumber) {
                elements.chapterNumber.textContent =
                    String(getChapterNumber(chapter._id)).padStart(2, "0");
            }

            elements.chapterContentEditor.innerHTML =
                chapter.content || "";

            elements.storyNotesEditor.value =
                chapter.note || "";

            if (elements.detailChapterTitle) {
                elements.detailChapterTitle.textContent =
                    chapter.title;
            }

            if (elements.detailChapterNumber) {
                elements.detailChapterNumber.textContent =
                    String(getChapterNumber(chapter._id));
            }

            if (elements.detailChapterStatus) {
                elements.detailChapterStatus.value =
                    chapter.status || "Draft";
            }

            hasUnsavedChanges = false;

            updateCurrentChapterWordCount();

            setSaveStatus("All changes saved");

            renderChapterList();

            isLoadingChapter = false;

            // If a local draft was recovered, the current editor
            // differs from MongoDB and must be manually saved.
            const localDraft = getLocalDraft(currentChapterId);

            if (
                localDraft &&
                localDraft.localUpdatedAt >
                    (lastServerSaveTime || 0)
            ) {
                hasUnsavedChanges = true;

                setSaveStatus("Recovered local draft");
            }

        } catch (error) {
            isLoadingChapter = false;

            console.error(
                "Unable to load Chapter:",
                error.message
            );

            showNotification(
                error.message,
                true
            );
        }
    }

        async function createChapter() {
        if (!universeId) {
            showNotification(
                "Select a Universe before creating a Chapter.",
                true
            );
            return;
        }

        if (isSaving) {
            showNotification(
                "Please wait for the current save to finish.",
                true
            );
            return;
        }

        const title = window.prompt(
                "Enter a title for your new Chapter:"
            );

        if (title === null) {
            return;
        }

        if (!title.trim()) {
            showNotification(
                "A Chapter title is required.",
                true
            );

            return;
        }

        try {
            const data = await apiRequest(
                `/universes/${universeId}/chapters`,
                {
                    method: "POST",

                    body: {
                        title: title.trim(),
                        content: "",
                        note: "",
                        status: "Draft"
                    }
                }
            );

            if (!data.chapter) {
                throw new Error(
                    "The server did not return the new Chapter."
                );
            }

            await loadChapters();

            await loadChapter(String(data.chapter._id));

            showNotification(
                "Chapter created successfully."
            );

        } catch (error) {
            console.error(
                "Chapter creation failed:",
                error.message
            );

            showNotification(
                error.message,
                true
            );
        }
    }

    async function saveCurrentChapter() {
        if (!currentChapterId || !currentChapter) {
            showNotification(
                "Select a Chapter before saving.",
                true
            );
            return;
        }

        if (isSaving) {
            return;
        }

        window.clearTimeout(draftSaveTimer);

        // Capture exactly which Chapter and revision are being saved.
        const savedChapterId = currentChapterId;
        const savedRevision = editRevision;

        // Capture a snapshot. Later edits must not alter this request.
        const content = sanitiseEditorContent(
            elements.chapterContentEditor.innerHTML
        );

        const note = elements.storyNotesEditor.value;

        const status = elements.detailChapterStatus
            ? elements.detailChapterStatus.value
            : currentChapter.status;

        const body = {
            content,
            note,
            status
        };

        isSaving = true;

        elements.saveChapterButton.disabled = true;

        setSaveStatus("Saving...");

        try {
            const data = await apiRequest(
                `/universes/${universeId}/chapters/${savedChapterId}`,
                {
                    method: "PATCH",
                    body
                }
            );

            if (!data.chapter) {
                throw new Error(
                    "The server did not return the saved Chapter."
                );
            }

            // Update the server's saved version.
            currentChapter = data.chapter;

            lastServerSaveTime = data.chapter.updatedAt
                ? new Date(data.chapter.updatedAt).getTime()
                : Date.now();

            // Did the user make any edits while the request was running?
            const newerEditsExist = editRevision !== savedRevision;

            // Update the manuscript's local Chapter record.
            const chapterIndex = chapters.findIndex(
                chapter =>
                    String(chapter._id) === String(savedChapterId)
            );

            if (chapterIndex !== -1) {
                chapters[chapterIndex] = newerEditsExist
                    ? {
                        ...data.chapter,
                        status: elements.detailChapterStatus
                            ? elements.detailChapterStatus.value
                            : data.chapter.status,
                        wordCount: getChapterWordCount(
                            elements.chapterContentEditor.innerHTML
                        )
                    }
                    : data.chapter;
            }

            if (newerEditsExist) {
                // Preserve the newer editor contents locally.
                hasUnsavedChanges = true;

                saveCurrentDraftLocally();

                setSaveStatus(
                    "Saved earlier changes — newer edits still need saving"
                );

                showNotification(
                    "Your earlier changes were saved. You have newer edits that still need saving."
                );
            } else {
                // Nothing changed during the request.
                hasUnsavedChanges = false;

                removeLocalDraft(savedChapterId);

                setSaveStatus("Changes Saved");

                showNotification(
                    "Chapter and Story Notes saved successfully."
                );
            }

            renderChapterList();

            updateWorkspaceStatistics();

            updateCurrentChapterWordCount();

        } catch (error) {
            console.error(
                "Chapter save failed:",
                error.message
            );

            // Preserve the latest editor contents, not just the
            // version that was originally submitted.
            saveCurrentDraftLocally();

            hasUnsavedChanges = true;

            setSaveStatus("Save failed", true);

            showNotification(
                `Unable to save changes: ${error.message}`,
                true
            );

        } finally {
            isSaving = false;

            elements.saveChapterButton.disabled = false;
        }
    }

    async function deleteCurrentChapter() {
        if (isSaving) {
            showNotification(
                "Please wait for the current save to finish.",
                true
            );
            return;
        }

        if (!currentChapterId || !currentChapter) {
                showNotification(
                    "Select a Chapter before deleting.",
                    true
                );

                return;
            }

        const confirmed = window.confirm(
            `Are you sure you want to permanently delete "${currentChapter.title}"?\n\n` +
            "This action cannot be undone."
        );

        if (!confirmed) {
            return;
        }

        try {
            await apiRequest(
                `/universes/${universeId}/chapters/${currentChapterId}`,
                {
                    method: "DELETE"
                }
            );

            removeLocalDraft(currentChapterId);

            currentChapterId = null;

            currentChapter = null;

            hasUnsavedChanges = false;

            await loadChapters();

            if (chapters.length > 0) {
                await loadChapter(
                    String(chapters[0]._id)
                );
            } else {
                clearChapterEditor();
            }

            showNotification(
                "Chapter deleted successfully."
            );

        } catch (error) {
            console.error(
                "Chapter deletion failed:",
                error.message
            );

            showNotification(
                error.message,
                true
            );
        }
    }


    function clearChapterEditor() {
        currentChapterId = null;

        currentChapter = null;

        elements.chapterTitle.textContent =
            "No Chapter selected";

        elements.chapterContentEditor.innerHTML = "";

        elements.storyNotesEditor.value = "";

        if (elements.chapterNumber) {
            elements.chapterNumber.textContent = "";
        }

        if (elements.detailChapterTitle) {
            elements.detailChapterTitle.textContent = "—";
        }

        if (elements.detailChapterNumber) {
            elements.detailChapterNumber.textContent = "—";
        }

        if (elements.detailChapterStatus) {
            elements.detailChapterStatus.value = "Draft";
        }

        updateCurrentChapterWordCount();

        setSaveStatus("No Chapter selected");
    }

    function handleDragStart(event) {
        const item = event.currentTarget;

        draggedChapterId = item.dataset.chapterId;

        item.classList.add("dragging");

        event.dataTransfer.effectAllowed = "move";

        event.dataTransfer.setData(
            "text/plain",
            draggedChapterId
        );
    }


    function handleDragOver(event) {
        event.preventDefault();

        event.dataTransfer.dropEffect = "move";

        const target = event.currentTarget;

        if (
            target.dataset.chapterId !== draggedChapterId
        ) {
            target.classList.add("drag-over");
        }
    }


    async function handleDrop(event) {
        event.preventDefault();

        const targetId =
            event.currentTarget.dataset.chapterId;

        const sourceId = draggedChapterId;

        if (
            !sourceId ||
            !targetId ||
            sourceId === targetId
        ) {
            return;
        }

        const sourceIndex = chapters.findIndex(
            chapter => String(chapter._id) === sourceId
        );

        const targetIndex = chapters.findIndex(
            chapter => String(chapter._id) === targetId
        );

        if (
            sourceIndex === -1 ||
            targetIndex === -1
        ) {
            return;
        }

        const previousOrder = [...chapters];

        const reordered = [...chapters];

        const [movedChapter] = reordered.splice(
            sourceIndex,
            1
        );

        reordered.splice(
            targetIndex,
            0,
            movedChapter
        );

        chapters = reordered;

        renderChapterList();

        updateWorkspaceStatistics();

        try {
            await apiRequest(
                `/universes/${universeId}/chapters/reorder`,
                {
                    method: "PATCH",

                    body: {
                        chapterIds: chapters.map(
                            chapter => String(chapter._id)
                        )
                    }
                }
            );

            showNotification(
                "Chapter order updated."
            );

            // Refresh from MongoDB to ensure the displayed order
            // matches the persisted order.
            await loadChapters();

            if (currentChapterId) {
                updateChapterPositionDisplay();
            }

        } catch (error) {
            chapters = previousOrder;

            renderChapterList();

            updateWorkspaceStatistics();

            console.error(
                "Chapter reordering failed:",
                error.message
            );

            showNotification(
                `Unable to reorder Chapters: ${error.message}`,
                true
            );
        }
    }


    function handleDragEnd(event) {
        event.currentTarget.classList.remove("dragging");

        document.querySelectorAll(".chapter-item").forEach(item => {
            item.classList.remove("drag-over");
            item.classList.remove("dragging");
        });

        draggedChapterId = null;
    }


    function updateChapterPositionDisplay() {
        if (!currentChapterId) {
            return;
        }

        const position = getChapterNumber(currentChapterId);

        if (elements.chapterNumber) {
            elements.chapterNumber.textContent =
                String(position).padStart(2, "0");
        }

        if (elements.detailChapterNumber) {
            elements.detailChapterNumber.textContent =
                String(position);
        }
    }

    async function copyTextToClipboard(text, label) {
        try {
            if (!navigator.clipboard ||
                !navigator.clipboard.writeText) {
                throw new Error(
                    "Clipboard access is unavailable. Use a secure browser context."
                );
            }

            await navigator.clipboard.writeText(text);

            showNotification(
                `${label} copied to clipboard.`
            );

        } catch (error) {
            console.error(
                "Clipboard operation failed:",
                error.message
            );

            showNotification(
                `Unable to copy ${label.toLowerCase()}. Check browser clipboard permissions.`,
                true
            );
        }
    }


    function copyChapterContent() {
        if (!currentChapterId) {
            showNotification(
                "Select a Chapter before copying.",
                true
            );

            return;
        }

        const text = getPlainTextFromEditor(
            elements.chapterContentEditor
        );

        copyTextToClipboard(
            text,
            "Chapter content"
        );
    }


    function copyStoryNotes() {
        if (!currentChapterId) {
            showNotification(
                "Select a Chapter before copying Story Notes.",
                true
            );

            return;
        }

        const text = elements.storyNotesEditor.value;

        copyTextToClipboard(
            text,
            "Story Notes"
        );
    }

    function importTextFile(file, target) {
        if (!file) {
            return;
        }

        if (!file.name.toLowerCase().endsWith(".txt")) {
            showNotification(
                "Only plain-text (.txt) files are supported.",
                true
            );

            return;
        }

        const confirmed = window.confirm(
            `Import "${file.name}"?\n\n` +
            "This will completely replace the current contents of this editor.\n\n" +
            "Your existing text will be replaced. You can cancel to keep it."
        );

        if (!confirmed) {
            return;
        }

        const reader = new FileReader();

        reader.onload = () => {
            const importedText = String(reader.result || "");

            if (target === "chapter") {
                // Plain text is inserted as text, not interpreted as HTML.
                elements.chapterContentEditor.textContent =
                    importedText;
            }

            if (target === "notes") {
                elements.storyNotesEditor.value =
                    importedText;
            }

            scheduleLocalDraftSave();

            updateCurrentChapterWordCount();

            showNotification(
                `${target === "chapter" ? "Chapter" : "Story Notes"} imported. Remember to Save your changes.`
            );
        };

        reader.onerror = () => {
            showNotification(
                "The selected file could not be read.",
                true
            );
        };

        reader.readAsText(file);
    }

    function applyEditorCommand(command) {
        elements.chapterContentEditor.focus();

        document.execCommand(
            command,
            false,
            null
        );

        scheduleLocalDraftSave();

        updateCurrentChapterWordCount();
    }


    function setupFormattingToolbar() {
        const formattingActions = [
            {
                element: elements.formatBoldButton,
                command: "bold"
            },
            {
                element: elements.formatItalicButton,
                command: "italic"
            },
            {
                element: elements.formatUnderlineButton,
                command: "underline"
            },
            {
                element: elements.formatBulletListButton,
                command: "insertUnorderedList"
            },
            {
                element: elements.formatNumberedListButton,
                command: "insertOrderedList"
            }
        ];

        formattingActions.forEach(action => {
            if (!action.element) {
                return;
            }

            action.element.addEventListener(
                "click",
                () => applyEditorCommand(action.command)
            );
        });
    }

    function handleEditorInput() {
        if (isLoadingChapter) {
            return;
        }

        scheduleLocalDraftSave();

        updateCurrentChapterWordCount();
    }


    function handleNotesInput() {
        if (isLoadingChapter) {
            return;
        }

        scheduleLocalDraftSave();
    }


    function handleStatusChange() {
        if (isLoadingChapter) {
            return;
        }

        scheduleLocalDraftSave();

        const chapterIndex = chapters.findIndex(
            chapter =>
                String(chapter._id) === String(currentChapterId)
        );

        if (chapterIndex !== -1) {
            chapters[chapterIndex] = {
                ...chapters[chapterIndex],
                status: elements.detailChapterStatus.value
            };
        }

        renderChapterList();
    }

    function showSupportPanel(panelName) {
        const showNotes = panelName === "notes";

        if (elements.storyNotesPanel) {
            elements.storyNotesPanel.hidden = !showNotes;
        }

        if (elements.chapterDetailsPanel) {
            elements.chapterDetailsPanel.hidden = showNotes;
        }

        if (elements.storyNotesTab) {
            elements.storyNotesTab.classList.toggle(
                "active",
                showNotes
            );

            elements.storyNotesTab.setAttribute(
                "aria-selected",
                String(showNotes)
            );
        }

        if (elements.chapterDetailsTab) {
            elements.chapterDetailsTab.classList.toggle(
                "active",
                !showNotes
            );

            elements.chapterDetailsTab.setAttribute(
                "aria-selected",
                String(!showNotes)
            );
        }
    }

    function setupEventListeners() {
        elements.addChapterButton.addEventListener(
            "click",
            createChapter
        );

        elements.saveChapterButton.addEventListener(
            "click",
            saveCurrentChapter
        );

        if (elements.deleteChapterButton) {
            elements.deleteChapterButton.addEventListener(
                "click",
                deleteCurrentChapter
            );
        }

        if (elements.copyChapterButton) {
            elements.copyChapterButton.addEventListener(
                "click",
                copyChapterContent
            );
        }

        if (elements.copyStoryNotesButton) {
            elements.copyStoryNotesButton.addEventListener(
                "click",
                copyStoryNotes
            );
        }

        if (elements.importChapterButton) {
            elements.importChapterButton.addEventListener(
                "click",
                () => elements.chapterFileInput.click()
            );
        }

        if (elements.importStoryNotesButton) {
            elements.importStoryNotesButton.addEventListener(
                "click",
                () => elements.storyNotesFileInput.click()
            );
        }

        if (elements.chapterFileInput) {
            elements.chapterFileInput.addEventListener(
                "change",
                event => {
                    const file = event.target.files[0];

                    importTextFile(file, "chapter");

                    event.target.value = "";
                }
            );
        }

        if (elements.storyNotesFileInput) {
            elements.storyNotesFileInput.addEventListener(
                "change",
                event => {
                    const file = event.target.files[0];

                    importTextFile(file, "notes");

                    event.target.value = "";
                }
            );
        }

        if (elements.chapterContentEditor) {
            elements.chapterContentEditor.addEventListener(
                "input",
                handleEditorInput
            );
        }

        if (elements.storyNotesEditor) {
            elements.storyNotesEditor.addEventListener(
                "input",
                handleNotesInput
            );
        }

        if (elements.detailChapterStatus) {
            elements.detailChapterStatus.addEventListener(
                "change",
                handleStatusChange
            );
        }

        if (elements.storyNotesTab) {
            elements.storyNotesTab.addEventListener(
                "click",
                () => showSupportPanel("notes")
            );
        }

        if (elements.chapterDetailsTab) {
            elements.chapterDetailsTab.addEventListener(
                "click",
                () => showSupportPanel("details")
            );
        }

        setupFormattingToolbar();

        // Preserve the current local draft when the user leaves
        // or refreshes the page.
        window.addEventListener("beforeunload", event => {
            if (hasUnsavedChanges && currentChapterId) {
                saveCurrentDraftLocally();

                event.preventDefault();

                event.returnValue = "";
            }
        });

        // Save a local backup when the browser moves the page
        // into the background.
        document.addEventListener(
            "visibilitychange",
            () => {
                if (
                    document.visibilityState === "hidden" &&
                    hasUnsavedChanges
                ) {
                    saveCurrentDraftLocally();
                }
            }
        );
    }

        async function initialiseWritingWorkspace() {
        if (isInitialised) {
            return;
        }

        if (!validateRequiredElements()) {
            return;
        }

        // Set up local interface controls immediately.
        // They should not depend on successful server requests.
        setupEventListeners();

        // Preserve the selected Universe in sidebar navigation.
        updateWritingWorkspaceNavigationLinks();

        if (!universeId) {
            showNotification(
                "No Universe was selected. Return to your projects and open a Universe first.",
                true
            );

            setSaveStatus("No Universe selected", true);

            return;
        }

        try {
            setSaveStatus("Connecting...");

            await verifyAuthentication();

            await refreshCsrfToken();

            const universeData = await apiRequest(
                `/universes/${encodeURIComponent(universeId)}`
            );

            if (!universeData.universe) {
                throw new Error(
                    "Unable to retrieve the selected Universe."
                );
            }

            if (elements.universeName) {
                elements.universeName.textContent =
                    universeData.universe.title || "Untitled Universe";
            }

            await loadChapters();

            if (chapters.length > 0) {
                await loadChapter(
                    String(chapters[0]._id)
                );
            } else {
                clearChapterEditor();

                setSaveStatus("Create your first Chapter");
            }

            isInitialised = true;

            console.log(
                "Writing Workspace initialised successfully."
            );

        } catch (error) {
            console.error(
                "Writing Workspace initialisation failed:",
                error.message
            );

            setSaveStatus("Connection failed", true);

            showNotification(
                error.message,
                true
            );
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initialiseWritingWorkspace
        );
    } else {
        initialiseWritingWorkspace();
    }

})();