// Pure helper functions for the River page. No DOM or network access, no argument mutation.
// Loaded as a plain script in the browser (functions become globals) and
// required from Node tests via the module.exports guard at the bottom.
// Missing values (null, undefined, "n/a", non-finite, negative) are never coerced to 0.

var RIVER_NO_DATA_TEXT = "No data";

// In the browser RISK_RULES and RIVER_RULES are globals from data/risk-rules.js.
// In Node they are loaded with require() (RIVER_RULES is a property of the export).
var RIVER_UTIL_RISK_RULES =
  typeof RISK_RULES !== "undefined" ? RISK_RULES : require("../data/risk-rules.js");
var RIVER_UTIL_RULES =
  typeof RIVER_RULES !== "undefined" ? RIVER_RULES : require("../data/risk-rules.js").RIVER_RULES;

// true for a finite, non-negative number. Everything else is Missing_Data.
function isValidLevel(value) {
  return typeof value === "number" && isFinite(value) && value >= 0;
}

// true for a finite number above zero (a usable Danger_Level).
function isValidDangerLevel(value) {
  return typeof value === "number" && isFinite(value) && value > 0;
}

// Requirement 2.3. level / dangerLevelM, or null when either is Missing_Data.
function getRiverRatio(level, dangerLevelM) {
  if (!isValidLevel(level) || !isValidDangerLevel(dangerLevelM)) return null;
  return level / dangerLevelM;
}

// Requirement 2.1, 2.8. Returns "normal" | "alert" | "warning" | "danger" | "unknown".
// Below moderateMin (70%) = normal; moderateMin to highAbove (90%) inclusive = alert;
// above highAbove and below dangerMin = warning; dangerMin or more = danger.
// rules is RIVER_RULES-shaped ({ statusRatio: { dangerMin } }); the 70% and 90% values come from RISK_RULES.riverRatio.
function getWaterStatus(level, dangerLevelM, rules) {
  var ratio = getRiverRatio(level, dangerLevelM);
  if (ratio === null) return "unknown";
  var cfg = rules || RIVER_UTIL_RULES;
  var riskRatio = RIVER_UTIL_RISK_RULES.riverRatio;
  if (ratio >= cfg.statusRatio.dangerMin) return "danger";
  if (ratio > riskRatio.highAbove) return "warning";
  if (ratio >= riskRatio.moderateMin) return "alert";
  return "normal";
}

// Requirement 4.2. Station levels in m where each status starts: { alertM, warningM, dangerM }.
// warningM is the level above which the status is Warning. null when dangerLevelM is not valid.
function getStatusLevelsM(dangerLevelM, rules) {
  if (!isValidDangerLevel(dangerLevelM)) return null;
  var cfg = rules || RIVER_UTIL_RULES;
  var riskRatio = RIVER_UTIL_RISK_RULES.riverRatio;
  return {
    alertM: riskRatio.moderateMin * dangerLevelM,
    warningM: riskRatio.highAbove * dangerLevelM,
    dangerM: cfg.statusRatio.dangerMin * dangerLevelM
  };
}

// Requirement 4.3, 4.5. series is a Hourly_Level_Series ([{ timestamp, levelM }], oldest first).
// Compares the last entry with the one before it, both rounded to whole centimetres.
// Returns { direction: "rising" | "steady" | "receding", changeM } or { direction: "unavailable" }.
function getTrend(series, rules) {
  var unavailable = { direction: "unavailable" };
  if (!Array.isArray(series) || series.length < 2) return unavailable;
  var latest = series[series.length - 1];
  var previous = series[series.length - 2];
  if (!latest || !previous || !isValidLevel(latest.levelM) || !isValidLevel(previous.levelM)) return unavailable;
  var cfg = rules || RIVER_UTIL_RULES;
  var bandCm = Math.round(cfg.trendSteadyBandM * 100);
  var diffCm = Math.round(latest.levelM * 100) - Math.round(previous.levelM * 100);
  var direction = diffCm > bandCm ? "rising" : diffCm < -bandCm ? "receding" : "steady";
  return { direction: direction, changeM: diffCm / 100 };
}

// ---------- Formatters (Requirements 1.8, 4.4) ----------

// "3.65 m", or "No data" when the value is missing.
function formatLevel(m) {
  return isValidLevel(m) ? m.toFixed(2) + " m" : RIVER_NO_DATA_TEXT;
}

// Ratio 0.75 -> "75%", or "No data" when the ratio is missing.
function formatRatio(r) {
  return typeof r === "number" && isFinite(r) && r >= 0 ? Math.round(r * 100) + "%" : RIVER_NO_DATA_TEXT;
}

// 0.12 -> "+0.12 m in 1 h", -0.08 -> "-0.08 m in 1 h", 0 -> "0.00 m in 1 h". "No data" when missing.
function formatChange(m) {
  if (typeof m !== "number" || !isFinite(m)) return RIVER_NO_DATA_TEXT;
  var cm = Math.round(m * 100);
  var sign = cm > 0 ? "+" : cm < 0 ? "-" : "";
  return sign + (Math.abs(cm) / 100).toFixed(2) + " m in 1 h";
}

// "14:30", read from the ISO string so the result does not depend on the viewer's time zone.
function formatTimestamp24h(isoString) {
  if (typeof isoString !== "string") return RIVER_NO_DATA_TEXT;
  var match = /T(\d{2}):(\d{2})/.exec(isoString);
  return match ? match[1] + ":" + match[2] : RIVER_NO_DATA_TEXT;
}

// ---------- Station rows, sorting, filtering and summary (Requirements 1.3-1.7, 3.1-3.5, 9.5) ----------

var RIVER_STATUS_KEYS = ["normal", "alert", "warning", "danger", "unknown"];

// Plain code-unit name comparison, so ordering is deterministic in every environment.
function compareRiverNames(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Requirements 3.1, 2.3. One Station row.
// series is the RIVER_SERIES entry ({ hourly: [...] }) or the hourly array itself; either may be absent.
// Unknown rows have ratio null and trend null (no ratio or trend is shown for them).
function buildStationRow(location, reading, series, rules) {
  var loc = location || {};
  var rd = reading || {};
  var level = isValidLevel(rd.riverLevelMetres) ? rd.riverLevelMetres : null;
  var status = getWaterStatus(rd.riverLevelMetres, loc.dangerLevelM, rules);
  var ratio = status === "unknown" ? null : getRiverRatio(rd.riverLevelMetres, loc.dangerLevelM);
  var hourly = Array.isArray(series) ? series : series && Array.isArray(series.hourly) ? series.hourly : null;
  return {
    id: loc.id,
    name: loc.name,
    river: loc.river,
    area: loc.area,
    dangerLevelM: isValidDangerLevel(loc.dangerLevelM) ? loc.dangerLevelM : null,
    levelM: level,
    timestamp: typeof rd.riverLevelTimestamp === "string" ? rd.riverLevelTimestamp : null,
    ratio: ratio,
    status: status,
    trend: status === "unknown" ? null : getTrend(hourly, rules)
  };
}

// One row per location, in the order given. readings and riverSeries are keyed by location id.
function buildStationRows(locations, readings, riverSeries, rules) {
  var list = Array.isArray(locations) ? locations : [];
  var rd = readings || {};
  var rs = riverSeries || {};
  return list.map(function (loc) {
    return buildStationRow(loc, loc ? rd[loc.id] : undefined, loc ? rs[loc.id] : undefined, rules);
  });
}

// Requirement 3.2. Ratio descending, then name ascending; Unknown rows last in name order. Returns a new array.
function sortStationRows(rows) {
  return (Array.isArray(rows) ? rows : []).slice().sort(function (a, b) {
    var aKnown = a.ratio !== null && a.status !== "unknown";
    var bKnown = b.ratio !== null && b.status !== "unknown";
    if (aKnown !== bKnown) return aKnown ? -1 : 1;
    if (aKnown && a.ratio !== b.ratio) return b.ratio - a.ratio;
    return compareRiverNames(a.name, b.name);
  });
}

// Requirements 3.3, 3.4. criteria: { search, status, river }; "all", "" or absent means no filter.
// Search is trimmed, case-insensitive, matched against name, river and area. Keeps input order; returns a new array.
function filterStationRows(rows, criteria) {
  var c = criteria || {};
  var term = typeof c.search === "string" ? c.search.trim().toLowerCase() : "";
  var status = c.status && c.status !== "all" ? c.status : null;
  var river = c.river && c.river !== "all" ? c.river : null;
  return (Array.isArray(rows) ? rows : []).filter(function (row) {
    if (status && row.status !== status) return false;
    if (river && row.river !== river) return false;
    if (term) {
      var haystack = [row.name, row.river, row.area].map(function (v) {
        return typeof v === "string" ? v.toLowerCase() : "";
      });
      if (!haystack.some(function (v) { return v.indexOf(term) !== -1; })) return false;
    }
    return true;
  });
}

// Requirement 3.4. Sorted unique river names for the river filter.
function getRiverOptions(locations) {
  var seen = {};
  var names = [];
  (Array.isArray(locations) ? locations : []).forEach(function (loc) {
    var name = loc && typeof loc.river === "string" ? loc.river.trim() : "";
    if (name && !seen[name]) {
      seen[name] = true;
      names.push(name);
    }
  });
  return names.sort(compareRiverNames);
}

// Requirement 1.6. Count per status; the counts always sum to rows.length.
function summariseStatuses(rows) {
  var counts = { normal: 0, alert: 0, warning: 0, danger: 0, unknown: 0 };
  (Array.isArray(rows) ? rows : []).forEach(function (row) {
    var key = RIVER_STATUS_KEYS.indexOf(row.status) !== -1 ? row.status : "unknown";
    counts[key] += 1;
  });
  return counts;
}

// Requirements 1.3, 1.4, 1.5. Every row sharing the highest ratio, in name order. Empty when no row has a valid ratio.
function getHighestStations(rows) {
  var valid = (Array.isArray(rows) ? rows : []).filter(function (row) {
    return typeof row.ratio === "number" && isFinite(row.ratio) && row.status !== "unknown";
  });
  if (valid.length === 0) return [];
  var max = valid.reduce(function (m, row) { return row.ratio > m ? row.ratio : m; }, valid[0].ratio);
  return valid
    .filter(function (row) { return row.ratio === max; })
    .sort(function (a, b) { return compareRiverNames(a.name, b.name); });
}

// Requirement 1.7. Latest river reading timestamp (original ISO string) across readings, or null.
function getLastUpdated(readings) {
  var latest = null;
  var latestTime = -Infinity;
  var rd = readings || {};
  Object.keys(rd).forEach(function (id) {
    var ts = rd[id] && rd[id].riverLevelTimestamp;
    var time = typeof ts === "string" ? Date.parse(ts) : NaN;
    if (!isNaN(time) && time > latestTime) {
      latestTime = time;
      latest = ts;
    }
  });
  return latest;
}

// Requirement 9.5. Returns the matching location id for a `location` query value, or null when invalid.
function resolveStationFromQuery(queryValue, locations) {
  if (typeof queryValue !== "string") return null;
  var id = queryValue.trim();
  if (!id) return null;
  var list = Array.isArray(locations) ? locations : [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === id) return id;
  }
  return null;
}

// ---------- Chart data, text alternatives and page state (Requirements 5, 6, 3.8, 3.9, 8.4) ----------

// In the browser RIVER_STATUS_LEVELS is a global from data/river-status.js.
var RIVER_UTIL_STATUS_LEVELS =
  typeof RIVER_STATUS_LEVELS !== "undefined" ? RIVER_STATUS_LEVELS : require("../data/river-status.js");

function getStatusPresentation(status) {
  return RIVER_UTIL_STATUS_LEVELS[status] || RIVER_UTIL_STATUS_LEVELS.unknown;
}

// "2024-06-08T14:30:00+08:00" -> "14:30". Same as formatTimestamp24h but returns "" when unreadable.
function hourLabel(isoString) {
  var text = formatTimestamp24h(isoString);
  return text === RIVER_NO_DATA_TEXT ? "" : text;
}

// Rounds away floating-point noise, e.g. 0.9 * 100.
function toPercent(ratio) {
  return Math.round(ratio * 10000) / 100;
}

// Requirements 5.1, 5.2, 5.4, 5.5. Chart data for the Selected_Station's hourly line chart.
// row is a station row (buildStationRow). series is the RIVER_SERIES entry or the hourly array; may be absent.
// Missing hours stay null (never 0). Without a series, points is [] so the page can show its empty state.
function buildHourlyChartData(row, series, rules) {
  var r = row || {};
  var hourly = Array.isArray(series) ? series : series && Array.isArray(series.hourly) ? series.hourly : [];
  var danger = isValidDangerLevel(r.dangerLevelM) ? r.dangerLevelM : null;

  var points = hourly.map(function (entry) {
    var e = entry || {};
    var level = isValidLevel(e.levelM) ? e.levelM : null;
    return {
      label: hourLabel(e.timestamp),
      timestamp: typeof e.timestamp === "string" ? e.timestamp : null,
      levelM: level,
      status: getWaterStatus(level, danger, rules)
    };
  });

  var referenceLines = [];
  var levelsM = getStatusLevelsM(danger, rules);
  if (levelsM) {
    [
      { key: "alert", valueM: levelsM.alertM },
      { key: "warning", valueM: levelsM.warningM },
      { key: "danger", valueM: levelsM.dangerM }
    ].forEach(function (line) {
      var presentation = getStatusPresentation(line.key);
      referenceLines.push({
        key: line.key,
        label: presentation.label + " " + line.valueM.toFixed(2) + " m",
        valueM: line.valueM,
        colourToken: presentation.colourToken
      });
    });
  }

  // Peak ignores gaps. The first hour wins a tie.
  var peak = null;
  points.forEach(function (p) {
    if (p.levelM !== null && (peak === null || p.levelM > peak.levelM)) {
      peak = { levelM: p.levelM, label: p.label };
    }
  });

  // y-axis maximum: 10% above the higher of the Danger line and the peak, rounded up to 0.1 m.
  var top = Math.max(levelsM ? levelsM.dangerM : 0, peak ? peak.levelM : 0);
  var yMaxM = top > 0 ? Math.ceil(Math.round(top * 1.1 * 1000) / 100) / 10 : null;

  var lastPoint = points.length ? points[points.length - 1] : null;
  var latest = {
    levelM: isValidLevel(r.levelM) ? r.levelM : lastPoint ? lastPoint.levelM : null,
    timestamp: typeof r.timestamp === "string" ? r.timestamp : lastPoint ? lastPoint.timestamp : null,
    status: r.status || (lastPoint ? lastPoint.status : "unknown")
  };
  latest.label = hourLabel(latest.timestamp);

  return {
    kind: "riverHourly",
    stationName: r.name,
    points: points,
    referenceLines: referenceLines,
    yMaxM: yMaxM,
    peak: peak,
    latest: latest,
    trend: r.trend !== undefined && r.trend !== null ? r.trend : getTrend(hourly, rules)
  };
}

// Requirements 6.2-6.5. Chart data for the comparison bar chart. rows are the filtered station rows.
// Bars are level as a percentage of Danger_Level, sorted by ratio desc then name. Unknown stations are listed, not drawn.
function buildComparisonChartData(rows, rules) {
  var cfg = rules || RIVER_UTIL_RULES;
  var riskRatio = RIVER_UTIL_RISK_RULES.riverRatio;
  var bars = [];
  var unknown = [];

  sortStationRows(rows).forEach(function (row) {
    var ratioPercent =
      row.status !== "unknown" && isValidLevel(row.levelM) && isValidDangerLevel(row.dangerLevelM)
        ? (row.levelM / row.dangerLevelM) * 100
        : null;
    if (ratioPercent === null) {
      unknown.push({ id: row.id, name: row.name });
      return;
    }
    var presentation = getStatusPresentation(row.status);
    bars.push({
      id: row.id,
      name: row.name,
      ratioPercent: ratioPercent,
      levelM: row.levelM,
      status: row.status,
      statusLabel: presentation.label,
      icon: presentation.icon,
      colourToken: presentation.colourToken
    });
  });

  var referenceLines = [
    { key: "alert", percent: toPercent(riskRatio.moderateMin) },
    { key: "warning", percent: toPercent(riskRatio.highAbove) },
    { key: "danger", percent: toPercent(cfg.statusRatio.dangerMin) }
  ].map(function (line) {
    return { key: line.key, label: getStatusPresentation(line.key).label + " " + line.percent + "%", percent: line.percent };
  });

  return { kind: "riverComparison", bars: bars, referenceLines: referenceLines, unknown: unknown };
}

// Requirements 5.6, 6.7. Plain-text alternative for either chart kind. name overrides chartData.stationName.
function getChartTextAlternative(chartData, name) {
  var data = chartData || {};
  if (data.kind === "riverHourly") {
    var station = name || data.stationName || "Selected station";
    var latest = data.latest || {};
    var latestText = isValidLevel(latest.levelM)
      ? formatLevel(latest.levelM) + (latest.label ? " at " + latest.label : "") + ", " + getStatusPresentation(latest.status).label
      : "no latest reading";
    var peakText = data.peak ? formatLevel(data.peak.levelM) + (data.peak.label ? " at " + data.peak.label : "") : "no valid readings";
    var trend = data.trend || { direction: "unavailable" };
    var trendText =
      trend.direction === "unavailable"
        ? "Trend unavailable"
        : "Trend " + trend.direction + " (" + formatChange(trend.changeM) + ")";
    return (
      "Hourly water level for " + station + " over the last 24 hours. Latest: " + latestText +
      ". Peak: " + peakText + ". " + trendText + "."
    );
  }
  if (data.kind === "riverComparison") {
    var bars = Array.isArray(data.bars) ? data.bars : [];
    var unknown = Array.isArray(data.unknown) ? data.unknown : [];
    var parts = bars.map(function (b) {
      return b.name + ": " + formatLevel(b.levelM) + ", " + Math.round(b.ratioPercent) + "% of danger level, " + b.statusLabel;
    });
    var text = "Comparison of " + (bars.length + unknown.length) + " stations by level as a percentage of danger level. " +
      (parts.length ? parts.join("; ") + "." : "No stations have a valid reading.");
    if (unknown.length) {
      text += " No river reading available: " + unknown.map(function (u) { return u.name; }).join(", ") + ".";
    }
    return text;
  }
  return "";
}

var RIVER_PHASES = ["loading", "ready", "empty", "error"];
var RIVER_VIEWS = ["stations", "comparison"];

// Requirements 3.8, 3.9, 8.4. Reducer for page state. Returns a new object and never mutates its input.
// Events: { type: "load" | "retry" | "ready" | "empty" | "error" }, { type: "setView", view },
// { type: "setSearch", value }, { type: "setStatus", value }, { type: "setRiver", value },
// { type: "clearFilters" }, { type: "select", id } (id null clears). Invalid values are ignored.
// Search and filter events never change selectedId.
function applyRiverState(state, event) {
  var s = state || {};
  var next = {
    phase: RIVER_PHASES.indexOf(s.phase) !== -1 ? s.phase : "loading",
    view: RIVER_VIEWS.indexOf(s.view) !== -1 ? s.view : "stations",
    search: typeof s.search === "string" ? s.search : "",
    statusFilter: s.statusFilter === "all" || RIVER_STATUS_KEYS.indexOf(s.statusFilter) !== -1 ? s.statusFilter : "all",
    riverFilter: typeof s.riverFilter === "string" && s.riverFilter ? s.riverFilter : "all",
    selectedId: typeof s.selectedId === "string" && s.selectedId ? s.selectedId : null
  };
  var e = event || {};
  switch (e.type) {
    case "load":
    case "retry":
      next.phase = "loading";
      break;
    case "ready":
    case "empty":
    case "error":
      next.phase = e.type;
      break;
    case "setView":
      if (RIVER_VIEWS.indexOf(e.view) !== -1) next.view = e.view;
      break;
    case "setSearch":
      next.search = typeof e.value === "string" ? e.value : "";
      break;
    case "setStatus":
      if (e.value === "all" || RIVER_STATUS_KEYS.indexOf(e.value) !== -1) next.statusFilter = e.value;
      break;
    case "setRiver":
      if (typeof e.value === "string" && e.value) next.riverFilter = e.value;
      break;
    case "clearFilters":
      next.search = "";
      next.statusFilter = "all";
      next.riverFilter = "all";
      break;
    case "select":
      if (e.id === null) next.selectedId = null;
      else if (typeof e.id === "string" && e.id) next.selectedId = e.id;
      break;
    default:
      break;
  }
  return next;
}

if (typeof module !== "undefined") {
  module.exports = {
    buildHourlyChartData: buildHourlyChartData,
    buildComparisonChartData: buildComparisonChartData,
    getChartTextAlternative: getChartTextAlternative,
    applyRiverState: applyRiverState,
    buildStationRow: buildStationRow,
    buildStationRows: buildStationRows,
    sortStationRows: sortStationRows,
    filterStationRows: filterStationRows,
    getRiverOptions: getRiverOptions,
    summariseStatuses: summariseStatuses,
    getHighestStations: getHighestStations,
    getLastUpdated: getLastUpdated,
    resolveStationFromQuery: resolveStationFromQuery,
    isValidLevel: isValidLevel,
    getRiverRatio: getRiverRatio,
    getWaterStatus: getWaterStatus,
    getStatusLevelsM: getStatusLevelsM,
    getTrend: getTrend,
    formatLevel: formatLevel,
    formatRatio: formatRatio,
    formatChange: formatChange,
    formatTimestamp24h: formatTimestamp24h
  };
}
