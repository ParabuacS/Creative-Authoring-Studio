"use strict";

// Loads universe-wide record totals for the shared sidebar on every module page.
(function () {
    const universeId = new URLSearchParams(window.location.search).get("id");

    const elements = {
        characters: document.getElementById("sidebar-character-count"),
        worldArchiveEntries: document.getElementById("sidebar-archive-entry-count"),
        chapters: document.getElementById("totalChapterCount")
    };

    async function refreshUniverseSidebarCounts() {
        if (!universeId) {
            return;
        }

        try {
            const response = await fetch(
                `/api/universes/${encodeURIComponent(universeId)}/sidebar-counts`,
                {
                    method: "GET",
                    credentials: "same-origin",
                    cache: "no-store"
                }
            );

            const data = await response.json();

            if (!response.ok || !data.counts) {
                throw new Error(data.message || "Unable to load Universe record counts.");
            }

            Object.entries(elements).forEach(([key, element]) => {
                if (element) {
                    element.textContent = Number(data.counts[key] || 0).toLocaleString();
                }
            });
        } catch (error) {
            console.error("Universe sidebar counts could not be refreshed:", error);
        }
    }

    window.refreshUniverseSidebarCounts = refreshUniverseSidebarCounts;
    refreshUniverseSidebarCounts();
})();
