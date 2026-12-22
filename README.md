# Widget for CodexBar

A Firefox extension that turns a [`codexbar serve`](https://github.com/steipete/CodexBar)
dashboard into a menu-bar-style toolbar popup and a full web dashboard. It reads
the same versioned snapshot the built-in CodexBar web page uses, so it shows what
the server exposes: usage windows, resets, credits, spend, tokens, accounts,
status and errors.

An independent, unofficial client for CodexBar; not affiliated with or endorsed
by the CodexBar project.

<table>
  <tr>
    <td><img src="docs/screenshots/popup-dark.png" width="320" alt="Overview popup showing provider tabs and quota bars"></td>
    <td><img src="docs/screenshots/popup-claude.png" width="320" alt="Claude popup showing usage windows and spend history"></td>
  </tr>
</table>

![Full dashboard with synthetic account cards, provider usage and spend charts](docs/screenshots/dashboard-dark.png)

All screenshots show synthetic demo data, which uses initials in place of the
provider icons a real server supplies.

## What it shows

Information from the dashboard-v1 snapshot, laid out like the macOS CodexBar
menu and the CodexBar web page:

- **Provider tabs** with the worst-window colour as a load underline; disabled and
  still-loading providers are dimmed.
- **Identity**: plan, account email and the provider's service-status dot.
- **Every usage window**: label, used or remaining percentage, reset countdown
  (absolute time in the tooltip) and a meter. Windows the producer marks `idle`
  are hidden, as in the web page.
- **Credits and spend**: credit balance, today and last-30-days cost with an
  explicit incomplete marker, a daily-spend chart (dashed bars where requests
  were excluded), total tokens and the top models.
- **Multi-account providers**: one card per account with an active badge,
  per-account windows and the producer's pace summary; a local-spend card for the
  provider.
- **Everything else the payload allows**: partial-data warnings, row-local
  errors, `enabled: false`, `updatedAt`, stale badge, server version and the
  server's used-or-remaining preference.
- **Progressive loading**: the shell paints first, then each provider card fills
  in as its request finishes; the last snapshot paints immediately from cache.
- **Toolbar meters** for the selected provider: up to three quota bars, with
  the primary bar larger. Hover for exact percentages. Choose used, remaining,
  or the server preference in Settings; the popup and dashboard follow it too.
  Settings also lets you choose which provider leads Overview and supplies its
  toolbar meters; Automatic uses the first enabled provider with quota data.

The popup has a **Usage dashboard** entry that opens the full page, a **CodexBar
Web** entry that opens the server's own dashboard, and **Settings**.

## Install

Temporary (works immediately, no signing):

1. Clone this repository and run `npm ci` and `npm run build`, or use the unpacked source.
2. Open `about:debugging#/runtime/this-firefox`.
3. **Load Temporary Add-on…** and pick this folder's `manifest.json` or the built ZIP.
4. Pin **Widget for CodexBar** to the toolbar. Temporary add-ons are removed when Firefox closes.

Permanent: `npm run build`, then submit `dist/widget_for_codexbar-*.zip` to
[addons.mozilla.org](https://addons.mozilla.org/developers/) for signing. Firefox
release builds require a signed add-on; Waterfox and Developer Edition accept the
zip through the same temporary flow.

Requires Firefox 142+ (the manifest declares
`data_collection_permissions`, which older versions do not understand).

## Connect

Start the server with a token:

```sh
export CODEXBAR_DASHBOARD_TOKEN="$(openssl rand -hex 32)"
codexbar serve
```

Open the extension's **Settings** and enter:

- **Dashboard URL**: `http://127.0.0.1:8080`. A path prefix
  (`https://dash.example.com/codexbar`) and a full
  `…/dashboard/v1/snapshot` URL also work; query strings are dropped so a token
  can never end up in a URL.
- **Dashboard token**: the same value as `CODEXBAR_DASHBOARD_TOKEN`.
- **Refresh interval**: 1–240 minutes. The toolbar meters keep updating in the
  background; pages also refresh when opened after the interval.

`127.0.0.1` and `localhost` are allowed at install. Any other host triggers a
Firefox permission prompt when you press **Save and connect**. WebExtension match
patterns have no port field, so granting a host covers every port on that host;
the request URL still keeps the exact port.

Changing to a different origin clears the saved token instead of replaying it
against the new server, and gives up access to the old host. **Disconnect**
removes the URL, token, cache and host access.

To try the UI without a server, open `dashboard.html?demo=1` from the extension
or press **Preview sample** in Settings. The demo data is synthetic and lives in
[demo/demo-data.js](demo/demo-data.js); it is also what the render tests use.

## Security and privacy

- The token lives in `browser.storage.local` (never `sync`), is only ever sent in
  an `Authorization: Bearer` header to the configured origin, and is never
  exposed to page scripts or placed in a URL.
- `codexbar serve` is plain HTTP. On loopback that stays on the machine. Beyond
  loopback the token crosses the network in cleartext, which is why the upstream
  docs recommend a loopback bind behind a TLS-terminating reverse proxy (for
  example Caddy). The extension warns about this on the settings page.
- Provider icons are fetched from your CodexBar server, without the token, and
  cached locally. No logos ship with the extension; a provider without a served
  icon shows an initial.
- No remote code, no `innerHTML`, no inline scripts. The extension sends no
  telemetry to its developer. See [PRIVACY.md](PRIVACY.md) for data handling.

## Limitations that come from the payload

- **No pace in the dashboard snapshot.** `pace` exists only on per-account rows,
  so the popup and dashboard do not draw pace ticks or "runs out" estimates. The
  account cards show the producer's pace summary when it is present.
- **No window duration.** The snapshot carries `usedPercent`, `remainingPercent`
  and `resetAt`, but not `windowMinutes`, so nothing is inferred.
- **Balances are lossy.** A balance-only provider (for example DeepSeek) arrives
  as a single `Balance` window with no reset, and the amount is not in the
  snapshot. It renders exactly like CodexBar Web shows it: the reported 0 %
  window. The balance amount is unavailable to any dashboard client.
- **Schema v1 only.** A future `schemaVersion` is reported as an explicit error
  rather than guessed at.

## Development

```sh
npm ci
npm test          # formatting, API, merge, model, toolbar and DOM tests
npm run lint      # build, then addons-linter on the artifact: 0 errors / 0 warnings
npm run build     # dist/widget_for_codexbar-<version>.zip
```

Opt-in end-to-end check against a running server (writes nothing):

```sh
CODEXBAR_TEST_URL=http://127.0.0.1:8080 CODEXBAR_TEST_TOKEN=… \
  node --test test/live.test.mjs
```

The live test fetches the shell, real provider rows and `/cost`, runs them
through the merge and model layers, and asserts a dashboard and popup can be
built. The browser itself was verified with Waterfox 6.7.8 (Firefox 153) over
WebDriver BiDi: real `codexbar serve` data rendered in both themes, a wrong token
produced the token form, the correct token produced five provider cards, the
toolbar status updated, and the alarm was scheduled at the configured interval.

See [docs/RESEARCH.md](docs/RESEARCH.md) for the captured API contract and the
behaviour of the upstream web dashboard, and [AGENTS.md](AGENTS.md) for the
architecture and the traps that cost time.

For Mozilla signing and listing prerequisites, see [docs/AMO.md](docs/AMO.md).

## Layout

| File | Role |
| --- | --- |
| `manifest.json` | MV3 manifest, optional host permissions, toolbar action |
| `background.js` | The only network client: refresh, progressive merge, cache, toolbar, alarm |
| `lib/api.js` | Endpoint normalisation, dashboard-v1 client, error taxonomy |
| `lib/merge.js` | Shell/cache merge, provider replacement and cost normalisation |
| `lib/page.js` | Demo state and refresh rules shared by the popup and dashboard |
| `lib/toolbar.js` | Selected-provider quota meters for the Firefox toolbar |
| `lib/format.js` | Duration, reset, percent, money and token formatting |
| `lib/model.js` | Snapshot → view model for the dashboard and the popup |
| `lib/dom.js` | Dumb DOM renderers (no wording or layout decisions) |
| `popup.html/.css/.js` | Menu-card popup and provider tabs |
| `dashboard.html/.css/.js` | Full web-dashboard parity page |
| `options.html/.css/.js` | Endpoint, token, interval, permission and cache controls |
| `guard.js` | Classic error guard so a startup failure is visible, not blank |
| `demo/demo-data.js` | Synthetic snapshot and cost payloads for `?demo=1` and tests |

## Attribution

The dashboard layout, card structure and colour tokens are adapted from the
built-in CodexBar web dashboard in [steipete/CodexBar](https://github.com/steipete/CodexBar)
(MIT, Copyright © 2026 Peter Steinberger). Provider logos belong to
their respective owners and are not part of this repository or the package.

Widget for CodexBar is MIT licensed; see [LICENSE.md](LICENSE.md) and [NOTICE.md](NOTICE.md).
