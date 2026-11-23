import test from "node:test";
import assert from "node:assert/strict";
import { toolbarMeters, drawToolbarMeters } from "../lib/toolbar.js";

const snapshot = { providers: [
  { id: "a", name: "A", enabled: true, windows: [{ label: "Weekly", usedPercent: 70 }] },
  { id: "b", name: "B", enabled: true, display: { accentColor: "#cc7755" }, windows: [
    { label: "Session", usedPercent: 25, remainingPercent: 75 },
    { label: "Weekly", usedPercent: 100, remainingPercent: 0 },
    { label: "Monthly", usedPercent: 50, remainingPercent: 50 },
    { label: "Idle", usedPercent: 0, idle: true }
  ] }
] };

test("toolbar follows selected provider, uses remaining and caps at three windows", () => {
  assert.equal(toolbarMeters(snapshot, "overview").name, "A");
  assert.deepEqual(toolbarMeters(snapshot, "b").windows.map(w => w.value), [75, 0, 50]);
  assert.equal(toolbarMeters(snapshot, "b").color, "#cc7755");
  assert.equal(toolbarMeters(snapshot, "missing"), null);
  assert.equal(toolbarMeters({ providers: [{ id: "balance", windows: [
    { label: "Balance", usedPercent: 0 }
  ] }] }, "balance"), null);
});

test("display mode follows server or explicit preference", () => {
  const usedServer = { ...snapshot, host: { usageBarsShowUsed: true } };
  assert.deepEqual(toolbarMeters(usedServer, "b").windows.map(w => w.value), [25, 100, 50]);
  assert.deepEqual(toolbarMeters(usedServer, "b", "remaining").windows.map(w => w.value), [75, 0, 50]);
  assert.deepEqual(toolbarMeters(snapshot, "b", "used").windows.map(w => w.value), [25, 100, 50]);
  assert.equal(toolbarMeters(snapshot, "overview", "used", "b").name, "B");
  assert.equal(toolbarMeters(snapshot, "overview", "used", "missing").name, "A");
});

test("toolbar draws one track per window and no fill for zero remaining", () => {
  const rects = [];
  const ctx = { clearRect() {}, beginPath() {}, fill() {},
    roundRect(...args) { rects.push(args); }, fillStyle: "" };
  drawToolbarMeters(ctx, toolbarMeters(snapshot, "b"));
  assert.equal(rects.length, 5);
  assert.equal(rects[0][3], 10);
  assert.equal(rects[2][3], 7);
});
