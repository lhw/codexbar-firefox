import test from "node:test";
import assert from "node:assert/strict";
import {
  ApiError,
  createClient,
  errorText,
  normalizeEndpoint,
  snapshotQuery
} from "../lib/api.js";

test("normalizeEndpoint accepts origins, bare hosts, prefixes and snapshot URLs", () => {
  const origin = normalizeEndpoint("http://127.0.0.1:8080");
  assert.equal(origin.ok, true);
  assert.equal(origin.baseUrl, "http://127.0.0.1:8080");
  assert.equal(origin.webUrl, "http://127.0.0.1:8080/");
  assert.equal(origin.originPattern, "http://127.0.0.1/*");

  assert.equal(normalizeEndpoint("http://127.0.0.1:8080/").baseUrl, "http://127.0.0.1:8080");
  assert.equal(normalizeEndpoint("localhost:8080").baseUrl, "http://localhost:8080");
  assert.equal(
    normalizeEndpoint("http://127.0.0.1:8080/dashboard/v1/snapshot?token=leak").baseUrl,
    "http://127.0.0.1:8080"
  );
  assert.equal(
    normalizeEndpoint("https://box.test/codex/dashboard/v1/snapshot").baseUrl,
    "https://box.test/codex"
  );
  assert.equal(normalizeEndpoint("https://box.test/codex/dashboard/v1").baseUrl, "https://box.test/codex");
  assert.equal(normalizeEndpoint("//box.test").baseUrl, "http://box.test");
});

test("normalizeEndpoint rejects what it cannot safely use", () => {
  assert.equal(normalizeEndpoint("").ok, false);
  assert.match(normalizeEndpoint(" ").error, /Enter the URL/);
  assert.equal(normalizeEndpoint("ftp://box.test").ok, false);
  assert.match(normalizeEndpoint("ftp://box.test").error, /http/);
  assert.equal(normalizeEndpoint("http://user:pass@box.test").ok, false);
  assert.match(normalizeEndpoint("http://user:pass@box.test").error, /token field/);
  assert.equal(normalizeEndpoint("http://[bad").ok, false);
});

test("snapshotQuery encodes provider ids and omits empty parameters", () => {
  assert.equal(snapshotQuery(), "");
  assert.equal(snapshotQuery({ detail: "shell" }), "?detail=shell");
  assert.equal(snapshotQuery({ provider: "z.ai / GLM" }), "?provider=z.ai+%2F+GLM");
});

function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options);
  };
  impl.calls = calls;
  return impl;
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    }
  };
}

const shellPayload = {
  schemaVersion: 1,
  generatedAt: "2026-11-23T12:00:00Z",
  staleAfterSeconds: 900,
  host: { codexBarVersion: "0.85.0", refreshIntervalSeconds: 300, usageBarsShowUsed: true },
  providers: [{ id: "codex", name: "Codex", enabled: true, display: { sortKey: 0 } }]
};

test("client sends the bearer token only in the header", async () => {
  const fetchImpl = fakeFetch(() => jsonResponse(shellPayload));
  const client = createClient({
    baseUrl: "http://127.0.0.1:8080",
    token: "secret-token",
    fetchImpl
  });
  const shell = await client.shell();
  assert.equal(shell.providers.length, 1);
  const call = fetchImpl.calls[0];
  assert.equal(call.url, "http://127.0.0.1:8080/dashboard/v1/snapshot?detail=shell");
  assert.equal(call.options.headers.Authorization, "Bearer secret-token");
  assert.equal(call.url.includes("secret-token"), false);
  assert.equal(call.options.cache, "no-store");
});

test("no token means no Authorization header", async () => {
  const fetchImpl = fakeFetch(() => jsonResponse(shellPayload));
  await createClient({ baseUrl: "http://127.0.0.1:8080", fetchImpl }).shell();
  assert.equal("Authorization" in fetchImpl.calls[0].options.headers, false);
});

test("provider fetch returns the matching row", async () => {
  const row = { id: "claude", name: "Claude", windows: [] };
  const fetchImpl = fakeFetch(() =>
    jsonResponse({ ...shellPayload, providers: [row] })
  );
  const client = createClient({ baseUrl: "http://x.test", fetchImpl });
  assert.equal((await client.provider("claude")).id, "claude");
  assert.equal(fetchImpl.calls[0].url, "http://x.test/dashboard/v1/snapshot?provider=claude");
});

test("provider ids are encoded exactly once", async () => {
  const id = "provider / one";
  const fetchImpl = fakeFetch(() => jsonResponse({ ...shellPayload, providers: [{ id }] }));
  await createClient({ baseUrl: "http://x.test", fetchImpl }).provider(id);
  assert.equal(fetchImpl.calls[0].url, "http://x.test/dashboard/v1/snapshot?provider=provider+%2F+one");
});

test("status codes map to actionable error kinds", async () => {
  const cases = [
    [401, "auth"],
    [403, "auth"],
    [404, "not-found"],
    [504, "building"],
    [503, "building"],
    [500, "http"]
  ];
  for (const [status, kind] of cases) {
    const client = createClient({
      baseUrl: "http://x.test",
      fetchImpl: fakeFetch(() => jsonResponse({}, status))
    });
    await assert.rejects(client.shell(), error => {
      assert.equal(error.kind, kind);
      assert.equal(error.status, status);
      return true;
    });
  }
});

test("network, timeout and payload failures are distinguished", async () => {
  const offline = createClient({
    baseUrl: "http://x.test",
    fetchImpl: async () => {
      throw new TypeError("NetworkError");
    }
  });
  await assert.rejects(offline.shell(), { kind: "network" });

  const slow = createClient({
    baseUrl: "http://x.test",
    timeoutMs: 5,
    fetchImpl: (url, options) =>
      new Promise((resolve, reject) => {
        options.signal.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      })
  });
  await assert.rejects(slow.shell(), { kind: "timeout" });

  const badJson = createClient({
    baseUrl: "http://x.test",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        throw new SyntaxError("bad json");
      }
    })
  });
  await assert.rejects(badJson.shell(), { kind: "payload" });

  const wrongSchema = createClient({
    baseUrl: "http://x.test",
    fetchImpl: fakeFetch(() => jsonResponse({ ...shellPayload, schemaVersion: 2 }))
  });
  await assert.rejects(wrongSchema.shell(), error => {
    assert.equal(error.kind, "payload");
    assert.match(error.message, /schema version 2/);
    return true;
  });

  const missingRow = createClient({
    baseUrl: "http://x.test",
    fetchImpl: fakeFetch(() => jsonResponse(shellPayload))
  });
  await assert.rejects(missingRow.provider("claude"), { kind: "payload" });

  const badCost = createClient({
    baseUrl: "http://x.test",
    fetchImpl: fakeFetch(() => jsonResponse({ nope: true }))
  });
  await assert.rejects(badCost.cost(), { kind: "payload" });
});

test("the timeout also covers a response body that stalls", async () => {
  const client = createClient({
    baseUrl: "http://x.test",
    timeoutMs: 5,
    fetchImpl: async (url, options) => ({
      ok: true,
      status: 200,
      json: () =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }))
          );
        })
    })
  });
  await assert.rejects(client.shell(), { kind: "timeout" });
});

test("normalizeEndpoint reports whether traffic is protected", () => {
  const flags = url => {
    const { encrypted, loopback } = normalizeEndpoint(url);
    return [encrypted, loopback];
  };
  assert.deepEqual(flags("http://127.0.0.1:8080"), [false, true]);
  assert.deepEqual(flags("http://[::1]:8080"), [false, true]);
  assert.deepEqual(flags("http://192.0.2.7:9090"), [false, false]);
  assert.deepEqual(flags("http://127.0.0.1.example.com"), [false, false]);
  assert.deepEqual(flags("https://dash.example.com"), [true, false]);
});

test("icons come from the server as data URLs, without the token", async () => {
  const svg = '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>';
  const fetchImpl = fakeFetch(() => ({ ok: true, status: 200, text: async () => svg }));
  const client = createClient({ baseUrl: "http://x.test/codex", token: "secret", fetchImpl });

  const url = await client.icon("claude");
  assert.equal(url, `data:image/svg+xml,${encodeURIComponent(svg)}`);
  assert.equal(url.includes('"'), false);
  assert.equal(fetchImpl.calls[0].url, "http://x.test/codex/icons/ProviderIcon-claude.svg");
  assert.equal("Authorization" in fetchImpl.calls[0].options.headers, false);

  await client.icon("openai");
  assert.equal(fetchImpl.calls[1].url, "http://x.test/codex/icons/ProviderIcon-codex.svg");
  await client.icon("../cost");
  assert.equal(fetchImpl.calls[2].url, "http://x.test/codex/icons/ProviderIcon-..%2Fcost.svg");
});

test("missing or unusable icons are empty, other failures are errors", async () => {
  const icon = response =>
    createClient({ baseUrl: "http://x.test", fetchImpl: async () => response }).icon("claude");
  const text = body => ({ ok: true, status: 200, text: async () => body });
  assert.equal(await icon({ ok: false, status: 404 }), "");
  assert.equal(await icon(text("<html>not an icon</html>")), "");
  assert.equal(await icon(text(`<svg>${" ".repeat(70_000)}</svg>`)), "");
  await assert.rejects(icon({ ok: false, status: 503 }), { kind: "building" });
});

test("ApiError and errorText are stable", () => {
  const error = new ApiError("nope", { kind: "auth", status: 401 });
  assert.equal(error.name, "ApiError");
  assert.equal(errorText(error), "nope");
  assert.equal(errorText(new Error("boom")), "boom");
  assert.match(errorText(null), /could not be refreshed/);
});
