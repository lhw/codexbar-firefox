# Working on Widget for CodexBar

Notes for agents and contributors. The README is for people installing the
extension; this file is about changing it safely.

## What this is

A Firefox MV3 extension that displays a [`codexbar serve`](https://github.com/steipete/CodexBar)
dashboard. It is a pure client of the documented dashboard-v1 snapshot plus the
raw `/cost` route. It never talks to AI providers and holds no provider
credentials — only the optional dashboard bearer token.

Two surfaces share one model:

- `popup.html` — a 368 px menu card that imitates the macOS CodexBar menu
  (provider tab strip, one selected provider, wallet and spend metrics).
- `dashboard.html` — a faithful port of the built-in CodexBar web dashboard
  (responsive card grid, account groups, stale badge, usage-display control).
- `options.html` — endpoint, token, refresh interval, permission and cache.

`?demo=1` renders synthetic data from `demo/demo-data.js` with no background
page, which is how screenshots and manual visual checks are done.

## Architecture

`background.js` is the only place that performs network I/O. Pages send runtime
messages and receive `{type: "state"}` broadcasts. `state` never contains the
token; pages only see `hasToken`.

```
snapshot shell (?detail=shell) ──► mergeShell(cached) ──► publish pending rows
        │                                      │
        ├─ per provider (?provider=<id>) ──────► applyProvider → publish/persist
        └─ /cost ──────────────────────────────► mergeCost → publish/persist

pages: state ──► buildDashboard/buildPopup (lib/model.js) ──► render* (lib/dom.js)
```

Data flow rules:

1. **All display strings, ordering, colours and bar widths come from
   `lib/model.js`.** `lib/dom.js` only creates elements; if you add wording, add
   it to the model and a test for it.
2. **Progressive refresh mirrors the web page.** Shell first, cached rows kept,
   unknown rows marked `pending`, provider requests run with a concurrency of 4,
   each success/failure is published and persisted separately. `merge.js` is pure
   and unit tested; do not move that logic into `background.js`.
3. **Cost history is optional.** A `/cost` failure must never block the snapshot
   render, exactly like the upstream page.
4. **A token is never replayed to a new origin.** Changing the endpoint clears
   `settings.token`; `test-connection` only falls back to the saved token when the
   URL matches.
5. **No `innerHTML`.** Text goes through `textContent`; SVG via
   `createElementNS`. Provider icons are never packaged: `background.js` fetches
   `/icons/ProviderIcon-<id>.svg` without the token and passes pages a `data:` URL,
   used only as a CSS `mask` filled with the accent colour. Firefox blanks
   cross-origin masks, so do not point the mask at the server.
6. **Freshness** is `generatedAt + staleAfterSeconds` (`isStale`), recomputed
   every second without a full render; relative countdowns re-render every
   10–20 s.

## External contract

Read `docs/RESEARCH.md` before touching the API or model. The short version:

- `GET /dashboard/v1/snapshot` and `?detail=shell` / `?provider=<id>` with
  `Authorization: Bearer <token>`, `Cache-Control: no-store`.
- `401` → token form, `504`/`502`/`503` → "still building", `404` → wrong URL,
  network error → unreachable message.
- `schemaVersion === 1`; provider rows carry `windows[]`, `identity`, `credits`,
  `cost`, `display`, optional `accounts`, `warnings`, `error`.
- Window keys: `kind`, `label`, `usedPercent`, `remainingPercent`, optional
  `resetAt`, optional `idle` (hide). There is **no** `windowMinutes` and **no**
  `pace` at provider level. Do not invent either.
- `host.usageBarsShowUsed` decides used vs remaining filling; per-page override
  is stored under `ui.usageDisplay`.
- Cost rows: `daily[].totalCost`, `totalTokens`, `incompleteRequestCount`,
  `modelBreakdowns[]`.

Recapture the contract from a real server when the CLI changes:

```sh
CODEXBAR_DASHBOARD_TOKEN=… codexbar serve --port 8099 &
curl -H 'Authorization: Bearer …' localhost:8099/dashboard/v1/snapshot?detail=shell
curl -H 'Authorization: Bearer …' 'localhost:8099/dashboard/v1/snapshot?provider=claude'
curl -H 'Authorization: Bearer …' localhost:8099/cost
```

Never commit captured snapshots: they contain real emails and spend. Build
fixtures by hand from the schema, as `demo/demo-data.js` does.

## Test and build

```sh
npm install
npm test                 # node --test test/*.test.mjs
npm run lint             # build + addons-linter on the zip: keep 0 warnings
npm run build            # build.sh -> clean dist/widget_for_codexbar-*.zip
```

`test/live.test.mjs` is skipped unless `CODEXBAR_TEST_URL` (and usually
`CODEXBAR_TEST_TOKEN`) is set. It exercises the real shell, provider and cost
routes through client → merge → model.

`npm test` covers formatting, endpoint normalisation, HTTP error mapping,
progressive merge, cost normalisation, badge, model, and DOM rendering with
happy-dom. happy-dom is deliberately lenient, so DOM changes also need the real
browser check below.

## Real-browser check (Waterfox / Firefox)

This is how the extension was verified end to end. It avoids installing anything
into the user's real profile.

1. Create a throwaway profile and drop the unpacked extension in it:

   ```sh
   P=/tmp/wf-profile
   mkdir -p "$P/extensions/codexbar-web@lhw"
   rsync -a --exclude node_modules --exclude research --exclude test \
     --exclude dist --exclude .git ./ "$P/extensions/codexbar-web@lhw/"
   cat > "$P/user.js" <<'EOF'
   user_pref("xpinstall.signatures.required", false);
   user_pref("extensions.autoDisableScopes", 0);
   user_pref("browser.shell.checkDefaultBrowser", false);
   user_pref("browser.startup.page", 0);
   EOF
   ```

2. Launch headless with a startup URL, then read the generated UUID from
   `$P/prefs.js` → `extensions.webextensions.uuids`:

   ```sh
   /Applications/Waterfox.app/Contents/MacOS/waterfox --headless --no-remote \
     -profile "$P" --remote-debugging-port=9222 about:blank
   ```

3. Drive it over **WebDriver BiDi** at `ws://127.0.0.1:9222/session`
   (`session.new`, `browsingContext.getTree`, `script.evaluate`,
   `browsingContext.captureScreenshot`, `session.end`). There is no CDP.

Pitfalls learned the hard way:

- **CLI `--screenshot` fires before async module init**, so pages look blank.
  Use BiDi and poll for a rendered selector.
- **A BiDi session survives a closed WebSocket**; a later `session.new` fails
  with `invalid session id`. Restart the browser or reuse the one session.
- **Navigating from `about:blank` to `moz-extension://` is refused.** Launch
  with the extension URL, or navigate between extension pages in the same run.
- **Light/dark screenshots:** `emulation.setEmulatedMedia` is not implemented in
  this Waterfox build; set `layout.css.prefers-color-scheme.content-override`
  (`1` light, `0` dark) in the profile instead.
- **happy-dom accepts `el(doc, \`dot ok\`)`; Firefox throws.** That bug shipped
  once because the element helper takes `(doc, tag, className, text)`. Always
  render once in a real engine.
- Use `?demo=1` for screenshots. Never copy a live dashboard image into the repo;
  it contains account emails and spend.

## Manifest and permissions

- `background.type: "module"` needs Firefox 128+; `data_collection_permissions`
  needs 140+ (142+ on Android), hence `strict_min_version: "142.0"`. The manifest
  declares required `authenticationInfo` for the dashboard token sent to the
  user-configured server; no token or telemetry goes to the extension developer.
- `127.0.0.1` and `localhost` are in `host_permissions`; everything else is in
  `optional_host_permissions` and requested from the options page inside a user
  gesture.
- **Match patterns do not accept ports.** `normalizeEndpoint` derives the
  permission pattern from `protocol + hostname`, keeping the port only in request
  URLs. Passing `http://host:8080/*` to `permissions.contains` silently returns
  false and blocks every save.
- The token is stored in `storage.local`; `storage.sync` is deliberately not used.
- Keep the manifest free of remote code; the built-in guard is a classic local
  script because MV3 forbids inline scripts.

## Storage keys

| Key | Contents |
| --- | --- |
| `settings` | `baseUrl`, `webUrl`, `originPattern`, `token`, `refreshMinutes` |
| `cache` | `{baseUrl, snapshot, cost, fetchedAt}` — `pending` rows stripped |
| `icons` | `{baseUrl, version, items}` — `data:` URLs by provider id, `""` when the server has none; reset per CodexBar version |
| `ui.selectedProvider` | Last popup tab (provider id) |
| `ui.usageDisplay` | `server`, `used` or `remaining` |
| `ui.overviewProvider` | Provider displayed first and tracked while Overview is selected; absent means automatic |

## Known product limits

- Balance-only providers have no amount in the snapshot; they render as the
  reported `Balance` window, same as CodexBar Web.
- Provider-level pace is absent from the payload, so no pace ticks.
- Demo mode has no server, so it shows letter tiles instead of provider icons.
- The macOS popup's "Add Account", "Status Page" and "Quit" actions have no
  extension equivalents. The footer links to the full dashboard, the server's own
  web UI and settings.
