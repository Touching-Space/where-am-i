/* Edit tab, laid out like our Braille Editor 3D (github.com/LeoLee7/Annotate_Braille):
   3D model on the left (click a surface to select it), the floor plan in the middle
   (click a shape to select it, or draw new shapes), and a sidebar on the right with
   the selected region, its braille code, preview, rotation, size and the label table.
   The same map object feeds the Touch view, so what is printed and what is touched
   stay one map. Geometry sizes follow build/build_print.py (mm on the plate). */
"use strict";
const Editor = (() => {
  const SVGNS = "http://www.w3.org/2000/svg";
  const PLATE_W = 215, MARGIN = 10, BOTTOM = 16, BASE = 2.0;
  const DOT_D = 1.5, DOT_H = 0.8, DOT_SP = 2.5, CELL_SP = 6.2;
  const FILLS = {
    room: { label: "Tall block: meeting room", geom: "poly", type: "block", h: 2.2 },
    lecture: { label: "Tall block: lecture room", geom: "poly", type: "block", h: 2.2 },
    ballroom: { label: "Lower block: ballroom", geom: "poly", type: "block", h: 1.6 },
    hall: { label: "Lower block: hall", geom: "poly", type: "block", h: 1.2 },
    venue: { label: "High block: main building", geom: "poly", type: "block", h: 2.6 },
    building: { label: "Block: building", geom: "poly", type: "block", h: 1.6 },
    public: { label: "Flat floor: corridor or lobby", geom: "poly", type: "flat", h: 0 },
    below: { label: "Diagonal ridges: no entry, open below", geom: "poly", type: "ridges", angle: 45, spacing: 3 },
    service: { label: "Diagonal ridges: staff only", geom: "poly", type: "ridges", angle: 45, spacing: 3 },
    terrace: { label: "Small bumps: terrace", geom: "poly", type: "bumps" },
    park: { label: "Small bumps: park", geom: "poly", type: "bumps" },
    water: { label: "Horizontal ridges: water", geom: "poly", type: "ridges", angle: 0, spacing: 2.5 },
    street: { label: "Raised line: street", geom: "line", type: "line", h: 1.0, w: 1.6 },
    wall: { label: "Raised line: wall", geom: "line", type: "line", h: 1.4, w: 1.2 },
    restroom: { label: "Round post: restrooms", geom: "point", type: "round", h: 3.0 },
    elevator: { label: "Square post: elevator", geom: "point", type: "square", h: 3.0 },
    poi: { label: "Round post: place", geom: "point", type: "round", h: 2.0 },
  };
  const LETTERS = "abcdefghijklmnopqrstuvwxyz";
  const LDOTS = ["1", "12", "14", "145", "15", "124", "1245", "125", "24", "245", "13", "123", "134", "1345", "135", "1234", "12345", "1235", "234", "2345", "136", "1236", "2456", "1346", "13456", "1356"];
  const LOWDIG = ["356", "2", "23", "25", "256", "26", "235", "2356", "236", "35"]; // 0-9, lowered
  const DOT_OFF = { 1: [0, 0], 2: [0, 1], 3: [0, 2], 4: [1, 0], 5: [1, 1], 6: [1, 2] };
  const COL = { base: [0.6, 0.6, 0.6], labeled: [0.5, 0.64, 0.46], sel: [0.8, 0.7, 0.36] };

  /* ---------------- braille: uncontracted UEB, number sign, letter sign after digits */
  function cells(text, compact = false) {
    const out = []; let num = false;
    for (const ch of String(text).toLowerCase()) {
      const d = "0123456789".indexOf(ch);
      if (d >= 0) {
        if (compact) { out.push(LOWDIG[d]); continue; }
        if (!num) { out.push("3456"); num = true; }
        out.push(LDOTS[(d + 9) % 10]);
      } else if (ch === " ") { out.push(""); num = false; }
      else {
        const i = LETTERS.indexOf(ch); if (i < 0) continue;
        if (num && i < 10) out.push("56");
        out.push(LDOTS[i]); num = false;
      }
    }
    return out;
  }
  const uni = (cs) => cs.map((c) => (c ? String.fromCharCode(0x2800 + [...c].reduce((a, d) => a + (1 << (d - 1)), 0)) : " ")).join("");
  const brl = (l) => uni(cells(l.code, l.compact));

  /* ---------------- state */
  let map = null, selF = null, selL = null, tool = "select", svg = null, vb = null, three = null, dirtyTimer = null;
  let review = false, issues = new Map(), placing = false, mode = "label";
  let uidSeq = 1;
  const $ = (s) => document.querySelector(s);
  const uid = () => "u" + (uidSeq++);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = (() => { try { const k = "__t"; localStorage.setItem(k, k); localStorage.removeItem(k); return localStorage; } catch (e) { return null; } })();
  const KEY = (m) => "feelvenue.edit." + m.id;

  function ensure(m) {
    m.features.forEach((f) => { if (!f._uid) f._uid = uid(); });
    if (!m._orig) m._orig = JSON.stringify(strip({ features: m.features, labels: m.labels || null }));
    if (!m.labels) m.labels = autoLabels(m);
    m.labels.forEach(upgrade);
    if (!m._undo) { m._undo = []; m._redo = []; }
  }
  // labels from the first version had {mode, text}; now every label prints its own code
  function upgrade(l) {
    if (l.code === undefined) { l.code = l.mode === "text" ? l.text : ""; l.desc = l.text; delete l.mode; delete l.text; }
    if (l.rot === undefined) l.rot = 0;
    if (l.scale === undefined) l.scale = 1;
  }
  function restoreSaved(m) {
    if (!store || m._restored) return; m._restored = true;
    try {
      const s = store.getItem(KEY(m)); if (!s) return;
      ensure(m); const o = JSON.parse(s); m.features = o.features; m.labels = o.labels; m.labels.forEach(upgrade); m._edited = true;
      [...m.features.map((f) => f._uid), ...m.labels.map((l) => l.id)].forEach((u) => { const n = +String(u).slice(1); if (n >= uidSeq) uidSeq = n + 1; });
    } catch (e) { /* ignore a broken save */ }
  }
  function autoSave() { if (store && map) try { store.setItem(KEY(map), JSON.stringify(strip({ features: map.features, labels: map.labels }))); } catch (e) { /* full */ } }
  function centroid(f) {
    if (f.point) return f.point;
    const pts = f.poly || f.lines[0];
    let x = 0, y = 0; pts.forEach((p) => { x += p[0]; y += p[1]; }); return [x / pts.length, y / pts.length];
  }
  function bbox(pts) { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
  const area = (p) => Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
  function pip(pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function segDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  // the shape under a map point: posts first, then lines, then the smallest polygon
  function featureAt(m, pt) {
    const tol = Math.max(...m.size) / 80;
    let best = null, score = Infinity;
    for (const f of m.features) {
      let s = Infinity;
      if (f.point) { if (Math.hypot(pt[0] - f.point[0], pt[1] - f.point[1]) <= Math.max(f.r || 0, tol)) s = -2; }
      else if (f.lines) { if (f.lines.some((l) => l.some((q, i) => i && segDist(pt, l[i - 1], q) < tol))) s = -1; }
      else if (pip(pt, f.poly)) s = area(f.poly);
      if (s < score) { score = s; best = f; }
    }
    return best;
  }
  function kOf(m) { return PLATE_W / m.size[0]; }
  function autoLabels(m) {
    const labels = [], k = kOf(m);
    const push = (f, desc) => labels.push({ id: uid(), attach: f._uid, dx: 0, dy: 0, code: LETTERS[labels.length].toUpperCase(), desc, rot: 0, scale: 1 });
    for (const b of m.blocks || []) {
      const f = m.features.find((g) => g.code === b.rooms[0]);
      if (f) push(f, `${b.label}, left to right: ${b.rooms.join(", ")}`);
    }
    for (const f of m.features) {
      if (f.stage !== 1 || !f.poly || f.code || f.kind === "street") continue;
      const [x0, y0, x1, y1] = bbox(f.poly);
      if ((x1 - x0) * k < 10 || (y1 - y0) * k < 11) continue;
      push(f, f.name);
      if (labels.length >= 26) break;
    }
    return labels;
  }
  const featOf = (m, l) => l.attach && m.features.find((g) => g._uid === l.attach);
  function anchorIn(m, l) {
    const f = featOf(m, l);
    if (f) { const c = centroid(f); return [c[0] + (l.dx || 0), c[1] + (l.dy || 0)]; }
    return [l.x ?? 0, l.y ?? 0];
  }
  const anchor = (l) => anchorIn(map, l);
  const labelsOf = (f) => map.labels.filter((l) => l.attach === f._uid);
  function strip(m) { return JSON.parse(JSON.stringify(m, (k, v) => (k[0] === "_" && k !== "_uid" ? undefined : v))); }
  function snapshot() { map._undo.push(JSON.stringify(strip({ features: map.features, labels: map.labels }))); if (map._undo.length > 60) map._undo.shift(); map._redo = []; }
  function restore(s) { const o = JSON.parse(s); map.features = o.features; map.labels = o.labels; selF = selL = null; changed(false); }
  function undo() { if (!map._undo.length) return; map._redo.push(JSON.stringify(strip({ features: map.features, labels: map.labels }))); restore(map._undo.pop()); }
  function redo() { if (!map._redo.length) return; map._undo.push(JSON.stringify(strip({ features: map.features, labels: map.labels }))); restore(map._redo.pop()); }
  function changed(full = true) {
    map._edited = true; autoSave();
    if (review) runReview();
    draw2D(); renderDetail(); renderLegend(); updateStatus();
    clearTimeout(dirtyTimer); dirtyTimer = setTimeout(rebuild3D, full ? 200 : 0);
  }
  function select(f, l) {
    if (selL && !selL.code && !selL.attach && selL !== l) map.labels = map.labels.filter((x) => x !== selL);
    selF = f || null; selL = l || null;
    if (selL && !selF) selF = featOf(map, selL) || null;
    if (selF && !selL) selL = labelsOf(selF)[0] || null;
    draw2D(); renderDetail(); highlightRow(); recolor();
  }
  function hint(t, warn) { const h = $("#edHint"); h.textContent = t; h.classList.toggle("warn", !!warn); }
  function flash(btn) { btn.classList.remove("flash"); void btn.offsetWidth; btn.classList.add("flash"); }

  /* ---------------- floor plan (middle)
     Two modes keep the base map safe while labelling:
     "label" mode: a click selects; dragging pans; only an already selected braille label can be dragged.
     "shape" mode: drawing tools appear; only an already selected shape or its corner handles can be dragged.
     Any drag starts only after the pointer moves 5 px, so a click never moves anything. */
  function toMapPt(e) {
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse());
    return [Math.max(0, Math.min(map.size[0], q.x)), Math.max(0, Math.min(map.size[1], q.y))];
  }
  function fitView() {
    const [W, H] = map.size, box = $("#edPlan").getBoundingClientRect(), pad = Math.max(W, H) * 0.03;
    const top = 44 * (Math.max(W, H) / Math.max(200, box.width)); // room for the plan buttons
    vb = [-pad, -pad - top, W + 2 * pad, H + 2 * pad + top];
  }
  function el(name, attrs, parent) { const e = document.createElementNS(SVGNS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function draw2D() {
    const box = $("#edPlan");
    if (!svg) { svg = el("svg", { class: "edsvg", role: "img", "aria-label": "Floor plan" }); box.prepend(svg); bindPlan(); }
    svg.setAttribute("viewBox", vb.join(" "));
    svg.setAttribute("class", "edsvg mode-" + mode + (mode === "shape" && tool !== "select" ? " drawing" : ""));
    svg.textContent = "";
    const unit = vb[2] / Math.max(300, box.clientWidth);
    el("rect", { x: 0, y: 0, width: map.size[0], height: map.size[1], class: "edframe" }, svg);
    const order = ["water", "park", "below", "service", "street", "wall", "building", "venue", "hall", "terrace", "public", "ballroom", "lecture", "room", "poi", "restroom", "elevator"];
    const labeled = new Set(map.labels.map((l) => l.attach));
    [...map.features].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).forEach((f) => {
      let e;
      if (f.point) e = el("circle", { cx: f.point[0], cy: f.point[1], r: (f.r || 10) * 0.6 }, svg);
      else if (f.lines) e = el("path", { d: f.lines.map((l) => "M" + l.map((p) => p.join(",")).join("L")).join(" ") }, svg);
      else e = el("polygon", { points: f.poly.map((p) => p.join(",")).join(" ") }, svg);
      e.setAttribute("class", `pf p-${f.kind}${f.lines ? " p-line" : ""}${labeled.has(f._uid) ? " lab" : ""}${selF === f ? " sel" : ""}`);
      e.dataset.uid = f._uid;
      el("title", {}, e).textContent = f.name + (f.code ? ` (${f.code})` : "");
    });
    // name tags like the OSM tags in Braille Editor 3D; a tag that would overlap a bigger one is skipped
    const fs = 11 * unit, placed = [];
    const pri = (f) => (f === selF ? 1e12 : 0) + (labeled.has(f._uid) ? 1e9 : 0) + (f.poly ? area(f.poly) : 0);
    map.features.filter((f) => !f.lines && (f.code || f.name)).sort((a, b) => pri(b) - pri(a)).forEach((f) => {
      const c = centroid(f), t = f.code || f.name, w = t.length * fs * 0.58 + fs * 0.9, h = fs * 1.5;
      const r = [c[0] - w / 2, c[1] - h - fs * 0.4, c[0] + w / 2, c[1] - fs * 0.4];
      if (f !== selF && placed.some((q) => r[0] < q[2] && q[0] < r[2] && r[1] < q[3] && q[1] < r[3])) return;
      placed.push(r);
      const g = el("g", { class: "tag" + (selF === f ? " sel" : ""), "data-uid": f._uid }, svg);
      el("rect", { x: r[0], y: r[1], width: w, height: h, rx: fs * 0.25 }, g);
      el("text", { x: c[0], y: (r[1] + r[3]) / 2, "font-size": fs, "text-anchor": "middle", "dominant-baseline": "central" }, g).textContent = t;
    });
    // braille labels at the point where the dots will print
    map.labels.forEach((l) => {
      const [x, y] = anchor(l), bad = review && issues.get(l.id);
      const t = el("text", { x, y, "font-size": fs * 1.7 * (l.scale || 1), class: "pbrl" + (selL === l ? " sel" : "") + (bad ? " bad" : ""), "text-anchor": "middle", "dominant-baseline": "central",
        transform: l.rot ? `rotate(${-l.rot} ${x} ${y})` : "" }, svg);
      t.textContent = brl(l) || "...";
      t.dataset.lid = l.id;
    });
    if (mode === "shape" && tool === "select" && selF && !selF.point) {
      (selF.poly ? selF.poly : selF.lines[0]).forEach((p, i) => el("circle", { cx: p[0], cy: p[1], r: unit * 6, class: "handle", "data-vi": i }, svg));
    }
    if (draft && draft.length) el("polyline", { points: [...draft, draftHover || draft[draft.length - 1]].map((p) => p.join(",")).join(" "), class: "draft" }, svg);
    if (rectDraft) { const [a, b] = rectDraft; el("rect", { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(a[0] - b[0]), height: Math.abs(a[1] - b[1]), class: "draft" }, svg); }
  }
  let draft = null, draftHover = null, rectDraft = null, press = null;
  function hitFeature(e) { const t = e.target.closest("[data-uid]"); return t ? map.features.find((f) => f._uid === t.dataset.uid) : null; }
  function hitLabel(e) { const t = e.target.closest("[data-lid]"); return t ? map.labels.find((l) => l.id === t.dataset.lid) : null; }
  function newFeature(f) { snapshot(); f._uid = uid(); f.stage = f.stage || 2; f.desc = f.desc || ""; map.features.push(f); selF = f; selL = null; changed(); }
  function placeFree(p) {
    snapshot(); setPlacing(false);
    const l = { id: uid(), x: p[0], y: p[1], code: "", desc: "", rot: 0, scale: 1 };
    map.labels.push(l); selF = null; selL = l; changed();
    hint("Type the braille code for this free label and press Enter");
    focusCode();
  }
  function bindPlan() {
    svg.addEventListener("pointerdown", (e) => {
      if (e.button > 0 && e.button !== 1) return;
      const p = toMapPt(e);
      svg.setPointerCapture(e.pointerId);
      if (placing) { placeFree(p); return; }
      if (mode === "shape" && tool !== "select") {
        if (tool === "rect") rectDraft = [p, p];
        else if (tool === "poly" || tool === "line") {
          if (!draft) draft = [];
          if (tool === "poly" && draft.length > 2 && Math.hypot(p[0] - draft[0][0], p[1] - draft[0][1]) < vb[2] / 80) { finishDraft(); return; }
          draft.push(p); draw2D();
        } else if (tool === "point") { newFeature({ name: "New post", kind: "restroom", point: p, r: Math.max(...map.size) / 60, stage: 3 }); setTool("select"); }
        return;
      }
      press = { sx: e.clientX, sy: e.clientY, p, l: hitLabel(e), f: hitFeature(e), h: e.target.classList.contains("handle") ? +e.target.dataset.vi : null, vb0: [...vb], active: null, pan: e.button === 1 };
    });
    svg.addEventListener("pointermove", (e) => {
      const p = toMapPt(e);
      if (rectDraft) { rectDraft[1] = p; draw2D(); return; }
      if (draft) { draftHover = p; draw2D(); return; }
      if (!press) return;
      if (!press.active) {
        if (Math.hypot(e.clientX - press.sx, e.clientY - press.sy) < 5) return;
        if (press.pan) press.active = "pan";
        else if (mode === "shape" && press.h !== null && selF) { snapshot(); press.active = "vertex"; }
        else if (press.l && mode !== "shape") { snapshot(); if (selL !== press.l) { selL = press.l; selF = featOf(map, press.l) || null; } press.active = "label"; press.a0 = anchor(press.l); }
        else if (mode === "shape" && press.f && press.f === selF && !press.l) { snapshot(); press.active = "move"; press.last = press.p; }
        else press.active = "pan";
      }
      if (press.active === "pan") {
        const r = svg.getBoundingClientRect(), s = vb[2] / r.width;
        vb[0] = press.vb0[0] - (e.clientX - press.sx) * s; vb[1] = press.vb0[1] - (e.clientY - press.sy) * s; draw2D();
      } else if (press.active === "move") {
        let dx = p[0] - press.last[0], dy = p[1] - press.last[1]; press.last = p;
        const f = selF, pts = f.point ? [f.point] : f.poly || f.lines.flat(), [bx0, by0, bx1, by1] = bbox(pts);
        dx = Math.max(-bx0, Math.min(map.size[0] - bx1, dx)); dy = Math.max(-by0, Math.min(map.size[1] - by1, dy));
        if (f.point) f.point = [f.point[0] + dx, f.point[1] + dy];
        else if (f.poly) f.poly = f.poly.map((q) => [q[0] + dx, q[1] + dy]);
        else f.lines = f.lines.map((l) => l.map((q) => [q[0] + dx, q[1] + dy]));
        draw2D();
      } else if (press.active === "vertex") {
        if (selF.poly) selF.poly[press.h] = p; else selF.lines[0][press.h] = p; draw2D();
      } else if (press.active === "label") {
        const l = press.l, nx = press.a0[0] + p[0] - press.p[0], ny = press.a0[1] + p[1] - press.p[1];
        const f = featOf(map, l);
        if (f) { const c = centroid(f); l.dx = nx - c[0]; l.dy = ny - c[1]; } else { l.x = nx; l.y = ny; }
        draw2D();
      }
    });
    const up = () => {
      if (rectDraft) {
        const [a, b] = rectDraft; rectDraft = null;
        if (Math.abs(a[0] - b[0]) > vb[2] / 200 && Math.abs(a[1] - b[1]) > vb[2] / 200) {
          const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
          newFeature({ name: "New room", kind: "room", poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }); setTool("select");
        } else draw2D();
        return;
      }
      if (!press) return;
      const pr = press; press = null;
      if (!pr.active) {
        if (pr.l) select(null, pr.l);
        else if (pr.f) { select(pr.f); if (mode === "label" && !selL) focusCode(); }
        else select(null, null);
      } else if (pr.active !== "pan") changed();
    };
    svg.addEventListener("pointerup", up);
    svg.addEventListener("pointercancel", () => { press = null; rectDraft = null; draw2D(); });
    svg.addEventListener("dblclick", (e) => { if (draft) { e.preventDefault(); finishDraft(); } });
    // pinch or Ctrl/Cmd + scroll zooms; plain two-finger scroll pans
    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { zoomAt(toMapPtFree(e), Math.exp(e.deltaY * 0.01)); return; }
      const s = vb[2] / svg.getBoundingClientRect().width;
      vb[0] += e.deltaX * s; vb[1] += e.deltaY * s; draw2D();
    }, { passive: false });
  }
  function toMapPtFree(e) { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); return [q.x, q.y]; }
  function zoomAt(p, s) { vb = [p[0] - (p[0] - vb[0]) * s, p[1] - (p[1] - vb[1]) * s, vb[2] * s, vb[3] * s]; draw2D(); }
  function finishDraft() {
    const pts = draft; draft = null; draftHover = null;
    if (tool === "poly" && pts.length >= 3) newFeature({ name: "New area", kind: "public", poly: pts, stage: 1 });
    else if (tool === "line" && pts.length >= 2) newFeature({ name: "New wall", kind: "wall", lines: [pts], stage: 1 });
    else draw2D();
    setTool("select");
  }
  const HINTS = {
    label: "Click a surface on the model or a shape on the plan, type its braille code, press Enter. Drag braille dots on the model or a label on the plan to move it.",
    select: "Click a shape to select it, then drag it or its corner handles. Drag empty space to pan.",
    rect: "Drag on the plan to draw a rectangle", poly: "Click corners on the plan; click the first corner or double-click to close",
    line: "Click points on the plan; double-click or press Enter to finish", point: "Click on the plan to place a post",
  };
  function setTool(t) {
    tool = t; draft = null; rectDraft = null;
    document.querySelectorAll("#edPlanTools [data-tool]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tool === t));
    hint(mode === "label" ? HINTS.label : HINTS[t]);
    if (svg) draw2D();
  }
  function setMode(m) {
    mode = m; setPlacing(false);
    $("#edModeLabel").setAttribute("aria-pressed", m === "label"); $("#edModeShape").setAttribute("aria-pressed", m === "shape");
    $("#edapp").classList.toggle("shape-mode", m === "shape");
    if (m === "label" && selF && !selL) selL = labelsOf(selF)[0] || null;
    setTool("select"); renderDetail();
  }
  function setPlacing(on) { placing = on; $("#edFree").classList.toggle("on", on); if (on) hint("Click on the model or the plan where the free label goes. Esc cancels."); }
  function focusCode() { setTimeout(() => { const i = $("#inp-code"); if (i) i.focus(); }, 0); }

  /* ---------------- sidebar */
  function renderDetail() {
    const box = $("#edDetail");
    editing = false;
    if (!selF && !selL) {
      box.innerHTML = `<div class="empty">${mode === "label" ? "Click a surface on the 3D model or a shape on the plan to label it" : "Click a shape on the plan to change it, or pick a drawing tool"}</div>`;
      return;
    }
    const f = selF, l = selL, isFree = l && !featOf(map, l);
    const k = kOf(map), info = [];
    if (f) {
      const pts = f.point ? [f.point] : f.poly || f.lines.flat(), [x0, y0, x1, y1] = bbox(pts), c = centroid(f), st = FILLS[f.kind] || {};
      const h = st.type === "flat" ? 0 : st.h !== undefined ? f.h ?? st.h : 0.6;
      info.push(`<b>Plan:</b> ${esc(f.name)}${f.code ? " (room " + esc(f.code) + ")" : ""}`);
      info.push(`<b>Fill:</b> ${esc((st.label || f.kind).split(":")[0])} &nbsp; <b>Size:</b> ${((x1 - x0) * k).toFixed(0)}x${((y1 - y0) * k).toFixed(0)}mm`);
      info.push(`<b>Position:</b> (${(MARGIN + c[0] * k).toFixed(1)}, ${(BOTTOM + (map.size[1] - c[1]) * k).toFixed(1)}) &nbsp; <b>Z:</b> ${(BASE + h).toFixed(2)}mm`);
      if (f.sqft || f.seats) info.push(`<span class="muted">${f.sqft ? f.sqft.toLocaleString() + " sq ft" : ""}${f.sqft && f.seats ? " · " : ""}${f.seats ? f.seats + " seats" : ""}</span>`);
    } else {
      const [x, y] = anchor(l);
      info.push(`<b>Free placement</b>`, `<b>Position:</b> (${(MARGIN + x * k).toFixed(1)}, ${(BOTTOM + (map.size[1] - y) * k).toFixed(1)}) mm`);
    }
    const iss = l && review && issues.get(l.id);
    if (iss) info.push(`<span class="issue">${iss.map(esc).join(" · ")}</span>`);
    const n = f ? labelsOf(f).length : 0;
    const idx = f ? map.features.indexOf(f) + 1 : map.labels.indexOf(l) + 1;
    const head = `<div class="dhead">${isFree ? "Free Label" : "Region"} #${idx}</div><div class="info">${info.join("<br>")}</div>`;
    if (mode === "shape" && f) {
      const geom = f.point ? "point" : f.lines ? "line" : "poly", st = FILLS[f.kind] || {};
      box.innerHTML = head + `
        <div class="field"><label for="inp-name">English name</label><input id="inp-name" value="${esc(f.name)}"></div>
        <div class="field"><label for="inp-fill">Fill (what the finger feels)</label><select id="inp-fill">${Object.entries(FILLS).filter(([, v]) => v.geom === geom).map(([kk, v]) => `<option value="${kk}" ${kk === f.kind ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select></div>
        ${st.h !== undefined && st.type !== "flat" ? `<div class="field"><label for="inp-h">Height (mm)</label><input id="inp-h" type="number" step="0.2" min="0" max="8" value="${f.h ?? st.h}"></div>` : ""}
        <div class="field"><label for="inp-stage">Shown in touch stage</label><select id="inp-stage">${[[1, "1 Main areas"], [2, "2 Rooms"], [3, "3 Restrooms, elevators"]].map(([v, t]) => `<option value="${v}" ${v === (f.stage || 2) ? "selected" : ""}>${t}</option>`).join("")}</select></div>
        <div class="field"><label for="inp-say">Spoken description (touch view)</label><input id="inp-say" value="${esc(f.desc || "")}"></div>
        <div class="row2"><button class="btn-s" id="btn-dup">Duplicate</button><button class="btn-d" id="btn-delshape">Delete shape</button></div>
        <button class="linkbtn" id="btn-tolabel">${n ? "Edit its braille label" : "Add a braille label"}</button>`;
      const on = (id, ev, fn) => $(id) && $(id).addEventListener(ev, fn);
      on("#inp-name", "change", (e) => { snapshot(); f.name = e.target.value; changed(); });
      on("#inp-fill", "change", (e) => { snapshot(); f.kind = e.target.value; delete f.h; changed(); });
      on("#inp-h", "change", (e) => { snapshot(); f.h = e.target.value === "" ? undefined : Math.max(0, Math.min(8, +e.target.value)); changed(); });
      on("#inp-stage", "change", (e) => { snapshot(); f.stage = +e.target.value; changed(); });
      on("#inp-say", "change", (e) => { snapshot(); f.desc = e.target.value; changed(); });
      on("#btn-dup", "click", () => {
        snapshot(); const g = JSON.parse(JSON.stringify(strip(f))); g._uid = uid(); g.name += " copy"; delete g.code; const o = map.size[0] / 40;
        if (g.point) g.point = [g.point[0] + o, g.point[1] + o]; else if (g.poly) g.poly = g.poly.map((q) => [q[0] + o, q[1] + o]); else g.lines = g.lines.map((ln) => ln.map((q) => [q[0] + o, q[1] + o]));
        map.features.push(g); selF = g; selL = null; changed();
      });
      on("#btn-delshape", "click", delShape);
      on("#btn-tolabel", "click", () => { setMode("label"); if (!selL) focusCode(); });
      return;
    }
    const code = l ? l.code : "", desc = l ? l.desc : f ? f.name : "", rot = l ? l.rot : 0, scale = l ? l.scale : 1, compact = l ? !!l.compact : false;
    const tabs = n > 1 ? `<div class="ltabs" role="group" aria-label="Labels on this region">${labelsOf(f).map((x, i) => `<button data-i="${i}" aria-pressed="${x === l}">${esc(x.code || "new")}</button>`).join("")}</div>` : "";
    box.innerHTML = head + tabs + `
      <div class="field"><label for="inp-code">Braille code</label><input id="inp-code" value="${esc(code)}" placeholder="e.g. A or 301" autocomplete="off" style="width:120px"></div>
      <div class="braille-box"><div class="meta">Braille Preview</div><div class="dots" id="bx-dots" aria-hidden="true"></div><div class="meta" id="bx-meta" aria-live="polite"></div></div>
      <label class="check"><input type="checkbox" id="inp-compact" ${compact ? "checked" : ""}> <span>Compact digits (lowered, saves a cell; not strict UEB)</span></label>
      <div class="field"><label for="inp-desc">Description (legend)</label><input id="inp-desc" value="${esc(desc)}" placeholder="Full name for the legend"></div>
      <div class="field"><label for="inp-rot">Rotation: <span id="rot-val">${rot}</span>&deg;</label><input id="inp-rot" type="range" min="0" max="345" step="15" value="${rot}"></div>
      <div class="field"><label for="inp-scale">Size: <span id="scale-val">${Math.round(scale * 100)}</span>%</label><input id="inp-scale" type="range" min="50" max="200" step="10" value="${Math.round(scale * 100)}"></div>
      ${l ? `<p class="saved" id="savedNote">Saved as you type</p><button class="btn-d wide" id="btn-clear-label">${isFree ? "Delete Free Label" : "Clear Label"}</button>`
          : `<button class="btn-p wide" id="btn-add-label">Add Label</button>`}
      ${f ? `<div class="row2">${l ? `<button class="btn-s" id="btn-addlabel">+ Another label here</button>` : ""}<button class="linkbtn" id="btn-toshape">Change this shape</button></div>` : ""}`;
    const codeIn = $("#inp-code"), meta = () => {
      const c = codeIn.value.trim(), cmp = $("#inp-compact").checked, sc = +$("#inp-scale").value / 100, cs = cells(c, cmp);
      $("#bx-dots").textContent = uni(cs) || "...";
      $("#bx-meta").textContent = c ? `${c} (${cs.length} cells, ${cs.length ? (((cs.length - 1) * CELL_SP + DOT_SP) * sc).toFixed(1) : 0}mm wide, dot ${(DOT_D * sc).toFixed(1)}mm${cmp ? ", compact digits" : ""})` : "";
    };
    meta();
    const set = (fn) => { if (!selL) return; if (!editing) { snapshot(); editing = true; } fn(selL); live(); };
    codeIn.addEventListener("input", () => { const pos = codeIn.selectionStart; codeIn.value = codeIn.value.toUpperCase(); codeIn.setSelectionRange(pos, pos); meta(); set((x) => { x.code = codeIn.value.trim(); }); });
    $("#inp-desc").addEventListener("input", (e) => set((x) => { x.desc = e.target.value; }));
    $("#inp-compact").addEventListener("change", (e) => { meta(); set((x) => { x.compact = e.target.checked; }); });
    $("#inp-rot").addEventListener("input", (e) => { $("#rot-val").textContent = e.target.value; set((x) => { x.rot = +e.target.value; }); });
    $("#inp-scale").addEventListener("input", (e) => { $("#scale-val").textContent = e.target.value; meta(); set((x) => { x.scale = +e.target.value / 100; }); });
    [...box.querySelectorAll("input")].forEach((i) => i.addEventListener("blur", () => { editing = false; }));
    [codeIn, $("#inp-desc")].forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (!selL) addLabel(); else i.blur(); } }));
    const on = (id, fn) => $(id) && $(id).addEventListener("click", fn);
    on("#btn-add-label", addLabel);
    on("#btn-clear-label", clearLabel);
    on("#btn-addlabel", () => { selL = null; renderDetail(); focusCode(); });
    on("#btn-toshape", () => setMode("shape"));
    box.querySelectorAll(".ltabs button").forEach((b) => b.addEventListener("click", () => select(f, labelsOf(f)[+b.dataset.i])));
  }
  let editing = false, liveTimer = null;
  function live() {
    map._edited = true; draw2D();
    clearTimeout(liveTimer); liveTimer = setTimeout(() => { autoSave(); if (review) runReview(); renderLegend(); updateStatus(); rebuild3D(); }, 150);
  }
  function addLabel() {
    const code = $("#inp-code").value.trim().toUpperCase();
    if (!code) { hint("Type a braille code first", true); $("#inp-code").focus(); return; }
    snapshot();
    selL = { id: uid(), attach: selF ? selF._uid : undefined, dx: 0, dy: 0, code, desc: $("#inp-desc").value.trim() || (selF ? selF.name : code), rot: +$("#inp-rot").value, scale: +$("#inp-scale").value / 100, compact: $("#inp-compact").checked };
    map.labels.push(selL);
    hint(`Added ${code}: ${selL.desc}. Click the next surface to go on.`);
    changed();
  }
  function clearLabel() {
    if (!selL) return;
    snapshot(); map.labels = map.labels.filter((x) => x !== selL);
    const f = selF; selL = f ? labelsOf(f)[0] || null : null; if (!f) selF = null;
    changed();
  }
  function delShape() {
    if (!selF) return; snapshot();
    const u = selF._uid; map.features = map.features.filter((g) => g !== selF); map.labels = map.labels.filter((l) => l.attach !== u);
    selF = selL = null; changed();
    hint("Shape deleted. Undo brings it back.");
  }

  /* ---------------- label table and status */
  function renderLegend() {
    const box = $("#edLegend");
    if (!map.labels.length) { box.innerHTML = `<div class="empty">No labels yet</div>`; return; }
    const regions = map.features.length;
    let html = `<div class="dhead">Labels (${map.labels.length}/${regions})</div><table><thead><tr><th>Code</th><th>Braille</th><th>Name</th></tr></thead><tbody>`;
    map.labels.forEach((l) => {
      html += `<tr data-lid="${l.id}" class="${l === selL ? "active" : ""}${review && issues.get(l.id) ? " bad" : ""}" tabindex="0"><td>${esc(l.code)}</td><td class="bc" aria-hidden="true">${brl(l)}</td><td>${esc(l.desc)}</td></tr>`;
    });
    box.innerHTML = html + "</tbody></table>";
    box.querySelectorAll("tr[data-lid]").forEach((tr) => {
      const go = () => select(null, map.labels.find((l) => l.id === tr.dataset.lid));
      tr.addEventListener("click", go); tr.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    });
  }
  function highlightRow() {
    $("#edLegend").querySelectorAll("tr[data-lid]").forEach((tr) => {
      const on = selL && tr.dataset.lid === selL.id; tr.classList.toggle("active", !!on);
      if (on) tr.scrollIntoView({ block: "nearest" });
    });
  }
  function updateStatus() {
    const labeledRegions = new Set(map.labels.map((l) => l.attach).filter(Boolean)).size;
    const bad = review ? ` | ${issues.size} with problems` : "";
    $("#edStatus").textContent = `${map.features.length} regions | ${labeledRegions} labeled | ${map.labels.length} labels${bad} | ${store ? "auto-saved" : "not saved (storage blocked)"}`;
  }

  /* ---------------- review: geometric checks on every label */
  function labelRect(l) {
    const cs = cells(l.code, l.compact), k = kOf(map), s = l.scale || 1;
    const w = (((cs.length - 1) * CELL_SP + DOT_SP) * s) / k, h = (2 * DOT_SP * s) / k;
    const [x, y] = anchor(l), a = ((l.rot || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const pad = 1 / k;
    return [[-w / 2 - pad, -h / 2 - pad], [w / 2 + pad, -h / 2 - pad], [w / 2 + pad, h / 2 + pad], [-w / 2 - pad, h / 2 + pad]].map(([u, v]) => [x + u * ca + v * sa, y - u * sa + v * ca]);
  }
  function runReview() {
    issues = new Map();
    const add = (l, t) => { if (!issues.has(l.id)) issues.set(l.id, []); issues.get(l.id).push(t); };
    const rects = map.labels.map(labelRect);
    map.labels.forEach((l, i) => {
      if (!cells(l.code, l.compact).length) { add(l, "no braille code"); return; }
      const r = rects[i];
      if (r.some(([x, y]) => x < 0 || y < 0 || x > map.size[0] || y > map.size[1])) add(l, "extends off map edge");
      const f = featOf(map, l);
      if (f && f.poly && r.some((p) => !pip(p, f.poly))) add(l, `wider than ${f.name}`);
      const under = featureAt(map, anchor(l));
      if (!f) { if (!under || (FILLS[under.kind] || {}).type !== "block") add(l, "on flat floor (no raised surface)"); }
      else if (f.lines || f.point) add(l, "on a line or post; move it onto a surface");
      map.labels.forEach((m2, j) => {
        if (j <= i) return;
        const [a0, b0, a1, b1] = bbox(r), [c0, d0, c1, d1] = bbox(rects[j]);
        if (a0 < c1 && c0 < a1 && b0 < d1 && d0 < b1) { add(l, `overlaps ${m2.code || "a label"}`); add(m2, `overlaps ${l.code || "a label"}`); }
        if (l.code && l.code === m2.code && (l.desc !== m2.desc)) { add(l, `same code as ${m2.desc}`); add(m2, `same code as ${l.desc}`); }
      });
    });
  }
  function setReview(on) {
    review = on; $("#edReview").setAttribute("aria-pressed", on);
    if (on) { runReview(); hint(issues.size ? `Review: ${issues.size} labels need a look (red)` : "Review: no problems found", !!issues.size); }
    else hint(mode === "label" ? HINTS.label : HINTS[tool]);
    draw2D(); renderDetail(); renderLegend(); updateStatus(); recolor();
  }

  /* ---------------- printable geometry (plate mm, z up) */
  const S = 100;
  const toPath = (pts) => pts.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
  function offset(paths, d, open = false, round = false) {
    const co = new ClipperLib.ClipperOffset(2, 25), out = new ClipperLib.Paths();
    co.AddPaths(paths, round || open ? ClipperLib.JoinType.jtRound : ClipperLib.JoinType.jtMiter, open ? ClipperLib.EndType.etOpenRound : ClipperLib.EndType.etClosedPolygon);
    co.Execute(out, d * S); return out;
  }
  function boolOp(a, b, type) {
    const c = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree();
    c.AddPaths(a, ClipperLib.PolyType.ptSubject, true); if (b) c.AddPaths(b, ClipperLib.PolyType.ptClip, true);
    c.Execute(type, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    return ClipperLib.JS.PolyTreeToExPolygons(tree);
  }
  const exToPaths = (exs) => exs.flatMap((e) => [e.outer, ...e.holes]);
  function inside(pt, exs) {
    const q = { X: Math.round(pt[0] * S), Y: Math.round(pt[1] * S) };
    return exs.some((e) => ClipperLib.Clipper.PointInPolygon(q, e.outer) === 1 && !e.holes.some((h) => ClipperLib.Clipper.PointInPolygon(q, h) !== 0));
  }
  // returns base parts tagged by feature, and dot parts tagged by label
  function buildParts(m) {
    const T = THREE, W = m.size[0], Hh = m.size[1], k = PLATE_W / W;
    const plateW = PLATE_W + 2 * MARGIN, plateH = MARGIN + Hh * k + BOTTOM;
    const P = ([x, y]) => [MARGIN + x * k, BOTTOM + (Hh - y) * k];
    const base = [], dots = [];
    let tag = null, clip = null;
    const mx0 = MARGIN, my0 = BOTTOM, mx1 = MARGIN + PLATE_W, my1 = BOTTOM + Hh * k;
    const inMap = (x, y) => x >= mx0 && x <= mx1 && y >= my0 && y <= my1;
    const push = (g) => { g.userData.tag = tag; base.push(g); };
    const extrudeEx = (exs, z0, h) => {
      if (h <= 0) return;
      // raised features are cut to the map area so nothing hangs off the plate
      if (clip) exs = boolOp(exToPaths(exs), clip, ClipperLib.ClipType.ctIntersection);
      for (const e of exs) {
        if (Math.abs(ClipperLib.Clipper.Area(e.outer)) < 4) continue;
        const sh = new T.Shape(e.outer.map((p) => new T.Vector2(p.X / S, p.Y / S)));
        e.holes.forEach((hp) => sh.holes.push(new T.Path(hp.map((p) => new T.Vector2(p.X / S, p.Y / S)))));
        const g = new T.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 2 });
        g.translate(0, 0, z0); push(g);
      }
    };
    const rect = (x0, y0, x1, y1) => [toPath([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])];
    extrudeEx(boolOp(rect(0, 0, plateW, plateH), null, ClipperLib.ClipType.ctUnion), 0, BASE);
    extrudeEx(boolOp([toPath([[1.5, plateH - 1.5], [9, plateH - 1.5], [1.5, plateH - 9]])], null, ClipperLib.ClipType.ctUnion), BASE, 1.5);
    clip = rect(mx0, my0, mx1, my1);
    const top = BASE;
    const polyOf = (f) => [toPath(f.poly.map(P))];
    if (m.units === "ft") {
      const solids = m.features.filter((f) => f.poly && !["water", "park", "street"].includes(f.kind));
      if (solids.length) {
        const U = boolOp(solids.flatMap((f) => offset(polyOf(f), 0.6)), null, ClipperLib.ClipType.ctUnion);
        const O = offset(offset(exToPaths(U), 0.8), -0.8);
        extrudeEx(boolOp(offset(O, 0.6), offset(O, -0.6), ClipperLib.ClipType.ctDifference), top, 1.4);
      }
    }
    const pads = new Set(), heights = {};
    for (const f of m.features) {
      tag = f._uid;
      const st = FILLS[f.kind] || FILLS.building, h = f.h ?? st.h;
      if (f.poly) {
        const pp = polyOf(f);
        if (st.type === "block") { extrudeEx(boolOp(offset(pp, -0.45), null, ClipperLib.ClipType.ctUnion), top, h); heights[f._uid] = top + h; }
        else if (st.type === "ridges") {
          const [x0, y0, x1, y1] = bbox(f.poly.map(P)), L = Math.hypot(x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
          const a = (st.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), strips = [];
          for (let t = -L; t < L; t += st.spacing) strips.push(toPath([[-L, t - 0.4], [L, t - 0.4], [L, t + 0.4], [-L, t + 0.4]].map(([u, v]) => [cx + u * ca - v * sa, cy + u * sa + v * ca])));
          extrudeEx(boolOp(strips, offset(pp, -0.8), ClipperLib.ClipType.ctIntersection), top, 0.6);
          heights[f._uid] = top + 0.6; pads.add(f._uid);
        } else if (st.type === "bumps") {
          const inner = boolOp(offset(pp, -1), null, ClipperLib.ClipType.ctUnion), [x0, y0, x1, y1] = bbox(f.poly.map(P));
          for (let x = x0 + 2; x < x1; x += 4) for (let y = y0 + 2; y < y1; y += 4) if (inside([x, y], inner) && inMap(x, y)) { const g = new T.CylinderGeometry(0.6, 0.6, 0.5, 8); g.rotateX(Math.PI / 2); g.translate(x, y, top + 0.25); push(g); }
          heights[f._uid] = top + 0.6; pads.add(f._uid);
        } else {
          // flat floor: a hair-thin tile so the surface can be clicked and coloured
          extrudeEx(boolOp(offset(pp, -0.45), null, ClipperLib.ClipType.ctUnion), top, 0.05); heights[f._uid] = top;
        }
      } else if (f.lines) {
        extrudeEx(boolOp(offset(f.lines.map((l) => toPath(l.map(P))), (st.w || 1.6) / 2, true), null, ClipperLib.ClipType.ctUnion), top, h ?? 1);
      } else if (f.point) {
        const [x, y] = P(f.point);
        if (!inMap(x, y)) continue;
        const g = st.type === "square" ? new T.BoxGeometry(3.2, 3.2, h) : new T.CylinderGeometry(1.6, 1.6, h, 14);
        if (st.type !== "square") g.rotateX(Math.PI / 2);
        g.translate(x, y, top + h / 2); push(g);
      }
    }
    tag = null;
    // braille: hemispherical dots on the surface of the shape the label sits on
    const dot = (x, y, z, s) => { const g = new T.SphereGeometry((DOT_D / 2) * s, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.rotateX(Math.PI / 2); g.scale(1, 1, DOT_H / ((DOT_D / 2) * s)); g.translate(x, y, z); return g; };
    const braille = (cs, cx, cy, z, rot = 0, s = 1) => {
      const w = ((cs.length - 1) * CELL_SP + DOT_SP) * s, a = (rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), out = [];
      cs.forEach((c, i) => [...c].forEach((d) => {
        const [ox, oy] = DOT_OFF[d], u = -w / 2 + (i * CELL_SP + ox * DOT_SP) * s, v = (DOT_SP - oy * DOT_SP) * s;
        out.push(dot(cx + u * ca - v * sa, cy + u * sa + v * ca, z, s));
      }));
      return out;
    };
    for (const l of m.labels) {
      const cs = cells(l.code, l.compact); if (!cs.length) continue;
      const [ax, ay] = P(anchorIn(m, l)), s = l.scale || 1, w = ((cs.length - 1) * CELL_SP + DOT_SP) * s;
      let z = (l.attach && heights[l.attach]) || top;
      if (!l.attach) { const u = featureAt(m, anchorIn(m, l)); if (u && heights[u._uid]) { z = heights[u._uid]; if (pads.has(u._uid)) l._pad = true; } }
      if ((l.attach && pads.has(l.attach)) || l._pad) {
        tag = l.attach || null;
        const a = ((l.rot || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), hw = w / 2 + 1.6, hh = 4.6 * s;
        extrudeEx(boolOp([toPath([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([u, v]) => [ax + u * ca - v * sa, ay + u * sa + v * ca]))], null, ClipperLib.ClipType.ctUnion), top, 0.6);
        tag = null; z = top + 0.6; delete l._pad;
      }
      dots.push({ id: l.id, geoms: braille(cs, ax, ay, z, l.rot || 0, s) });
    }
    const title = cells(m.short === "Outside" ? "chi venue area" : (m.short || m.name).toLowerCase());
    dots.push({ id: null, geoms: braille(title, MARGIN + ((title.length - 1) * CELL_SP + DOT_SP) / 2, BOTTOM - 5 - DOT_SP, top) });
    return { base, dots, plateW, plateH };
  }
  function merge(list, withRanges) {
    const parts = list.map((g) => (g.index ? Object.assign(g.toNonIndexed(), { userData: g.userData }) : g));
    const n = parts.reduce((a, g) => a + g.attributes.position.count, 0), pos = new Float32Array(n * 3), ranges = [];
    let o = 0;
    parts.forEach((g) => { const c = g.attributes.position.count; if (withRanges) ranges.push([o / 3, c, g.userData.tag]); pos.set(g.attributes.position.array, o); o += c * 3; });
    const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.computeVertexNormals();
    if (withRanges) out.userData.ranges = ranges;
    return out;
  }
  function buildPrint(m) {
    const { base, dots, plateW, plateH } = buildParts(m);
    return { geom: merge([...base, ...dots.flatMap((d) => d.geoms)]), plateW, plateH };
  }

  /* ---------------- 3D model (left): click a surface to select it */
  async function ensureLibs() {
    const load = (src) => new Promise((ok, bad) => { if ([...document.scripts].some((s) => s.src === src)) return ok(); const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
    if (!window.THREE) await load("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js");
    if (!THREE.OrbitControls) await load("https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js");
    if (!window.ClipperLib) await load("https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/clipper.js");
  }
  function initThree() {
    const box = $("#ed3d"), T = THREE;
    const renderer = new T.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setClearColor(0xeef1f5); box.prepend(renderer.domElement);
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(35, 1, 1, 3000);
    scene.add(new T.HemisphereLight(0xffffff, 0x444444, 0.5));
    const sun = new T.DirectionalLight(0xffffff, 0.7); sun.position.set(-160, 260, 120); scene.add(sun);
    const controls = new T.OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2.05;
    const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    const dotMat = new T.MeshStandardMaterial({ color: 0xbdbdbd, roughness: 0.6 });
    const goldMat = new T.MeshStandardMaterial({ color: 0xffc24b, emissive: 0x6a4a00, roughness: 0.4 });
    const redMat = new T.MeshStandardMaterial({ color: 0xff4d3d, emissive: 0x5a0a00, roughness: 0.4 });
    const selMat = new T.MeshStandardMaterial({ color: 0xf0d070, emissive: 0x3a2a00, roughness: 0.5 });
    const size = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    new ResizeObserver(size).observe(box); size();
    (function loop() { requestAnimationFrame(loop); if (!$("#v-edit").hidden) { controls.update(); renderer.render(scene, camera); } })();
    const ray = new T.Raycaster(); let downAt = null;
    // a braille label on the model can be dragged across the plate; the plan follows
    let drag = null;
    const toNdc = (e) => { const r = renderer.domElement.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }; };
    const mapPt = (pt) => { const k = kOf(map), px = pt.x + three.cx, py = -pt.z + three.cy; return [(px - MARGIN) / k, map.size[1] - (py - BOTTOM) / k]; };
    renderer.domElement.addEventListener("pointerdown", (e) => {
      downAt = [e.clientX, e.clientY, e.button];
      if (e.button !== 0 || placing || !three.mesh) return;
      ray.setFromCamera(toNdc(e), camera);
      let hit = ray.intersectObjects(three.dotMeshes)[0];
      if (!hit) {
        // the dots are small: also take the label whose centre is within a fingertip of the press
        const r = renderer.domElement.getBoundingClientRect(); let best = null, bd = 18;
        three.dotMeshes.forEach((d) => {
          if (!d.geometry.boundingBox) d.geometry.computeBoundingBox();
          const c = new T.Vector3(); d.geometry.boundingBox.getCenter(c); c.add(d.position); c.y = d.geometry.boundingBox.max.y;
          const v = c.clone().project(camera), sx = r.left + (v.x + 1) / 2 * r.width, sy = r.top + (1 - v.y) / 2 * r.height;
          const dd = Math.hypot(sx - e.clientX, sy - e.clientY); if (dd < bd) { bd = dd; best = { object: d, point: c }; }
        });
        hit = best;
      }
      if (!hit) return;
      const l = map.labels.find((x) => x.id === hit.object.userData.lid); if (!l) return;
      controls.enabled = false; renderer.domElement.setPointerCapture(e.pointerId);
      const plane = new T.Plane(new T.Vector3(0, 1, 0), -hit.point.y);
      drag = { l, mesh: hit.object, plane, p0: hit.point.clone(), m0: mapPt(hit.point), a0: anchor(l), moved: false };
      if (selL !== l) select(null, l);
      drag.mesh = three.dotMeshes.find((d) => d.userData.lid === l.id) || drag.mesh;
    });
    renderer.domElement.addEventListener("pointermove", (e) => {
      if (!drag) return;
      ray.setFromCamera(toNdc(e), camera);
      const q = new T.Vector3(); if (!ray.ray.intersectPlane(drag.plane, q)) return;
      if (!drag.moved) { snapshot(); drag.moved = true; }
      drag.mesh.position.set(q.x - drag.p0.x, 0, q.z - drag.p0.z);
      const m = mapPt(q), nx = drag.a0[0] + m[0] - drag.m0[0], ny = drag.a0[1] + m[1] - drag.m0[1], l = drag.l, f = featOf(map, l);
      if (f) { const c = centroid(f); l.dx = nx - c[0]; l.dy = ny - c[1]; } else { l.x = nx; l.y = ny; }
      draw2D();
    });
    const endDrag = () => { if (!drag) return false; const d = drag; drag = null; controls.enabled = true; if (d.moved) changed(); return true; };
    renderer.domElement.addEventListener("pointercancel", endDrag);
    renderer.domElement.addEventListener("pointerup", (e) => {
      if (drag) { const moved = drag.moved; endDrag(); if (moved) return; }
      if (!downAt || downAt[2] !== 0 || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || !three.mesh) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, camera);
      const hit = ray.intersectObjects([three.mesh, ...three.dotMeshes])[0];
      if (!hit) return;
      const px = hit.point.x + three.cx, py = -hit.point.z + three.cy, k = kOf(map);
      const mp = [(px - MARGIN) / k, map.size[1] - (py - BOTTOM) / k];
      if (placing) { placeFree([Math.max(0, Math.min(map.size[0], mp[0])), Math.max(0, Math.min(map.size[1], mp[1]))]); return; }
      if (hit.object.userData.lid) { select(null, map.labels.find((l) => l.id === hit.object.userData.lid)); return; }
      let tag = null;
      for (const [s0, c, t] of three.mesh.geometry.userData.ranges) if (hit.face.a >= s0 && hit.face.a < s0 + c) { tag = t; break; }
      const f = tag ? map.features.find((g) => g._uid === tag) : null;
      if (!f) { select(null, null); hint("That is the plate base. To label open ground, use + Free Label", true); flash($("#edFree")); return; }
      select(f); if (mode === "label" && !selL) focusCode();
    });
    window.__edThree = () => three;
    three = { scene, camera, controls, mat, dotMat, goldMat, redMat, selMat, mesh: null, dotMeshes: [], framed: null, cx: 0, cy: 0 };
  }
  function setCamera(kind) {
    if (!three || !three.mesh) return;
    // pull back when the pane is narrow so the whole plate stays in view
    const r = three.radius * Math.max(0.8, 1.25 / three.camera.aspect);
    if (kind === "top") three.camera.position.set(0, r * 3.2, 0.01); else three.camera.position.set(0, r * 2.1, r * 2.2);
    three.controls.target.set(0, 0, 0); three.controls.update();
  }
  function rebuild3D() {
    if (!three || !window.ClipperLib) return;
    const { base, dots, plateW, plateH } = buildParts(map);
    const cx = plateW / 2, cy = plateH / 2;
    const place = (g) => { g.translate(-cx, -cy, 0); g.rotateX(-Math.PI / 2); return g; };
    const geom = place(merge(base, true));
    geom.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geom.attributes.position.count * 3), 3));
    if (three.mesh) { three.scene.remove(three.mesh); three.mesh.geometry.dispose(); }
    three.dotMeshes.forEach((d) => { three.scene.remove(d); d.geometry.dispose(); });
    three.mesh = new THREE.Mesh(geom, three.mat); three.scene.add(three.mesh);
    three.dotMeshes = dots.filter((d) => d.geoms.length).map((d) => { const mm = new THREE.Mesh(place(merge(d.geoms)), three.dotMat); mm.userData.lid = d.id; three.scene.add(mm); return mm; });
    three.cx = cx; three.cy = cy; three.radius = Math.max(plateW, plateH) / 2;
    if (three.framed !== map) { setCamera("tilt"); three.framed = map; }
    recolor();
  }
  function recolor() {
    if (!three || !three.mesh) return;
    const g = three.mesh.geometry, col = g.attributes.color, labeled = new Set(map.labels.map((l) => l.attach));
    for (const [s0, c, t] of g.userData.ranges) {
      const rgb = t && selF && t === selF._uid ? COL.sel : t && labeled.has(t) ? COL.labeled : COL.base;
      for (let i = s0; i < s0 + c; i++) col.setXYZ(i, rgb[0], rgb[1], rgb[2]);
    }
    col.needsUpdate = true;
    three.mat.transparent = review; three.mat.opacity = review ? 0.35 : 1; three.mat.depthWrite = !review; three.mat.needsUpdate = true;
    three.dotMeshes.forEach((d) => {
      const id = d.userData.lid;
      d.material = review ? (issues.get(id) ? three.redMat : three.goldMat) : selL && id === selL.id ? three.selMat : three.dotMat;
    });
  }

  /* ---------------- files */
  function save(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  function stlBlob(geom) {
    const pos = geom.attributes.position.array, n = pos.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
    dv.setUint32(80, n, true);
    let o = 84;
    for (let i = 0; i < n; i++) {
      const a = i * 9, ux = pos[a + 3] - pos[a], uy = pos[a + 4] - pos[a + 1], uz = pos[a + 5] - pos[a + 2], vx = pos[a + 6] - pos[a], vy = pos[a + 7] - pos[a + 1], vz = pos[a + 8] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
      dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true);
      for (let j = 0; j < 9; j++) dv.setFloat32(o + 12 + j * 4, pos[a + j], true);
      o += 50;
    }
    return new Blob([buf], { type: "model/stl" });
  }
  function legendText(m) {
    const lines = [`Where Am I, printed map: ${m.name}`, "", "Raised triangle = top left corner. Top edge = " + m.top + ".", "",
      "Braille codes on the map:", ...m.labels.filter((l) => l.code).map((l) => `${brl(l)}  ${l.code}: ${l.desc}  |  ${uni(cells(l.desc))}`)];
    return lines.join("\n");
  }
  function mapContentText(m) {
    const groups = {};
    m.features.forEach((f) => { const g = (FILLS[f.kind] || { label: "Other" }).label.split(": ")[0]; (groups[g] = groups[g] || []).push(f.name + (f.code ? ` (${f.code})` : "")); });
    return [`${m.name}. ${m.summary || ""}`, "", ...Object.entries(groups).map(([g, list]) => `${g}: ${[...new Set(list)].join(", ")}.`)].join("\n");
  }
  const slug = () => (map.short || map.name).toLowerCase().replace(/[^a-z0-9]+/g, "_");

  /* ---------------- wiring */
  let wired = false;
  function wire() {
    if (wired) return; wired = true;
    document.querySelectorAll("#edPlanTools [data-tool]").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));
    $("#edZoomIn").addEventListener("click", () => zoomAt([vb[0] + vb[2] / 2, vb[1] + vb[3] / 2], 1 / 1.3));
    $("#edZoomOut").addEventListener("click", () => zoomAt([vb[0] + vb[2] / 2, vb[1] + vb[3] / 2], 1.3));
    $("#edFit").addEventListener("click", () => { fitView(); draw2D(); });
    $("#edTop").addEventListener("click", (e) => { const top = !(three && three.camera.position.z < 1); setCamera(top ? "top" : "tilt"); e.target.textContent = top ? "Tilted View" : "Top View"; });
    $("#edFree").addEventListener("click", () => { if (mode !== "label") setMode("label"); setPlacing(!placing); if (!placing) hint(HINTS.label); });
    $("#edModeLabel").addEventListener("click", () => setMode("label"));
    $("#edModeShape").addEventListener("click", () => setMode("shape"));
    $("#edReview").addEventListener("click", () => setReview(!review));
    $("#edClearAll").addEventListener("click", () => { if (!map.labels.length) return; if (!confirm(`Remove all ${map.labels.length} braille labels from ${map.name}? Shapes stay.`)) return; snapshot(); map.labels = []; selL = null; changed(); });
    $("#edUndo").addEventListener("click", undo); $("#edRedo").addEventListener("click", redo);
    $("#edAuto").addEventListener("click", () => { snapshot(); map.labels = autoLabels(map); selL = null; changed(); hint("Labels reset to the automatic A to Z keys"); });
    $("#edRevert").addEventListener("click", () => {
      if (!confirm(`Put ${map.name} back to the original floor plan and labels? Your edits to this map are removed.`)) return;
      snapshot(); const o = JSON.parse(map._orig); map.features = o.features; map.labels = o.labels || autoLabels(map); map.labels.forEach(upgrade);
      selF = selL = null; changed(); map._edited = false; if (store) store.removeItem(KEY(map));
    });
    $("#edNew").addEventListener("click", () => {
      const n = state.data.maps.filter((m) => m.id.startsWith("NEW")).length + 1;
      const m = { id: "NEW" + n, name: "New map " + n, short: "New " + n, units: "m", size: [200, 150], top: "North", summary: "A new map.", features: [], blocks: [], labels: [] };
      state.data.maps.push(m); addMapButton(m); setMap(m.id, false);
    });
    $("#edStl").addEventListener("click", () => { const { geom } = buildPrint(map); save(`${slug()}_braille.stl`, stlBlob(geom)); });
    $("#edExport").addEventListener("click", () => {
      const data = Object.assign(strip(map), { legend_text: legendText(map), map_content_text: mapContentText(map) });
      save(`${slug()}_annotations.json`, new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
      setTimeout(() => save(`${slug()}_legend.txt`, new Blob([legendText(map)], { type: "text/plain" })), 300);
      setTimeout(() => save(`${slug()}_mapcontent.txt`, new Blob([mapContentText(map)], { type: "text/plain" })), 600);
    });
    $("#edImport").addEventListener("change", async (e) => {
      const file = e.target.files[0]; if (!file) return;
      const m = JSON.parse(await file.text());
      if (m.features && (!m.id || m.id === map.id)) { snapshot(); map.features = m.features; map.labels = (m.labels || []); map.labels.forEach(upgrade); ensure(map); selF = selL = null; changed(); }
      else { m.id = m.id || "IMP" + Date.now(); const i = state.data.maps.findIndex((x) => x.id === m.id); if (i >= 0) state.data.maps[i] = m; else { state.data.maps.push(m); addMapButton(m); } setMap(m.id, false); }
      e.target.value = "";
    });
    document.addEventListener("keydown", (e) => {
      if ($("#v-edit").hidden || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); if (mode === "label") clearLabel(); else delShape(); return; }
      if (e.key === "Enter" && draft) { finishDraft(); return; }
      if (e.key === "Escape") { draft = null; rectDraft = null; setPlacing(false); select(null, null); setTool("select"); return; }
      const t = { v: "select", r: "rect", p: "poly", l: "line", o: "point" }[e.key.toLowerCase()];
      if (t && mode === "shape" && !e.metaKey && !e.ctrlKey && !e.altKey) setTool(t);
    });
    // resizer between model and plan
    const rz = $("#edResizer"), planBox = $("#edPlan");
    rz.addEventListener("pointerdown", (e) => {
      rz.setPointerCapture(e.pointerId); const mid = rz.parentElement.getBoundingClientRect();
      const mv = (ev) => { planBox.style.flexBasis = Math.max(150, Math.min(mid.width - 200, mid.right - ev.clientX)) + "px"; };
      rz.addEventListener("pointermove", mv); rz.addEventListener("pointerup", () => rz.removeEventListener("pointermove", mv), { once: true });
    });
    document.addEventListener("mapchange", () => { if (!$("#v-edit").hidden) open(); });
  }
  async function open() {
    wire();
    try { await ensureLibs(); } catch (e) { hint("The 3D libraries could not load; the plan still works.", true); }
    if (window.THREE && !three) initThree();
    if (map !== state.map) { map = state.map; restoreSaved(map); ensure(map); selF = selL = null; fitView(); if (three) three.framed = null; }
    if (review) runReview();
    setTool(tool); draw2D(); renderDetail(); renderLegend(); updateStatus(); rebuild3D();
  }
  function printGeometryFor(m) { restoreSaved(m); ensure(m); return buildPrint(m); }
  function legendFor(m) {
    restoreSaved(m); ensure(m);
    const k = kOf(m), title = (m.short || m.name).toLowerCase();
    return { title, title_braille: uni(cells(title)), top: m.top,
      plate_mm: [Math.round(PLATE_W + 2 * MARGIN), Math.round(MARGIN + m.size[1] * k + BOTTOM)],
      symbols: [["Raised triangle", "top left corner"], ["Raised line around the edge", "outside wall of the building"],
        ...Object.values(FILLS).filter((v, i, a) => a.findIndex((x) => x.label.split(":")[0] === v.label.split(":")[0]) === i).map((v) => v.label.split(": "))],
      keys: m.labels.filter((l) => l.code).map((l) => ({ key: l.code, braille: brl(l), text: l.desc, text_braille: uni(cells(l.desc)) })) };
  }
  // a saved edit from an earlier visit counts as the map from the start
  function downloadEdited(m, what) {
    restoreSaved(m); ensure(m);
    const sl = (m.short || m.name).toLowerCase().replace(/[^a-z0-9]+/g, "_");
    if (what === "stl") save(`${sl}_braille.stl`, stlBlob(buildPrint(m).geom));
    else save(`${sl}_legend.txt`, new Blob([legendText(m)], { type: "text/plain" }));
  }
  return { open, downloadEdited, printGeometryFor, legendFor, restore: restoreSaved, get map() { return map; } };
})();
window.Editor = Editor;
