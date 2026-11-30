// Shared app shell: renders the header and the navigation on every page.
// Each page sets <body data-page="..."> so the matching link is highlighted.

const APP_TITLE = "Urban Flood Risk and Drainage Monitoring Dashboard";
const APP_SCOPE = "Shah Alam, Selangor";

// Single source of truth for navigation. Add or rename pages here only.
const PAGES = [
  {
    id: "overview",
    title: "Overview",
    href: "index.html",
    icon: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" />',
  },
  {
    id: "map",
    title: "Flood Map",
    href: "map.html",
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

// Pages that are features (everything except the overview).
const FEATURE_PAGES = PAGES.filter((page) => page.id !== "overview");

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
    '<a class="app-header__brand" href="index.html" aria-label="' + APP_TITLE + ', go to overview">' +
      "<div>" +
        '<div class="app-header__title">Flood Risk Dashboard</div>' +
        '<div class="app-header__subtitle">' + APP_SCOPE + "</div>" +
      "</div>" +
    "</a>" +
    '<div class="app-header__meta">For local authority, drainage and disaster management teams</div>';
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

// Reusable card for one feature (used on the overview page).
function featureCardHtml(page) {
  return (
    '<a class="feature-card" href="' + page.href + '">' +
      iconSvg(page, "feature-card__icon") +
      '<h2 class="feature-card__title">' + page.title + "</h2>" +
      '<p class="feature-card__question">' + page.question + "</p>" +
      '<span class="feature-card__action">Open ' + page.title + " &rarr;</span>" +
    "</a>"
  );
}

document.addEventListener("DOMContentLoaded", () => {
  const currentId = document.body.dataset.page;
  renderHeader(document.getElementById("app-header"));
  renderNav(document.getElementById("app-nav"), currentId);

  const cardGrid = document.getElementById("feature-cards");
  if (cardGrid) {
    cardGrid.innerHTML = FEATURE_PAGES.map(featureCardHtml).join("");
  }

  const current = PAGES.find((page) => page.id === currentId);
  if (current) document.title = current.title + " | " + APP_TITLE;
});
