/**
 * Pure state merging for the progressive refresh, plus cache helpers.
 *
 * The built-in web dashboard fetches a shell, paints pending rows, then replaces
 * each provider as its request finishes. These functions are that algorithm
 * without any I/O.
 */

import { finiteNumber } from "./format.js";

export function cachedRows(snapshot) {
  const map = new Map();
  for (const row of snapshot?.providers || []) {
    if (row && typeof row.id === "string") map.set(row.id, row);
  }
  return map;
}

/**
 * Shell rows only carry id/name/enabled/display. Keep the cached row for that id
 * (so the popup paints last-known usage immediately) and mark the rest pending.
 */
export function mergeShell(shell, cachedSnapshot) {
  const cached = cachedRows(cachedSnapshot);
  return {
    ...shell,
    providers: (shell.providers || []).map(row => {
      const previous = cached.get(row.id);
      if (previous) {
        return {
          ...previous,
          name: row.name,
          enabled: row.enabled,
          display: row.display
        };
      }
      return { ...row, pending: true };
    })
  };
}

export function applyProvider(snapshot, row) {
  if (!snapshot || !row || typeof row.id !== "string") return snapshot;
  const providers = (snapshot.providers || []).map(existing => {
    if (existing.id !== row.id) return existing;
    const next = { ...row };
    delete next.pending;
    delete next._progressiveError;
    return next;
  });
  return { ...snapshot, providers };
}

export function providerErrorRow(provider, message) {
  return {
    id: provider.id,
    name: provider.name,
    enabled: provider.enabled,
    display: provider.display,
    status: null,
    identity: null,
    windows: [],
    credits: null,
    cost: null,
    accounts: null,
    pending: false,
    failed: true,
    error: { message: message || "Provider data is unavailable." }
  };
}

export function normalizeCostRow(row) {
  if (!row || typeof row.provider !== "string") return null;
  const daily = (Array.isArray(row.daily) ? row.daily : [])
    .filter(day => day && typeof day.date === "string")
    .slice(-90)
    .map(day => ({
      date: day.date,
      cost: typeof day.totalCost === "number" && Number.isFinite(day.totalCost) ? day.totalCost : null,
      tokens: finiteNumber(day.totalTokens),
      incomplete: Math.max(0, Math.round(finiteNumber(day.incompleteRequestCount))),
      models: (Array.isArray(day.modelBreakdowns) ? day.modelBreakdowns : [])
        .map(model => ({
          name: String(model?.modelName || ""),
          cost: finiteNumber(model?.cost),
          tokens: finiteNumber(model?.totalTokens)
        }))
        .filter(model => model.name)
        .sort((left, right) => right.cost - left.cost)
    }));

  return {
    provider: row.provider,
    historyLabel: typeof row.historyLabel === "string" ? row.historyLabel : "",
    totals: {
      cost: finiteNumber(row.totals?.totalCost),
      tokens: finiteNumber(row.totals?.totalTokens)
    },
    daily,
    currency: row.currencyCode || "USD"
  };
}

export function mergeCost(rows) {
  const map = {};
  for (const row of rows || []) {
    const normalized = normalizeCostRow(row);
    if (normalized) map[normalized.provider] = normalized;
  }
  return map;
}

export function isStale(snapshot, now = Date.now()) {
  if (!snapshot?.generatedAt) return false;
  const generated = Date.parse(snapshot.generatedAt);
  if (!Number.isFinite(generated)) return false;
  const limit = Math.max(0, finiteNumber(snapshot.staleAfterSeconds, 900));
  return (now - generated) / 1000 > limit;
}
