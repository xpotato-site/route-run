(function () {
  "use strict";
  const { demo, plan } = globalThis.RouteRunPlanner;
  const byId = id => document.getElementById(id);
  const mode = byId("mode");
  const form = mode.form;
  const map = byId("map");
  const errors = {
    invalid: "距離を正の数にし、経由地と目的地は別々の地点を選んでください。",
    "no-loop": "指定距離の範囲で広場に戻れる周回がありません。",
    "no-path": "指定した順番でたどれる道がありません。",
    "no-return": "折り返し地点から広場に戻れる道がありません。",
  };
  for (const field of ["first", "second", "end"]) {
    for (const [id, point] of Object.entries(demo.points)) {
      if (id !== "A") byId(field).add(new Option(point.label, id));
    }
  }
  byId("first").value = "B";
  byId("second").value = "C";
  byId("end").value = "D";

  function svg(tag, attrs) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    return element;
  }
  function draw(route) {
    map.replaceChildren();
    const drawn = new Set();
    for (const edge of demo.edges) {
      if (drawn.has(edge.road)) continue;
      drawn.add(edge.road);
      const a = demo.points[edge.from], b = demo.points[edge.to];
      map.append(svg("line", { class: "road", x1: a.x, x2: b.x, y1: a.y, y2: b.y }));
    }
    if (route.ok) {
      const coords = route.stops.map(id => demo.points[id]).map(p => p.x + "," + p.y);
      map.append(svg("polyline", { class: "trail", points: coords.join(" ") }));
    }
    for (const point of Object.values(demo.points)) {
      const label = svg("text", { x: point.x, y: point.y + 12, "text-anchor": "middle" });
      label.textContent = point.label;
      map.append(svg("circle", { cx: point.x, cy: point.y, r: 3 }), label);
    }
  }
  function update() {
    const via = mode.value === "via";
    byId("first-field").hidden = !via;
    byId("second-field").hidden = !via;
    byId("end-field").hidden = mode.value === "loop";
    byId("target-field").hidden = mode.value !== "loop";
    byId("target").disabled = mode.value !== "loop";
    byId("end-label").textContent = via ? "目的地" : "折り返し地点";
    const result = plan(demo, {
      mode: mode.value, start: "A", end: byId("end").value,
      targetMeters: byId("target").valueAsNumber * 1000,
      via: [byId("first").value, byId("second").value],
    });
    byId("distance").textContent = result.ok ? (result.meters / 1000).toFixed(2) : "候補なし";
    byId("unit").hidden = !result.ok;
    byId("directions").textContent = result.ok
      ? result.stops.map(id => demo.points[id].label).join(" → ") : errors[result.code];
    draw(result);
  }
  form.addEventListener("submit", event => { event.preventDefault(); update(); });
  form.addEventListener("change", update);
  byId("target").addEventListener("input", update);
  update();
})();
