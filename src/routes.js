// The same classic script runs from file:// and under Node without a build.
(function (root) {
  "use strict";

  const points = {
    A: { label: "広場", x: 22, y: 62 },
    B: { label: "丘", x: 81, y: 24 },
    C: { label: "池", x: 157, y: 33 },
    D: { label: "林", x: 82, y: 96 },
    E: { label: "橋", x: 151, y: 92 },
    F: { label: "奥庭", x: 224, y: 17 },
  };
  // road identifies the same physical segment in either direction.
  const edges = [
    ["A", "B", 450, "ab"], ["B", "A", 450, "ab"],
    ["A", "D", 350, "ad"], ["D", "A", 350, "ad"],
    ["B", "C", 330, "bc"], ["C", "D", 370, "cd"],
    ["D", "E", 240, "de"], ["E", "C", 270, "ec"],
    ["C", "A", 590, "ca"], ["B", "F", 210, "bf"],
  ].map(([from, to, meters, road]) => ({ from, to, meters, road }));
  const demo = { points, edges };

  function itinerary(start, path) {
    const roads = new Set();
    let meters = 0;
    let reusedMeters = 0;
    for (const edge of path) {
      meters += edge.meters;
      if (roads.has(edge.road)) reusedMeters += edge.meters;
      roads.add(edge.road);
    }
    return { ok: true, stops: [start, ...path.map(edge => edge.to)], edges: path, meters, reusedMeters };
  }

  function idOrder(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function findPath(adjacency, start, end, forbidden) {
    const pending = [{ id: start, cost: 0 }];
    const best = new Map([[start, 0]]);
    const previous = new Map();
    while (pending.length) {
      pending.sort((a, b) => a.cost - b.cost || idOrder(a.id, b.id));
      const { id, cost } = pending.shift();
      if (cost !== best.get(id)) continue;
      if (id === end) {
        const result = [];
        for (let cursor = end; cursor !== start;) {
          const edge = previous.get(cursor);
          result.push(edge);
          cursor = edge.from;
        }
        return result.reverse();
      }
      for (const edge of adjacency.get(id)) {
        const next = cost + edge.meters;
        if (forbidden.has(edge.to) || next >= (best.get(edge.to) ?? Infinity)) continue;
        best.set(edge.to, next);
        previous.set(edge.to, edge);
        pending.push({ id: edge.to, cost: next });
      }
    }
    return null;
  }

  // Enumerate simple directed cycles for the small local prototype graph.
  function loop(adjacency, start, target) {
    const min = target * 0.8;
    const max = target * 1.2;
    const visited = new Set([start]);
    const path = [];
    let best = null;
    function visit(id, cost) {
      for (const edge of adjacency.get(id)) {
        const next = cost + edge.meters;
        if (next > max) continue;
        if (edge.to === start) {
          if (!path.length || next < min) continue;
          const route = itinerary(start, [...path, edge]);
          if (!best || route.reusedMeters < best.reusedMeters ||
              (route.reusedMeters === best.reusedMeters &&
               Math.abs(next - target) < Math.abs(best.meters - target))) best = route;
        } else if (!visited.has(edge.to)) {
          visited.add(edge.to);
          path.push(edge);
          visit(edge.to, next);
          path.pop();
          visited.delete(edge.to);
        }
      }
    }
    visit(start, 0);
    return best ?? { ok: false, code: "no-loop" };
  }

  function plan(graph, request) {
    const ids = Object.keys(graph.points);
    const adjacency = new Map(ids.map(id => [id, []]));
    for (const edge of graph.edges) {
      if (!adjacency.has(edge.from) || !adjacency.has(edge.to) || !edge.road ||
          !Number.isFinite(edge.meters) || edge.meters <= 0) throw Error("道路データが不正です");
      adjacency.get(edge.from).push(edge);
    }
    for (const list of adjacency.values()) {
      list.sort((a, b) => idOrder(a.to, b.to) || idOrder(a.road, b.road) || a.meters - b.meters);
    }
    const { mode, start, end, via = [], targetMeters } = request;
    const invalid = { ok: false, code: "invalid" };
    if (!adjacency.has(start)) return invalid;
    if (mode === "loop") {
      return Number.isFinite(targetMeters) && targetMeters > 0 ? loop(adjacency, start, targetMeters) : invalid;
    }
    if (mode !== "roundtrip" && mode !== "via") return invalid;
    if (!adjacency.has(end) || end === start || !Array.isArray(via)) return invalid;
    const stops = mode === "roundtrip" ? [start, end, start] : [start, ...via, end];
    if (mode === "via" && (!via.length || new Set(stops).size !== stops.length ||
        via.some(id => !adjacency.has(id)))) return invalid;
    const path = [];
    for (let leg = 1; leg < stops.length; leg++) {
      // Prevent passing a later waypoint (including the destination) too early.
      const forbidden = new Set(mode === "via" ? stops.slice(leg + 1) : []);
      const part = findPath(adjacency, stops[leg - 1], stops[leg], forbidden);
      if (!part) return { ok: false, code: mode === "roundtrip" && leg === 2 ? "no-return" : "no-path", leg };
      path.push(...part);
    }
    return itinerary(start, path);
  }

  const api = { demo, plan };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RouteRunPlanner = api;
})(globalThis);
