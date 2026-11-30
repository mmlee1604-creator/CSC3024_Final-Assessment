// Pure helper functions for the History page. No DOM or network access, no argument mutation.
// Loaded as a plain script in the browser (functions become globals) and
// required from Node tests via the module.exports guard at the bottom.
// Not_Recorded values (null, undefined, "n/a", NaN, Infinity, strings) are never coerced to 0.

// In the browser HISTORY_RULES is a global from data/risk-rules.js.
// In Node it is a property of that file's export.
var HISTORY_UTIL_RULES =
  typeof HISTORY_RULES !== "undefined" ? HISTORY_RULES : require("../data/risk-rules.js").HISTORY_RULES;

// toCalendarDay and subtractYears are globals from js/map-utils.js in the browser.
var HISTORY_UTIL_MAP =
  typeof toCalendarDay !== "undefined" && typeof subtractYears !== "undefined"
    ? { toCalendarDay: toCalendarDay, subtractYears: subtractYears }
    : require("./map-utils.js");

var HISTORY_NOT_RECORDED_TEXT = "Not recorded";
var HISTORY_MONTH_ABBREVIATIONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var HISTORY_ALL_LOCATIONS_LABEL = "All locations";

// ---------------------------------------------------------------------------
// Data preparation
// ---------------------------------------------------------------------------

// true for a string in YYYY-MM-DD form that is a real calendar date (2024-02-30 is rejected).
function isRealIsoDate(text) {
  if (typeof text !== "string") return false;
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  var y = parseInt(m[1], 10);
  var mo = parseInt(m[2], 10);
  var d = parseInt(m[3], 10);
  if (mo < 1 || mo > 12 || d < 1) return false;
  var leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  var daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return d <= daysInMonth;
}

// true for a finite number. null, undefined, "n/a", NaN, Infinity and numeric strings are Not_Recorded.
function isRecordedNumber(value) {
  return typeof value === "number" && isFinite(value);
}

// Requirement 2.9. Returns a new incident object; invalid numeric fields and an empty source become null.
function normaliseIncident(raw, locationId) {
  var r = raw !== null && typeof raw === "object" ? raw : {};
  return {
    id: typeof r.id === "string" && r.id.length > 0 ? r.id : null,
    locationId: locationId,
    date: typeof r.date === "string" ? r.date : null,
    note: typeof r.note === "string" ? r.note : "",
    durationHours: isRecordedNumber(r.durationHours) ? r.durationHours : null,
    floodDepthM: isRecordedNumber(r.floodDepthM) ? r.floodDepthM : null,
    affectedAreaHa: isRecordedNumber(r.affectedAreaHa) ? r.affectedAreaHa : null,
    source: typeof r.source === "string" && r.source.trim().length > 0 ? r.source : null
  };
}

// Requirement 8.3. LOCATIONS must be an array and INCIDENTS a plain object whose values are arrays.
function validateHistoryData(locations, incidents) {
  if (!Array.isArray(locations)) return { ok: false, reason: "Location data is missing or malformed." };
  if (incidents === null || typeof incidents !== "object" || Array.isArray(incidents)) {
    return { ok: false, reason: "Incident data is missing or malformed." };
  }
  var keys = Object.keys(incidents);
  for (var i = 0; i < keys.length; i++) {
    if (!Array.isArray(incidents[keys[i]])) {
      return { ok: false, reason: "Incident data is missing or malformed." };
    }
  }
  return { ok: true, reason: "" };
}

// Requirements 8.5, 8.6. Flattens INCIDENTS into one list. An incident is skipped (and counted once)
// when its location id is unknown or its date is missing, badly formatted or not a real date.
function prepareIncidents(locations, incidents) {
  var known = {};
  (Array.isArray(locations) ? locations : []).forEach(function (loc) {
    if (loc && typeof loc.id === "string") known[loc.id] = true;
  });
  var kept = [];
  var skippedCount = 0;
  var source = incidents !== null && typeof incidents === "object" && !Array.isArray(incidents) ? incidents : {};
  Object.keys(source).forEach(function (locationId) {
    var list = source[locationId];
    if (!Array.isArray(list)) return;
    list.forEach(function (raw, index) {
      var incident = normaliseIncident(raw, locationId);
      if (!known[locationId] || !isRealIsoDate(incident.date)) {
        skippedCount += 1;
        return;
      }
      if (incident.id === null) incident.id = locationId + "-incident-" + (index + 1);
      kept.push(incident);
    });
  });
  return { incidents: kept, skippedCount: skippedCount };
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

// Requirement 4.2. Default Date_Range (H-6) and "All locations".
function getDefaultFilters(rules) {
  var cfg = rules || HISTORY_UTIL_RULES;
  var end = cfg.referenceDate;
  var presetKey = null;
  (cfg.presets || []).forEach(function (p) {
    if (presetKey === null && p.years === cfg.defaultRangeYears) presetKey = p.key;
  });
  return {
    start: HISTORY_UTIL_MAP.subtractYears(end, cfg.defaultRangeYears),
    end: end,
    locationId: "all",
    presetKey: presetKey
  };
}

// Requirement 4.2. Start and end dates for a preset, counted back from the reference date.
// A preset with years = null ("All records") starts at earliestDate; with no earliest date it uses the default range.
function getPresetRange(presetKey, earliestDate, rules) {
  var cfg = rules || HISTORY_UTIL_RULES;
  var end = cfg.referenceDate;
  var preset = null;
  (cfg.presets || []).forEach(function (p) {
    if (preset === null && p.key === presetKey) preset = p;
  });
  if (preset === null) {
    return { start: HISTORY_UTIL_MAP.subtractYears(end, cfg.defaultRangeYears), end: end };
  }
  if (preset.years === null) {
    var earliest = isRealIsoDate(earliestDate) ? HISTORY_UTIL_MAP.toCalendarDay(earliestDate) : null;
    if (earliest === null || earliest > end) {
      return { start: HISTORY_UTIL_MAP.subtractYears(end, cfg.defaultRangeYears), end: end };
    }
    return { start: earliest, end: end };
  }
  return { start: HISTORY_UTIL_MAP.subtractYears(end, preset.years), end: end };
}

// Requirements 4.6, 4.7. Returns { ok: true } or { ok: false, field: "start" | "end" | "range", message }.
function validateDateRange(startText, endText) {
  if (!isRealIsoDate(startText)) {
    return { ok: false, field: "start", message: "Start date is empty or not a valid date." };
  }
  if (!isRealIsoDate(endText)) {
    return { ok: false, field: "end", message: "End date is empty or not a valid date." };
  }
  if (startText > endText) {
    return { ok: false, field: "range", message: "Start date must be on or before end date" };
  }
  return { ok: true };
}

// Requirement 4.5. Inclusive date range AND location match. Keeps the input order and does not mutate.
function filterIncidents(incidents, filters) {
  var list = Array.isArray(incidents) ? incidents : [];
  var f = filters || {};
  var all = f.locationId === undefined || f.locationId === null || f.locationId === "all";
  return list.filter(function (incident) {
    if (!incident || typeof incident.date !== "string") return false;
    if (incident.date < f.start || incident.date > f.end) return false;
    return all || incident.locationId === f.locationId;
  });
}

// Requirements 4.9, 4.10. A missing parameter (null or undefined) is not an error.
// Any present value must equal a location id exactly, otherwise "all" with notFound true.
function resolveLocationFromQuery(value, locations) {
  if (value === null || value === undefined) return { locationId: "all", notFound: false };
  var list = Array.isArray(locations) ? locations : [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && typeof value === "string" && list[i].id === value) {
      return { locationId: value, notFound: false };
    }
  }
  return { locationId: "all", notFound: true };
}

// Requirement 4.12. "" for all locations, otherwise "?location=<id>".
function buildQueryString(locationId) {
  if (typeof locationId !== "string" || locationId === "" || locationId === "all") return "";
  return "?location=" + encodeURIComponent(locationId);
}

// ---------------------------------------------------------------------------
// Table, summary and pins
// ---------------------------------------------------------------------------

function historyLookup(map, key) {
  return map && typeof map === "object" && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
}

// Requirements 3.1, 3.2. One row per incident, in input order. A new object per row.
// locationById is an object keyed by location id. An unknown location falls back to its id and an empty area.
function buildIncidentRows(incidents, locationById) {
  var list = Array.isArray(incidents) ? incidents : [];
  return list.map(function (incident) {
    var loc = historyLookup(locationById, incident.locationId);
    return {
      id: incident.id,
      locationId: incident.locationId,
      locationName: loc && typeof loc.name === "string" ? loc.name : String(incident.locationId),
      area: loc && typeof loc.area === "string" ? loc.area : "",
      date: incident.date,
      durationHours: isRecordedNumber(incident.durationHours) ? incident.durationHours : null,
      floodDepthM: isRecordedNumber(incident.floodDepthM) ? incident.floodDepthM : null,
      affectedAreaHa: isRecordedNumber(incident.affectedAreaHa) ? incident.affectedAreaHa : null,
      source: typeof incident.source === "string" && incident.source.length > 0 ? incident.source : null,
      note: typeof incident.note === "string" ? incident.note : ""
    };
  });
}

// Sort column key -> row field and kind. Short and field names are both accepted.
var HISTORY_SORT_COLUMNS = {
  date: { field: "date", kind: "text" },
  location: { field: "locationName", kind: "text" },
  locationName: { field: "locationName", kind: "text" },
  duration: { field: "durationHours", kind: "number" },
  durationHours: { field: "durationHours", kind: "number" },
  depth: { field: "floodDepthM", kind: "number" },
  floodDepth: { field: "floodDepthM", kind: "number" },
  floodDepthM: { field: "floodDepthM", kind: "number" },
  area: { field: "affectedAreaHa", kind: "number" },
  affectedArea: { field: "affectedAreaHa", kind: "number" },
  affectedAreaHa: { field: "affectedAreaHa", kind: "number" },
  source: { field: "source", kind: "text" }
};

function historyCompareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Requirements 3.4, 3.5, 3.7. Returns a new sorted array. Stable.
// sort = { column, direction: "asc" | "desc" }. Missing or unknown sort means date descending.
// Ties go to location name (case-insensitive) ascending, then id, then input position.
// Rows with a Not_Recorded value in a numeric column (and in Source) come last in both directions.
function sortIncidentRows(rows, sort) {
  var list = Array.isArray(rows) ? rows : [];
  var spec = sort && Object.prototype.hasOwnProperty.call(HISTORY_SORT_COLUMNS, sort.column) ? HISTORY_SORT_COLUMNS[sort.column] : null;
  var column = spec || HISTORY_SORT_COLUMNS.date;
  var sign = sort && sort.direction === "asc" ? 1 : sort && sort.direction === "desc" ? -1 : spec ? 1 : -1;
  var decorated = list.map(function (row, index) { return { row: row, index: index }; });
  decorated.sort(function (x, y) {
    var a = x.row[column.field];
    var b = y.row[column.field];
    var aMissing = column.kind === "number" ? !isRecordedNumber(a) : a === null || a === undefined;
    var bMissing = column.kind === "number" ? !isRecordedNumber(b) : b === null || b === undefined;
    if (aMissing !== bMissing) return aMissing ? 1 : -1;
    if (!aMissing) {
      var c;
      if (column.kind === "number") c = a - b;
      else if (column.field === "locationName") c = historyCompareText(String(a).toLowerCase(), String(b).toLowerCase());
      else c = historyCompareText(String(a), String(b));
      if (c !== 0) return c * sign;
    }
    var nameA = String(x.row.locationName).toLowerCase();
    var nameB = String(y.row.locationName).toLowerCase();
    var n = historyCompareText(nameA, nameB);
    if (n !== 0) return n;
    var i = historyCompareText(String(x.row.id), String(y.row.id));
    if (i !== 0) return i;
    return x.index - y.index;
  });
  return decorated.map(function (d) { return d.row; });
}

// Requirement 3.13. Pages are 1-based. The page is clamped into range. from and to are 1-based item
// positions, both 0 for an empty list.
function paginate(rows, page, pageSize) {
  var list = Array.isArray(rows) ? rows : [];
  var size = typeof pageSize === "number" && isFinite(pageSize) && pageSize >= 1 ? Math.floor(pageSize) : HISTORY_UTIL_RULES.pageSize;
  var pageCount = Math.max(1, Math.ceil(list.length / size));
  var p = typeof page === "number" && isFinite(page) ? Math.floor(page) : 1;
  p = Math.min(Math.max(p, 1), pageCount);
  var startIndex = (p - 1) * size;
  var items = list.slice(startIndex, startIndex + size);
  return {
    items: items,
    page: p,
    pageCount: pageCount,
    from: items.length === 0 ? 0 : startIndex + 1,
    to: items.length === 0 ? 0 : startIndex + items.length
  };
}

// Requirements 1.4, 1.9. latestDate is the maximum ISO date, or null when there are no rows.
function buildSummary(rows) {
  var list = Array.isArray(rows) ? rows : [];
  var seen = {};
  var locationCount = 0;
  var latest = null;
  list.forEach(function (row) {
    if (!Object.prototype.hasOwnProperty.call(seen, row.locationId)) {
      seen[row.locationId] = true;
      locationCount += 1;
    }
    if (latest === null || row.date > latest) latest = row.date;
  });
  return { count: list.length, locationCount: locationCount, latestDate: latest };
}

// Requirement 5.13. "Seksyen 25 Riverside, 4 incidents" and "..., 1 incident".
function getPinAccessibleName(name, count) {
  return name + ", " + count + (count === 1 ? " incident" : " incidents");
}

// Requirements 5.2, 5.3. One pin per location that has rows, in order of first appearance.
// A location missing from locationById or without numeric coordinates gets no pin.
function buildPinModels(rows, locationById) {
  var list = Array.isArray(rows) ? rows : [];
  var order = [];
  var groups = {};
  list.forEach(function (row) {
    if (!Object.prototype.hasOwnProperty.call(groups, row.locationId)) {
      groups[row.locationId] = [];
      order.push(row.locationId);
    }
    groups[row.locationId].push(row.id);
  });
  var pins = [];
  order.forEach(function (locationId) {
    var loc = historyLookup(locationById, locationId);
    if (!loc || !isRecordedNumber(loc.lat) || !isRecordedNumber(loc.lng)) return;
    var count = groups[locationId].length;
    pins.push({
      locationId: locationId,
      name: loc.name,
      lat: loc.lat,
      lng: loc.lng,
      count: count,
      incidentIds: groups[locationId].slice(),
      accessibleName: getPinAccessibleName(loc.name, count)
    });
  });
  return pins;
}

// ---------------------------------------------------------------------------
// Monthly and monsoon period analysis
// Month-to-period definitions come only from HISTORY_RULES.periods.
// ---------------------------------------------------------------------------

var HISTORY_MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
var HISTORY_NOT_IN_RANGE_TEXT = "Not in range";

// Requirement 7.1. Month 1 to 12 -> period key, or null when the month is not in any period.
function getPeriodKeyForMonth(month, rules) {
  var cfg = rules || HISTORY_UTIL_RULES;
  var periods = cfg.periods || [];
  for (var i = 0; i < periods.length; i++) {
    if (periods[i].months.indexOf(month) !== -1) return periods[i].key;
  }
  return null;
}

function historyMonthOfDate(iso) {
  return typeof iso === "string" && isRealIsoDate(iso) ? parseInt(iso.slice(5, 7), 10) : null;
}

// Requirements 6.1, 6.3. 12 entries, January to December. Months with no rows are 0.
function countByMonth(rows) {
  var counts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  (Array.isArray(rows) ? rows : []).forEach(function (row) {
    var month = row ? historyMonthOfDate(row.date) : null;
    if (month !== null) counts[month - 1] += 1;
  });
  return counts;
}

// Requirements 6.7, 6.8. Every month with the highest count, or none when that count is 0.
// months holds 1-based month numbers in calendar order.
function getBusiestMonths(monthCounts) {
  var counts = Array.isArray(monthCounts) ? monthCounts : [];
  var max = 0;
  counts.forEach(function (n) { if (isRecordedNumber(n) && n > max) max = n; });
  var months = [];
  if (max > 0) {
    counts.forEach(function (n, i) { if (n === max) months.push(i + 1); });
  }
  return { months: months, count: max };
}

// Requirement 6.5. Whole-number axis starting at 0, never shorter than the tallest bar.
function getMonthlyAxis(monthCounts) {
  var max = 0;
  (Array.isArray(monthCounts) ? monthCounts : []).forEach(function (n) { if (isRecordedNumber(n) && n > max) max = n; });
  return { min: 0, max: Math.max(1, Math.ceil(max)), stepSize: 1 };
}

// Requirement 7.4. Walks year-month pairs from the start month to the end month inclusive.
// A pair counts when any day of that month lies in the range, so partial months at either end count once.
function countMonthOccurrences(start, end, rules) {
  var cfg = rules || HISTORY_UTIL_RULES;
  var result = {};
  (cfg.periods || []).forEach(function (p) { result[p.key] = 0; });
  if (!isRealIsoDate(start) || !isRealIsoDate(end) || start > end) return result;
  var year = parseInt(start.slice(0, 4), 10);
  var month = parseInt(start.slice(5, 7), 10);
  var endYear = parseInt(end.slice(0, 4), 10);
  var endMonth = parseInt(end.slice(5, 7), 10);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    var key = getPeriodKeyForMonth(month, cfg);
    if (key !== null) result[key] += 1;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return result;
}

// Requirements 7.3, 7.4, 7.7. One row per period, in HISTORY_RULES order.
// ratePerMonth is count / occurrences (unrounded), or null when the range holds none of the period's months.
function buildPeriodComparison(rows, filters, rules) {
  var cfg = rules || HISTORY_UTIL_RULES;
  var list = Array.isArray(rows) ? rows : [];
  var f = filters || {};
  var occurrences = countMonthOccurrences(f.start, f.end, cfg);
  var counts = {};
  (cfg.periods || []).forEach(function (p) { counts[p.key] = 0; });
  list.forEach(function (row) {
    var key = row ? getPeriodKeyForMonth(historyMonthOfDate(row.date), cfg) : null;
    if (key !== null) counts[key] += 1;
  });
  var total = 0;
  Object.keys(counts).forEach(function (k) { total += counts[k]; });
  return (cfg.periods || []).map(function (p) {
    var occ = occurrences[p.key];
    return {
      key: p.key,
      label: p.label,
      months: p.months.slice(),
      count: counts[p.key],
      sharePercent: total === 0 ? 0 : Math.round(counts[p.key] / total * 100),
      occurrences: occ,
      ratePerMonth: occ > 0 ? counts[p.key] / occ : null
    };
  });
}

// Requirements 7.5, 7.6, 7.7. Equality uses unrounded rates. Periods with a null rate are excluded.
// Returns { keys, rate } or null when no period has a numeric rate.
function getHighestRatePeriods(comparison) {
  var list = Array.isArray(comparison) ? comparison : [];
  var best = null;
  list.forEach(function (row) {
    if (isRecordedNumber(row.ratePerMonth) && (best === null || row.ratePerMonth > best)) best = row.ratePerMonth;
  });
  if (best === null) return null;
  var keys = [];
  list.forEach(function (row) {
    if (isRecordedNumber(row.ratePerMonth) && row.ratePerMonth === best) keys.push(row.key);
  });
  return { keys: keys, rate: best };
}

function historyJoinNames(names) {
  if (names.length <= 1) return names.join("");
  if (names.length === 2) return names[0] + " and " + names[1];
  return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}

function historyRateText(rate) {
  return isRecordedNumber(rate) ? rate.toFixed(1) + " incidents per month" : HISTORY_NOT_IN_RANGE_TEXT;
}

// Requirements 7.5, 7.6. Returns "" when no period has a numeric rate.
// Example: "Northeast Monsoon has the highest rate, 0.8 incidents per month. Southwest Monsoon: 0.5 incidents per month. Inter-monsoon: Not in range."
function buildComparisonSentence(comparison) {
  var top = getHighestRatePeriods(comparison);
  if (top === null) return "";
  var list = comparison;
  var names = [];
  list.forEach(function (row) { if (top.keys.indexOf(row.key) !== -1) names.push(row.label); });
  var verb = names.length === 1 ? " has" : " have";
  var text = historyJoinNames(names) + verb + " the highest rate, " + historyRateText(top.rate) + (names.length > 1 ? " each" : "") + ".";
  list.forEach(function (row) {
    if (top.keys.indexOf(row.key) === -1) text += " " + row.label + ": " + historyRateText(row.ratePerMonth) + ".";
  });
  return text;
}

// Requirements 6.1, 6.5. Shape read by the historyMonthly chart kind.
function buildMonthlyChartData(rows) {
  var counts = countByMonth(rows);
  var keys = [];
  for (var m = 1; m <= 12; m++) keys.push(getPeriodKeyForMonth(m));
  return {
    kind: "historyMonthly",
    labels: HISTORY_MONTH_NAMES.slice(),
    counts: counts,
    periodKeys: keys,
    axis: getMonthlyAxis(counts),
    title: "Incidents by month"
  };
}

// Requirement 7.2. Shape read by the historyPeriods chart kind.
function buildPeriodChartData(comparison) {
  var list = Array.isArray(comparison) ? comparison : [];
  var max = 0;
  list.forEach(function (row) { if (row.count > max) max = row.count; });
  return {
    kind: "historyPeriods",
    periods: list.map(function (row) { return { key: row.key, label: row.label, count: row.count }; }),
    axis: { min: 0, max: Math.max(1, max), stepSize: 1 },
    title: "Incidents by monsoon period"
  };
}

// Requirement 6.9. Text alternative for the monthly chart. Names the Active_Filters text, the total
// count and the busiest month(s). locationById is optional and is used for the location name.
function getMonthlyTextAlternative(filters, summary, busiest, locationById) {
  var total = summary && isRecordedNumber(summary.count) ? summary.count : 0;
  var text = "Incidents by month. " + formatActiveFilters(filters, locationById) + ". Total: " +
    total + (total === 1 ? " incident" : " incidents") + ". ";
  var months = busiest && Array.isArray(busiest.months) ? busiest.months : [];
  if (months.length === 0) return text + "No busiest month because there are no incidents.";
  var names = months.map(function (m) { return HISTORY_MONTH_NAMES[m - 1]; });
  var count = busiest.count;
  return text + "Busiest " + (names.length === 1 ? "month" : "months") + ": " + historyJoinNames(names) + ", " +
    count + (count === 1 ? " incident" : " incidents") + (names.length > 1 ? " each" : "") + ".";
}

// Requirement 7.10. Text alternative for the period chart: each period with name, count, and rate or "Not in range".
function getPeriodTextAlternative(comparison) {
  var list = Array.isArray(comparison) ? comparison : [];
  var parts = list.map(function (row) {
    return row.label + ": " + row.count + (row.count === 1 ? " incident" : " incidents") + ", " + historyRateText(row.ratePerMonth);
  });
  return "Incidents by monsoon period. " + parts.join(". ") + ".";
}

// ---------------------------------------------------------------------------
// State reducer
// ---------------------------------------------------------------------------

function historyCopyState(state) {
  var s = state || {};
  var defaults = getDefaultFilters();
  var f = s.filters || defaults;
  var d = s.draft || { start: f.start, end: f.end };
  var tables = s.openDataTables || {};
  return {
    phase: s.phase || "loading",
    filters: { start: f.start, end: f.end, locationId: f.locationId, presetKey: f.presetKey === undefined ? null : f.presetKey },
    draft: { start: d.start, end: d.end },
    error: s.error ? { field: s.error.field, message: s.error.message } : null,
    notFoundNotice: s.notFoundNotice === true,
    sort: s.sort ? { column: s.sort.column, direction: s.sort.direction } : { column: "date", direction: "desc" },
    page: typeof s.page === "number" && s.page >= 1 ? s.page : 1,
    selectedId: typeof s.selectedId === "string" ? s.selectedId : null,
    openDataTables: { monthly: tables.monthly === true, periods: tables.periods === true }
  };
}

// Returns the initial state before data has loaded.
function getInitialHistoryState(rules) {
  var f = getDefaultFilters(rules);
  return historyCopyState({
    phase: "loading",
    filters: f,
    draft: { start: f.start, end: f.end },
    error: null,
    notFoundNotice: false,
    sort: { column: "date", direction: "desc" },
    page: 1,
    selectedId: null,
    openDataTables: { monthly: false, periods: false }
  });
}

// Requirements 3.10, 3.13, 4.4, 4.6, 4.11. Pure reducer, returns a new state and never mutates.
// Events: SET_DATES {start, end}, APPLY_PRESET {presetKey, earliestDate}, SET_LOCATION {locationId}, RESET,
// SORT {column}, GO_PAGE {page}, SELECT {id | null}, TOGGLE_TABLE {table}, LOAD_OK {locationId?, notFound?}, LOAD_FAIL {reason?}.
function applyHistoryState(state, event) {
  var next = historyCopyState(state);
  var e = event || {};
  switch (e.type) {
    case "SET_DATES": {
      next.draft = { start: e.start, end: e.end };
      var check = validateDateRange(e.start, e.end);
      if (!check.ok) {
        next.error = { field: check.field, message: check.message };
        return next;
      }
      next.filters.start = e.start;
      next.filters.end = e.end;
      next.filters.presetKey = null;
      next.error = null;
      next.notFoundNotice = false;
      next.page = 1;
      return next;
    }
    case "APPLY_PRESET": {
      var range = getPresetRange(e.presetKey, e.earliestDate);
      next.filters.start = range.start;
      next.filters.end = range.end;
      next.filters.presetKey = e.presetKey;
      next.draft = { start: range.start, end: range.end };
      next.error = null;
      next.notFoundNotice = false;
      next.page = 1;
      return next;
    }
    case "SET_LOCATION":
      next.filters.locationId = typeof e.locationId === "string" && e.locationId !== "" ? e.locationId : "all";
      next.notFoundNotice = false;
      next.page = 1;
      return next;
    case "RESET": {
      var f = getDefaultFilters();
      next.filters = f;
      next.draft = { start: f.start, end: f.end };
      next.error = null;
      next.notFoundNotice = false;
      next.page = 1;
      return next;
    }
    case "SORT": {
      if (typeof e.column !== "string") return next;
      if (next.sort.column === e.column) {
        next.sort = { column: e.column, direction: next.sort.direction === "asc" ? "desc" : "asc" };
      } else {
        next.sort = { column: e.column, direction: "asc" };
      }
      next.page = 1;
      return next;
    }
    case "GO_PAGE":
      if (typeof e.page === "number" && isFinite(e.page)) next.page = Math.max(1, Math.floor(e.page));
      return next;
    case "SELECT":
      next.selectedId = typeof e.id === "string" && e.id !== "" ? e.id : null;
      return next;
    case "TOGGLE_TABLE":
      if (e.table === "monthly" || e.table === "periods") next.openDataTables[e.table] = !next.openDataTables[e.table];
      return next;
    case "LOAD_OK":
      next.phase = "ready";
      if (typeof e.locationId === "string" && e.locationId !== "") next.filters.locationId = e.locationId;
      next.notFoundNotice = e.notFound === true;
      return next;
    case "LOAD_FAIL":
      next.phase = "error";
      return next;
    default:
      return next;
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

// Requirements 1.7, 3.11. "2024-06-08" -> "08 Jun 2024". Not a real date -> "Not recorded".
function formatDateDisplay(iso) {
  if (!isRealIsoDate(iso)) return HISTORY_NOT_RECORDED_TEXT;
  return iso.slice(8, 10) + " " + HISTORY_MONTH_ABBREVIATIONS[parseInt(iso.slice(5, 7), 10) - 1] + " " + iso.slice(0, 4);
}

// Inverse of formatDateDisplay. Returns "YYYY-MM-DD" or null.
function parseDateDisplay(text) {
  if (typeof text !== "string") return null;
  var m = /^(\d{2}) ([A-Za-z]{3}) (\d{4})$/.exec(text);
  if (!m) return null;
  var idx = HISTORY_MONTH_ABBREVIATIONS.indexOf(m[2]);
  if (idx === -1) return null;
  var month = idx + 1;
  var iso = m[3] + "-" + (month < 10 ? "0" + month : String(month)) + "-" + m[1];
  return isRealIsoDate(iso) ? iso : null;
}

// Requirements 2.9, 3.3, 3.8. One decimal and h. Not_Recorded is shown as text, never 0.
function formatDuration(hours) {
  return isRecordedNumber(hours) ? hours.toFixed(1) + " h" : HISTORY_NOT_RECORDED_TEXT;
}

// Two decimals and m.
function formatDepth(metres) {
  return isRecordedNumber(metres) ? metres.toFixed(2) + " m" : HISTORY_NOT_RECORDED_TEXT;
}

// One decimal and ha.
function formatArea(hectares) {
  return isRecordedNumber(hectares) ? hectares.toFixed(1) + " ha" : HISTORY_NOT_RECORDED_TEXT;
}

// Requirement 4.8. "08 Jun 2019 to 08 Jun 2024, Seksyen 25 Riverside". locationById is an object keyed by id.
function formatActiveFilters(filters, locationById) {
  var f = filters || {};
  var name = HISTORY_ALL_LOCATIONS_LABEL;
  if (typeof f.locationId === "string" && f.locationId !== "all") {
    var map = locationById || {};
    var loc = Object.prototype.hasOwnProperty.call(map, f.locationId) ? map[f.locationId] : null;
    name = loc && typeof loc.name === "string" ? loc.name : f.locationId;
  }
  return formatDateDisplay(f.start) + " to " + formatDateDisplay(f.end) + ", " + name;
}

// Requirement 3.11. "Showing N of M incidents".
function formatShowingText(n, m) {
  return "Showing " + n + " of " + m + " incidents";
}

if (typeof module !== "undefined") {
  module.exports = {
    isRealIsoDate: isRealIsoDate,
    isRecordedNumber: isRecordedNumber,
    normaliseIncident: normaliseIncident,
    validateHistoryData: validateHistoryData,
    prepareIncidents: prepareIncidents,
    getDefaultFilters: getDefaultFilters,
    getPresetRange: getPresetRange,
    validateDateRange: validateDateRange,
    filterIncidents: filterIncidents,
    resolveLocationFromQuery: resolveLocationFromQuery,
    buildQueryString: buildQueryString,
    buildIncidentRows: buildIncidentRows,
    sortIncidentRows: sortIncidentRows,
    paginate: paginate,
    buildSummary: buildSummary,
    buildPinModels: buildPinModels,
    getPinAccessibleName: getPinAccessibleName,
    getPeriodKeyForMonth: getPeriodKeyForMonth,
    countByMonth: countByMonth,
    getBusiestMonths: getBusiestMonths,
    getMonthlyAxis: getMonthlyAxis,
    countMonthOccurrences: countMonthOccurrences,
    buildPeriodComparison: buildPeriodComparison,
    getHighestRatePeriods: getHighestRatePeriods,
    buildComparisonSentence: buildComparisonSentence,
    buildMonthlyChartData: buildMonthlyChartData,
    buildPeriodChartData: buildPeriodChartData,
    getMonthlyTextAlternative: getMonthlyTextAlternative,
    getPeriodTextAlternative: getPeriodTextAlternative,
    getInitialHistoryState: getInitialHistoryState,
    applyHistoryState: applyHistoryState,
    formatDateDisplay: formatDateDisplay,
    parseDateDisplay: parseDateDisplay,
    formatDuration: formatDuration,
    formatDepth: formatDepth,
    formatArea: formatArea,
    formatActiveFilters: formatActiveFilters,
    formatShowingText: formatShowingText
  };
}
