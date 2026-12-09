const universeSidebarName = document.querySelector(".universe-name");
const universeHomeTitle = document.getElementById("universe-home-title");
const universeDescription = document.getElementById("universeDescription");
const universeMeta = document.getElementById("universeMeta");
const universeHome = document.querySelector(".universe-home");
const universeLoadMessage = document.getElementById("universeLoadMessage");

// Format a stored status for display
function formatUniverseStatus(status) {
    if (typeof status !== "string" || status.length === 0) {
        return "Not specified";
    }

    return status.charAt(0).toUpperCase() + status.slice(1);
}

// Display an error without leaving placeholder Universe information visible
function showUniverseError(message) {
    if (universeHome) {
        universeHome.hidden = true;
    }

    if (universeLoadMessage) {
        universeLoadMessage.textContent = message;
        universeLoadMessage.hidden = false;
    }
}

// Load the selected Universe from the backend, only works if it is owned by the correct user
async function loadChosenUniverse() {
    const parameters = new URLSearchParams(window.location.search);
    const universeId = parameters.get("id");

    if (!universeId) {
        showUniverseError(
            "No Universe was selected. Return to My Projects and open a project."
        );
        return;
    }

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
            throw new Error("The requested Universe could not be loaded.");
        }

        const universe = data.universe;

        // Display the saved Universe information.
        universeSidebarName.textContent = universe.title;
        universeHomeTitle.textContent = universe.title;
        universeDescription.textContent = universe.description;

        const category = universe.category
            ? universe.category
            : "No category";

        const status = formatUniverseStatus(universe.status);

        universeMeta.textContent = `${category} · ${status}`;

        // Preserve the selected Universe ID in direct module navigation links.
        const moduleLinks = document.querySelectorAll(
            ".universe-navigation a[href$='.html']"
        );

        moduleLinks.forEach(link => {
            if (link.getAttribute("href") === "chosen-universe.html") {
                link.href = `chosen-universe.html?id=${encodeURIComponent(universe.id)}`;
                return;
            }

            const moduleUrl = new URL(
                link.getAttribute("href"),
                window.location.href
            );

            moduleUrl.searchParams.set("id", universe.id);

            link.href = moduleUrl.pathname.split("/").pop() + moduleUrl.search;
        });

    } catch (error) {
        console.error("Chosen Universe loading failed:", error.message);

        showUniverseError(
            error.message || "Unable to load the selected Universe."
        );
    }
}

loadChosenUniverse();