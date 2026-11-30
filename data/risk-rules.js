// User-approved SUGGESTED thresholds (assumptions, not official JPS or MET values).
// Change values here to change every calculated risk level. Do not hard-code them elsewhere.
const RISK_RULES = {
  rainfallMmPerHour: { moderateMin: 10, highAbove: 30 },   // <10 = 0, 10..30 inclusive = 1, >30 = 2
  riverRatio:        { moderateMin: 0.70, highAbove: 0.90 }, // <70% = 0, 70%..90% inclusive = 1, >90% = 2
  history:           { windowYears: 5, moderateMin: 2, highMin: 4 }, // 0-1 = 0, 2-3 = 1, >=4 = 2
  historyRaiseMinScore: 1,   // history can raise the level only when currentScore >= 1
  maxScore: 2
};

// User-approved rule for the rainfall page's Sudden_Increase detection (Requirement 6.5).
// A Sudden_Increase is an absolute rise of at least this many mm/h, hour over hour.
// Do not hard-code this value elsewhere.
const RAINFALL_RULES = {
  suddenIncreaseMinRiseMmPerHour: 10
};

// Suggested rules for the river page (assumptions, not official JPS values).
// alertMin and warningAbove equal RISK_RULES.riverRatio so those two numbers have one source;
// only dangerMin is added here. Do not hard-code these values elsewhere.
const RIVER_RULES = {
  statusRatio: {
    alertMin: RISK_RULES.riverRatio.moderateMin,    // below = normal
    warningAbove: RISK_RULES.riverRatio.highAbove,  // alertMin..warningAbove inclusive = alert
    dangerMin: 1.00                                 // above warningAbove and below this = warning; this or more = danger
  },
  trendSteadyBandM: 0.05   // change above +0.05 m = rising, below -0.05 m = receding
};

// Rules for the historical incident page (ASSUMPTION pending user approval).
// This is the only place the month-to-period mapping exists. Do not hard-code it elsewhere.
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

// Lets Node tests require() this file. Ignored in the browser.
if (typeof module !== "undefined") {
  module.exports = RISK_RULES;
  // Exposed as a non-enumerable property so RISK_RULES' own keys stay unchanged.
  Object.defineProperty(module.exports, "RAINFALL_RULES", { value: RAINFALL_RULES, enumerable: false });
  Object.defineProperty(module.exports, "RIVER_RULES", { value: RIVER_RULES, enumerable: false });
  Object.defineProperty(module.exports, "HISTORY_RULES", { value: HISTORY_RULES, enumerable: false });
}
