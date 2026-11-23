import test from "node:test";
import assert from "node:assert/strict";
import {
  accentColor,
  absoluteTime,
  amount,
  compactDuration,
  dateValue,
  dollars,
  finiteNumber,
  levelForUsed,
  knownLevel,
  percent,
  relativeTime,
  resetTime,
  tokenCount
} from "../lib/format.js";

const NOW = Date.parse("2026-11-23T12:00:00Z");

test("compactDuration matches the web dashboard wording", () => {
  assert.equal(compactDuration(0), "0s");
  assert.equal(compactDuration(45), "45s");
  assert.equal(compactDuration(90), "1m");
  assert.equal(compactDuration(3_600), "1h");
  assert.equal(compactDuration(3_660), "1h 1m");
  assert.equal(compactDuration(90_000), "1d 1h");
  assert.equal(compactDuration(-5), "0s");
});

test("relativeTime and resetTime understand both directions", () => {
  assert.equal(relativeTime("2026-11-23T12:02:00Z", NOW), "in 2m");
  assert.equal(relativeTime("2026-11-23T11:58:00Z", NOW), "2m ago");
  assert.equal(resetTime("2026-11-23T12:02:00Z", NOW), "resets in 2m");
  assert.equal(resetTime("2026-11-23T11:58:00Z", NOW), "reset 2m ago");
  assert.equal(resetTime(null, NOW), "");
  assert.equal(relativeTime("not a date", NOW), "");
});

test("percent rounds to one decimal like the reference UI", () => {
  assert.equal(percent(45.981654682), "46%");
  assert.equal(percent(67), "67%");
  assert.equal(percent(67.25), "67.3%");
  assert.equal(percent(undefined), "0%");
});

test("money and counts use Intl", () => {
  assert.equal(dollars(489.7788463, "en-US"), "$489.78");
  assert.equal(dollars(0, "en-US"), "$0.00");
  assert.equal(amount(1234.567, "en-US"), "1,234.57");
  assert.equal(tokenCount(2_140_000_000, "en-US"), "2.1B");
  assert.equal(tokenCount(940_500_000, "en-US"), "940.5M");
  assert.equal(tokenCount(12_300, "en-US"), "12.3K");
  assert.equal(tokenCount(999, "en-US"), "999");
});

test("accentColor only accepts six-digit hex", () => {
  assert.equal(accentColor("#CC7C5E"), "#CC7C5E");
  assert.equal(accentColor("#abc"), "#49A3B0");
  assert.equal(accentColor("red"), "#49A3B0");
  assert.equal(accentColor(undefined), "#49A3B0");
});

test("levels follow the web thresholds", () => {
  assert.equal(levelForUsed(0), "ok");
  assert.equal(levelForUsed(79.9), "ok");
  assert.equal(levelForUsed(80), "warning");
  assert.equal(levelForUsed(94.9), "warning");
  assert.equal(levelForUsed(95), "critical");
  assert.equal(levelForUsed(100), "critical");
  assert.equal(levelForUsed(NaN), null);
  assert.equal(knownLevel("critical"), "critical");
  assert.equal(knownLevel("bogus"), "unknown");
});

test("small helpers behave", () => {
  assert.equal(finiteNumber("x", 7), 7);
  assert.equal(finiteNumber("3.5"), 3.5);
  assert.equal(dateValue("2026-11-23T12:00:00Z"), NOW);
  assert.equal(dateValue("nope"), null);
  assert.match(absoluteTime("2026-11-25T12:49:56Z", "en-US"), /Nov 25, 2026/);
});
