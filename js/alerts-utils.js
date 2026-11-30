// Pure helper functions for the Alerts page. No DOM, window or network access, no argument mutation.
// Loaded as a plain script in the browser (functions become globals) and
// required from Node tests via the module.exports guard at the bottom.
// Every top-level name starts with "alert" or "ALERT" so it cannot clash with
// map-utils.js, river-utils.js or rainfall-utils.js. Missing values are never coerced to 0.

var ALERT_NO_DATA_TEXT = "No data";
var ALERT_CALC_ERROR_TEXT = "Risk could not be calculated";
var ALERT_UNKNOWN_TEXT = "Insufficient data to calculate risk";
var ALERT_REFERENCE_DATE = "2024-06-08";
var ALERT_RISK_KEYS = ["low", "moderate", "high"];
var ALERT_FLAG_TYPES = ["inspection", "monitoring"];

// Same fallback pattern as map-utils.js: browser globals first, require() in Node.
var ALERT_RISK_RULES =
  typeof RISK_RULES !== "undefined" ? RISK_RULES : require("../data/risk-rules.js");
var ALERT_RIVER_RULES =
  typeof RIVER_RULES !== "undefined" ? RIVER_RULES : require("../data/risk-rules.js").RIVER_RULES;
var ALERT_RISK_LEVELS =
  typeof RISK_LEVELS !== "undefined" ? RISK_LEVELS : require("../data/risk-levels.js");

// Exports of map-utils.js. Looked up at call time through this object.
var ALERT_MAP =
  typeof calculateRiskLevel !== "undefined"
    ? {
        calculateRiskLevel: calculateRiskLevel,
        getMarkerPresentation: getMarkerPresentation,
        formatRainfall: formatRainfall,
        formatRiverLevel: formatRiverLevel,
        buildDetailView: buildDetailView
      }
    : require("./map-utils.js");

// true for a finite, non-negative number. Everything else is Missing_Data.
function alertIsValidNumber(value) {
  return typeof value === "number" && isFinite(value) && value >= 0;
}

// "75%" (whole number) or ALERT_NO_DATA_TEXT. Never "0%" for a missing ratio.
function alertFormatRatioText(ratio) {
  return typeof ratio === "number" && isFinite(ratio) && ratio >= 0
    ? Math.round(ratio * 100) + "%"
    : ALERT_NO_DATA_TEXT;
}

// level / dangerLevelM, or null when either is missing, or dangerLevelM is not above zero.
function alertGetRiverRatio(level, dangerLevelM) {
  if (!alertIsValidNumber(level)) return null;
  if (typeof dangerLevelM !== "number" || !isFinite(dangerLevelM) || dangerLevelM <= 0) return null;
  return level / dangerLevelM;
}

// "normal" | "alert" | "warning" | "danger" | "unknown". All thresholds come from the rules objects.
function alertGetWaterStatus(level, dangerLevelM, riverRules, riskRules) {
  var ratio = alertGetRiverRatio(level, dangerLevelM);
  if (ratio === null) return "unknown";
  var river = riverRules || ALERT_RIVER_RULES;
  var risk = riskRules || ALERT_RISK_RULES;
  if (ratio >= river.statusRatio.dangerMin) return "danger";
  if (ratio > risk.riverRatio.highAbove) return "warning";
  if (ratio >= risk.riverRatio.moderateMin) return "alert";
  return "normal";
}

// true iff the Risk_Level key is "moderate" or "high". Partial data does not matter.
function alertIsActiveAlert(riskLevelKey) {
  return riskLevelKey === "moderate" || riskLevelKey === "high";
}

function alertLevelLabel(key) {
  return ALERT_RISK_LEVELS[key] ? ALERT_RISK_LEVELS[key].label : "Unknown";
}

// riskResult is the object returned by calculateRiskLevel. Optional `reading` supplies the
// rainfall and river values for the text. Returns [{ key, label, valueText, level, points }]
// in the order rainfall, river, history (Requirement 4.4).
function alertGetTriggeringFactors(riskResult, reading) {
  var factors = [];
  if (!riskResult) return factors;
  var r = reading || {};
  if (typeof riskResult.rainfallScore === "number" && riskResult.rainfallScore >= 1) {
    factors.push({
      key: "rainfall",
      label: "Rainfall",
      valueText: alertIsValidNumber(r.rainfallMmPerHour) ? r.rainfallMmPerHour.toFixed(1) + " mm/h" : ALERT_NO_DATA_TEXT,
      level: ALERT_RISK_KEYS[Math.min(riskResult.rainfallScore, 2)],
      points: riskResult.rainfallScore
    });
  }
  if (typeof riskResult.riverScore === "number" && riskResult.riverScore >= 1) {
    var ratioText = alertFormatRatioText(riskResult.riverRatio);
    factors.push({
      key: "river",
      label: "River",
      valueText: ratioText === ALERT_NO_DATA_TEXT ? ratioText : ratioText + " of danger level",
      level: ALERT_RISK_KEYS[Math.min(riskResult.riverScore, 2)],
      points: riskResult.riverScore
    });
  }
  if (riskResult.historyRaised === true) {
    factors.push({
      key: "history",
      label: "History",
      valueText: "raised level",
      level: null,
      points: riskResult.historyScore
    });
  }
  return factors;
}

// "Rainfall 38.6 mm/h (High)", "River 91% of danger level (High)", "History raised level".
function alertFormatTriggeringFactorText(factor) {
  if (!factor) return ALERT_NO_DATA_TEXT;
  if (factor.key === "history") return "History raised level";
  return factor.label + " " + factor.valueText + " (" + alertLevelLabel(factor.level) + ")";
}

// Returns a copy of a valid flag, or null.
function alertNormaliseFlag(flag) {
  if (flag && typeof flag === "object" && ALERT_FLAG_TYPES.indexOf(flag.type) !== -1) {
    return { type: flag.type };
  }
  return null;
}

// Builds one row for the Alert_List. `flags` is an object keyed by location id (may be undefined).
// readings, incidents and flags arguments are the per-location values looked up here by id when
// alertComputeAllRows calls this; alertComputeRow itself takes the already looked-up values.
function alertComputeRow(location, reading, incidents, referenceDate, flags) {
  var r = reading && typeof reading === "object" ? reading : {};
  var risk = ALERT_MAP.calculateRiskLevel(location, reading, incidents, referenceDate || ALERT_REFERENCE_DATE);
  var presentation = ALERT_MAP.getMarkerPresentation(location, risk.level);
  var rainfallValid = alertIsValidNumber(r.rainfallMmPerHour);
  var riverValid = alertIsValidNumber(r.riverLevelMetres);
  var ratio = alertGetRiverRatio(r.riverLevelMetres, location.dangerLevelM);
  var factors = alertGetTriggeringFactors(risk, reading);
  var flag = flags && typeof flags === "object" ? alertNormaliseFlag(flags[location.id]) : null;
  return {
    id: location.id,
    name: location.name,
    area: location.area,
    risk: presentation,
    riskLevel: presentation.riskLevel,
    riskResult: risk,
    displayLabel: presentation.riskLevel === "unknown" ? "No risk data" : presentation.label,
    notes: presentation.riskLevel === "unknown" ? [ALERT_UNKNOWN_TEXT] : risk.notes.slice(),
    partial: risk.partial === true,
    errorText: null,
    rainfallValue: rainfallValid ? r.rainfallMmPerHour : null,
    rainfallText: rainfallValid ? r.rainfallMmPerHour.toFixed(1) + " mm/h" : ALERT_NO_DATA_TEXT,
    rainfallTimestamp: rainfallValid && typeof r.rainfallTimestamp === "string" ? r.rainfallTimestamp : null,
    riverValue: riverValid ? r.riverLevelMetres : null,
    riverText: riverValid ? r.riverLevelMetres.toFixed(2) + " m" : ALERT_NO_DATA_TEXT,
    riverTimestamp: riverValid && typeof r.riverLevelTimestamp === "string" ? r.riverLevelTimestamp : null,
    riverRatio: ratio,
    riverRatioText: alertFormatRatioText(ratio),
    waterStatus: alertGetWaterStatus(r.riverLevelMetres, location.dangerLevelM),
    isActiveAlert: alertIsActiveAlert(presentation.riskLevel),
    triggeringFactors: factors,
    triggeringFactorTexts: factors.map(alertFormatTriggeringFactorText),
    flag: flag
  };
}

// Row shown when the calculation throws for one Location (Requirement 9.4).
function alertBuildErrorRow(location, flags) {
  var id = location && location.id;
  var presentation = ALERT_MAP.getMarkerPresentation(location, "unknown");
  var flag = flags && typeof flags === "object" ? alertNormaliseFlag(flags[id]) : null;
  return {
    id: id,
    name: location ? location.name : "",
    area: location ? location.area : "",
    risk: presentation,
    riskLevel: "unknown",
    riskResult: null,
    displayLabel: "No risk data",
    notes: [ALERT_CALC_ERROR_TEXT],
    partial: false,
    errorText: ALERT_CALC_ERROR_TEXT,
    rainfallValue: null,
    rainfallText: ALERT_NO_DATA_TEXT,
    rainfallTimestamp: null,
    riverValue: null,
    riverText: ALERT_NO_DATA_TEXT,
    riverTimestamp: null,
    riverRatio: null,
    riverRatioText: ALERT_NO_DATA_TEXT,
    waterStatus: "unknown",
    isActiveAlert: false,
    triggeringFactors: [],
    triggeringFactorTexts: [],
    flag: flag
  };
}

// One row per Location, in input order. readings, incidents and flags are objects keyed by location id.
// A Location whose calculation throws becomes an Unknown row; the others are unaffected.
function alertComputeAllRows(locations, readings, incidents, referenceDate, flags) {
  return (locations || []).map(function (location) {
    try {
      return alertComputeRow(
        location,
        readings ? readings[location.id] : undefined,
        incidents ? incidents[location.id] : undefined,
        referenceDate,
        flags
      );
    } catch (e) {
      return alertBuildErrorRow(location, flags);
    }
  });
}

// Names of the required data globals that are not defined. [] when all five are present.
function alertCheckRequiredGlobals() {
  var missing = [];
  if (typeof LOCATIONS === "undefined" || LOCATIONS === undefined) missing.push("LOCATIONS");
  if (typeof READINGS === "undefined" || READINGS === undefined) missing.push("READINGS");
  if (typeof INCIDENTS === "undefined" || INCIDENTS === undefined) missing.push("INCIDENTS");
  if (typeof RISK_RULES === "undefined" || RISK_RULES === undefined) missing.push("RISK_RULES");
  if (typeof RISK_LEVELS === "undefined" || RISK_LEVELS === undefined) missing.push("RISK_LEVELS");
  return missing;
}

// ---- Aggregation, ordering and filtering (Requirements 3, 4, 5) ----

// Counts per Risk_Level over ALL rows. { low, moderate, high, unknown, total, activeAlertCount }.
function alertSummariseCounts(rows) {
  var counts = { low: 0, moderate: 0, high: 0, unknown: 0, total: 0, activeAlertCount: 0 };
  (rows || []).forEach(function (row) {
    var key = row && counts.hasOwnProperty(row.riskLevel) && ALERT_RISK_LEVELS[row.riskLevel] ? row.riskLevel : "unknown";
    counts[key] += 1;
    counts.total += 1;
  });
  counts.activeAlertCount = counts.moderate + counts.high;
  return counts;
}

// Whole-number percentage text for a ratio threshold, e.g. 0.7 -> "70%".
function alertPercentText(ratio) {
  return Math.round(ratio * 100) + "%";
}

// One entry per level in the order Low, Moderate, High, Unknown:
// { key, label, icon, colourToken, text }. Every number comes from the rules objects passed in.
function alertBuildLegendText(riskRules, riskLevels) {
  var rules = riskRules || ALERT_RISK_RULES;
  var levels = riskLevels || ALERT_RISK_LEVELS;
  var rain = rules.rainfallMmPerHour;
  var river = rules.riverRatio;
  var text = {
    low:
      "rainfall below " + rain.moderateMin + " mm/h and river below " +
      alertPercentText(river.moderateMin) + " of danger level",
    moderate:
      "rainfall " + rain.moderateMin + " to " + rain.highAbove + " mm/h or river at " +
      alertPercentText(river.moderateMin) + " to " + alertPercentText(river.highAbove) + " of danger level",
    high:
      "rainfall above " + rain.highAbove + " mm/h or river above " +
      alertPercentText(river.highAbove) + " of danger level",
    unknown: "rainfall and river readings both missing"
  };
  return ["low", "moderate", "high", "unknown"].map(function (key) {
    var level = levels[key] || {};
    return {
      key: key,
      label: level.label || key,
      icon: level.icon,
      colourToken: level.colourToken,
      text: level.label + ": " + text[key]
    };
  });
}

// Severity rank: High 3, Moderate 2, Low 1, Unknown 0.
function alertSeverityRank(row) {
  var key = row && row.riskLevel;
  if (key === "high") return 3;
  if (key === "moderate") return 2;
  if (key === "low") return 1;
  return 0;
}

// Larger number first; a missing (non-number) value goes after any number. Returns <0, 0 or >0.
function alertCompareDescMissingLast(a, b) {
  var aOk = typeof a === "number" && isFinite(a);
  var bOk = typeof b === "number" && isFinite(b);
  if (aOk && bOk) return b - a;
  if (aOk) return -1;
  if (bOk) return 1;
  return 0;
}

// A-4: severity desc, river ratio desc (missing last), rainfall desc (missing last), name asc, id asc.
function alertPriorityCompare(a, b) {
  var diff = alertSeverityRank(b) - alertSeverityRank(a);
  if (diff !== 0) return diff;
  diff = alertCompareDescMissingLast(a.riverRatio, b.riverRatio);
  if (diff !== 0) return diff;
  diff = alertCompareDescMissingLast(a.rainfallValue, b.rainfallValue);
  if (diff !== 0) return diff;
  var aName = String(a.name);
  var bName = String(b.name);
  if (aName < bName) return -1;
  if (aName > bName) return 1;
  var aId = String(a.id);
  var bId = String(b.id);
  return aId < bId ? -1 : aId > bId ? 1 : 0;
}

// New array in priority order. Unknown rows rank last and, having no values, fall to name order,
// so the "active" and "all" Views share one order. Input is not mutated.
function alertSortForView(rows, view) {
  return (rows || []).slice().sort(alertPriorityCompare);
}

// High rows from the full row set, in priority order.
function alertGetImmediateAttention(rows) {
  return (rows || [])
    .filter(function (row) {
      return row && row.riskLevel === "high";
    })
    .sort(alertPriorityCompare);
}

// Logical AND of View, severity filter and flag filter. Returns a new array in input order.
function alertApplyFilters(rows, options) {
  var opts = options || {};
  var view = opts.view || "active";
  var severity = opts.severityFilter || "all";
  var flagFilter = opts.flagFilter || "all";
  return (rows || []).filter(function (row) {
    if (view === "active" && !alertIsActiveAlert(row.riskLevel)) return false;
    if (severity !== "all" && row.riskLevel !== severity) return false;
    var flag = alertNormaliseFlag(row.flag);
    if (flagFilter === "flagged") return flag !== null;
    if (flagFilter === "notFlagged") return flag === null;
    if (flagFilter === "inspection" || flagFilter === "monitoring") return flag !== null && flag.type === flagFilter;
    return true;
  });
}

// ---- Detail panel, flags and state helpers (Requirements 1, 5, 6, 7, 8) ----

var ALERT_DETAIL_NO_DATA_TEXT = "No data available";

function alertCapitalise(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

function alertPointsText(points) {
  return typeof points === "number" ? points : "n/a";
}

// Flag type as shown in text: "Inspection" | "Monitoring".
function alertFlagTypeLabel(flag) {
  var f = alertNormaliseFlag(flag);
  return f ? alertCapitalise(f.type) : null;
}

// Links for one Location (Requirement 6.8).
function alertBuildLinks(id) {
  return {
    rainfall: "rainfall.html?location=" + id,
    river: "river.html?location=" + id,
    history: "history.html?location=" + id,
    map: "index.html"
  };
}

// Detail_Panel model. Wraps buildDetailView and adds flag, factor, link and Water_Status data.
// A factor with Missing_Data has valueText "No data available" and points "n/a" (Requirement 6.7).
function alertBuildDetailModel(location, reading, incidents, referenceDate, flag) {
  var refDate = referenceDate || ALERT_REFERENCE_DATE;
  var view = ALERT_MAP.buildDetailView(location, reading, incidents, refDate);
  var risk = ALERT_MAP.calculateRiskLevel(location, reading, incidents, refDate);
  var r = reading && typeof reading === "object" ? reading : {};
  var normFlag = alertNormaliseFlag(flag);
  var rainfallMissing = !alertIsValidNumber(r.rainfallMmPerHour);
  var riverMissing = !alertIsValidNumber(r.riverLevelMetres);
  var historyMissing = !Array.isArray(incidents);
  var ratio = alertGetRiverRatio(r.riverLevelMetres, location.dangerLevelM);
  var waterStatus = alertGetWaterStatus(r.riverLevelMetres, location.dangerLevelM);
  var factors = alertGetTriggeringFactors(risk, reading);
  var keys = factors.map(function (f) { return f.key; });
  var dangerValid = typeof location.dangerLevelM === "number" && isFinite(location.dangerLevelM) && location.dangerLevelM > 0;

  return {
    isEmpty: false,
    id: location.id,
    name: view.name,
    area: view.area,
    risk: view.risk,
    riskLevel: view.risk.riskLevel,
    isActiveAlert: alertIsActiveAlert(view.risk.riskLevel),
    partial: risk.partial === true,
    notes: risk.notes.slice(),
    flag: normFlag,
    flagLabel: normFlag ? "Flagged" : "Not flagged",
    flagTypeLabel: normFlag ? "Flagged: " + alertFlagTypeLabel(normFlag) : null,
    rainfall: {
      missing: rainfallMissing,
      valueText: rainfallMissing ? ALERT_DETAIL_NO_DATA_TEXT : view.rainfall.text,
      timestamp: rainfallMissing ? null : view.rainfall.timestamp,
      levelLabel: rainfallMissing ? null : alertLevelLabel(ALERT_RISK_KEYS[Math.min(risk.rainfallScore, 2)]),
      points: rainfallMissing ? "n/a" : alertPointsText(risk.rainfallScore),
      isTriggering: keys.indexOf("rainfall") !== -1
    },
    river: {
      missing: riverMissing,
      valueText: riverMissing ? ALERT_DETAIL_NO_DATA_TEXT : view.river.text,
      timestamp: riverMissing ? null : view.river.timestamp,
      dangerLevelText: dangerValid ? location.dangerLevelM.toFixed(2) + " m" : ALERT_NO_DATA_TEXT,
      ratioText: alertFormatRatioText(ratio),
      points: riverMissing ? "n/a" : alertPointsText(risk.riverScore),
      waterStatus: waterStatus,
      waterStatusLabel: waterStatus === "unknown" ? "Unknown" : alertCapitalise(waterStatus),
      isTriggering: keys.indexOf("river") !== -1
    },
    history: {
      missing: historyMissing,
      count: historyMissing ? null : risk.incidentCount,
      countText: historyMissing ? ALERT_DETAIL_NO_DATA_TEXT : String(risk.incidentCount),
      points: historyMissing ? "n/a" : alertPointsText(risk.historyScore),
      incidents: historyMissing ? [] : view.incidents,
      emptyText: historyMissing ? ALERT_DETAIL_NO_DATA_TEXT : view.incidentsEmptyText,
      isTriggering: keys.indexOf("history") !== -1
    },
    explanation: view.explanation,
    triggeringFactorKeys: keys,
    triggeringFactorTexts: factors.map(alertFormatTriggeringFactorText),
    links: alertBuildLinks(location.id),
    waterStatus: waterStatus,
    riverRatioText: alertFormatRatioText(ratio)
  };
}

// Shape shown while no Location is selected: a prompt only, no factors, explanation or links.
function alertBuildEmptyDetailModel() {
  return {
    isEmpty: true,
    promptText: "Select a location to see why it is alerted",
    rainfall: null,
    river: null,
    history: null,
    explanation: null,
    links: null,
    triggeringFactorKeys: []
  };
}

// true iff flag is an object with a valid type.
function alertIsFlagged(flag) {
  return alertNormaliseFlag(flag) !== null;
}

// Flags the page knows about: id -> valid flag, restricted to ids in rows when rows is given.
function alertValidFlagEntries(flags, rows) {
  var entries = [];
  if (!flags || typeof flags !== "object") return entries;
  var ids = rows
    ? (rows || []).map(function (row) { return row.id; })
    : Object.keys(flags);
  ids.forEach(function (id) {
    if (Object.prototype.hasOwnProperty.call(flags, id)) {
      var flag = alertNormaliseFlag(flags[id]);
      if (flag) entries.push({ id: id, flag: flag });
    }
  });
  return entries;
}

// { inspectionCount, monitoringCount, total }. Each flagged Location is counted once.
function alertSummariseFlags(flags, rows) {
  var summary = { inspectionCount: 0, monitoringCount: 0, total: 0 };
  alertValidFlagEntries(flags, rows).forEach(function (entry) {
    if (entry.flag.type === "inspection") summary.inspectionCount += 1;
    else summary.monitoringCount += 1;
    summary.total += 1;
  });
  return summary;
}

// Flagged rows (copies with the flag attached), High to Low then Unknown, then name.
function alertBuildFlaggedList(flags, rows) {
  var byId = {};
  alertValidFlagEntries(flags, rows).forEach(function (entry) { byId[entry.id] = entry.flag; });
  return (rows || [])
    .filter(function (row) { return Object.prototype.hasOwnProperty.call(byId, row.id); })
    .map(function (row) {
      var copy = {};
      Object.keys(row).forEach(function (k) { copy[k] = row[k]; });
      copy.flag = byId[row.id];
      return copy;
    })
    .sort(function (a, b) {
      var diff = alertSeverityRank(b) - alertSeverityRank(a);
      if (diff !== 0) return diff;
      var an = String(a.name);
      var bn = String(b.name);
      return an < bn ? -1 : an > bn ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}

// kind: "set" | "changed" | "removed". Exact confirmation text (Requirements 7.3, 7.5, 7.6).
function alertFormatFlagMessage(kind, locationName, type) {
  if (kind === "set") return locationName + " flagged for " + type;
  if (kind === "changed") return locationName + " flag changed to " + type;
  if (kind === "removed") return "Flag removed from " + locationName;
  return "";
}

// true iff the row is High and has no flag (Requirement 8.8).
function alertNeedsFlagIndicator(row) {
  return !!row && row.riskLevel === "high" && !alertIsFlagged(row.flag);
}

// id of the row matching queryValue, else the first row in priority order, else null when rows is empty.
// When `state` is given and the matched row is not an Active_Alert, state.view is set to "all"
// so the row appears in the Alert_List (Requirement 1.10). This is the only mutation in this file.
function alertResolveLocationFromQuery(queryValue, rows, state) {
  var list = Array.isArray(rows) ? rows : [];
  if (typeof queryValue === "string" && queryValue !== "") {
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === queryValue) {
        if (state && typeof state === "object" && !alertIsActiveAlert(list[i].riskLevel)) {
          state.view = "all";
        }
        return list[i].id;
      }
    }
  }
  var sorted = alertSortForView(list, "active");
  return sorted.length > 0 ? sorted[0].id : null;
}

// Copy of state with View and both filters at their defaults; selectedId and flags kept.
function alertResetState(state) {
  var next = {};
  Object.keys(state || {}).forEach(function (k) { next[k] = state[k]; });
  next.view = "active";
  next.severityFilter = "all";
  next.flagFilter = "all";
  return next;
}

// Copy of state; severityFilter becomes "all" when the View is "active" and the filter is low/unknown.
function alertClearSeverityIfIncompatible(state) {
  var next = {};
  Object.keys(state || {}).forEach(function (k) { next[k] = state[k]; });
  if (next.view === "active" && (next.severityFilter === "low" || next.severityFilter === "unknown")) {
    next.severityFilter = "all";
  }
  return next;
}

if (typeof module !== "undefined") {
  module.exports = {
    alertBuildDetailModel: alertBuildDetailModel,
    alertBuildEmptyDetailModel: alertBuildEmptyDetailModel,
    alertIsFlagged: alertIsFlagged,
    alertSummariseFlags: alertSummariseFlags,
    alertBuildFlaggedList: alertBuildFlaggedList,
    alertFormatFlagMessage: alertFormatFlagMessage,
    alertNeedsFlagIndicator: alertNeedsFlagIndicator,
    alertResolveLocationFromQuery: alertResolveLocationFromQuery,
    alertResetState: alertResetState,
    alertClearSeverityIfIncompatible: alertClearSeverityIfIncompatible,
    alertSummariseCounts: alertSummariseCounts,
    alertBuildLegendText: alertBuildLegendText,
    alertGetImmediateAttention: alertGetImmediateAttention,
    alertPriorityCompare: alertPriorityCompare,
    alertSortForView: alertSortForView,
    alertApplyFilters: alertApplyFilters,
    ALERT_NO_DATA_TEXT: ALERT_NO_DATA_TEXT,
    alertFormatRatioText: alertFormatRatioText,
    alertGetRiverRatio: alertGetRiverRatio,
    alertGetWaterStatus: alertGetWaterStatus,
    alertIsActiveAlert: alertIsActiveAlert,
    alertGetTriggeringFactors: alertGetTriggeringFactors,
    alertFormatTriggeringFactorText: alertFormatTriggeringFactorText,
    alertComputeRow: alertComputeRow,
    alertComputeAllRows: alertComputeAllRows,
    alertCheckRequiredGlobals: alertCheckRequiredGlobals
  };
}
