// Map page controller (Feature 1). Wires Leaflet and the DOM together.
// Pure logic lives in js/map-utils.js. Later tasks (6.2-6.4) add their code
// to the hook points marked "HOOK" below.

(function () {
  "use strict";

  var SHAH_ALAM_CENTER = [3.0733, 101.5185];
  var DEFAULT_ZOOM = 13;
  var TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  var TILE_ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  var LOAD_TIMEOUT_MS = 10000;

  var MSG_MAP_FAILED = "The map could not be loaded.";
  var MSG_DATA_FAILED = "Location data could not be loaded.";

  // Shared controller state, available to tasks 6.2-6.4.
  var state = {
    map: null,
    tileLayer: null,
    timeoutId: null,
    tilesLoaded: 0,
    tilesFailed: 0,
    settled: false
  };

  function byId(id) {
    return document.getElementById(id);
  }

  // ---- Loading / error overlay state machine ----

  function showLoading() {
    byId("map-loading").hidden = false;
    byId("map-error").hidden = true;
  }

  function showReady() {
    byId("map-loading").hidden = true;
    byId("map-error").hidden = true;
  }

  function showError(message) {
    byId("map-loading").hidden = true;
    byId("map-error-text").textContent = message;
    byId("map-error").hidden = false;
    byId("map-retry").focus();
  }

  function clearTimer() {
    if (state.timeoutId !== null) {
      clearTimeout(state.timeoutId);
      state.timeoutId = null;
    }
  }

  function settle(ok, message) {
    if (state.settled) return;
    state.settled = true;
    clearTimer();
    if (ok) showReady();
    else showError(message);
  }

  // ---- Data check ----

  function dataIsAvailable() {
    return (
      typeof RISK_LEVELS !== "undefined" &&
      typeof RISK_RULES !== "undefined" &&
      typeof LOCATIONS !== "undefined" &&
      Array.isArray(LOCATIONS) &&
      typeof READINGS !== "undefined" &&
      typeof INCIDENTS !== "undefined"
    );
  }

  // ---- Map ----

  function destroyMap() {
    clearTimer();
    if (state.map) {
      state.map.remove();
      state.map = null;
    }
    state.tileLayer = null;
  }

  function initMap() {
    state.tilesLoaded = 0;
    state.tilesFailed = 0;
    state.settled = false;

    var map = L.map("map-view", { center: SHAH_ALAM_CENTER, zoom: DEFAULT_ZOOM });
    var tiles = L.tileLayer(TILE_URL, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19
    });

    tiles.on("tileload", function () {
      state.tilesLoaded += 1;
    });
    tiles.on("tileerror", function () {
      state.tilesFailed += 1;
    });
    // "load" fires when all visible tiles have settled, including failures.
    tiles.on("load", function () {
      if (state.tilesLoaded === 0 && state.tilesFailed > 0) {
        settle(false, MSG_MAP_FAILED);
      } else {
        settle(true);
      }
    });

    tiles.addTo(map);
    state.map = map;
    state.tileLayer = tiles;

    state.timeoutId = setTimeout(function () {
      settle(false, MSG_MAP_FAILED);
    }, LOAD_TIMEOUT_MS);
  }

  // ---- Markers, legend, summary and tooltips (task 6.2) ----

  var SVG_NS = "http://www.w3.org/2000/svg";
  var MSG_EMPTY = "No monitored locations are available.";
  var LEGEND_KEYS = ["low", "moderate", "high"];

  // Icon paths keyed by the `icon` value in RISK_LEVELS (24x24 viewBox, stroke icons).
  var RISK_ICON_PATHS = {
    "check-circle": ["M22 11.1V12a10 10 0 1 1-5.9-9.1", "M22 4 12 14l-3-3"],
    "alert-triangle": ["M12 3 2 21h20L12 3z", "M12 10v5", "M12 18v.5"],
    "alert-octagon": ["M8 2h8l6 6v8l-6 6H8l-6-6V8l6-6z", "M12 8v5", "M12 16.5v.5"],
    "help-circle": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17v.5"]
  };

  // Decorative SVG; the meaning is carried by the adjacent text label.
  function createRiskIcon(iconKey, className) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", className);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    (RISK_ICON_PATHS[iconKey] || RISK_ICON_PATHS["help-circle"]).forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  // "8 Jun 2024, 14:30 MYT". Read from the ISO string so the viewer's time zone is irrelevant.
  function formatLatestTimestamp(iso) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}).*?(Z|[+-]\d{2}:\d{2})$/.exec(iso || "");
    if (!match) return "Not available";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var zone = match[6] === "+08:00" ? "MYT" : match[6] === "Z" ? "UTC" : "UTC" + match[6];
    return (
      parseInt(match[3], 10) + " " + months[parseInt(match[2], 10) - 1] + " " + match[1] +
      ", " + match[4] + ":" + match[5] + " " + zone
    );
  }

  // Hook for task 6.3: marker activation calls FloodMap.selectLocation when defined.
  function activateLocation(id) {
    if (window.FloodMap && typeof window.FloodMap.selectLocation === "function") {
      window.FloodMap.selectLocation(id);
    }
  }

  // Colour-coded map pin (teardrop + centre dot). Colour comes from .marker--<level>;
  // the accessible name and tooltip still state the risk level in words.
  function createPin() {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "marker__pin");
    svg.setAttribute("viewBox", "0 0 30 40");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var body = document.createElementNS(SVG_NS, "path");
    body.setAttribute("class", "marker__pin-body");
    body.setAttribute("d", "M15 38.5C15 38.5 2.5 24.5 2.5 14.5a12.5 12.5 0 0 1 25 0C27.5 24.5 15 38.5 15 38.5z");
    var dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("class", "marker__pin-dot");
    dot.setAttribute("cx", "15");
    dot.setAttribute("cy", "14.5");
    dot.setAttribute("r", "4.5");
    svg.appendChild(body);
    svg.appendChild(dot);
    return svg;
  }

  function buildMarkerElement(model) {
    var el = document.createElement("div");
    el.className = "marker marker--" + model.riskLevel;
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", model.altText);
    el.setAttribute("data-location-id", model.id);
    el.appendChild(createPin());
    return el;
  }

  function buildTooltipElement(model) {
    var el = document.createElement("div");
    var name = document.createElement("strong");
    name.textContent = model.name;
    el.appendChild(name);
    el.appendChild(document.createElement("br"));
    el.appendChild(document.createTextNode("Risk level: " + model.label));
    return el;
  }

  function addMarker(map, model) {
    var el = buildMarkerElement(model);
    var marker = L.marker([model.lat, model.lng], {
      icon: L.divIcon({ className: "marker-icon", html: el, iconSize: [0, 0] }),
      keyboard: false,      // the inner .marker element is the focus target
      title: ""
    });
    marker.bindTooltip(buildTooltipElement(model), {
      direction: "top",
      offset: [0, -42],
      className: "marker-tooltip marker-tooltip--" + model.riskLevel,
      opacity: 1
    });
    marker.on("click", function () {
      activateLocation(model.id);
    });
    marker.addTo(map);

    // Hover is handled by Leaflet; focus and blur mirror it for keyboard users.
    el.addEventListener("focus", function () { marker.openTooltip(); });
    el.addEventListener("blur", function () { marker.closeTooltip(); });
    el.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        event.preventDefault();
        activateLocation(model.id);
      }
    });
    return marker;
  }

  function renderLegend(counts) {
    var list = byId("risk-legend-list");
    list.textContent = "";
    var keys = LEGEND_KEYS.slice();
    if (counts.unknown > 0) keys.push("unknown");
    keys.forEach(function (key) {
      var risk = RISK_LEVELS[key];
      var item = document.createElement("li");
      item.className = "risk-legend__item";

      var badge = document.createElement("span");
      badge.className = "risk-badge risk-badge--" + key;
      badge.appendChild(createRiskIcon(risk.icon, "risk-badge__icon"));
      var text = document.createElement("span");
      text.textContent = risk.label;
      badge.appendChild(text);

      var count = document.createElement("span");
      count.className = "risk-legend__count";
      var share = counts.total ? Math.round((counts[key] / counts.total) * 100) : 0;
      count.textContent = counts[key] + " (" + share + "%)";
      count.setAttribute("aria-label", counts[key] + (counts[key] === 1 ? " location" : " locations") + ", " + share + " percent of all locations");
      count.title = "Number of locations at " + risk.label + " risk";

      item.appendChild(badge);
      item.appendChild(count);
      list.appendChild(item);
    });
  }

  function renderLatestReading() {
    var iso = getLatestReadingTimestamp(READINGS);
    var time = byId("latest-reading");
    time.textContent = formatLatestTimestamp(iso);
    time.setAttribute("datetime", iso || "");
  }

  // Elements inside the map wrapper are re-created on every init.
  function resetMapNotes() {
    var old = document.querySelectorAll(".map-view__message, .map-view__summary");
    Array.prototype.forEach.call(old, function (node) {
      node.parentNode.removeChild(node);
    });
  }

  function renderMapNotes(counts) {
    var wrap = document.querySelector(".map-view-wrap");
    var mapEl = byId("map-view");

    // Text alternative stating the counts (referenced from the map region).
    var summary = document.createElement("p");
    summary.className = "map-view__summary sr-only";
    summary.id = "map-view-summary";
    summary.textContent =
      "Map showing " + counts.total + (counts.total === 1 ? " monitored location: " : " monitored locations: ") +
      counts.high + " high risk, " + counts.moderate + " moderate risk, " + counts.low + " low risk" +
      (counts.unknown > 0 ? ", " + counts.unknown + " unknown risk" : "") + ".";
    wrap.appendChild(summary);
    mapEl.setAttribute("aria-describedby", "map-view-summary");

    if (counts.total === 0) {
      var message = document.createElement("p");
      message.className = "map-view__message";
      message.setAttribute("role", "status");
      message.textContent = MSG_EMPTY;
      wrap.appendChild(message);
    }
  }

  function initMarkers(map) {
    resetMapNotes();
    var locations = LOCATIONS;
    var models = buildMarkerModels(locations, READINGS, INCIDENTS, getLatestReadingTimestamp(READINGS));
    var counts = summariseRiskCounts(models);
    models.forEach(function (model) {
      addMarker(map, model);
    });
    renderLegend(counts);
    renderLatestReading();
    renderMapNotes(counts);
  }

  // ---- Selection and Detail_Panel (task 6.3) ----

  var selection = { selectedId: null };

  // Section icons (decorative; each section title carries the text).
  var SECTION_ICON_PATHS = {
    rainfall: ["M12 2.7s6 6.3 6 10.8a6 6 0 0 1-12 0C6 9 12 2.7 12 2.7z"],
    river: ["M2 8c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 5-2", "M2 15c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 5-2"],
    incidents: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 6v6l4 2"]
  };

  function createSectionIcon(key) {
    var svg = createRiskIcon("help-circle", "detail-section__icon");
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    SECTION_ICON_PATHS[key].forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // "2023-12-18" -> "18 Dec 2023". Unparseable dates are shown as "Date not recorded".
  function formatIncidentDate(date) {
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof date === "string" ? date : "");
    if (!match || isNaN(Date.parse(date))) return "Date not recorded";
    return parseInt(match[3], 10) + " " + MONTHS[parseInt(match[2], 10) - 1] + " " + match[1];
  }

  function createSection(iconKey, titleText) {
    var section = document.createElement("section");
    section.className = "detail-section";
    var title = document.createElement("h3");
    title.className = "detail-section__title";
    title.appendChild(createSectionIcon(iconKey));
    var text = document.createElement("span");
    text.textContent = titleText;
    title.appendChild(text);
    section.appendChild(title);
    return section;
  }

  // Value line plus "Updated HH:MM" line, or the fallback text when there is no valid reading.
  function fillReadingSection(section, reading) {
    var value = document.createElement("p");
    if (reading.timestamp === null) {
      value.className = "detail-section__fallback";
      value.textContent = reading.text;
      section.appendChild(value);
      return;
    }
    value.className = "detail-section__value";
    value.textContent = reading.text;
    section.appendChild(value);

    var meta = document.createElement("p");
    meta.className = "detail-section__meta";
    meta.appendChild(document.createTextNode("Updated "));
    var time = document.createElement("time");
    if (reading.iso) time.setAttribute("datetime", reading.iso);
    time.textContent = reading.timestamp;
    meta.appendChild(time);
    section.appendChild(meta);
  }

  function renderDetailContent(location) {
    var view = buildDetailView(location, READINGS[location.id], INCIDENTS[location.id], getLatestReadingTimestamp(READINGS));
    var root = byId("detail-content");
    root.textContent = "";

    // 1. Name and area
    var head = document.createElement("div");
    var name = document.createElement("h3");
    name.className = "detail-panel__name";
    name.textContent = view.name;
    var area = document.createElement("p");
    area.className = "detail-panel__area";
    area.textContent = view.area;
    head.appendChild(name);
    head.appendChild(area);
    root.appendChild(head);

    // 2. Rainfall
    var rain = createSection("rainfall", "Rainfall intensity");
    fillReadingSection(rain, view.rainfall);
    root.appendChild(rain);

    // 3. River level
    var river = createSection("river", "River water level");
    fillReadingSection(river, view.river);
    root.appendChild(river);

    // 4. Historical incidents
    var inc = createSection("incidents", "Historical flood incidents");
    if (view.incidentsEmptyText) {
      var empty = document.createElement("p");
      empty.className = "detail-section__fallback";
      empty.textContent = view.incidentsEmptyText;
      inc.appendChild(empty);
    } else {
      var list = document.createElement("ul");
      list.className = "incident-list";
      view.incidents.forEach(function (incident) {
        var li = document.createElement("li");
        li.className = "incident-list__item";
        var date = document.createElement("span");
        date.className = "incident-list__date";
        date.textContent = formatIncidentDate(incident.date);
        li.appendChild(date);
        if (incident.note) {
          var note = document.createElement("span");
          note.className = "incident-list__note";
          note.textContent = ": " + incident.note;
          li.appendChild(note);
        }
        list.appendChild(li);
      });
      inc.appendChild(list);
    }
    root.appendChild(inc);

    // 5. Risk badge (icon + label, so colour is not the only cue)
    var risk = createSection("incidents", "Flood risk level");
    var title = risk.firstChild;
    title.removeChild(title.firstChild);        // risk section uses the badge icon instead
    var badge = document.createElement("span");
    badge.className = "risk-badge risk-badge--" + view.risk.riskLevel;
    badge.appendChild(createRiskIcon(view.risk.iconKey, "risk-badge__icon"));
    var label = document.createElement("span");
    label.textContent = view.risk.label;
    badge.appendChild(label);
    risk.appendChild(badge);
    root.appendChild(risk);

    // 6. "Why this level" (after the Risk_Badge, Requirement 5.9 and 5.12)
    root.appendChild(buildRiskExplanation(view.explanation));
  }

  function pointsText(points) {
    if (points === "n/a" || points === null || points === undefined) return "Points: n/a";
    return "Points: " + points + (points === 1 ? " point" : " points");
  }

  function buildRiskExplanation(explanation) {
    var section = document.createElement("section");
    section.className = "risk-explanation";
    section.setAttribute("aria-labelledby", "risk-explanation-title");

    var title = document.createElement("h3");
    title.className = "risk-explanation__title";
    title.id = "risk-explanation-title";
    title.textContent = "Why this level";
    section.appendChild(title);

    var list = document.createElement("ul");
    list.className = "risk-explanation__list";
    explanation.rows.forEach(function (row) {
      var li = document.createElement("li");
      li.className = "risk-explanation__row risk-explanation__row--" + row.key;
      var label = document.createElement("span");
      label.className = "risk-explanation__label";
      label.textContent = row.label;
      var value = document.createElement("span");
      value.className = "risk-explanation__value";
      value.textContent = row.valueText;
      var points = document.createElement("span");
      points.className = "risk-explanation__points";
      points.textContent = pointsText(row.points);
      li.appendChild(label);
      li.appendChild(value);
      li.appendChild(points);
      list.appendChild(li);
    });
    section.appendChild(list);

    // History-raised line (or the "did not change" / insufficient-data sentence).
    var summary = document.createElement("p");
    summary.className = "risk-explanation__summary";
    summary.textContent = explanation.summaryText;
    section.appendChild(summary);

    explanation.notes.forEach(function (text) {
      if (text === explanation.summaryText) return;   // avoid repeating the same sentence
      var note = document.createElement("p");
      note.className = "risk-explanation__note";
      note.textContent = text;
      section.appendChild(note);
    });
    return section;
  }

  function findLocation(id) {
    for (var i = 0; i < LOCATIONS.length; i++) {
      if (LOCATIONS[i].id === id) return LOCATIONS[i];
    }
    return null;
  }

  function markerElements() {
    return document.querySelectorAll(".marker[data-location-id]");
  }

  // Render the panel and the single selected marker from selection.selectedId.
  function renderSelection() {
    var location = selection.selectedId === null ? null : findLocation(selection.selectedId);
    if (selection.selectedId !== null && !location) selection = applySelection(selection, { type: "CLOSE" });

    Array.prototype.forEach.call(markerElements(), function (el) {
      var on = location !== null && el.getAttribute("data-location-id") === location.id;
      el.classList.toggle("marker--selected", on);
      if (on) el.setAttribute("aria-pressed", "true");
      else el.removeAttribute("aria-pressed");
    });

    byId("detail-prompt").hidden = location !== null;
    byId("detail-content").hidden = location === null;
    byId("detail-close").hidden = location === null;
    if (location) renderDetailContent(location);
    else byId("detail-content").textContent = "";
  }

  function selectLocation(id) {
    if (!findLocation(id)) return;
    selection = applySelection(selection, { type: "SELECT", id: id });
    renderSelection();
  }

  function clearSelection() {
    var previous = selection.selectedId;
    selection = applySelection(selection, { type: "CLOSE" });
    renderSelection();
    // Return keyboard focus to the marker that was open.
    if (previous !== null) {
      Array.prototype.forEach.call(markerElements(), function (el) {
        if (el.getAttribute("data-location-id") === previous && byId("detail-close") === document.activeElement) {
          el.focus();
        }
      });
    }
  }

  // Used by search (task 6.4): centre the map on the location, then select it.
  function focusLocation(id) {
    var location = findLocation(id);
    if (!location || !state.map) return;
    state.map.setView([location.lat, location.lng], Math.max(state.map.getZoom(), DEFAULT_ZOOM));
    selectLocation(id);
  }

  function initSelection() {
    selection = { selectedId: null };
    renderSelection();
  }

  // ---- Search_Box and Search_Results (task 6.4) ----

  var MSG_SEARCH_BLANK = "Enter a location or area name to search.";
  var search = { matches: [], active: -1 };

  function showSearchMessage(text) {
    var el = byId("search-message");
    el.textContent = text;
    el.hidden = text === "";
  }

  function setActiveResult(index) {
    var input = byId("search-input");
    var options = byId("search-results").querySelectorAll(".map-search__result");
    search.active = index;
    Array.prototype.forEach.call(options, function (opt, i) {
      var on = i === index;
      opt.setAttribute("aria-selected", on ? "true" : "false");
      if (on) {
        input.setAttribute("aria-activedescendant", opt.id);
        if (opt.scrollIntoView) opt.scrollIntoView({ block: "nearest" });
      }
    });
    if (index < 0) input.removeAttribute("aria-activedescendant");
  }

  function closeResults() {
    var list = byId("search-results");
    list.textContent = "";
    list.hidden = true;
    search.matches = [];
    byId("search-input").setAttribute("aria-expanded", "false");
    byId("search-input").setAttribute("aria-controls", "search-suggestions");
    setActiveResult(-1);
  }

  function clearSearchOutput() {
    closeSuggestions();
    closeResults();
    showSearchMessage("");
  }

  function chooseResult(id) {
    clearSearchOutput();
    focusLocation(id);
  }

  function renderResults(matches) {
    var list = byId("search-results");
    list.textContent = "";
    search.matches = matches;
    matches.forEach(function (loc, i) {
      var li = document.createElement("li");
      li.setAttribute("role", "presentation");
      var opt = document.createElement("button");
      opt.type = "button";
      opt.id = "search-result-" + i;
      opt.className = "map-search__result";
      opt.setAttribute("role", "option");
      opt.setAttribute("aria-selected", "false");
      opt.tabIndex = -1;
      var name = document.createElement("span");
      name.className = "map-search__result-name";
      name.textContent = loc.name;
      var area = document.createElement("span");
      area.className = "map-search__result-area";
      area.textContent = loc.area;
      opt.appendChild(name);
      opt.appendChild(area);
      // Keep focus in the input so typing and arrow keys keep working.
      opt.addEventListener("mousedown", function (event) { event.preventDefault(); });
      opt.addEventListener("click", function () { chooseResult(loc.id); });
      li.appendChild(opt);
      list.appendChild(li);
    });
    list.setAttribute("role", "listbox");
    list.hidden = false;
    byId("search-input").setAttribute("aria-expanded", "true");
    byId("search-input").setAttribute("aria-controls", "search-results");
    setActiveResult(-1);
  }

  // ---- Search suggestions (task 12.1, Requirement 8) ----

  var SUGGESTION_LIMIT = 6;
  var MSG_NO_SUGGESTIONS = "No suggestions. Check the spelling.";
  var suggest = { items: [], active: -1 };

  function suggestionsOpen() {
    return !byId("search-suggestions").hidden;
  }

  function setSuggestionStatus(text) {
    byId("search-suggestions-status").textContent = text;
  }

  function setActiveSuggestion(index) {
    var input = byId("search-input");
    var options = byId("search-suggestions").querySelectorAll('[role="option"]');
    suggest.active = index;
    Array.prototype.forEach.call(options, function (opt, i) {
      opt.setAttribute("aria-selected", i === index ? "true" : "false");
      if (i === index) {
        input.setAttribute("aria-activedescendant", opt.id);
        if (opt.scrollIntoView) opt.scrollIntoView({ block: "nearest" });
      }
    });
    if (index < 0) input.removeAttribute("aria-activedescendant");
  }

  function closeSuggestions() {
    var list = byId("search-suggestions");
    var input = byId("search-input");
    list.textContent = "";
    list.hidden = true;
    suggest.items = [];
    suggest.active = -1;
    input.removeAttribute("aria-activedescendant");
    if (search.matches.length === 0) input.setAttribute("aria-expanded", "false");
    setSuggestionStatus("");
  }

  // Appends text parts, wrapping matched parts in <mark>. Uses textContent only.
  function appendParts(parent, parts) {
    parts.forEach(function (part) {
      if (part.match) {
        var mark = document.createElement("mark");
        mark.textContent = part.text;
        parent.appendChild(mark);
      } else {
        parent.appendChild(document.createTextNode(part.text));
      }
    });
  }

  function chooseSuggestion(id) {
    clearSearchOutput();
    LOCATIONS.forEach(function (loc) {
      if (loc.id === id) { byId("search-input").value = loc.name; }
    });
  }

  function renderSuggestions(query) {
    var list = byId("search-suggestions");
    var input = byId("search-input");
    var items = getSearchSuggestions(query, LOCATIONS, SUGGESTION_LIMIT);
    // Only one list is open at a time; typing replaces any submitted results.
    closeResults();
    showSearchMessage("");
    list.textContent = "";
    suggest.items = items;
    suggest.active = -1;
    input.removeAttribute("aria-activedescendant");

    if (items.length === 0) {
      var empty = document.createElement("li");
      empty.className = "map-search__suggestion--empty";
      empty.setAttribute("role", "presentation");
      empty.textContent = MSG_NO_SUGGESTIONS;
      list.appendChild(empty);
      setSuggestionStatus("No suggestions");
    } else {
      items.forEach(function (item) {
        var li = document.createElement("li");
        li.id = "suggestion-" + item.id;
        li.className = "map-search__suggestion";
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", "false");
        var name = document.createElement("span");
        name.className = "map-search__suggestion-name";
        appendParts(name, item.nameParts);
        var area = document.createElement("span");
        area.className = "map-search__suggestion-area";
        appendParts(area, item.areaParts);
        li.appendChild(name);
        li.appendChild(area);
        // mousedown fires before the input's blur, so the list is still open.
        li.addEventListener("mousedown", function (event) {
          event.preventDefault();
          chooseSuggestion(item.id);
        });
        list.appendChild(li);
      });
      setSuggestionStatus(items.length + (items.length === 1 ? " suggestion available" : " suggestions available"));
    }
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", "search-suggestions");
  }

  function submitSearch() {
    var raw = byId("search-input").value;
    clearSearchOutput();
    if (raw.trim() === "") {
      showSearchMessage(MSG_SEARCH_BLANK);
      return;
    }
    var matches = searchLocations(raw, LOCATIONS);
    if (matches.length === 0) {
      showSearchMessage('No results for "' + raw.trim() + '". Check the spelling and try again.');
    } else if (matches.length === 1) {
      focusLocation(matches[0].id);
    } else {
      renderResults(matches);
    }
  }

  function onSearchKeydown(event) {
    var open = !byId("search-results").hidden && search.matches.length > 0;
    if (suggestionsOpen()) {
      var count = suggest.items.length;
      if (event.key === "Escape") {
        event.preventDefault();
        closeSuggestions();
      } else if (count > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        setActiveSuggestion(event.key === "ArrowDown"
          ? (suggest.active + 1) % count
          : (suggest.active <= 0 ? count - 1 : suggest.active - 1));
      } else if (count > 0 && event.key === "Enter" && suggest.active >= 0) {
        event.preventDefault();
        chooseSuggestion(suggest.items[suggest.active].id);
      }
      // Enter with no active suggestion falls through to the form's normal submit.
      return;
    }
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        closeResults();
      }
    } else if (open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      var n = search.matches.length;
      var next = event.key === "ArrowDown"
        ? (search.active + 1) % n
        : (search.active <= 0 ? n - 1 : search.active - 1);
      setActiveResult(next);
    } else if (open && event.key === "Enter" && search.active >= 0) {
      event.preventDefault();
      chooseResult(search.matches[search.active].id);
    }
  }

  function initSearch() {
    var input = byId("search-input");
    byId("search-form").addEventListener("submit", function (event) {
      event.preventDefault();
      submitSearch();
    });
    input.addEventListener("keydown", onSearchKeydown);
    input.addEventListener("input", function () {
      if (input.value === "") clearSearchOutput();
      else if (input.value.trim() === "") closeSuggestions();
      else renderSuggestions(input.value);
    });
    input.addEventListener("blur", closeSuggestions);
    input.addEventListener("search", function () {
      if (input.value === "") clearSearchOutput();
    });
  }

  function init() {
    destroyMap();
    showLoading();

    if (!dataIsAvailable()) {
      settle(false, MSG_DATA_FAILED);
      return;
    }
    if (typeof L === "undefined") {
      settle(false, MSG_MAP_FAILED);
      return;
    }

    try {
      initMap();
      initMarkers(state.map);
      initSelection();
      // HOOK: call 6.4 init functions here, after state.map exists.
    } catch (err) {
      destroyMap();
      settle(false, MSG_MAP_FAILED);
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    // A <button> is keyboard-operable (Enter/Space) by default.
    byId("map-retry").addEventListener("click", init);
    byId("detail-close").addEventListener("click", clearSelection);
    initSearch();
    init();
  });

  window.FloodMap = {
    state: state,
    init: init,
    createRiskIcon: createRiskIcon,
    selectLocation: selectLocation,
    clearSelection: clearSelection,
    focusLocation: focusLocation
  };
})();
