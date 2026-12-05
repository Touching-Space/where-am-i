/* Photo twin: public photos of the venue pinned to places on the floor plan.
   A pin marks where each photo was taken; the "A photo" example sends one. */
"use strict";
const Twin = (() => {
  let photos = [];
  const ready = fetch("data/photos.json").then((r) => r.json()).then((p) => { photos = p; if (typeof render === "function" && state.map) render(); });
  const placeOf = (p) => {
    const m = state.data.maps.find((x) => x.id === p.map);
    const f = m && m.features.find((g) => g.name === p.place);
    return f ? [m, f] : null;
  };
  function draw() {
    if (typeof svg === "undefined" || !svg) return;
    svg.querySelectorAll(".twin").forEach((e) => e.remove());
    const fs = Math.max(...state.map.size) / 70;
    photos.filter((p) => p.map === state.map.id).forEach((p) => {
      const hit = placeOf(p); if (!hit) return;
      const [x, y] = centre(hit[1]), g = document.createElementNS(SVGNS, "g"); g.setAttribute("class", "twin");
      const r = document.createElementNS(SVGNS, "rect");
      r.setAttribute("x", x - fs * 0.6); r.setAttribute("y", y - fs * 0.42); r.setAttribute("width", fs * 1.2); r.setAttribute("height", fs * 0.84); r.setAttribute("rx", fs * 0.15);
      const c = document.createElementNS(SVGNS, "circle"); c.setAttribute("cx", x); c.setAttribute("cy", y); c.setAttribute("r", fs * 0.24);
      const t = document.createElementNS(SVGNS, "title"); t.textContent = `Photo: ${p.place}`;
      g.append(r, c, t); svg.insertBefore(g, svg.querySelector(".cursor"));
    });
  }
  function credit(p) {
    const d = document.createElement("p"); d.className = "small credit";
    const a = document.createElement("a"); a.href = p.source; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Wikimedia Commons";
    d.append(`Photo: ${p.author}, ${p.license}, `, a);
    return d;
  }
  return { ready, draw, credit, placeOf, get photos() { return photos; } };
})();
window.Twin = Twin;
