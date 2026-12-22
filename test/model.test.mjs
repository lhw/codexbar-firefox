import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDashboard,
  buildGroups,
  buildHeader,
  buildPopup,
  buildProviderCard,
  chartView,
  costMetrics,
  modelsView,
  providerIconUrl,
  resolveUsageMode,
  sortProviders,
  visibleWindows,
  windowPercent,
  windowView,
  worstUsedIn
} from "../lib/model.js";
import { mergeCost } from "../lib/merge.js";
import { demoCost, demoSnapshot } from "../demo/demo-data.js";

const cost = mergeCost(demoCost);
const NOW = Date.parse(demoSnapshot.generatedAt) + 5_000;
const ctx = { cost, now: NOW, locale: "en-US", icons: { claude: "data:claude", mistral: "" } };

test("resolveUsageMode follows the server unless overridden", () => {
  assert.equal(resolveUsageMode({ usageBarsShowUsed: true }), "used");
  assert.equal(resolveUsageMode({ usageBarsShowUsed: false }), "remaining");
  assert.equal(resolveUsageMode({}), "remaining");
  assert.equal(resolveUsageMode({ usageBarsShowUsed: true }, "remaining"), "remaining");
  assert.equal(resolveUsageMode({ usageBarsShowUsed: false }, "used"), "used");
  assert.equal(resolveUsageMode({ usageBarsShowUsed: true }, "server"), "used");
});

test("idle windows are hidden and percentages respect the mode", () => {
  const claude = demoSnapshot.providers.find(provider => provider.id === "claude");
  assert.equal(visibleWindows(claude.windows).length, 2);
  const weekly = claude.windows[1];
  assert.equal(windowPercent(weekly, "used"), 26);
  assert.equal(windowPercent(weekly, "remaining"), 74);
  assert.equal(windowPercent({ usedPercent: 20 }, "remaining"), 80);

  const used = windowView(weekly, { mode: "used", now: NOW, locale: "en-US" });
  assert.equal(used.headline, "Weekly · 26% used");
  assert.equal(used.suffix, "used");
  assert.equal(used.barWidth, 26);
  assert.match(used.resetText, /^resets in /);

  const remaining = windowView(weekly, { mode: "remaining", now: NOW, locale: "en-US" });
  assert.equal(remaining.headline, "Weekly · 74% left");
  assert.equal(remaining.barWidth, 74);
});

test("worstUsedIn ignores idle and non-numeric windows", () => {
  const worst = worstUsedIn([
    { usedPercent: 0 },
    { usedPercent: 100, idle: true },
    { usedPercent: null },
    { usedPercent: 88 }
  ]);
  assert.equal(worst.used, 88);
  assert.equal(worst.level, "warning");
  assert.equal(worstUsedIn([]), null);
});

test("provider ordering is stable on sortKey", () => {
  const sorted = sortProviders([
    { id: "b", display: { sortKey: 20 } },
    { id: "a", display: { sortKey: 10 } },
    { id: "c", display: { sortKey: 10 } }
  ]);
  assert.deepEqual(sorted.map(provider => provider.id), ["a", "c", "b"]);
});

test("cost metrics include credits, today, 30 days and incomplete markers", () => {
  const claude = demoSnapshot.providers.find(provider => provider.id === "claude");
  const metrics = costMetrics(claude, "en-US");
  assert.deepEqual(metrics.map(metric => metric.label), ["Today", "Last 30 days"]);
  assert.equal(metrics[0].value, "$105.90");
  assert.equal(metrics[0].incomplete, true);
  assert.equal(metrics[0].note, "Incomplete");
  assert.equal(metrics[1].value, "$489.78");
  assert.equal(metrics[1].incomplete, false);

  const codex = demoSnapshot.providers.find(provider => provider.id === "codex");
  assert.deepEqual(costMetrics(codex, "en-US").map(metric => metric.label), [
    "Remaining",
    "Last 30 days"
  ]);
  assert.equal(costMetrics(codex, "en-US")[0].value, "0 credits");
});

test("chartView matches the web chart semantics", () => {
  const chart = chartView(cost.claude, { locale: "en-US" });
  assert.equal(chart.bars.length, 14);
  assert.equal(chart.dayCount, 14);
  assert.equal(chart.captionLeft, "Daily spend · 14d");
  assert.equal(chart.captionRight, "Incomplete usage");
  assert.equal(chart.bars.some(bar => bar.incomplete), true);
  assert.match(chart.bars.at(-1).tooltip, /\$105\.90/);
  assert.equal(chartView(null), null);
  assert.equal(
    chartView({ daily: [{ date: "2026-11-23", cost: 0, incomplete: 0, tokens: 0, models: [] }] }),
    null
  );
});

test("modelsView aggregates by model across days", () => {
  const models = modelsView(cost.claude, { locale: "en-US" });
  assert.equal(models.length, 2);
  assert.equal(models[0].name, "claude-opus-5-5");
  assert.match(models[0].costText, /^\$/);
  assert.equal(modelsView(null).length, 0);
});

test("buildProviderCard carries identity, warnings, status and extras", () => {
  const claude = demoSnapshot.providers.find(provider => provider.id === "claude");
  const card = buildProviderCard(claude, ctx);
  assert.equal(card.name, "Claude");
  assert.equal(card.pending, false);
  assert.deepEqual(card.identity, ["Pro", "dev@example.com"]);
  assert.equal(card.status.label, "Operational");
  assert.equal(card.windows.length, 2);
  assert.deepEqual(card.warnings, [
    { code: "model-breakdown-unavailable", label: "Model breakdown unavailable" }
  ]);
  assert.equal(card.metrics.length, 2);
  assert.equal(card.chart.bars.length, 14);
  assert.equal(card.models.length, 2);
  assert.equal(card.source, "claude");
  assert.equal(card.iconUrl, "data:claude");

  const pending = buildProviderCard({ id: "x", name: "X", pending: true }, ctx);
  assert.equal(pending.pending, true);
  assert.equal(pending.windows.length, 0);
});

test("buildProviderCard renders row-local errors without hiding identity", () => {
  const gemini = demoSnapshot.providers.find(provider => provider.id === "gemini");
  const card = buildProviderCard(gemini, ctx);
  assert.match(card.errorText, /Sign-in expired/);
  assert.equal(card.windows.length, 0);
});

test("buildGroups puts multi-account providers first with a spend summary", () => {
  const { groups, empty, providerCount } = buildGroups(demoSnapshot, ctx);
  assert.equal(empty, false);
  assert.equal(providerCount, demoSnapshot.providers.length);
  assert.equal(groups[0].title, "Codex accounts");
  assert.equal(groups[0].cards.filter(card => card.kind === "account").length, 2);
  assert.equal(groups[0].cards.filter(card => card.kind === "spend-summary").length, 1);
  assert.equal(groups[1].title, "Other providers");
  assert.equal(groups[1].cards.length, 7);
  const account = groups[0].cards.find(card => card.kind === "account" && card.active);
  assert.equal(account.status.level, "active");
  assert.match(account.paceText, /On pace/);
  const inactive = groups[0].cards.find(card => card.kind === "account" && !card.active);
  assert.equal(inactive.status.level, "warning");
  assert.match(inactive.errorText, /Reauthentication/);
});

test("buildDashboard exposes the header and usage mode", () => {
  const dashboard = buildDashboard(demoSnapshot, ctx);
  assert.equal(dashboard.header.versionText, "v0.85.0");
  assert.equal(dashboard.header.stale, false);
  assert.equal(dashboard.usageMode, "used");
  assert.equal(dashboard.groups.length, 2);
  const stale = buildDashboard(demoSnapshot, {
    ...ctx,
    now: NOW + 3_600_000
  });
  assert.equal(stale.header.stale, true);
});

test("empty snapshots are explicit", () => {
  const dashboard = buildDashboard({ providers: [] }, ctx);
  assert.equal(dashboard.empty, true);
  assert.deepEqual(dashboard.groups, []);
});

test("buildPopup selects the requested provider and falls back sensibly", () => {
  const selected = buildPopup(demoSnapshot, { ...ctx, selectedId: "claude" });
  assert.equal(selected.selectedId, "claude");
  assert.equal(selected.tabs.find(tab => tab.selected).id, "claude");
  assert.equal(selected.card.id, "claude");

  const fallback = buildPopup(demoSnapshot, ctx);
  assert.equal(fallback.selectedId, "codex");
  assert.equal(fallback.tabs.length, demoSnapshot.providers.length);
  assert.equal(fallback.tabs.find(tab => tab.id === "codex").selected, true);
  assert.equal(fallback.tabs.find(tab => tab.id === "ollama").disabled, true);
  assert.equal(fallback.tabs.find(tab => tab.id === "claude").level, "critical");
  assert.equal(fallback.card.windows[0].suffix, "used");
});

test("header text degrades when generatedAt is missing", () => {
  const header = buildHeader({ host: {} }, { now: NOW });
  assert.equal(header.generatedText, "Updated time unavailable");
  assert.equal(header.versionText, "");
  assert.equal(header.stale, false);
});

test("providerIconUrl uses fetched icons and falls back to none", () => {
  assert.equal(providerIconUrl({ zai: "data:zai" }, "zai"), "data:zai");
  assert.equal(providerIconUrl({ zai: "" }, "zai"), "");
  assert.equal(providerIconUrl({}, "constructor"), "");
  assert.equal(providerIconUrl(undefined, "zai"), "");
});
