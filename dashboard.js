import { buildDashboard, buildHeader } from "./lib/model.js";
import { renderDashboard, el } from "./lib/dom.js";
import { mergeCost } from "./lib/merge.js";
import { demoCost, demoSnapshot } from "./demo/demo-data.js";

const demo = new URLSearchParams(location.search).get("demo") === "1";
const USAGE_KEY = "ui.usageDisplay";

const refs = {
  version: document.getElementById("version"),
  generated: document.getElementById("generated"),
  stale: document.getElementById("stale"),
  providers: document.getElementById("providers"),
  providerCount: document.getElementById("provider-count"),
  refresh: document.getElementById("refresh"),
  signOut: document.getElementById("sign-out"),
  usageDisplay: document.getElementById("usage-display"),
  auth: document.getElementById("auth"),
  tokenForm: document.getElementById("token-form"),
  token: document.getElementById("token"),
  error: document.getElementById("error"),
  errorMessage: document.getElementById("error-message"),
  retry: document.getElementById("retry"),
  demoBanner: document.getElementById("demo-banner"),
  serverLink: document.getElementById("server-link"),
  footerMode: document.getElementById("footer-mode")
};

let appState = null;
let usageDisplay = "server";
let lastRender = 0;
let refreshTimer = null;

function send(message) {
  return browser.runtime.sendMessage(message).catch(error => ({ error: String(error) }));
}

async function readUsageDisplay() {
  try {
    const stored = await browser.storage.local.get(USAGE_KEY);
    const value = stored[USAGE_KEY];
    return value === "used" || value === "remaining" ? value : "server";
  } catch {
    return "server";
  }
}

async function writeUsageDisplay(value) {
  try {
    if (value === "server") await browser.storage.local.remove(USAGE_KEY);
    else await browser.storage.local.set({ [USAGE_KEY]: value });
  } catch {
    // The in-memory selection still applies for this page.
  }
}

function showOnly(section) {
  refs.auth.classList.toggle("visible", section === "auth");
  refs.error.classList.toggle("visible", section === "error");
  refs.providers.hidden = section !== "providers";
}

function showNotice(title, message) {
  refs.error.querySelector("h2").textContent = title;
  refs.errorMessage.textContent = message;
  showOnly("error");
}

function render(state, { now = Date.now() } = {}) {
  appState = state;
  const snapshot = state.snapshot;
  lastRender = now;

  refs.signOut.classList.toggle("visible", Boolean(state.hasToken) && !demo);
  refs.serverLink.hidden = !state.webUrl || demo;
  if (state.webUrl) refs.serverLink.href = state.webUrl;
  refs.refresh.classList.toggle("busy", Boolean(state.refreshing));
  refs.footerMode.textContent = demo
    ? "sample data"
    : usageDisplay === "server"
      ? "following server"
      : `showing ${usageDisplay}`;

  if (demo) {
    refs.demoBanner.hidden = false;
    refs.version.textContent = snapshot.host.codexBarVersion
      ? `v${snapshot.host.codexBarVersion}`
      : "";
    refs.providerCount.textContent = `${snapshot.providers.length} providers`;
    showOnly("providers");
    renderDashboard(refs, buildDashboard(snapshot, { cost: state.cost, usageDisplay, now }));
    return;
  }

  if (!state.configured) {
    refs.version.textContent = "";
    refs.providerCount.textContent = "";
    refs.generated.textContent = "Not connected";
    refs.stale.classList.remove("visible");
    refs.providers.replaceChildren();
    showNotice(
      "Connect a CodexBar server",
      "Open Settings and enter the URL and dashboard token of your codexbar serve instance."
    );
    const button = el(document, "button", "primary", "Open settings");
    button.type = "button";
    button.addEventListener("click", () => browser.runtime.openOptionsPage());
    for (const extra of refs.error.querySelectorAll("button:not(#retry)")) extra.remove();
    refs.error.append(button);
    return;
  }

  // Drop any button left over from the setup notice.
  for (const extra of refs.error.querySelectorAll("button:not(#retry)")) extra.remove();

  if (state.authRequired) {
    refs.generated.textContent = "Authorization required";
    refs.stale.classList.remove("visible");
    refs.providerCount.textContent = "";
    showOnly("auth");
    return;
  }

  if (state.error && !snapshot) {
    showNotice(
      state.error.kind === "building" ? "Dashboard is still building" : "Dashboard unavailable",
      state.error.message
    );
    refs.generated.textContent = "Refresh failed";
    refs.stale.classList.remove("visible");
    return;
  }

  if (!snapshot) {
    refs.generated.textContent = "Waiting for first refresh…";
    refs.stale.classList.remove("visible");
    refs.providers.replaceChildren();
    refs.providers.hidden = false;
    refs.auth.classList.remove("visible");
    refs.error.classList.remove("visible");
    refs.providers.append(
      el(document, "div", "empty", state.refreshing ? "Contacting the server…" : "No snapshot yet. Refresh to try again.")
    );
    return;
  }

  showOnly("providers");
  refs.providerCount.textContent = `${snapshot.providers?.length || 0} providers`;
  const model = buildDashboard(snapshot, {
    cost: state.cost,
    usageDisplay,
    iconBase: state.baseUrl,
    now
  });
  renderDashboard(refs, model);
  if (state.error) {
    refs.generated.textContent = `${model.header.generatedText} · refresh failed`;
  }
}

function tick() {
  if (demo) {
    if (Date.now() - lastRender > 15_000) render(appState);
    else {
      const header = buildHeader(appState.snapshot);
      refs.generated.textContent = header.generatedText;
      refs.stale.classList.toggle("visible", header.stale);
    }
    return;
  }
  if (!appState?.snapshot) return;
  if (Date.now() - lastRender > 20_000) {
    render(appState);
    return;
  }
  const header = buildHeader(appState.snapshot, { now: Date.now() });
  refs.generated.textContent = appState.error
    ? `${header.generatedText} · refresh failed`
    : header.generatedText;
  refs.stale.classList.toggle("visible", header.stale);
}

async function refresh() {
  refs.refresh.classList.add("busy");
  clearTimeout(refreshTimer);
  const state = await send({ type: "refresh" });
  if (state && state.snapshot !== undefined) render(state);
  refreshTimer = setTimeout(() => refs.refresh.classList.remove("busy"), 1_000);
}

function wire() {
  refs.refresh.addEventListener("click", refresh);
  refs.retry.addEventListener("click", refresh);
  refs.signOut.addEventListener("click", async () => {
    const state = await send({ type: "clear-token" });
    if (state && state.snapshot !== undefined) render(state);
  });
  refs.usageDisplay.addEventListener("change", async () => {
    const value = refs.usageDisplay.value;
    usageDisplay = value === "used" || value === "remaining" ? value : "server";
    await writeUsageDisplay(usageDisplay);
    if (appState) render(appState);
  });
  refs.tokenForm.addEventListener("submit", async event => {
    event.preventDefault();
    const token = refs.token.value.trim();
    if (!token) return;
    refs.token.value = "";
    const result = await send({ type: "save-token", token });
    if (result?.ok === false) showNotice("Token rejected", result.error || "The token could not be saved.");
  });
  browser.runtime.onMessage.addListener(message => {
    if (message?.type === "state") render(message.state);
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[USAGE_KEY]) {
      const value = changes[USAGE_KEY].newValue;
      usageDisplay = value === "used" || value === "remaining" ? value : "server";
      refs.usageDisplay.value = usageDisplay;
      if (appState) render(appState);
    }
  });
}

function shouldRefresh(state) {
  if (!state?.configured || state.refreshing) return false;
  if (!state.snapshot || state.stale) return true;
  const fetched = Date.parse(state.fetchedAt || "");
  const interval = Math.max(1, Number(state.refreshMinutes) || 5) * 60_000;
  return !Number.isFinite(fetched) || Date.now() - fetched > interval;
}

async function init() {
  usageDisplay = await readUsageDisplay();
  refs.usageDisplay.value = usageDisplay;
  wire();

  if (demo) {
    render({
      configured: true,
      baseUrl: "",
      webUrl: "",
      hasToken: false,
      authRequired: false,
      error: null,
      snapshot: demoSnapshot,
      cost: mergeCost(demoCost),
      refreshing: false
    });
  } else {
    const state = await send({ type: "get-state" });
    if (!state || state.snapshot === undefined) {
      showNotice("Extension not ready", "The background page did not answer. Reopen this tab, or reload the extension.");
    } else {
      render(state);
      if (shouldRefresh(state)) refresh();
    }
  }

  setInterval(tick, 1_000);
}

init();
