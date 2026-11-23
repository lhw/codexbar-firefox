import { buildHeader, buildPopup } from "./lib/model.js";
import { renderPopup } from "./lib/dom.js";
import { mergeCost } from "./lib/merge.js";
import { demoCost, demoSnapshot } from "./demo/demo-data.js";

const demo = new URLSearchParams(location.search).get("demo") === "1";
const SELECTED_KEY = "ui.selectedProvider";
const USAGE_KEY = "ui.usageDisplay";
const OVERVIEW_KEY = "ui.overviewProvider";

const refs = {
  tabs: document.getElementById("tabs"),
  detail: document.getElementById("detail"),
  generated: document.getElementById("generated"),
  stale: document.getElementById("stale"),
  refresh: document.getElementById("refresh"),
  auth: document.getElementById("auth"),
  tokenForm: document.getElementById("token-form"),
  token: document.getElementById("token"),
  tokenError: document.getElementById("token-error"),
  error: document.getElementById("error"),
  errorMessage: document.getElementById("error-message"),
  retry: document.getElementById("retry"),
  setup: document.getElementById("setup"),
  setupOpen: document.getElementById("setup-open"),
  openDashboard: document.getElementById("open-dashboard"),
  openWeb: document.getElementById("open-web"),
  settings: document.getElementById("settings")
};

let appState = null;
let selectedId = "overview";
let usageDisplay = "server";
let overviewProvider = "";
let lastRender = 0;

function send(message) {
  return browser.runtime.sendMessage(message).catch(error => ({ error: String(error) }));
}

async function readStored() {
  try {
    const stored = await browser.storage.local.get([SELECTED_KEY, USAGE_KEY, OVERVIEW_KEY]);
    selectedId = typeof stored[SELECTED_KEY] === "string" ? stored[SELECTED_KEY] : "overview";
    usageDisplay =
      stored[USAGE_KEY] === "used" || stored[USAGE_KEY] === "remaining"
        ? stored[USAGE_KEY]
        : "server";
    overviewProvider = stored[OVERVIEW_KEY] || "";
  } catch {
    // Defaults are fine.
  }
}

function render(state, { now = Date.now() } = {}) {
  appState = state;
  lastRender = now;
  const snapshot = state.snapshot;
  const showAuth = !demo && Boolean(state.authRequired);
  const showSetup = !demo && !state.configured;
  const showError = !demo && !showAuth && !showSetup && Boolean(state.error) && !snapshot;
  const showContent = !showAuth && !showSetup && !showError;

  refs.auth.classList.toggle("visible", showAuth);
  refs.setup.classList.toggle("visible", showSetup);
  refs.error.classList.toggle("visible", showError);
  refs.tabs.hidden = !showContent;
  refs.detail.hidden = !showContent;
  refs.refresh.classList.toggle("busy", Boolean(state.refreshing));
  refs.openWeb.disabled = demo || !state.webUrl;
  if (refs.tokenError) {
    refs.tokenError.textContent = "";
    refs.tokenError.hidden = true;
  }

  if (showError) {
    refs.errorMessage.textContent = state.error.message;
    refs.error.querySelector("h2").textContent =
      state.error.kind === "building" ? "Dashboard is still building" : "Dashboard unavailable";
  }

  if (!showContent) {
    refs.generated.textContent = showAuth
      ? "Authorization required"
      : showSetup
        ? "Not connected"
        : "Refresh failed";
    refs.stale.classList.remove("visible");
    return;
  }

  const model = buildPopup(snapshot || { providers: [] }, {
    cost: state.cost,
    selectedId,
    usageDisplay,
    overviewProvider,
    iconBase: state.baseUrl,
    now
  });
  const scrollTop = refs.detail.scrollTop;
  renderPopup(refs, model);
  refs.detail.scrollTop = scrollTop;
  if (!snapshot) {
    refs.generated.textContent = state.refreshing ? "Contacting the server…" : "No snapshot yet";
  } else if (state.error) {
    refs.generated.textContent = `${model.header.generatedText} · refresh failed`;
  }
}

function tick() {
  if (!appState?.snapshot) return;
  if (Date.now() - lastRender > 10_000) {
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
  const state = await send({ type: "refresh" });
  if (state && state.snapshot !== undefined) render(state);
}

function wire() {
  refs.refresh.addEventListener("click", refresh);
  refs.retry.addEventListener("click", refresh);
  refs.setupOpen.addEventListener("click", () => browser.runtime.openOptionsPage());

  refs.tabs.addEventListener("click", event => {
    const button = event.target.closest(".tab");
    if (!button?.dataset.providerId) return;
    selectedId = button.dataset.providerId;
    browser.storage.local.set({ [SELECTED_KEY]: selectedId }).catch(() => {});
    refs.detail.scrollTop = 0;
    render(appState);
    refs.tabs
      .querySelector(`[data-provider-id="${CSS.escape(selectedId)}"]`)
      ?.focus?.();
  });

  refs.tokenForm.addEventListener("submit", async event => {
    event.preventDefault();
    const token = refs.token.value.trim();
    if (!token) return;
    refs.token.value = "";
    const result = await send({ type: "save-token", token });
    if (result?.ok === false && refs.tokenError) {
      refs.tokenError.textContent = result.error || "The token could not be saved.";
      refs.tokenError.hidden = false;
    }
  });

  refs.openDashboard.addEventListener("click", async () => {
    await browser.tabs.create({ url: browser.runtime.getURL("dashboard.html") });
    window.close();
  });

  refs.openWeb.addEventListener("click", async () => {
    const url = appState?.webUrl;
    if (!url) return;
    await browser.tabs.create({ url });
    window.close();
  });

  refs.settings.addEventListener("click", async () => {
    await browser.runtime.openOptionsPage();
    window.close();
  });

  browser.runtime.onMessage.addListener(message => {
    if (message?.type === "state") render(message.state);
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[USAGE_KEY]) {
      usageDisplay = changes[USAGE_KEY].newValue || "server";
      if (appState) render(appState);
    }
    if (area === "local" && changes[OVERVIEW_KEY]) {
      overviewProvider = changes[OVERVIEW_KEY].newValue || "";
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
  await readStored();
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
      refs.errorMessage.textContent =
        "The background page did not answer. Reopen the popup, or reload the extension.";
      refs.error.classList.add("visible");
      refs.error.querySelector("h2").textContent = "Extension not ready";
    } else {
      render(state);
      if (shouldRefresh(state)) refresh();
    }
  }

  setInterval(tick, 1_000);
}

init();
