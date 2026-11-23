/**
 * Background event page: the only place that talks to the CodexBar server.
 *
 * Pages ask for state, trigger refreshes and submit settings/tokens over
 * runtime messages. The token never leaves this page except in an Authorization
 * header.
 */

import {
  createClient,
  errorText,
  normalizeEndpoint
} from "./lib/api.js";
import {
  applyProvider,
  isStale,
  mergeCost,
  mergeShell,
  providerErrorRow
} from "./lib/merge.js";
import { drawToolbarMeters, toolbarMeters } from "./lib/toolbar.js";

const DEFAULTS = {
  baseUrl: "",
  token: "",
  refreshMinutes: 5
};

const ALARM = "codexbar-refresh";

let settings = { ...DEFAULTS };
let loaded = false;
let runToken = 0;
let refreshing = false;
let publishTimer = null;
let persistTimer = null;
let selectedProvider = "overview";
let usageDisplay = "server";
let overviewProvider = "";

const state = {
  snapshot: null,
  cost: {},
  fetchedAt: null,
  authRequired: false,
  error: null
};

function storageGet(keys) {
  return browser.storage.local.get(keys);
}

async function load() {
  if (loaded) return;
  const stored = await storageGet(["settings", "cache", "ui.selectedProvider", "ui.usageDisplay", "ui.overviewProvider"]);
  selectedProvider = stored["ui.selectedProvider"] || "overview";
  usageDisplay = stored["ui.usageDisplay"] || "server";
  overviewProvider = stored["ui.overviewProvider"] || "";
  const raw = stored.settings || {};
  settings = {
    ...DEFAULTS,
    refreshMinutes: Math.max(1, Math.min(240, Number(raw.refreshMinutes) || DEFAULTS.refreshMinutes))
  };
  if (raw.baseUrl) {
    const normalized = normalizeEndpoint(raw.baseUrl);
    if (normalized.ok) {
      settings.baseUrl = normalized.baseUrl;
      settings.webUrl = normalized.webUrl;
      settings.originPattern = normalized.originPattern;
    }
  }
  if (typeof raw.token === "string") settings.token = raw.token;

  const cache = stored.cache;
  if (cache && cache.baseUrl === settings.baseUrl) {
    state.snapshot = cache.snapshot || null;
    state.cost = cache.cost || {};
    state.fetchedAt = cache.fetchedAt || null;
  }
  loaded = true;
}

function publicState() {
  return {
    configured: Boolean(settings.baseUrl),
    baseUrl: settings.baseUrl || "",
    webUrl: settings.webUrl || "",
    hasToken: Boolean(settings.token),
    authRequired: state.authRequired,
    error: state.error,
    snapshot: state.snapshot,
    cost: state.cost || {},
    fetchedAt: state.fetchedAt,
    refreshing,
    refreshMinutes: settings.refreshMinutes,
    stale: isStale(state.snapshot)
  };
}

function publish() {
  clearTimeout(publishTimer);
  publishTimer = null;
  const message = { type: "state", state: publicState() };
  Promise.resolve(browser.runtime.sendMessage(message)).catch(() => {});
}

function publishSoon() {
  if (publishTimer) return;
  publishTimer = setTimeout(publish, 120);
}

function cachePayload() {
  const snapshot = state.snapshot
    ? {
        ...state.snapshot,
        providers: (state.snapshot.providers || [])
          .filter(provider => !provider.pending)
          .map(({ pending, ...provider }) => provider)
      }
    : null;
  return {
    baseUrl: settings.baseUrl,
    snapshot,
    cost: state.cost || {},
    fetchedAt: state.fetchedAt
  };
}

function persistNow() {
  clearTimeout(persistTimer);
  persistTimer = null;
  return browser.storage.local.set({ cache: cachePayload() }).catch(() => {});
}

function persistSoon() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistNow();
  }, 400);
}

async function saveSettings(next) {
  const normalized = normalizeEndpoint(next.baseUrl ?? settings.baseUrl);
  if (!normalized.ok) return { ok: false, error: normalized.error };

  const originChanged = normalized.baseUrl !== settings.baseUrl;
  if (originChanged) cancelRefresh();
  const permitted = await browser.permissions.contains({ origins: [normalized.originPattern] });
  if (!permitted) {
    return {
      ok: false,
      error: "Access to this endpoint has not been granted. Use Save again to allow it."
    };
  }

  settings.baseUrl = normalized.baseUrl;
  settings.webUrl = normalized.webUrl;
  settings.originPattern = normalized.originPattern;
  settings.refreshMinutes = Math.max(
    1,
    Math.min(240, Number(next.refreshMinutes) || settings.refreshMinutes)
  );
  if (originChanged) {
    // Never replay a token saved for another origin against a new one.
    settings.token = "";
  }
  if (typeof next.token === "string" && next.token.length) settings.token = next.token;
  if (next.clearToken === true) settings.token = "";
  if (originChanged) {
    state.snapshot = null;
    state.cost = {};
    state.fetchedAt = null;
    state.error = null;
  }
  state.authRequired = false;

  await browser.storage.local.set({ settings });
  await persistNow();
  await scheduleAlarm();
  publish();
  refresh({ force: true }).catch(() => {});
  return { ok: true };
}

async function saveToken(token) {
  const trimmed = String(token || "").trim();
  if (!trimmed) return { ok: false, error: "Enter the dashboard token." };
  settings.token = trimmed;
  state.authRequired = false;
  state.error = null;
  await browser.storage.local.set({ settings });
  publish();
  refresh({ force: true }).catch(() => {});
  return { ok: true };
}

async function clearToken() {
  cancelRefresh();
  settings.token = "";
  state.snapshot = null;
  state.cost = {};
  state.fetchedAt = null;
  state.authRequired = false;
  state.error = null;
  await browser.storage.local.set({ settings });
  await persistNow();
  await updateBadge();
  publish();
  // Ask the server once so the UI lands on the token form rather than a blank
  // "no snapshot" state.
  if (settings.baseUrl) refresh({ force: true }).catch(() => {});
  return { ok: true };
}

async function clearCache() {
  cancelRefresh();
  state.snapshot = null;
  state.cost = {};
  state.fetchedAt = null;
  state.error = null;
  await persistNow();
  await updateBadge();
  publish();
  return { ok: true };
}

async function disconnect() {
  cancelRefresh();
  settings = { ...DEFAULTS };
  state.snapshot = null;
  state.cost = {};
  state.fetchedAt = null;
  state.error = null;
  state.authRequired = false;
  await browser.storage.local.set({ settings });
  await persistNow();
  await scheduleAlarm();
  await updateBadge();
  publish();
  return { ok: true };
}

async function testConnection(input) {
  const normalized = normalizeEndpoint(input?.baseUrl);
  if (!normalized.ok) return { ok: false, error: normalized.error };
  const permitted = await browser.permissions.contains({ origins: [normalized.originPattern] });
  if (!permitted) {
    return { ok: false, error: "Access to this endpoint has not been granted yet." };
  }
  const started = Date.now();
  const candidateToken =
    typeof input?.token === "string" && input.token.trim()
      ? input.token.trim()
      : normalized.baseUrl === settings.baseUrl
        ? settings.token
        : "";
  const client = createClient({
    baseUrl: normalized.baseUrl,
    token: candidateToken,
    timeoutMs: 20_000
  });
  try {
    const shell = await client.shell();
    return {
      ok: true,
      latencyMs: Date.now() - started,
      version: shell.host?.codexBarVersion || "",
      providerCount: shell.providers?.length || 0,
      generatedAt: shell.generatedAt || "",
      baseUrl: normalized.baseUrl
    };
  } catch (error) {
    return { ok: false, error: errorText(error), kind: error?.kind || "http" };
  }
}

async function scheduleAlarm() {
  await browser.alarms.clear(ALARM);
  if (!settings.baseUrl) return;
  const minutes = Math.max(1, Math.min(240, Number(settings.refreshMinutes) || 5));
  browser.alarms.create(ALARM, { periodInMinutes: minutes, delayInMinutes: minutes });
}

async function pool(items, size, worker) {
  let index = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index++];
      await worker(item);
    }
  });
  await Promise.all(runners);
}

async function updateBadge() {
  const meters = toolbarMeters(state.snapshot, selectedProvider, usageDisplay, overviewProvider);
  try {
    await browser.action.setBadgeText({ text: "" });
    if (meters) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const ctx = canvas.getContext("2d");
      drawToolbarMeters(ctx, meters);
      await browser.action.setIcon({ imageData: ctx.getImageData(0, 0, 32, 32) });
      await browser.action.setTitle({
        title: `CodexBar — ${meters.name}: ${meters.windows.map(window =>
          `${window.label} ${Math.round(window.value)}% ${meters.mode === "used" ? "used" : "left"}`).join(", ")}`
      });
    } else {
      await browser.action.setIcon({ path: "icons/codexbar.svg" });
      await browser.action.setTitle({ title: "CodexBar — no quota data" });
    }
  } catch {
    // Badging is cosmetic; a failure must not break the refresh.
  }
}

function failRefresh(error) {
  refreshing = false;
  state.authRequired = error?.kind === "auth";
  state.error = { message: errorText(error), kind: error?.kind || "http" };
  publish();
  updateBadge();
  return publicState();
}

function cancelRefresh() {
  runToken += 1;
  refreshing = false;
}

async function refresh({ force = false } = {}) {
  await load();
  if (!settings.baseUrl) {
    publish();
    return publicState();
  }
  if (refreshing && !force) return publicState();

  const run = ++runToken;
  refreshing = true;
  state.error = null;
  publish();

  const client = createClient({
    baseUrl: settings.baseUrl,
    token: settings.token,
    timeoutMs: 30_000
  });

  let shell;
  try {
    shell = await client.shell();
  } catch (error) {
    if (run === runToken) failRefresh(error);
    return publicState();
  }
  if (run !== runToken) return publicState();

  state.snapshot = mergeShell(shell, state.snapshot);
  state.fetchedAt = new Date().toISOString();
  publish();
  persistSoon();

  const costTask = client
    .cost()
    .then(rows => {
      if (run !== runToken) return;
      state.cost = mergeCost(rows);
      publishSoon();
      persistSoon();
    })
    .catch(() => {
      // Cost history is optional, exactly as in the built-in web page.
    });

  const ids = (state.snapshot.providers || []).map(provider => provider.id).filter(Boolean);
  await pool(ids, 4, async id => {
    if (run !== runToken) return;
    try {
      const row = await client.provider(id);
      if (run !== runToken) return;
      state.snapshot = applyProvider(state.snapshot, row);
    } catch (error) {
      if (run !== runToken) return;
      if (error?.kind === "auth") {
        state.authRequired = true;
        state.error = { message: errorText(error), kind: "auth" };
      }
      const provider = (state.snapshot.providers || []).find(item => item.id === id);
      if (provider) {
        state.snapshot = applyProvider(state.snapshot, providerErrorRow(provider, errorText(error)));
      }
    }
    state.fetchedAt = new Date().toISOString();
    updateBadge();
    publishSoon();
    persistSoon();
  });

  await costTask;
  if (run !== runToken) return publicState();

  refreshing = false;
  state.fetchedAt = new Date().toISOString();
  publish();
  await persistNow();
  await updateBadge();
  return publicState();
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (!message || typeof message !== "object") return undefined;
  switch (message.type) {
    case "get-state":
      return load().then(() => publicState());
    case "refresh":
      return load().then(() => refresh({ force: true }));
    case "save-token":
      return load().then(() => saveToken(message.token));
    case "clear-token":
      return load().then(() => clearToken());
    case "save-settings":
      return load().then(() => saveSettings(message.settings || {}));
    case "test-connection":
      return load().then(() => testConnection(message.settings || {}));
    case "clear-cache":
      return load().then(() => clearCache());
    case "disconnect":
      return load().then(() => disconnect());
    default:
      return undefined;
  }
});

browser.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM) refresh().catch(() => {});
});

browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes["ui.selectedProvider"]) {
    selectedProvider = changes["ui.selectedProvider"].newValue || "overview";
    updateBadge();
  }
  if (area === "local" && changes["ui.usageDisplay"]) {
    usageDisplay = changes["ui.usageDisplay"].newValue || "server";
    updateBadge();
  }
  if (area === "local" && changes["ui.overviewProvider"]) {
    overviewProvider = changes["ui.overviewProvider"].newValue || "";
    updateBadge();
  }
});

browser.runtime.onInstalled.addListener(() => {
  load()
    .then(scheduleAlarm)
    .then(() => {
      if (settings.baseUrl) return refresh();
      return undefined;
    })
    .catch(() => {});
});

browser.runtime.onStartup.addListener(() => {
  load()
    .then(scheduleAlarm)
    .then(() => {
      if (settings.baseUrl && isStale(state.snapshot)) return refresh();
      return undefined;
    })
    .catch(() => {});
});

load()
  .then(async () => {
    await scheduleAlarm();
    await updateBadge();
  })
  .catch(() => {});
