// ASSUMPTION: confirm exact colour values, icon choice and wording with the user.
// Single source of truth for risk presentation. Colours live in css/tokens.css.
const RISK_LEVELS = {
  low:      { order: 1, colourToken: "--color-risk-low",      icon: "check-circle",   label: "Low" },
  moderate: { order: 2, colourToken: "--color-risk-moderate", icon: "alert-triangle", label: "Moderate" },
  high:     { order: 3, colourToken: "--color-risk-high",     icon: "alert-octagon",  label: "High" },
  // Neutral fallback for missing or invalid risk data (Requirement 6.6).
  unknown:  { order: 4, colourToken: "--color-risk-unknown",  icon: "help-circle",    label: "Unknown" }
};

// Lets Node tests require() this file. Ignored in the browser.
if (typeof module !== "undefined") module.exports = RISK_LEVELS;
