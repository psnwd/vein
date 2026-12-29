(function () {
  const root = document.documentElement;
  const storageKey = "field-notes-theme";
  const themeButtons = Array.from(document.querySelectorAll("[data-theme-toggle]"));

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "ink" || saved === "paper") {
      root.dataset.theme = saved;
    }
  } catch (_error) {
    // Storage can be unavailable in private or locked-down contexts.
  }

  function syncThemeButtons() {
    const dark = root.dataset.theme === "ink";
    for (const button of themeButtons) {
      button.setAttribute("aria-pressed", dark ? "true" : "false");
    }
  }

  syncThemeButtons();

  for (const button of themeButtons) {
    button.addEventListener("click", () => {
      const next = root.dataset.theme === "ink" ? "paper" : "ink";
      root.dataset.theme = next;
      try {
        localStorage.setItem(storageKey, next);
      } catch (_error) {
        // Theme still changes for this page view.
      }
      syncThemeButtons();
    });
  }

  const navToggle = document.querySelector("[data-nav-toggle]");
  const nav = document.getElementById("site-nav");

  function closeNav() {
    if (!nav || !navToggle || !nav.classList.contains("is-open")) {
      return;
    }
    nav.classList.remove("is-open");
    navToggle.setAttribute("aria-expanded", "false");
  }

  if (navToggle && nav) {
    navToggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });

    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        closeNav();
      });
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && nav.classList.contains("is-open")) {
        closeNav();
        navToggle.focus();
      }
    });
  }
})();
