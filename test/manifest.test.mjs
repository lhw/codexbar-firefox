import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("extension CSP permits HTTP endpoints without permitting remote scripts", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  const policy = manifest.content_security_policy.extension_pages;
  assert.match(policy, /script-src 'self'/);
  assert.match(policy, /object-src 'self'/);
  assert.doesNotMatch(policy, /upgrade-insecure-requests/);
});

test("manifest declares transmission of the dashboard authentication token", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required, [
    "authenticationInfo"
  ]);
});

test("renamed extension preserves its add-on ID", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.name, "Widget for CodexBar");
  assert.equal(manifest.browser_specific_settings.gecko.id, "codexbar-web@lhw");
});
