(function () {
  const root = document.documentElement;
  const storageKey = "field-notes-theme";

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "ink" || saved === "paper") {
      root.dataset.theme = saved;
    }
  } catch (_error) {
    // Storage can be unavailable in private or locked-down contexts.
  }

  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = root.dataset.theme === "ink" ? "paper" : "ink";
      root.dataset.theme = next;
      try {
        localStorage.setItem(storageKey, next);
      } catch (_error) {
        // Theme still changes for this page view.
      }
    });
  });

  const navToggle = document.querySelector("[data-nav-toggle]");
  const nav = document.getElementById("site-nav");
  if (navToggle && nav) {
    navToggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }
})();
