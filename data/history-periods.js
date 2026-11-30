// ASSUMPTION pending user approval: display styles for the three monsoon periods.
// Colour and pattern are CSS custom property names defined in css/tokens.css; no colour values here.
// Which months belong to each period lives in HISTORY_RULES (data/risk-rules.js), not here.
// Colour is always paired with a pattern, an icon and a text label.
const HISTORY_PERIOD_STYLES = {
  northeast: { colourToken: "--color-monsoon-northeast", patternToken: "--pattern-monsoon-northeast", icon: "wind",  label: "Northeast Monsoon" },
  southwest: { colourToken: "--color-monsoon-southwest", patternToken: "--pattern-monsoon-southwest", icon: "cloud", label: "Southwest Monsoon" },
  inter:     { colourToken: "--color-monsoon-inter",     patternToken: "--pattern-monsoon-inter",     icon: "sun",   label: "Inter-monsoon" }
};

// Lets Node tests require() this file. Ignored in the browser.
if (typeof module !== "undefined") {
  module.exports = HISTORY_PERIOD_STYLES;
}
