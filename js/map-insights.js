// Map page insights (Feature 1): data coverage, how risk is calculated.
// Uses the same calculation as the map markers (buildMarkerModels). No new thresholds:
// every number in the method section is read from RISK_RULES.
(function () {
  "use strict";

  function byId(id) { return document.getElementById(id); }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }

  // ---- Data coverage ----
  function coverageOf(model) {
    if (model.riskLevel === "unknown") return "none";
    return model.risk.partial ? "partial" : "full";
  }
  function missingText(model) {
    if (coverageOf(model) === "none") return "No rainfall or river level data";
    return model.risk.notes
      .map(function (note) { return note.replace(/:.*$/, "").replace(/\.$/, ""); })
      .join("; ");
  }
  function renderCoverage(models) {
    var list = byId("coverage-list");
    list.textContent = "";
    var groups = { full: [], partial: [], none: [] };
    models.forEach(function (m) { groups[coverageOf(m)].push(m); });
    var total = models.length;
    byId("coverage-summary").textContent =
      groups.full.length + " of " + plural(total, "location") + " have both rainfall and river readings and incident records.";
    [
      { key: "full", label: "Complete data", note: "Risk uses all three inputs." },
      { key: "partial", label: "Partial data", note: "Risk uses the inputs that are available." },
      { key: "none", label: "No usable readings", note: "Risk shown as Unknown." }
    ].forEach(function (g) {
      var members = groups[g.key];
      var item = el("li", "coverage__item coverage__item--" + g.key);
      var head = el("p", "coverage__head");
      head.appendChild(el("span", "coverage__label", g.label));
      head.appendChild(el("span", "coverage__count", plural(members.length, "location")));
      item.appendChild(head);
      item.appendChild(el("p", "coverage__note", g.note));
      if (g.key !== "full" && members.length > 0) {
        var names = el("ul", "coverage__names");
        members.forEach(function (m) {
          var li = el("li", "coverage__name");
          var btn = el("button", "coverage__link", m.name);
          btn.type = "button";
          btn.title = "Show " + m.name + " on the map";
          btn.addEventListener("click", function () {
            if (window.FloodMap && window.FloodMap.focusLocation) window.FloodMap.focusLocation(m.id);
            var map = byId("map-view");
            if (map && map.scrollIntoView) map.scrollIntoView({ behavior: "smooth", block: "center" });
          });
          li.appendChild(btn);
          li.appendChild(el("span", "coverage__reason", missingText(m)));
          names.appendChild(li);
        });
        item.appendChild(names);
      }
      list.appendChild(item);
    });
  }

  // ---- How risk is calculated ----
  function table(caption, headers, rows) {
    var t = el("table", "method__table");
    t.appendChild(el("caption", "method__caption", caption));
    var thead = el("thead");
    var hr = el("tr");
    headers.forEach(function (h) { var th = el("th", "", h); th.scope = "col"; hr.appendChild(th); });
    thead.appendChild(hr);
    t.appendChild(thead);
    var tbody = el("tbody");
    rows.forEach(function (r) {
      var tr = el("tr");
      r.forEach(function (cell, i) {
        var c = el(i === 0 ? "th" : "td", "", cell);
        if (i === 0) c.scope = "row";
        tr.appendChild(c);
      });
      tbody.appendChild(tr);
    });
    t.appendChild(tbody);
    return t;
  }
  function pct(v) { return Math.round(v * 100) + "%"; }
  function renderMethod(referenceIso) {
    var body = byId("method-body");
    body.textContent = "";
    var rain = RISK_RULES.rainfallMmPerHour;
    var river = RISK_RULES.riverRatio;
    var hist = RISK_RULES.history;
    body.appendChild(el("p", "method__intro",
      "Each location gets 0 to 2 points from three inputs. These thresholds are suggested values for this prototype, not official JPS or MET Malaysia values."));
    body.appendChild(table("Points per input", ["Input", "0 points (Low)", "1 point (Moderate)", "2 points (High)"], [
      ["Rainfall intensity (mm/h)", "Below " + rain.moderateMin, rain.moderateMin + " to " + rain.highAbove, "Above " + rain.highAbove],
      ["River level as % of danger level", "Below " + pct(river.moderateMin), pct(river.moderateMin) + " to " + pct(river.highAbove), "Above " + pct(river.highAbove)],
      ["Incidents in the last " + hist.windowYears + " years", "0 to " + (hist.moderateMin - 1),
        hist.moderateMin + " to " + (hist.highMin - 1), hist.highMin + " or more"]
    ]));
    var steps = el("ol", "method__steps");
    [
      "Current score is the higher of the rainfall points and the river points.",
      "If history earns 2 points and the current score is already " + RISK_RULES.historyRaiseMinScore +
        " or more, the score goes up by 1 (maximum " + RISK_RULES.maxScore + "). History cannot raise a score of 0.",
      "Final score: 0 = Low, 1 = Moderate, 2 = High.",
      "If rainfall or river level is missing, risk is calculated from the other one and marked as partial data. If both are missing, risk is Unknown."
    ].forEach(function (text) { steps.appendChild(el("li", "", text)); });
    body.appendChild(steps);
    if (referenceIso) {
      body.appendChild(el("p", "method__note",
        "The " + hist.windowYears + "-year history window ends on " + referenceIso.slice(0, 10) + ", the date of the latest reading."));
    }
  }

  function init() {
    if (typeof LOCATIONS === "undefined" || typeof READINGS === "undefined" || typeof INCIDENTS === "undefined") return;
    var referenceIso = getLatestReadingTimestamp(READINGS);
    var models = buildMarkerModels(LOCATIONS, READINGS, INCIDENTS, referenceIso);
    renderCoverage(models);
    renderMethod(referenceIso);
  }
  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();
})();
