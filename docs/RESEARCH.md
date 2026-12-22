# Research: what "CodexBar Web" exposes

Everything below was verified against CodexBar 0.85.0 (the installed CLI) and the
upstream sources on `steipete/CodexBar@main` on 2026-11-23.

## The endpoint the extension targets

`codexbar serve` starts a plain-HTTP server with a self-contained web dashboard
and a versioned snapshot API. The extension talks to that server, not to the
provider websites, and holds no provider cookies.

| Route | Auth | Purpose |
| --- | --- | --- |
| `GET /dashboard/v1/snapshot` | `Authorization: Bearer <token>` | Complete snapshot (all providers) |
| `GET /dashboard/v1/snapshot?detail=shell` | same | Config-only rows (`id`, `name`, `enabled`, `display`), fast |
| `GET /dashboard/v1/snapshot?provider=<id>` | same | One provider, full row |
| `GET /cost` | same token on non-loopback | Cost rows with per-day history |
| `GET /` | never | Built-in web dashboard (no account data) |
| `GET /icons/ProviderIcon-<id>.svg` | never | Provider logos used by the web UI; `alibabatokenplan`, `azureopenai`, `moonshot` and `openai` reuse another provider's file; unknown ids are `404` |
| `GET /health` | never | Liveness |

The dashboard route fails closed: with no token configured, every request is
`401`. Loopback `/usage` and `/cost` are unauthenticated; a non-loopback bind
gates all data routes. The token is read only from the `Authorization` header,
never from a query string. Every dashboard response is `Cache-Control: no-store`.

Observed locally:

```
$ curl -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8099/dashboard/v1/snapshot
401
$ curl -H 'Authorization: Bearer testtoken' .../dashboard/v1/snapshot
200
$ curl .../dashboard/v1/snapshot?detail=shell
200   (rows have id/name/enabled/display only, no schemaVersion drift)
$ curl .../dashboard/v1/snapshot?provider=claude
200   (one full row)
```

## Snapshot schema v1

From `Sources/CodexBarCLI/DashboardPayloads.swift` and captured payloads:

```jsonc
{
  "schemaVersion": 1,
  "generatedAt": "2026-11-23T09:38:20Z",
  "staleAfterSeconds": 900,
  "host": {
    "codexBarVersion": "0.85.0",
    "refreshIntervalSeconds": 300,   // 0 for the one-shot `codexbar dashboard`
    "usageBarsShowUsed": true        // server fill preference
  },
  "providers": [{
    "id": "claude",
    "name": "Claude",
    "enabled": true,
    "source": "claude",
    "status": null,                  // {level, label, updatedAt} when status pages were fetched
    "identity": { "accountEmail": "…", "plan": "Pro" },
    "windows": [{
      "kind": "session",
      "label": "Session",
      "usedPercent": 100,
      "remainingPercent": 0,
      "resetAt": "2026-11-23T11:50:00Z", // optional
      "idle": true                      // optional, only when true
    }],
    "credits": { "remaining": 0, "unit": "credits" },
    "cost": {
      "todayUSD": 105.90,
      "last30DaysUSD": 489.77,
      "todayIncompleteRequestCount": 2,          // optional
      "last30DaysIncompleteRequestCount": 5      // optional
    },
    "display": { "accentColor": "#CC7C5E", "sortKey": 30, "priority": "normal" },
    "error": { "message": "…" },     // row-local failure
    "updatedAt": "2026-11-23T09:38:20Z",
    "accounts": [{                   // additive, only for managed Codex / Claude swap
      "id": "…", "label": "Account 1", "active": true,
      "identity": { "accountEmail": null, "plan": null },
      "windows": [ … ], "pace": { "secondary": { "summary": "…", … } },
      "error": null, "updatedAt": "…"
    }],
    "accountsError": "…",            // optional
    "warnings": ["model-breakdown-unavailable"] // optional
  }]
}
```

Notes that shaped the UI:

- **No pace in the dashboard payload.** `pace` is only present on per-account
  rows. The web UI does not render pace, so neither do we; inventing an
  elapsed-time estimate from `windowMinutes` (which the snapshot does not carry)
  would be fabrication.
- **No window duration.** Only `usedPercent`, `remainingPercent` and `resetAt`.
  The reset countdown is the only time signal available.
- **Balances are lossy.** A balance provider (DeepSeek) arrives as one window
  labelled `Balance` with no `resetAt`; the amount is not in the snapshot. The
  web UI renders it as a 100 % bar. We match web and say so in the README.
- **`idle: true` windows must be hidden.** The producer marks a whole idle model
  family; a zero percentage alone cannot be distinguished from "never reported".
- **`display.sortKey` is the order.** The web UI sorts by it on every render.
- **`host.usageBarsShowUsed`** decides whether bars fill with used or remaining.
  Each page may override it locally, persisted in `codexbar.dashboard.usageDisplay`.

## Cost route

`GET /cost` returns an array, one row per provider:

```jsonc
{
  "provider": "claude",
  "reportingPeriod": "rolling:30",
  "historyLabel": "Last 30 days",
  "totals": { "totalCost": 489.77, "totalTokens": 123456789 },
  "last30DaysCostUSD": 489.77,
  "sessionCostUSD": 3.21,
  "daily": [{
    "date": "2026-11-23",
    "totalCost": 89.55,
    "totalTokens": 514790071,
    "inputTokens": 2428,
    "outputTokens": 870379,
    "cacheReadTokens": 298562798,
    "cacheCreationTokens": 3915720,
    "incompleteRequestCount": 0,        // present when > 0
    "modelsUsed": ["claude-opus-5-5", "claude-sonnet-5-5"],
    "modelBreakdowns": [{ "modelName": "claude-sonnet-5-5", "cost": 67.18, "totalTokens": 396554236 }]
  }],
  "coverage": { "priced": 0, "unpriced": 0, "estimated": 0, "unmetered": 0 }
}
```

The built-in UI uses only `daily[].totalCost` + `daily[].incompleteRequestCount`
for its 30-day chart. We also show total tokens and the top three models, since
the web payload allows it.

## How the built-in web UI behaves (the parity target)

The built-in page was captured from a local `codexbar serve` while researching; it
is not committed because a live snapshot contains account data. Behaviours worth
copying:

1. Paint the cached snapshot from `localStorage` immediately, marked **Stale**,
   then fetch.
2. Fetch `?detail=shell` first, merge cached rows, mark unknown rows pending, then
   fetch every provider concurrently (`Promise.allSettled`), replacing rows as
   they finish. Persist after each step.
3. Fetch `/cost` independently; a failure never blocks the snapshot render.
4. `401` → token form; `504` → "server is still building its first snapshot";
   other errors → error notice with Retry. Cached data stays visible.
5. `refreshSeconds = max(host.refreshIntervalSeconds, 15)`; fresh/stale is
   recomputed every second against `generatedAt + staleAfterSeconds`.
6. Provider icon comes from `/icons/ProviderIcon-<id>.svg`, masked to the accent
   colour; fall back to a coloured dot.
7. `sortKey` ascending; providers with `accounts` become their own titled group
   with one card per account plus a local-spend card; the rest go into an
   "Other providers" group.
8. Usage display: Follow server / Used / Remaining; labels and bar widths follow
   it, but warning thresholds always use consumption.
9. Worst-window levels: `>= 95` critical, `>= 80` warning, otherwise ok.
10. An error row is still rendered with its identity and windows; errors never
    hide healthy rows.

## Design decision: popup + full page

macOS CodexBar is a menu-bar status item; Firefox's equivalent is a toolbar
button with a popup, so the extension ships:

- a compact **popup** laid out like the mac menu card: provider tab strip with
  load underlines, plan/email, one row per window with percentage and reset
  countdown, credits/cost, a 14-day spend sparkline, footer actions;
- a **full dashboard tab** that is a faithful port of the built-in CodexBar web
  dashboard (same card grid, grouping, stale badge, usage-display control, cost
  charts);
- a **toolbar badge** with the worst used percentage, the closest analogue of the
  mac status-item reading.

## Permissions and transport

- All networking happens in the background event page, so pages never need CORS
  exemptions of their own. Host permissions for `127.0.0.1` / `localhost` are
  granted at install; any other endpoint is requested at runtime from the options
  page via `permissions.request`.
- **WebExtension match patterns have no port field.** A pattern such as
  `http://127.0.0.1:8080/*` is not valid and `permissions.contains` silently
  returns `false`. The extension derives the pattern from `protocol + hostname`
  and keeps the port only in request URLs, so granting a host covers all its
  ports.
- The token is stored in `browser.storage.local` (never `sync`), is never sent to
  content scripts, and is never included in a URL. Plain HTTP is a real risk;
  the options page warns and the README points at the upstream reverse-proxy
  recipe. Changing the endpoint clears the saved token so it is never replayed to
  a different origin.
- No remote code, no `<script>` injection, no `innerHTML` anywhere.

## Verification performed

- `npm test`: 52 Node tests, 51 passing and the opt-in live test skipped.
- `npm run lint`: web-ext/addons-linter reports 0 errors, 0 notices, 0 warnings.
- Live test against CodexBar 0.85.0: shell (5 providers), per-provider rows
  (`?provider=…`) and `/cost` (2 rows, 7 daily points) parsed and rendered.
- Real Firefox engine (Waterfox 6.7.8 / Firefox 153) via WebDriver BiDi: the
  extension loaded, the 127.0.0.1 host permission resolved, a wrong token set
  `authRequired` with the token form, the correct token produced the five
  providers, the toolbar badge read `100` with the title
  `CodexBar — Claude: 100% used`, and the refresh alarm was scheduled at 5
  minutes. Dashboard and popup rendered in both colour schemes from `?demo=1`.

