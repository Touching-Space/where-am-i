/* Walk through: the floor plan raised into a 3D model of the building.
   Rooms and halls become blocks, open areas stay at floor level, the route
   is drawn on the floor, and the camera can walk it at eye level. */
"use strict";
const Walk = (() => {
  const H = { room: 12, lecture: 14, restroom: 10, elevator: 16, service: 12, ballroom: 24, hall: 30, building: 40, venue: 30, poi: 4 };
  const COL = { room: 0xb9c8e8, lecture: 0xb9c8e8, restroom: 0x13a89e, elevator: 0xd6477d, service: 0xd0d2d6, ballroom: 0xedc9b0,
    hall: 0xd5cdec, public: 0xf4f2ec, terrace: 0xbfe0b5, park: 0xbfe0b5, below: 0xdadbd8, water: 0xb5d5ee, building: 0xd5d8dd, venue: 0xe2d3c2, street: 0xc9ccd1, poi: 0xf0b429 };
  const EYE = 5.5;
  let T, renderer, scene, camera, controls, group, box, mapId = null, mode = "floor", walking = null, keys = {}, embedded = false, hoverMesh = null;
  const load = window.loadOnce;

  async function init() {
    box = document.getElementById("walk3d");
    if (!window.THREE) await load("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js");
    if (!THREE.OrbitControls) await load("https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js");
    T = THREE;
    renderer = new T.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setClearColor(0xeef1f5); box.appendChild(renderer.domElement);
    scene = new T.Scene(); scene.fog = new T.Fog(0xeef1f5, 400, 2200);
    camera = new T.PerspectiveCamera(60, 1, 0.5, 6000);
    scene.add(new T.HemisphereLight(0xffffff, 0x223344, 0.75));
    const sun = new T.DirectionalLight(0xffffff, 0.6); sun.position.set(-300, 600, 400); scene.add(sun);
    controls = new T.OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2.02;
    const size = () => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    new ResizeObserver(size).observe(box); size();
    renderer.domElement.tabIndex = 0;
    renderer.domElement.addEventListener("keydown", (e) => { keys[e.key] = true; if (mode === "eye" && e.key.startsWith("Arrow")) e.preventDefault(); });
    renderer.domElement.addEventListener("keyup", (e) => { keys[e.key] = false; });
    let last = performance.now();
    (function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (view() !== "walk" && !embedded) return;
      if (embedded && group && mapId && !mapId.startsWith(state.map.id)) build();
      if (walking) stepWalk(dt);
      else if (mode === "eye") stepKeys(dt);
      else controls.update();
      renderer.render(scene, camera);
    })(last);
  }
  const view = () => { const t = document.querySelector('#views [aria-selected="true"]'); return t && t.dataset.view; };

  // map units -> scene: x right, y down on the plan; plan top (the river) faces -z
  let W = 0, Hh = 0, k = 1;
  const P = ([x, y]) => [(x - W / 2) * k, (y - Hh / 2) * k];

  function label(text, x, y, z, size) {
    const c = document.createElement("canvas"), g = c.getContext("2d"), fs = 48;
    g.font = `600 ${fs}px system-ui, sans-serif`; const w = Math.ceil(g.measureText(text).width) + 24;
    c.width = w; c.height = fs + 20; g.font = `600 ${fs}px system-ui, sans-serif`;
    g.fillStyle = "rgba(255,255,255,0.92)"; g.fillRect(0, 0, w, fs + 20); g.fillStyle = "#14171c"; g.textBaseline = "middle"; g.fillText(text, 12, (fs + 20) / 2);
    const s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), depthWrite: false }));
    s.scale.set(size * w / (fs + 20), size, 1); s.position.set(x, z, y); return s;
  }
  const signTex = {};
  function sign(kind, col) {
    if (!signTex[kind]) {
      const c = document.createElement("canvas"); c.width = c.height = 96; const g = c.getContext("2d");
      g.fillStyle = "#" + col.toString(16).padStart(6, "0"); g.beginPath(); g.roundRect(4, 4, 88, 88, 18); g.fill();
      g.fillStyle = "#fff"; g.strokeStyle = "#fff";
      if (kind === "restroom") { g.font = "700 40px Inter, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("WC", 48, 50); }
      else { g.beginPath(); g.moveTo(48, 18); g.lineTo(66, 40); g.lineTo(30, 40); g.fill(); g.beginPath(); g.moveTo(48, 78); g.lineTo(66, 56); g.lineTo(30, 56); g.fill(); }
      signTex[kind] = new T.CanvasTexture(c);
    }
    return new T.Sprite(new T.SpriteMaterial({ map: signTex[kind], depthWrite: false }));
  }
  function slab(poly, z0, h, color, opacity = 1) {
    const sh = new T.Shape(poly.map((p) => { const [x, y] = P(p); return new T.Vector2(x, -y); }));
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(0.2, h), bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, z0, 0);
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ color, roughness: 0.85, transparent: opacity < 1, opacity }));
    group.add(m); return m;
  }

  function build() {
    const m = state.map; mapId = m.id + (m._edited ? ":" + Date.now() : "");
    if (group) { scene.remove(group); group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    group = new T.Group(); scene.add(group);
    [W, Hh] = m.size; k = m.units === "m" ? 3.28 : 1; // the street map is in metres; show it in feet too
    const span = Math.max(W, Hh) * k;
    const ground = new T.Mesh(new T.PlaneGeometry(span * 1.6, span * 1.6), new T.MeshStandardMaterial({ color: 0xd3d8df, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3; group.add(ground);
    for (const f of m.features) {
      const col = COL[f.kind] ?? 0x6b7480;
      if (f.poly) {
        const h = H[f.kind];
        const mesh = f.kind === "below" ? slab(f.poly, -0.2, 0.2, col)
          : h ? slab(f.poly, 0, h, col, f.kind === "hall" || f.kind === "venue" ? 0.55 : 1)
          : slab(f.poly, 0, f.kind === "street" || f.kind === "water" ? 0.1 : 0.6, col);
        if (f.name) mesh.userData.f = f;
        const [cx, cy] = P(centre(f));
        if (f.name && (f.stage <= 2 || m.units === "ft") && f.kind !== "restroom" && f.kind !== "elevator") {
          const lb = label(f.name.replace(/^Room /, ""), cx, cy, k > 1 ? (h || 1) + 20 : f.kind === "room" || f.kind === "lecture" ? (h || 1) + 3 : 24, k > 1 ? 18 : f.kind === "room" ? 4 : 6);
          lb.userData.big = f.kind !== "room" && f.kind !== "lecture"; group.add(lb);
        }
      } else if (f.point) {
        // restrooms and elevators: a flat mark on the floor and a small sign above it
        const [x, y] = P(f.point), u = k > 1 ? 2 : 1;
        const disc = new T.CylinderGeometry(4 * u, 4 * u, 0.3, 24); disc.translate(x, 0.35, y);
        group.add(new T.Mesh(disc, new T.MeshStandardMaterial({ color: col, roughness: 0.6 })));
        if (f.kind === "restroom" || f.kind === "elevator") { const sg = sign(f.kind, col); sg.position.set(x, 11 * u, y); sg.scale.set(7 * u, 7 * u, 1); sg.userData.sign = true; group.add(sg); }
      }
    }
    // photo twin: each public photo stands where it was taken
    (window.Twin ? Twin.photos : []).filter((p) => p.map === m.id).forEach((p) => {
      const hit = Twin.placeOf(p); if (!hit) return;
      const [x, y] = P(centre(hit[1]));
      new T.TextureLoader().load(p.file, (tex) => {
        const s = new T.Sprite(new T.SpriteMaterial({ map: tex })); const a = tex.image.width / tex.image.height;
        s.scale.set(26 * a, 26, 1); s.position.set(x, 34, y); group.add(s);
        const pole = new T.CylinderGeometry(0.4, 0.4, 21, 6); pole.translate(x, 10.5, y);
        group.add(new T.Mesh(pole, new T.MeshBasicMaterial({ color: 0xffffff })));
      });
    });
    drawRoute();
    setFloor();
  }
  function routeLeg() {
    const legs = window.Route && Route.legs ? Route.legs() : [];
    return legs.find((l) => l.map === state.map);
  }
  function drawRoute() {
    group.children.filter((o) => o.userData.route).forEach((o) => group.remove(o));
    const l = routeLeg();
    if (l && l.pts.length > 1) {
      const pts = l.pts.map((p) => { const [x, y] = P(p); return new T.Vector3(x, 0.8, y); });
      const tube = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, false, "catmullrom", 0), pts.length * 8, 0.7, 8), new T.MeshBasicMaterial({ color: 0x1d3fd6 }));
      tube.userData.route = true; group.add(tube);
    }
    const h = window.Route && Route.here;
    if (h && h.mapId === state.map.id) {
      const [x, y] = P(h.f ? centre(h.f) : h.pt);
      const ring = new T.CylinderGeometry(6, 6, 0.4, 32); ring.translate(x, 0.6, y);
      const pin = new T.ConeGeometry(2.6, 7, 24); pin.rotateX(Math.PI); pin.translate(x, 8, y);
      const ball = new T.SphereGeometry(3, 20, 14); ball.translate(x, 12.5, y);
      [ring, pin, ball].forEach((g, i) => { const me = new T.Mesh(g, new T.MeshStandardMaterial({ color: 0xff5a36, transparent: i === 0, opacity: i === 0 ? 0.35 : 1 })); me.userData.route = true; group.add(me); });
    }
  }

  function setFloor() {
    walking = null; mode = "floor"; controls.enabled = true;
    const r = Math.max(W, Hh) * k;
    camera.position.set(0, r * 0.42, r * 0.38); bigLabels(true); controls.target.set(0, 0, 0); controls.update();
    status("Drag to turn, scroll to zoom. Blue line: the current route.");
  }
  function setEye() {
    walking = null; mode = "eye"; controls.enabled = false;
    const h = window.Route && Route.here, l = routeLeg();
    let at = [0, 0], to = [0, -1];
    if (l) { at = P(l.pts[0]); to = P(l.pts[1] || l.pts[0]); }
    else if (h && h.mapId === state.map.id) { at = P(h.f ? centre(h.f) : h.pt); to = [at[0], at[1] - 1]; }
    camera.position.set(at[0], EYE, at[1]); camera.lookAt(to[0], EYE, to[1]); bigLabels(false);
    renderer.domElement.focus();
    status("Eye level. Arrow keys walk and turn.");
  }
  function stepKeys(dt) {
    const v = 30 * dt, turn = 1.6 * dt;
    if (keys.ArrowLeft) camera.rotation.y += turn;
    if (keys.ArrowRight) camera.rotation.y -= turn;
    const d = new T.Vector3(); camera.getWorldDirection(d); d.y = 0; d.normalize();
    if (keys.ArrowUp) camera.position.addScaledVector(d, v);
    if (keys.ArrowDown) camera.position.addScaledVector(d, -v);
  }
  function walkRoute() {
    const l = routeLeg();
    if (!l) {
      // the route is on another floor: start where it starts
      const legs = window.Route && Route.legs ? Route.legs() : [];
      if (legs.length) { setMap(legs[0].map.id, false); setTimeout(walkRoute, 600); return; }
      status("No route yet. Open Find your way, say where you are and where you want to go."); return;
    }
    mode = "eye"; controls.enabled = false;
    const pts = l.pts.map(P); walking = { pts, i: 0, t: 0, yaw: null }; bigLabels(false);
    status("Walking the route at eye level. Floor view stops it.");
  }
  function stepWalk(dt) {
    const w = walking, a = w.pts[w.i], b = w.pts[w.i + 1];
    if (!b) {
      walking = null;
      const legs = window.Route && Route.legs ? Route.legs() : [], k = legs.findIndex((l) => l.map === state.map);
      if (k >= 0 && k < legs.length - 1) {
        // take the elevator: show the next floor and keep walking
        const next = legs[k + 1].map; status(`Elevator to ${next.name}`);
        setTimeout(() => { setMap(next.id, false); setTimeout(walkRoute, 600); }, 900);
        return;
      }
      status("You have arrived. Arrow keys look around."); return;
    }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    w.t += (45 * dt) / len;
    if (w.t >= 1) { w.i++; w.t = 0; return; }
    const x = a[0] + (b[0] - a[0]) * w.t, z = a[1] + (b[1] - a[1]) * w.t;
    const want = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
    if (w.yaw === null) w.yaw = want;
    let dy = want - w.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); w.yaw += dy * Math.min(1, dt * 4);
    camera.position.set(x, EYE, z); camera.lookAt(x - Math.sin(w.yaw) * 10, EYE, z - Math.cos(w.yaw) * 10);
  }
  // area names float over the floor view; at eye level they would block the corridor
  const bigLabels = (on) => group && group.children.forEach((o) => { if (o.userData.big) o.visible = on; });
  const status = (t) => { const s = document.getElementById("walkStatus"); if (s) s.textContent = t; };

  // one renderer only: two opens while three.js is still loading must share the same start
  let ready = null;
  function start() {
    if (!ready) ready = init().then(() => {
      document.getElementById("walkFloor").addEventListener("click", setFloor);
      document.getElementById("walkEye").addEventListener("click", setEye);
      document.getElementById("walkRoute").addEventListener("click", walkRoute);
      renderer.domElement.addEventListener("webglcontextlost", (e) => e.preventDefault());
      renderer.domElement.addEventListener("webglcontextrestored", () => { mapId = null; open(); });
    });
    return ready;
  }
  async function open() {
    try { await start(); } catch (e) { ready = null; document.getElementById("walk3d").textContent = "The 3D view could not load here. Reload the page to try again."; return; }
    const key = state.map.id + (state.map._edited ? ":e" : "");
    if (!group || !mapId || !mapId.startsWith(key)) build(); else { drawRoute(); }
    document.getElementById("walkTitle").textContent = `${state.map.name} in 3D`;
  }
  // Learn the building in 3D: the same model inside the touch map card; the name under the pointer goes to the top bar
  const ray = { r: null, v: null };
  function hover(e) {
    if (!embedded || !group) return;
    const rc = renderer.domElement.getBoundingClientRect();
    ray.r = ray.r || new T.Raycaster(); ray.v = ray.v || new T.Vector2();
    ray.v.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.r.setFromCamera(ray.v, camera);
    const hit = ray.r.intersectObjects(group.children.filter((o) => o.userData.f), false)[0];
    const m = hit ? hit.object : null;
    if (m === hoverMesh) return;
    if (hoverMesh) hoverMesh.material.emissive.setHex(0x000000);
    hoverMesh = m;
    if (m) { m.material.emissive.setHex(0x334466); if (typeof say === "function") say(m.userData.f.name, { voice: "name" }); }
    else document.getElementById("now").textContent = "";
  }
  async function embed(on) {
    const el = document.getElementById("walk3d");
    if (on) {
      embedded = true;
      document.getElementById("surfaceWrap").insertBefore(el, document.getElementById("now"));
      el.classList.add("embedded");
      await open(); setFloor(); status("");
      if (!renderer.domElement._hover) { renderer.domElement._hover = true; renderer.domElement.addEventListener("pointermove", hover); renderer.domElement.addEventListener("pointerleave", () => { if (hoverMesh) hoverMesh.material.emissive.setHex(0); hoverMesh = null; if (embedded) document.getElementById("now").textContent = ""; }); }
    } else if (embedded) {
      embedded = false; el.classList.remove("embedded");
      if (hoverMesh) { hoverMesh.material.emissive.setHex(0); hoverMesh = null; }
      const sec = document.getElementById("v-walk"); sec.insertBefore(el, sec.querySelector(".row"));
    }
  }
  // open the tab and walk the current route
  async function walk() { await open(); setTimeout(walkRoute, 300); }
  window.__walkDbg = () => ({ mapId, walking: walking && { i: walking.i, t: walking.t, n: walking.pts.length, p0: walking.pts[0] }, mode, pos: camera && camera.position.toArray(), rot: camera && camera.rotation.toArray(), lost: renderer && renderer.getContext().isContextLost(), kids: group && group.children.length, sz: renderer && [renderer.domElement.width, renderer.domElement.height] });
  return { open, walk, embed };
})();
window.Walk = Walk;
