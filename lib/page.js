/** Behaviour shared by the popup and the full-page dashboard. */

import { mergeCost } from "./merge.js";
import { demoCost, demoSnapshot } from "../demo/demo-data.js";

export const USAGE_KEY = "ui.usageDisplay";

export function usageChoice(value) {
  return value === "used" || value === "remaining" ? value : "server";
}

export function send(message) {
  return browser.runtime.sendMessage(message).catch(error => ({ error: String(error) }));
}

/** Whether a page that just opened should ask for fresh data. */
export function shouldRefresh(state, now = Date.now()) {
  if (!state?.configured || state.refreshing) return false;
  if (!state.snapshot || state.stale) return true;
  const fetched = Date.parse(state.fetchedAt || "");
  const interval = Math.max(1, Number(state.refreshMinutes) || 5) * 60_000;
  return !Number.isFinite(fetched) || now - fetched > interval;
}

/** State for `?demo=1`: synthetic data, no background page, no network. */
export function demoState() {
  return {
    configured: true,
    baseUrl: "",
    webUrl: "",
    hasToken: false,
    authRequired: false,
    error: null,
    snapshot: demoSnapshot,
    cost: mergeCost(demoCost),
    icons: {},
    refreshing: false
  };
}
