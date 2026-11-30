# Shah Alam Flood Risk Monitoring Dashboard

CSC3024 Human Computer Interaction, Final Assessment. Frontend-only, high-fidelity prototype for selected flood-prone locations in Shah Alam, Selangor.

**Live demo:** https://csc3024-final-assessment.vercel.app

## Purpose

The dashboard helps local authority officers, drainage departments and disaster management teams to:

- identify vulnerable locations
- monitor changing environmental conditions
- prioritise areas that need attention

It combines rainfall intensity, river water level and historical flood incidents into one flood risk level per location (Low, Moderate, High or Unknown).

### Current status

| Page | File | Status |
|---|---|---|
| Flood Map (Feature 1) | `index.html` (home page) | Built and interactive |
| Rainfall (Feature 2) | `rainfall.html` | Built (Chart.js bar charts) |
| River Levels (Feature 3) | `river.html` | Built (Chart.js line and bar charts) |
| Flood History (Feature 4) | `history.html` | Built (filters, table, map, Chart.js bar charts) |
| Risk Alerts (Feature 5) | `alerts.html` | Built (severity overview, priority list, filters, detail panel, flags) |

All data is mock data. There is no backend, database or login. The prototype is deployed as a static site on Vercel (see the live demo link above).

## How to run

Either option works. No build step and no install are needed to view the prototype.

1. **Double-click `index.html`** (the Flood Map) to open it in a browser.
2. **Or use a simple static server** from the project root, for example:
   - `python -m http.server 8000`, then open `http://localhost:8000/`
   - `npx serve .`

**Internet:** only the OpenStreetMap map tiles need an internet connection. Everything else (Leaflet, data, styles, scripts) is local and works offline. Without internet the page still loads, but the map background shows the "The map could not be loaded." message with a **Retry** button.

Data files are plain `.js` files that define globals and are loaded with `<script>` tags, so the pages work from `file://` (no `fetch`, no ES modules).

## Folder structure

```
index.html, rainfall.html,   Pages (one file per page)
river.html, history.html, alerts.html
css/
  tokens.css        Design tokens: colours (incl. risk colours), spacing, type, layout sizes
  base.css          Reset, body, links, focus ring, skip link
  layout.css        App shell (header, navigation, main area), tablet layout
  components.css    Shared components (panels, feature cards)
  map.css           Flood Map page styles (markers, risk badge, legend, search, detail panel, insights)
  rainfall.css      Rainfall page styles
  river.css         River page styles (station list, detail panel, charts, legend)
  history.css       History page styles (filters, summary, table, map pins, legend swatches)
  alerts.css        Alerts page styles (overview, priority list, toolbar, alert list, detail panel, flags)
data/
  locations.js      LOCATIONS: 16 placeholder locations
  readings.js       READINGS: rainfall and river readings, keyed by location id
  incidents.js      INCIDENTS: flood incident history, keyed by location id
  risk-rules.js     RISK_RULES: all risk thresholds (single place to change them)
  risk-levels.js    RISK_LEVELS: order, colour token, icon and label per level
  rainfall-series.js RAINFALL_SERIES: hourly and daily rainfall per location (Rainfall page)
  river-status.js   RIVER_STATUS_LEVELS: order, colour token, icon, label and rule per water-level status
  river-series.js   RIVER_SERIES: 24 hourly river levels per station (River page)
  history-periods.js HISTORY_PERIOD_STYLES: colour token, pattern token, icon and label per monsoon period (History page)
js/
  layout.js         Shared header and navigation, rendered on every page
  map-utils.js      Pure logic (no DOM): risk calculation, search, formatting
  map.js            Flood Map controller (Leaflet, markers, legend, search, detail panel)
  map-insights.js   Flood Map page insights: data coverage and how risk is calculated
  rainfall-utils.js, rainfall.js   Rainfall page logic and controller
  river-utils.js    River page pure logic (status, trend, search, filter, chart data)
  river.js          River page controller (station list, detail panel, charts, legend)
  history-utils.js  History page pure logic (validation, filters, table, summary, pins, monthly and period counts, formatting)
  history.js        History page controller (filters, table, Leaflet pins, charts, live regions)
  alerts-utils.js   Alerts page pure logic (Active_Alert, priority order, filters, detail model, flag summaries). Every name starts with `alert`
  flag-store.js     Alerts page flag persistence (the only `localStorage` access). Every name starts with `flag`
  alerts.js         Alerts page controller (state, events, rendering)
  chart-adapter.js  Chart.js wrapper used by the Rainfall, River and History pages
lib/leaflet/        Leaflet 1.9.4 (vendored, with images/)
lib/chartjs/        Chart.js 4.6.2 UMD build (vendored)
assets/             Images and icons (currently empty)
tests/              Vitest tests (dev only)
package.json        Dev-only test tooling (vitest, fast-check)
```

## Tech stack

- Plain HTML, CSS and JavaScript (vanilla JS). No framework, no build step.
- **Leaflet 1.9.4** (classic UMD build), vendored in `lib/leaflet/` and loaded with relative paths. No CDN.
- **OpenStreetMap** raster tiles, loaded online.
- **Chart.js 4.6.2** (UMD build), vendored in `lib/chartjs/` and loaded with relative paths. No CDN. Used for the Rainfall page bar charts, the River page line and bar charts, and the History page bar charts.
- Dev only: Vitest and fast-check for tests. They are not loaded by any page.

## Mock data

Mock data is kept separate from the UI code in `data/`. Values are placeholders for Shah Alam and agree across all files (same location ids, same reading and incident values).

| Global | File | Shape |
|---|---|---|
| `LOCATIONS` | `data/locations.js` | Array of `{ id, name, area, lat, lng, dangerLevelM }` |
| `READINGS` | `data/readings.js` | Object keyed by location id: `{ rainfallMmPerHour, rainfallTimestamp, riverLevelMetres, riverLevelTimestamp }` |
| `INCIDENTS` | `data/incidents.js` | Object keyed by location id: array of `{ id, date: "YYYY-MM-DD", note, durationHours, floodDepthM, affectedAreaHa, source }` (extended shape, see "History page") |
| `RISK_RULES` | `data/risk-rules.js` | Threshold constants (see below) |
| `RISK_LEVELS` | `data/risk-levels.js` | `{ low, moderate, high, unknown }`, each with `order`, `colourToken`, `icon`, `label` |

Notes:

- `dangerLevelM` is the river level in metres at which flooding is imminent for that location. It is the divisor for the river ratio.
- **There is no `riskLevel` field in the data.** Risk is always calculated by `calculateRiskLevel` in `js/map-utils.js`.
- A missing value is simulated with `null`, `undefined` or a non-numeric string such as `"n/a"`. A location can also have no entry in `READINGS` or `INCIDENTS`.
- Units and format: rainfall in mm/h (one decimal), river level in m (two decimals), times in 24-hour format. Timestamps are ISO strings with the `+08:00` offset (MYT).
- Each data file also has a `module.exports` guard so Node tests can `require()` it. It is ignored in the browser.

## Risk calculation

> **Important:** the thresholds below are **user-approved suggested assumptions for this prototype. They are not official JPS or MET values.** They can be changed (see "Changing the thresholds").

`calculateRiskLevel(location, reading, incidents, referenceDate)` scores three inputs from 0 to 2.

### Thresholds

| Input | 0 points | 1 point | 2 points |
|---|---|---|---|
| Rainfall (mm/h) | below 10 | 10 to 30 inclusive | above 30 |
| River ratio = river level (m) / `dangerLevelM` | below 70% | 70% to 90% inclusive | above 90% |
| History: incidents in the last 5 years, up to and including the reference date | 0 or 1 | 2 or 3 | 4 or more |

### Combining the points

1. Current score = the higher of the rainfall points and the river points.
2. If history points = 2 **and** the current score is 1 or more, add 1 to the current score, capped at 2. History cannot raise a current score of 0.
3. Final score: 0 = Low, 1 = Moderate, 2 = High.

### Reference date

The reference date is the latest reading timestamp in `READINGS` (`2024-06-08`), not today's date. This keeps results stable over time. The 5-year window is therefore 2019-06-08 to 2024-06-08, inclusive.

### Unknown and partial data

| Situation | Result |
|---|---|
| Rainfall and river both missing or invalid | **Unknown** ("Insufficient data to calculate risk"). Unknown is not a point on the Low to High scale. |
| One of rainfall or river is missing | Calculated from the other one. Flagged as partial data with a note. |
| `dangerLevelM` missing, not a number, zero or negative | The river level is treated as missing. |
| Incident data missing | History = 0 points. Flagged as partial data with a note. |

A reading is valid only if it is a finite number of 0 or more.

### Worked example

Rainfall 12 mm/h (1 point), river ratio 75% (1 point), 5 incidents in 5 years (2 points).
Current score = max(1, 1) = 1. History is 2 points and the current score is at least 1, so add 1. Final score = 2, which is **High** (history raised the level from Moderate).

## Locations and expected results

16 placeholder locations in Shah Alam. Names and coordinates are plausible placeholders, not surveyed data. The table is calculated from the current files in `data/` with the reference date 2024-06-08.

| Id | Name | Rainfall (mm/h) | River (m) / danger (m) | Ratio | Incidents in window | Level |
|---|---|---|---|---|---|---|
| loc-001 | Seksyen 7 Low-Lying Zone | 12.3 (1) | 1.25 / 2.0 | 63% (0) | 2 (1) | Moderate |
| loc-002 | Seksyen 25 Riverside | 38.6 (2) | 3.42 / 3.6 | 95% (2) | 4 (2) | High |
| loc-003 | Kampung Melayu Subang | 28.6 (1) | 3.10 / 3.5 | 89% (1) | 4 (2) | High (history raised Moderate to High) |
| loc-004 | Bukit Jelutong Drain Outlet | 4.8 (0) | 0.62 / 3.0 | 21% (0) | 0 (0) | Low |
| loc-005 | Padang Jawa Underpass | 15.9 (1) | 1.78 / 3.0 | 59% (0) | 4 (2) | High (history raised Moderate to High) |
| loc-006 | Kota Kemuning Retention Pond | missing | 0.45 / 2.5 | 18% (0) | 1 (0) | Low (partial: rainfall missing) |
| loc-007 | Seksyen 19 Monsoon Drain | no reading | no reading | n/a | no data | Unknown |
| loc-008 | Seksyen 13 Industrial Drain | 42.1 (2) | 4.05 / 4.0 | 101% (2) | 5 (2) | High |
| loc-009 | Taman Sri Muda Housing Area | 18.4 (1) | 2.05 / 3.5 | 59% (0) | 2 (1) | Moderate |
| loc-010 | Seksyen 9 Canal Bridge | 3.2 (0) | 0.78 / 3.0 | 26% (0) | 0 (0) | Low |
| loc-011 | Kampung Jawa Riverbank | 35.7 (2) | 3.28 / 3.6 | 91% (2) | 3 (1) | High |
| loc-012 | Bukit Raja Culvert | no reading | no reading | n/a | no data | Unknown |
| loc-013 | Seksyen 32 Stormwater Channel | 14.6 (1) | 1.92 / 3.0 | 64% (0) | 1 (0) (a 2018 incident is outside the window) | Moderate |
| loc-014 | Seksyen 2 Lake Gardens Outlet | 6.1 (0) | 0.55 / 2.5 | 22% (0) | 0 (0) | Low |
| loc-015 | Seksyen 27 Low Road | 10.6 (1) | `"n/a"` | n/a | 4 (2) | High (partial: river missing; history raised Moderate to High) |
| loc-016 | Alam Impian Flood Pocket | 20.3 (1) | 2.20 / 3.0 | 73% (1) | 4 (2) | High (history raised Moderate to High) |

Points are shown in brackets. Totals shown in the Risk levels legend: **Low 4, Moderate 3, High 7, Unknown 2**, with 2 partial-data cases (loc-006 and loc-015). History raises the level in 4 locations: loc-003, 005, 015 and 016.

## Risk colours, icons and labels

Colour is never the only cue. Every risk level has a colour, an icon and a text label. Colours are defined as tokens in `css/tokens.css`; the icon and label per level are in `data/risk-levels.js`.

| Level | Score | Colour token | Colour value | Icon | Label |
|---|---|---|---|---|---|
| Low | 0 | `--color-risk-low` (green) | `#1b6e3c` | check-circle | Low |
| Moderate | 1 | `--color-risk-moderate` (amber) | `#8a5a00` | alert-triangle | Moderate |
| High | 2 | `--color-risk-high` (red) | `#b3261e` | alert-octagon | High |
| Unknown | none | `--color-risk-unknown` (neutral grey) | `#5c6670` | help-circle | Unknown |

The colour values are assumptions that can be changed in `css/tokens.css`. Each is chosen to meet WCAG AA contrast (4.5:1) against white. The Unknown entry appears in the legend only when at least one location is Unknown.

## Changing the thresholds

All thresholds are in `data/risk-rules.js` as the `RISK_RULES` object. Edit it and reload the page. Nothing else needs to change, because the thresholds are not hard-coded anywhere else.

```js
const RISK_RULES = {
  rainfallMmPerHour: { moderateMin: 10, highAbove: 30 },
  riverRatio:        { moderateMin: 0.70, highAbove: 0.90 },
  history:           { windowYears: 5, moderateMin: 2, highMin: 4 },
  historyRaiseMinScore: 1,
  maxScore: 2
};
```

| Key | Meaning |
|---|---|
| `rainfallMmPerHour.moderateMin` | Rainfall at or above this value scores 1 |
| `rainfallMmPerHour.highAbove` | Rainfall above this value scores 2 |
| `riverRatio.moderateMin` | River ratio at or above this value scores 1 (0.70 = 70%) |
| `riverRatio.highAbove` | River ratio above this value scores 2 |
| `history.windowYears` | Length of the history window in years |
| `history.moderateMin` / `history.highMin` | Incident counts needed for 1 and 2 points |
| `historyRaiseMinScore` | Lowest current score that history may raise |
| `maxScore` | Highest possible score (2 = High) |

To change a location's river sensitivity, edit its `dangerLevelM` in `data/locations.js`. Note that the "Why this level" text and the "last 5 years" wording in the detail panel are written for the 5-year window.

## Flood Map page

- **Markers:** one per location, with a risk icon and a text label. Hover or keyboard focus shows a tooltip with the name and risk level.
- **Legend:** per-level counts and the latest reading time (24-hour, MYT).
- **Detail panel:** click, or press Enter or Space on, a marker. It shows the location name and area, rainfall (mm/h), river level (m), the incident list (most recent first), the risk badge and "Why this level". The close button clears the selection.
- **Missing values:** each field falls back on its own, for example "No data available" or "No recorded flood incidents".

### Insights below the map

- **Data coverage:** groups the 16 locations into Complete data, Partial data and No usable readings, with what is missing for each.
- **How risk is calculated:** a plain-language summary of the method. Every number is read from `RISK_RULES`, so it stays in step with the thresholds.
- Files: `js/map-insights.js` and the `.map-insights` styles in `css/map.css`. It uses the same calculation as the markers.

### Search and suggestions

- The search box matches **location name or area**, case-insensitive, as a substring. Maximum 100 characters.
- **While typing**, up to 6 suggestions appear in location order, with the matched text highlighted. Up and Down move through them (wrapping), Enter chooses the highlighted one, Escape closes the list, and clicking one chooses it. Suggestions never change the selection, map view or legend counts until one is chosen.
- **Choosing a suggestion** centres the map on that location and selects it.
- **Submitting** (Enter with no highlighted suggestion, or the Search button):
  - one match: the map centres on it and selects it
  - several matches: a keyboard-navigable results list (Up, Down, Enter, Escape)
  - no match: a "No results" message, and the typed text is kept
  - blank input: a prompt to enter a name or area
- Clearing the box removes suggestions, results and messages.
- Search is read-only. It does not change risk data or counts.

### "Why this level"

Shown in the detail panel under the risk badge. It lists:

- **Rainfall:** the reading and its points (0, 1, 2 or n/a)
- **River level:** the reading as a percentage of the danger level (for example "73% of danger level 3.00 m") and its points
- **History:** the number of incidents in the last 5 years and its points
- a sentence saying whether history raised the level (for example "History raised the level from Moderate to High") or why it did not (for example "History is also High, but the level is already at the maximum", or "History did not raise the level: 4 or more incidents are needed")
- notes for partial data, or "Insufficient data to calculate risk" for Unknown

## Rainfall page

> **Important:** the thresholds and the rainfall series are **suggested assumptions and placeholder data, not official MET Malaysia values.**

- **Open it:** `rainfall.html`, or for one location `rainfall.html?location=loc-002`. An unknown id shows "Location not found, showing all locations".
- **Views:** 24-hour chart, 7-day chart and a location comparison chart (latest mm/h, 24-hour mm or 7-day mm), all Chart.js bar charts. A location selector, the Sudden_Increase list and a risk legend sit alongside.
- **Levels:** latest mm/h readings use `RISK_RULES.rainfallMmPerHour` and the shared risk colours, icons and labels. mm totals show no level.

### Mock series: `data/rainfall-series.js`

`RAINFALL_SERIES` is keyed by location id. Each entry has:

| Field | Shape |
|---|---|
| `hourly` | 24 items `{ timestamp, amountMm }`, ISO with `+08:00`, ending at the location's `READINGS` rainfall timestamp |
| `daily` | 7 items `{ date: "YYYY-MM-DD", amountMm }`, 2024-06-02 to 2024-06-08 |
| `station` | `{ id, name }`, a **placeholder** nearby station label (see below) |

`null` is missing data and is never plotted or counted as zero. The last hourly value matches `READINGS`, and the 2024-06-08 daily value is the sum of that day's 15 hourly values (a partial day to 14:30 MYT). The 06-08 values were lowered: they are now 55.5 to 58.9 mm for 13 locations and 37.7 mm for loc-010. loc-006 has a missing last hour. loc-007 and loc-012 have no entries, so they show "No station data".

### Stations, source and last updated

- **Station:** each location has a placeholder `station` field with one of four labels: Petaling Jaya (loc-001, 010, 014), Shah Alam (loc-002, 009, 015), Klang (loc-005, 006, 011, 016) or Subang (loc-003, 004, 008, 013). Several locations share a station. The station name shows in the chart headings and the screen-reader summaries.
- **Source label:** every view shows "Source: METMalaysia station readings (mock data)".
- **Last updated:** the page shows the latest reading time, for example "Last updated: 08 Jun 2024 14:30 MYT". It shows "No data" when no reading time exists.
- **All-locations views show the mean, not the sum.** The 24-hour and 7-day charts plot the average across locations with valid data at each point, headed "Average across N locations" (N counts the locations that have data). A missing value is left out of the average, never counted as 0.
- All station names, readings and the source label are **mock data. They are not real METMalaysia values.**

### Sudden_Increase rule

A Sudden_Increase is a rise of at least **10 mm/h hour over hour** (absolute, user-approved). It is set in `RAINFALL_RULES.suddenIncreaseMinRiseMmPerHour` in `data/risk-rules.js`. Edit it there and reload. It is only checked when both hours have valid data.

In the mock data, the final hour (13:30 to 14:30 MYT) shows a Sudden_Increase for 7 locations: loc-002 (+35.5), loc-003 (+24.6), loc-008 (+39.7), loc-009 (+12.3), loc-011 (+32.2), loc-013 (+11.2) and loc-016 (+14.4 mm/h). loc-001 (+8.7), loc-005 (+9.3) and loc-015 (+7.0) stay below the 10 mm/h rise. loc-006 has no final-hour value, so it is not checked.

### Assumptions pending approval

These defaults are not yet approved by the user:

- The 7-day window is **2024-06-02 to 2024-06-08**, with the last day partial.
- No link from the Flood Map detail panel yet (use the URL above), locations are grouped only by `area`, and mm totals have no risk level.

## River page

> **Important:** the status thresholds, trend band, river names and series are **suggested assumptions and placeholder data, not official JPS values.**

- **Open it:** `river.html`, or for one station `river.html?location=loc-002`. An invalid id is ignored, the highest-ratio station is preselected and a notice is shown.
- **Features:** station list with live search (name, river, area) and filters (status, river), a detail panel (current level, status, trend, 24-hour line chart), a comparison bar chart (level as a percentage of danger level), and a status legend.
- **Files:** `river.html`, `css/river.css`, `js/river-utils.js` (pure logic), `js/river.js` (controller), `data/river-status.js`, `data/river-series.js`, plus `RIVER_RULES` in `data/risk-rules.js`, the `river` field in `data/locations.js` and the `--color-status-*` tokens in `css/tokens.css`. Charts use `js/chart-adapter.js`.
- **Source label:** "Source: JPS river station readings (mock data)". All stations and readings are mock data.

### Water-level status is not flood risk

The page shows **Water-level status** (Normal, Alert, Warning, Danger). This is a separate scale from the **Flood risk** level (Low, Moderate, High) on the Flood Map, and the two are labelled differently on screen. Status uses only the river ratio = river level / `dangerLevelM`. Flood risk also uses rainfall and incident history.

| Status | Rule (ratio) | Icon | Token |
|---|---|---|---|
| Normal | below 70% | droplet | `--color-status-normal` |
| Alert | 70% to 90% inclusive | bell | `--color-status-alert` |
| Warning | above 90% and below 100% | flag | `--color-status-warning` |
| Danger | 100% or more | alert-diamond | `--color-status-danger` |
| Unknown | no valid river reading or no valid `dangerLevelM` | help-circle | `--color-risk-unknown` |

Every status has a colour, an icon and a text label.

### RIVER_RULES

Set in `data/risk-rules.js`. Edit and reload; nothing else hard-codes these values.

```js
const RIVER_RULES = {
  statusRatio: { alertMin: 0.70, warningAbove: 0.90, dangerMin: 1.00 },
  trendSteadyBandM: 0.05
};
```

### Trend rule

The trend compares the latest reading with the reading 1 hour earlier. A change above +0.05 m is **Rising**, below -0.05 m is **Receding**, otherwise **Steady**. If either reading is missing the page shows "Trend unavailable". Levels are rounded to centimetres before comparing, so exactly 0.05 m is Steady.

### Mock series: `data/river-series.js`

`RIVER_SERIES` is keyed by location id. Each entry has `hourly`: 24 items `{ timestamp, levelM }`, one hour apart, ending at the station's `READINGS` river timestamp, with the last value equal to `READINGS.riverLevelMetres`. `null` is a missing hour and is drawn as a gap, never as 0. loc-007, loc-012 and loc-015 have no entry.

### Expected statuses

| Status | Count | Stations |
|---|---|---|
| Normal | 8 | loc-001, 004, 005, 006, 009, 010, 013, 014 |
| Alert | 2 | loc-003 (89%), loc-016 (73%) |
| Warning | 2 | loc-002 (95%), loc-011 (91%) |
| Danger | 1 | loc-008 (101%) |
| Unknown | 3 | loc-007, loc-012, loc-015 |

loc-008's river reading was raised from 3.65 m to 4.05 m (user-approved) so one station shows Danger. It was already High risk, so that change did not alter the risk counts.

### Assumptions pending approval

These defaults are not yet approved by the user:

- **R-1:** the series shape above, with a `river` field on each location.
- **R-2:** hourly chart is a line chart with Alert, Warning and Danger reference lines.
- **R-3:** the comparison chart shows level as a percentage of `dangerLevelM`.
- **R-4:** search by name, river and area, with status and river filters.
- **R-6:** no link from the Flood Map yet, use the deep link above.
- **R-9:** river names (Sungai Klang, Sungai Damansara, Sungai Rasau, Sungai Kandis, Sungai Kuyoh, Parit Bukit Raja) are placeholder groupings, not surveyed.

## History page

> **Important:** the extended incident fields, record sources, monsoon definitions, date presets and the extra older incidents are **suggested assumptions and placeholder data, not official JPS, MET Malaysia or NADMA values.**

- **Open it:** `history.html`, or for one location `history.html?location=loc-002`. The value must exactly match a location id. Any other value (for example `?location=bad`) shows All locations with a notice.
- **What it shows:** filters (start date, end date, presets, location), an active-filters line, a summary (incident count, locations affected, most recent incident, source), a sortable and paged incident table (10 rows per page), a Leaflet map with one pin per location, a Monthly chart (incidents per calendar month) and a Period comparison (monsoon periods). All five views are built from the same filtered list, so their totals always agree.
- **Files:** `history.html`, `css/history.css`, `js/history-utils.js` (pure logic), `js/history.js` (controller), `data/history-periods.js`, `HISTORY_RULES` in `data/risk-rules.js`, the extended `data/incidents.js`, and the `--color-incident`, `--color-monsoon-*` and `--pattern-monsoon-*` tokens in `css/tokens.css`. Charts use `js/chart-adapter.js` (chart kinds `historyMonthly` and `historyPeriods`).
- **Risk is unchanged.** The page does not call `calculateRiskLevel`. The extra older incidents are all dated before 2019-06-08, outside the 5-year risk window, so they do not affect the Flood Map. Incidents dated 2019-06-08 or later count towards the Flood Map risk level.
- **Colour:** incident pins and monsoon periods use their own tokens, not the risk or water-level status colours. Each monsoon period has a colour, a pattern (diagonal, dots, cross), an icon and a text label.
- **Missing values:** a field that was not recorded is `null` and shown as "Not recorded". It is never counted as 0 and is sorted last in numeric columns.
- **Skipped records:** an incident with an unknown location id or a missing or impossible date is left out of every view. The summary shows how many were skipped.

### Extended incident fields (H-1)

Each entry in `INCIDENTS` keeps `date` and `note` and adds these fields. The extra fields are additive, so the risk calculation is not affected.

| Field | Shape | Shown as |
|---|---|---|
| `id` | string, unique across all locations (`inc-001` to `inc-042`) | row key |
| `durationHours` | number (one decimal) or `null` | `12.5 h` |
| `floodDepthM` | number (two decimals) or `null` | `0.40 m` |
| `affectedAreaHa` | number (one decimal) or `null` | `3.5 ha` |
| `source` | string, for example "JPS incident report (mock)" | text |

The mock data has 42 incidents. 12 older ones (2015 to 2019-01) were added for the seasonal views (H-4). At least one incident has each numeric field set to `null`.

### HISTORY_RULES

Set in `data/risk-rules.js`. Edit and reload; nothing else hard-codes these values. It is exported as a non-enumerable property, so the keys of `RISK_RULES` are unchanged.

```js
const HISTORY_RULES = {
  referenceDate: "2024-06-08",
  defaultRangeYears: 5,
  pageSize: 10,
  presets: [
    { key: "last12m", label: "Last 12 months", years: 1 },
    { key: "last5y",  label: "Last 5 years",   years: 5 },
    { key: "all",     label: "All records",    years: null }
  ],
  periods: [
    { key: "northeast", label: "Northeast Monsoon", months: [11, 12, 1, 2, 3] },
    { key: "southwest", label: "Southwest Monsoon", months: [6, 7, 8, 9] },
    { key: "inter",     label: "Inter-monsoon",     months: [4, 5, 10] }
  ]
};
```

### Monsoon period definitions

These are simplified whole months so that each month belongs to exactly one period. They are not official MET Malaysia dates. The page shows this statement as helper text under the Period comparison.

| Period | Months | Pattern | Icon | Token |
|---|---|---|---|---|
| Northeast Monsoon | November to March | diagonal | wind | `--color-monsoon-northeast` |
| Southwest Monsoon | June to September | dots | cloud | `--color-monsoon-southwest` |
| Inter-monsoon | April, May, October | cross | sun | `--color-monsoon-inter` |

The Period comparison compares incidents **per month**, not raw totals, because the periods have different lengths. A calendar month counts once for each year in which at least one of its days is inside the selected range (a partial month at either end counts as one). If a period has no month in the range, its rate is shown as "Not in range".

### Assumptions pending approval

None of H-1 to H-8 has been approved by the user. They are implemented as proposed:

- **H-1:** the extended incident shape above.
- **H-2:** units are hours (h), metres (m) and hectares (ha). Dates are stored as `YYYY-MM-DD` and shown as `DD MMM YYYY`.
- **H-3:** record sources are placeholders (JPS, Bomba, MBSA), all marked "(mock)".
- **H-4:** 12 extra mock incidents dated 2015 to 2019-01 are added, all outside the risk window.
- **H-5:** the monsoon months in `HISTORY_RULES` above.
- **H-6:** default range 2019-06-08 to 2024-06-08, with presets Last 12 months, Last 5 years and All records.
- **H-7:** an incident has no coordinates, so each pin sits at its location's coordinates and shows the number of incidents for the current filters.
- **H-8:** the Monthly chart groups incidents by calendar month (January to December), summed over the selected range.

## Alerts page

> **Important:** the Active_Alert rule, priority order, flag types, storage and source label are **suggested assumptions (A-1 to A-10), not official JPS or MET Malaysia values.** The page adds no new thresholds and no new mock data.

- **Open it:** `alerts.html`, or for one location `alerts.html?location=loc-002`. If that location is not an Active_Alert, the page switches to the "All locations" view so it can be selected. An unknown id is ignored.
- **What it shows:** a severity overview (Active_Alert total, count per risk level, legend, last updated, source label), an Immediate_Attention_List of High alerts, a toolbar (View tabs, severity filter, flag filter, filter labels, Reset filters), a filterable Alert_List, a detail panel with the contributing factors and "Why this level", and a flagged-locations summary.
- **Files:** `alerts.html`, `css/alerts.css`, `js/alerts-utils.js` (pure logic), `js/flag-store.js` (flag persistence), `js/alerts.js` (controller). No existing file was changed. Risk comes from `calculateRiskLevel` in `js/map-utils.js`, so the counts are Low 4, Moderate 3, High 7, Unknown 2 (10 Active_Alerts).
- **Source label:** "Source: calculated from rainfall, river level and incident records (mock data)".

### Active_Alert rule

A location is an **Active_Alert** when its flood risk level is **Moderate or High**. Low and Unknown are not Active_Alerts. Partial data does not change this. Alert severity is the risk level itself. **Immediate attention** means High Active_Alerts. Order is: severity (High first), then river ratio (highest first, missing last), then rainfall (highest first, missing last), then name. The default view is "Active alerts"; "All locations" also lists Low and Unknown.

### Flags

A flag marks one location for **inspection** or **monitoring**. A location has at most one flag, and a flag can be set, changed or removed from the detail panel or any list row. Flags never affect the risk calculation.

- **Storage key:** `floodDashboard.flags` in `localStorage`, defined once as `FLAG_STORAGE_KEY` in `js/flag-store.js`. The value is an object keyed by location id, for example `{ "loc-002": { "type": "inspection" } }`.
- **On load:** invalid JSON is ignored, and entries with an unknown location id or a type other than `inspection` or `monitoring` are dropped.
- **Fallback:** if `localStorage` is unavailable or throws (for example some private-browsing modes), flags are kept in memory for the current page only, and the page shows "Flags will not be saved after you close this page". Flags behave the same either way, but are lost on reload.

### Script loading decision

`alerts.html` loads `map-utils.js`, `flag-store.js`, `alerts-utils.js` and `alerts.js`. It does **not** load `river-utils.js` or `rainfall-utils.js`.

The utils files declare some of the same top-level names (for example `formatTimestamp24h`, `getLastUpdated`, `buildHourlyChartData`). Each existing page loads only the files it needs, so the names never collide today. Loading all of them on one page would let the later script silently overwrite the earlier one. `getLastUpdated` differs between rainfall (rainfall timestamp) and river (river timestamp), so load order would change what "Last updated" shows.

So `alerts-utils.js` uses `map-utils.js` for risk, detail and formatting, and keeps two small private river helpers, `alertGetRiverRatio` and `alertGetWaterStatus`. They read the threshold values from `RISK_RULES` and `RIVER_RULES`, so no threshold is copied. Every top-level name in the new files is prefixed (`alert`, `flag`) so nothing can clash. Existing files are not renamed or restructured.

### Assumptions pending approval

None of A-1 to A-10 has been approved by the user. They are implemented as proposed:

- **A-1:** Active_Alert = risk level Moderate or High.
- **A-2:** alert severity = the risk level itself.
- **A-3:** immediate attention = High Active_Alerts.
- **A-4:** priority order = severity, river ratio, rainfall (missing last), then name.
- **A-5:** a triggering factor is any factor with 1 or more points, or history when it raised the level.
- **A-6:** a flag is `{ type: "inspection" | "monitoring" }`, at most one per location.
- **A-7:** flags are stored in `localStorage` under `floodDashboard.flags`, with an in-memory fallback.
- **A-8:** flags never affect the risk calculation.
- **A-9:** two views, "Active alerts" (default) and "All locations".
- **A-10:** the source label above.

## Accessibility notes

- Risk is shown with colour, icon and text label together, never colour alone.
- Risk colours meet WCAG AA contrast (4.5:1) against white. Minimum text size is 14 px.
- All controls are keyboard-operable with a visible focus ring (3 px outline). A "Skip to main content" link is on every page.
- Markers are focusable buttons (`role="button"`, `aria-label` with name and risk) and are selected with Enter or Space.
- The search box is an ARIA combobox with a listbox of suggestions, `aria-activedescendant`, and a polite live region that announces the number of suggestions.
- The detail panel is a polite live region. Icons are decorative (`aria-hidden`) and each has an adjacent text label.
- The map has a text alternative that states the number of locations at each risk level.
- Loading and error states are announced (`role="status"` and `role="alert"`), and the error has a keyboard-operable Retry button.
- The loading spinner stops animating when the user prefers reduced motion.
- The layout is desktop first (map and detail panel side by side from 1024 px) and stacks for tablet widths (768 px and up).

## Tests

Tests are dev only and are not loaded by any page. Install the dev dependencies once, then run:

```
npm install
npm test
```

`npm test` runs `vitest --run` (single run, no watch mode). The `tests/` folder currently has only `setup.test.js`, which checks that Vitest and fast-check run. The pure functions in `js/map-utils.js` are written so they can be imported in Node tests (`module.exports`), but no tests for them have been written yet.

## Assumptions and limits

- The risk thresholds, risk colours, icons, locations and mock data are **user-approved suggested assumptions and placeholders. They are not official JPS (Department of Irrigation and Drainage) or MET Malaysia values**, and location names and coordinates are not surveyed data.
- All five features are built: Flood Map, Rainfall, River, Flood History and Risk Alerts.
- The Risk Alerts page assumptions A-1 to A-10 (Active_Alert rule, priority order, flag types, storage key, views, source label) are suggested, not approved.
- The Flood History page assumptions H-1 to H-8 (extended incident fields, mock sources, extra older incidents, monsoon months, default range and presets) are suggested, not approved, and are not official values.
- The Rainfall page thresholds (Sudden_Increase rise of 10 mm/h) and series in `data/rainfall-series.js` are suggested assumptions, not official values.
- Map background tiles are the only thing that needs an internet connection.
- Map tiles are © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
