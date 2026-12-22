import test from "node:test";
import assert from "node:assert/strict";

// background.js registers listeners on import, so stub the browser first.
const BASE = "http://192.0.2.7:9090";
const store = {
  settings: { baseUrl: BASE, token: "secret", refreshMinutes: 5 },
  icons: { baseUrl: BASE, version: "0.85.0", items: { codex: "data:cached" } }
};
const calls = [];
const alarms = [];
const removed = [];
let storageReads = 0;
let onMessage;
const ignore = { addListener() {} };

globalThis.browser = {
  storage: {
    local: {
      async get(keys) {
        storageReads += 1;
        return Object.fromEntries(keys.filter(key => key in store).map(key => [key, store[key]]));
      },
      async set(values) {
        Object.assign(store, structuredClone(values));
      },
      async remove(key) {
        delete store[key];
      }
    },
    onChanged: ignore
  },
  runtime: {
    sendMessage: async () => {},
    onMessage: { addListener: listener => (onMessage = listener) },
    onInstalled: ignore,
    onStartup: ignore
  },
  alarms: {
    get: async () => ({ name: "codexbar-refresh" }),
    clear: async () => true,
    create: (...args) => alarms.push(args),
    onAlarm: ignore
  },
  permissions: {
    contains: async () => true,
    remove: async ({ origins }) => removed.push(...origins)
  },
  action: { setBadgeText: async () => {}, setIcon: async () => {}, setTitle: async () => {} }
};

const row = id => ({ id, name: id, enabled: true, display: { sortKey: 0 }, windows: [] });
globalThis.fetch = async (url, options) => {
  const { pathname, searchParams } = new URL(url);
  calls.push({ pathname, authorized: "Authorization" in options.headers });
  if (pathname.startsWith("/icons/")) {
    return pathname.includes("claude")
      ? { ok: true, status: 200, text: async () => "<svg/>" }
      : { ok: false, status: 404 };
  }
  if (pathname === "/cost") return { ok: true, status: 200, json: async () => [] };
  const id = searchParams.get("provider");
  return {
    ok: true,
    status: 200,
    json: async () => ({
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      host: { codexBarVersion: "0.85.0" },
      providers: id ? [row(id)] : ["codex", "claude", "mystery"].map(row)
    })
  };
};

await import("../background.js");
const iconCalls = () => calls.filter(call => call.pathname.startsWith("/icons/"));

test("waking the background page reads storage once and keeps a live alarm", async () => {
  await Promise.all([onMessage({ type: "get-state" }), onMessage({ type: "get-state" })]);
  assert.equal(storageReads, 1);
  assert.deepEqual(alarms, []);
});

test("a refresh fetches only icons it has not seen, and never with the token", async () => {
  const state = await onMessage({ type: "refresh" });
  assert.deepEqual(state.icons, {
    codex: "data:cached",
    claude: "data:image/svg+xml,%3Csvg%2F%3E",
    mystery: ""
  });
  assert.equal(JSON.stringify(state).includes("secret"), false);
  assert.equal(iconCalls().length, 2);
  assert.equal(iconCalls().some(call => call.authorized), false);
  assert.deepEqual(store.icons.items, state.icons);

  await onMessage({ type: "refresh" });
  assert.equal(iconCalls().length, 2);
});

test("disconnect forgets the token, icons, cache and host access", async () => {
  await onMessage({ type: "disconnect" });
  assert.equal(store.settings.token, "");
  assert.equal(store.settings.baseUrl, "");
  assert.equal("icons" in store, false);
  assert.equal(store.cache.snapshot, null);
  assert.deepEqual(removed, ["http://192.0.2.7/*"]);
});
