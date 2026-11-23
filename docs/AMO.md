# Firefox Add-ons submission

The extension is not yet listed or signed by Mozilla.

## Before submitting

- **Resolve remote HTTP.** Mozilla's [add-on policies](https://extensionworkshop.com/documentation/publish/add-on-policies/)
  require encryption when transporting data remotely. The extension currently
  allows plain HTTP to remote/LAN hosts for compatibility with `codexbar serve`.
  Before submission, determine whether Mozilla accepts an exception for this
  use case or require HTTPS for non-loopback endpoints. Loopback and remote
  endpoints should be assessed separately; do not assume an exception.
- **Review the data declaration.** `manifest.json` currently declares
  `data_collection_permissions: none`. The extension sends the user's bearer
  token to their configured server, which may be remote. Check Mozilla's
  [data-consent guidance](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)
  and confirm the correct declaration for that transmission before submitting.
  The absence of developer telemetry alone does not settle this question.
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

## Submit

1. Run `npm ci`, `npm test`, `npm run lint` and `npm run build`.
2. Sign in to the [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/),
   select **Submit a New Add-on**, then **On this site** for an AMO listing.
3. Upload `dist/codexbar_web-0.1.0.zip`, complete validation, the privacy and
   listing fields, and reviewer notes, then submit.
4. Address any review feedback. Mozilla signs the approved package. For private
   self-distribution instead, choose **On your own** and download the signed
   XPI; automatic updates require an update manifest.

The package currently ships readable source files without bundling or
minification. Mozilla requires an additional source submission for generated,
bundled or minified code; see its
[source-code requirements](https://extensionworkshop.com/documentation/publish/source-code-submission/)
if the build process changes or a reviewer requests it.
