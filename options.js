import { normalizeEndpoint } from "./lib/api.js";

const els = {
  form: document.getElementById("settings-form"),
  baseUrl: document.getElementById("base-url"),
  token: document.getElementById("token"),
  refreshMinutes: document.getElementById("refresh-minutes"),
  save: document.getElementById("save"),
  test: document.getElementById("test"),
  clearToken: document.getElementById("clear-token"),
  clearCache: document.getElementById("clear-cache"),
  disconnect: document.getElementById("disconnect"),
  status: document.getElementById("status"),
  tokenHint: document.getElementById("token-hint"),
  permissionNote: document.getElementById("permission-note"),
  serverLink: document.getElementById("server-link"),
  openDashboard: document.getElementById("open-dashboard"),
  preview: document.getElementById("preview")
};

let current = null;

function setStatus(text, kind = "") {
  els.status.textContent = text;
  els.status.className = `status-line ${kind}`.trim();
}

function send(message) {
  return browser.runtime.sendMessage(message).catch(error => ({ error: String(error) }));
}

function fill(state) {
  current = state;
  els.baseUrl.value = state.baseUrl || "";
  els.refreshMinutes.value = String(state.refreshMinutes || 5);
  els.token.value = "";
  els.token.placeholder = state.hasToken
    ? "Token saved — leave blank to keep it"
    : "Paste the CODEXBAR_DASHBOARD_TOKEN value";
  els.tokenHint.textContent = state.hasToken
    ? "A token is saved in this browser profile. It is never synced and never shown again."
    : "Stored in this browser profile only, never synced.";
  els.clearToken.disabled = !state.hasToken;
  if (state.webUrl) {
    els.serverLink.hidden = false;
    els.serverLink.href = state.webUrl;
    els.serverLink.textContent = `Open ${state.webUrl}`;
  } else {
    els.serverLink.hidden = true;
  }
  if (state.configured) {
    const count = state.snapshot?.providers?.length;
    setStatus(
      count ? `Connected — ${count} providers in the cached snapshot.` : "Configured. No snapshot cached yet.",
      "ok"
    );
  } else {
    setStatus("Not connected yet.");
  }
}

/**
 * Must be called synchronously from a user gesture. Firefox drops the gesture
 * across an await, so never check permissions first.
 */
async function requestAccess(originPattern) {
  try {
    return await browser.permissions.request({ origins: [originPattern] });
  } catch {
    return false;
  }
}

async function load() {
  const state = await send({ type: "get-state" });
  if (!state || state.snapshot === undefined) {
    setStatus("The extension background page did not answer. Reload the extension.", "error");
    return;
  }
  fill(state);
}

els.form.addEventListener("submit", async event => {
  event.preventDefault();
  const endpoint = normalizeEndpoint(els.baseUrl.value);
  if (!endpoint.ok) {
    setStatus(endpoint.error, "error");
    els.baseUrl.focus();
    return;
  }

  setStatus("Requesting access and saving…", "busy");
  const granted = await requestAccess(endpoint.originPattern);
  if (!granted) {
    setStatus(
      "Access to this origin was not granted. Firefox needs it before the extension may call the server.",
      "error"
    );
    return;
  }

  const token = els.token.value.trim();
  const result = await send({
    type: "save-settings",
    settings: {
      baseUrl: endpoint.baseUrl,
      refreshMinutes: Number(els.refreshMinutes.value),
      ...(token ? { token } : {})
    }
  });
  if (result?.ok === false) {
    setStatus(result.error || "The settings could not be saved.", "error");
    return;
  }
  setStatus("Saved. Refreshing from the server…", "ok");
  await load();
});

els.test.addEventListener("click", async () => {
  const endpoint = normalizeEndpoint(els.baseUrl.value);
  if (!endpoint.ok) {
    setStatus(endpoint.error, "error");
    return;
  }
  const granted = await requestAccess(endpoint.originPattern);
  if (!granted) {
    setStatus("Access to this origin was not granted.", "error");
    return;
  }
  setStatus("Contacting the server…", "busy");
  const result = await send({
    type: "test-connection",
    settings: {
      baseUrl: endpoint.baseUrl,
      token: els.token.value.trim()
    }
  });
  if (!result?.ok) {
    setStatus(result?.error || "The connection test failed.", "error");
    return;
  }
  const parts = [`Connected in ${result.latencyMs} ms`];
  if (result.version) parts.push(`CodexBar ${result.version}`);
  parts.push(`${result.providerCount} providers`);
  if (result.generatedAt) parts.push(`snapshot ${result.generatedAt}`);
  setStatus(parts.join(" · "), "ok");
});

els.clearToken.addEventListener("click", async () => {
  await send({ type: "clear-token" });
  setStatus("Token and cached snapshot cleared.", "ok");
  await load();
});

els.clearCache.addEventListener("click", async () => {
  await send({ type: "clear-cache" });
  setStatus("Cached snapshot and spend history cleared. The next refresh will refill them.", "ok");
  await load();
});

els.disconnect.addEventListener("click", async () => {
  await send({ type: "disconnect" });
  setStatus("Disconnected. The server URL, token and cached data were removed.", "ok");
  await load();
});

els.openDashboard.addEventListener("click", () => {
  browser.tabs.create({ url: browser.runtime.getURL("dashboard.html") });
});

els.preview.addEventListener("click", () => {
  browser.tabs.create({ url: browser.runtime.getURL("dashboard.html?demo=1") });
});

load();
