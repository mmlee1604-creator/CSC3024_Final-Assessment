// History page controller (task 5.3). Wires the DOM on history.html to the pure helpers in js/history-utils.js.
// Owns: data loading and validation, the page state (applyHistoryState), filters, presets, the ?location=
// query parameter, the summary, the incident table (sort, pages, selection, detail row), empty states and
// the live regions.
// Every view is drawn from ONE filtered array per render, so the counts agree everywhere (Req 10.6).
//
// Hooks for later tasks (all optional, called only when defined):
//   window.renderIncidentMap(pins, mapState)        task 5.4. pins from buildPinModels(rows, locationById).
//        mapState = { rows, filters, selectedId, selectedLocationId }
//   window.renderCharts(rows, filters, extras)      task 5.5. extras = { locationById, summary, openDataTables }
//   window.onHistoryIncidentSelected(row, state)    called after the user selects a table row (pan and open popup).
// The controller is also exposed as window.HistoryController so map popups and pins can call back:
//   getState(), getRows(), setLocationFilter(locationId), selectIncident(incidentId), resetFilters(),
//   toggleDataTable("monthly" | "periods")
// Plain script, no modules or fetch, so it works from file://.

(function () {
  "use strict";

  var MSG_LOAD_ERROR = "Incident history could not be loaded";
  var MSG_NOT_FOUND = "Notice: the requested location was not found. Showing all locations.";
  var MSG_EMPTY_TABLE = "No incidents match the current filters.";
  var NO_NOTE_TEXT = "No note recorded";
  var SOURCE_LABEL = "Source: recorded flood incidents (mock data)";
  var SVG_NS = "http://www.w3.org/2000/svg";
  var DEFAULT_PAGE_SIZE = 10;

  var ICON_PATHS = {
    "arrow-up": ["M12 19V5", "M5 12l7-7 7 7"],
    "arrow-down": ["M12 5v14", "M19 12l-7 7-7-7"],
    "chevrons-up-down": ["M7 15l5 5 5-5", "M7 9l5-5 5 5"],
    "help-circle": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17v.5"]
  };

  // Column key (used by applyHistoryState SORT and sortIncidentRows) -> header text and tooltip.
  var TABLE_COLUMNS = [
    { key: "date", label: "Date", numeric: false },
    { key: "location", label: "Location", numeric: false },
    { key: "duration", label: "Duration (h)", numeric: true },
    { key: "depth", label: "Flood depth (m)", numeric: true,
      help: "Flood depth: how deep the water stood at the location during the incident, in metres (m)." },
    { key: "area", label: "Affected area (ha)", numeric: true,
      help: "Affected area: the land covered by flood water during the incident, in hectares (ha)." },
    { key: "source", label: "Source", numeric: false }
  ];

  var ctx = null;     // { locations, locationById, incidents, skippedCount, earliestDate }
  var view = null;    // last render: { rows, sorted, pageInfo, pins, summary }
  var state = null;
  var els = {};
  var eventsBound = false;

  // ---------- Small helpers ----------

  function byId(id) { return document.getElementById(id); }

  function setHidden(el, hidden) {
    if (!el) return;
    if (hidden) el.setAttribute("hidden", ""); else el.removeAttribute("hidden");
  }

  function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); }

  function setText(el, text) { if (el) el.textContent = text; }

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function createIcon(iconKey, className) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", className);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    (ICON_PATHS[iconKey] || ICON_PATHS["help-circle"]).forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  function pageSize() {
    return typeof HISTORY_RULES !== "undefined" && HISTORY_RULES.pageSize ? HISTORY_RULES.pageSize : DEFAULT_PAGE_SIZE;
  }

  function incidentWord(n) { return n + (n === 1 ? " incident" : " incidents"); }

  // ---------- Data loading ----------

  // Returns { ok: true } or { ok: false, reason }. Checks every global the page needs before using it.
  function checkGlobals() {
    if (typeof LOCATIONS === "undefined" || typeof INCIDENTS === "undefined") {
      return { ok: false, reason: "Incident or location data is missing." };
    }
    if (typeof validateHistoryData !== "function" || typeof applyHistoryState !== "function") {
      return { ok: false, reason: "Page helpers are missing." };
    }
    return validateHistoryData(LOCATIONS, INCIDENTS);
  }

  function buildContext() {
    var locationById = {};
    LOCATIONS.forEach(function (loc) { if (loc && typeof loc.id === "string") locationById[loc.id] = loc; });
    var prepared = prepareIncidents(LOCATIONS, INCIDENTS);
    var earliest = null;
    prepared.incidents.forEach(function (incident) {
      if (earliest === null || incident.date < earliest) earliest = incident.date;
    });
    return {
      locations: LOCATIONS,
      locationById: locationById,
      incidents: prepared.incidents,
      skippedCount: prepared.skippedCount,
      earliestDate: earliest
    };
  }

  function showError(reason) {
    setHidden(els.loading, true);
    setHidden(els.content, true);
    setText(els.errorText, MSG_LOAD_ERROR + (reason ? ". " + reason : ""));
    setHidden(els.error, false);
  }

  // ---------- Filter controls ----------

  function populateLocationSelect() {
    clear(els.location);
    var all = make("option", null, HISTORY_ALL_LOCATIONS_LABEL);
    all.value = "all";
    els.location.appendChild(all);
    ctx.locations.forEach(function (loc) {
      var option = make("option", null, loc.name);
      option.value = loc.id;
      els.location.appendChild(option);
    });
  }

  // Brings every filter control in line with the state.
  function syncControls() {
    els.start.value = state.draft.start || "";
    els.end.value = state.draft.end || "";
    els.location.value = state.filters.locationId;
    Array.prototype.forEach.call(els.presets, function (btn) {
      btn.setAttribute("aria-pressed", state.filters.presetKey === btn.getAttribute("data-preset") ? "true" : "false");
    });

    var err = state.error;
    var startBad = !!err && (err.field === "start" || err.field === "range");
    var endBad = !!err && (err.field === "end" || err.field === "range");
    if (startBad) els.start.setAttribute("aria-invalid", "true"); else els.start.removeAttribute("aria-invalid");
    if (endBad) els.end.setAttribute("aria-invalid", "true"); else els.end.removeAttribute("aria-invalid");
    setText(els.dateMessage, err ? "Error: " + err.message : "");
    setHidden(els.dateMessage, !err);

    setText(els.locationMessage, state.notFoundNotice ? MSG_NOT_FOUND : "");
    setHidden(els.locationMessage, !state.notFoundNotice);
  }

  // Requirement 4.12. The address keeps no other query parameters. Wrapped because some browsers
  // refuse replaceState on file:// pages.
  function updateUrl() {
    try {
      history.replaceState(null, "", location.pathname + buildQueryString(state.filters.locationId) + location.hash);
    } catch (e) { /* address stays as it is */ }
  }

  function announce() {
    if (!view || !els.live) return;
    var text = incidentWord(view.summary.count) + ", " + formatActiveFilters(state.filters, ctx.locationById);
    // Clear first so an identical message is announced again.
    els.live.textContent = "";
    els.live.textContent = text;
  }

  // Applies a filter-type event (dates, preset, location, reset), then redraws everything.
  function dispatchFilter(event) {
    state = applyHistoryState(state, event);
    syncControls();
    if (event.type === "SET_DATES" && state.error) return;   // keep the previous results on screen
    updateUrl();
    render();
    announce();
  }

  function onDateChange() {
    dispatchFilter({ type: "SET_DATES", start: els.start.value, end: els.end.value });
  }

  function onPresetClick(event) {
    var key = event.currentTarget.getAttribute("data-preset");
    dispatchFilter({ type: "APPLY_PRESET", presetKey: key, earliestDate: ctx.earliestDate });
  }

  function onLocationChange() {
    dispatchFilter({ type: "SET_LOCATION", locationId: els.location.value });
  }

  function onReset() {
    dispatchFilter({ type: "RESET" });
  }

  // ---------- Summary ----------

  function renderActiveFilters() {
    setText(els.active, "Showing: " + formatActiveFilters(state.filters, ctx.locationById));
  }

  function renderSummary(summary) {
    setText(els.summaryCount, String(summary.count));
    setText(els.summaryLocations, String(summary.locationCount));
    setText(els.summaryLatest, summary.latestDate ? formatDateDisplay(summary.latestDate) : "No incidents");
    setText(els.summarySource, SOURCE_LABEL);
    if (ctx.skippedCount > 0) {
      setText(els.skipped, incidentWord(ctx.skippedCount) + " skipped because of missing or invalid data.");
      setHidden(els.skipped, false);
    } else {
      setText(els.skipped, "");
      setHidden(els.skipped, true);
    }
  }

  // ---------- Tooltips (hover and keyboard focus) ----------

  var tipCounter = 0;

  function createTip(label, helpText, modifier) {
    tipCounter += 1;
    var id = "history-tip-" + tipCounter;
    var wrap = make("span", "history-tip" + (modifier ? " " + modifier : ""));
    var btn = make("button", "history-tip__btn");
    btn.type = "button";
    btn.setAttribute("aria-label", "Help: " + label);
    btn.setAttribute("aria-describedby", id);
    btn.appendChild(createIcon("help-circle", "history-tip__icon"));
    var bubble = make("span", "history-tip__bubble", helpText);
    bubble.id = id;
    bubble.setAttribute("role", "tooltip");
    wrap.appendChild(btn);
    wrap.appendChild(bubble);
    return wrap;
  }

  function monsoonHelpText() {
    var names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var rules = typeof HISTORY_RULES !== "undefined" ? HISTORY_RULES : { periods: [] };
    var parts = rules.periods.map(function (p) {
      return p.label + ": " + p.months.slice().sort(function (a, b) { return a - b; })
        .map(function (m) { return names[m - 1]; }).join(", ");
    });
    return "Monsoon period: the season a flood happened in, worked out from its month. " + parts.join(". ") + ".";
  }

  function addMonsoonTip() {
    if (!els.periodsHelper || els.periodsHelper.querySelector(".history-tip")) return;
    var label = make("strong", "history-tip__term", "Monsoon period");
    var tip = createTip("Monsoon period", monsoonHelpText(), "history-tip--start");
    els.periodsHelper.insertBefore(document.createTextNode(" "), els.periodsHelper.firstChild);
    els.periodsHelper.insertBefore(tip, els.periodsHelper.firstChild);
    els.periodsHelper.insertBefore(label, els.periodsHelper.firstChild);
  }

  // Escape hides an open tooltip until the pointer or focus comes back.
  function bindTipDismiss() {
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      Array.prototype.forEach.call(document.querySelectorAll(".history-tip"), function (tip) {
        tip.setAttribute("data-dismissed", "");
      });
    });
    function restore(event) {
      var tip = event.target && event.target.closest ? event.target.closest(".history-tip") : null;
      if (tip) tip.removeAttribute("data-dismissed");
    }
    document.addEventListener("focusin", restore);
    document.addEventListener("mouseover", restore);
  }

  // ---------- Table ----------

  function cellValue(column, row) {
    switch (column.key) {
      case "date": return formatDateDisplay(row.date);
      case "duration": return formatDuration(row.durationHours);
      case "depth": return formatDepth(row.floodDepthM);
      case "area": return formatArea(row.affectedAreaHa);
      case "source": return row.source === null ? "Not recorded" : row.source;
      default: return "";
    }
  }

  function buildHeaderCell(column) {
    var th = make("th", "history-table__th");
    th.scope = "col";
    var sorted = state.sort.column === column.key;
    if (sorted) th.setAttribute("aria-sort", state.sort.direction === "asc" ? "ascending" : "descending");
    var btn = make("button", "history-table__sort");
    btn.type = "button";
    btn.setAttribute("data-column", column.key);
    btn.appendChild(make("span", "history-table__sort-label", column.label));
    var iconKey = !sorted ? "chevrons-up-down" : state.sort.direction === "asc" ? "arrow-up" : "arrow-down";
    btn.appendChild(createIcon(iconKey, "history-table__sort-icon"));
    th.appendChild(btn);
    if (column.help) th.appendChild(createTip(column.label, column.help));
    return th;
  }

  function buildBodyRow(row) {
    var selected = state.selectedId === row.id;
    var tr = make("tr", "history-table__row");
    tr.tabIndex = 0;
    tr.setAttribute("data-id", row.id);
    tr.setAttribute("aria-selected", selected ? "true" : "false");
    TABLE_COLUMNS.forEach(function (column) {
      var td = make("td", "history-table__td" + (column.numeric ? " history-table__td--num" : ""));
      if (column.key === "location") {
        td.appendChild(make("span", "history-table__name", row.locationName));
        if (row.area) td.appendChild(make("span", "history-table__area", row.area));
      } else {
        td.textContent = cellValue(column, row);
      }
      tr.appendChild(td);
    });
    return tr;
  }

  function buildDetailRow(row) {
    var tr = make("tr", "history-table__detail");
    var td = make("td", "history-table__td history-table__detail-cell");
    td.colSpan = TABLE_COLUMNS.length;
    td.appendChild(make("strong", null, "Note: "));
    td.appendChild(document.createTextNode(row.note && row.note.trim() ? row.note : NO_NOTE_TEXT));
    tr.appendChild(td);
    return tr;
  }

  function buildPager(pageInfo) {
    var nav = make("nav", "history-pager");
    nav.setAttribute("aria-label", "Incident table pages");
    var info = make("span", "history-pager__info", "Page " + pageInfo.page + " of " + pageInfo.pageCount);
    var controls = make("div", "history-pager__controls");

    function addButton(label, page, options) {
      var btn = make("button", "history-pager__button", label);
      btn.type = "button";
      btn.setAttribute("data-page", String(page));
      if (options && options.ariaLabel) btn.setAttribute("aria-label", options.ariaLabel);
      if (options && options.disabled) btn.disabled = true;
      if (options && options.current) btn.setAttribute("aria-current", "page");
      controls.appendChild(btn);
    }

    addButton("Previous", pageInfo.page - 1, { disabled: pageInfo.page <= 1 });
    for (var p = 1; p <= pageInfo.pageCount; p++) {
      addButton(String(p), p, { current: p === pageInfo.page, ariaLabel: "Page " + p });
    }
    addButton("Next", pageInfo.page + 1, { disabled: pageInfo.page >= pageInfo.pageCount });
    nav.appendChild(info);
    nav.appendChild(controls);
    return nav;
  }

  // Draws caption, table and pager. Empty result: message only, no pager (Req 3.12).
  function renderTable(rows, pageInfo) {
    var container = els.table;
    clear(container);
    var showing = formatShowingText(rows.length, ctx.incidents.length);

    if (rows.length === 0) {
      container.appendChild(make("p", "history-table__empty-caption", showing));
      container.appendChild(make("p", "history-help", MSG_EMPTY_TABLE));
      return;
    }

    var table = make("table", "history-table");
    table.appendChild(make("caption", null, showing));
    var thead = make("thead");
    var headRow = make("tr");
    TABLE_COLUMNS.forEach(function (column) { headRow.appendChild(buildHeaderCell(column)); });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = make("tbody");
    pageInfo.items.forEach(function (row) {
      tbody.appendChild(buildBodyRow(row));
      if (state.selectedId === row.id) tbody.appendChild(buildDetailRow(row));
    });
    table.appendChild(tbody);
    container.appendChild(table);
    if (pageInfo.pageCount > 1) container.appendChild(buildPager(pageInfo));
  }

  // ---------- Render ----------

  function callHook(name, args) {
    if (typeof window[name] !== "function") return;
    try { window[name].apply(window, args); } catch (e) { /* a failing view must not break the others */ }
  }

  // Redraws every view from one filtered array. focus (optional) says which control gets focus back.
  function render(focus) {
    var filtered = filterIncidents(ctx.incidents, state.filters);
    var rows = buildIncidentRows(filtered, ctx.locationById);

    // A selection that is no longer in the results is dropped.
    if (state.selectedId !== null && !rows.some(function (r) { return r.id === state.selectedId; })) {
      state = applyHistoryState(state, { type: "SELECT", id: null });
    }

    var sorted = sortIncidentRows(rows, state.sort);
    var pageInfo = paginate(sorted, state.page, pageSize());
    if (pageInfo.page !== state.page) state = applyHistoryState(state, { type: "GO_PAGE", page: pageInfo.page });
    var summary = buildSummary(rows);
    var pins = buildPinModels(rows, ctx.locationById);
    view = { rows: rows, sorted: sorted, pageInfo: pageInfo, pins: pins, summary: summary };

    renderActiveFilters();
    renderSummary(summary);
    setHidden(els.empty, rows.length !== 0);
    renderTable(rows, pageInfo);

    var selectedRow = null;
    rows.forEach(function (r) { if (r.id === state.selectedId) selectedRow = r; });
    callHook("renderIncidentMap", [pins, {
      rows: rows,
      filters: state.filters,
      selectedId: state.selectedId,
      selectedLocationId: selectedRow ? selectedRow.locationId : null
    }]);
    callHook("renderCharts", [rows, state.filters, {
      locationById: ctx.locationById,
      summary: summary,
      openDataTables: state.openDataTables
    }]);

    restoreFocus(focus);
  }

  function restoreFocus(focus) {
    if (!focus) return;
    var target = null;
    if (focus.type === "row") {
      target = els.table.querySelector('tr[data-id="' + focus.id + '"]');
    } else if (focus.type === "sort") {
      target = els.table.querySelector('button[data-column="' + focus.column + '"]');
    } else if (focus.type === "page") {
      target = els.table.querySelector('button[data-page="' + focus.page + '"]:not(:disabled)') ||
        els.table.querySelector('button[aria-current="page"]');
    }
    (target || els.table).focus();
  }

  // ---------- Table events ----------

  function selectRow(id, userDriven) {
    state = applyHistoryState(state, { type: "SELECT", id: id });
    render({ type: "row", id: id });
    if (!userDriven) return;
    var row = null;
    view.rows.forEach(function (r) { if (r.id === id) row = r; });
    if (row) callHook("onHistoryIncidentSelected", [row, state]);
  }

  function onTableClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var sortBtn = target.closest("button[data-column]");
    if (sortBtn && els.table.contains(sortBtn)) {
      var column = sortBtn.getAttribute("data-column");
      state = applyHistoryState(state, { type: "SORT", column: column });
      render({ type: "sort", column: column });
      return;
    }
    var pageBtn = target.closest("button[data-page]");
    if (pageBtn && els.table.contains(pageBtn)) {
      if (pageBtn.disabled) return;
      var page = parseInt(pageBtn.getAttribute("data-page"), 10);
      state = applyHistoryState(state, { type: "GO_PAGE", page: page });
      render({ type: "page", page: page });
      return;
    }
    if (target.closest(".history-tip")) return;
    var tr = target.closest("tr.history-table__row");
    if (tr && els.table.contains(tr)) selectRow(tr.getAttribute("data-id"), true);
  }

  function onTableKeydown(event) {
    if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
    var tr = event.target;
    if (!tr || !tr.classList || !tr.classList.contains("history-table__row")) return;
    event.preventDefault();   // stop Space from scrolling the table
    selectRow(tr.getAttribute("data-id"), true);
  }

  // ---------- Data table toggles (state only; the tables themselves are drawn by task 5.5) ----------

  function onToggle(table) {
    state = applyHistoryState(state, { type: "TOGGLE_TABLE", table: table });
    var open = state.openDataTables[table];
    var btn = byId(table + "-toggle");
    var panel = byId(table + "-table");
    if (btn) {
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.textContent = open ? "Hide data table" : "Show data table";
    }
    setHidden(panel, !open);
  }

  // ---------- Public controller for the map and charts ----------

  var controller = {
    getState: function () { return state; },
    getRows: function () { return view ? view.rows : []; },
    setLocationFilter: function (locationId) { dispatchFilter({ type: "SET_LOCATION", locationId: locationId }); },
    resetFilters: function () { dispatchFilter({ type: "RESET" }); },
    toggleDataTable: onToggle,
    // Selects an incident from outside the table (for example a map pin). Moves the table to its page.
    selectIncident: function (incidentId) {
      if (!view) return;
      var index = -1;
      view.sorted.forEach(function (r, i) { if (r.id === incidentId) index = i; });
      if (index === -1) return;
      state = applyHistoryState(state, { type: "GO_PAGE", page: Math.floor(index / pageSize()) + 1 });
      selectRow(incidentId, false);
    }
  };

  // ---------- Start ----------

  function cacheElements() {
    els = {
      loading: byId("history-loading"),
      error: byId("history-error"),
      errorText: byId("history-error-text"),
      content: byId("history-content"),
      start: byId("start-date"),
      end: byId("end-date"),
      presets: document.querySelectorAll("#preset-group [data-preset]"),
      location: byId("history-location"),
      reset: byId("reset-filters"),
      emptyReset: byId("empty-reset"),
      dateMessage: byId("date-message"),
      locationMessage: byId("location-message"),
      active: byId("active-filters"),
      summaryCount: byId("summary-count"),
      summaryLocations: byId("summary-locations"),
      summaryLatest: byId("summary-latest"),
      summarySource: byId("summary-source"),
      skipped: byId("summary-skipped"),
      empty: byId("history-empty"),
      table: byId("incident-table-container"),
      periodsHelper: byId("periods-helper"),
      live: byId("history-live")
    };
  }

  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;
    els.start.addEventListener("change", onDateChange);
    els.end.addEventListener("change", onDateChange);
    Array.prototype.forEach.call(els.presets, function (btn) { btn.addEventListener("click", onPresetClick); });
    els.location.addEventListener("change", onLocationChange);
    els.reset.addEventListener("click", onReset);
    els.emptyReset.addEventListener("click", onReset);
    els.table.addEventListener("click", onTableClick);
    els.table.addEventListener("keydown", onTableKeydown);
    ["monthly", "periods"].forEach(function (table) {
      var btn = byId(table + "-toggle");
      if (btn) btn.addEventListener("click", function () { onToggle(table); });
    });
    bindTipDismiss();
  }

  function init() {
    cacheElements();
    try {
      var check = checkGlobals();
      if (!check.ok) { showError(check.reason); return; }

      ctx = buildContext();
      var query = resolveLocationFromQuery(new URLSearchParams(location.search).get("location"), ctx.locations);
      state = getInitialHistoryState();
      state = applyHistoryState(state, { type: "LOAD_OK", locationId: query.locationId, notFound: query.notFound });

      populateLocationSelect();
      addMonsoonTip();
      bindEvents();
      syncControls();
      window.HistoryController = controller;
      render();

      setHidden(els.loading, true);
      setHidden(els.error, true);
      setHidden(els.content, false);
    } catch (e) {
      showError("");
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

// ---------------------------------------------------------------------------
// Incident_Map (task 5.4). Defines window.renderIncidentMap and window.onHistoryIncidentSelected.
// Leaflet map, OSM tiles, one L.divIcon pin per location showing its incident count.
// ---------------------------------------------------------------------------
(function () {
  "use strict";

  // Same centre, zoom and tile source as js/map.js.
  var SHAH_ALAM_CENTER = [3.0733, 101.5185];
  var DEFAULT_ZOOM = 13;
  var FIT_MAX_ZOOM = 15;
  var TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  var TILE_ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  var MSG_TILES = "Map tiles could not be loaded. Pins and tables still work.";
  var MSG_NO_LEAFLET = "The map is unavailable. The incident table still works.";

  var map = null;
  var tiles = null;
  var layer = null;
  var markers = {};          // locationId -> { marker, el, pin }
  var pinSignature = null;   // detects when the set of pins (or counts) changes
  var tilesLoaded = 0;
  var openedByKeyboard = false;
  var lastMapState = null;

  function byId(id) { return document.getElementById(id); }

  function setHiddenEl(el, hidden) {
    if (!el) return;
    if (hidden) el.setAttribute("hidden", ""); else el.removeAttribute("hidden");
  }

  function showMessage(text) {
    var el = byId("map-message");
    if (!el) return;
    el.textContent = text;
    setHiddenEl(el, !text);
  }

  function leafletMissing() {
    showMessage(MSG_NO_LEAFLET);
    setHiddenEl(byId("history-map"), true);
    setHiddenEl(byId("map-legend"), true);
  }

  function ensureMap() {
    if (map) return true;
    if (typeof L === "undefined") { leafletMissing(); return false; }
    var canvas = byId("history-map");
    if (!canvas) return false;
    try {
      map = L.map(canvas, { center: SHAH_ALAM_CENTER, zoom: DEFAULT_ZOOM });
      tiles = L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 });
      tiles.on("tileload", function () {
        tilesLoaded += 1;
        showMessage("");
      });
      tiles.on("tileerror", function () {
        if (tilesLoaded === 0) showMessage(MSG_TILES);
      });
      tiles.addTo(map);
      layer = L.layerGroup().addTo(map);
      map.on("popupopen", onPopupOpen);
      map.on("popupclose", onPopupClose);
      // The page content is still hidden on the first render, so the map has no size yet.
      setTimeout(function () {
        if (!map) return;
        map.invalidateSize();
        refit();
      }, 0);
    } catch (e) {
      map = null;
      leafletMissing();
      return false;
    }
    return true;
  }

  // ---------- Popup ----------

  function buildPopup(pin, mapState) {
    var root = document.createElement("div");
    root.className = "history-popup";
    var title = document.createElement("h3");
    title.className = "history-popup__title";
    title.textContent = pin.name;
    root.appendChild(title);
    var count = document.createElement("p");
    count.className = "history-popup__count";
    count.textContent = pin.count + (pin.count === 1 ? " incident" : " incidents");
    root.appendChild(count);

    var ids = {};
    pin.incidentIds.forEach(function (id) { ids[id] = true; });
    var list = document.createElement("ul");
    list.className = "history-popup__list";
    (mapState.rows || []).forEach(function (row) {
      if (!ids[row.id]) return;
      var li = document.createElement("li");
      li.className = "history-popup__item";
      var date = document.createElement("strong");
      date.textContent = formatDateDisplay(row.date);
      li.appendChild(date);
      var detail = document.createElement("span");
      detail.className = "history-popup__detail";
      detail.textContent =
        "Duration: " + formatDuration(row.durationHours) +
        ". Flood depth: " + formatDepth(row.floodDepthM) +
        ". Affected area: " + formatArea(row.affectedAreaHa) +
        ". Source: " + (row.source === null || row.source === undefined ? "Not recorded" : row.source) + ".";
      li.appendChild(detail);
      list.appendChild(li);
    });
    root.appendChild(list);

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "history-reset history-popup__filter";
    btn.textContent = "Filter to this location";
    btn.addEventListener("click", function () {
      if (map) map.closePopup();
      if (window.HistoryController) window.HistoryController.setLocationFilter(pin.locationId);
    });
    root.appendChild(btn);
    return root;
  }

  function onPopupOpen(event) {
    if (!openedByKeyboard) return;
    var node = event.popup.getElement();
    var btn = node ? node.querySelector(".history-popup__filter") : null;
    if (btn) btn.focus();
  }

  function onPopupClose(event) {
    // Keyboard users return to the pin they opened (if it still exists).
    if (!openedByKeyboard) return;
    openedByKeyboard = false;
    var source = event.popup && event.popup._source;
    var active = document.activeElement;
    var popupNode = event.popup.getElement ? event.popup.getElement() : null;
    if (source && source._historyEl && (!active || active === document.body || (popupNode && popupNode.contains(active)))) {
      source._historyEl.focus();
    }
  }

  // ---------- Pins ----------

  function buildPinElement(pin, selected) {
    var el = document.createElement("div");
    el.className = "history-pin" + (selected ? " history-pin--selected" : "");
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", getPinAccessibleName(pin.name, pin.count));
    el.setAttribute("aria-haspopup", "dialog");
    if (selected) el.setAttribute("aria-pressed", "true");
    el.textContent = String(pin.count);
    return el;
  }

  function addPin(pin, mapState) {
    var selected = mapState.selectedLocationId === pin.locationId;
    var el = buildPinElement(pin, selected);
    var marker = L.marker([pin.lat, pin.lng], {
      icon: L.divIcon({ className: "history-pin-icon", html: el, iconSize: [32, 32], iconAnchor: [16, 16] }),
      keyboard: false,   // the inner element is the focus target
      title: ""
    });
    marker._historyEl = el;
    marker.bindTooltip(pin.name + ": " + pin.count + (pin.count === 1 ? " incident" : " incidents"), {
      direction: "top",
      offset: [0, -18],
      opacity: 1
    });
    marker.bindPopup(buildPopup(pin, mapState), { maxWidth: 320, maxHeight: 280, autoPan: true });
    marker.on("click", function () { openedByKeyboard = false; });
    el.addEventListener("focus", function () { marker.openTooltip(); });
    el.addEventListener("blur", function () { marker.closeTooltip(); });
    el.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        event.preventDefault();
        event.stopPropagation();
        openedByKeyboard = true;
        marker.closeTooltip();
        marker.openPopup();
      }
    });
    layer.addLayer(marker);
    markers[pin.locationId] = { marker: marker, el: el, pin: pin };
  }

  function signatureOf(pins) {
    return pins.map(function (p) { return p.locationId + ":" + p.count; }).join("|");
  }

  function refit() {
    if (!map) return;
    var ids = Object.keys(markers);
    if (ids.length === 0) {
      map.setView(SHAH_ALAM_CENTER, DEFAULT_ZOOM);
      return;
    }
    var points = ids.map(function (id) { return [markers[id].pin.lat, markers[id].pin.lng]; });
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: FIT_MAX_ZOOM });
  }

  window.renderIncidentMap = function (pins, mapState) {
    if (!ensureMap()) return;
    var list = Array.isArray(pins) ? pins : [];
    mapState = mapState || { rows: [], selectedLocationId: null };
    lastMapState = mapState;
    var wasOpen = map.hasLayer && map._popup ? true : false;
    if (wasOpen) map.closePopup();
    layer.clearLayers();
    markers = {};
    list.forEach(function (pin) { addPin(pin, mapState); });

    var signature = signatureOf(list);
    if (signature !== pinSignature) {
      pinSignature = signature;
      refit();
    }
    // Keep the legend visible only while the map works.
    setHiddenEl(byId("map-legend"), false);
  };

  window.onHistoryIncidentSelected = function (row) {
    if (!map || !row) return;
    var entry = markers[row.locationId];
    if (!entry) return;
    var latlng = L.latLng(entry.pin.lat, entry.pin.lng);
    // Pan only, so the zoom level the user chose is kept.
    map.panTo(latlng);
    openedByKeyboard = false;
    entry.marker.openPopup();
  };
})();

// ---------------------------------------------------------------------------
// Charts (task 5.5). Defines window.renderCharts.
// Monthly_Chart (#monthly-chart) and Period_Comparison (#periods-chart) are drawn through the chart adapter
// from the same filtered rows as the table and map. Both charts are destroyed and redrawn on every render.
// ---------------------------------------------------------------------------
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var MSG_CHART_UNAVAILABLE = "Chart unavailable. The data table is shown instead.";
  var MSG_EMPTY_MONTHLY = "No incidents match the current filters, so there is nothing to chart by month.";
  var MSG_EMPTY_PERIODS = "No incidents match the current filters, so there is nothing to compare by period.";
  var MSG_NO_RATE = "No monsoon period has months inside the selected date range, so no rate can be compared.";
  var FALLBACK_PATTERNS = { northeast: "diagonal", southwest: "dots", inter: "cross" };

  var ICON_PATHS = {
    wind: ["M9.6 4.6A2 2 0 1 1 11 8H2", "M12.6 19.4A2 2 0 1 0 14 16H2", "M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2"],
    cloud: ["M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"],
    sun: ["M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M12 2v2", "M12 20v2", "M4.9 4.9l1.4 1.4", "M17.7 17.7l1.4 1.4", "M2 12h2", "M20 12h2", "M4.9 19.1l1.4-1.4", "M17.7 6.3l1.4-1.4"]
  };

  function byId(id) { return document.getElementById(id); }

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); }

  function setHidden(el, hidden) {
    if (!el) return;
    if (hidden) el.setAttribute("hidden", ""); else el.removeAttribute("hidden");
  }

  function incidentWord(n) { return n + (n === 1 ? " incident" : " incidents"); }

  function icon(key) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "history-period-legend__icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    (ICON_PATHS[key] || ICON_PATHS.sun).forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  function styleFor(key) {
    var styles = typeof HISTORY_PERIOD_STYLES !== "undefined" ? HISTORY_PERIOD_STYLES : {};
    return styles[key] || {};
  }

  // Pattern keyword (diagonal, dots, cross) read from the token, so css/tokens.css stays the one source.
  function patternKeyword(key) {
    var token = styleFor(key).patternToken;
    var value = "";
    if (token && typeof getComputedStyle === "function") {
      value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
    }
    return value || FALLBACK_PATTERNS[key] || "solid";
  }

  // "Jan, Feb, Mar, Nov, Dec"
  function monthsText(months) {
    return months.slice().sort(function (a, b) { return a - b; })
      .map(function (m) { return HISTORY_MONTH_ABBREVIATIONS[m - 1]; }).join(", ");
  }

  function periodName(period) {
    return styleFor(period.key).label || period.label;
  }

  // ---------- Legend ----------

  function renderLegend() {
    var list = byId("monthly-legend");
    if (!list) return;
    clear(list);
    HISTORY_RULES.periods.forEach(function (period) {
      var li = make("li", "history-period-legend__item");
      var swatch = make("span", "history-swatch");
      swatch.setAttribute("data-period", period.key);
      swatch.setAttribute("data-pattern", patternKeyword(period.key));
      swatch.setAttribute("aria-hidden", "true");
      li.appendChild(swatch);
      li.appendChild(icon(styleFor(period.key).icon));
      li.appendChild(make("strong", null, periodName(period)));
      li.appendChild(make("span", "history-period-legend__months", "(" + monthsText(period.months) + ")"));
      list.appendChild(li);
    });
  }

  // ---------- Data tables ----------

  function buildTable(caption, headers, bodyRows) {
    var table = make("table");
    table.appendChild(make("caption", null, caption));
    var thead = make("thead");
    var headRow = make("tr");
    headers.forEach(function (h) {
      var th = make("th", null, h);
      th.scope = "col";
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = make("tbody");
    bodyRows.forEach(function (cells) {
      var tr = make("tr");
      cells.forEach(function (text, i) {
        var cell = make(i === 0 ? "th" : "td", null, text);
        if (i === 0) cell.scope = "row";
        tr.appendChild(cell);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  function renderMonthlyTable(monthly, rowCount) {
    var box = byId("monthly-table");
    if (!box) return;
    clear(box);
    if (rowCount === 0) {
      box.appendChild(make("p", "history-help", MSG_EMPTY_MONTHLY));
      return;
    }
    var body = monthly.labels.map(function (label, i) {
      var key = monthly.periodKeys[i];
      var style = styleFor(key);
      return [label, String(monthly.counts[i]), style.label || String(key)];
    });
    box.appendChild(buildTable("Incidents by calendar month", ["Month", "Incidents", "Monsoon period"], body));
  }

  function renderPeriodsTable(comparison, rowCount) {
    var box = byId("periods-table");
    if (!box) return;
    clear(box);
    if (rowCount === 0) {
      box.appendChild(make("p", "history-help", MSG_EMPTY_PERIODS));
      return;
    }
    var body = comparison.map(function (p) {
      return [
        periodName(p),
        monthsText(p.months),
        String(p.count),
        p.sharePercent + "%",
        typeof p.ratePerMonth === "number" ? p.ratePerMonth.toFixed(1) : HISTORY_NOT_IN_RANGE_TEXT
      ];
    });
    box.appendChild(buildTable("Incidents by monsoon period",
      ["Monsoon period", "Months", "Incidents", "Share of incidents", "Incidents per month"], body));
  }

  // The toggle buttons are owned by the controller. Keep each panel in line with the open state.
  function applyToggleState(open) {
    ["monthly", "periods"].forEach(function (name) {
      var isOpen = !!(open && open[name]);
      setHidden(byId(name + "-table"), !isOpen);
      var btn = byId(name + "-toggle");
      if (btn) {
        btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
        btn.textContent = isOpen ? "Hide data table" : "Show data table";
      }
    });
  }

  // ---------- Chart drawing ----------

  function periodStyleOptions() {
    return { periodStyles: typeof HISTORY_PERIOD_STYLES !== "undefined" ? HISTORY_PERIOD_STYLES : {} };
  }

  // Destroys the old chart, then draws a new one. Falls back to the text version when drawing fails.
  function drawChart(container, chartData) {
    if (!container) return;
    var options = periodStyleOptions();
    var adapter = typeof activeChartAdapter !== "undefined" ? activeChartAdapter : null;
    try {
      if (adapter && typeof adapter.destroy === "function") adapter.destroy(container);
    } catch (e) { /* the container is cleared below */ }
    clear(container);
    try {
      if (!adapter) throw new Error("No chart adapter");
      adapter.render(container, chartData, options);
    } catch (e) {
      try { NullChartAdapter.render(container, chartData, options); } catch (e2) { clear(container); }
      var note = make("p", "history-state__text", MSG_CHART_UNAVAILABLE);
      note.setAttribute("role", "status");
      container.insertBefore(note, container.firstChild);
    }
  }

  function showEmpty(container, message) {
    try {
      var adapter = typeof activeChartAdapter !== "undefined" ? activeChartAdapter : null;
      if (adapter && typeof adapter.destroy === "function") adapter.destroy(container);
    } catch (e) { /* cleared below */ }
    clear(container);
    container.appendChild(make("p", "history-state__text", message));
  }

  function periodsAltElement() {
    var el = byId("periods-text");
    if (el) return el;
    var sentence = byId("periods-sentence");
    if (!sentence) return null;
    el = make("p", "visually-hidden");
    el.id = "periods-text";
    sentence.parentNode.insertBefore(el, sentence.nextSibling);
    return el;
  }

  window.renderCharts = function (rows, filters, extras) {
    var list = Array.isArray(rows) ? rows : [];
    var info = extras || {};
    var summary = info.summary || buildSummary(list);

    var monthly = buildMonthlyChartData(list);
    var comparison = buildPeriodComparison(list, filters, HISTORY_RULES);
    var periods = buildPeriodChartData(comparison);

    renderLegend();

    var monthlyBox = byId("monthly-chart");
    var periodsBox = byId("periods-chart");
    var monthlyText = byId("monthly-text");
    var sentence = byId("periods-sentence");
    var periodsAlt = periodsAltElement();

    if (list.length === 0) {
      showEmpty(monthlyBox, MSG_EMPTY_MONTHLY);
      showEmpty(periodsBox, MSG_EMPTY_PERIODS);
      if (monthlyText) monthlyText.textContent = getMonthlyTextAlternative(filters, summary, getBusiestMonths(monthly.counts), info.locationById);
      if (sentence) sentence.textContent = MSG_EMPTY_PERIODS;
      if (periodsAlt) periodsAlt.textContent = "";
    } else {
      drawChart(monthlyBox, monthly);
      drawChart(periodsBox, periods);
      if (monthlyText) {
        monthlyText.textContent = getMonthlyTextAlternative(filters, summary, getBusiestMonths(monthly.counts), info.locationById);
      }
      if (sentence) sentence.textContent = buildComparisonSentence(comparison) || MSG_NO_RATE;
      if (periodsAlt) periodsAlt.textContent = getPeriodTextAlternative(comparison);
    }

    renderMonthlyTable(monthly, list.length);
    renderPeriodsTable(comparison, list.length);
    applyToggleState(info.openDataTables);
  };
})();
