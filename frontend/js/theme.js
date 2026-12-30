(function () {
    "use strict";

    const STORAGE_KEY = "creativeAuthoringStudioTheme";
    const VALID_THEMES = ["system", "light", "dark"];

    function readPreference() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            return VALID_THEMES.includes(saved) ? saved : "system";
        } catch (error) {
            return "system";
        }
    }

    function applyTheme(preference) {
        const selected = VALID_THEMES.includes(preference) ? preference : "system";
        if (selected === "system") {
            document.documentElement.removeAttribute("data-theme");
        } else {
            document.documentElement.setAttribute("data-theme", selected);
        }
        document.documentElement.dataset.themePreference = selected;
        return selected;
    }

    let currentPreference = applyTheme(readPreference());

    function savePreference(preference) {
        currentPreference = applyTheme(preference);
        try {
            localStorage.setItem(STORAGE_KEY, currentPreference);
        } catch (error) {
            // The selected theme still applies for this page if storage is unavailable.
        }
        updateAppearanceControls();
    }

    function updateAppearanceControls() {
        const controls = document.querySelectorAll('input[name="theme"]');
        controls.forEach((control) => {
            const selected = control.value === currentPreference;
            control.checked = selected;
            const option = control.closest(".appearance-option");
            if (option) {
                option.classList.toggle("selected", selected);
            }
        });

        const status = document.getElementById("theme-preference-status");
        if (status) {
            const descriptions = {
                system: "Your appearance follows your device setting. This preference is saved on this browser.",
                light: "Light appearance is active. This preference is saved on this browser.",
                dark: "Dark appearance is active. This preference is saved on this browser."
            };
            status.textContent = descriptions[currentPreference];
        }
    }

    document.addEventListener("DOMContentLoaded", function () {
        document.querySelectorAll('input[name="theme"]').forEach((control) => {
            control.addEventListener("change", function () {
                if (control.checked) savePreference(control.value);
            });
        });
        updateAppearanceControls();
    });

    // Re-evaluate System mode when the operating-system preference changes.
    if (window.matchMedia) {
        const systemPreference = window.matchMedia("(prefers-color-scheme: dark)");
        const handleSystemChange = function () {
            if (currentPreference === "system") applyTheme("system");
        };
        if (systemPreference.addEventListener) {
            systemPreference.addEventListener("change", handleSystemChange);
        } else if (systemPreference.addListener) {
            systemPreference.addListener(handleSystemChange);
        }
    }
})();