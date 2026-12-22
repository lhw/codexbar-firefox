# Publishing to Firefox Add-ons

The extension is listed at
[addons.mozilla.org](https://addons.mozilla.org/firefox/addon/widget-for-codexbar/).
Version 0.2.0 was the first public listing.

## Listing requirements

- **Remote HTTP.** Mozilla's [add-on policies](https://extensionworkshop.com/documentation/publish/add-on-policies/)
  require encryption when transporting data remotely. The extension allows plain
  HTTP to LAN hosts because `codexbar serve` offers nothing else, and Settings
  warns about it. Version 0.2.0 was published with this behaviour; a later
  review could still question it.
- **Authentication disclosure.** `manifest.json` declares required
  `authenticationInfo`, because the extension sends a bearer token to the
  user-configured server. Firefox presents required data permissions during
  installation. Confirm this classification with Mozilla if the reviewer's
  interpretation of a user-operated server differs. See Mozilla's
  [data-consent guidance](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).
- **Privacy policy.** Review and publish [PRIVACY.md](../PRIVACY.md), and include
  its URL or text in the listing. Mozilla requires a privacy policy when data is
  transmitted from the user's device.
- **Reviewer access.** Include instructions for the built-in sample dashboard
  and, if needed, a temporary test server and test token. Never submit a real
  personal token. The popup can be previewed at `popup.html?demo=1`, and Settings
  includes a **Preview sample** button for the full dashboard.
- **Listing details.** Prepare a clear description, support contact, category,
  license and screenshots; explain that a separately configured CodexBar server
  is required.
- **Name and assets.** This is an independent client, not an official CodexBar
  release. Attribution under the upstream MIT licence does not grant trademark
  rights. No provider logos are packaged; they are loaded from the user's own
  server. Ask the CodexBar maintainer if unsure about the extension name.

## Release a new version

1. Bump the version in `manifest.json`, `package.json` and `package-lock.json`.
2. Run `npm ci`, `npm test` and `npm run lint`; lint also builds the ZIP.
3. Push, wait for CI, and create a GitHub release with notes.
4. In the [Developer Hub](https://addons.mozilla.org/developers/), choose
   **Upload New Version** and upload `dist/widget_for_codexbar-<version>.zip`.
5. When Mozilla publishes it, attach the signed XPI to the GitHub release.

The package currently ships readable source files without bundling or
minification. Mozilla requires an additional source submission for generated,
bundled or minified code; see its
[source-code requirements](https://extensionworkshop.com/documentation/publish/source-code-submission/)
if the build process changes or a reviewer requests it.
