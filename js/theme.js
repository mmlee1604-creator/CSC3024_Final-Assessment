/* Light / dark theme. Loaded in <head> so the saved theme is applied before first paint. */
(function () {
  var KEY = "flood-dashboard-theme";
  function saved() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function preferred() {
    var s = saved();
    if (s === "light" || s === "dark") return s;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function apply(theme) { document.documentElement.setAttribute("data-theme", theme); }
  apply(preferred());
  window.FloodTheme = {
    get: function () { return document.documentElement.getAttribute("data-theme") || "light"; },
    set: function (theme) {
      try { localStorage.setItem(KEY, theme); } catch (e) { /* storage blocked: theme lasts for this page only */ }
      apply(theme);
      document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: theme } }));
    }
  };
})();
