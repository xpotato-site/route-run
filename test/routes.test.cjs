"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { demo, plan } = require("../src/routes.js");

function checkEdges(graph, route) {
  assert.equal(route.ok, true);
  assert.equal(route.stops.length, route.edges.length + 1);
  for (const [index, edge] of route.edges.entries()) {
    assert.ok(graph.edges.includes(edge));
    assert.equal(edge.from, route.stops[index]);
    assert.equal(edge.to, route.stops[index + 1]);
  }
  assert.equal(route.meters, route.edges.reduce((total, edge) => total + edge.meters, 0));
}

test("周回は逆向きも同一道と数え、距離帯内の重複しない道を優先", () => {
  const graph = { points: { A: {}, B: {}, C: {}, D: {} }, edges: [
    { from: "A", to: "B", meters: 500, road: "ab" },
    { from: "B", to: "A", meters: 500, road: "ab" },
    { from: "A", to: "C", meters: 350, road: "ac" },
    { from: "C", to: "D", meters: 310, road: "cd" },
    { from: "D", to: "A", meters: 320, road: "da" },
  ] };
  const request = { mode: "loop", start: "A", targetMeters: 1000 };
  const route = plan(graph, request);
  checkEdges(graph, route);
  assert.deepEqual(route.stops, ["A", "C", "D", "A"]);
  assert.equal(route.meters, 980);
  assert.equal(route.reusedMeters, 0);
  assert.deepEqual(plan({ ...graph, edges: [...graph.edges].reverse() }, request), route);
  assert.equal(plan({ ...graph, edges: graph.edges.slice(0, 2) }, request).reusedMeters, 500);
});

test("合成地域の既定周回、距離の範囲外、無効距離", () => {
  const request = { mode: "loop", start: "A", targetMeters: 1500 };
  const result = plan(demo, request);
  checkEdges(demo, result);
  assert.equal(result.meters, 1500);
  assert.deepEqual(result.stops, ["A", "B", "C", "D", "A"]);
  assert.equal(plan(demo, { ...request, targetMeters: 10000 }).code, "no-loop");
  assert.equal(plan(demo, { ...request, targetMeters: NaN }).code, "invalid");
});

test("経由地は指定順。後続地点の先取りで到達扱いにしない", () => {
  const request = { mode: "via", start: "A", via: ["B", "C"], end: "D" };
  const result = plan(demo, request);
  checkEdges(demo, result);
  assert.deepEqual(result.stops, ["A", "B", "C", "D"]);
  assert.equal(result.meters, 1150);
  assert.equal(plan(demo, { ...request, via: ["C", "B"] }).code, "no-path");
  assert.equal(plan(demo, { ...request, via: ["B", "B"] }).code, "invalid");
});

test("往復は独立した有向の帰路を返す。片道だけの地点では失敗", () => {
  const route = plan(demo, { mode: "roundtrip", start: "A", end: "C" });
  checkEdges(demo, route);
  assert.deepEqual(route.stops, ["A", "B", "C", "A"]);
  assert.equal(route.meters, 1370);
  assert.deepEqual(plan(demo, { mode: "roundtrip", start: "A", end: "F" }),
    { ok: false, code: "no-return", leg: 2 });
  assert.equal(plan(demo, { mode: "roundtrip", start: "F", end: "A" }).code, "no-path");
});
