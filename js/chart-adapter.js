// Chart rendering boundary for the Rainfall page (Requirement 9).
// Defines the ChartAdapter interface and NullChartAdapter, which loads no chart library and
// renders only the always-visible text alternative (summary sentence + data table).
// A concrete library adapter can be added later behind the same interface; swap it in by
// changing the one line that sets activeChartAdapter.
//
// Colours: callers pass CSS custom property names only (for example "--color-risk-high").
// No literal colour values appear in this file.
// Loaded as a plain script in the browser (globals) and required from Node via the guard at the bottom.

// In the browser the helpers are globals from js/rainfall-utils.js. In Node they come from require().
var CHART_UTILS =
  typeof formatAmountMm !== "undefined" && typeof isValidRainfall !== "undefined"
    ? {
        getChartTextAlternative: getChartTextAlternative,
        formatAmountMm: formatAmountMm,
        formatIntensity: formatIntensity,
        isValidRainfall: isValidRainfall,
        RAIN_NO_DATA_TEXT: RAIN_NO_DATA_TEXT
      }
    : typeof require === "undefined"
    ? {
        // River page: rainfall-utils.js is not loaded, and only the river chart kinds are drawn.
        getChartTextAlternative: function () { return ""; },
        formatAmountMm: function (v) { return String(v); },
        formatIntensity: function (v) { return String(v); },
        isValidRainfall: function (v) { return typeof v === "number" && isFinite(v) && v >= 0; },
        RAIN_NO_DATA_TEXT: "No data"
      }
    : (function () {
        var u = require("./rainfall-utils.js");
        return {
          getChartTextAlternative: u.getChartTextAlternative,
          formatAmountMm: u.formatAmountMm,
          formatIntensity: u.formatIntensity,
          isValidRainfall: u.isValidRainfall,
          RAIN_NO_DATA_TEXT: "No data"
        };
      })();

// true only for a CSS custom property name such as "--color-brand" (Requirement 9.4).
function isCssCustomPropertyName(value) {
  return typeof value === "string" && /^--[A-Za-z0-9_-]+$/.test(value);
}

// Returns a copy of a { role: "--token" } map holding only valid custom property names.
// Literal colours (hex, rgb(), names) are dropped, never passed on.
function sanitiseColourOptions(colours) {
  var out = {};
  if (!colours || typeof colours !== "object") return out;
  Object.keys(colours).forEach(function (key) {
    if (isCssCustomPropertyName(colours[key])) out[key] = colours[key];
  });
  return out;
}

// The ChartAdapter interface. Every adapter implements these four methods.
// An adapter never reads data/*.js. It only receives chart-ready data built by rainfall-utils.js:
// buildHourlyChartData / buildDailyChartData (an object with points) or
// buildComparisonData (an array of entries, or { entries }).
//
// options: { locationName, colours: { role: "--custom-property-name" } }
var ChartAdapter = {
  // Draws or updates the chart in container. Idempotent: calling it again with new data
  // replaces the earlier output and never stacks a second chart.
  render: function (container, chartData, options) {},

  // Removes everything the adapter created in container and releases listeners.
  destroy: function (container) {},

  // Redraws to fit the container after its size changes.
  resize: function (container) {},

  // Registers callback({ type, index, point }) for hover and focus on a data point.
  // type is "hover" or "focus". A second call replaces the first callback.
  onPointInteraction: function (container, callback) {}
};

// ---------- NullChartAdapter ----------

// Per-container state: { callback, bound }. A WeakMap keeps it off the DOM element.
var nullAdapterState = typeof WeakMap !== "undefined" ? new WeakMap() : null;

function nullAdapterGetState(container) {
  if (!nullAdapterState || !container) return { callback: null, bound: false, data: null };
  var state = nullAdapterState.get(container);
  if (!state) {
    state = { callback: null, bound: false, data: null };
    nullAdapterState.set(container, state);
  }
  return state;
}

function escapeChartText(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Normalises the three chart-data shapes to { kind, rows, unit } where each row is
// { label, value (number|null), text, extra }. Missing values are shown as "No data", never 0.
function nullAdapterRows(chartData) {
  if (isRiverChartData(chartData)) return riverNullRows(chartData);
  if (isHistoryChartData(chartData)) return historyNullRows(chartData);
  var entries = Array.isArray(chartData) ? chartData : chartData && chartData.entries;
  if (Array.isArray(entries)) {
    return {
      kind: "comparison",
      rows: entries.map(function (e) {
        var ok = CHART_UTILS.isValidRainfall(e.value);
        var text = !ok
          ? CHART_UTILS.RAIN_NO_DATA_TEXT
          : e.unit === "mm/h"
            ? CHART_UTILS.formatIntensity(e.value)
            : CHART_UTILS.formatAmountMm(e.value);
        return { label: e.name, value: ok ? e.value : null, text: text, extra: e.levelKey || null };
      })
    };
  }
  var points = chartData && Array.isArray(chartData.points) ? chartData.points : [];
  var daily = points.length > 0 && points[0].date !== undefined;
  return {
    kind: daily ? "daily" : "hourly",
    rows: points.map(function (p) {
      var ok = CHART_UTILS.isValidRainfall(p.y);
      var text = !ok
        ? CHART_UTILS.RAIN_NO_DATA_TEXT
        : daily
          ? CHART_UTILS.formatAmountMm(p.y)
          : CHART_UTILS.formatIntensity(p.y);
      return { label: daily && p.label ? p.label : p.x, value: ok ? p.y : null, text: text, extra: null };
    })
  };
}

// ---------- River chart kinds (river-monitoring task 5.1) ----------
// chartData.kind "riverHourly" or "riverComparison" (built by js/river-utils.js).
// Missing values stay null and show as "No data". They are never drawn or listed as 0.

var RIVER_NO_DATA_TEXT = "No data";

function isRiverChartData(chartData) {
  return !!chartData && (chartData.kind === "riverHourly" || chartData.kind === "riverComparison");
}

function riverIsNumber(v) {
  return typeof v === "number" && isFinite(v);
}

function riverCapitalise(text) {
  var s = String(text === null || text === undefined ? "" : text);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function riverLevelText(v) {
  return riverIsNumber(v) ? v.toFixed(2) + " m" : RIVER_NO_DATA_TEXT;
}

function riverPercentText(v) {
  return riverIsNumber(v) ? v.toFixed(1) + "%" : RIVER_NO_DATA_TEXT;
}

// Reads a level from a number or from an object such as { levelM }.
function riverPickLevel(value) {
  if (riverIsNumber(value)) return value;
  return value && riverIsNumber(value.levelM) ? value.levelM : null;
}

function riverStatusText(status) {
  if (status && typeof status === "object") return riverCapitalise(status.label || status.key || "");
  return riverCapitalise(status);
}

function riverSummary(chartData, name) {
  if (chartData.kind === "riverHourly") {
    var station = chartData.stationName || name || "this station";
    var pts = Array.isArray(chartData.points) ? chartData.points : [];
    var valid = pts.filter(function (p) { return riverIsNumber(p.levelM); });
    if (valid.length === 0) return station + ": no river level data for the last 24 hours.";
    var latest = riverPickLevel(chartData.latest);
    if (latest === null) latest = valid[valid.length - 1].levelM;
    var status = (chartData.latest && chartData.latest.status) || valid[valid.length - 1].status || "";
    var peak = riverPickLevel(chartData.peak);
    if (peak === null) peak = Math.max.apply(null, valid.map(function (p) { return p.levelM; }));
    var trend = chartData.trend;
    var trendText = trend && typeof trend === "object" ? (trend.label || trend.direction) : trend;
    var text = station + ": latest river level " + riverLevelText(latest);
    if (status) text += ", status " + riverStatusText(status);
    text += ". Peak in the last 24 hours " + riverLevelText(peak) + ".";
    if (trendText) text += " Trend: " + String(trendText).toLowerCase() + ".";
    return text;
  }
  var bars = Array.isArray(chartData.bars) ? chartData.bars : [];
  var unknown = Array.isArray(chartData.unknown) ? chartData.unknown : [];
  var s = "River level as a percentage of danger level for " + (bars.length + unknown.length) + " stations.";
  if (bars.length > 0) {
    s += " " + bars.map(function (b) {
      return b.name + " " + riverPercentText(b.ratioPercent) + ", " + (b.statusLabel || riverStatusText(b.status));
    }).join("; ") + ".";
  }
  if (unknown.length > 0) {
    s += " No river reading: " + unknown.map(function (u) { return u.name; }).join(", ") + ".";
  }
  return s;
}

// Rows for the text table: { label, value, text, extra }.
function riverNullRows(chartData) {
  if (chartData.kind === "riverHourly") {
    return {
      kind: "riverHourly",
      rows: (Array.isArray(chartData.points) ? chartData.points : []).map(function (p) {
        var ok = riverIsNumber(p.levelM);
        return {
          label: p.label,
          value: ok ? p.levelM : null,
          text: ok ? riverLevelText(p.levelM) : RIVER_NO_DATA_TEXT,
          extra: ok && p.status ? riverStatusText(p.status) : null
        };
      })
    };
  }
  var rows = (Array.isArray(chartData.bars) ? chartData.bars : []).map(function (b) {
    var ok = riverIsNumber(b.ratioPercent);
    return {
      label: b.name,
      value: ok ? b.ratioPercent : null,
      text: ok ? riverPercentText(b.ratioPercent) + " (" + riverLevelText(b.levelM) + ")" : RIVER_NO_DATA_TEXT,
      extra: b.statusLabel || riverStatusText(b.status)
    };
  });
  (Array.isArray(chartData.unknown) ? chartData.unknown : []).forEach(function (u) {
    rows.push({ label: u.name, value: null, text: "No river reading", extra: "Unknown" });
  });
  return { kind: "riverComparison", rows: rows };
}

// ---------- History chart kinds (historical-incident-analysis task 4.1) ----------
// chartData.kind "historyMonthly" or "historyPeriods" (built by js/history-utils.js).
// Counts are whole numbers. A count of 0 is a real value and is always shown as "0".

// Fallback period styles (token names only, no colour values). options.periodStyles overrides them.
var HISTORY_DEFAULT_PERIOD_STYLES = {
  northeast: { colourToken: "--color-monsoon-northeast", patternToken: "--pattern-monsoon-northeast", label: "Northeast Monsoon" },
  southwest: { colourToken: "--color-monsoon-southwest", patternToken: "--pattern-monsoon-southwest", label: "Southwest Monsoon" },
  inter: { colourToken: "--color-monsoon-inter", patternToken: "--pattern-monsoon-inter", label: "Inter-monsoon" }
};

function isHistoryChartData(chartData) {
  return !!chartData && (chartData.kind === "historyMonthly" || chartData.kind === "historyPeriods");
}

function historyCount(v) {
  return typeof v === "number" && isFinite(v) ? v : 0;
}

function historyCountText(n) {
  return n + (n === 1 ? " incident" : " incidents");
}

function historyPeriodStyle(key, options) {
  var custom = options && options.periodStyles && options.periodStyles[key];
  var base = HISTORY_DEFAULT_PERIOD_STYLES[key] || {};
  return {
    colourToken: (custom && custom.colourToken) || base.colourToken || "",
    patternToken: (custom && custom.patternToken) || base.patternToken || "",
    label: (custom && custom.label) || base.label || ""
  };
}

function historyPeriodLabel(key, options) {
  return historyPeriodStyle(key, options).label || String(key === null || key === undefined ? "" : key);
}

// Rows for the text table: { label, value, text, extra }. extra is the monsoon period name (monthly only).
function historyNullRows(chartData, options) {
  if (chartData.kind === "historyMonthly") {
    var labels = Array.isArray(chartData.labels) ? chartData.labels : [];
    var counts = Array.isArray(chartData.counts) ? chartData.counts : [];
    var keys = Array.isArray(chartData.periodKeys) ? chartData.periodKeys : [];
    return {
      kind: "historyMonthly",
      rows: labels.map(function (label, i) {
        var n = historyCount(counts[i]);
        return { label: label, value: n, text: String(n), extra: historyPeriodLabel(keys[i], options) };
      })
    };
  }
  return {
    kind: "historyPeriods",
    rows: (Array.isArray(chartData.periods) ? chartData.periods : []).map(function (p) {
      var n = historyCount(p.count);
      return { label: p.label || historyPeriodLabel(p.key, options), value: n, text: String(n), extra: null };
    })
  };
}

function historySummary(chartData, options) {
  var title = chartData.title || (chartData.kind === "historyMonthly" ? "Incidents by month" : "Incidents by monsoon period");
  var rows = historyNullRows(chartData, options).rows;
  var total = rows.reduce(function (sum, r) { return sum + r.value; }, 0);
  var s = title + ": " + historyCountText(total) + " in total.";
  if (rows.length > 0) {
    s += " " + rows.map(function (r) { return r.label + " " + r.text; }).join("; ") + ".";
  }
  return s;
}

var NULL_ADAPTER_HEADERS = {
  historyMonthly: ["Month", "Incidents", "Monsoon period"],
  historyPeriods: ["Monsoon period", "Incidents"],
  hourly: ["Hour (MYT)", "Rainfall intensity"],
  daily: ["Day", "Rainfall amount"],
  comparison: ["Location", "Rainfall"],
  riverHourly: ["Hour (MYT)", "Water level (m)", "Water-level status"],
  riverComparison: ["Station", "Level (% of danger level)", "Water-level status"]
};

// Builds the markup for the text alternative: one summary sentence and one table.
// Classes match css/rainfall.css (rainfall-chart__alt, rainfall-chart__alt-scroll, rainfall-table).
function buildNullAdapterMarkup(chartData, options) {
  var locationName = options && options.locationName;
  var summary = isRiverChartData(chartData)
    ? riverSummary(chartData, locationName)
    : isHistoryChartData(chartData)
      ? historySummary(chartData, options)
      : CHART_UTILS.getChartTextAlternative(chartData, locationName);
  var model = isHistoryChartData(chartData) ? historyNullRows(chartData, options) : nullAdapterRows(chartData);
  var headers = NULL_ADAPTER_HEADERS[model.kind];
  var isRiver = model.kind === "riverHourly" || model.kind === "riverComparison" || model.kind === "historyMonthly";
  var hasLevel = (model.kind === "comparison" || isRiver) && model.rows.some(function (r) { return r.extra; });

  var html = '<div class="rainfall-chart__alt">';
  html += '<p class="rainfall-chart__alt-summary">' + escapeChartText(summary) + "</p>";
  if (model.rows.length > 0) {
    html += '<div class="rainfall-chart__alt-scroll">';
    html += '<table class="rainfall-table"><caption class="visually-hidden">' +
      escapeChartText(summary) + "</caption><thead><tr>";
    html += '<th scope="col">' + escapeChartText(headers[0]) + "</th>";
    html += '<th scope="col" class="rainfall-table__num">' + escapeChartText(headers[1]) + "</th>";
    if (hasLevel) html += '<th scope="col">' + escapeChartText(headers[2] || "Level") + "</th>";
    html += "</tr></thead><tbody>";
    model.rows.forEach(function (row, index) {
      html += '<tr data-point-index="' + index + '">';
      html += '<th scope="row">' + escapeChartText(row.label) + "</th>";
      html += '<td class="rainfall-table__num">' + escapeChartText(row.text) + "</td>";
      if (hasLevel) html += "<td>" + escapeChartText(row.extra ? row.extra.charAt(0).toUpperCase() + row.extra.slice(1) : "") + "</td>";
      html += "</tr>";
    });
    html += "</tbody></table></div>";
  }
  return html + "</div>";
}

// Finds the data row an event happened in, or null.
function nullAdapterFindRow(event, container) {
  var node = event && event.target;
  while (node && node !== container) {
    if (node.getAttribute && node.getAttribute("data-point-index") !== null && node.tagName === "TR") return node;
    node = node.parentNode;
  }
  return null;
}

function nullAdapterBind(container, state) {
  if (state.bound || !container || typeof container.addEventListener !== "function") return;
  function fire(type) {
    return function (event) {
      if (!state.callback) return;
      var row = nullAdapterFindRow(event, container);
      if (!row) return;
      var index = parseInt(row.getAttribute("data-point-index"), 10);
      var rows = state.data ? nullAdapterRows(state.data).rows : [];
      state.callback({ type: type, index: index, point: rows[index] || null });
    };
  }
  container.addEventListener("mouseover", fire("hover"));
  container.addEventListener("focusin", fire("focus"));
  state.bound = true;
}

var NullChartAdapter = {
  // Loads nothing. Replaces the container content, so repeated calls give identical output.
  render: function (container, chartData, options) {
    if (!container) return;
    // Colours are accepted for interface parity but this adapter draws nothing that uses them.
    sanitiseColourOptions(options && options.colours);
    var state = nullAdapterGetState(container);
    state.data = chartData;
    container.innerHTML = buildNullAdapterMarkup(chartData, options);
    nullAdapterBind(container, state);
  },

  destroy: function (container) {
    if (!container) return;
    var state = nullAdapterGetState(container);
    state.callback = null;
    state.data = null;
    container.innerHTML = "";
  },

  // The text alternative is fluid markup, so there is nothing to redraw.
  resize: function (container) {},

  onPointInteraction: function (container, callback) {
    if (!container) return;
    var state = nullAdapterGetState(container);
    state.callback = typeof callback === "function" ? callback : null;
    nullAdapterBind(container, state);
  }
};

// ---------- ChartJsAdapter (task 11.3) ----------
// Draws bar charts with Chart.js v4 (global Chart, lib/chartjs/chart.umd.js).
// The NullChartAdapter text alternative (summary + table) is rendered under the canvas and stays visible.
// Active through the activeChartAdapter line below. If Chart.js is missing, render throws and
// js/rainfall.js falls back to NullChartAdapter plus the per-chart error message.
//
// Colours: every colour is read from a CSS custom property at render time with getComputedStyle.
// Nothing here holds a literal colour value.

// Rainfall level key (from getRainfallLevel) to the shared risk colour token.
var CHARTJS_LEVEL_TOKENS = {
  low: "--color-risk-low",
  moderate: "--color-risk-moderate",
  high: "--color-risk-high",
  unknown: "--color-risk-unknown"
};

var CHARTJS_DEFAULT_TOKENS = {
  series: "--color-brand",
  bar: "--color-brand",
  text: "--color-text",
  muted: "--color-text-muted",
  grid: "--color-border",
  surface: "--color-surface",
  marker: "--color-brand-dark",
  reference: "--color-text"
};

// Per-container state: { chart, callback, lastIndex, canvas, model }.
var chartJsState = typeof WeakMap !== "undefined" ? new WeakMap() : null;

function chartJsGetState(container) {
  var state = chartJsState && chartJsState.get(container);
  if (!state) {
    state = { chart: null, callback: null, lastIndex: -1, canvas: null, model: null, keyHandler: null };
    if (chartJsState) chartJsState.set(container, state);
  }
  return state;
}

// Resolves a custom property name to its computed value. Returns "" when it is not defined.
function chartJsResolveToken(token) {
  if (!isCssCustomPropertyName(token) || typeof getComputedStyle !== "function" || typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim();
}

// Builds { role: resolved colour } from the default tokens overridden by valid caller tokens.
function chartJsResolveColours(colours) {
  var tokens = {};
  var given = sanitiseColourOptions(colours);
  Object.keys(CHARTJS_DEFAULT_TOKENS).forEach(function (k) { tokens[k] = CHARTJS_DEFAULT_TOKENS[k]; });
  Object.keys(given).forEach(function (k) { tokens[k] = given[k]; });
  var out = {};
  Object.keys(tokens).forEach(function (k) { out[k] = chartJsResolveToken(tokens[k]); });
  return out;
}

function chartJsThresholdLines() {
  var fn = typeof getThresholdReferenceLines !== "undefined"
    ? getThresholdReferenceLines
    : require("./rainfall-utils.js").getThresholdReferenceLines;
  return fn();
}

// Turns chart data into { kind, labels, values, texts, colourTokens, flagged, unit, axisTitle, lines }.
// Missing values become null so Chart.js leaves a gap. They are never turned into 0.
function chartJsBuildModel(chartData, options) {
  var colours = chartJsResolveColours(options && options.colours);
  var base = nullAdapterRows(chartData);
  var flaggedList = (options && options.suddenIndexes) || [];
  var model = {
    kind: base.kind,
    labels: [],
    values: [],
    texts: [],
    barColours: [],
    flagged: [],
    colours: colours,
    unit: "mm",
    axisTitle: "",
    lines: []
  };

  if (base.kind === "comparison") {
    var entries = Array.isArray(chartData) ? chartData : chartData.entries;
    var intensity = entries.length > 0 && entries[0].unit === "mm/h";
    model.unit = intensity ? "mm/h" : "mm";
    model.axisTitle = intensity ? "Rainfall intensity (mm/h)" : "Rainfall amount (mm)";
    entries.forEach(function (e, i) {
      var ok = CHART_UTILS.isValidRainfall(e.value);
      model.labels.push(e.name);
      model.values.push(ok ? e.value : null);
      model.texts.push(base.rows[i].text + (e.levelKey ? ", " + e.levelKey.charAt(0).toUpperCase() + e.levelKey.slice(1) : ""));
      var tokenColour = e.levelKey && CHARTJS_LEVEL_TOKENS[e.levelKey]
        ? chartJsResolveToken(CHARTJS_LEVEL_TOKENS[e.levelKey]) : "";
      model.barColours.push(tokenColour || colours.bar);
      model.flagged.push(false);
    });
    if (intensity) model.lines = chartJsThresholdLines();
    return model;
  }

  var points = chartData && Array.isArray(chartData.points) ? chartData.points : [];
  var daily = base.kind === "daily";
  model.unit = daily ? "mm" : "mm/h";
  model.axisTitle = daily ? "Rainfall amount (mm)" : "Rainfall intensity (mm/h)";
  points.forEach(function (p, i) {
    var ok = CHART_UTILS.isValidRainfall(p.y);
    model.labels.push(p.x);
    model.values.push(ok ? p.y : null);
    model.texts.push(p.x + " \u2014 " + base.rows[i].text);
    model.barColours.push(colours.series);
    model.flagged.push(!!p.sudden || flaggedList.indexOf(i) !== -1);
  });
  return model;
}

// Plugin: dashed vertical reference lines with a short label for the comparison intensity view.
var chartJsReferencePlugin = {
  id: "rainfallReferenceLines",
  afterDatasetsDraw: function (chart, args, opts) {
    if (!opts || !opts.lines || !opts.lines.length) return;
    var x = chart.scales.x;
    var area = chart.chartArea;
    var ctx = chart.ctx;
    ctx.save();
    ctx.strokeStyle = opts.colour;
    ctx.fillStyle = opts.colour;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.font = "12px sans-serif";
    opts.lines.forEach(function (line) {
      var px = x.getPixelForValue(line.value);
      if (px < area.left || px > area.right) return;
      ctx.beginPath();
      ctx.moveTo(px, area.top);
      ctx.lineTo(px, area.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillText(line.label || String(line.value), Math.min(px + 4, area.right - 40), area.top + 12);
      ctx.setLineDash([6, 4]);
    });
    ctx.restore();
  }
};

function chartJsNotify(state, type, index) {
  if (!state.callback || index < 0 || index === state.lastIndex) return;
  state.lastIndex = index;
  var model = state.model;
  state.callback({
    type: type,
    index: index,
    point: model ? { label: model.labels[index], value: model.values[index], text: model.texts[index], id: model.ids ? model.ids[index] : undefined } : null
  });
}

// Shows the tooltip and notifies the callback for one bar.
function chartJsActivate(state, index, type) {
  var chart = state.chart;
  if (!chart || index < 0 || index >= state.model.values.length) return;
  var active = [{ datasetIndex: 0, index: index }];
  chart.setActiveElements(active);
  if (chart.tooltip) {
    var meta = chart.getDatasetMeta(0).data[index];
    chart.tooltip.setActiveElements(active, { x: meta ? meta.x : 0, y: meta ? meta.y : 0 });
  }
  chart.update("none");
  state.focusIndex = index;
  state.lastIndex = -1;
  chartJsNotify(state, type, index);
}

function chartJsBindKeyboard(state, canvas) {
  canvas.addEventListener("focus", function () {
    if (state.model && state.model.values.length > 0) {
      chartJsActivate(state, state.focusIndex >= 0 ? state.focusIndex : 0, "focus");
    }
  });
  canvas.addEventListener("blur", function () {
    if (!state.chart) return;
    state.chart.setActiveElements([]);
    if (state.chart.tooltip) state.chart.tooltip.setActiveElements([], { x: 0, y: 0 });
    state.chart.update("none");
    state.lastIndex = -1;
  });
  canvas.addEventListener("keydown", function (event) {
    var n = state.model ? state.model.values.length : 0;
    if (n === 0) return;
    var i = state.focusIndex >= 0 ? state.focusIndex : 0;
    var horizontal = state.model.kind === "comparison" || state.model.horizontal === true;
    var next = i;
    if (state.model.activatable && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      state.lastIndex = -1;
      chartJsNotify(state, "click", i);
      return;
    }
    if (event.key === "ArrowRight" || (horizontal && event.key === "ArrowDown")) next = Math.min(n - 1, i + 1);
    else if (event.key === "ArrowLeft" || (horizontal && event.key === "ArrowUp")) next = Math.max(0, i - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = n - 1;
    else return;
    event.preventDefault();
    chartJsActivate(state, next, "focus");
  });
}

// ---------- River charts (task 5.1) ----------

var RIVER_STATUS_TOKEN_PREFIX = "--color-status-";

// Plugin: dashed reference lines with text labels. Kept apart from rainfallReferenceLines.
// opts.axis "y" draws horizontal lines (hourly chart); "x" draws vertical lines (comparison chart).
var riverReferenceLinesPlugin = {
  id: "riverReferenceLines",
  afterDatasetsDraw: function (chart, args, opts) {
    if (!opts || !opts.lines || !opts.lines.length) return;
    var scale = chart.scales[opts.axis];
    var area = chart.chartArea;
    var ctx = chart.ctx;
    if (!scale) return;
    ctx.save();
    ctx.lineWidth = 2;
    ctx.font = "12px sans-serif";
    opts.lines.forEach(function (line, i) {
      var px = scale.getPixelForValue(line.value);
      var colour = line.colour || opts.colour;
      ctx.strokeStyle = colour;
      ctx.fillStyle = colour;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      if (opts.axis === "y") {
        if (px < area.top || px > area.bottom) return;
        ctx.moveTo(area.left, px);
        ctx.lineTo(area.right, px);
      } else {
        if (px < area.left || px > area.right) return;
        ctx.moveTo(px, area.top);
        ctx.lineTo(px, area.bottom);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      var label = line.label || String(line.value);
      if (opts.axis === "y") {
        ctx.textAlign = "right";
        ctx.fillText(label, area.right - 4, px - 4);
      } else {
        ctx.textAlign = "left";
        ctx.fillText(label, Math.min(px + 4, area.right - ctx.measureText(label).width), area.top + 12 + (i % 3) * 14);
      }
    });
    ctx.restore();
  }
};

// Builds { kind, horizontal, labels, ids, values, texts, pointColours, lines, axisMax, axisTitle, colours }.
function chartJsBuildRiverModel(chartData, options) {
  var colours = chartJsResolveColours(options && options.colours);
  var rows = riverNullRows(chartData).rows;
  var model = {
    kind: chartData.kind,
    horizontal: chartData.kind === "riverComparison",
    activatable: chartData.kind === "riverComparison",
    labels: [],
    ids: null,
    values: [],
    texts: [],
    pointColours: [],
    lines: [],
    axisMax: undefined,
    axisTitle: "",
    colours: colours
  };
  function lineColour(token) {
    return (isCssCustomPropertyName(token) && chartJsResolveToken(token)) || colours.reference;
  }

  if (chartData.kind === "riverHourly") {
    var pts = Array.isArray(chartData.points) ? chartData.points : [];
    model.axisTitle = "River level (m)";
    pts.forEach(function (p, i) {
      var ok = riverIsNumber(p.levelM);
      model.labels.push(p.label);
      model.values.push(ok ? p.levelM : null);
      model.texts.push(ok
        ? p.label + ": " + riverLevelText(p.levelM) + ", " + riverStatusText(p.status || "")
        : p.label + ": " + RIVER_NO_DATA_TEXT);
      var token = p.status && !(typeof p.status === "object") ? RIVER_STATUS_TOKEN_PREFIX + p.status : "";
      model.pointColours.push((token && chartJsResolveToken(token)) || colours.series);
    });
    var refs = Array.isArray(chartData.referenceLines) ? chartData.referenceLines : [];
    model.lines = refs.filter(function (r) { return riverIsNumber(r.valueM); }).map(function (r) {
      return { value: r.valueM, label: r.label, colour: lineColour(r.colourToken) };
    });
    // The y axis must reach the Danger line and every reading, with headroom.
    var top = model.lines.concat(model.values.filter(riverIsNumber).map(function (v) { return { value: v }; }))
      .reduce(function (m, l) { return Math.max(m, l.value); }, 0);
    var yMax = riverIsNumber(chartData.yMaxM) ? chartData.yMaxM : 0;
    model.axisMax = Math.max(yMax, top * 1.05);
    return model;
  }

  var bars = Array.isArray(chartData.bars) ? chartData.bars : [];
  model.ids = [];
  model.axisTitle = "River level (% of danger level)";
  bars.forEach(function (b, i) {
    model.ids.push(b.id);
    model.labels.push(b.name);
    model.values.push(riverIsNumber(b.ratioPercent) ? b.ratioPercent : null);
    model.texts.push(rows[i].label + ": " + rows[i].text + ", " + rows[i].extra);
    model.pointColours.push((isCssCustomPropertyName(b.colourToken) && chartJsResolveToken(b.colourToken)) || colours.bar);
  });
  var lines = Array.isArray(chartData.referenceLines) ? chartData.referenceLines : [];
  model.lines = lines.filter(function (r) { return riverIsNumber(r.percent); }).map(function (r) {
    return { value: r.percent, label: r.label, colour: lineColour(RIVER_STATUS_TOKEN_PREFIX + r.key) };
  });
  var topPct = model.lines.concat(model.values.filter(riverIsNumber).map(function (v) { return { value: v }; }))
    .reduce(function (m, l) { return Math.max(m, l.value); }, 0);
  model.axisMax = Math.max(100 * 1.1, topPct * 1.1);
  return model;
}

function chartJsRenderRiver(container, chartData, options) {
  var state = chartJsGetState(container);
  var model = chartJsBuildRiverModel(chartData, options);
  var c = model.colours;
  var horizontal = model.horizontal;
  var summary = riverSummary(chartData, options && options.locationName);

  container.innerHTML = "";
  var wrap = document.createElement("div");
  wrap.className = "rainfall-chart__canvas-wrap";
  wrap.style.position = "relative";
  wrap.style.height = horizontal ? Math.max(220, model.values.length * 28 + 70) + "px" : "300px";
  var canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("tabindex", "0");
  canvas.setAttribute("aria-label", summary + " Use the arrow keys to move between " +
    (horizontal ? "bars. Press Enter to select a station." : "points.") + " A data table follows.");
  wrap.appendChild(canvas);
  container.appendChild(wrap);
  var alt = document.createElement("div");
  alt.innerHTML = buildNullAdapterMarkup(chartData, options);
  container.appendChild(alt);

  var valueAxis = {
    beginAtZero: true,
    max: model.axisMax,
    title: { display: true, text: model.axisTitle, color: c.muted },
    ticks: { color: c.muted },
    grid: { color: c.grid }
  };
  var labelAxis = { ticks: { color: c.muted, autoSkip: !horizontal, maxRotation: 45 }, grid: { display: horizontal ? false : true, color: c.grid } };

  state.model = model;
  state.canvas = canvas;
  state.focusIndex = -1;
  state.lastIndex = -1;

  var dataset = horizontal
    ? { label: model.axisTitle, data: model.values, backgroundColor: model.pointColours, borderWidth: 0, maxBarThickness: 28 }
    : {
        label: model.axisTitle,
        data: model.values,
        spanGaps: false,
        borderColor: c.series,
        backgroundColor: c.series,
        borderWidth: 2,
        tension: 0,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: model.pointColours,
        pointBorderColor: c.surface
      };

  state.chart = new Chart(canvas, {
    type: horizontal ? "bar" : "line",
    data: { labels: model.labels, datasets: [dataset] },
    options: {
      indexAxis: horizontal ? "y" : "x",
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      spanGaps: false,
      onHover: function (event, elements) {
        if (elements && elements.length) chartJsNotify(state, "hover", elements[0].index);
      },
      onClick: function (event, elements) {
        if (!model.activatable || !elements || !elements.length) return;
        state.focusIndex = elements[0].index;
        state.lastIndex = -1;
        chartJsNotify(state, "click", elements[0].index);
      },
      scales: horizontal ? { x: valueAxis, y: labelAxis } : { x: labelAxis, y: valueAxis },
      plugins: {
        legend: { display: false },
        riverReferenceLines: { lines: model.lines, colour: c.reference, axis: horizontal ? "x" : "y" },
        tooltip: {
          enabled: true,
          callbacks: {
            title: function () { return ""; },
            label: function (item) { return model.texts[item.dataIndex]; }
          }
        }
      }
    },
    plugins: [riverReferenceLinesPlugin]
  });
  chartJsBindKeyboard(state, canvas);
}
// ---------- History charts (task 4.1) ----------

// Draws a small tile for a pattern keyword: the bar colour as the base with strokes in the
// background colour. Returns a CanvasPattern, or the plain colour for an unknown keyword.
function chartJsMakePattern(keyword, colour, markColour) {
  if (typeof document === "undefined" || !colour) return colour;
  var kind = String(keyword || "").trim();
  if (kind !== "diagonal" && kind !== "dots" && kind !== "cross") return colour;
  var tile = document.createElement("canvas");
  tile.width = 10;
  tile.height = 10;
  var ctx = tile.getContext && tile.getContext("2d");
  if (!ctx || typeof ctx.createPattern !== "function") return colour;
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, 10, 10);
  ctx.strokeStyle = markColour || colour;
  ctx.fillStyle = markColour || colour;
  ctx.lineWidth = 2;
  if (kind === "diagonal") {
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(10, 0);
    ctx.moveTo(-2, 2);
    ctx.lineTo(2, -2);
    ctx.moveTo(8, 12);
    ctx.lineTo(12, 8);
    ctx.stroke();
  } else if (kind === "dots") {
    ctx.beginPath();
    ctx.arc(5, 5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(2, 2);
    ctx.lineTo(8, 8);
    ctx.moveTo(8, 2);
    ctx.lineTo(2, 8);
    ctx.stroke();
  }
  return ctx.createPattern(tile, "repeat") || colour;
}

// Plugin: draws the integer count above each bar. A count of 0 is drawn as "0" at the baseline.
var historyBarLabelsPlugin = {
  id: "historyBarLabels",
  afterDatasetsDraw: function (chart, args, opts) {
    if (!opts || !Array.isArray(opts.counts)) return;
    var meta = chart.getDatasetMeta(0);
    var ctx = chart.ctx;
    ctx.save();
    ctx.fillStyle = opts.colour;
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    meta.data.forEach(function (bar, i) {
      if (!bar || i >= opts.counts.length) return;
      ctx.fillText(String(opts.counts[i]), bar.x, bar.y - 4);
    });
    ctx.restore();
  }
};

// Builds { kind, horizontal, labels, values, texts, tooltips, barColours, counts, axisMax, stepSize, axisTitle, colours }.
function chartJsBuildHistoryModel(chartData, options) {
  var colours = chartJsResolveColours(options && options.colours);
  var base = historyNullRows(chartData, options);
  var monthly = chartData.kind === "historyMonthly";
  var keys = monthly
    ? (Array.isArray(chartData.periodKeys) ? chartData.periodKeys : [])
    : (Array.isArray(chartData.periods) ? chartData.periods : []).map(function (p) { return p.key; });
  var model = {
    kind: chartData.kind,
    horizontal: false,
    activatable: false,
    labels: [],
    values: [],
    texts: [],
    barColours: [],
    counts: [],
    axisMax: undefined,
    stepSize: 1,
    axisTitle: chartData.axis && chartData.axis.title ? chartData.axis.title : "Incidents",
    colours: colours
  };
  base.rows.forEach(function (row, i) {
    var style = historyPeriodStyle(keys[i], options);
    var colour = (style.colourToken && chartJsResolveToken(style.colourToken)) || colours.bar;
    var keyword = style.patternToken ? chartJsResolveToken(style.patternToken) : "";
    model.labels.push(row.label);
    model.values.push(row.value);
    model.counts.push(row.value);
    model.barColours.push(chartJsMakePattern(keyword, colour, colours.surface));
    // Month tooltip: month name, count, period name. Period tooltip: period name and count.
    model.texts.push(monthly
      ? row.label + ": " + historyCountText(row.value) + ", " + row.extra
      : row.label + ": " + historyCountText(row.value));
  });
  var top = model.values.reduce(function (m, v) { return Math.max(m, v); }, 0);
  var axis = chartData.axis || {};
  var step = typeof axis.stepSize === "number" && axis.stepSize >= 1 ? Math.round(axis.stepSize) : 1;
  model.stepSize = step;
  model.axisMax = Math.max(typeof axis.max === "number" && isFinite(axis.max) ? Math.ceil(axis.max) : 0, top, 1);
  return model;
}

function chartJsRenderHistory(container, chartData, options) {
  var state = chartJsGetState(container);
  var model = chartJsBuildHistoryModel(chartData, options);
  var c = model.colours;
  var summary = historySummary(chartData, options);

  container.innerHTML = "";
  var wrap = document.createElement("div");
  wrap.className = "rainfall-chart__canvas-wrap";
  wrap.style.position = "relative";
  wrap.style.height = "300px";
  var canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("tabindex", "0");
  canvas.setAttribute("aria-label", summary + " Use the arrow keys to move between bars. A data table follows.");
  wrap.appendChild(canvas);
  container.appendChild(wrap);
  var alt = document.createElement("div");
  alt.innerHTML = buildNullAdapterMarkup(chartData, options);
  container.appendChild(alt);

  state.model = model;
  state.canvas = canvas;
  state.focusIndex = -1;
  state.lastIndex = -1;

  state.chart = new Chart(canvas, {
    type: "bar",
    data: {
      labels: model.labels,
      datasets: [{
        label: model.axisTitle,
        data: model.values,
        backgroundColor: model.barColours,
        borderColor: c.text,
        borderWidth: 1,
        maxBarThickness: 48
      }]
    },
    options: {
      indexAxis: "x",
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { top: 22 } },
      onHover: function (event, elements) {
        if (elements && elements.length) chartJsNotify(state, "hover", elements[0].index);
      },
      scales: {
        x: { ticks: { color: c.muted, autoSkip: false, maxRotation: 45 }, grid: { display: false } },
        y: {
          beginAtZero: true,
          min: 0,
          max: model.axisMax,
          title: { display: true, text: model.axisTitle, color: c.muted },
          ticks: {
            color: c.muted,
            stepSize: model.stepSize,
            precision: 0,
            callback: function (value) { return Number.isInteger(value) ? value : ""; }
          },
          grid: { color: c.grid }
        }
      },
      plugins: {
        legend: { display: false },
        historyBarLabels: { counts: model.counts, colour: c.text },
        tooltip: {
          enabled: true,
          callbacks: {
            title: function () { return ""; },
            label: function (item) { return model.texts[item.dataIndex]; }
          }
        }
      }
    },
    plugins: [historyBarLabelsPlugin]
  });
  chartJsBindKeyboard(state, canvas);
}

var ChartJsAdapter = {
  render: function (container, chartData, options) {
    if (typeof Chart === "undefined") throw new Error("Chart.js is not loaded");
    if (!container) return;
    var state = chartJsGetState(container);
    var callback = state.callback;
    ChartJsAdapter.destroy(container);
    state.callback = callback;
    if (isRiverChartData(chartData)) {
      chartJsRenderRiver(container, chartData, options);
      return;
    }
    if (isHistoryChartData(chartData)) {
      chartJsRenderHistory(container, chartData, options);
      return;
    }

    var model = chartJsBuildModel(chartData, options);
    var c = model.colours;
    var horizontal = model.kind === "comparison";
    var summary = CHART_UTILS.getChartTextAlternative(chartData, options && options.locationName);

    container.innerHTML = "";
    var wrap = document.createElement("div");
    wrap.className = "rainfall-chart__canvas-wrap";
    wrap.style.position = "relative";
    wrap.style.height = horizontal ? Math.max(220, model.values.length * 28 + 70) + "px" : "280px";
    var canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("tabindex", "0");
    canvas.setAttribute("aria-label", summary + " Use the arrow keys to move between bars. A data table follows.");
    wrap.appendChild(canvas);
    container.appendChild(wrap);
    // Text alternative stays visible next to the canvas (Requirement 9.3).
    var alt = document.createElement("div");
    alt.innerHTML = buildNullAdapterMarkup(chartData, options);
    container.appendChild(alt);

    var maxLine = model.lines.reduce(function (m, l) { return Math.max(m, l.value); }, 0);
    var valueAxis = {
      beginAtZero: true,
      title: { display: true, text: model.axisTitle, color: c.muted },
      ticks: { color: c.muted },
      grid: { color: c.grid }
    };
    if (maxLine > 0) valueAxis.suggestedMax = maxLine * 1.2;
    var labelAxis = { ticks: { color: c.muted, autoSkip: !horizontal, maxRotation: 45 }, grid: { display: false } };

    state.model = model;
    state.canvas = canvas;
    state.focusIndex = -1;
    state.lastIndex = -1;

    state.chart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: model.labels,
        datasets: [{
          label: model.axisTitle,
          data: model.values,
          backgroundColor: model.barColours,
          borderColor: model.flagged.map(function (f) { return f ? c.reference : model.colours.surface; }),
          borderWidth: model.flagged.map(function (f) { return f ? 3 : 0; }),
          maxBarThickness: 40
        }]
      },
      options: {
        indexAxis: horizontal ? "y" : "x",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        spanGaps: false,
        onHover: function (event, elements) {
          if (elements && elements.length) chartJsNotify(state, "hover", elements[0].index);
        },
        scales: horizontal ? { x: valueAxis, y: labelAxis } : { x: labelAxis, y: valueAxis },
        plugins: {
          legend: { display: false },
          rainfallReferenceLines: { lines: model.lines, colour: c.reference },
          tooltip: {
            enabled: true,
            callbacks: {
              title: function () { return ""; },
              label: function (item) {
                var text = model.texts[item.dataIndex];
                return model.flagged[item.dataIndex] ? text + " (sudden increase)" : text;
              }
            }
          }
        }
      },
      plugins: [chartJsReferencePlugin]
    });
    chartJsBindKeyboard(state, canvas);
  },

  destroy: function (container) {
    if (!container) return;
    var state = chartJsGetState(container);
    if (state.chart) {
      state.chart.destroy();
      state.chart = null;
    }
    state.canvas = null;
    state.model = null;
    state.callback = null;
    state.lastIndex = -1;
    state.focusIndex = -1;
    container.innerHTML = "";
  },

  resize: function (container) {
    if (!container) return;
    var state = chartJsGetState(container);
    if (state.chart) state.chart.resize();
  },

  // callback({ type: "hover" | "focus", index, point }). A second call replaces the first.
  onPointInteraction: function (container, callback) {
    if (!container) return;
    chartJsGetState(container).callback = typeof callback === "function" ? callback : null;
  }
};

// The one place the active adapter is chosen. A later adapter swaps in by changing this line.
let activeChartAdapter = ChartJsAdapter;

if (typeof module !== "undefined") {
  module.exports = {
    ChartAdapter: ChartAdapter,
    NullChartAdapter: NullChartAdapter,
    ChartJsAdapter: ChartJsAdapter,
    isCssCustomPropertyName: isCssCustomPropertyName,
    sanitiseColourOptions: sanitiseColourOptions,
    buildNullAdapterMarkup: buildNullAdapterMarkup,
    getActiveChartAdapter: function () { return activeChartAdapter; },
    setActiveChartAdapter: function (adapter) { activeChartAdapter = adapter; }
  };
}
