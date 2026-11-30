// River page controller (task 6.3). Wires the DOM on river.html to the pure helpers in js/river-utils.js.
// Owns: the page state (applyRiverState), the station rows, the summary strip, the station list,
// the detail panel, search, filters, tabs, selection and ?location= handling.
// Chart drawing is task 6.4: it fills in renderCharts() below.
// Plain script, no modules or fetch, so it works from file://.
// Shared globals from js/map-utils.js (pad2, isValidReading, formatRiverLevel, riskLabel,
// formatTimestamp24h, calculateRiskLevel) are used as they are and are not redefined here.

(function () {
  "use strict";

  var REFERENCE_DATE = "2024-06-08";   // latest reading date in the mock data (features.md)
  var MSG_LOAD_ERROR = "River data could not be loaded";
  var MSG_NO_STATIONS = "No monitored stations are available.";
  var MSG_NOT_FOUND = "Station not found in the link. Showing the station with the highest level instead.";
  var MSG_NO_READING = "No river reading available";
  var NO_DATA = "No data";
  var STATUS_KEYS = ["normal", "alert", "warning", "danger", "unknown"];
  var SVG_NS = "http://www.w3.org/2000/svg";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // 24x24 stroke icons. Status icons match RIVER_STATUS_LEVELS; risk icons match RISK_LEVELS.
  var ICON_PATHS = {
    "droplet": ["M12 2.7s6 6.3 6 10.8a6 6 0 0 1-12 0C6 9 12 2.7 12 2.7z"],
    "bell": ["M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9", "M13.7 21a2 2 0 0 1-3.4 0"],
    "flag": ["M4 22V4", "M4 4h13l-2 4 2 4H4"],
    "alert-diamond": ["M12 2l10 10-10 10L2 12 12 2z", "M12 8v5", "M12 16v.5"],
    "help-circle": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17v.5"],
    "check-circle": ["M22 11.1V12a10 10 0 1 1-5.9-9.1", "M22 4 12 14l-3-3"],
    "alert-triangle": ["M12 3 2 21h20L12 3z", "M12 10v5", "M12 18v.5"],
    "alert-octagon": ["M8 2h8l6 6v8l-6 6H8l-6-6V8l6-6z", "M12 8v5", "M12 16.5v.5"],
    "arrow-up": ["M12 19V5", "M5 12l7-7 7 7"],
    "arrow-down": ["M12 5v14", "M19 12l-7 7-7-7"],
    "minus": ["M5 12h14"]
  };

  var TREND_PRESENTATION = {
    rising: { icon: "arrow-up", label: "Rising" },
    steady: { icon: "minus", label: "Steady" },
    receding: { icon: "arrow-down", label: "Receding" }
  };

  var ctx = null;      // { locations, locationById, readings, series, incidents, rows, rowById, riverOptions }
  var state = null;    // applyRiverState shape: { phase, view, search, statusFilter, riverFilter, selectedId }
  var els = {};
  var eventsBound = false;
  var retryBound = false;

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

  // Decorative SVG. The meaning is carried by the adjacent text label.
  function createIcon(iconKey, className) {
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
    (ICON_PATHS[iconKey] || ICON_PATHS["help-circle"]).forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  function statusInfo(key) {
    return RIVER_STATUS_LEVELS[key] || RIVER_STATUS_LEVELS.unknown;
  }

  function lowerFirst(text) {
    return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
  }

  function percentText(ratio) { return Math.round(ratio * 100) + "%"; }

  // "14:30 MYT, 8 Jun 2024". Read from the ISO string so the viewer's time zone is irrelevant.
  function formatDateTimeMyt(iso) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}).*?(Z|[+-]\d{2}:\d{2})$/.exec(iso || "");
    if (!match) return NO_DATA;
    var zone = match[6] === "+08:00" ? "MYT" : match[6] === "Z" ? "UTC" : "UTC" + match[6];
    return match[4] + ":" + match[5] + " " + zone + ", " + parseInt(match[3], 10) + " " +
      MONTHS[parseInt(match[2], 10) - 1] + " " + match[1];
  }

  // ---------- Presentation pieces ----------

  // Water-level status: icon + text label + colour. count is optional (summary strip).
  function createStatusBadge(statusKey, count) {
    var key = RIVER_STATUS_LEVELS[statusKey] ? statusKey : "unknown";
    var info = statusInfo(key);
    var badge = make("span", "river-badge river-badge--" + key);
    badge.setAttribute("data-status", key);
    badge.appendChild(createIcon(info.icon, "river-badge__icon"));
    badge.appendChild(make("span", "river-badge__label", info.label));
    if (typeof count === "number") badge.appendChild(make("span", "river-badge__count", String(count)));
    return badge;
  }

  // Trend: arrow icon + text. withChange adds "+0.12 m in 1 h". Unknown stations have no trend (null).
  function createTrend(trend, withChange) {
    if (!trend || trend.direction === "unavailable") {
      return make("span", "river-trend river-trend--unavailable", "Trend unavailable");
    }
    var p = TREND_PRESENTATION[trend.direction] || TREND_PRESENTATION.steady;
    var el = make("span", "river-trend river-trend--" + trend.direction);
    el.appendChild(createIcon(p.icon, "river-trend__icon"));
    el.appendChild(make("span", "river-trend__label", p.label));
    if (withChange) el.appendChild(make("span", "river-trend__change", "(" + formatChange(trend.changeM) + ")"));
    return el;
  }

  // Flood risk badge from the shared risk scale (Low, Moderate, High, Unknown).
  function createRiskBadge(riskKey) {
    var key = RISK_LEVELS[riskKey] ? riskKey : "unknown";
    var info = RISK_LEVELS[key];
    var badge = make("span", "river-risk river-risk--" + key);
    badge.appendChild(createIcon(info.icon, "river-risk__icon"));
    badge.appendChild(make("span", "river-risk__label", info.label));
    return badge;
  }

  // Ratio meter: track is 0% to 100% of the danger level, ticks at the status thresholds.
  function createMeter(row) {
    var ticks = [
      { key: "alert", ratio: RISK_RULES.riverRatio.moderateMin },
      { key: "warning", ratio: RISK_RULES.riverRatio.highAbove },
      { key: "danger", ratio: RIVER_RULES.statusRatio.dangerMin }
    ];
    var meter = make("div", "river-meter");
    meter.setAttribute("role", "img");
    meter.setAttribute(
      "aria-label",
      "Level is " + percentText(row.ratio) + " of the danger level. Status boundaries at " +
        ticks.map(function (t) { return percentText(t.ratio); }).join(", ") + "."
    );
    var track = make("div", "river-meter__track");
    var fill = make("span", "river-meter__fill river-meter__fill--" + row.status);
    fill.style.width = Math.min(row.ratio * 100, 100) + "%";
    track.appendChild(fill);
    ticks.forEach(function (t) {
      var tick = make("span", "river-meter__tick river-meter__tick--" + t.key);
      tick.style.left = t.ratio * 100 + "%";
      tick.appendChild(make("span", "river-meter__tick-label", percentText(t.ratio)));
      track.appendChild(tick);
    });
    meter.appendChild(track);
    return meter;
  }

  // ---------- Page phase ----------

  function showPhase() {
    setHidden(els.loading, state.phase !== "loading");
    setHidden(els.error, state.phase !== "error" && state.phase !== "empty");
    setHidden(els.content, state.phase !== "ready");
    setHidden(els.retry, state.phase === "empty");
  }

  function showError(phase, message) {
    state = applyRiverState(state, { type: phase });
    setText(els.errorText, message);
    showPhase();
  }

  // ---------- Data ----------

  function readGlobals() {
    try {
      if (typeof LOCATIONS === "undefined" || !Array.isArray(LOCATIONS)) return null;
      if (typeof READINGS === "undefined" || !READINGS) return null;
      if (typeof RIVER_STATUS_LEVELS === "undefined" || typeof RISK_LEVELS === "undefined") return null;
      if (typeof RISK_RULES === "undefined" || typeof RIVER_RULES === "undefined") return null;
      if (typeof buildStationRows !== "function" || typeof applyRiverState !== "function") return null;
      if (typeof calculateRiskLevel !== "function") return null;
      var series = typeof RIVER_SERIES !== "undefined" && RIVER_SERIES ? RIVER_SERIES : {};
      var incidents = typeof INCIDENTS !== "undefined" && INCIDENTS ? INCIDENTS : {};
      var rows = buildStationRows(LOCATIONS, READINGS, series, RIVER_RULES);
      var rowById = {};
      var locationById = {};
      rows.forEach(function (row) { rowById[row.id] = row; });
      LOCATIONS.forEach(function (loc) { locationById[loc.id] = loc; });
      return {
        locations: LOCATIONS,
        locationById: locationById,
        readings: READINGS,
        series: series,
        incidents: incidents,
        rows: rows,
        rowById: rowById,
        riverOptions: getRiverOptions(LOCATIONS)
      };
    } catch (e) {
      return null;
    }
  }

  function getVisibleRows() {
    return sortStationRows(
      filterStationRows(ctx.rows, { search: state.search, status: state.statusFilter, river: state.riverFilter })
    );
  }

  function getSelectedRow() {
    return state.selectedId ? ctx.rowById[state.selectedId] || null : null;
  }

  // ---------- URL (Requirement 9.5) ----------

  // replaceState can throw on file:// in some browsers. The page works without the URL update.
  function syncUrl(id) {
    try {
      if (!window.history || typeof window.history.replaceState !== "function") return;
      window.history.replaceState(null, "", "?location=" + encodeURIComponent(id) + window.location.hash);
    } catch (e) { /* sharing the link is optional */ }
  }

  function readQuery() {
    try {
      var params = new URLSearchParams(window.location.search);
      return { present: params.has("location"), value: params.get("location") };
    } catch (e) {
      return { present: false, value: null };
    }
  }

  // ---------- Rendering: page meta and summary ----------

  function renderPageMeta() {
    var updated = getLastUpdated(ctx.readings);
    setText(els.updated, "Last updated: " + (updated ? formatDateTimeMyt(updated) : NO_DATA));
  }

  function renderSummary() {
    var highest = getHighestStations(ctx.rows);
    clear(els.summaryHighest);
    setHidden(els.summaryHighestEmpty, highest.length > 0);
    highest.forEach(function (row) {
      var box = make("div", "river-summary__station");
      box.appendChild(make("p", "river-summary__names", row.name));
      box.appendChild(make("p", "river-summary__meta", row.river + ", " + row.area));
      box.appendChild(make("p", "river-summary__value", formatLevel(row.levelM)));
      box.appendChild(make("p", "river-summary__meta",
        percentText(row.ratio) + " of danger level " + formatLevel(row.dangerLevelM)));
      var line = make("p", "river-summary__badges");
      line.appendChild(createStatusBadge(row.status));
      box.appendChild(line);
      box.appendChild(make("p", "river-summary__meta", "Reading at " + formatDateTimeMyt(row.timestamp)));
      els.summaryHighest.appendChild(box);
    });

    var counts = summariseStatuses(ctx.rows);
    clear(els.summaryCounts);
    STATUS_KEYS.forEach(function (key) {
      els.summaryCounts.appendChild(createStatusBadge(key, counts[key]));
    });
    els.summaryCounts.appendChild(make("span", "river-summary__note", "Total: " + ctx.rows.length + " stations"));
  }

  function renderLegend() {
    clear(els.legendList);
    STATUS_KEYS.forEach(function (key) {
      var li = make("li", "river-legend__item");
      li.appendChild(createStatusBadge(key));
      li.appendChild(make("span", "river-legend__rule", statusInfo(key).rule));
      els.legendList.appendChild(li);
    });
  }

  function renderRiverOptions() {
    // Keep the first option ("All rivers"), rebuild the rest.
    while (els.riverFilter.options.length > 1) els.riverFilter.remove(1);
    ctx.riverOptions.forEach(function (name) {
      var option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      els.riverFilter.appendChild(option);
    });
  }

  // ---------- Rendering: toolbar, list ----------

  function syncControls() {
    if (els.search.value !== state.search) els.search.value = state.search;
    els.status.value = state.statusFilter;
    els.riverFilter.value = state.riverFilter;
    setHidden(els.searchClear, state.search === "");
  }

  function createListRow(row) {
    var li = make("li", "river-list__row");
    var button = make("button", "river-list__item");
    button.type = "button";
    button.setAttribute("data-station-id", row.id);
    if (row.id === state.selectedId) button.setAttribute("aria-current", "true");
    button.appendChild(make("span", "river-list__name", row.name));
    button.appendChild(make("span", "river-list__level", row.levelM !== null ? formatLevel(row.levelM) : NO_DATA));
    button.appendChild(make("span", "river-list__place", row.river + ", " + row.area));
    if (row.ratio !== null) {
      button.appendChild(make("span", "river-list__ratio", percentText(row.ratio) + " of danger level"));
    }
    var badges = make("span", "river-list__badges");
    badges.appendChild(createStatusBadge(row.status));
    if (row.trend) badges.appendChild(createTrend(row.trend, false));
    button.appendChild(badges);
    li.appendChild(button);
    return li;
  }

  function renderList(visible) {
    clear(els.list);
    visible.forEach(function (row) { els.list.appendChild(createListRow(row)); });
    setHidden(els.list, visible.length === 0);
    setHidden(els.listEmpty, visible.length !== 0);
    setText(els.count, "Showing " + visible.length + " of " + ctx.rows.length + " stations");
  }

  // Selection changes only move aria-current, so the clicked button keeps keyboard focus.
  function markSelectedRow() {
    Array.prototype.forEach.call(els.list.querySelectorAll("[data-station-id]"), function (button) {
      if (button.getAttribute("data-station-id") === state.selectedId) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
  }

  // Requirement 3.9: a selected station that the filters hide stays in the detail panel, with a note.
  function renderSelectedNote(visible) {
    var row = getSelectedRow();
    var hiddenByFilter = row && !visible.some(function (v) { return v.id === row.id; });
    if (hiddenByFilter) {
      setText(els.selectedNote, row.name + " is selected but is not in the current list. Clear the search or filters to see it in the list.");
    }
    setHidden(els.selectedNote, !hiddenByFilter);
  }

  // ---------- Rendering: detail panel ----------

  function buildWhyText(row) {
    if (row.status === "unknown") {
      return "There is no valid river reading for this station, so its water-level status and trend cannot be worked out. " +
        "Status needs a valid level and a danger level.";
    }
    var text = "The latest level " + formatLevel(row.levelM) + " is " + percentText(row.ratio) +
      " of the danger level " + formatLevel(row.dangerLevelM) + ". " +
      statusInfo(row.status).label + " means " + lowerFirst(statusInfo(row.status).rule) + ". ";
    if (row.trend && row.trend.direction !== "unavailable") {
      text += "Compared with one hour earlier, the level is " + row.trend.direction + " (" + formatChange(row.trend.changeM) + ").";
    } else {
      text += "Trend is unavailable because one of the two readings is missing.";
    }
    return text;
  }

  function renderLevels(row) {
    clear(els.detailLevels);
    var levels = getStatusLevelsM(row.dangerLevelM, RIVER_RULES);
    if (!levels) return;
    [
      { key: "alert", text: "from " + formatLevel(levels.alertM) },
      { key: "warning", text: "above " + formatLevel(levels.warningM) },
      { key: "danger", text: "at " + formatLevel(levels.dangerM) + " or more" }
    ].forEach(function (item) {
      var li = make("li", "river-detail__level-item");
      li.appendChild(createStatusBadge(item.key));
      li.appendChild(make("span", "river-detail__level-text", item.text));
      els.detailLevels.appendChild(li);
    });
  }

  // Requirement 4.7: flood risk from the shared calculation, shown as its own item with a link to the map.
  function renderRisk(row) {
    clear(els.detailRisk);
    var risk = null;
    try {
      risk = calculateRiskLevel(
        ctx.locationById[row.id], ctx.readings[row.id], ctx.incidents[row.id], REFERENCE_DATE
      );
    } catch (e) {
      risk = null;
    }
    if (!risk) {
      els.detailRisk.appendChild(make("span", "river-detail__note", "Flood risk is not available"));
    } else {
      els.detailRisk.appendChild(createRiskBadge(risk.level));
      if (risk.partial) els.detailRisk.appendChild(make("span", "river-detail__note", "Partial data"));
    }
    var link = make("a", "river-detail__risk-link", "View on Flood Map");
    link.href = "index.html";
    els.detailRisk.appendChild(link);
  }

  function renderDetail() {
    var row = getSelectedRow();
    setHidden(els.detailEmpty, !!row);
    setHidden(els.detailBody, !row);
    if (!row) {
      setText(els.detailName, "Select a station");
      setText(els.detailSubtitle, "");
      return;
    }
    setText(els.detailName, row.name);
    setText(els.detailSubtitle, row.river + ", " + row.area);

    var known = row.status !== "unknown";
    setText(els.detailLevel, known ? formatLevel(row.levelM) : MSG_NO_READING);
    setText(els.detailTimestamp, known && row.timestamp ? "Reading at " + formatDateTimeMyt(row.timestamp) : "");
    setText(els.detailDanger, row.dangerLevelM !== null ? formatLevel(row.dangerLevelM) : NO_DATA);
    setText(els.detailRatio, known ? percentText(row.ratio) : "Not available");

    clear(els.detailStatus);
    els.detailStatus.appendChild(createStatusBadge(row.status));
    clear(els.detailTrend);
    if (known) els.detailTrend.appendChild(createTrend(row.trend, true));
    else els.detailTrend.textContent = "Not available";

    clear(els.detailMeter);
    if (known) els.detailMeter.appendChild(createMeter(row));
    setHidden(els.detailMeter, !known);

    renderLevels(row);
    renderRisk(row);
    setText(els.detailWhy, buildWhyText(row));
  }

  // ---------- Rendering: view tabs ----------

  function renderView() {
    Array.prototype.forEach.call(els.tabs, function (tab) {
      var active = tab.getAttribute("data-view") === state.view;
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.setAttribute("tabindex", active ? "0" : "-1");
    });
    setHidden(els.panelStations, state.view !== "stations");
    setHidden(els.panelComparison, state.view !== "comparison");
  }

  // ---------- Charts (task 6.4) ----------

  // Element ids for the two chart panels (see river.html).
  var CHART_PANELS = {
    hourly: {
      chart: "hourly-chart", text: "hourly-text", empty: "hourly-empty", error: "hourly-error",
      toggle: "hourly-table-toggle", wrap: "hourly-table-wrap", table: "hourly-table", scope: "hourly-scope"
    },
    comparison: {
      chart: "comparison-chart", text: "comparison-text", empty: "comparison-empty", error: "comparison-error",
      toggle: "comparison-table-toggle", wrap: "comparison-table-wrap", table: "comparison-table", scope: "comparison-scope"
    }
  };
  var COMPARISON_SCOPE = "Latest level as a percentage of danger level, highest first";
  var MSG_CHART_FAILED = "This chart could not be displayed. The text summary and data table below show the same readings.";
  var chartKeys = { hourly: null, comparison: null };   // what each chart currently shows (skip redundant redraws)
  var chartFailed = { hourly: false, comparison: false };
  var chartBindingsDone = false;
  var chartResizeTimer = null;

  function panelEl(name, part) { return byId(CHART_PANELS[name][part]); }

  function getChartAdapter() {
    return typeof activeChartAdapter !== "undefined" ? activeChartAdapter : null;
  }

  function releaseChart(name) {
    var adapter = getChartAdapter();
    var container = panelEl(name, "chart");
    try { if (adapter && container) adapter.destroy(container); } catch (e) { /* nothing left to release */ }
    if (container) clear(container);
  }

  // mode: "chart" (canvas visible), "empty" (no series) or "error" (chart failed, text and table stay).
  function setChartMode(name, mode, message) {
    var empty = panelEl(name, "empty");
    setHidden(panelEl(name, "chart"), mode !== "chart");
    setHidden(empty, mode !== "empty");
    setHidden(panelEl(name, "error"), mode !== "error");
    setHidden(panelEl(name, "toggle"), mode === "empty");
    setHidden(panelEl(name, "text"), mode === "empty");
    if (mode === "empty") {
      setText(empty, message || "");
      setTableOpen(name, false);
      setHidden(panelEl(name, "wrap"), true);
    }
  }

  function setTableOpen(name, open) {
    var toggle = panelEl(name, "toggle");
    setHidden(panelEl(name, "wrap"), !open);
    if (toggle) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.textContent = open ? "Hide data table" : "Show data table";
    }
  }

  function fillTable(name, rows) {
    var body = panelEl(name, "table").tBodies[0];
    clear(body);
    rows.forEach(function (cells) {
      var tr = document.createElement("tr");
      cells.forEach(function (text, i) {
        var cell = document.createElement(i === 0 ? "th" : "td");
        if (i === 0) cell.setAttribute("scope", "row");
        else if (i === 1 || (name === "comparison" && i === 2)) cell.className = "river-table__num";
        cell.textContent = text;
        tr.appendChild(cell);
      });
      body.appendChild(tr);
    });
  }

  function hourlyTableRows(data) {
    return data.points.map(function (p) {
      var known = p.levelM !== null;
      return [p.label || NO_DATA, known ? formatLevel(p.levelM) : NO_DATA, known ? statusInfo(p.status).label : NO_DATA];
    });
  }

  function comparisonTableRows(data) {
    var rows = data.bars.map(function (b) {
      return [b.name, formatLevel(b.levelM), b.ratioPercent.toFixed(1) + "%", b.statusLabel];
    });
    data.unknown.forEach(function (u) {
      rows.push([u.name, NO_DATA, NO_DATA, statusInfo("unknown").label]);
    });
    return rows;
  }

  // Draws through the adapter. If the adapter or Chart.js fails, the canvas is dropped, the error message
  // with Retry is shown and the text summary and data table (opened) carry the information (Requirement 8.5).
  function drawChart(name, data, locationName, onPoint) {
    var container = panelEl(name, "chart");
    var adapter = getChartAdapter();
    try {
      if (!adapter) throw new Error("No chart adapter");
      if (onPoint) {
        adapter.onPointInteraction(container, function (event) {
          if (event && event.type === "click" && event.point && event.point.id) onPoint(event.point.id);
        });
      }
      setChartMode(name, "chart");
      adapter.render(container, data, { locationName: locationName });
      // The page shows its own summary and table (with a toggle), so drop the adapter's duplicate text block.
      Array.prototype.forEach.call(container.querySelectorAll(".rainfall-chart__alt"), function (node) {
        if (node.parentNode) node.parentNode.removeChild(node);
      });
      chartFailed[name] = false;
    } catch (e) {
      releaseChart(name);
      chartFailed[name] = true;
      setChartMode(name, "error");
      setTableOpen(name, true);
    }
  }

  function ensureRetryButton(name) {
    var box = panelEl(name, "error");
    if (!box || box.querySelector("[data-chart-retry]")) return;
    var button = make("button", "river-state__retry", "Retry");
    button.type = "button";
    button.setAttribute("data-chart-retry", name);
    button.addEventListener("click", function () {
      chartKeys[name] = null;
      renderCharts(chartView(getVisibleRows()));
    });
    box.appendChild(button);
  }

  function hasHourlyData(data) {
    return data.points.some(function (p) { return p.levelM !== null; });
  }

  function renderHourlyChart(row) {
    var key = row ? row.id : "none";
    var container = panelEl("hourly", "chart");
    if (key === chartKeys.hourly) {
      // Panel may have been hidden while the chart was drawn, so fit it to the container again.
      try { var a = getChartAdapter(); if (a && !chartFailed.hourly) a.resize(container); } catch (e) { /* redraw below on next change */ }
      return;
    }
    chartKeys.hourly = key;
    releaseChart("hourly");
    if (!row) {
      setText(panelEl("hourly", "scope"), "");
      fillTable("hourly", []);
      setChartMode("hourly", "empty", "Select a station to see its water level for the last 24 hours.");
      return;
    }
    setText(panelEl("hourly", "scope"), row.name + ", " + row.river);
    var data = buildHourlyChartData(row, ctx.series[row.id], RIVER_RULES);
    if (!hasHourlyData(data)) {
      fillTable("hourly", []);
      setChartMode("hourly", "empty", "No hourly river data is available for " + row.name + ".");
      return;
    }
    setText(panelEl("hourly", "text"), getChartTextAlternative(data, row.name));
    fillTable("hourly", hourlyTableRows(data));
    setTableOpen("hourly", panelEl("hourly", "toggle").getAttribute("aria-expanded") === "true");
    drawChart("hourly", data, row.name, null);
  }

  function renderUnknownList(unknown) {
    var list = byId("comparison-unknown-list");
    clear(list);
    unknown.forEach(function (u) {
      var li = make("li", "river-panel__unknown-item");
      li.appendChild(make("span", "river-panel__unknown-name", u.name + ": "));
      li.appendChild(make("span", "river-panel__unknown-note", MSG_NO_READING + " "));
      li.appendChild(createStatusBadge("unknown"));
      list.appendChild(li);
    });
    setHidden(byId("comparison-unknown"), unknown.length === 0);
  }

  function renderComparisonChart(visible) {
    var selected = getSelectedRow();
    var scope = panelEl("comparison", "scope");
    setText(scope, COMPARISON_SCOPE + (selected ? ". Selected station: " + selected.name + ". Open the Stations tab for its details." : ""));

    var key = visible.map(function (r) { return r.id + ":" + r.status + ":" + r.levelM; }).join("|") || "none";
    var container = panelEl("comparison", "chart");
    if (key === chartKeys.comparison) {
      try { var a = getChartAdapter(); if (a && !chartFailed.comparison) a.resize(container); } catch (e) { /* redraw on next change */ }
      return;
    }
    chartKeys.comparison = key;
    releaseChart("comparison");

    var data = buildComparisonChartData(visible, RIVER_RULES);
    renderUnknownList(data.unknown);
    if (visible.length === 0) {
      fillTable("comparison", []);
      setChartMode("comparison", "empty", "No stations match your search and filters. Clear them to compare stations.");
      return;
    }
    if (data.bars.length === 0) {
      fillTable("comparison", comparisonTableRows(data));
      setChartMode("comparison", "empty", "None of the listed stations has a valid river reading to compare.");
      return;
    }
    setText(panelEl("comparison", "text"), getChartTextAlternative(data));
    fillTable("comparison", comparisonTableRows(data));
    setTableOpen("comparison", panelEl("comparison", "toggle").getAttribute("aria-expanded") === "true");
    drawChart("comparison", data, null, selectStation);
  }

  function bindChartControls() {
    if (chartBindingsDone) return;
    chartBindingsDone = true;
    Object.keys(CHART_PANELS).forEach(function (name) {
      ensureRetryButton(name);
      panelEl(name, "toggle").addEventListener("click", function () {
        setTableOpen(name, this.getAttribute("aria-expanded") !== "true");
      });
    });
    window.addEventListener("resize", function () {
      if (chartResizeTimer) clearTimeout(chartResizeTimer);
      chartResizeTimer = setTimeout(function () {
        var adapter = getChartAdapter();
        if (!adapter) return;
        Object.keys(CHART_PANELS).forEach(function (name) {
          try { if (!chartFailed[name]) adapter.resize(panelEl(name, "chart")); } catch (e) { /* next change redraws */ }
        });
      }, 100);
    });
  }

  // Draws the chart of the active view: the hourly chart for the Selected_Station (Stations tab) or the
  // comparison chart for the filtered list (Comparison tab). Only the visible panel is drawn, so Chart.js
  // never measures a hidden container; a chart drawn earlier is resized when its panel is shown again.
  // Called after every change to the selection, search, filters or active view.
  // view: { state, ctx, visibleRows, selectedRow }
  function renderCharts(view) {
    bindChartControls();
    try {
      if (view.state.view === "comparison") renderComparisonChart(view.visibleRows);
      else renderHourlyChart(view.selectedRow);
    } catch (e) {
      var name = view.state.view === "comparison" ? "comparison" : "hourly";
      chartKeys[name] = null;
      chartFailed[name] = true;
      releaseChart(name);
      setChartMode(name, "error");
      setTableOpen(name, true);
    }
  }

  // ---------- Update paths ----------

  function chartView(visible) {
    return { state: state, ctx: ctx, visibleRows: visible, selectedRow: getSelectedRow() };
  }

  // Full refresh after a search, filter or clear.
  function update() {
    var visible = getVisibleRows();
    syncControls();
    renderList(visible);
    renderSelectedNote(visible);
    renderDetail();
    renderCharts(chartView(visible));
  }

  function dispatch(event) { state = applyRiverState(state, event); }

  function selectStation(id) {
    if (!ctx || !ctx.rowById[id]) return;
    dispatch({ type: "select", id: id });
    syncUrl(id);
    setHidden(els.message, true);
    var visible = getVisibleRows();
    markSelectedRow();
    renderSelectedNote(visible);
    renderDetail();
    renderCharts(chartView(visible));
  }

  function setView(view) {
    dispatch({ type: "setView", view: view });
    renderView();
    renderCharts(chartView(getVisibleRows()));
  }

  function clearFilters() {
    dispatch({ type: "clearFilters" });
    update();
  }

  // ---------- Search suggestions ----------

  var SUGGESTION_LIMIT = 6;
  var suggest = { items: [], active: -1 };

  function closeSuggestions() {
    els.suggestions.hidden = true;
    els.suggestions.textContent = "";
    els.search.setAttribute("aria-expanded", "false");
    els.search.removeAttribute("aria-activedescendant");
    suggest.items = [];
    suggest.active = -1;
  }

  function setActiveSuggestion(index) {
    suggest.active = index;
    Array.prototype.forEach.call(els.suggestions.children, function (li, i) {
      li.setAttribute("aria-selected", i === index ? "true" : "false");
      if (i === index) {
        els.search.setAttribute("aria-activedescendant", li.id);
        li.scrollIntoView({ block: "nearest" });
      }
    });
    if (index < 0) els.search.removeAttribute("aria-activedescendant");
  }

  function chooseSuggestion(row) {
    els.search.value = row.name;
    dispatch({ type: "setSearch", value: row.name });
    closeSuggestions();
    update();
  }

  function renderSuggestions() {
    var term = els.search.value.trim().toLowerCase();
    closeSuggestions();
    if (!term) return;
    var items = ctx.rows.filter(function (row) {
      return row.name.toLowerCase() !== term && [row.name, row.river, row.area].some(function (v) {
        return typeof v === "string" && v.toLowerCase().indexOf(term) !== -1;
      });
    }).slice(0, SUGGESTION_LIMIT);
    if (items.length === 0) return;
    suggest.items = items;
    items.forEach(function (row, i) {
      var li = document.createElement("li");
      li.id = "river-suggestion-" + row.id;
      li.className = "river-search__suggestion";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.appendChild(make("span", "river-search__suggestion-name", row.name));
      li.appendChild(make("span", "river-search__suggestion-detail",
        [row.river, row.area].filter(Boolean).join(" · ")));
      // mousedown fires before blur, so the list is still open.
      li.addEventListener("mousedown", function (event) {
        event.preventDefault();
        chooseSuggestion(row);
      });
      els.suggestions.appendChild(li);
    });
    els.suggestions.hidden = false;
    els.search.setAttribute("aria-expanded", "true");
  }

  // ---------- Events ----------

  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;

    els.search.addEventListener("input", function () {
      dispatch({ type: "setSearch", value: els.search.value });
      update();
      renderSuggestions();
    });
    els.search.addEventListener("blur", closeSuggestions);
    els.search.addEventListener("keydown", function (event) {
      var open = !els.suggestions.hidden;
      if (open && event.key === "ArrowDown") {
        event.preventDefault();
        setActiveSuggestion((suggest.active + 1) % suggest.items.length);
        return;
      }
      if (open && event.key === "ArrowUp") {
        event.preventDefault();
        setActiveSuggestion((suggest.active - 1 + suggest.items.length) % suggest.items.length);
        return;
      }
      if (open && event.key === "Enter" && suggest.active >= 0) {
        event.preventDefault();
        chooseSuggestion(suggest.items[suggest.active]);
        return;
      }
      if (open && event.key === "Escape") {
        closeSuggestions();
        return;
      }
      if (event.key === "Escape" && els.search.value !== "") {
        dispatch({ type: "setSearch", value: "" });
        update();
      }
    });
    els.searchClear.addEventListener("click", function () {
      dispatch({ type: "setSearch", value: "" });
      update();
      els.search.focus();   // the clear button hides itself, so keep focus in the search box
    });
    els.status.addEventListener("change", function () {
      dispatch({ type: "setStatus", value: els.status.value });
      update();
    });
    els.riverFilter.addEventListener("change", function () {
      dispatch({ type: "setRiver", value: els.riverFilter.value });
      update();
    });
    els.clearFilters.addEventListener("click", clearFilters);
    els.listEmptyClear.addEventListener("click", function () {
      clearFilters();
      els.search.focus();
    });

    // One listener for every row (event delegation); rows are rebuilt on each filter change.
    els.list.addEventListener("click", function (event) {
      var button = event.target.closest ? event.target.closest("[data-station-id]") : null;
      if (button) selectStation(button.getAttribute("data-station-id"));
    });

    els.tabList.addEventListener("click", function (event) {
      var tab = event.target.closest ? event.target.closest("[data-view]") : null;
      if (tab) setView(tab.getAttribute("data-view"));
    });
    // Arrow keys, Home and End move between tabs (tablist pattern).
    els.tabList.addEventListener("keydown", function (event) {
      var tabs = Array.prototype.slice.call(els.tabs);
      var index = tabs.indexOf(document.activeElement);
      if (index === -1) return;
      var next = -1;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      if (next === -1) return;
      event.preventDefault();
      setView(tabs[next].getAttribute("data-view"));
      tabs[next].focus();
    });
  }

  // ---------- Start ----------

  function cacheElements() {
    els = {
      loading: byId("river-loading"),
      error: byId("river-error"),
      errorText: byId("river-error-text"),
      retry: byId("river-retry"),
      content: byId("river-content"),
      updated: byId("river-updated"),
      summaryHighest: byId("summary-highest"),
      summaryHighestEmpty: byId("summary-highest-empty"),
      summaryCounts: byId("summary-counts"),
      search: byId("river-search"),
      suggestions: byId("river-suggestions"),
      searchClear: byId("river-search-clear"),
      status: byId("river-status-filter"),
      riverFilter: byId("river-river-filter"),
      clearFilters: byId("river-clear-filters"),
      count: byId("river-count"),
      tabList: byId("river-view-tabs"),
      tabs: document.querySelectorAll("#river-view-tabs [data-view]"),
      message: byId("river-message"),
      selectedNote: byId("river-selected-note"),
      panelStations: byId("panel-stations"),
      panelComparison: byId("panel-comparison"),
      list: byId("river-list"),
      listEmpty: byId("river-list-empty"),
      listEmptyClear: byId("river-list-empty-clear"),
      detailName: byId("detail-name"),
      detailSubtitle: byId("detail-subtitle"),
      detailEmpty: byId("detail-empty"),
      detailBody: byId("detail-body"),
      detailLevel: byId("detail-level"),
      detailTimestamp: byId("detail-timestamp"),
      detailDanger: byId("detail-danger"),
      detailRatio: byId("detail-ratio"),
      detailStatus: byId("detail-status"),
      detailTrend: byId("detail-trend"),
      detailMeter: byId("detail-meter"),
      detailLevels: byId("detail-levels"),
      detailRisk: byId("detail-risk"),
      detailWhy: byId("detail-why"),
      legendList: byId("river-legend-list")
    };
  }

  function init() {
    cacheElements();
    // Retry must work even when the data failed to load, so it is bound before anything else.
    if (!retryBound && els.retry) {
      retryBound = true;
      els.retry.addEventListener("click", init);
    }
    state = typeof applyRiverState === "function"
      ? applyRiverState(null, { type: "load" })
      : { phase: "loading", view: "stations", search: "", statusFilter: "all", riverFilter: "all", selectedId: null };
    showPhase();

    ctx = readGlobals();
    if (!ctx) {
      state = Object.assign({}, state, { phase: "error" });
      setText(els.errorText, MSG_LOAD_ERROR);
      showPhase();
      return;
    }
    if (ctx.rows.length === 0) {
      showError("empty", MSG_NO_STATIONS);
      return;
    }

    try {
      // Requirement 1.9: valid ?location=, otherwise the station with the highest level.
      var query = readQuery();
      var queryId = resolveStationFromQuery(query.value, ctx.locations);
      var highest = getHighestStations(ctx.rows);
      var firstRow = sortStationRows(ctx.rows)[0];
      var preselected = queryId || (highest.length ? highest[0].id : firstRow.id);

      state = applyRiverState(state, { type: "ready" });
      state = applyRiverState(state, { type: "select", id: preselected });

      renderPageMeta();
      renderRiverOptions();
      renderSummary();
      renderLegend();
      bindEvents();
      showPhase();
      renderView();
      update();

      // Requirement 9.5: ignore an invalid value, show a notice, and point the URL at the station shown.
      var invalid = query.present && !queryId;
      setText(els.message, invalid ? MSG_NOT_FOUND : "");
      setHidden(els.message, !invalid);
      if (invalid) syncUrl(preselected);
    } catch (e) {
      state = Object.assign({}, state, { phase: "error" });
      setText(els.errorText, MSG_LOAD_ERROR);
      showPhase();
    }
  }

  // Public surface for task 6.4 (chart rendering) and tests.
  window.RiverPage = {
    getState: function () { return state; },
    getContext: function () { return ctx; },
    getVisibleRows: function () { return ctx ? getVisibleRows() : []; },
    getSelectedRow: function () { return ctx ? getSelectedRow() : null; },
    select: selectStation,
    setView: setView,
    refresh: update,
    retry: init
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
