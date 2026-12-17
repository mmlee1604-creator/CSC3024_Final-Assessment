// Shared app shell: renders the header and the navigation on every page.
// Each page sets <body data-page="..."> so the matching link is highlighted.

const APP_TITLE = "Shah Alam Flood Risk Monitoring Dashboard";
const APP_SCOPE = "Shah Alam, Selangor";

// Single source of truth for navigation. Add or rename pages here only.
const PAGES = [
  {
    id: "map",
    title: "Flood Map",
    href: "index.html",
    question: "Which locations are at risk, and where are they?",
    icon: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />',
  },
  {
    id: "rainfall",
    title: "Rainfall",
    href: "rainfall.html",
    question: "How hard is it raining, and how is it changing?",
    icon: '<path d="M7 16a4 4 0 010-8 5 5 0 019.6 1A3.5 3.5 0 0117 16H7zM8 19l-1 2M12 19l-1 2M16 19l-1 2" />',
  },
  {
    id: "river",
    title: "River Levels",
    href: "river.html",
    question: "How high are the rivers near each location?",
    icon: '<path d="M2 8c3-3 5 3 8 0s5 3 8 0 3 0 4-1M2 14c3-3 5 3 8 0s5 3 8 0 3 0 4-1M2 20c3-3 5 3 8 0s5 3 8 0 3 0 4-1" />',
  },
  {
    id: "history",
    title: "Flood History",
    href: "history.html",
    question: "Where and when has flooding happened before?",
    icon: '<circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />',
  },
  {
    id: "alerts",
    title: "Risk Alerts",
    href: "alerts.html",
    question: "What needs attention first?",
    icon: '<path d="M12 3l10 18H2L12 3zM12 10v5M12 18v.5" />',
  },
];


function iconSvg(page, className) {
  return (
    '<svg class="' + className + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    page.icon + "</svg>"
  );
}

function renderHeader(root) {
  root.className = "app-header";
  root.innerHTML =
    '<a class="app-header__brand" href="index.html" aria-label="' + APP_TITLE + ', go to Flood Map">' +
      "<div>" +
        '<div class="app-header__title">Flood Risk Monitoring Dashboard</div>' +
        '<div class="app-header__subtitle">' + APP_SCOPE + "</div>" +
      "</div>" +
    "</a>" +
    '<div class="app-header__side">' +
      '<button type="button" class="theme-toggle" id="theme-toggle"></button>' +
      '<div class="app-header__meta">Built for local authority, drainage and disaster management teams</div>' +
    "</div>";
  setupThemeToggle(root.querySelector("#theme-toggle"));
}

const SUN = '<path d="M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4"/><circle cx="12" cy="12" r="4"/>';
const MOON = '<path d="M21 13.2A8.5 8.5 0 1 1 10.8 3a6.8 6.8 0 0 0 10.2 10.2z"/>';

function setupThemeToggle(button) {
  // If theme.js did not load, drop the button instead of breaking the rest of the page (sidebar, title).
  if (!window.FloodTheme) { button.remove(); return; }
  function paint() {
    const dark = window.FloodTheme.get() === "dark";
    button.setAttribute("aria-pressed", String(dark));
    button.innerHTML =
      '<svg class="theme-toggle__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (dark ? SUN : MOON) + "</svg>" +
      (dark ? "Light mode" : "Dark mode");
  }
  button.addEventListener("click", () => {
    window.FloodTheme.set(window.FloodTheme.get() === "dark" ? "light" : "dark");
    paint();
    // Charts read their colours once when drawn, so redraw pages that have them.
    if (document.querySelector("canvas")) window.location.reload();
  });
  paint();
}

function renderNav(root, currentId) {
  root.className = "app-nav";
  root.setAttribute("aria-label", "Main navigation");
  const links = PAGES.map((page) => {
    const current = page.id === currentId ? ' aria-current="page"' : "";
    return (
      "<li>" +
        '<a class="nav-link" href="' + page.href + '"' + current + ">" +
          iconSvg(page, "nav-link__icon") +
          "<span>" + page.title + "</span>" +
        "</a>" +
      "</li>"
    );
  }).join("");
  root.innerHTML =
    '<p class="app-nav__label">Dashboard</p><ul class="app-nav__list">' + links + "</ul>";
}


document.addEventListener("DOMContentLoaded", () => {
  const currentId = document.body.dataset.page;
  renderHeader(document.getElementById("app-header"));
  renderNav(document.getElementById("app-nav"), currentId);


  const current = PAGES.find((page) => page.id === currentId);
  if (current) document.title = current.title + " | " + APP_TITLE;
});
