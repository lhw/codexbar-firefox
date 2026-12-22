/**
 * Snapshot -> view model.
 *
 * Every string the UI shows is produced here, so the renderers stay dumb and the
 * behaviour is unit-testable in Node. The dashboard model mirrors the built-in
 * CodexBar web page; the popup model additionally slices the same data into a
 * menu-bar card with provider tabs.
 */

import {
  absoluteTime,
  accentColor,
  amount,
  dollars,
  finiteNumber,
  knownLevel,
  levelForUsed,
  percent,
  relativeTime,
  resetTime,
  tokenCount
} from "./format.js";
import { isStale } from "./merge.js";

const WARNING_LABELS = {
  "model-breakdown-unavailable": "Model breakdown unavailable"
};

const DEFAULT_ACCENT = "#49A3B0";

export function resolveUsageMode(host, override) {
  if (override === "used" || override === "remaining") return override;
  return host?.usageBarsShowUsed === true ? "used" : "remaining";
}

export function visibleWindows(windows) {
  return (windows || []).filter(window => window && window.idle !== true);
}

export function windowPercent(window, mode) {
  if (mode === "used") return Number.isFinite(window?.usedPercent)
    ? window.usedPercent : 100 - finiteNumber(window?.remainingPercent, 100);
  if (window?.remainingPercent !== null && window?.remainingPercent !== undefined) {
    return finiteNumber(window.remainingPercent);
  }
  return 100 - finiteNumber(window?.usedPercent);
}

export function windowView(window, { mode = "remaining", now = Date.now(), locale } = {}) {
  const value = Math.min(100, Math.max(0, windowPercent(window, mode)));
  const suffix = mode === "used" ? "used" : "left";
  const label = window?.label || "Usage";
  const reset = resetTime(window?.resetAt, now);
  return {
    kind: window?.kind || "",
    label,
    percent: value,
    percentText: percent(value),
    suffix,
    headline: `${label} · ${percent(value)} ${suffix}`,
    resetText: reset,
    resetTitle: absoluteTime(window?.resetAt, locale),
    barWidth: value,
    usedLevel: levelForUsed(finiteNumber(window?.usedPercent)),
    usedPercent: finiteNumber(window?.usedPercent)
  };
}

export function worstUsedIn(windows) {
  let worst = null;
  for (const window of visibleWindows(windows)) {
    const used = finiteNumber(window.usedPercent, NaN);
    if (!Number.isFinite(used)) continue;
    if (worst === null || used > worst) worst = used;
  }
  if (worst === null) return null;
  return { used: worst, level: levelForUsed(worst) };
}

export function identityParts(identity) {
  const parts = [];
  for (const value of [identity?.plan, identity?.accountEmail]) {
    if (typeof value === "string" && value.trim() && !parts.includes(value.trim())) {
      parts.push(value.trim());
    }
  }
  return parts;
}

export function updatedView(value, { now = Date.now(), locale } = {}) {
  const text = relativeTime(value, now);
  if (!text) return null;
  return { text: `updated ${text}`, title: absoluteTime(value, locale) };
}

export function warningViews(warnings) {
  return (warnings || []).map(code => ({
    code,
    label: WARNING_LABELS[code] || String(code)
  }));
}

export function statusView(status) {
  if (!status) return null;
  const level = knownLevel(status.level);
  return { level, label: status.label || level };
}

/** Icons fetched from the server by background.js; "" means a letter tile. */
export function providerIconUrl(icons, id) {
  const url = icons?.[id];
  return typeof url === "string" ? url : "";
}

export function sortProviders(providers) {
  return [...(providers || [])]
    .map((provider, index) => ({ provider, index }))
    .sort((left, right) => {
      const delta =
        finiteNumber(left.provider?.display?.sortKey) -
        finiteNumber(right.provider?.display?.sortKey);
      return delta || left.index - right.index;
    })
    .map(entry => entry.provider);
}

export function costMetrics(provider, locale) {
  const metrics = [];
  const credits = provider?.credits;
  if (credits?.remaining !== null && credits?.remaining !== undefined) {
    const unit = credits.unit ? ` ${credits.unit}` : "";
    metrics.push({
      key: "credits",
      label: "Remaining",
      value: `${amount(credits.remaining, locale)}${unit}`,
      incomplete: false
    });
  }
  const cost = provider?.cost;
  for (const [key, label, valueKey, countKey] of [
    ["today", "Today", "todayUSD", "todayIncompleteRequestCount"],
    ["last30", "Last 30 days", "last30DaysUSD", "last30DaysIncompleteRequestCount"]
  ]) {
    const value = cost?.[valueKey];
    const count = cost?.[countKey];
    const incomplete = finiteNumber(count) > 0;
    if (value !== null && value !== undefined) {
      metrics.push({
        key,
        label,
        value: dollars(value, locale),
        incomplete,
        note: incomplete ? "Incomplete" : ""
      });
    } else if (incomplete) {
      metrics.push({ key, label, value: "—", incomplete: true, note: "Incomplete" });
    }
  }
  return metrics;
}

export function chartView(costRow, { days = 30, locale } = {}) {
  const slice = (costRow?.daily || []).slice(-days);
  if (!slice.length) return null;
  const max = Math.max(...slice.map(day => day.cost ?? 0), 0);
  const incomplete = slice.reduce((sum, day) => sum + finiteNumber(day.incomplete), 0);
  if (!(max > 0) && !incomplete) return null;

  const bars = slice.map(day => {
    const cost = day.cost ?? 0;
    let height = max > 0 ? (cost / max) * 100 : 0;
    if (cost > 0) height = Math.max(height, 2);
    else if (day.incomplete > 0) height = 3;
    const tokens = day.tokens > 0 ? ` · ${tokenCount(day.tokens, locale)} tokens` : "";
    const excluded = day.incomplete > 0 ? ` · ${day.incomplete} excluded requests` : "";
    return {
      height: Math.min(100, height),
      incomplete: day.incomplete > 0,
      tooltip: `${day.date} · ${day.cost === null ? "—" : dollars(day.cost, locale)}${tokens}${excluded}`
    };
  });

  return {
    bars,
    dayCount: slice.length,
    captionLeft: `Daily spend · ${slice.length}d`,
    captionRight: incomplete ? "Incomplete usage" : `peak ${dollars(max, locale)}`,
    ariaLabel: `Daily spend, last ${slice.length} days${incomplete ? ", incomplete usage" : ""}`
  };
}

export function modelsView(costRow, { limit = 3, locale } = {}) {
  const totals = new Map();
  for (const day of costRow?.daily || []) {
    for (const model of day.models || []) {
      const entry = totals.get(model.name) || { name: model.name, cost: 0, tokens: 0 };
      entry.cost += finiteNumber(model.cost);
      entry.tokens += finiteNumber(model.tokens);
      totals.set(model.name, entry);
    }
  }
  return [...totals.values()]
    .sort((left, right) => right.cost - left.cost)
    .slice(0, limit)
    .map(model => ({
      name: model.name,
      costText: dollars(model.cost, locale),
      tokensText: tokenCount(model.tokens, locale)
    }));
}

function paceText(account) {
  const summaries = [];
  for (const value of Object.values(account?.pace || {})) {
    const summary = value?.summary;
    if (typeof summary === "string" && summary && !summaries.includes(summary)) {
      summaries.push(summary);
    }
  }
  return summaries.join(" · ");
}

export function buildAccountCard(provider, account, ctx = {}) {
  const mode = ctx.mode || resolveUsageMode(ctx.host, ctx.usageDisplay);
  const worst = worstUsedIn(account.windows);
  const status = account.active
    ? { level: "active", label: "active" }
    : worst
      ? {
          level: worst.level,
          label: worst.level === "ok" ? "ok" : worst.level === "warning" ? "high" : "critical"
        }
      : null;
  return {
    kind: "account",
    id: account.id,
    name: account.label || account.identity?.accountEmail || "Account",
    active: Boolean(account.active),
    accent: accentColor(provider?.display?.accentColor),
    iconUrl: providerIconUrl(ctx.icons, provider?.id),
    status,
    identity: identityParts(account.identity),
    updated: updatedView(account.updatedAt, ctx),
    errorText: account.error ? String(account.error) : "",
    paceText: paceText(account),
    windows: visibleWindows(account.windows).map(window => windowView(window, { ...ctx, mode }))
  };
}

export function buildSpendSummary(provider, costRow, ctx = {}) {
  if (!costRow) return null;
  const metrics = [];
  if (costRow.totals.cost > 0) {
    metrics.push({
      key: "window",
      label: costRow.historyLabel || "Spend",
      value: dollars(costRow.totals.cost, ctx.locale),
      incomplete: false
    });
  }
  if (costRow.totals.tokens > 0) {
    metrics.push({
      key: "tokens",
      label: "Tokens",
      value: tokenCount(costRow.totals.tokens, ctx.locale),
      incomplete: false
    });
  }
  const chart = chartView(costRow, { days: 30, locale: ctx.locale });
  const models = modelsView(costRow, { limit: 3, locale: ctx.locale });
  if (!metrics.length && !chart && !models.length) return null;
  return {
    kind: "spend-summary",
    id: `${provider?.id || "provider"}-spend`,
    title: `${provider?.name || provider?.id || "Provider"} local spend`,
    accent: accentColor(provider?.display?.accentColor),
    metrics,
    chart,
    models
  };
}

export function buildProviderCard(provider, ctx = {}) {
  const accent = accentColor(provider?.display?.accentColor);
  const common = {
    kind: "provider",
    id: provider?.id || "",
    name: provider?.name || provider?.id || "Provider",
    enabled: provider?.enabled !== false,
    accent,
    iconUrl: providerIconUrl(ctx.icons, provider?.id)
  };

  if (provider?.pending) {
    return { ...common, pending: true, windows: [], metrics: [], accounts: [] };
  }

  const windows = visibleWindows(provider?.windows);
  const costRow = ctx.cost ? ctx.cost[provider?.id] : null;
  const mode = ctx.mode || resolveUsageMode(ctx.host, ctx.usageDisplay);
  const accounts = Array.isArray(provider?.accounts) ? provider.accounts : [];
  const soleAccount = accounts.length === 1 && accounts[0].active && !accounts[0].error
    ? accounts[0] : null;
  const accountWindows = soleAccount ? visibleWindows(soleAccount.windows) : [];
  const duplicateAccount = soleAccount && windows.length > 0 && windows.length === accountWindows.length &&
    windows.every(window => accountWindows.some(other =>
      other.kind === window.kind && other.usedPercent === window.usedPercent &&
      other.remainingPercent === window.remainingPercent && other.resetAt === window.resetAt));
  return {
    ...common,
    pending: false,
    failed: Boolean(provider?.failed),
    status: statusView(provider?.status),
    identity: identityParts(provider?.identity),
    updated: updatedView(provider?.updatedAt, ctx),
    errorText: provider?.error?.message ? String(provider.error.message) : "",
    warnings: warningViews(provider?.warnings),
    windows: windows.map(window => windowView(window, { ...ctx, mode })),
    metrics: costMetrics(provider, ctx.locale),
    chart: chartView(costRow, { days: 30, locale: ctx.locale }),
    models: modelsView(costRow, { limit: 2, locale: ctx.locale }),
    accounts: accounts.map(account => buildAccountCard(provider, account, ctx)),
    duplicateAccount: Boolean(duplicateAccount),
    accountPace: duplicateAccount ? paceText(soleAccount) : "",
    accountsError: provider?.accountsError ? String(provider.accountsError) : "",
    source: provider?.source || ""
  };
}

export function buildHeader(snapshot, ctx = {}) {
  const now = ctx.now ?? Date.now();
  const generated = snapshot?.generatedAt;
  return {
    versionText: snapshot?.host?.codexBarVersion ? `v${snapshot.host.codexBarVersion}` : "",
    generatedText: generated
      ? `Updated ${relativeTime(generated, now)}`
      : "Updated time unavailable",
    generatedTitle: absoluteTime(generated, ctx.locale),
    stale: isStale(snapshot, now),
    refreshSeconds: Math.max(finiteNumber(snapshot?.host?.refreshIntervalSeconds, 15), 15)
  };
}

/**
 * Provider groups exactly like the web page: multi-account providers become their
 * own titled section (accounts + a local-spend card), everything else is grouped
 * as "Other providers".
 */
export function buildGroups(snapshot, ctx = {}) {
  const providers = sortProviders(snapshot?.providers);
  const groups = [];
  const rest = [];

  for (const provider of providers) {
    const accounts = Array.isArray(provider?.accounts) ? provider.accounts : [];
    if (!accounts.length) {
      rest.push(buildProviderCard(provider, ctx));
      continue;
    }
    const cards = accounts.map(account => buildAccountCard(provider, account, ctx));
    const summary = buildSpendSummary(provider, ctx.cost?.[provider.id], ctx);
    if (summary) cards.push(summary);
    groups.push({
      title: /accounts$/i.test(provider.name || "")
        ? provider.name
        : `${provider.name || provider.id} accounts`,
      cards,
      errorText: provider.error?.message ? `Provider data: ${provider.error.message}` : "",
      accountsError: provider.accountsError ? String(provider.accountsError) : ""
    });
  }

  if (rest.length) {
    groups.push({ title: groups.length ? "Other providers" : "", cards: rest });
  }

  return {
    groups,
    empty: groups.length === 0,
    providerCount: providers.length
  };
}

export function buildDashboard(snapshot, ctx = {}) {
  const mode = resolveUsageMode(snapshot?.host, ctx.usageDisplay);
  return {
    header: buildHeader(snapshot, ctx),
    usageMode: mode,
    ...buildGroups(snapshot, { ...ctx, host: snapshot?.host, mode })
  };
}

export function buildPopup(snapshot, ctx = {}) {
  const now = ctx.now ?? Date.now();
  const providers = sortProviders(snapshot?.providers);
  const tabs = providers.map(provider => {
    const worst = worstUsedIn(provider.windows);
    return {
      id: provider.id,
      name: provider.name || provider.id,
      accent: accentColor(provider?.display?.accentColor),
      iconUrl: providerIconUrl(ctx.icons, provider.id),
      level: worst?.level || null,
      usedPercent: worst ? Math.min(100, Math.max(0, worst.used)) : 0,
      pending: Boolean(provider.pending),
      disabled: provider.enabled === false,
      selected: false
    };
  });

  const selected =
    providers.find(provider => provider.id === ctx.selectedId) ||
    providers.find(
      provider =>
        provider.enabled !== false &&
        !provider.pending &&
        visibleWindows(provider.windows).length > 0
    ) ||
    providers[0] ||
    null;

  if (selected) {
    const tab = tabs.find(item => item.id === selected.id);
    if (tab) tab.selected = true;
  }

  const mode = resolveUsageMode(snapshot?.host, ctx.usageDisplay);
  const overview = ctx.selectedId === "overview";
  const reportedCosts = providers
    .filter(provider => provider.enabled !== false && typeof provider.cost?.last30DaysUSD === "number")
    .map(provider => provider.cost);
  const overviewSpend = reportedCosts.length ? {
    value: dollars(reportedCosts.reduce((sum, cost) => sum + cost.last30DaysUSD, 0), ctx.locale),
    detail: `${reportedCosts.length} provider${reportedCosts.length === 1 ? "" : "s"} reporting cost`,
    incomplete: reportedCosts.some(cost => cost.last30DaysIncompleteRequestCount > 0)
  } : null;

  return {
    header: buildHeader(snapshot, { ...ctx, now }),
    tabs,
    selectedId: selected?.id || null,
    overview,
    overviewSpend,
    cards: overview ? providers.filter(provider => provider.enabled !== false)
      .sort((a, b) => Number(b.id === ctx.overviewProvider) - Number(a.id === ctx.overviewProvider))
      .map(provider =>
      buildProviderCard(provider, { ...ctx, now, host: snapshot?.host, mode })) : [],
    card: !overview && selected
      ? buildProviderCard(selected, { ...ctx, now, host: snapshot?.host, mode })
      : null,
    empty: providers.length === 0,
    providerCount: providers.length,
    usageMode: mode
  };
}
