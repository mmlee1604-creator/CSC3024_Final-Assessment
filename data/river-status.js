// Water-level status presentation for the river page. A separate scale from flood risk
// (Low/Moderate/High). Colours live in css/tokens.css. Thresholds live in RIVER_RULES.
const RIVER_STATUS_LEVELS = {
  normal:  { order: 1, colourToken: "--color-status-normal",  icon: "droplet",       label: "Normal",
             rule: "Below 70% of danger level" },
  alert:   { order: 2, colourToken: "--color-status-alert",   icon: "bell",          label: "Alert",
             rule: "70% to 90% of danger level" },
  warning: { order: 3, colourToken: "--color-status-warning", icon: "flag",          label: "Warning",
             rule: "Above 90% and below 100% of danger level" },
  danger:  { order: 4, colourToken: "--color-status-danger",  icon: "alert-diamond", label: "Danger",
             rule: "100% of danger level or more" },
  unknown: { order: 5, colourToken: "--color-risk-unknown",   icon: "help-circle",   label: "Unknown",
             rule: "No valid river reading" }
};

// Lets Node tests require() this file. Ignored in the browser.
if (typeof module !== "undefined") module.exports = RIVER_STATUS_LEVELS;
