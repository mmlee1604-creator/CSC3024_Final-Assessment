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
  typeof getChartTextAlternative !== "undefined"
    ? {
        getChartTextAlternative: getChartTextAlternative,
        formatAmountMm: formatAmountMm,
        formatIntensity: formatIntensity,
        isValidRainfall: isValidRainfall,
        RAIN_NO_DATA_TEXT: RAIN_NO_DATA_TEXT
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

var NULL_ADAPTER_HEADERS = {
  hourly: ["Hour (MYT)", "Rainfall intensity"],
  daily: ["Day", "Rainfall amount"],
  comparison: ["Location", "Rainfall"]
};

// Builds the markup for the text alternative: one summary sentence and one table.
// Classes match css/rainfall.css (rainfall-chart__alt, rainfall-chart__alt-scroll, rainfall-table).
function buildNullAdapterMarkup(chartData, options) {
  var locationName = options && options.locationName;
  var summary = CHART_UTILS.getChartTextAlternative(chartData, locationName);
  var model = nullAdapterRows(chartData);
  var headers = NULL_ADAPTER_HEADERS[model.kind];
  var hasLevel = model.kind === "comparison" && model.rows.some(function (r) { return r.extra; });

  var html = '<div class="rainfall-chart__alt">';
  html += '<p class="rainfall-chart__alt-summary">' + escapeChartText(summary) + "</p>";
  if (model.rows.length > 0) {
    html += '<div class="rainfall-chart__alt-scroll">';
    html += '<table class="rainfall-table"><caption class="visually-hidden">' +
      escapeChartText(summary) + "</caption><thead><tr>";
    html += '<th scope="col">' + escapeChartText(headers[0]) + "</th>";
    html += '<th scope="col" class="rainfall-table__num">' + escapeChartText(headers[1]) + "</th>";
    if (hasLevel) html += '<th scope="col">Level</th>';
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
    point: model ? { label: model.labels[index], value: model.values[index], text: model.texts[index] } : null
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
    var horizontal = state.model.kind === "comparison";
    var next = i;
    if (event.key === "ArrowRight" || (horizontal && event.key === "ArrowDown")) next = Math.min(n - 1, i + 1);
    else if (event.key === "ArrowLeft" || (horizontal && event.key === "ArrowUp")) next = Math.max(0, i - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = n - 1;
    else return;
    event.preventDefault();
    chartJsActivate(state, next, "focus");
  });
}

var ChartJsAdapter = {
  render: function (container, chartData, options) {
    if (typeof Chart === "undefined") throw new Error("Chart.js is not loaded");
    if (!container) return;
    var state = chartJsGetState(container);
    var callback = state.callback;
    ChartJsAdapter.destroy(container);
    state.callback = callback;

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
