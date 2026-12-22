/* Classic guard, loaded before the module pages: an exception during startup
   must not leave a silently blank dashboard. Messages are shown as text only. */
(function () {
  function show(title, detail) {
    try {
      window.__codexbarErrors = (window.__codexbarErrors || []).concat(detail);
      if (document.getElementById("extension-error")) return;
      var box = document.createElement("div");
      box.id = "extension-error";
      box.className = "extension-error";
      var heading = document.createElement("strong");
      heading.textContent = title;
      var message = document.createElement("pre");
      message.textContent = detail;
      box.append(heading, message);
      (document.body || document.documentElement).append(box);
    } catch (_) {
      // Nothing more can be reported.
    }
  }

  window.addEventListener("error", function (event) {
    var message = event.error && event.error.stack ? event.error.stack : String(event.message || "Unknown error");
    show("Widget for CodexBar could not render this page", message);
  });

  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason;
    var message = reason && reason.stack ? reason.stack : String(reason || "Unknown rejection");
    show("Widget for CodexBar could not finish loading", message);
  });
})();
