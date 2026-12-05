/* Views of one map: Touch, Walk through, Print this map, Edit map.
   The print view loads the same STL a printer would use. */
"use strict";
{
  const STEM = { OUT: "around_venue", L1: "level1", L2: "level2", L3: "level3", L4: "level4" };
  // must match build/build_print.py
  const PLATE_W = 215, MARGIN = 10, BOTTOM = 16;
  let view = "touch", three = null, threeReady = null, loadedStem = null;

  /* ---------------- tabs */
  const tabs = [...document.querySelectorAll('#views [role="tab"]')];
  const home = document.getElementById("v-home");
  // three tabs: Touch, Print this map, Edit map (also opened by #edit)
  // "learn" is the touch map without the assistant; it shares the map panel with "touch"
  function show(v) {
    const learn = v === "learn", panel = learn ? "touch" : v;
    view = panel;
    const editing = v === "edit";
    document.body.classList.toggle("explore", learn);
    if (!learn && document.body.classList.contains("learn3d")) set3d(false);
    const slot = document.querySelector(`.floorslot[data-for="${panel}"]`); if (slot) slot.appendChild(document.getElementById("maps"));
    home.hidden = v !== "home"; document.body.classList.toggle("home", v === "home");
    document.querySelectorAll('main > section[role="tabpanel"]').forEach((p) => { p.hidden = p.id !== "v-" + panel; });
    tabs.forEach((t) => { const on = t.dataset.view === v; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; });
    if (learn) document.getElementById("now").textContent = "";
    const h = editing ? "#edit" : "";
    if (location.hash !== h) history.replaceState(null, "", location.pathname + location.search + h);
    if (v !== "touch" && typeof setHum === "function") setHum(null);
    if (v === "model") { openModel(); renderLegend(); document.getElementById("editedNote").hidden = !state.map._edited; }
    if (v === "walk" && window.Walk) Walk.open();
    document.body.classList.toggle("editing", editing);
    if (editing) { document.documentElement.style.setProperty("--edTop", document.getElementById("v-edit").getBoundingClientRect().top + window.scrollY + "px"); Editor.open(); }
    if (v === "touch" && state.map && state.map._edited) { render(); }
  }
  window.showView = show;
  if (location.hash !== "#edit") show("home");
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => {
    const go = b.dataset.go === "explore" ? "learn" : b.dataset.go;
    if (typeof initAudio === "function") initAudio();
    // every card on the home page starts clean: no old route, no old starting place
    if ((go === "learn" || go === "touch") && window.Assistant) Assistant.reset();
    document.getElementById("now").textContent = "";
    show(go);
    if (go === "learn") document.getElementById("surface").focus();
  }));
  document.getElementById("homeBtn").addEventListener("click", () => show("home"));
  document.getElementById("backBtn").addEventListener("click", () => show("home"));
  ["stl", "legend"].forEach((id) => document.getElementById(id).addEventListener("click", (e) => {
    if (!state.map._edited && STEM[state.map.id]) return;
    e.preventDefault(); Editor.downloadEdited(state.map, id);
  }));
  document.getElementById("toEdit").addEventListener("click", () => show("edit"));
  const route = () => { if (location.hash === "#edit") show("edit"); };
  window.addEventListener("hashchange", route);
  document.addEventListener("mapchange", function first() { document.removeEventListener("mapchange", first); if (location.hash === "#edit") route(); });
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => show(t.dataset.view));
    t.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); show(n.dataset.view); }
    });
  });

  document.addEventListener("mapchange", (e) => {
    // an edit saved on an earlier visit replaces the original map everywhere
    if (window.Editor) { const was = state.map._edited; Editor.restore(state.map); if (!was && state.map._edited) render(); }
    const stem = STEM[e.detail] || "level3";
    document.getElementById("stl").href = `print/${stem}.stl`;
    document.getElementById("legend").href = `print/${stem}_legend.txt`;
    const img = document.getElementById("printPreview");
    img.src = `print/${stem}_preview.png`;
    img.alt = `Top view of the printable map of ${state.map.name}`;
    if (view === "model") { openModel(); renderLegend(); }
    if (view === "walk" && window.Walk) Walk.open();
  });

  /* ---------------- braille legend */
  async function renderLegend() {
    const stem = STEM[state.map.id];
    let lg;
    if (state.map._edited || !stem) lg = Editor.legendFor(state.map);
    else lg = await (await fetch(`print/${stem}_legend.json`)).json();
    document.getElementById("brTitle").textContent = `${state.map.name}: printed map`;
    document.getElementById("brTitleB").textContent = lg.title_braille;
    document.getElementById("brPlate").textContent = `Plate ${lg.plate_mm[0]} by ${lg.plate_mm[1]} mm. Top edge: ${lg.top}.`;
    const ol = document.getElementById("brKeys"); ol.textContent = "";
    lg.keys.forEach((k) => {
      const li = document.createElement("li");
      const cell = document.createElement("span"); cell.className = "cell"; cell.textContent = k.braille; cell.setAttribute("aria-hidden", "true");
      const box = document.createElement("div");
      const t = document.createElement("div"); t.textContent = `${/^[a-z]$/.test(k.key) ? "Letter " + k.key : k.key}: ${k.text}`;
      const tb = document.createElement("div"); tb.className = "txtb"; tb.textContent = k.text_braille; tb.setAttribute("aria-hidden", "true");
      box.append(t, tb); li.append(cell, box); ol.appendChild(li);
    });
    const tb = document.getElementById("brSymbols"); tb.textContent = "";
    lg.symbols.forEach(([shape, meaning]) => {
      const tr = document.createElement("tr");
      [shape, meaning].forEach((s) => { const td = document.createElement("td"); td.textContent = s; tr.appendChild(td); });
      tb.appendChild(tr);
    });
  }

  /* ---------------- 3D model */
  const loadScript = window.loadOnce;
  function parseSTL(buf) {
    const dv = new DataView(buf), n = dv.getUint32(80, true);
    const pos = new Float32Array(n * 9), nor = new Float32Array(n * 9);
    let o = 84;
    for (let i = 0; i < n; i++) {
      const nx = dv.getFloat32(o, true), ny = dv.getFloat32(o + 4, true), nz = dv.getFloat32(o + 8, true);
      for (let v = 0; v < 3; v++) {
        const b = o + 12 + v * 12, j = i * 9 + v * 3;
        pos[j] = dv.getFloat32(b, true); pos[j + 1] = dv.getFloat32(b + 4, true); pos[j + 2] = dv.getFloat32(b + 8, true);
        nor[j] = nx; nor[j + 1] = ny; nor[j + 2] = nz;
      }
      o += 50;
    }
    return { pos, nor };
  }
  async function initThree() {
    const box = document.getElementById("model3d");
    const msg = document.createElement("div"); msg.className = "loading"; msg.textContent = "Loading the 3D model"; box.appendChild(msg);
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js");
    await loadScript("https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js");
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    box.appendChild(renderer.domElement);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(35, 1, 1, 3000);
    scene.add(new T.HemisphereLight(0xffffff, 0x334455, 0.55));
    const sun = new T.DirectionalLight(0xffffff, 0.9); sun.position.set(-220, 160, 120); scene.add(sun);
    const controls = new T.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2.05;
    const mat = new T.MeshStandardMaterial({ color: 0xcfc6b2, roughness: 0.8, metalness: 0 });
    const size = () => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    new ResizeObserver(size).observe(box); size();
    (function loop() { requestAnimationFrame(loop); if (view === "model") { controls.update(); renderer.render(scene, camera); } })();
    msg.remove();
    three = { T, scene, camera, controls, mat, mesh: null, cx: 0, cy: 0 };
  }
  function setCamera(kind) {
    if (!three || !three.mesh) return;
    const { camera, controls } = three, r = three.radius * Math.max(0.8, 1.25 / camera.aspect);
    if (kind === "top") camera.position.set(0, r * 3.4, 0.01);
    else camera.position.set(0, r * 2.1, r * 2.2);
    controls.target.set(0, 0, 0); controls.update();
  }
  async function openModel() {
    if (!three) {
      try { await (threeReady = threeReady || initThree()); } catch (e) { threeReady = null; document.getElementById("model3d").textContent = "The 3D viewer could not load here. The STL download still works."; return; }
    }
    const stem = STEM[state.map.id] || state.map.id;
    const key = stem + (state.map._edited ? ":" + Date.now() : "");
    if (loadedStem === key) return;
    loadedStem = key;
    const { T, scene, mat } = three;
    if (state.map._edited || !STEM[state.map.id]) {
      if (!window.ClipperLib) await loadScript("https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/clipper.js");
      const { geom } = Editor.printGeometryFor(state.map);
      geom.computeBoundingBox(); const bb = geom.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2;
      geom.translate(-cx, -cy, 0); geom.rotateX(-Math.PI / 2);
      if (three.mesh) { scene.remove(three.mesh); three.mesh.geometry.dispose(); }
      three.mesh = new T.Mesh(geom, mat); scene.add(three.mesh);
      three.cx = cx; three.cy = cy; three.radius = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y) / 2;
      setCamera("tilt"); return;
    }
    const mj = await (await fetch(`print/${stem}_mesh.json`)).json();
    const pos = new Float32Array(mj.v.length); for (let i = 0; i < pos.length; i++) pos[i] = mj.v[i] * mj.scale;
    let g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setIndex(mj.f);
    g = g.toNonIndexed(); g.computeVertexNormals();
    g.computeBoundingBox();
    const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2;
    g.translate(-cx, -cy, 0); g.rotateX(-Math.PI / 2); // plate lies flat, map top faces away
    if (three.mesh) { scene.remove(three.mesh); three.mesh.geometry.dispose(); }
    three.mesh = new T.Mesh(g, mat); scene.add(three.mesh);
    three.cx = cx; three.cy = cy; three.radius = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y) / 2;
    setCamera("tilt");
  }
  document.getElementById("viewTop").addEventListener("click", () => setCamera("top"));
  document.getElementById("viewTilt").addEventListener("click", () => setCamera("tilt"));
}

// Learn the building: flat touch map or the 3D model
function set3d(on) {
  document.body.classList.toggle("learn3d", on);
  document.getElementById("learn2d").setAttribute("aria-pressed", !on);
  document.getElementById("learn3d").setAttribute("aria-pressed", on);
  document.getElementById("now").textContent = "";
  if (window.Walk) Walk.embed(on);
}
document.getElementById("learn2d").addEventListener("click", () => set3d(false));
document.getElementById("learn3d").addEventListener("click", () => set3d(true));
