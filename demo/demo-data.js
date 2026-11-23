/**
 * Synthetic snapshot used by `?demo=1`, the options page preview and the render
 * tests. It is shaped like a real dashboard-v1 payload, including the awkward
 * parts: a multi-account provider, an idle window, a row-local error, a balance
 * provider, warnings and incomplete cost data. No real account data.
 */

const NOW = Date.now() - 42_000;
const iso = milliseconds => new Date(milliseconds).toISOString();

function windowOf(kind, label, used, resetMinutes, extra = {}) {
  return {
    kind,
    label,
    usedPercent: used,
    remainingPercent: Math.max(0, 100 - used),
    resetAt: resetMinutes === null ? null : iso(NOW + resetMinutes * 60_000),
    ...extra
  };
}

export const demoSnapshot = {
  schemaVersion: 1,
  generatedAt: iso(NOW),
  staleAfterSeconds: 900,
  host: {
    codexBarVersion: "0.85.0",
    refreshIntervalSeconds: 300,
    usageBarsShowUsed: true
  },
  providers: [
    {
      id: "codex",
      name: "Codex",
      enabled: true,
      source: "oauth",
      status: null,
      identity: { accountEmail: "dev@example.com", plan: "Pro 5x" },
      windows: [windowOf("weekly", "Weekly", 67, 2_898)],
      credits: { remaining: 0, unit: "credits" },
      cost: { todayUSD: null, last30DaysUSD: 0 },
      display: { accentColor: "#49A3B0", sortKey: 0, priority: "normal" },
      error: null,
      updatedAt: iso(NOW - 48_000)
    },
    {
      id: "claude",
      name: "Claude",
      enabled: true,
      source: "claude",
      status: { level: "ok", label: "Operational", updatedAt: iso(NOW - 120_000) },
      identity: { accountEmail: "dev@example.com", plan: "Pro" },
      windows: [
        windowOf("session", "Session", 100, 132),
        windowOf("weekly", "Weekly", 26, 7_331),
        windowOf("claude-weekly-scoped-fable", "Fable only", 0, 7_331, { idle: true })
      ],
      credits: null,
      cost: {
        todayUSD: 105.9015819,
        last30DaysUSD: 489.7788463,
        todayIncompleteRequestCount: 2
      },
      display: { accentColor: "#CC7C5E", sortKey: 30, priority: "normal" },
      error: null,
      warnings: ["model-breakdown-unavailable"],
      updatedAt: iso(NOW - 20_000)
    },
    {
      id: "zai",
      name: "z.ai / GLM",
      enabled: true,
      source: "api",
      status: null,
      identity: { accountEmail: "Coding Plan", plan: "Lite" },
      windows: [windowOf("session", "5-hour", 0, null), windowOf("weekly", "Weekly", 100, 2_176)],
      credits: null,
      cost: null,
      display: { accentColor: "#E85A6A", sortKey: 140, priority: "normal" },
      error: null,
      updatedAt: iso(NOW - 600_000)
    },
    {
      id: "mistral",
      name: "Mistral",
      enabled: true,
      source: "web",
      status: null,
      identity: { accountEmail: null, plan: "API spend: €130.04 this month" },
      windows: [windowOf("mistral-monthly-plan", "Monthly Plan", 45.981654682, 10_845)],
      credits: null,
      cost: null,
      display: { accentColor: "#FF5229", sortKey: 380, priority: "normal" },
      error: null,
      updatedAt: iso(NOW - 900_000)
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      enabled: true,
      source: "api",
      status: null,
      identity: { accountEmail: "Standard", plan: null },
      windows: [windowOf("session", "Balance", 0, null)],
      credits: null,
      cost: null,
      display: { accentColor: "#4D6BFE", sortKey: 390, priority: "normal" },
      error: null,
      updatedAt: iso(NOW - 700_000)
    },
    {
      id: "codex-managed",
      name: "Codex accounts",
      enabled: true,
      source: "managed",
      status: null,
      identity: { accountEmail: null, plan: null },
      windows: [],
      credits: null,
      cost: { todayUSD: 12.5, last30DaysUSD: 210.25 },
      display: { accentColor: "#49A3B0", sortKey: 20, priority: "normal" },
      error: null,
      updatedAt: iso(NOW - 90_000),
      accounts: [
        {
          id: "codex-managed:one",
          label: "Account 1",
          active: true,
          identity: { accountEmail: "one@example.com", plan: "Pro" },
          windows: [windowOf("weekly", "Weekly", 41, 4_200)],
          pace: {
            secondary: {
              summary: "On pace | Expected 39% used | Lasts until reset",
              willLastToReset: true
            }
          },
          error: null,
          updatedAt: iso(NOW - 90_000)
        },
        {
          id: "codex-managed:two",
          label: "Account 2",
          active: false,
          identity: { accountEmail: null, plan: null },
          windows: [windowOf("weekly", "Weekly", 88, 1_200)],
          pace: null,
          error: "Reauthentication required.",
          updatedAt: iso(NOW - 300_000)
        }
      ]
    },
    {
      id: "ollama",
      name: "Ollama",
      enabled: false,
      source: "local",
      status: null,
      identity: null,
      windows: [],
      credits: null,
      cost: null,
      display: { accentColor: "#7A827D", sortKey: 999, priority: "low" },
      error: null,
      updatedAt: null
    },
    {
      id: "gemini",
      name: "Gemini",
      enabled: true,
      source: "web",
      status: null,
      identity: null,
      windows: [],
      credits: null,
      cost: null,
      display: { accentColor: "#4285F4", sortKey: 60, priority: "normal" },
      error: { message: "Sign-in expired. Reconnect Gemini in CodexBar." },
      updatedAt: iso(NOW - 3_600_000)
    }
  ]
};

function dayOffset(days) {
  const date = new Date(NOW - days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

export const demoCost = [
  {
    provider: "claude",
    reportingPeriod: "rolling:30",
    historyLabel: "Last 30 days",
    totals: { totalCost: 489.7788463, totalTokens: 2_140_000_000 },
    last30DaysCostUSD: 489.7788463,
    sessionCostUSD: 3.21,
    currencyCode: "USD",
    daily: Array.from({ length: 14 }, (_, index) => {
      const daysAgo = 13 - index;
      const cost = [42.1, 0, 18.4, 63.2, 55.5, 12.2, 0, 8.8, 91.3, 72.6, 101.4, 47.9, 89.55, 105.9][index];
      return {
        date: dayOffset(daysAgo),
        totalCost: cost,
        totalTokens: Math.round(cost * 4_800_000),
        incompleteRequestCount: index === 10 ? 2 : 0,
        modelsUsed: ["claude-opus-5-5", "claude-sonnet-5-5"],
        modelBreakdowns: [
          { modelName: "claude-opus-5-5", cost: cost * 0.62, totalTokens: Math.round(cost * 2_900_000) },
          { modelName: "claude-sonnet-5-5", cost: cost * 0.38, totalTokens: Math.round(cost * 1_900_000) }
        ]
      };
    })
  },
  {
    provider: "codex-managed",
    reportingPeriod: "rolling:30",
    historyLabel: "Last 30 days",
    totals: { totalCost: 210.25, totalTokens: 940_000_000 },
    last30DaysCostUSD: 210.25,
    sessionCostUSD: 12.5,
    currencyCode: "USD",
    daily: Array.from({ length: 6 }, (_, index) => ({
      date: dayOffset(5 - index),
      totalCost: [4.2, 0, 11.8, 22.4, 9.9, 12.5][index],
      totalTokens: [20_000_000, 0, 60_000_000, 120_000_000, 48_000_000, 66_000_000][index],
      incompleteRequestCount: 0,
      modelBreakdowns: [
        { modelName: "gpt-5-codex", cost: [4.2, 0, 11.8, 22.4, 9.9, 12.5][index] * 0.8, totalTokens: 40_000 }
      ]
    }))
  },
  {
    provider: "codex",
    reportingPeriod: "rolling:30",
    historyLabel: "Last 30 days",
    totals: { totalCost: 0, totalTokens: 0 },
    last30DaysCostUSD: 0,
    sessionCostUSD: 0,
    currencyCode: "USD",
    daily: []
  }
];
