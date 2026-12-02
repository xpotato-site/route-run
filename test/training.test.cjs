"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { initialTraining, reduceTraining, metrics } = require("../src/training.cjs");

// Synthetic motion along the equator, expressed in metres for independent expectations.
const fix = (seconds, meters, accuracy = 4) => ({
  type: "fix", at: seconds * 1000, lat: 0,
  lon: meters * 180 / (Math.PI * 6371008.8), accuracy,
});
const action = (type, seconds) => ({ type, at: seconds * 1000 });
const run = (...events) => events.reduce(reduceTraining, initialTraining());
function near(actual, expected) { assert.ok(Math.abs(actual - expected) < 0.00001, actual + " vs " + expected); }

test("実績は採用した点間のみから算出し、境界をまたぐスプリット時間を補間", () => {
  // 45 m every 10 s, so the 1 km boundary falls between accepted fixes.
  const fixes = Array.from({ length: 51 }, (_, i) => fix(i * 10, i * 45));
  const state = run(action("start", 0), ...fixes, action("finish", 505));
  const stats = metrics(state);
  near(stats.distanceM, 2250);
  near(stats.speedKmh, 16.2);
  near(stats.paceSecPerKm, 1000 / 4.5);
  near(stats.activeMs, 505000);
  near(stats.observedMs, 500000);
  assert.deepEqual(stats.splits.map(split => split.distanceM), [1000, 2000]);
  for (const split of stats.splits) near(split.durationMs, 1000000 / 4.5);
  assert.equal(stats.quality.acceptedPairs, 50);
  assert.equal(state.anchor, null);
  assert.equal(reduceTraining(state, fix(510, 2500)), state);
});

test("低精度・長欠測・異常速度の前後をつながない", () => {
  const state = run(action("start", 0), fix(0, 0), fix(10, 40),
    fix(12, 1000, 80), fix(14, 2000), fix(24, 2040),
    fix(45, 5000), fix(55, 5040), fix(56, 7000),
    fix(60, 8000), fix(70, 8040));
  near(state.distanceM, 160);
  assert.equal(state.observedMs, 40000);
  assert.equal(state.activeMs, 70000);
  assert.deepEqual(state.quality, { acceptedPairs: 4, lowAccuracy: 1, gaps: 1, spikes: 1, invalid: 0, stale: 0 });
});

test("一時停止・非表示の位置を無視し、復帰後の最初の点を起点にする", () => {
  const state = run(action("start", 0), fix(0, 0), fix(10, 20),
    action("pause", 12), fix(20, 1000), action("resume", 25),
    fix(26, 2000), fix(36, 2020), action("hide", 38),
    fix(40, 3000), action("show", 45), fix(46, 4000), fix(56, 4020));
  near(state.distanceM, 60);
  assert.equal(state.observedMs, 30000);
  assert.equal(state.activeMs, 36000);
  assert.equal(state.quality.acceptedPairs, 3);
  const paused = run(action("start", 0), action("pause", 5), action("hide", 6), action("show", 8), fix(9, 9));
  assert.equal(paused.phase, "paused");
  assert.equal(paused.anchor, null);
});

test("無効・順序逆転と停止状態の速度/ペースを区別する", () => {
  const ready = metrics(initialTraining());
  assert.equal(ready.speedKmh, null);
  assert.equal(ready.paceSecPerKm, null);
  const state = run(action("start", 0), fix(0, 0), fix(10, 0), fix(9, 500),
    { ...fix(11, 42), lon: NaN }, fix(11, 0), fix(12, 1000), fix(22, 1000));
  assert.equal(state.distanceM, 0);
  assert.equal(state.quality.stale, 2);
  assert.equal(state.quality.invalid, 1);
  assert.equal(metrics(state).speedKmh, 0);
  assert.equal(metrics(state).paceSecPerKm, null);
});
