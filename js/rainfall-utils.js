// Pure helper functions for the Rainfall page. No DOM or network access, no argument mutation.
// Loaded as a plain script in the browser (functions become globals) and
// required from Node tests via the module.exports guard at the bottom.
// Missing values (null, undefined, "n/a", non-finite, negative) are never coerced to 0.

var RAIN_NO_DATA_TEXT = "No data";
var RAIN_NO_DATA_AVAILABLE_TEXT = "No data available";
var RAIN_ALL_LOCATIONS_LABEL = "All locations";
var RAIN_HOURLY_LENGTH = 24;
var RAIN_DAILY_LENGTH = 7;

// In the browser RISK_RULES is a global from data/risk-rules.js. In Node it is loaded with require().
var RAIN_RISK_RULES =
  typeof RISK_RULES !== "undefined" ? RISK_RULES : require("../data/risk-rules.js");

var RAIN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// true for a finite, non-negative number. Everything else is Missing_Data.
function isValidRainfall(value) {
  return typeof value === "number" && isFinite(value) && value >= 0;
}

// Requirement 7.1, 7.5. Returns "low" | "moderate" | "high" | "unknown".
// Below moderateMin = low; moderateMin to highAbove inclusive = moderate; above highAbove = high.
function getRainfallLevel(value, rules) {
  if (!isValidRainfall(value)) return "unknown";
  var cfg = rules || RAIN_RISK_RULES.rainfallMmPerHour;
  if (value > cfg.highAbove) return "high";
  if (value >= cfg.moderateMin) return "moderate";
  return "low";
}

function rainCompareNames(a, b) {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

// ---------- Formatters (Requirements 1.7, 2.5, 3.2, 3.5) ----------

// "12.3 mm/h", or "No data" when the value is missing.
function formatIntensity(value) {
  return isValidRainfall(value) ? value.toFixed(1) + " mm/h" : RAIN_NO_DATA_TEXT;
}

// "12.3 mm", or "No data" when the value is missing.
function formatAmountMm(value) {
  return isValidRainfall(value) ? value.toFixed(1) + " mm" : RAIN_NO_DATA_TEXT;
}

// "14:30", read from the ISO string so the result does not depend on the viewer's time zone.
function formatTimestamp24h(isoString) {
  if (typeof isoString !== "string") return RAIN_NO_DATA_TEXT;
  var match = /T(\d{2}):(\d{2})/.exec(isoString);
  return match ? match[1] + ":" + match[2] : RAIN_NO_DATA_TEXT;
}

// "14:30 MYT"
function formatTimestampMYT(isoString) {
  var time = formatTimestamp24h(isoString);
  return time === RAIN_NO_DATA_TEXT ? time : time + " MYT";
}

// "2024-06-02" -> "02 Jun" (Requirement 3.2)
function formatDayLabel(dateString) {
  if (typeof dateString !== "string") return RAIN_NO_DATA_TEXT;
  var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateString);
  if (!match) return RAIN_NO_DATA_TEXT;
  var month = parseInt(match[2], 10);
  if (month < 1 || month > 12) return RAIN_NO_DATA_TEXT;
  return match[3] + " " + RAIN_MONTHS[month - 1];
}

// ---------- Summary (Requirements 1.3 to 1.6) ----------

// Builds one entry per Location with a valid Latest_Reading.
function rainValidEntries(locations, readings) {
  var entries = [];
  var list = locations || [];
  var data = readings || {};
  for (var i = 0; i < list.length; i++) {
    var loc = list[i];
    var reading = data[loc.id];
    if (reading && isValidRainfall(reading.rainfallMmPerHour)) {
      entries.push({
        id: loc.id,
        name: loc.name,
        value: reading.rainfallMmPerHour,
        timestamp: reading.rainfallTimestamp
      });
    }
  }
  return entries;
}

// Returns { value, level, timestamp, locationIds, entries } for the highest valid reading,
// including every tied Location in ascending name order, or { empty: true } when none is valid.
function getHighestReading(locations, readings) {
  var entries = rainValidEntries(locations, readings);
  if (entries.length === 0) return { empty: true };
  var max = entries[0].value;
  for (var i = 1; i < entries.length; i++) {
    if (entries[i].value > max) max = entries[i].value;
  }
  var top = entries.filter(function (e) { return e.value === max; }).sort(rainCompareNames);
  return {
    value: max,
    level: getRainfallLevel(max),
    timestamp: top[0].timestamp,
    locationIds: top.map(function (e) { return e.id; }),
    entries: top
  };
}

// Returns { low, moderate, high, unknown, total }. The four counts always sum to total.
function summariseRainfallLevels(locations, readings) {
  var counts = { low: 0, moderate: 0, high: 0, unknown: 0, total: 0 };
  var list = locations || [];
  var data = readings || {};
  for (var i = 0; i < list.length; i++) {
    var reading = data[list[i].id];
    var level = getRainfallLevel(reading ? reading.rainfallMmPerHour : undefined);
    counts[level] += 1;
    counts.total += 1;
  }
  return counts;
}

// Requirement 2.6. Reading for the Selected_Location, or the highest reading when none is selected.
// Same shape as getHighestReading; { empty: true } when there is nothing valid to show.
function resolveHighlightReading(locations, readings, selectedId) {
  if (selectedId === null || selectedId === undefined || selectedId === "") {
    return getHighestReading(locations, readings);
  }
  var entries = rainValidEntries(locations, readings).filter(function (e) {
    return e.id === selectedId;
  });
  if (entries.length === 0) return { empty: true };
  var e = entries[0];
  return {
    value: e.value,
    level: getRainfallLevel(e.value),
    timestamp: e.timestamp,
    locationIds: [e.id],
    entries: [e]
  };
}

// ---------- Station, source and last updated (Requirement 11) ----------

var RAIN_SOURCE_LABEL = "Source: METMalaysia station readings (mock data)";
var RAIN_NO_STATION_TEXT = "No station data";

// Requirement 11.1, 11.2. { id, name } for the Location, or null when it has no station.
function getStation(locationId, rainfallSeries) {
  var entry = rainfallSeries ? rainfallSeries[locationId] : null;
  var st = entry && entry.station;
  if (!st || typeof st.name !== "string" || st.name === "") return null;
  return { id: st.id, name: st.name };
}

// Station name for display, or "No station data" (Requirement 11.7).
function getStationName(locationId, rainfallSeries) {
  var st = getStation(locationId, rainfallSeries);
  return st ? st.name : RAIN_NO_STATION_TEXT;
}

// Requirement 11.4. Latest rainfall timestamp across all readings (ISO string), or null when none is valid.
function getLastUpdated(readings) {
  var latest = null;
  var latestTime = -Infinity;
  var data = readings || {};
  Object.keys(data).forEach(function (id) {
    var ts = data[id] ? data[id].rainfallTimestamp : null;
    if (typeof ts !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(ts)) return;
    var time = Date.parse(ts);
    if (isFinite(time) && time > latestTime) { latestTime = time; latest = ts; }
  });
  return latest;
}

// Requirement 11.3, 11.9.
function formatSourceLabel() {
  return RAIN_SOURCE_LABEL;
}

// Requirement 11.4, 11.5. "Last updated: 08 Jun 2024 14:30 MYT", read from the ISO string (no time zone conversion).
function formatLastUpdated(timestamp) {
  var day = formatDayLabel(timestamp);
  var year = typeof timestamp === "string" ? /^(\d{4})-/.exec(timestamp) : null;
  var time = formatTimestamp24h(timestamp);
  if (day === RAIN_NO_DATA_TEXT || !year || time === RAIN_NO_DATA_TEXT) return "Last updated: " + RAIN_NO_DATA_TEXT;
  return "Last updated: " + day + " " + year[1] + " " + time + " MYT";
}

// Requirement 12.4. "Average across 15 locations" ("1 location" for one).
function formatAverageLabel(n) {
  var count = isFinite(n) && n > 0 ? Math.floor(n) : 0;
  return "Average across " + count + (count === 1 ? " location" : " locations");
}

// ---------- Series (Requirements 2 and 3) ----------

// Shallow copies of one Location's hourly entries, values untouched. [] when the Location has no series.
function getHourlySeries(locationId, rainfallSeries) {
  var entry = rainfallSeries ? rainfallSeries[locationId] : null;
  if (!entry || !Array.isArray(entry.hourly)) return [];
  return entry.hourly.map(function (h) { return Object.assign({}, h); });
}

// Shallow copies of one Location's daily entries, values untouched. [] when the Location has no series.
function getDailySeries(locationId, rainfallSeries) {
  var entry = rainfallSeries ? rainfallSeries[locationId] : null;
  if (!entry || !Array.isArray(entry.daily)) return [];
  return entry.daily.map(function (d) { return Object.assign({}, d); });
}

// Requirement 2.3, 3.3, 12.1 to 12.3, 12.9 (OQ-6 resolved: default "mean"; "sum" and "max" remain as explicit options).
// granularity: "hourly" (default) or "daily". Each index uses only Locations with a valid value there;
// the index is null only when every Location is missing (a missing value is never counted as 0). Each point
// also carries contributorCount. The returned array has a contributorCount property: the number of
// Locations with at least one valid value (the N in "Average across N locations"). Labels (timestamp/date/partial) come from
// the first series that has an entry at that index.
function combineSeries(method, locationIds, rainfallSeries, granularity) {
  var how = method || "mean";
  var daily = granularity === "daily";
  var expected = daily ? RAIN_DAILY_LENGTH : RAIN_HOURLY_LENGTH;
  var all = (locationIds || []).map(function (id) {
    return daily ? getDailySeries(id, rainfallSeries) : getHourlySeries(id, rainfallSeries);
  }).filter(function (s) { return s.length > 0; });

  var length = expected;
  all.forEach(function (s) { if (s.length > length) length = s.length; });

  var result = [];
  for (var i = 0; i < length; i++) {
    var values = [];
    var label = null;
    for (var j = 0; j < all.length; j++) {
      var item = all[j][i];
      if (!item) continue;
      if (label === null) label = item;
      if (isValidRainfall(item.amountMm)) values.push(item.amountMm);
    }
    var amount = null;
    if (values.length > 0) {
      if (how === "max") {
        amount = Math.max.apply(null, values);
      } else {
        var total = 0;
        for (var k = 0; k < values.length; k++) total += values[k];
        amount = how === "mean" ? total / values.length : total;
      }
    }
    var out = daily ? { date: label ? label.date : undefined } : { timestamp: label ? label.timestamp : undefined };
    if (daily && label && label.partial) out.partial = true;
    out.amountMm = amount;
    out.contributorCount = values.length;
    result.push(out);
  }
  var contributing = 0;
  all.forEach(function (s) {
    if (s.some(function (item) { return item && isValidRainfall(item.amountMm); })) contributing += 1;
  });
  result.contributorCount = contributing;
  return result;
}

// Requirement 12.6. Mean of the per-Location totals over Locations that have at least one valid value.
// Returns { value, count }; value is null when no Location has data. granularity: "hourly" (default) or "daily".
function averageTotals(locationIds, rainfallSeries, granularity) {
  var daily = granularity === "daily";
  var sum = 0;
  var count = 0;
  (locationIds || []).forEach(function (id) {
    var total = sumSeries(daily ? getDailySeries(id, rainfallSeries) : getHourlySeries(id, rainfallSeries));
    if (total !== null) { sum += total; count += 1; }
  });
  return { value: count > 0 ? sum / count : null, count: count };
}

// Total of the valid entries, or null when every entry is missing (Requirement 2.2, 2.8, 3.7).
function sumSeries(series) {
  var total = 0;
  var any = false;
  var list = series || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && isValidRainfall(list[i].amountMm)) {
      total += list[i].amountMm;
      any = true;
    }
  }
  return any ? total : null;
}

// options: { locationName, stationName, average: { value, count } (from averageTotals), contributorCount }.
// A Location name gives a single-Location heading. Without one, a known contributor count gives the
// "Average across N locations" heading; otherwise "All locations".
function rainHeading(prefix, locationName, averageLabel) {
  if (!locationName && averageLabel) return prefix + " \u2014 " + averageLabel;
  return prefix + " \u2014 " + (locationName || RAIN_ALL_LOCATIONS_LABEL);
}

// Shared by the hourly and daily builders. Returns { count, label, total } where count/label are null for
// single-Location views (no averaging, Requirement 12.8).
function rainCombinedInfo(options, list) {
  var o = options || {};
  var combined = !o.locationName && (o.average || typeof o.contributorCount === "number");
  var count = null;
  if (combined) count = o.average ? o.average.count : o.contributorCount;
  var total = o.average && combined ? o.average.value : sumSeries(list);
  return {
    count: count,
    label: combined ? formatAverageLabel(count) : null,
    total: total === undefined ? null : total
  };
}

// Requirement 2.1, 2.2, 2.7, 2.8. options.locationName names the Location (default: all locations).
// Returns { points: [{ x, y, timestamp }], total, unit, heading, empty, hasGap, peak }.
// y is null for a missing hour (a gap), never 0. peak is the highest valid point or null.
function buildHourlyChartData(series, options) {
  var list = series || [];
  var points = list.map(function (h) {
    return {
      x: formatTimestamp24h(h.timestamp),
      y: isValidRainfall(h.amountMm) ? h.amountMm : null,
      timestamp: h.timestamp
    };
  });
  var info = rainCombinedInfo(options, list);
  var total = info.total;
  var peak = null;
  var hasGap = false;
  points.forEach(function (p) {
    if (p.y === null) { hasGap = true; return; }
    if (peak === null || p.y > peak.y) peak = p;
  });
  return {
    points: points,
    total: total,
    unit: "mm",
    heading: rainHeading("Rainfall in the last 24 hours", options && options.locationName, info.label),
    empty: total === null,
    hasGap: hasGap,
    peak: peak,
    stationName: options && options.locationName ? (options.stationName || RAIN_NO_STATION_TEXT) : null,
    contributorCount: info.count,
    averageLabel: info.label
  };
}

// Requirement 3.6. Day with the largest valid amount; ties go to the latest date. null when all missing.
function getHighestDay(series) {
  var best = null;
  var list = series || [];
  for (var i = 0; i < list.length; i++) {
    var d = list[i];
    if (!d || !isValidRainfall(d.amountMm)) continue;
    if (best === null || d.amountMm > best.amountMm || (d.amountMm === best.amountMm && d.date > best.date)) {
      best = d;
    }
  }
  return best === null ? null : { date: best.date, amountMm: best.amountMm };
}

// Requirement 3.1 to 3.9. Returns { points: [{ x, y, date, partial, label }], total, highestDay,
// missingDayCount, unit, heading, empty }. When empty, total and highestDay are null (Requirement 3.9).
function buildDailyChartData(series, options) {
  var list = series || [];
  var missingDayCount = 0;
  var points = list.map(function (d) {
    var valid = isValidRainfall(d.amountMm);
    if (!valid) missingDayCount += 1;
    var partial = d.partial === true;
    var x = formatDayLabel(d.date);
    return {
      x: x,
      y: valid ? d.amountMm : null,
      date: d.date,
      partial: partial,
      label: partial ? x + " (partial day, to 14:30 MYT)" : x
    };
  });
  var info = rainCombinedInfo(options, list);
  var total = info.total;
  return {
    points: points,
    total: total,
    highestDay: getHighestDay(list),
    missingDayCount: missingDayCount,
    unit: "mm",
    heading: rainHeading("Rainfall over the past 7 days", options && options.locationName, info.label),
    empty: total === null,
    stationName: options && options.locationName ? (options.stationName || RAIN_NO_STATION_TEXT) : null,
    contributorCount: info.count,
    averageLabel: info.label
  };
}

// "14:30 \u2014 12.3 mm/h" or "14:30 \u2014 No data" (Requirement 2.5, 2.7)
// Pass options.contributorCount for a Combined_View point to append "(Average across N locations)".
function formatHourlyTooltip(point, options) {
  var y = point ? point.y : null;
  var text = (point ? point.x : RAIN_NO_DATA_TEXT) + " \u2014 " + (isValidRainfall(y) ? formatIntensity(y) : RAIN_NO_DATA_TEXT);
  return rainAppendAverage(text, options);
}

// "02 Jun \u2014 8.1 mm" or "02 Jun \u2014 No data" (Requirement 3.5, 3.7)
// Combined_View points are in mm per day (Requirement 12.5) and carry the average label (12.7).
function formatDailyTooltip(point, options) {
  var y = point ? point.y : null;
  var combined = options && typeof options.contributorCount === "number";
  var amount = isValidRainfall(y) ? formatAmountMm(y) + (combined ? " per day" : "") : RAIN_NO_DATA_TEXT;
  return rainAppendAverage((point ? point.x : RAIN_NO_DATA_TEXT) + " \u2014 " + amount, options);
}

function rainAppendAverage(text, options) {
  if (options && typeof options.contributorCount === "number") {
    return text + " (" + formatAverageLabel(options.contributorCount) + ")";
  }
  return text;
}

// ---------- Comparison (Requirement 4) ----------

var RAIN_MEASURES = {
  latestIntensity: {
    key: "latestIntensity",
    title: "Latest rainfall intensity",
    axisLabel: "Rainfall intensity (mm/h)",
    unit: "mm/h"
  },
  last24hTotal: {
    key: "last24hTotal",
    title: "24-hour rainfall total",
    axisLabel: "Rainfall in the last 24 hours (mm)",
    unit: "mm"
  },
  last7dayTotal: {
    key: "last7dayTotal",
    title: "7-day rainfall total",
    axisLabel: "Rainfall over the past 7 days (mm)",
    unit: "mm"
  }
};

// Requirement 4.2, 4.3. Config for one measure; an unknown key falls back to the default measure.
function getMeasureConfig(measure) {
  var cfg = Object.prototype.hasOwnProperty.call(RAIN_MEASURES, measure)
    ? RAIN_MEASURES[measure]
    : RAIN_MEASURES.latestIntensity;
  return Object.assign({}, cfg);
}

// Requirement 4.1, 4.5, 4.9, 7.2. One entry per Location: { id, name, value, unit }.
// value is null for Missing_Data (never 0). For "latestIntensity" the entry also carries
// levelKey (from getRainfallLevel) and timestamp, both read from READINGS (never duplicated).
// The levelKey property is absent for the mm total measures (OQ-9 default).
function buildComparisonData(measure, locations, readings, rainfallSeries) {
  var cfg = getMeasureConfig(measure);
  var list = locations || [];
  var data = readings || {};
  return list.map(function (loc) {
    var entry = { id: loc.id, name: loc.name, value: null, unit: cfg.unit, stationName: getStationName(loc.id, rainfallSeries) };
    if (cfg.key === "latestIntensity") {
      var reading = data[loc.id];
      var raw = reading ? reading.rainfallMmPerHour : undefined;
      entry.value = isValidRainfall(raw) ? raw : null;
      entry.timestamp = reading ? reading.rainfallTimestamp : undefined;
      entry.levelKey = getRainfallLevel(raw);
    } else if (cfg.key === "last24hTotal") {
      entry.value = sumSeries(getHourlySeries(loc.id, rainfallSeries));
    } else {
      entry.value = sumSeries(getDailySeries(loc.id, rainfallSeries));
    }
    return entry;
  });
}

// Requirement 4.4, 4.7. New array: valued entries by value descending then name ascending,
// then entries without a value by name ascending. The input is not changed.
function sortComparisonEntries(entries) {
  var list = (entries || []).slice();
  return list.sort(function (a, b) {
    var aOk = isValidRainfall(a.value);
    var bOk = isValidRainfall(b.value);
    if (aOk !== bOk) return aOk ? -1 : 1;
    if (aOk && a.value !== b.value) return b.value - a.value;
    return rainCompareNames(a, b);
  });
}

// Requirement 4.6. Reference lines from the rainfall rules: [{ value, label, text }].
function getThresholdReferenceLines(rules) {
  var cfg = rules || RAIN_RISK_RULES.rainfallMmPerHour;
  return [
    { value: cfg.moderateMin, label: "Moderate", text: "Moderate: " + formatIntensity(cfg.moderateMin) },
    { value: cfg.highAbove, label: "High", text: "High: " + formatIntensity(cfg.highAbove) }
  ];
}

// Requirement 5.4. true only for the entry whose id equals the selected id.
function isHighlighted(entry, selectedId) {
  if (!entry || selectedId === null || selectedId === undefined || selectedId === "") return false;
  return entry.id === selectedId;
}

// ---------- Selection and view state (Requirements 5 and 10) ----------

// Requirement 5.7, 5.8. queryValue is the raw value of the "location" parameter, or null/undefined
// when the parameter is absent. A present value must match a Location id exactly.
function resolveLocationFromQuery(queryValue, locations) {
  if (queryValue === null || queryValue === undefined) return { selectedId: null, notFound: false };
  var list = locations || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === queryValue) return { selectedId: list[i].id, notFound: false };
  }
  return { selectedId: null, notFound: true };
}

// Requirement 4.8, 5.2, 5.3, 5.6. Never mutates the input state.
// Actions: { type: "SELECT", id } and { type: "CLEAR" }. Anything else returns a copy unchanged.
function applyRainfallSelection(state, action) {
  var current = state && state.selectedId !== undefined ? state.selectedId : null;
  if (action && action.type === "SELECT") return { selectedId: action.id };
  if (action && action.type === "CLEAR") return { selectedId: null };
  return { selectedId: current };
}

var RAIN_VIEWS = ["hourly", "daily", "comparison"];
var RAIN_PHASE_BY_EVENT = {
  LOAD_START: "loading",
  LOAD_SUCCESS: "ready",
  LOAD_EMPTY: "empty",
  LOAD_ERROR: "error"
};

// Requirement 10.6, 10.8. State: { phase, activeView, selectedId, measure, notFound }.
// Load events set the phase. SET_VIEW ({ view }) and SET_MEASURE ({ measure }) never change it.
// Returns a new object; the input is not mutated. Invalid views or measures are ignored.
function applyViewState(state, event) {
  var next = Object.assign(
    { phase: "loading", activeView: "hourly", selectedId: null, measure: "latestIntensity", notFound: false },
    state || {}
  );
  var type = event && event.type;
  if (Object.prototype.hasOwnProperty.call(RAIN_PHASE_BY_EVENT, type)) {
    next.phase = RAIN_PHASE_BY_EVENT[type];
  } else if (type === "SET_VIEW" && RAIN_VIEWS.indexOf(event.view) !== -1) {
    next.activeView = event.view;
  } else if (type === "SET_MEASURE" && Object.prototype.hasOwnProperty.call(RAIN_MEASURES, event.measure)) {
    next.measure = event.measure;
  }
  return next;
}

// ---------- Sudden increases (Requirement 6) ----------

var RAIN_SUDDEN_LABEL = "Sudden increase";

// Threshold source: the rules passed in, else the RAINFALL_RULES global (browser), else require() (Node).
function rainSuddenMinRise(rules) {
  var cfg = rules;
  if (!cfg) {
    cfg = typeof RAINFALL_RULES !== "undefined" ? RAINFALL_RULES : require("../data/risk-rules.js").RAINFALL_RULES;
  }
  return cfg ? cfg.suddenIncreaseMinRiseMmPerHour : undefined;
}

// Requirement 6.1, 6.5, 6.7. Flags hour i only when hours i and i-1 are both valid and
// current - previous >= the threshold. Returns [{ hourIndex, timestamp, rise }] (rise unrounded).
function detectSuddenIncreases(hourlySeries, rules) {
  var minRise = rainSuddenMinRise(rules);
  var found = [];
  var list = hourlySeries || [];
  if (typeof minRise !== "number" || !isFinite(minRise)) return found;
  for (var i = 1; i < list.length; i++) {
    var prev = list[i - 1];
    var cur = list[i];
    if (!prev || !cur || !isValidRainfall(prev.amountMm) || !isValidRainfall(cur.amountMm)) continue;
    var rise = cur.amountMm - prev.amountMm;
    if (rise >= minRise) found.push({ hourIndex: i, timestamp: cur.timestamp, rise: rise });
  }
  return found;
}

// Requirement 6.2. One entry per Location that has a sudden increase: { locationId, name, rise, timestamp }.
// rise is the largest rise rounded to one decimal; timestamp is when that rise was detected
// (the earliest hour wins a tie). Order follows the locations list.
function buildSuddenIncreaseList(locations, rainfallSeries, rules) {
  var result = [];
  var list = locations || [];
  for (var i = 0; i < list.length; i++) {
    var hits = detectSuddenIncreases(getHourlySeries(list[i].id, rainfallSeries), rules);
    if (hits.length === 0) continue;
    var best = hits[0];
    for (var j = 1; j < hits.length; j++) {
      if (hits[j].rise > best.rise) best = hits[j];
    }
    result.push({
      locationId: list[i].id,
      name: list[i].name,
      rise: Math.round(best.rise * 10) / 10,
      timestamp: best.timestamp
    });
  }
  return result;
}

// Requirement 6.1, 6.6. Colour token, icon key and label shown together on every marker.
// Uses a non-risk token so the marker is not confused with a risk level. The icon key
// "trending-up" is not yet in the page's ICON_PATHS; the renderer must add it.
function getSuddenIncreasePresentation() {
  return { colourToken: "--color-brand-dark", iconKey: "trending-up", label: RAIN_SUDDEN_LABEL };
}

// ---------- Text alternative (Requirements 9.8, 10.1) ----------

// Plain-text description of one chart: name, location, unit, total, peak (with timestamp where
// known) and top location. Accepts hourly data (has peak), daily data (has highestDay), or
// comparison data (an array of entries, or { entries }). locationName defaults to "All locations".
function getChartTextAlternative(chartData, locationName) {
  var where = locationName || RAIN_ALL_LOCATIONS_LABEL;
  if (!chartData) return RAIN_NO_DATA_AVAILABLE_TEXT + ".";

  var entries = Array.isArray(chartData) ? chartData : chartData.entries;
  if (Array.isArray(entries)) {
    var valued = sortComparisonEntries(entries).filter(function (e) { return isValidRainfall(e.value); });
    var unit = entries.length > 0 ? entries[0].unit : "mm/h";
    var title = "Comparison of rainfall across locations";
    if (valued.length === 0) return title + " (" + unit + "). " + RAIN_NO_DATA_AVAILABLE_TEXT + ".";
    var sum = 0;
    valued.forEach(function (e) { sum += e.value; });
    var top = valued[0];
    return title + " (" + unit + "). Total across locations: " + sum.toFixed(1) + " " + unit +
      ". Peak: " + top.value.toFixed(1) + " " + unit +
      (top.timestamp ? " at " + formatTimestampMYT(top.timestamp) : "") +
      ". Highest location: " + top.name +
      (top.stationName ? " (station: " + top.stationName + ")" : "") + ".";
  }

  var heading = chartData.heading || "Rainfall chart";
  if (chartData.empty || !isValidRainfall(chartData.total)) {
    return heading + ". " + RAIN_NO_DATA_AVAILABLE_TEXT + " for " + where + ".";
  }
  var averaged = typeof chartData.averageLabel === "string" && chartData.averageLabel !== "";
  var text = heading + ". " + (averaged ? chartData.averageLabel : "Location: " + where) +
    (chartData.stationName ? ". Station: " + chartData.stationName : "") +
    ". Total: " + formatAmountMm(chartData.total) + ".";
  if (chartData.peak) {
    text += " Peak: " + formatIntensity(chartData.peak.y) + " at " + formatTimestampMYT(chartData.peak.timestamp) + ".";
  } else if (chartData.highestDay) {
    text += " Peak: " + formatAmountMm(chartData.highestDay.amountMm) + " on " + formatDayLabel(chartData.highestDay.date) + ".";
  }
  // The location (or the average label) is already stated above, so no "Highest location" sentence here.
  return text;
}

if (typeof module !== "undefined") {
  module.exports = {
    isValidRainfall: isValidRainfall,
    getRainfallLevel: getRainfallLevel,
    formatIntensity: formatIntensity,
    formatAmountMm: formatAmountMm,
    formatTimestamp24h: formatTimestamp24h,
    formatTimestampMYT: formatTimestampMYT,
    formatDayLabel: formatDayLabel,
    getHighestReading: getHighestReading,
    summariseRainfallLevels: summariseRainfallLevels,
    resolveHighlightReading: resolveHighlightReading,
    getHourlySeries: getHourlySeries,
    getDailySeries: getDailySeries,
    combineSeries: combineSeries,
    averageTotals: averageTotals,
    getStation: getStation,
    getStationName: getStationName,
    getLastUpdated: getLastUpdated,
    formatSourceLabel: formatSourceLabel,
    formatLastUpdated: formatLastUpdated,
    formatAverageLabel: formatAverageLabel,
    sumSeries: sumSeries,
    buildHourlyChartData: buildHourlyChartData,
    buildDailyChartData: buildDailyChartData,
    getHighestDay: getHighestDay,
    formatHourlyTooltip: formatHourlyTooltip,
    formatDailyTooltip: formatDailyTooltip,
    getMeasureConfig: getMeasureConfig,
    buildComparisonData: buildComparisonData,
    sortComparisonEntries: sortComparisonEntries,
    getThresholdReferenceLines: getThresholdReferenceLines,
    isHighlighted: isHighlighted,
    resolveLocationFromQuery: resolveLocationFromQuery,
    applyRainfallSelection: applyRainfallSelection,
    applyViewState: applyViewState,
    detectSuddenIncreases: detectSuddenIncreases,
    buildSuddenIncreaseList: buildSuddenIncreaseList,
    getSuddenIncreasePresentation: getSuddenIncreasePresentation,
    getChartTextAlternative: getChartTextAlternative
  };
}
