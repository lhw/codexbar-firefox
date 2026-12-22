import test from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { renderDashboard, renderPopup } from "../lib/dom.js";
import { buildDashboard, buildPopup, buildProviderCard } from "../lib/model.js";
import { mergeCost } from "../lib/merge.js";
import { demoCost, demoSnapshot } from "../demo/demo-data.js";

const window = new Window({ url: "http://localhost/dashboard.html" });
const document = window.document;

function dashboardRefs() {
  const refs = {};
  refs.version = document.createElement("span");
  refs.generated = document.createElement("span");
  refs.stale = document.createElement("span");
  refs.stale.className = "badge";
  refs.providers = document.createElement("section");
  return refs;
}

function popupRefs() {
  const refs = {};
  refs.tabs = document.createElement("div");
  refs.tabs.className = "tabs";
  refs.detail = document.createElement("section");
  refs.version = document.createElement("span");
  refs.generated = document.createElement("span");
  refs.stale = document.createElement("span");
  refs.stale.className = "badge";
  return refs;
}

const ctx = {
  cost: mergeCost(demoCost),
  usageDisplay: "server",
  icons: { codex: "data:image/svg+xml,codex" },
  now: Date.parse(demoSnapshot.generatedAt) + 5_000,
  locale: "en-US"
};

test("dashboard renders every provider, group and card kind", () => {
  const refs = dashboardRefs();
  const model = buildDashboard(demoSnapshot, ctx);
  renderDashboard(refs, model);

  assert.equal(refs.version.textContent, "v0.85.0");
  assert.match(refs.generated.textContent, /^Updated /);
  assert.equal(refs.stale.classList.contains("visible"), false);

  const titles = [...refs.providers.querySelectorAll(".group-title")].map(node => node.textContent);
  assert.deepEqual(titles, ["Codex accounts", "Other providers"]);

  assert.equal(refs.providers.querySelectorAll("article.card").length, 10);
  assert.equal(refs.providers.querySelectorAll("article.account-card").length, 2);
  assert.equal(refs.providers.querySelectorAll("article.spend-summary").length, 1);

  const codex = refs.providers.querySelector('[data-provider-id="codex"]');
  assert.ok(codex);
  assert.equal(codex.querySelector(".window-label").textContent, "Weekly · 67% used");
  assert.equal(codex.querySelector(".track").getAttribute("aria-valuenow"), "67");
  assert.equal(codex.querySelector(".metric-value").textContent, "0 credits");
  assert.match(codex.querySelector(".provider-icon").style.getPropertyValue("--icon"), /url\("data:image\/svg\+xml,codex"\)/);

  const claude = refs.providers.querySelector('[data-provider-id="claude"]');
  assert.equal(claude.querySelectorAll(".window").length, 2);
  assert.equal(claude.querySelector(".status .dot.ok") !== null, true);
  assert.equal(claude.querySelector(".status-label").textContent, "Operational");
  assert.equal(claude.querySelectorAll(".chart rect").length, 14);
  assert.equal(claude.querySelectorAll(".chart rect.incomplete").length, 1);
  assert.equal(claude.querySelector(".warning-chip").textContent, "Model breakdown unavailable");
  assert.equal(claude.querySelectorAll(".model-row").length, 2);
  assert.equal(claude.querySelector(".metric-note").textContent, "Incomplete");

  const gemini = refs.providers.querySelector('[data-provider-id="gemini"]');
  assert.equal(gemini.classList.contains("error"), true);
  assert.match(gemini.querySelector(".error-message").textContent, /Sign-in expired/);

  const ollama = refs.providers.querySelector('[data-provider-id="ollama"]');
  assert.equal(ollama.classList.contains("disabled"), true);
});

test("dashboard marks a stale snapshot and exposes its absolute time", () => {
  const refs = dashboardRefs();
  const model = buildDashboard(demoSnapshot, { ...ctx, now: ctx.now + 3_600_000 });
  renderDashboard(refs, model);
  assert.equal(refs.stale.classList.contains("visible"), true);
  assert.match(refs.generated.textContent, /^Updated 1h/);
  assert.ok(refs.generated.getAttribute("title"));
});

test("pending providers render skeletons instead of bars", () => {
  const refs = dashboardRefs();
  const snapshot = {
    ...demoSnapshot,
    providers: [{ id: "codex", name: "Codex", enabled: true, pending: true, display: { sortKey: 0 } }]
  };
  renderDashboard(refs, buildDashboard(snapshot, ctx));
  const card = refs.providers.querySelector('[data-provider-id="codex"]');
  assert.equal(card.classList.contains("pending"), true);
  assert.equal(card.querySelectorAll(".pending-line").length, 2);
  assert.equal(card.querySelectorAll(".window").length, 0);
});

test("empty dashboards say so", () => {
  const refs = dashboardRefs();
  renderDashboard(refs, buildDashboard({ providers: [] }, ctx));
  assert.equal(refs.providers.querySelectorAll(".group").length, 0);
  assert.equal(refs.providers.querySelector(".empty").textContent, "No providers are configured.");
});

test("popup renders one tab per provider with the selected one marked", () => {
  const refs = popupRefs();
  const model = buildPopup(demoSnapshot, ctx);
  renderPopup(refs, model);

  const tabs = [...refs.tabs.querySelectorAll(".tab")];
  assert.equal(tabs.length, demoSnapshot.providers.length + 1);
  assert.equal(tabs.filter(tab => tab.classList.contains("selected")).length, 1);
  assert.equal(tabs.find(tab => tab.dataset.providerId === "codex").getAttribute("aria-selected"), "true");
  assert.equal(tabs.find(tab => tab.dataset.providerId === "ollama").classList.contains("disabled"), true);
  assert.equal(tabs.find(tab => tab.dataset.providerId === "claude").querySelector(".tab-load").classList.contains("critical"), true);

  assert.equal(refs.detail.querySelectorAll(".window").length, 1);
  assert.equal(refs.detail.querySelector(".window-label").textContent, "Weekly · 67% used");
  assert.match(refs.detail.querySelector(".window-time").textContent, /^resets in /);
  assert.equal(refs.detail.querySelector(".metric-value").textContent, "0 credits");
  assert.match(refs.generated.textContent, /^Updated /);
});

test("overview tab shows enabled providers and their reported windows", () => {
  const refs = popupRefs();
  renderPopup(refs, buildPopup(demoSnapshot, { ...ctx, selectedId: "overview" }));
  assert.equal(refs.tabs.querySelector('[data-provider-id="overview"]').getAttribute("aria-selected"), "true");
  assert.ok(refs.detail.querySelector(".overview-spend-value").textContent);
  assert.ok(refs.detail.querySelector('[data-provider-id="claude"] .window'));
  assert.equal(refs.detail.querySelector('[data-provider-id="ollama"]'), null);
});

test("overview puts the chosen provider first", () => {
  const refs = popupRefs();
  renderPopup(refs, buildPopup(demoSnapshot, { ...ctx, selectedId: "overview", overviewProvider: "claude" }));
  assert.equal(refs.detail.querySelector(".card").dataset.providerId, "claude");
});

test("popup shows account cards for a multi-account provider", () => {
  const refs = popupRefs();
  renderPopup(refs, buildPopup(demoSnapshot, { ...ctx, selectedId: "codex-managed" }));
  const accounts = refs.detail.querySelectorAll(".account-card");
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].classList.contains("active-account"), true);
  assert.match(accounts[0].querySelector(".pace-line").textContent, /On pace/);
  assert.match(accounts[1].querySelector(".error-message").textContent, /Reauthentication/);
});

test("popup avoids repeating an identical active account but retains its pace", () => {
  const refs = popupRefs();
  const provider = {
    ...demoSnapshot.providers[0],
    accounts: [{
      id: "one", active: true, windows: demoSnapshot.providers[0].windows,
      pace: { secondary: { summary: "On pace" } }
    }]
  };
  renderPopup(refs, buildPopup({ ...demoSnapshot, providers: [provider] }, ctx));
  assert.equal(refs.detail.querySelectorAll(".window").length, 1);
  assert.equal(refs.detail.querySelectorAll(".account-card").length, 0);
  assert.match(refs.detail.querySelector(".pace-line").textContent, /On pace/);
});

test("popup renders the pending skeleton", () => {
  const refs = popupRefs();
  renderPopup(
    refs,
    buildPopup(
      {
        ...demoSnapshot,
        providers: [
          { id: "codex", name: "Codex", enabled: true, pending: true, display: { sortKey: 0 } }
        ]
      },
      ctx
    )
  );
  assert.equal(refs.detail.querySelector(".card").classList.contains("pending"), true);
  assert.equal(refs.detail.querySelectorAll(".pending-line").length, 2);
});

test("bar widths use the selected display mode", () => {
  const refs = dashboardRefs();
  renderDashboard(refs, buildDashboard(demoSnapshot, { ...ctx, usageDisplay: "remaining" }));
  const codex = refs.providers.querySelector('[data-provider-id="codex"]');
  assert.equal(codex.querySelector(".window-label").textContent, "Weekly · 33% left");
  assert.equal(codex.querySelector(".fill").style.width, "33%");
});

test("provider cards render safely for a bare row", () => {
  const refs = dashboardRefs();
  renderDashboard(
    refs,
    buildDashboard({ schemaVersion: 1, providers: [{ id: "x", name: "X" }] }, ctx)
  );
  assert.equal(refs.providers.querySelectorAll(".window").length, 0);
  assert.equal(refs.providers.querySelector(".muted-line").textContent, "No usage windows reported.");
  assert.equal(buildProviderCard({ id: "x", name: "X" }, ctx).windows.length, 0);
});

test("providers without a fetched icon fall back to a letter tile", () => {
  const refs = popupRefs();
  renderPopup(refs, buildPopup(demoSnapshot, { ...ctx, selectedId: "gemini" }));
  const tab = refs.tabs.querySelector('[data-provider-id="gemini"]');
  assert.equal(tab.querySelector(".provider-icon"), null);
  assert.equal(tab.querySelector(".provider-letter").textContent, "G");
  assert.equal(refs.detail.querySelector(".provider-icon"), null);
  assert.equal(refs.detail.querySelector(".provider-letter").textContent, "G");
});
