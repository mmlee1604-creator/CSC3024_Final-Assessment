// Pure helper functions for the Flood Map page. No DOM or network access.
// Loaded as a plain script in the browser (functions become globals) and
// required from Node tests via the module.exports guard at the bottom.

var NO_DATA_TEXT = "No data available";
var NO_INCIDENTS_TEXT = "No recorded flood incidents";

// In the browser RISK_LEVELS is a global from data/risk-levels.js.
// In Node it is loaded with require().
var MAP_UTILS_RISK_LEVELS =
  typeof RISK_LEVELS !== "undefined" ? RISK_LEVELS : require("../data/risk-levels.js");

var SCALE_RISK_KEYS = ["low", "moderate", "high"];

// In the browser RISK_RULES is a global from data/risk-rules.js. In Node it is loaded with require().
var MAP_UTILS_RISK_RULES =
  typeof RISK_RULES !== "undefined" ? RISK_RULES : require("../data/risk-rules.js");

var RISK_KEY_BY_SCORE = ["low", "moderate", "high"];

function pad2(n) {
  return n < 10 ? "0" + n : String(n);
}

// Returns "YYYY-MM-DD" for a Date or date/ISO string, or null. Strings use their own
// calendar date (no time zone shift), so "2024-06-08T09:00:00+08:00" is 2024-06-08.
function toCalendarDay(value) {
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return value.getFullYear() + "-" + pad2(value.getMonth() + 1) + "-" + pad2(value.getDate());
  }
  if (typeof value !== "string") return null;
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m || isNaN(Date.parse(value))) return null;
  return m[1] + "-" + m[2] + "-" + m[3];
}

// Same month and day, `years` earlier (29 Feb becomes 28 Feb when the target year is not a leap year).
function subtractYears(day, years) {
  var y = parseInt(day.slice(0, 4), 10) - years;
  var month = day.slice(5, 7);
  var d = day.slice(8, 10);
  if (month === "02" && d === "29") {
    var leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    if (!leap) d = "28";
  }
  return pad2(y).length < 4 ? ("0000" + y).slice(-4) + "-" + month + "-" + d : y + "-" + month + "-" + d;
}

// Requirement 9. Pure: reads thresholds from `rules` (default RISK_RULES), never mutates inputs.
// Returns { level, rainfallScore, riverScore, historyScore, historyRaised, partial, notes,
//           riverRatio, incidentCount }.
function calculateRiskLevel(location, reading, incidents, referenceDate, rules) {
  var cfg = rules || MAP_UTILS_RISK_RULES;
  var r = reading || {};
  var notes = [];
  var partial = false;

  var rainfallValid = isValidReading(r.rainfallMmPerHour);
  var dangerLevel = location ? location.dangerLevelM : undefined;
  var dangerValid = typeof dangerLevel === "number" && isFinite(dangerLevel) && dangerLevel > 0;
  var riverValid = isValidReading(r.riverLevelMetres) && dangerValid;

  if (!rainfallValid && !riverValid) {
    return {
      level: "unknown",
      rainfallScore: null,
      riverScore: null,
      historyScore: 0,
      historyRaised: false,
      partial: false,
      notes: ["Insufficient data to calculate risk: rainfall and river level are both unavailable."],
      riverRatio: null,
      incidentCount: 0
    };
  }

  var rainfallScore = null;
  if (rainfallValid) {
    var rain = r.rainfallMmPerHour;
    rainfallScore = rain > cfg.rainfallMmPerHour.highAbove ? 2 : rain >= cfg.rainfallMmPerHour.moderateMin ? 1 : 0;
  } else {
    partial = true;
    notes.push("Rainfall unavailable: calculated from river level only.");
  }

  var riverScore = null;
  var riverRatio = null;
  if (riverValid) {
    riverRatio = r.riverLevelMetres / dangerLevel;
    riverScore = riverRatio > cfg.riverRatio.highAbove ? 2 : riverRatio >= cfg.riverRatio.moderateMin ? 1 : 0;
  } else {
    partial = true;
    notes.push(
      dangerValid || !isValidReading(r.riverLevelMetres)
        ? "River level unavailable: calculated from rainfall only."
        : "River danger level unavailable: calculated from rainfall only."
    );
  }

  // History: incidents within [reference - windowYears, reference], inclusive.
  var historyScore = 0;
  var incidentCount = 0;
  var refDay = toCalendarDay(referenceDate);
  if (!Array.isArray(incidents)) {
    partial = true;
    notes.push("Incident history unavailable: history counted as 0 incidents.");
  } else if (refDay === null) {
    partial = true;
    notes.push("Reference date unavailable: history counted as 0 incidents.");
  } else {
    var startDay = subtractYears(refDay, cfg.history.windowYears);
    incidents.forEach(function (incident) {
      var day = toCalendarDay(incident && incident.date);
      if (day !== null && day >= startDay && day <= refDay) incidentCount += 1;
    });
    historyScore = incidentCount >= cfg.history.highMin ? 2 : incidentCount >= cfg.history.moderateMin ? 1 : 0;
  }

  var current = Math.max(rainfallScore === null ? 0 : rainfallScore, riverScore === null ? 0 : riverScore);
  var final = current;
  if (historyScore === 2 && current >= cfg.historyRaiseMinScore) {
    final = Math.min(current + 1, cfg.maxScore);
  }

  return {
    level: RISK_KEY_BY_SCORE[final],
    rainfallScore: rainfallScore,
    riverScore: riverScore,
    historyScore: historyScore,
    historyRaised: final > current,
    partial: partial,
    notes: notes,
    riverRatio: riverRatio,
    incidentCount: incidentCount
  };
}

function isValidReading(value) {
  return typeof value === "number" && isFinite(value) && value >= 0;
}

// riskLevelKey is the `level` from calculateRiskLevel. Anything other than
// "low" | "moderate" | "high" resolves to "unknown" (Requirements 5.8, 6.6).
// Requirements 2.2, 2.3, 5.8, 6.6, 7.2
function getMarkerPresentation(location, riskLevelKey) {
  var key = SCALE_RISK_KEYS.indexOf(riskLevelKey) !== -1 ? riskLevelKey : "unknown";
  var risk = MAP_UTILS_RISK_LEVELS[key];
  var name = location && typeof location.name === "string" ? location.name : "";
  return {
    riskLevel: key,
    colourToken: risk.colourToken,
    iconKey: risk.icon,
    label: risk.label,
    altText: name + ", " + risk.label + " flood risk"
  };
}

// One marker model per location, in input order (Requirement 2.1).
// readings and incidents are objects keyed by location id. Each model carries its `risk` result.
function buildMarkerModels(locations, readings, incidents, referenceDate) {
  return (locations || []).map(function (location) {
    var risk = calculateRiskLevel(
      location,
      readings ? readings[location.id] : undefined,
      incidents ? incidents[location.id] : undefined,
      referenceDate
    );
    var presentation = getMarkerPresentation(location, risk.level);
    return {
      id: location.id,
      name: location.name,
      lat: location.lat,
      lng: location.lng,
      riskLevel: presentation.riskLevel,
      colourToken: presentation.colourToken,
      iconKey: presentation.iconKey,
      label: presentation.label,
      altText: presentation.altText,
      risk: risk
    };
  });
}

// models: marker models (or any objects with a riskLevel key). Counts always sum to
// models.length (Requirements 2.5, 6.2).
function summariseRiskCounts(models) {
  var counts = { low: 0, moderate: 0, high: 0, unknown: 0, total: 0 };
  (models || []).forEach(function (model) {
    var key = model && SCALE_RISK_KEYS.indexOf(model.riskLevel) !== -1 ? model.riskLevel : "unknown";
    counts[key] += 1;
    counts.total += 1;
  });
  return counts;
}
// readings: object keyed by location id, or an array of reading objects.
// Returns the original ISO string of the latest timestamp, or null (Requirement 2.6).
function getLatestReadingTimestamp(readings) {
  var list = Array.isArray(readings) ? readings : Object.keys(readings || {}).map(function (k) { return readings[k]; });
  var best = null;
  var bestTime = -Infinity;
  list.forEach(function (reading) {
    if (!reading) return;
    [reading.rainfallTimestamp, reading.riverLevelTimestamp].forEach(function (ts) {
      if (typeof ts !== "string") return;
      var time = Date.parse(ts);
      if (!isNaN(time) && time > bestTime) {
        bestTime = time;
        best = ts;
      }
    });
  });
  return best;
}

// Case-insensitive substring match on name or area (Requirement 3.2).
function searchLocations(query, locations) {
  var needle = typeof query === "string" ? query.trim().toLowerCase() : "";
  if (needle === "") return [];
  return (locations || []).filter(function (location) {
    var name = String(location.name || "").toLowerCase();
    var area = String(location.area || "").toLowerCase();
    return name.indexOf(needle) !== -1 || area.indexOf(needle) !== -1;
  });
}

// Splits text around the first case-insensitive occurrence of needle (already trimmed).
// Returns { text, match } parts; empty slices are omitted.
function splitMatchParts(text, needle) {
  var value = String(text === undefined || text === null ? "" : text);
  var index = value.toLowerCase().indexOf(needle.toLowerCase());
  if (needle === "" || index === -1) return value === "" ? [] : [{ text: value, match: false }];
  var parts = [];
  if (index > 0) parts.push({ text: value.slice(0, index), match: false });
  parts.push({ text: value.slice(index, index + needle.length), match: true });
  if (index + needle.length < value.length) {
    parts.push({ text: value.slice(index + needle.length), match: false });
  }
  return parts;
}

// Up to `limit` suggestions in locations order, with highlight parts (Requirements 8.1-8.3, 8.8).
function getSearchSuggestions(query, locations, limit) {
  var max = typeof limit === "number" && limit >= 0 ? Math.floor(limit) : 6;
  var needle = typeof query === "string" ? query.trim() : "";
  if (needle === "") return [];
  return searchLocations(needle, locations).slice(0, max).map(function (location) {
    return {
      id: location.id,
      name: location.name,
      area: location.area,
      nameParts: splitMatchParts(location.name, needle),
      areaParts: splitMatchParts(location.area, needle)
    };
  });
}

// Selection reducer (Requirements 4.1, 4.4). Never mutates the input state.
function applySelection(state, action) {
  if (action && action.type === "SELECT") return { selectedId: action.id };
  if (action && action.type === "CLOSE") return { selectedId: null };
  return { selectedId: state && state.selectedId !== undefined ? state.selectedId : null };
}

// "12.3 mm/h" (Requirement 5.2)
function formatRainfall(value) {
  return isValidReading(value) ? value.toFixed(1) + " mm/h" : NO_DATA_TEXT;
}

// "1.25 m" (Requirement 5.3)
function formatRiverLevel(value) {
  return isValidReading(value) ? value.toFixed(2) + " m" : NO_DATA_TEXT;
}

// "14:30", read from the ISO string so the result does not depend on the viewer's time zone.
function formatTimestamp24h(isoString) {
  if (typeof isoString !== "string") return NO_DATA_TEXT;
  var match = /T(\d{2}):(\d{2})/.exec(isoString);
  if (match && !isNaN(Date.parse(isoString))) return match[1] + ":" + match[2];
  return NO_DATA_TEXT;
}

// New array, most recent first. Entries without a valid date go last (Requirement 5.4).
function sortIncidentsDescending(incidents) {
  return (incidents || []).slice().sort(function (a, b) {
    var ta = Date.parse(a && a.date);
    var tb = Date.parse(b && b.date);
    var aBad = isNaN(ta);
    var bBad = isNaN(tb);
    if (aBad && bBad) return 0;
    if (aBad) return 1;
    if (bBad) return -1;
    return tb - ta;
  });
}

function riskLabel(key) {
  return MAP_UTILS_RISK_LEVELS[key] ? MAP_UTILS_RISK_LEVELS[key].label : "Unknown";
}

// "Why this level" data (Requirement 9.14). summaryText says why history did or did not change the level. Points are 0, 1, 2 or "n/a" when the input is missing.
function buildExplanation(location, reading, risk) {
  var r = reading || {};
  var unknown = risk.level === "unknown";
  var rainfallText = isValidReading(r.rainfallMmPerHour) ? formatRainfall(r.rainfallMmPerHour) : NO_DATA_TEXT;
  var riverText = NO_DATA_TEXT;
  if (risk.riverRatio !== null) {
    riverText =
      Math.round(risk.riverRatio * 100) + "% of danger level " + location.dangerLevelM.toFixed(2) + " m";
  }
  var count = risk.incidentCount;
  var historyText = count + (count === 1 ? " incident" : " incidents") + " in last 5 years";
  var historyRaised = risk.historyRaised === true;
  var summaryText;
  if (unknown) {
    summaryText = "Insufficient data to calculate risk";
  } else if (historyRaised) {
    var from = RISK_KEY_BY_SCORE[RISK_KEY_BY_SCORE.indexOf(risk.level) - 1];
    summaryText = "History raised the level from " + riskLabel(from) + " to " + riskLabel(risk.level);
  } else if (risk.historyScore === 2 && risk.level === "high") {
    summaryText = "History is also High, but the level is already at the maximum";
  } else if (risk.historyScore === 2) {
    summaryText = "History is High, but it cannot raise a Low level";
  } else if (risk.level === "high") {
    summaryText = "The level is already High from rainfall and river level, so history has no effect";
  } else {
    summaryText =
      "History did not raise the level: " + MAP_UTILS_RISK_RULES.history.highMin + " or more incidents are needed";
  }
  return {
    level: risk.level,
    rows: [
      { key: "rainfall", label: "Rainfall", points: risk.rainfallScore === null ? "n/a" : risk.rainfallScore, valueText: rainfallText },
      { key: "river", label: "River level", points: risk.riverScore === null ? "n/a" : risk.riverScore, valueText: riverText },
      { key: "history", label: "History", points: unknown ? "n/a" : risk.historyScore, valueText: historyText }
    ],
    historyRaised: historyRaised,
    notes: risk.notes.slice(),
    summaryText: summaryText
  };
}

// Everything the Detail_Panel needs, in display order (Requirements 5.1-5.8).
// Each field falls back on its own, so one bad value does not affect the others.
function buildDetailView(location, reading, incidents, referenceDate) {
  var r = reading || {};
  var sorted = sortIncidentsDescending(incidents);
  var rainfallValid = isValidReading(r.rainfallMmPerHour);
  var riverValid = isValidReading(r.riverLevelMetres);
  var risk = calculateRiskLevel(location, reading, incidents, referenceDate);
  return {
    name: location.name,
    area: location.area,
    rainfall: {
      text: formatRainfall(r.rainfallMmPerHour),
      timestamp: rainfallValid ? formatTimestamp24h(r.rainfallTimestamp) : null,
      iso: rainfallValid ? r.rainfallTimestamp || null : null
    },
    river: {
      text: formatRiverLevel(r.riverLevelMetres),
      timestamp: riverValid ? formatTimestamp24h(r.riverLevelTimestamp) : null,
      iso: riverValid ? r.riverLevelTimestamp || null : null
    },
    incidents: sorted,
    incidentsEmptyText: sorted.length === 0 ? NO_INCIDENTS_TEXT : null,
    risk: getMarkerPresentation(location, risk.level),
    explanation: buildExplanation(location, reading, risk)
  };
}
if (typeof module !== "undefined") {
  module.exports = {
    calculateRiskLevel: calculateRiskLevel,
    getMarkerPresentation: getMarkerPresentation,
    buildMarkerModels: buildMarkerModels,
    summariseRiskCounts: summariseRiskCounts,
    getLatestReadingTimestamp: getLatestReadingTimestamp,
    searchLocations: searchLocations,
    getSearchSuggestions: getSearchSuggestions,
    applySelection: applySelection,
    formatRainfall: formatRainfall,
    formatRiverLevel: formatRiverLevel,
    formatTimestamp24h: formatTimestamp24h,
    sortIncidentsDescending: sortIncidentsDescending,
    buildDetailView: buildDetailView,
    toCalendarDay: toCalendarDay,
    subtractYears: subtractYears
  };
}
