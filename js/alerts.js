// Alerts page controller (Feature 5). DOM wiring only: all decisions come from
// alerts-utils.js (pure logic) and map-utils.js (risk calculation). Flag reads come from
// flag-store.js. Task 4.3 builds the page; task 4.4 adds the flag controls and summary.
//
// Hooks left for task 4.4:
//   - state.flags is loaded by loadFlags() and passed into rebuildRows(), so row.flag is set.
//   - renderFlagStatus(row) is the one place that draws a Location's flag in rows, the
//     Immediate_Attention_List and the Detail_Panel. Replace its body to add the controls.
//   - rebuildRows() + renderAll() re-derive and redraw everything after a flag change.
//   - renderFlaggedSummary() is an empty stub, called from renderAll().
//   - announce(text) writes to the live region.
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var SEVERITY_LABELS = { all: "All levels", high: "High", moderate: "Moderate", low: "Low", unknown: "Unknown" };
  var FLAG_FILTER_LABELS = {
    all: "All",
    flagged: "Flagged",
    inspection: "Inspection",
    monitoring: "Monitoring",
    notFlagged: "Not flagged"
  };

  // 24x24 stroke icons, matching RISK_LEVELS and RIVER_STATUS_LEVELS icon keys.
  var ICON_PATHS = {
    "check-circle": ["M22 11.1V12a10 10 0 1 1-5.9-9.1", "M22 4 12 14l-3-3"],
    "alert-triangle": ["M12 3 2 21h20L12 3z", "M12 10v5", "M12 18v.5"],
    "alert-octagon": ["M8 2h8l6 6v8l-6 6H8l-6-6V8l6-6z", "M12 8v5", "M12 16.5v.5"],
    "help-circle": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17v.5"],
    "droplet": ["M12 2.7s6 6.3 6 10.8a6 6 0 0 1-12 0C6 9 12 2.7 12 2.7z"],
    "bell": ["M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9", "M13.7 21a2 2 0 0 1-3.4 0"],
    "flag": ["M4 22V4", "M4 4h13l-2 4 2 4H4"],
    "alert-diamond": ["M12 2l10 10-10 10L2 12 12 2z", "M12 8v5", "M12 16v.5"]
  };

  var state = {
    phase: "loading",
    view: "active",
    severityFilter: "all",
    flagFilter: "all",
    selectedId: null,
    flags: {}
  };
  var allRows = [];
  var shownRows = [];
  var liveTimer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  // ---- Small DOM helpers ----

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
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

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  // Risk badge: icon + text label (+ optional count). Colour comes from data-level in CSS.
  function createRiskBadge(levelKey, labelText, count) {
    var level = RISK_LEVELS[levelKey] || RISK_LEVELS.unknown;
    var badge = el("span", "alerts-badge");
    badge.setAttribute("data-level", RISK_LEVELS[levelKey] ? levelKey : "unknown");
    badge.appendChild(createIcon(level.icon, "alerts-badge__icon"));
    badge.appendChild(el("span", "alerts-badge__label", labelText || level.label));
    if (count !== undefined) badge.appendChild(el("span", "alerts-badge__count", String(count)));
    return badge;
  }

  // Water-level status badge (separate scale, labelled "Water-level status" by the caller).
  function createStatusBadge(statusKey) {
    var status = RIVER_STATUS_LEVELS[statusKey] || RIVER_STATUS_LEVELS.unknown;
    var badge = el("span", "alerts-status alerts-status--" + (RIVER_STATUS_LEVELS[statusKey] ? statusKey : "unknown"));
    badge.appendChild(createIcon(status.icon, "alerts-status__icon"));
    badge.appendChild(el("span", "", status.label));
    return badge;
  }

  // ---- Formatting ----

  function formatTime(iso) {
    var t = formatTimestamp24h(iso);
    return t === NO_DATA_TEXT || t === ALERT_NO_DATA_TEXT ? null : t + " MYT";
  }

  // "8 Jun 2024, 14:30 MYT", read from the ISO string so the viewer's time zone is irrelevant.
  function formatLatest(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || "");
    if (!m) return null;
    return parseInt(m[3], 10) + " " + MONTHS[parseInt(m[2], 10) - 1] + " " + m[1] + ", " + m[4] + ":" + m[5] + " MYT";
  }

  // "2023-11-04" -> "04 Nov 2023"
  function formatIncidentDate(text) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || "");
    return m ? m[3] + " " + MONTHS[parseInt(m[2], 10) - 1] + " " + m[1] : ALERT_NO_DATA_TEXT;
  }

  // ---- Live region ----

  // Clears first so repeating the same text is still announced.
  function announce(text) {
    var live = byId("alerts-live");
    if (!live) return;
    live.textContent = "";
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = setTimeout(function () {
      live.textContent = text;
    }, 50);
  }

  // ---- Page phases ----

  function showPhase(phase) {
    state.phase = phase;
    byId("alerts-loading").hidden = phase !== "loading";
    byId("alerts-error").hidden = phase !== "error";
    byId("alerts-content").hidden = phase !== "ready";
  }

  function showError(message) {
    byId("alerts-error-text").textContent = message;
    showPhase("error");
    announce(message);
  }

  // Names of anything this page needs that is not defined.
  function findMissingDependencies() {
    var missing = [];
    if (typeof alertCheckRequiredGlobals !== "function") {
      missing.push("js/alerts-utils.js");
    } else {
      missing = alertCheckRequiredGlobals();
    }
    if (typeof calculateRiskLevel !== "function") missing.push("js/map-utils.js");
    if (typeof RIVER_STATUS_LEVELS === "undefined") missing.push("RIVER_STATUS_LEVELS");
    return missing;
  }

  // ---- Data ----

  function loadFlags() {
    try {
      if (typeof flagGetAll === "function") return flagGetAll();
    } catch (e) {
      // fall through to no flags
    }
    return {};
  }

  // Derives all 16 rows. Called again by task 4.4 after a flag changes.
  function rebuildRows() {
    allRows = alertComputeAllRows(LOCATIONS, READINGS, INCIDENTS, ALERT_REFERENCE_DATE, state.flags);
  }

  function findRow(id) {
    for (var i = 0; i < allRows.length; i++) {
      if (allRows[i].id === id) return allRows[i];
    }
    return null;
  }

  function computeShownRows() {
    return alertSortForView(alertApplyFilters(allRows, state), state.view);
  }

  // ---- Flag display (task 4.4 replaces the body to add controls) ----

  function renderFlagStatus(row) {
    var wrap = el("span", "alerts-flag");
    if (alertIsFlagged(row.flag)) {
      var chip = el("span", "alerts-flag__chip alerts-flag__chip--" + row.flag.type);
      chip.appendChild(createIcon("flag", "alerts-flag__icon"));
      chip.appendChild(el("span", "", "Flagged: " + row.flag.type.charAt(0).toUpperCase() + row.flag.type.slice(1)));
      wrap.appendChild(chip);
    } else if (alertNeedsFlagIndicator(row)) {
      var missing = el("span", "alerts-flag__missing");
      missing.appendChild(createIcon("alert-triangle", "alerts-flag__icon"));
      missing.appendChild(el("span", "", "Not flagged"));
      wrap.appendChild(missing);
    } else {
      wrap.appendChild(el("span", "alerts-detail__factor-meta", "Not flagged"));
    }
    return wrap;
  }

  function flagTypeText(type) {
    return type.charAt(0).toUpperCase() + type.slice(1);
  }

  function createFlagButton(label, action, row, context, extraClass) {
    var btn = el("button", "alerts-flag__btn" + (extraClass ? " " + extraClass : ""), label);
    btn.type = "button";
    btn.setAttribute("data-flag-action", action);
    btn.setAttribute("data-flag-id", row.id);
    btn.setAttribute("data-flag-context", context);
    btn.setAttribute("aria-label", label + ": " + row.name);
    return btn;
  }

  // Flag state plus the actions for one Location. context is "row" or "detail".
  // Unflagged: "Flag for inspection" and "Flag for monitoring".
  // Flagged: state chip, "Change flag to <other type>" and "Remove flag" (Requirements 7.1, 7.4).
  function renderFlagControl(row, context) {
    var wrap = el("div", "alerts-flag-control");
    wrap.appendChild(renderFlagStatus(row));
    var actions = el("span", "alerts-flag__controls");
    if (alertIsFlagged(row.flag)) {
      var other = row.flag.type === "inspection" ? "monitoring" : "inspection";
      actions.appendChild(createFlagButton("Change flag to " + flagTypeText(other), "change", row, context));
      actions.appendChild(createFlagButton("Remove flag", "remove", row, context, "alerts-flag__btn--remove"));
    } else {
      actions.appendChild(createFlagButton("Flag for inspection", "set-inspection", row, context));
      actions.appendChild(createFlagButton("Flag for monitoring", "set-monitoring", row, context));
    }
    wrap.appendChild(actions);
    return wrap;
  }

  // ---- Flagged summary ----

  function renderFlaggedSummary() {
    var summary = alertSummariseFlags(state.flags, allRows);
    byId("alerts-flagged-inspection").textContent = String(summary.inspectionCount);
    byId("alerts-flagged-monitoring").textContent = String(summary.monitoringCount);

    var list = byId("alerts-flagged-list");
    var empty = byId("alerts-flagged-empty");
    var flagged = alertBuildFlaggedList(state.flags, allRows);
    clear(list);
    list.hidden = flagged.length === 0;
    empty.hidden = flagged.length !== 0;
    flagged.forEach(function (row) {
      var li = el("li");
      var btn = el("button", "alerts-flagged__item");
      btn.type = "button";
      btn.setAttribute("data-location-id", row.id);
      btn.appendChild(el("span", "alerts-flagged__name", row.name));
      btn.appendChild(createRiskBadge(row.riskLevel, row.displayLabel));
      btn.appendChild(renderFlagStatus(row));
      li.appendChild(btn);
      list.appendChild(li);
    });

    byId("alerts-storage-notice").hidden = flagStorageWorks();
  }

  function flagStorageWorks() {
    try {
      return typeof flagIsAvailable === "function" ? flagIsAvailable() : false;
    } catch (e) {
      return false;
    }
  }

  // ---- Flag actions ----

  var FLAG_MESSAGE_MS = 6000; // Requirement 7.3: visible for at least 4 seconds
  var messageTimer = null;

  // Visible confirmation (also announced through the live region by the caller).
  function showFlagMessage(text) {
    var box = byId("alerts-flag-message");
    if (!box) {
      box = el("p", "alerts-notice alerts-notice--confirm alerts-toast");
      box.id = "alerts-flag-message";
      box.setAttribute("aria-hidden", "true");
      document.body.appendChild(box);
    }
    box.textContent = text;
    box.hidden = false;
    if (messageTimer) clearTimeout(messageTimer);
    messageTimer = setTimeout(function () {
      box.hidden = true;
    }, FLAG_MESSAGE_MS);
  }

  // Puts focus back on the matching control after the re-render, or on the Alert_List
  // container when that control is no longer displayed (Requirements 10.11, 10.12).
  function restoreFlagFocus(id, context, kind) {
    var preferred = kind === "removed" ? "set-inspection" : "change";
    var base = '[data-flag-id="' + id + '"][data-flag-context="' + context + '"]';
    var target = document.querySelector(base + '[data-flag-action="' + preferred + '"]') ||
      document.querySelector(base);
    if (!target) target = byId("alerts-list");
    if (target) target.focus();
  }

  function applyFlagAction(id, action, context) {
    var row = findRow(id);
    if (!row) return;
    var kind;
    var type;
    var flags;
    try {
      if (action === "remove") {
        kind = "removed";
        flags = flagRemove(id);
      } else {
        type = action === "change"
          ? (alertIsFlagged(row.flag) && row.flag.type === "inspection" ? "monitoring" : "inspection")
          : action.replace("set-", "");
        kind = action === "change" ? "changed" : "set";
        flags = flagSet(id, type);
      }
    } catch (e) {
      var failure = "Flag could not be saved for " + row.name;
      showFlagMessage(failure);
      announce(failure);
      return;
    }
    state.flags = flags;
    rebuildRows(); // risk results are recomputed unchanged; only row.flag differs
    renderAll();
    var message = alertFormatFlagMessage(kind, row.name, type);
    showFlagMessage(message);
    announce(message);
    restoreFlagFocus(id, context, kind);
  }

  function handleFlagClick(event) {
    var btn = event.target.closest ? event.target.closest("[data-flag-action]") : null;
    if (!btn) return;
    applyFlagAction(btn.getAttribute("data-flag-id"), btn.getAttribute("data-flag-action"),
      btn.getAttribute("data-flag-context"));
  }

  // ---- Overview, legend, meta ----

  function renderMeta() {
    var latest = getLatestReadingTimestamp(READINGS);
    var text = latest ? formatLatest(latest) : null;
    byId("alerts-updated").textContent = "Last updated: " + (text || "no data");
  }

  function renderOverview() {
    var counts = alertSummariseCounts(allRows);
    byId("alerts-overview-total").textContent = String(counts.activeAlertCount);
    byId("alerts-overview-note").textContent =
      counts.activeAlertCount === 0 ? "No active alerts" : "Locations with Moderate or High flood risk";
    var badges = byId("alerts-overview-badges");
    clear(badges);
    ["high", "moderate", "low", "unknown"].forEach(function (key) {
      badges.appendChild(createRiskBadge(key, RISK_LEVELS[key].label, counts[key]));
    });
  }

  function renderLegend() {
    var list = byId("alerts-legend-list");
    clear(list);
    alertBuildLegendText(RISK_RULES, RISK_LEVELS).forEach(function (entry) {
      var item = el("li", "alerts-legend__item");
      item.appendChild(createRiskBadge(entry.key, entry.label));
      var rule = entry.text.indexOf(": ") !== -1 ? entry.text.slice(entry.text.indexOf(": ") + 2) : entry.text;
      item.appendChild(el("span", "alerts-legend__rule", rule));
      list.appendChild(item);
    });
  }

  // ---- Immediate_Attention_List ----

  function renderAttention() {
    var list = byId("alerts-attention-list");
    var empty = byId("alerts-attention-empty");
    var items = alertGetImmediateAttention(allRows);
    clear(list);
    list.hidden = items.length === 0;
    empty.hidden = items.length !== 0;
    items.forEach(function (row) {
      var li = el("li");
      var btn = el("button", "alerts-attention__item");
      btn.type = "button";
      btn.setAttribute("data-location-id", row.id);
      btn.setAttribute("data-level", row.riskLevel);
      btn.appendChild(el("span", "alerts-attention__name", row.name));
      btn.appendChild(el("span", "alerts-attention__area", row.area));
      btn.appendChild(createRiskBadge(row.riskLevel, row.displayLabel));
      btn.appendChild(el("span", "alerts-attention__factor", row.triggeringFactorTexts.join("; ") || "No triggering factor"));
      btn.appendChild(renderFlagStatus(row));
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  // ---- Alert_List ----

  function createReadingCell(text, iso, valid) {
    var td = el("td", "alerts-table__num");
    td.appendChild(el("span", "", text));
    var time = valid ? formatTime(iso) : null;
    if (time) {
      td.appendChild(document.createElement("br"));
      td.appendChild(el("span", "alerts-table__area", time));
    }
    return td;
  }

  function createRow(row) {
    var tr = el("tr", "alerts-table__row");
    tr.setAttribute("data-location-id", row.id);
    tr.setAttribute("data-level", row.riskLevel);
    tr.setAttribute("tabindex", "0");

    var nameCell = el("td");
    nameCell.appendChild(el("span", "alerts-table__name", row.name));
    nameCell.appendChild(document.createElement("br"));
    nameCell.appendChild(el("span", "alerts-table__area", row.area));
    tr.appendChild(nameCell);

    var riskCell = el("td");
    riskCell.appendChild(createRiskBadge(row.riskLevel, row.displayLabel));
    row.notes.forEach(function (note) {
      riskCell.appendChild(document.createElement("br"));
      riskCell.appendChild(el("span", "alerts-table__area", note));
    });
    tr.appendChild(riskCell);

    tr.appendChild(createReadingCell(row.rainfallText, row.rainfallTimestamp, row.rainfallValue !== null));
    tr.appendChild(createReadingCell(row.riverText, row.riverTimestamp, row.riverValue !== null));
    tr.appendChild(el("td", "alerts-table__num", row.riverRatioText));
    tr.appendChild(el("td", "alerts-table__factor", row.triggeringFactorTexts.join("; ") || "None"));

    var flagCell = el("td");
    flagCell.appendChild(renderFlagControl(row, "row"));
    tr.appendChild(flagCell);
    return tr;
  }

  function renderList() {
    shownRows = computeShownRows();
    var body = byId("alerts-rows");
    clear(body);
    shownRows.forEach(function (row) {
      body.appendChild(createRow(row));
    });
    var isEmpty = shownRows.length === 0;
    byId("alerts-list").hidden = isEmpty;
    byId("alerts-list-empty").hidden = !isEmpty;
    byId("alerts-count").textContent = "Showing " + shownRows.length + " of " + allRows.length + " locations";
  }

  // ---- Toolbar ----

  function renderTabs() {
    ["active", "all"].forEach(function (view) {
      var tab = byId("tab-" + view);
      var selected = state.view === view;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
    });
  }

  function renderFilterControls() {
    var severity = byId("alerts-severity-filter");
    var lowOnly = state.view === "active";
    Array.prototype.forEach.call(severity.options, function (option) {
      option.disabled = lowOnly && (option.value === "low" || option.value === "unknown");
    });
    severity.value = state.severityFilter;
    byId("alerts-flag-filter").value = state.flagFilter;
  }

  function renderChips() {
    var chips = byId("alerts-chips");
    clear(chips);
    if (state.severityFilter !== "all") {
      chips.appendChild(createChip("severity", "Severity: " + SEVERITY_LABELS[state.severityFilter]));
    }
    if (state.flagFilter !== "all") {
      chips.appendChild(createChip("flag", "Flag: " + FLAG_FILTER_LABELS[state.flagFilter]));
    }
  }

  function createChip(filterName, text) {
    var li = el("li");
    var btn = el("button", "alerts-chip");
    btn.type = "button";
    btn.setAttribute("data-filter", filterName);
    btn.setAttribute("aria-label", "Remove filter " + text);
    btn.appendChild(el("span", "", text));
    btn.appendChild(el("span", "alerts-chip__remove", "\u00d7"));
    btn.firstChild.nextSibling.setAttribute("aria-hidden", "true");
    li.appendChild(btn);
    return li;
  }

  // Shows or hides the notice that a filter was reset (created on first use).
  function showFilterNotice(text) {
    var notice = byId("alerts-filter-notice");
    if (!notice) {
      notice = el("p", "alerts-notice");
      notice.id = "alerts-filter-notice";
      var anchor = byId("alerts-list");
      anchor.parentNode.insertBefore(notice, anchor);
    }
    notice.textContent = text || "";
    notice.hidden = !text;
  }

  // ---- Selection and Detail_Panel ----

  function appendLabelled(parent, label, value) {
    var p = el("p", "alerts-detail__factor-meta");
    p.appendChild(el("strong", "", label + ": "));
    p.appendChild(document.createTextNode(value));
    parent.appendChild(p);
  }

  function createFactor(title, isTriggering) {
    var box = el("section", "alerts-detail__factor" + (isTriggering ? " alerts-detail__factor--trigger" : ""));
    box.appendChild(el("h4", "alerts-detail__factor-title", title));
    if (isTriggering) box.appendChild(el("span", "alerts-detail__trigger-mark", "Triggering factor"));
    return box;
  }

  function buildDetail(row) {
    var model = alertBuildDetailModel(
      findLocation(row.id), READINGS[row.id], INCIDENTS[row.id], ALERT_REFERENCE_DATE, row.flag
    );
    var root = document.createDocumentFragment();

    var header = el("div", "alerts-detail__header");
    header.appendChild(el("h3", "alerts-detail__name", model.name));
    header.appendChild(el("p", "alerts-detail__subtitle", model.area));
    var badges = el("div", "alerts-detail__badges");
    badges.appendChild(createRiskBadge(model.riskLevel, row.displayLabel));
    header.appendChild(badges);
    header.appendChild(renderFlagControl(row, "detail"));
    var notes = row.riskLevel === "unknown" ? row.notes : model.notes;
    notes.forEach(function (note) {
      header.appendChild(el("p", "alerts-detail__factor-meta", note));
    });
    root.appendChild(header);

    // Rainfall
    var rain = createFactor("Rainfall", model.rainfall.isTriggering);
    rain.appendChild(el("p", "alerts-detail__factor-value", model.rainfall.valueText));
    if (!model.rainfall.missing) {
      appendLabelled(rain, "Reading time", model.rainfall.timestamp ? model.rainfall.timestamp + " MYT" : ALERT_NO_DATA_TEXT);
      appendLabelled(rain, "Rainfall level", model.rainfall.levelLabel);
    }
    appendLabelled(rain, "Points", String(model.rainfall.points));
    root.appendChild(rain);

    // River
    var river = createFactor("River level", model.river.isTriggering);
    river.appendChild(el("p", "alerts-detail__factor-value", model.river.valueText));
    if (!model.river.missing) {
      appendLabelled(river, "Reading time", model.river.timestamp ? model.river.timestamp + " MYT" : ALERT_NO_DATA_TEXT);
      appendLabelled(river, "Danger level", model.river.dangerLevelText);
      appendLabelled(river, "Of danger level", model.river.ratioText);
    }
    appendLabelled(river, "Points", String(model.river.points));
    var statusLine = el("p", "alerts-detail__factor-meta");
    statusLine.appendChild(el("strong", "", "Water-level status: "));
    statusLine.appendChild(createStatusBadge(model.river.waterStatus));
    river.appendChild(statusLine);
    root.appendChild(river);

    // History
    var history = createFactor("Flood history (5 years to 08 Jun 2024)", model.history.isTriggering);
    history.appendChild(el("p", "alerts-detail__factor-value",
      model.history.missing ? model.history.countText : model.history.count + (model.history.count === 1 ? " incident" : " incidents")));
    appendLabelled(history, "Points", String(model.history.points));
    var incidentList = model.history.incidents.filter(function (inc) {
      return inc && typeof inc.date === "string" && inc.date >= "2019-06-08" && inc.date <= ALERT_REFERENCE_DATE;
    });
    if (!model.history.missing && incidentList.length > 0) {
      var ul = el("ul", "alerts-detail__incidents");
      incidentList.forEach(function (inc) {
        ul.appendChild(el("li", "", formatIncidentDate(inc.date) + ": " + (inc.note || "")));
      });
      history.appendChild(ul);
    } else {
      history.appendChild(el("p", "alerts-detail__factor-meta",
        model.history.missing ? model.history.emptyText : "No recorded flood incidents"));
    }
    root.appendChild(history);

    // Why this level
    var why = el("section", "alerts-detail__why");
    why.appendChild(el("h4", "alerts-detail__factor-title", "Why this level"));
    var expl = model.explanation;
    var whyList = el("ul", "alerts-detail__incidents");
    expl.rows.forEach(function (r) {
      whyList.appendChild(el("li", "", r.label + ": " + r.valueText + " (points: " + r.points + ")"));
    });
    whyList.appendChild(el("li", "", "History raised level: " + (expl.historyRaised ? "Yes" : "No")));
    why.appendChild(whyList);
    why.appendChild(el("p", "alerts-detail__factor-meta", expl.summaryText));
    expl.notes.forEach(function (note) {
      why.appendChild(el("p", "alerts-detail__factor-meta", note));
    });
    root.appendChild(why);

    // Links
    var links = el("ul", "alerts-detail__links");
    [["Rainfall", model.links.rainfall], ["River", model.links.river],
     ["History", model.links.history], ["Flood Map", model.links.map]].forEach(function (pair) {
      var li = el("li");
      var a = el("a", "alerts-detail__link", pair[0]);
      a.href = pair[1];
      li.appendChild(a);
      links.appendChild(li);
    });
    root.appendChild(links);
    return root;
  }

  function findLocation(id) {
    for (var i = 0; i < LOCATIONS.length; i++) {
      if (LOCATIONS[i].id === id) return LOCATIONS[i];
    }
    return null;
  }

  function renderDetail() {
    var body = byId("alerts-detail-body");
    var empty = byId("alerts-detail-empty");
    var row = state.selectedId ? findRow(state.selectedId) : null;
    clear(body);
    if (!row) {
      empty.textContent = alertBuildEmptyDetailModel().promptText;
      empty.hidden = false;
      body.hidden = true;
      return;
    }
    empty.hidden = true;
    body.hidden = false;
    body.appendChild(buildDetail(row));
    updateSelectedNotice();
  }

  // Requirement 4.8: the Detail_Panel notice appears only while the selection is outside the list.
  function updateSelectedNotice() {
    var notice = byId("alerts-selected-note");
    var inList = shownRows.some(function (row) { return row.id === state.selectedId; });
    notice.hidden = !state.selectedId || inList;
  }

  // Moves the selected marks without rebuilding rows, so focus stays on the activated control.
  function updateSelectionMarks() {
    var nodes = document.querySelectorAll("#alerts-rows [data-location-id], #alerts-attention-list [data-location-id], #alerts-flagged-list [data-location-id]");
    Array.prototype.forEach.call(nodes, function (node) {
      var selected = node.getAttribute("data-location-id") === state.selectedId;
      if (node.tagName === "TR") {
        node.setAttribute("aria-selected", selected ? "true" : "false");
      } else if (selected) {
        node.setAttribute("aria-current", "true");
      } else {
        node.removeAttribute("aria-current");
      }
    });
  }

  function selectLocation(id, shouldAnnounce) {
    var row = findRow(id);
    if (!row) return;
    state.selectedId = id;
    updateSelectionMarks();
    renderDetail();
    if (shouldAnnounce) {
      announce(row.name + " selected. " + row.displayLabel + " flood risk.");
    }
  }

  // ---- Full render ----

  function renderListArea() {
    renderTabs();
    renderFilterControls();
    renderChips();
    renderList();
    updateSelectionMarks();
    updateSelectedNotice();
  }

  function renderAll() {
    renderMeta();
    renderOverview();
    renderLegend();
    renderAttention();
    renderListArea();
    renderFlaggedSummary();
    renderDetail();
    updateSelectionMarks();
  }

  // ---- Events ----

  function countMessage() {
    return "Showing " + shownRows.length + " of " + allRows.length + " locations";
  }

  // Re-renders the list after a View or filter change, then announces the new count.
  function afterListChange(extraText) {
    renderListArea();
    var text = countMessage();
    announce(extraText ? extraText + " " + text : text);
  }

  function setView(view) {
    if (view === state.view) return;
    var wasFilter = state.severityFilter;
    state.view = view;
    var next = alertClearSeverityIfIncompatible(state);
    state.severityFilter = next.severityFilter;
    var notice = "";
    if (wasFilter !== state.severityFilter) {
      notice = "The severity filter was reset to All levels because Low and Unknown are only in All locations.";
    }
    showFilterNotice(notice);
    afterListChange(notice);
  }

  function resetFilters() {
    var next = alertResetState(state);
    state.view = next.view;
    state.severityFilter = next.severityFilter;
    state.flagFilter = next.flagFilter;
    showFilterNotice("");
    afterListChange("Filters reset.");
  }

  // Activation by click, Enter or Space on a row or list button.
  function activationTarget(event) {
    var node = event.target;
    if (node.closest && node.closest("[data-flag-action]")) return null;
    var holder = node.closest ? node.closest("[data-location-id]") : null;
    return holder ? holder.getAttribute("data-location-id") : null;
  }

  function wireSelection(containerId, isRowContainer) {
    var container = byId(containerId);
    container.addEventListener("click", function (event) {
      var id = activationTarget(event);
      if (id) selectLocation(id, true);
    });
    if (isRowContainer) {
      // Rows are not native buttons, so Enter and Space are handled here.
      container.addEventListener("keydown", function (event) {
        if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
        if (event.target.tagName !== "TR") return;
        event.preventDefault();
        var id = event.target.getAttribute("data-location-id");
        if (id) selectLocation(id, true);
      });
    }
  }

  function wireEvents() {
    var tabs = byId("alerts-view-tabs");
    tabs.addEventListener("click", function (event) {
      var tab = event.target.closest ? event.target.closest("[data-view]") : null;
      if (tab) setView(tab.getAttribute("data-view"));
    });
    tabs.addEventListener("keydown", function (event) {
      var order = ["active", "all"];
      var index = order.indexOf(state.view);
      var target = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") target = order[(index + 1) % order.length];
      else if (event.key === "ArrowLeft" || event.key === "ArrowUp") target = order[(index + order.length - 1) % order.length];
      else if (event.key === "Home") target = order[0];
      else if (event.key === "End") target = order[order.length - 1];
      if (!target) return;
      event.preventDefault();
      setView(target);
      byId("tab-" + target).focus();
    });

    byId("alerts-severity-filter").addEventListener("change", function (event) {
      state.severityFilter = event.target.value;
      showFilterNotice("");
      afterListChange();
    });
    byId("alerts-flag-filter").addEventListener("change", function (event) {
      state.flagFilter = event.target.value;
      showFilterNotice("");
      afterListChange();
    });

    byId("alerts-chips").addEventListener("click", function (event) {
      var chip = event.target.closest ? event.target.closest("[data-filter]") : null;
      if (!chip) return;
      var which = chip.getAttribute("data-filter");
      if (which === "severity") state.severityFilter = "all";
      else state.flagFilter = "all";
      showFilterNotice("");
      afterListChange();
      // The chip is gone, so focus its filter control instead of losing focus.
      byId(which === "severity" ? "alerts-severity-filter" : "alerts-flag-filter").focus();
    });

    byId("alerts-reset").addEventListener("click", resetFilters);
    byId("alerts-list-empty-reset").addEventListener("click", function () {
      resetFilters();
      // The empty-state button is hidden now; keep focus on a Reset control.
      byId("alerts-reset").focus();
    });

    byId("alerts-rows").addEventListener("click", handleFlagClick);
    byId("alerts-detail-body").addEventListener("click", handleFlagClick);

    wireSelection("alerts-rows", true);
    wireSelection("alerts-attention-list", false);
    wireSelection("alerts-flagged-list", false);

    byId("alerts-retry").addEventListener("click", function () {
      start();
    });
  }

  // ---- Start ----

  function readQueryLocation() {
    try {
      return new URLSearchParams(window.location.search).get("location");
    } catch (e) {
      return null;
    }
  }

  function build() {
    var missing = findMissingDependencies();
    if (missing.length > 0) {
      showError("Alert data could not be loaded. Missing: " + missing.join(", "));
      return false;
    }
    try {
      state.flags = loadFlags();
      rebuildRows();
      state.view = "active";
      state.severityFilter = "all";
      state.flagFilter = "all";
      state.selectedId = alertResolveLocationFromQuery(readQueryLocation(), allRows, state);
      showFilterNotice("");
      renderAll();
      showPhase("ready");
      return true;
    } catch (e) {
      showError("Alert data could not be loaded. " + (e && e.message ? e.message : ""));
      return false;
    }
  }

  // Shows the loading state, then builds on the next tick so the state is painted first.
  function start() {
    showPhase("loading");
    setTimeout(build, 30);
  }

  var wired = false;
  function init() {
    if (!wired) {
      wired = true;
      try {
        // Requirement 4.8: the "not in current list" notice belongs in the Detail_Panel.
        var detailBody = byId("alerts-detail-body");
        detailBody.parentNode.insertBefore(byId("alerts-selected-note"), detailBody);
        wireEvents();
      } catch (e) {
        showError("The page could not start. " + (e && e.message ? e.message : ""));
        return;
      }
    }
    start();
  }

  // Exposed for task 4.4.
  window.AlertsPage = {
    state: state,
    rebuildRows: rebuildRows,
    renderAll: renderAll,
    selectLocation: selectLocation,
    announce: announce,
    findRow: findRow
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
