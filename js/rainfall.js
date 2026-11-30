// Rainfall page controller (task 5.3). Wires the DOM to the pure helpers in js/rainfall-utils.js.
// Owns: the view-state reducer, the single shared selectedId, the summary strip, the legend,
// the view switcher, the Location selector and ?location= handling.
// Chart drawing is task 5.4: it fills in renderChartView() below.
// Plain script, no modules or fetch, so it works from file://.

(function () {
  "use strict";

  var MSG_LOAD_ERROR = "Rainfall data could not be loaded";
  var MSG_NO_LOCATIONS = "No monitored locations are available.";
  var MSG_NOT_FOUND = "Location not found, showing all locations";
  var LEVEL_KEYS = ["low", "moderate", "high", "unknown"];
  var SVG_NS = "http://www.w3.org/2000/svg";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // Same icon paths as the Flood Map, keyed by the `icon` value in RISK_LEVELS.
  var ICON_PATHS = {
    "check-circle": ["M22 11.1V12a10 10 0 1 1-5.9-9.1", "M22 4 12 14l-3-3"],
    "alert-triangle": ["M12 3 2 21h20L12 3z", "M12 10v5", "M12 18v.5"],
    "alert-octagon": ["M8 2h8l6 6v8l-6 6H8l-6-6V8l6-6z", "M12 8v5", "M12 16.5v.5"],
    "trending-up": ["M23 6l-9.5 9.5-5-5L1 18", "M17 6h6v6"],
    "help-circle": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17v.5"]
  };

  var ctx = null;    // { locations, readings, series, rules, levels } once data is validated
  var state = null;  // view state: { phase, activeView, selectedId, measure, notFound }
  var els = {};

  // ---------- Small helpers ----------

  function byId(id) { return document.getElementById(id); }

  function setHidden(el, hidden) {
    if (!el) return;
    if (hidden) el.setAttribute("hidden", ""); else el.removeAttribute("hidden");
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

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

  // Level badge: icon + text label, colour is secondary (Requirement 7.2).
  function createLevelBadge(levelKey) {
    var level = ctx.levels[levelKey] || ctx.levels.unknown;
    var key = ctx.levels[levelKey] ? levelKey : "unknown";
    var badge = make("span", "rainfall-badge rainfall-badge--" + key);
    badge.appendChild(createIcon(level.icon, "rainfall-badge__icon"));
    badge.appendChild(make("span", "", level.label));
    return badge;
  }

  // "08 Jun 2024, 14:30 MYT", read from the ISO string so the viewer's time zone is irrelevant.
  function formatReadingTime(iso) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || "");
    if (!match) return "Time not available";
    var month = parseInt(match[2], 10);
    return match[3] + " " + MONTHS[month - 1] + " " + match[1] + ", " + match[4] + ":" + match[5] + " MYT";
  }

  function locationName(id) {
    for (var i = 0; i < ctx.locations.length; i++) {
      if (ctx.locations[i].id === id) return ctx.locations[i].name;
    }
    return "";
  }

  // "Station: Subang" for one entry, or "Stations: Subang, Klang" for several (Requirement 11.6, 11.7).
  function stationText(entries) {
    var names = [];
    entries.forEach(function (e) {
      var name = getStationName(e.id, ctx.series);
      if (names.indexOf(name) === -1) names.push(name);
    });
    return (names.length === 1 ? "Station: " : "Stations: ") + names.join(", ");
  }

  // Source and "Last updated" lines near the page heading (Requirements 11.3, 11.4, 11.9).
  function renderPageMeta() {
    byId("rainfall-source").textContent = formatSourceLabel();
    byId("rainfall-updated").textContent = formatLastUpdated(getLastUpdated(ctx.readings));
  }

  // ---------- Load and error states (Requirements 10.6, 10.7) ----------

  function showPhase() {
    setHidden(els.loading, state.phase !== "loading");
    setHidden(els.error, state.phase !== "error" && state.phase !== "empty");
    setHidden(els.content, state.phase !== "ready");
  }

  function showError(message) {
    els.errorText.textContent = message;
    showPhase();
  }

  // Returns the validated data context, or null when a required global is missing or malformed.
  function readGlobals() {
    try {
      var ok =
        typeof LOCATIONS !== "undefined" && Array.isArray(LOCATIONS) &&
        typeof READINGS !== "undefined" && READINGS && typeof READINGS === "object" &&
        typeof RAINFALL_SERIES !== "undefined" && RAINFALL_SERIES && typeof RAINFALL_SERIES === "object" &&
        typeof RISK_RULES !== "undefined" && RISK_RULES && RISK_RULES.rainfallMmPerHour &&
        typeof RISK_LEVELS !== "undefined" && RISK_LEVELS &&
        typeof RAINFALL_RULES !== "undefined" && RAINFALL_RULES &&
        typeof RAINFALL_RULES.suddenIncreaseMinRiseMmPerHour === "number" &&
        typeof buildSuddenIncreaseList === "function" &&
        typeof detectSuddenIncreases === "function" &&
        typeof getSuddenIncreasePresentation === "function" &&
        typeof formatTimestampMYT === "function" &&
        typeof applyViewState === "function" &&
        typeof applyRainfallSelection === "function" &&
        typeof resolveLocationFromQuery === "function" &&
        typeof getHighestReading === "function" &&
        typeof summariseRainfallLevels === "function" &&
        typeof buildHourlyChartData === "function" &&
        typeof buildDailyChartData === "function" &&
        typeof buildComparisonData === "function" &&
        typeof sortComparisonEntries === "function" &&
        typeof combineSeries === "function" &&
        typeof averageTotals === "function" &&
        typeof getStationName === "function" &&
        typeof formatSourceLabel === "function" &&
        typeof formatLastUpdated === "function" &&
        typeof getLastUpdated === "function" &&
        typeof formatAverageLabel === "function" &&
        typeof isValidRainfall === "function";
      if (!ok) return null;
      return {
        locations: LOCATIONS,
        readings: READINGS,
        series: RAINFALL_SERIES,
        rules: RISK_RULES.rainfallMmPerHour,
        suddenRules: RAINFALL_RULES,
        levels: RISK_LEVELS
      };
    } catch (e) {
      return null;
    }
  }

  // ---------- Summary strip (Requirements 1.3 to 1.7) ----------

  function renderSummary() {
    var highest = getHighestReading(ctx.locations, ctx.readings);
    var box = els.summaryHighest;
    clear(box);
    setHidden(els.summaryHighestEmpty, !highest.empty);
    if (!highest.empty) {
      var value = make("div", "rainfall-summary__value");
      value.appendChild(document.createTextNode(highest.value.toFixed(1) + " "));
      value.appendChild(make("span", "rainfall-summary__unit", "mm/h"));
      box.appendChild(value);
      box.appendChild(createLevelBadge(highest.level));
      var names = highest.entries.map(function (e) { return e.name; }).join(", ");
      var prefix = highest.entries.length > 1 ? "Tied across " + highest.entries.length + " locations: " : "";
      box.appendChild(make("p", "rainfall-summary__names", prefix + names));
      box.appendChild(make("p", "rainfall-summary__meta", stationText(highest.entries)));
      box.appendChild(make("p", "rainfall-summary__meta", "Reading time: " + formatReadingTime(highest.timestamp)));
    }

    var counts = summariseRainfallLevels(ctx.locations, ctx.readings);
    clear(els.summaryCounts);
    LEVEL_KEYS.forEach(function (key) {
      var level = ctx.levels[key];
      var item = make("div", "rainfall-summary__item");
      item.setAttribute("data-level", key);
      item.appendChild(make("h3", "rainfall-summary__label", level.label));
      var v = make("div", "rainfall-summary__value");
      v.appendChild(document.createTextNode(String(counts[key]) + " "));
      v.appendChild(make("span", "rainfall-summary__unit", counts[key] === 1 ? "location" : "locations"));
      item.appendChild(v);
      item.appendChild(createLevelBadge(key));
      item.appendChild(make("p", "rainfall-summary__meta",
        key === "unknown" ? "No valid rainfall reading" : "of " + counts.total + " locations"));
      els.summaryCounts.appendChild(item);
    });
  }

  // ---------- Legend (Requirements 7.3, 7.4, 7.5) ----------

  function legendRange(key) {
    var r = ctx.rules;
    if (key === "low") return "Below " + r.moderateMin.toFixed(1) + " mm/h";
    if (key === "moderate") return r.moderateMin.toFixed(1) + " to " + r.highAbove.toFixed(1) + " mm/h";
    if (key === "high") return "Above " + r.highAbove.toFixed(1) + " mm/h";
    return "No valid reading";
  }

  function renderLegend() {
    clear(els.legendList);
    LEVEL_KEYS.forEach(function (key) {
      var li = make("li", "rainfall-legend__item");
      li.appendChild(createLevelBadge(key));
      li.appendChild(make("span", "rainfall-legend__range", legendRange(key)));
      els.legendList.appendChild(li);
    });
  }

  // ---------- Location selector (Requirements 5.1, 5.5, 5.6) ----------

  function renderSelectorOptions() {
    clear(els.select);
    var all = make("option", "", "All locations");
    all.value = "";
    els.select.appendChild(all);
    ctx.locations.slice().sort(function (a, b) {
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    }).forEach(function (loc) {
      var opt = make("option", "", loc.name + " \u2014 " + loc.area);
      opt.value = loc.id;
      els.select.appendChild(opt);
    });
  }

  function renderSelection() {
    els.select.value = state.selectedId === null ? "" : state.selectedId;
    setHidden(els.clearButton, state.selectedId === null);
    els.message.textContent = state.notFound ? MSG_NOT_FOUND : "";
    setHidden(els.message, !state.notFound);
  }

  // ---------- State changes ----------

  // One shared selectedId for every view, always changed through applyRainfallSelection.
  function dispatchSelection(action) {
    var next = applyRainfallSelection({ selectedId: state.selectedId }, action);
    state = Object.assign({}, state, { selectedId: next.selectedId, notFound: false });
    renderSelection();
    renderActiveView();
  }

  function setView(view) {
    state = applyViewState(state, { type: "SET_VIEW", view: view });
    renderActiveView();
  }

  function setMeasure(measure) {
    state = applyViewState(state, { type: "SET_MEASURE", measure: measure });
    renderActiveView();
  }

  // ---------- Chart hook for task 5.4 ----------

  // ---------- Chart views (task 5.4) ----------
  // Builds chart-ready data with the pure helpers in js/rainfall-utils.js and hands it to the
  // active ChartAdapter. The adapter draws the chart or text alternative; this file only fills
  // the headings, stats, notes, empty and error states around it.

  var MSG_CHART_ERROR = "This chart could not be displayed";
  var CHART_IDS = {
    hourly: { chart: "hourly-chart", error: "hourly-error", empty: "hourly-empty" },
    daily: { chart: "daily-chart", error: "daily-error", empty: "daily-empty" },
    comparison: { chart: "comparison-chart", error: "comparison-error", empty: "comparison-empty" }
  };

  function getAdapter() {
    return typeof activeChartAdapter !== "undefined" ? activeChartAdapter : null;
  }

  function findLocation(id) {
    for (var i = 0; i < ctx.locations.length; i++) {
      if (ctx.locations[i].id === id) return ctx.locations[i];
    }
    return null;
  }

  function allLocationIds() {
    return ctx.locations.map(function (l) { return l.id; });
  }

  // Live text under a chart that stands in for the hover tooltip. Also filled on keyboard focus.
  function getReadout(view) {
    var id = CHART_IDS[view].chart + "-readout";
    var el = byId(id);
    if (!el) {
      el = make("p", "rainfall-panel__text rainfall-chart__readout");
      el.id = id;
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      var chart = byId(CHART_IDS[view].chart);
      chart.parentNode.insertBefore(el, chart.nextSibling);
    }
    return el;
  }

  function setReadout(view, text) {
    getReadout(view).textContent = text || "";
  }

  // Shows or hides the per-chart error message. The chart container stays visible so the
  // text alternative (summary and table) remains readable when drawing fails (Requirement 9.7).
  function showChartError(view, failed) {
    setHidden(byId(CHART_IDS[view].error), !failed);
  }

  // Fallback when the active adapter throws (for example Chart.js did not load):
  // release the adapter, then render the text-only alternative in the same container.
  function renderTextFallback(container, chartData, options) {
    try {
      var adapter = getAdapter();
      if (adapter && adapter !== NullChartAdapter) adapter.destroy(container);
    } catch (e) { /* nothing left to release */ }
    try {
      NullChartAdapter.render(container, chartData, options);
    } catch (e) {
      container.textContent = "";
    }
  }

  // Hour indexes (0 to 23) with a Sudden_Increase in the shown scope, for the 24-hour chart.
  function getSuddenIndexes(selectedId) {
    var ids = selectedId === null ? allLocationIds() : [selectedId];
    var seen = {};
    ids.forEach(function (id) {
      detectSuddenIncreases(getHourlySeries(id, ctx.series), ctx.suddenRules).forEach(function (hit) {
        seen[hit.hourIndex] = true;
      });
    });
    return Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
  }

  // Draws one chart. An adapter failure is contained to this chart's container (Requirement 9.7).
  // onPoint receives the index of the hovered or focused data point.
  function drawChart(view, chartData, options, onPoint) {
    var ids = CHART_IDS[view];
    var container = byId(ids.chart);
    var adapter = getAdapter();
    try {
      if (!adapter) throw new Error("No chart adapter");
      setHidden(container, false);
      adapter.render(container, chartData, options);
      adapter.onPointInteraction(container, function (event) {
        if (event && typeof event.index === "number") onPoint(event.index);
      });
      showChartError(view, false);
    } catch (e) {
      setHidden(container, false);
      renderTextFallback(container, chartData, options);
      showChartError(view, true);
    }
  }

  // Empty state: hides the chart and shows a plain message in place of it (Requirements 2.8, 3.9).
  function showEmpty(view, message) {
    var ids = CHART_IDS[view];
    var box = byId(ids.empty);
    clear(box);
    box.appendChild(make("p", "rainfall-state__text", message));
    setHidden(box, false);
    setHidden(byId(ids.chart), true);
    setHidden(byId(ids.error), true);
    var adapter = getAdapter();
    try { if (adapter) adapter.destroy(byId(ids.chart)); } catch (e) { /* nothing left to clean up */ }
    setReadout(view, "");
  }

  function hideEmpty(view) {
    setHidden(byId(CHART_IDS[view].empty), true);
  }

  function scopeName(selectedId) {
    return selectedId === null ? undefined : locationName(selectedId);
  }

  function emptyMessage(selectedId) {
    if (selectedId === null) return "No rainfall data is available for any location.";
    var station = getStationName(selectedId, ctx.series);
    return "No rainfall data is available for " + locationName(selectedId) + "." +
      (station === "No station data" ? " No station data." : "");
  }

  // Scope subtitle: location, area and station for one location; the average label for all (Requirements 11.6, 12.4).
  function setScope(el, selectedId, averageLabel, unitText) {
    var loc = selectedId === null ? null : findLocation(selectedId);
    el.textContent = loc
      ? loc.name + ", " + loc.area + ". Station: " + getStationName(loc.id, ctx.series) + ". " + unitText
      : averageLabel + ". " + unitText;
  }

  // Chart data for the shown scope. All locations: mean of valid contributors plus the mean of
  // per-location totals, passed to the builders as { average } (Requirements 12.1, 12.6).
  function buildScopeData(selectedId, granularity) {
    var daily = granularity === "daily";
    var build = daily ? buildDailyChartData : buildHourlyChartData;
    if (selectedId === null) {
      var series = combineSeries("mean", allLocationIds(), ctx.series, granularity);
      var average = averageTotals(allLocationIds(), ctx.series, granularity);
      return {
        data: build(series, { average: average }),
        tipOptions: { contributorCount: average.count },
        average: average
      };
    }
    var one = daily ? getDailySeries(selectedId, ctx.series) : getHourlySeries(selectedId, ctx.series);
    return {
      data: build(one, { locationName: locationName(selectedId), stationName: getStationName(selectedId, ctx.series) }),
      tipOptions: undefined,
      average: null
    };
  }

  // ----- 24-hour view -----

  function renderLatestReading(selectedId) {
    var box = byId("hourly-latest");
    clear(box);
    byId("hourly-latest-label").textContent = selectedId === null ? "Highest latest reading" : "Latest reading";
    var reading = resolveHighlightReading(ctx.locations, ctx.readings, selectedId);
    if (reading.empty) {
      box.appendChild(document.createTextNode("No data "));
      box.appendChild(createLevelBadge("unknown"));
      return;
    }
    box.appendChild(document.createTextNode(formatIntensity(reading.value) + " "));
    box.appendChild(createLevelBadge(reading.level));
    var names = reading.entries.map(function (e) { return e.name; }).join(", ");
    box.appendChild(make("span", "rainfall-summary__meta",
      (selectedId === null ? names + ". " : "") + stationText(reading.entries) + ". Reading time: " + formatReadingTime(reading.timestamp)));
  }

  function renderHourly(viewState) {
    var selectedId = viewState.selectedId;
    var scope = buildScopeData(selectedId, "hourly");
    var data = scope.data;

    byId("hourly-heading").textContent = data.heading;
    setScope(byId("hourly-scope"), selectedId, formatAverageLabel(scope.average ? scope.average.count : 0),
      "Hourly rainfall in mm/h");
    byId("hourly-total-label").textContent = selectedId === null ? "24-hour total (average per location)" : "24-hour total";
    byId("hourly-total").textContent = data.total === null ? "No data" : formatAmountMm(data.total);
    renderLatestReading(selectedId);
    setReadout("hourly", "");

    if (data.empty) {
      byId("hourly-text").textContent = "";
      showEmpty("hourly", emptyMessage(selectedId));
      renderSuddenMarkers(selectedId, false);
      return;
    }
    hideEmpty("hourly");
    byId("hourly-text").textContent = data.hasGap
      ? "Some hours have no data. They are shown as gaps, not as zero rainfall."
      : "";
    drawChart("hourly", data, { locationName: scopeName(selectedId), colours: { series: "--color-brand" }, suddenIndexes: getSuddenIndexes(selectedId) },
      function (index) { setReadout("hourly", formatHourlyTooltip(data.points[index], scope.tipOptions)); });
    renderSuddenMarkers(selectedId, !byId("hourly-error") || byId("hourly-error").hasAttribute("hidden"));
  }

  // ----- 7-day view -----

  function renderDaily(viewState) {
    var selectedId = viewState.selectedId;
    var scope = buildScopeData(selectedId, "daily");
    var data = scope.data;

    byId("daily-heading").textContent = data.heading;
    setScope(byId("daily-scope"), selectedId, formatAverageLabel(scope.average ? scope.average.count : 0),
      "Daily rainfall in mm per day");
    byId("daily-total-label").textContent = selectedId === null ? "7-day total (average per location)" : "7-day total";
    byId("daily-highest-label").textContent = selectedId === null ? "Highest day (average per day)" : "Highest day";
    byId("daily-total").textContent = data.total === null ? "No data" : formatAmountMm(data.total);
    byId("daily-highest").textContent = data.highestDay
      ? formatDayLabel(data.highestDay.date) + ": " + formatAmountMm(data.highestDay.amountMm)
      : "No data";
    setReadout("daily", "");

    var partial = data.points.filter(function (p) { return p.partial; })[0];
    var partialNote = byId("daily-partial-note");
    setHidden(partialNote, !partial);
    if (partial) partialNote.textContent = partial.x + " is a partial day ending at 14:30 MYT.";

    var note = byId("daily-note");
    var missing = data.missingDayCount;
    if (missing > 0 && !data.empty) {
      note.textContent = missing + " of " + data.points.length + " days have no data.";
      setHidden(note, false);
    } else {
      setHidden(note, true);
    }

    if (data.empty) {
      byId("daily-text").textContent = "";
      showEmpty("daily", emptyMessage(selectedId));
      return;
    }
    hideEmpty("daily");
    byId("daily-text").textContent = "";
    drawChart("daily", data, { locationName: scopeName(selectedId), colours: { series: "--color-brand" } },
      function (index) { setReadout("daily", formatDailyTooltip(data.points[index], scope.tipOptions)); });
  }

  // ----- Comparison view -----

  function entryReadoutText(entry) {
    if (!isValidRainfall(entry.value)) return entry.name + " \u2014 No data";
    var text = entry.name + " (" + (entry.stationName === "No station data" ? entry.stationName : "Station: " + entry.stationName) + ") \u2014 " +
      (entry.unit === "mm/h" ? formatIntensity(entry.value) : formatAmountMm(entry.value));
    if (entry.levelKey) text += ", " + (ctx.levels[entry.levelKey] || ctx.levels.unknown).label;
    if (entry.timestamp) text += ", " + formatReadingTime(entry.timestamp);
    return text;
  }

  function getComparisonList() {
    var list = byId("comparison-list");
    if (!list) {
      list = make("ul", "rainfall-comparison");
      list.id = "comparison-list";
      list.setAttribute("aria-label", "Locations ranked by rainfall. Select one to highlight it on every view.");
      var chart = byId(CHART_IDS.comparison.chart);
      chart.parentNode.insertBefore(list, chart);
      var ref = make("div", "rainfall-reference");
      ref.id = "comparison-reference";
      chart.parentNode.insertBefore(ref, chart);
    }
    return list;
  }

  function createComparisonRow(entry, selectedId, scaleMax, lines) {
    var selected = isHighlighted(entry, selectedId);
    var valid = isValidRainfall(entry.value);
    var li = make("li");
    var btn = make("button", "rainfall-comparison__row" + (selected ? " rainfall-comparison__row--selected" : ""));
    btn.type = "button";
    btn.setAttribute("data-id", entry.id);
    btn.setAttribute("aria-pressed", selected ? "true" : "false");

    var nameBox = make("span", "rainfall-comparison__name");
    nameBox.appendChild(document.createTextNode(entry.name));
    var noStation = entry.stationName === "No station data";
    nameBox.appendChild(make("span", "rainfall-comparison__station" + (noStation ? " rainfall-comparison__station--none" : ""),
      noStation ? entry.stationName : "Station: " + entry.stationName));
    btn.appendChild(nameBox);

    var track = make("span", "rainfall-comparison__track");
    track.setAttribute("aria-hidden", "true");
    var bar = make("span", "rainfall-comparison__bar" + (entry.levelKey ? " rainfall-comparison__bar--" + entry.levelKey : ""));
    bar.style.width = valid && scaleMax > 0 ? Math.max(1, (entry.value / scaleMax) * 100) + "%" : "0";
    track.appendChild(bar);
    if (entry.unit === "mm/h" && scaleMax > 0) {
      lines.forEach(function (line) {
        var tick = make("span", "rainfall-comparison__tick");
        tick.style.left = Math.min(100, (line.value / scaleMax) * 100) + "%";
        track.appendChild(tick);
      });
    }
    btn.appendChild(track);

    var result = make("span", "rainfall-comparison__result");
    result.appendChild(make("span", "rainfall-comparison__value",
      !valid ? "No data" : entry.unit === "mm/h" ? formatIntensity(entry.value) : formatAmountMm(entry.value)));
    if (entry.levelKey) result.appendChild(createLevelBadge(entry.levelKey));
    btn.appendChild(result);

    function show() { setReadout("comparison", entryReadoutText(entry)); }
    btn.addEventListener("mouseenter", show);
    btn.addEventListener("focus", show);
    // Native button: click, Enter and Space all fire click.
    btn.addEventListener("click", function () { window.RainfallPage.select(entry.id); });

    li.appendChild(btn);
    return li;
  }

  function renderComparison(viewState) {
    var cfg = getMeasureConfig(viewState.measure);
    var entries = sortComparisonEntries(buildComparisonData(viewState.measure, ctx.locations, ctx.readings, ctx.series));
    var isIntensity = cfg.key === "latestIntensity";
    var lines = isIntensity ? getThresholdReferenceLines(ctx.rules) : [];

    byId("comparison-scope").textContent = cfg.axisLabel + ", highest first";
    setReadout("comparison", "");

    var valued = entries.filter(function (e) { return isValidRainfall(e.value); });
    var missing = entries.length - valued.length;
    byId("comparison-text").textContent = missing > 0
      ? missing + " of " + entries.length + " locations have no data for this measure. They are listed last."
      : "";

    var list = getComparisonList();
    var ref = byId("comparison-reference");
    var focusedId = list.contains(document.activeElement) ? document.activeElement.getAttribute("data-id") : null;

    if (valued.length === 0) {
      clear(list);
      clear(ref);
      showEmpty("comparison", "No rainfall data is available for any location.");
      return;
    }
    hideEmpty("comparison");

    var scaleMax = valued[0].value;
    if (isIntensity) lines.forEach(function (l) { if (l.value * 1.2 > scaleMax) scaleMax = l.value * 1.2; });

    clear(list);
    entries.forEach(function (entry) {
      list.appendChild(createComparisonRow(entry, viewState.selectedId, scaleMax, lines));
    });

    clear(ref);
    setHidden(ref, !isIntensity);
    if (isIntensity) {
      ref.appendChild(make("span", "", "Dashed marks on the bars show the level thresholds:"));
      lines.forEach(function (line) { ref.appendChild(make("span", "rainfall-reference__line", line.text)); });
    }

    if (focusedId) {
      var again = list.querySelector('[data-id="' + focusedId + '"]');
      if (again) again.focus();
    }

    drawChart("comparison", entries, { colours: { bar: "--color-brand" } }, function (index) {
      if (entries[index]) setReadout("comparison", entryReadoutText(entries[index]));
    });
  }

  // ---------- Sudden increase panel (Requirement 6) ----------

  var MSG_NO_SUDDEN = "No sudden increases in the last 24 hours";

  // Icon + text label + colour, from the shared presentation so it is identical everywhere.
  function createSuddenBadge() {
    var p = getSuddenIncreasePresentation();
    var badge = make("span", "rainfall-badge rainfall-badge--sudden");
    badge.appendChild(createIcon(p.iconKey, "rainfall-badge__icon"));
    badge.appendChild(make("span", "", p.label));
    return badge;
  }

  function createSuddenItem(entry, selectedId) {
    var selected = entry.locationId === selectedId;
    var li = make("li");
    var btn = make("button", "rainfall-sudden__item" + (selected ? " rainfall-sudden__item--selected" : ""));
    btn.type = "button";
    btn.setAttribute("data-id", entry.locationId);
    btn.setAttribute("aria-pressed", selected ? "true" : "false");
    btn.appendChild(createSuddenBadge());
    btn.appendChild(make("span", "rainfall-sudden__name", entry.name));
    btn.appendChild(make("span", "rainfall-sudden__detail",
      "Rise of " + entry.rise.toFixed(1) + " mm/h at " + formatTimestampMYT(entry.timestamp)));
    // Native button: click, Enter and Space all fire click.
    btn.addEventListener("click", function () { window.RainfallPage.select(entry.locationId); });
    li.appendChild(btn);
    return li;
  }

  function renderSudden(viewState) {
    var list = els.suddenList;
    var focusedId = list.contains(document.activeElement) ? document.activeElement.getAttribute("data-id") : null;
    var entries = buildSuddenIncreaseList(ctx.locations, ctx.series, ctx.suddenRules);

    els.suddenHelp.textContent = "A rise of at least " +
      ctx.suddenRules.suddenIncreaseMinRiseMmPerHour.toFixed(1) + " mm/h from one hour to the next at a single location (not the average). Select a location to view it.";
    clear(list);
    setHidden(els.suddenEmpty, entries.length > 0);
    setHidden(els.suddenHelp, entries.length === 0);
    entries.forEach(function (entry) { list.appendChild(createSuddenItem(entry, viewState.selectedId)); });

    if (focusedId) {
      var again = list.querySelector('[data-id="' + focusedId + '"]');
      if (again) again.focus();
    }
  }

  // Markers on the 24-hour chart plus a text list of the flagged hours for the shown scope.
  // Nothing is drawn when the scope has no sudden increase (Requirement 6.3).
  function renderSuddenMarkers(selectedId, hasChart) {
    var box = els.hourlyMarkers;
    clear(box);
    var ids = selectedId === null ? allLocationIds() : [selectedId];
    var flagged = {};
    var lines = [];
    ids.forEach(function (id) {
      detectSuddenIncreases(getHourlySeries(id, ctx.series), ctx.suddenRules).forEach(function (hit) {
        flagged[hit.hourIndex] = true;
        lines.push(locationName(id) + ": " + formatTimestampMYT(hit.timestamp) + ", rise of " +
          (Math.round(hit.rise * 10) / 10).toFixed(1) + " mm/h");
      });
    });

    if (!hasChart || lines.length === 0) {
      setHidden(box, true);
      return;
    }

    box.appendChild(make("p", "rainfall-sudden__markers-title",
      "Sudden increase marked on " + Object.keys(flagged).length + " " +
      (Object.keys(flagged).length === 1 ? "hour" : "hours") + " in this chart:"));
    var ul = make("ul", "rainfall-sudden__markers-list");
    lines.forEach(function (line) { ul.appendChild(make("li", "", line)); });
    box.appendChild(ul);
    setHidden(box, false);

    // Mark the matching rows of the chart's data table with the icon, colour and label.
    Array.prototype.forEach.call(byId("hourly-chart").querySelectorAll("tr[data-point-index]"), function (row) {
      if (!flagged[row.getAttribute("data-point-index")]) return;
      row.classList.add("rainfall-table__row--sudden");
      var head = row.querySelector("th");
      if (head) {
        var marker = createSuddenBadge();
        marker.classList.add("rainfall-sudden__marker");
        head.appendChild(marker);
      }
    });
  }

  // Called after every change to view, selection or measure. Draws only the active view.
  function renderChartView(view, viewState, data) {
    if (view === "hourly") renderHourly(viewState);
    else if (view === "daily") renderDaily(viewState);
    else renderComparison(viewState);
  }

  // Redraw every chart through the adapter when the window size changes (Requirement 9.5).
  var resizeTimer = null;
  function onResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var adapter = getAdapter();
      if (!adapter) return;
      Object.keys(CHART_IDS).forEach(function (view) {
        try { adapter.resize(byId(CHART_IDS[view].chart)); } catch (e) { showChartError(view, true); }
      });
    }, 100);
  }

  // Shows the active panel, updates the tabs and measure switch, then calls the chart hook.
  function renderActiveView() {
    var views = ["hourly", "daily", "comparison"];
    views.forEach(function (v) {
      var active = v === state.activeView;
      var tab = byId("tab-" + v);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.setAttribute("tabindex", active ? "0" : "-1");
      setHidden(byId("panel-" + v), !active);
    });
    Array.prototype.forEach.call(els.measureButtons, function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-measure") === state.measure ? "true" : "false");
    });
    renderChartView(state.activeView, state, ctx);
    renderSudden(state);
  }

  // ---------- Events ----------

  function bindEvents() {
    var tabs = Array.prototype.slice.call(els.viewTabs.querySelectorAll("[role=tab]"));
    tabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () { setView(tab.getAttribute("data-view")); });
      tab.addEventListener("keydown", function (event) {
        var target = null;
        if (event.key === "ArrowRight") target = tabs[(index + 1) % tabs.length];
        else if (event.key === "ArrowLeft") target = tabs[(index + tabs.length - 1) % tabs.length];
        else if (event.key === "Home") target = tabs[0];
        else if (event.key === "End") target = tabs[tabs.length - 1];
        if (target) {
          event.preventDefault();
          setView(target.getAttribute("data-view"));
          target.focus();
        }
      });
    });

    Array.prototype.forEach.call(els.measureButtons, function (btn) {
      btn.addEventListener("click", function () { setMeasure(btn.getAttribute("data-measure")); });
    });

    window.addEventListener("resize", onResize);

    els.select.addEventListener("change", function () {
      if (els.select.value === "") dispatchSelection({ type: "CLEAR" });
      else dispatchSelection({ type: "SELECT", id: els.select.value });
    });

    els.clearButton.addEventListener("click", function () {
      dispatchSelection({ type: "CLEAR" });
      els.select.focus(); // the button hides itself, so keep keyboard focus in the controls
    });
  }

  // ---------- Start ----------

  function init() {
    els = {
      loading: byId("rainfall-loading"),
      error: byId("rainfall-error"),
      errorText: byId("rainfall-error-text"),
      content: byId("rainfall-content"),
      summaryHighest: byId("summary-highest"),
      summaryHighestEmpty: byId("summary-highest-empty"),
      summaryCounts: byId("summary-counts"),
      viewTabs: byId("view-tabs"),
      measureButtons: document.querySelectorAll("#measure-switch [data-measure]"),
      select: byId("location-select"),
      clearButton: byId("clear-selection"),
      message: byId("location-message"),
      legendList: byId("rainfall-legend-list"),
      suddenList: byId("rainfall-sudden-list"),
      suddenHelp: byId("rainfall-sudden-help"),
      suddenEmpty: byId("rainfall-sudden-empty"),
      hourlyMarkers: byId("hourly-markers")
    };

    state = applyViewStateSafe({ type: "LOAD_START" });
    showPhase();

    ctx = readGlobals();
    if (!ctx) {
      state = Object.assign({}, state, { phase: "error" });
      showError(MSG_LOAD_ERROR);
      return;
    }
    if (ctx.locations.length === 0) {
      state = applyViewState(state, { type: "LOAD_EMPTY" });
      showError(MSG_NO_LOCATIONS);
      return;
    }

    try {
      var params = new URLSearchParams(window.location.search);
      var resolved = resolveLocationFromQuery(params.get("location"), ctx.locations);
      state = applyViewState(state, { type: "LOAD_SUCCESS" });
      state = Object.assign({}, state, { selectedId: resolved.selectedId, notFound: resolved.notFound });

      renderPageMeta();
      renderSelectorOptions();
      renderSummary();
      renderLegend();
      bindEvents();
      showPhase();
      renderSelection();
      renderActiveView();
    } catch (e) {
      state = Object.assign({}, state, { phase: "error" });
      showError(MSG_LOAD_ERROR);
    }
  }

  // applyViewState may itself be missing when rainfall-utils.js failed to load.
  function applyViewStateSafe(event) {
    if (typeof applyViewState === "function") return applyViewState(null, event);
    return { phase: "loading", activeView: "hourly", selectedId: null, measure: "latestIntensity", notFound: false };
  }

  // Public surface for task 5.4 (chart rendering) and tests.
  window.RainfallPage = {
    getState: function () { return state; },
    getContext: function () { return ctx; },
    select: function (id) { dispatchSelection({ type: "SELECT", id: id }); },
    clearSelection: function () { dispatchSelection({ type: "CLEAR" }); },
    setView: setView,
    setMeasure: setMeasure,
    renderActiveView: renderActiveView,
    createLevelBadge: createLevelBadge,
    locationName: locationName
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
