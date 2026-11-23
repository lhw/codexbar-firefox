import test from "node:test";
import assert from "node:assert/strict";
import {
  applyProvider,
  badgeFor,
  isStale,
  mergeCost,
  mergeShell,
  normalizeCostRow,
  providerErrorRow,
  worstUsed
} from "../lib/merge.js";
import { levelForUsed } from "../lib/format.js";

const shell = {
  schemaVersion: 1,
  generatedAt: "2026-11-23T12:00:00Z",
  staleAfterSeconds: 900,
  host: { codexBarVersion: "0.85.0", refreshIntervalSeconds: 300, usageBarsShowUsed: true },
  providers: [
    { id: "codex", name: "Codex", enabled: true, display: { sortKey: 0 } },
    { id: "claude", name: "Claude", enabled: true, display: { sortKey: 30 } }
  ]
};

const cached = {
  ...shell,
  providers: [
    {
      id: "codex",
      name: "Codex",
      enabled: true,
      display: { sortKey: 0 },
      windows: [{ kind: "weekly", label: "Weekly", usedPercent: 42 }]
    }
  ]
};

test("mergeShell keeps cached rows and marks the rest pending", () => {
  const merged = mergeShell(shell, cached);
  assert.equal(merged.providers[0].windows[0].usedPercent, 42);
  assert.equal(merged.providers[0].pending, undefined);
  assert.equal(merged.providers[1].pending, true);
  assert.deepEqual(merged.providers.map(row => row.id), ["codex", "claude"]);
});

test("mergeShell without a cache marks every row pending", () => {
  const merged = mergeShell(shell, null);
  assert.equal(merged.providers.every(row => row.pending), true);
});

test("applyProvider replaces in place and clears transient flags", () => {
  const pending = mergeShell(shell, null);
  const next = applyProvider(pending, {
    id: "claude",
    name: "Claude",
    enabled: true,
    display: { sortKey: 30 },
    windows: [{ kind: "session", label: "Session", usedPercent: 100 }],
    pending: true
  });
  assert.deepEqual(next.providers.map(row => row.id), ["codex", "claude"]);
  assert.equal(next.providers[1].pending, undefined);
  assert.equal(next.providers[1].windows[0].usedPercent, 100);
  assert.equal(next.providers[0].pending, true);
});

test("providerErrorRow keeps the identity of the row but drops stale data", () => {
  const row = providerErrorRow(
    { id: "gemini", name: "Gemini", enabled: true, display: { sortKey: 60 } },
    "Sign-in expired."
  );
  assert.equal(row.id, "gemini");
  assert.equal(row.windows.length, 0);
  assert.equal(row.error.message, "Sign-in expired.");
  assert.equal(row.failed, true);
});

test("normalizeCostRow keeps cost, tokens, incomplete days and sorted models", () => {
  const row = normalizeCostRow({
    provider: "claude",
    historyLabel: "Last 30 days",
    totals: { totalCost: 12.5, totalTokens: 42_000 },
    last30DaysCostUSD: 12.5,
    sessionCostUSD: 1.25,
    currencyCode: "USD",
    daily: [
      {
        date: "2026-11-22",
        totalCost: 4.5,
        totalTokens: 2_100,
        incompleteRequestCount: 2,
        modelBreakdowns: [
          { modelName: "sonnet", cost: 1.5, totalTokens: 900 },
          { modelName: "opus", cost: 3.0, totalTokens: 1_200 }
        ]
      },
      { date: "bad", totalCost: "nope" }
    ]
  });
  assert.equal(row.daily.length, 2);
  assert.equal(row.daily[0].incomplete, 2);
  assert.deepEqual(row.daily[0].models.map(model => model.name), ["opus", "sonnet"]);
  assert.equal(row.totals.cost, 12.5);
});

test("mergeCost indexes by provider and ignores junk rows", () => {
  const map = mergeCost([
    { provider: "claude", totals: { totalCost: 1, totalTokens: 2 }, daily: [] },
    { provider: "codex", totals: { totalCost: 0, totalTokens: 0 }, daily: [] },
    { nope: true },
    null
  ]);
  assert.deepEqual(Object.keys(map), ["claude", "codex"]);
  assert.equal(map.claude.totals.cost, 1);
});

const usageSnapshot = {
  providers: [
    {
      id: "codex",
      name: "Codex",
      enabled: true,
      windows: [{ usedPercent: 12 }, { usedPercent: 55, idle: true }]
    },
    { id: "claude", name: "Claude", enabled: true, windows: [{ usedPercent: 96 }] },
    { id: "ollama", name: "Ollama", enabled: false, windows: [{ usedPercent: 100 }] }
  ]
};

test("worstUsed ignores idle windows and disabled providers", () => {
  const worst = worstUsed(usageSnapshot);
  assert.equal(worst.used, 96);
  assert.equal(worst.provider.id, "claude");
});

test("badgeFor produces a percentage and a level colour", () => {
  const badge = badgeFor(usageSnapshot);
  assert.equal(badge.text, "96");
  assert.equal(badge.level, "critical");
  assert.equal(badge.color, "#c63d3d");
  assert.match(badge.title, /Claude: 96% used/);

  assert.deepEqual(badgeFor({ providers: [] }), {
    text: "",
    color: "#49a3b0",
    title: "CodexBar"
  });
});

test("levelForUsed is shared with the model", () => {
  assert.equal(levelForUsed(80), "warning");
  assert.equal(levelForUsed(95), "critical");
});

test("isStale compares generatedAt with staleAfterSeconds", () => {
  const now = Date.parse("2026-11-23T12:20:00Z");
  assert.equal(isStale({ generatedAt: "2026-11-23T12:00:00Z", staleAfterSeconds: 900 }, now), true);
  assert.equal(
    isStale({ generatedAt: "2026-11-23T12:10:00Z", staleAfterSeconds: 900 }, now),
    false
  );
  assert.equal(isStale(null, now), false);
});
