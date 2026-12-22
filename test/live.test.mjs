/**
 * Opt-in end-to-end check against a real `codexbar serve`.
 *
 *   CODEXBAR_TEST_URL=http://127.0.0.1:8099 CODEXBAR_TEST_TOKEN=... node --test test/live.test.mjs
 *
 * Skipped by `npm test` when CODEXBAR_TEST_URL is unset.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createClient, normalizeEndpoint } from "../lib/api.js";
import { applyProvider, mergeCost, mergeShell } from "../lib/merge.js";
import { buildDashboard, buildPopup } from "../lib/model.js";

const url = process.env.CODEXBAR_TEST_URL;
const token = process.env.CODEXBAR_TEST_TOKEN || "";

test("real dashboard snapshot, provider rows and cost history parse", { skip: !url }, async t => {
  const endpoint = normalizeEndpoint(url);
  assert.equal(endpoint.ok, true, endpoint.error);

  const client = createClient({ baseUrl: endpoint.baseUrl, token, timeoutMs: 60_000 });

  const shell = await client.shell();
  assert.equal(shell.schemaVersion, 1);
  assert.ok(shell.providers.length > 0, "server returned no providers");
  t.diagnostic(`shell: ${shell.providers.length} providers, CodexBar ${shell.host?.codexBarVersion}`);

  const pending = mergeShell(shell, null);
  assert.equal(pending.providers.every(row => row.pending), true);

  const ids = pending.providers.map(row => row.id);
  let snapshot = pending;
  for (const id of ids.slice(0, 3)) {
    const row = await client.provider(id);
    assert.equal(row.id, id);
    assert.ok(Array.isArray(row.windows), `${id} has no windows array`);
    snapshot = applyProvider(snapshot, row);
  }

  const icon = await client.icon(ids[0]);
  assert.match(icon, /^data:image\/svg\+xml,/);

  const rows = await client.cost();
  assert.ok(Array.isArray(rows));
  const cost = mergeCost(rows);
  t.diagnostic(
    `cost: ${rows.length} rows, ${Object.values(cost).reduce((sum, row) => sum + row.daily.length, 0)} daily points`
  );

  const dashboard = buildDashboard(snapshot, {
    cost,
    usageDisplay: "server",
    icons: { [ids[0]]: icon }
  });
  assert.equal(dashboard.empty, false);
  assert.ok(dashboard.groups.length >= 1);
  assert.ok(dashboard.groups.some(group => group.cards.length > 0));

  const popup = buildPopup(snapshot, { cost });
  assert.ok(popup.selectedId);
  assert.ok(popup.tabs.length === shell.providers.length);
  t.diagnostic(
    `rendered ${dashboard.groups.length} group(s); popup selected ${popup.selectedId}`
  );

  const withCost = Object.values(cost).filter(row => row.daily.length > 0);
  if (withCost.length) {
    const card = dashboard.groups
      .flatMap(group => group.cards)
      .find(item => item.chart?.bars?.length);
    assert.ok(card, "cost rows exist but no chart was built");
  }
});
