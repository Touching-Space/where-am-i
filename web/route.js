/* Directions from where you are to a place, without GPS.
   You say where you are ("I'm at room 301") or put a finger on the map and press "I'm here".
   The route runs on a grid over the walkable parts of the map: corridors, lobbies, terraces
   and halls indoors; everything outside buildings and water on the map around the venue.
   It is drawn on the map and listed as turn-by-turn steps. */
"use strict";
const Route = (() => {
  const WALK_IN = new Set(["public", "terrace", "hall"]);
  const BLOCK_OUT = new Set(["building", "venue", "water"]);
  let here = null; // { mapId, f, pt }
  let route = null; // { mapId, pts, steps, target, next, total, legs }

  /* ---------------- grid */
  const gridCache = new Map();
  const BLOCK_IN = new Set(["room", "lecture", "ballroom", "below", "service"]);
  // distance in cells from every cell to the nearest cell where on[k] is true (8-neighbour chamfer)
  function distTo(on, nx, ny) {
    const d = new Float32Array(nx * ny);
    for (let k = 0; k < d.length; k++) d[k] = on[k] ? 0 : 1e9;
    const pass = (i0, i1, di, j0, j1, dj) => {
      for (let j = j0; j !== j1; j += dj) for (let i = i0; i !== i1; i += di) {
        const k = j * nx + i; let v = d[k];
        if (i - di >= 0 && i - di < nx) v = Math.min(v, d[k - di] + 1);
        if (j - dj >= 0 && j - dj < ny) {
          v = Math.min(v, d[k - dj * nx] + 1);
          if (i - di >= 0 && i - di < nx) v = Math.min(v, d[k - dj * nx - di] + 1.414);
          if (i + di >= 0 && i + di < nx) v = Math.min(v, d[k - dj * nx + di] + 1.414);
        }
        d[k] = v;
      }
    };
    pass(0, nx, 1, 0, ny, 1); pass(nx - 1, -1, -1, ny - 1, -1, -1);
    return d;
  }
  function grid(m) {
    if (gridCache.has(m) && gridCache.get(m).n === m.features.length) return gridCache.get(m);
    const [W, H] = m.size, cell = Math.max(W, H) / 220, nx = Math.ceil(W / cell), ny = Math.ceil(H / cell);
    const walk = new Uint8Array(nx * ny), pref = new Uint8Array(nx * ny), indoor = m.units === "ft";
    const polys = m.features.filter((f) => f.poly);
    const cover = new Uint8Array(nx * ny), block = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p = [(i + 0.5) * cell, (j + 0.5) * cell], k = j * nx + i;
      for (const f of polys) {
        if (!inPoly(p, f.poly)) continue;
        cover[k] = 1;
        if (indoor ? BLOCK_IN.has(f.kind) : BLOCK_OUT.has(f.kind)) block[k] = 1;
        if (indoor ? WALK_IN.has(f.kind) : false) pref[k] = 1;
      }
    }
    if (indoor) {
      // the building: every drawn shape, with gaps under about 60 ft closed (the plan leaves
      // unlabelled corridors between shapes), minus rooms, ballrooms and closed areas
      const R = 60 / cell, d1 = distTo(cover, nx, ny), out = new Uint8Array(nx * ny);
      for (let k = 0; k < out.length; k++) out[k] = d1[k] > R ? 1 : 0;
      const d2 = distTo(out, nx, ny);
      for (let k = 0; k < walk.length; k++) walk[k] = d2[k] > R && !block[k] ? 1 : 0;
    } else {
      for (let k = 0; k < walk.length; k++) { walk[k] = block[k] ? 0 : 1; pref[k] = 1; }
    }
    const g = { cell, nx, ny, walk, pref, n: m.features.length };
    gridCache.set(m, g); return g;
  }
  const idx = (g, p) => [Math.max(0, Math.min(g.nx - 1, Math.floor(p[0] / g.cell))), Math.max(0, Math.min(g.ny - 1, Math.floor(p[1] / g.cell)))];
  // cells of a place itself are walkable for the start and the end of a route
  function openPlace(g, f, mask) {
    if (!f || !f.poly) return;
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (inPoly([(i + 0.5) * g.cell, (j + 0.5) * g.cell], f.poly)) mask[j * g.nx + i] = 1;
  }
  function nearestWalk(g, mask, p) {
    const [i0, j0] = idx(g, p);
    for (let r = 0; r < Math.max(g.nx, g.ny); r++) {
      let best = null, bd = Infinity;
      for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
        if (i < 0 || j < 0 || i >= g.nx || j >= g.ny || !mask[j * g.nx + i]) continue;
        const d = Math.hypot(i - i0, j - j0); if (d < bd) { bd = d; best = [i, j]; }
      }
      if (best) return best;
    }
    return null;
  }
  function astar(g, mask, a, b) {
    const N = g.nx * g.ny, cost = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const s = a[1] * g.nx + a[0], t = b[1] * g.nx + b[0];
    const h = (k) => Math.hypot((k % g.nx) - b[0], Math.floor(k / g.nx) - b[1]);
    // small binary heap
    const heap = [[h(s), s]]; cost[s] = 0;
    const push = (x) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.length) {
      const [, k] = pop(); if (done[k]) continue; done[k] = 1;
      if (k === t) break;
      const i = k % g.nx, j = Math.floor(k / g.nx);
      for (const [di, dj, c] of D) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= g.nx || jj >= g.ny) continue;
        const kk = jj * g.nx + ii; if (!mask[kk] || done[kk]) continue;
        if (di && dj && (!mask[j * g.nx + ii] || !mask[jj * g.nx + i])) continue; // no corner cutting
        // a little extra cost near walls keeps the line in the middle of corridors
        const edge = (mask[kk - 1] && mask[kk + 1] && mask[kk - g.nx] && mask[kk + g.nx]) ? 0 : 0.6;
        const off = g.pref[kk] ? 0 : 0.8; // prefer the corridors and lobbies drawn on the plan
        const nc = cost[k] + c * (1 + off) + edge;
        if (nc < cost[kk]) { cost[kk] = nc; from[kk] = k; push([nc + h(kk), kk]); }
      }
    }
    if (from[t] < 0 && s !== t) return null;
    const out = []; for (let k = t; k >= 0; k = from[k]) { out.push([(k % g.nx + 0.5) * g.cell, (Math.floor(k / g.nx) + 0.5) * g.cell]); if (k === s) break; }
    return out.reverse();
  }
  function simplify(pts, eps) {
    if (pts.length < 3) return pts;
    let dmax = 0, k = 0;
    for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], pts[0], pts[pts.length - 1]); if (d > dmax) { dmax = d; k = i; } }
    if (dmax <= eps) return [pts[0], pts[pts.length - 1]];
    return [...simplify(pts.slice(0, k + 1), eps).slice(0, -1), ...simplify(pts.slice(k), eps)];
  }
  function pathOn(m, fromPt, fromF, toF) {
    const g = grid(m), mask = g.walk.slice();
    openPlace(g, fromF, mask); openPlace(g, toF, mask);
    const a = nearestWalk(g, mask, fromPt), b = nearestWalk(g, mask, centre(toF));
    if (!a || !b) return null;
    const p = astar(g, mask, a, b);
    if (!p) return null;
    const pts = simplify([fromPt, ...p, centre(toF)], g.cell * 1.6);
    return pts;
  }
  const lenOf = (pts) => pts.reduce((s, p, i) => (i ? s + dist(pts[i - 1], p) : 0), 0);

  /* ---------------- words */
  function regionAt(m, p, skip, walkOnly) {
    let best = null, ba = Infinity;
    for (const f of m.features) {
      if (!f.poly || f === skip || f.kind === "below" || f.kind === "service") continue;
      if (walkOnly && !WALK_IN.has(f.kind)) continue;
      if (inPoly(p, f.poly)) { const a = area(f.poly); if (a < ba) { ba = a; best = f; } }
    }
    return best;
  }
  function landmarkNear(m, p, skip) {
    let best = null, bd = Infinity;
    for (const f of m.features) {
      if (skip.includes(f) || f.lines || f.stage > 2 || f.kind === "street" || f.kind === "below") continue;
      const d = dist(p, centre(f)); if (d < bd) { bd = d; best = f; }
    }
    return best;
  }
  const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  function turnWord(d) {
    const deg = ((d * 180) / Math.PI + 540) % 360 - 180; // + is clockwise on screen = right
    if (Math.abs(deg) < 25) return "Keep going straight";
    if (Math.abs(deg) < 60) return deg > 0 ? "Bear right" : "Bear left";
    if (Math.abs(deg) < 150) return deg > 0 ? "Turn right" : "Turn left";
    return "Turn around";
  }
  function sideWord(heading, from, to) {
    const deg = (((ang(from, to) - heading) * 180) / Math.PI + 540) % 360 - 180;
    if (Math.abs(deg) < 35) return "straight ahead";
    if (Math.abs(deg) > 145) return "behind you";
    return deg > 0 ? "on your right" : "on your left";
  }
  const units = (m) => (m.units === "m" ? "metres" : "feet");
  const round = (d) => (d < 30 ? Math.max(5, Math.round(d / 5) * 5) : Math.round(d / 10) * 10);
  // fold small bends and short pieces into the leg before them, so steps are real turns
  function legsOf(pts) {
    let segs = [];
    for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i] });
    const L = (sg) => dist(sg.a, sg.b), turn = (x, y) => Math.abs(((ang(y.a, y.b) - ang(x.a, x.b)) * 180 / Math.PI + 540) % 360 - 180);
    let changed = true;
    while (changed && segs.length > 1) {
      changed = false;
      for (let i = 1; i < segs.length; i++) {
        const p = segs[i - 1], q = segs[i];
        if (turn(p, q) < 30 || (turn(p, q) < 60 && Math.min(L(p), L(q)) < 50) || L(q) < 12 || L(p) < 12) { segs.splice(i - 1, 2, { a: p.a, b: q.b }); changed = true; break; }
      }
    }
    return segs;
  }
  const plural = (n) => /s$/i.test(n) && !/ss$/i.test(n);
  function compass(m, h) {
    // screen angle to a compass word; map top is north (the river side indoors)
    const deg = ((h * 180) / Math.PI + 90 + 360) % 360, names = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
    const w = names[Math.round(deg / 45) % 8];
    if (m.units !== "ft") return w;
    return w + (w === "north" ? ", toward the river" : w === "south" ? ", toward the city side" : "");
  }
  function stepsFor(m, pts, fromF, toF, lastLeg) {
    const steps = [];
    let heading = null;
    if (fromF && fromF.poly && !WALK_IN.has(fromF.kind) && m.units === "ft") {
      // walk out of the room: the side facing the nearest corridor sets which way the first turn goes
      const c = centre(fromF);
      let door = null, bd = Infinity, into = null;
      for (const f of m.features) {
        if (!f.poly || !WALK_IN.has(f.kind)) continue;
        for (let i = 0; i < f.poly.length; i++) {
          const a = f.poly[i], b = f.poly[(i + 1) % f.poly.length], dx = b[0] - a[0], dy = b[1] - a[1];
          const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
          const q = [a[0] + t * dx, a[1] + t * dy], d = dist(c, q);
          if (d < bd) { bd = d; door = q; into = f; }
        }
      }
      if (!door) door = pts[Math.min(1, pts.length - 1)];
      heading = ang(c, door);
      steps.push({ at: pts[0], text: `Leave ${fromF.name}${into && into !== toF ? " into " + into.name : ""}.` });
      let k = pts.findIndex((p) => !inPoly(p, fromF.poly)); if (k < 1) k = 1;
      pts = [pts[0], ...pts.slice(k)];
    }
    const segs = legsOf(pts);
    let prevAlong = fromF && WALK_IN.has(fromF.kind) ? fromF : null;
    segs.forEach((sg, i) => {
      const Ln = dist(sg.a, sg.b), h = ang(sg.a, sg.b), mid = [(sg.a[0] + sg.b[0]) / 2, (sg.a[1] + sg.b[1]) / 2];
      const along = regionAt(m, mid, toF, true);
      const endR = i < segs.length - 1 ? regionAt(m, sg.b, toF, true) : null;
      const to = endR && endR !== along && endR !== fromF ? ` to ${endR.name}` : "";
      const name = along && along !== fromF ? along.name : "";
      let lead;
      if (heading === null) lead = name ? `Head ${compass(m, h)} along ${name}` : `Head ${compass(m, h)}`;
      else { const t = turnWord(h - heading); lead = name ? (t === "Keep going straight" ? `Continue along ${name}` : along === prevAlong ? `${t}, staying in ${name}` : `${t} onto ${name}`) : t; }
      if (along) prevAlong = along;
      steps.push({ at: sg.a, text: `${lead}, about ${round(Ln)} ${units(m)}${to}.` });
      heading = h;
    });
    if (lastLeg) {
      const last = segs[segs.length - 1], side = heading === null ? "right here" : sideWord(heading, last.a, centre(toF));
      steps.push({ at: pts[pts.length - 1], text: `${toF.name} ${plural(toF.name) ? "are" : "is"} ${side}.`, end: true });
    }
    // the guide advances at segment ends; keep their points
    steps.points = [segs[0].a, ...segs.map((x) => x.b)];
    return steps;
  }

  /* ---------------- planning */
  function elevators(m) { return m.features.filter((f) => f.kind === "elevator"); }
  function plan(target, targetMap) {
    if (!here) return null;
    const m0 = state.data.maps.find((m) => m.id === here.mapId);
    const fromPt = here.f ? centre(here.f) : here.pt;
    if (targetMap === m0) {
      const pts = pathOn(m0, fromPt, here.f, target);
      if (!pts) return null;
      const st = stepsFor(m0, pts, here.f, target, true);
      return { legs: [{ map: m0, pts, way: st.points, steps: st }], target, total: lenOf(pts) };
    }
    // another floor: walk to the elevator that gives the shortest trip, ride, walk on
    const indoor = (m) => m.units === "ft";
    if (!indoor(m0) || !indoor(targetMap)) return null;
    let best = null;
    for (const e of elevators(m0)) {
      const p1 = pathOn(m0, fromPt, here.f, e); if (!p1) continue;
      // the same shaft on the other floor: same name, else closest in relative position
      const rel = [centre(e)[0] / m0.size[0], centre(e)[1] / m0.size[1]];
      const e2 = elevators(targetMap).find((x) => x.name === e.name && e.name !== "Elevator") ||
        elevators(targetMap).map((x) => [x, Math.hypot(centre(x)[0] / targetMap.size[0] - rel[0], centre(x)[1] / targetMap.size[1] - rel[1])]).sort((a, b) => a[1] - b[1])[0]?.[0];
      if (!e2) continue;
      const p2 = pathOn(targetMap, centre(e2), e2, target); if (!p2) continue;
      const t = lenOf(p1) + lenOf(p2);
      if (!best || t < best.total) best = { e, e2, p1, p2, total: t };
    }
    if (!best) return null;
    const s1 = stepsFor(m0, best.p1, here.f, best.e, false), s1pts = s1.points;
    s1.points = s1pts;
    s1.push({ at: best.p1[best.p1.length - 1], text: `Take the elevator to ${targetMap.name}.`, ride: targetMap.id });
    const s2all = stepsFor(targetMap, best.p2, best.e2, target, true), s2pts = s2all.points;
    const s2 = s2all.filter((s) => !/^Leave Elevator/.test(s.text));
    return { legs: [{ map: m0, pts: best.p1, way: s1.points, steps: s1 }, { map: targetMap, pts: best.p2, way: s2pts, steps: s2 }], target, total: best.total };
  }

  /* ---------------- public */
  function setHere(f, pt, mapId = state.map.id) {
    here = { mapId, f, pt: pt || (f ? centre(f) : null) };
    clear(true);
    const name = f ? f.name : "the point under your finger";
    $("#hereName").textContent = f ? f.name : "a point on " + state.map.name;
    $("#hereBar").hidden = false;
    draw();
    return name;
  }
  function clear(silent) {
    route = null; draw(); renderSteps();
    if (!silent && typeof stopGuide === "function") stopGuide(true);
  }
  function start(target, targetMap) {
    const r = plan(target, targetMap);
    if (!r) return null;
    route = Object.assign(r, { leg: 0, next: 0 });
    if (route.legs[0].map !== state.map) setMap(route.legs[0].map.id, false);
    route.freshUntil = performance.now() + 1400; draw(); renderSteps();
    const n = route.legs.reduce((s, l) => s + l.steps.length, 0);
    const fromName = here.f ? here.f.name : "your point";
    const first = route.legs[0].steps[0].text;
    return `From ${fromName} to ${target.name}: ${n} steps, about ${round(route.total)} ${units(route.legs[0].map)}. Step 1: ${first} Follow the blue line.`;
  }
  // the point the guide tone aims for: the next turn on the current floor
  function goal() {
    if (!route) return null;
    const leg = route.legs[route.leg];
    if (!leg || leg.map !== state.map) return null;
    const pts = leg.way;
    return pts[Math.min(route.next + 1, pts.length - 1)];
  }
  function onMove(pos) {
    const g = goal(); if (!g) return;
    const leg = route.legs[route.leg], tol = grid(leg.map).cell * 4;
    if (dist(pos, g) < tol && route.next + 1 < leg.way.length - 1) {
      route.next++;
      const s = leg.steps.find((x) => dist(x.at, g) < 1e-6) || leg.steps[Math.min(route.next, leg.steps.length - 1)];
      click(); if (s) say(s.text);
      renderSteps();
    } else if (dist(pos, g) < tol && route.next + 1 >= leg.way.length - 1 && route.leg < route.legs.length - 1) {
      const ride = leg.steps[leg.steps.length - 1];
      route.leg++; route.next = 0; chime(); say(ride.text + " Now on " + route.legs[route.leg].map.name + ". " + (route.legs[route.leg].steps[0] || {}).text);
      setMap(route.legs[route.leg].map.id, false);
      startGuide(route.target);
    }
  }
  function draw() {
    // floor buttons the route passes through carry a blue dot
    const on = new Set(route ? route.legs.map((l) => l.map.id) : []);
    document.querySelectorAll("#maps button").forEach((b) => b.classList.toggle("onroute", on.has(b.dataset.id)));
    if (typeof svg === "undefined" || !svg) return;
    svg.querySelectorAll(".route, .here").forEach((e) => e.remove());
    const fs = Math.max(...state.map.size) / 70;
    if (route) {
      route.legs.filter((l) => l.map === state.map).forEach((l) => {
        const pl = document.createElementNS(SVGNS, "polyline");
        pl.setAttribute("points", l.pts.map((p) => p.join(",")).join(" ")); pl.setAttribute("class", "route line" + (performance.now() < (route.freshUntil || 0) ? " fresh" : ""));
        pl.setAttribute("pathLength", "1"); pl.setAttribute("stroke-width", fs * 0.42);
        const under = pl.cloneNode(); under.setAttribute("class", "route casing"); under.setAttribute("stroke-width", fs * 0.75);
        svg.insertBefore(under, svg.querySelector(".cursor"));
        svg.insertBefore(pl, svg.querySelector(".cursor"));
        l.steps.forEach((s, i) => {
          if (s.end) return;
          const c = document.createElementNS(SVGNS, "circle"); c.setAttribute("cx", s.at[0]); c.setAttribute("cy", s.at[1]); c.setAttribute("r", fs * 0.35); c.setAttribute("class", "route rstep");
          svg.insertBefore(c, svg.querySelector(".cursor"));
        });
        const end = l.pts[l.pts.length - 1], e = document.createElementNS(SVGNS, "circle");
        e.setAttribute("cx", end[0]); e.setAttribute("cy", end[1]); e.setAttribute("r", fs * 0.6); e.setAttribute("class", "route rend");
        svg.insertBefore(e, svg.querySelector(".cursor"));
      });
    }
    if (here && here.mapId === state.map.id) {
      const p = here.f ? centre(here.f) : here.pt, g = document.createElementNS(SVGNS, "g"); g.setAttribute("class", "here");
      const ring = document.createElementNS(SVGNS, "circle"); ring.setAttribute("cx", p[0]); ring.setAttribute("cy", p[1]); ring.setAttribute("r", fs * 0.55); ring.setAttribute("class", "pulse"); g.appendChild(ring);
      const c = document.createElementNS(SVGNS, "circle"); c.setAttribute("cx", p[0]); c.setAttribute("cy", p[1]); c.setAttribute("r", fs * 0.55); c.setAttribute("class", "me"); g.appendChild(c);
      const t = document.createElementNS(SVGNS, "text"); t.setAttribute("x", p[0]); t.setAttribute("y", p[1] - fs * 1.1); t.setAttribute("text-anchor", "middle"); t.setAttribute("font-size", fs * 0.9); t.textContent = "You are here"; g.appendChild(t);
      svg.insertBefore(g, svg.querySelector(".cursor"));
    }
  }
  function renderSteps() {
    const box = $("#steps");
    if (!route) { box.hidden = true; box.querySelector("ol").textContent = ""; return; }
    box.hidden = false;
    $("#stepsTitle").textContent = `To ${route.target.name}`;
    $("#stepsMeta").textContent = `About ${round(route.total)} ${units(route.legs[0].map)}, ${Math.max(1, Math.round(route.total / 250))} min walk` + (route.legs.length > 1 ? ", one elevator ride" : "");
    const ol = box.querySelector("ol"); ol.textContent = "";
    route.legs.forEach((l, li) => l.steps.forEach((s, si) => {
      const li2 = document.createElement("li"), b = document.createElement("button");
      b.textContent = s.text; b.className = "steptext";
      if (li === route.leg && dist(s.at, l.way[Math.min(route.next, l.way.length - 1)]) < 1e-6 && !s.end) li2.className = "now";
      b.addEventListener("click", () => { if (l.map !== state.map) setMap(l.map.id, false); say(s.text); });
      li2.appendChild(b); ol.appendChild(li2);
    }));
  }
  function readAll() {
    if (!route) return;
    say(route.legs.flatMap((l) => l.steps.map((s) => s.text)).map((t, i) => `Step ${i + 1}. ${t}`).join(" "), { voice: true });
  }
  function clearHere() { here = null; $("#hereBar").hidden = true; clear(); }
  return { info: () => (route ? { total: route.total, target: route.target, legs: route.legs } : null), legs: () => (route ? route.legs : []), setHere, clearHere, start, plan, clear, goal, onMove, draw, readAll, get here() { return here; }, get active() { return !!route; } };
})();
window.Route = Route;
