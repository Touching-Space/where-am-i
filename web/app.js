/* Where Am I: a touch map of the CHI 2027 venue. A finger on the map hears
   the name of each place it enters; routes are computed on the floor plans.
   Everything runs in the browser. */
"use strict";
// each library loads once, however many views ask for it at the same moment
const LOADS = {};
window.loadOnce = (src) => LOADS[src] || (LOADS[src] = new Promise((ok, bad) => {
  const s = document.createElement("script"); s.src = src; s.onload = ok;
  s.onerror = () => { delete LOADS[src]; s.remove(); bad(new Error("could not load " + src)); };
  document.head.appendChild(s);
}));

const $ = (s) => document.querySelector(s);
const SVGNS = "http://www.w3.org/2000/svg";
const state = {
  data: null, map: null, stage: 2, hot: null, target: null, pos: null,
  srOnly: false, audioOn: false, dwellTimer: null, clock: null,
};

/* ------------------------------------------------------------ geometry */
function inPoly(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function area(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return Math.abs(a / 2);
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function centre(f) {
  if (f.point) return f.point;
  if (f.lines) { const l = f.lines[0]; return l[Math.floor(l.length / 2)]; }
  let x = 0, y = 0; f.poly.forEach((p) => { x += p[0]; y += p[1]; });
  return [x / f.poly.length, y / f.poly.length];
}
function visible(f) { return f.stage <= state.stage; }
function hitTest(pt) {
  const m = state.map, unit = m.units === "m" ? 1 : 3.28;
  let best = null, bestScore = Infinity;
  for (const f of m.features) {
    if (!visible(f)) continue;
    let score = Infinity;
    if (f.point) { if (Math.hypot(pt[0] - f.point[0], pt[1] - f.point[1]) <= f.r) score = 0; }
    else if (f.lines) {
      const tol = 7 * unit;
      for (const l of f.lines) for (let i = 1; i < l.length; i++) if (segDist(pt, l[i - 1], l[i]) <= tol) score = 1e9;
    } else if (inPoly(pt, f.poly)) score = area(f.poly);
    if (score < bestScore) { bestScore = score; best = f; }
  }
  return best;
}

/* ------------------------------------------------------------ audio */
let ac = null, hum = null, humGain = null, filt = null, beepTimer = null;
const TONE = { room: 330, lecture: 294, ballroom: 262, hall: 196, public: 220, terrace: 247,
  below: 147, service: 147, street: 175, water: 110, park: 247, venue: 196, building: 233,
  poi: 440, restroom: 523, elevator: 587 };
function initAudio() {
  if (ac) return;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  hum = ac.createOscillator(); hum.type = "triangle";
  filt = ac.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = 1400;
  humGain = ac.createGain(); humGain.gain.value = 0;
  hum.connect(filt).connect(humGain).connect(ac.destination); hum.start();
  state.audioOn = true;
}
function setHum(f) {
  // the place hum is off: places announce themselves by name and a click
  if (!ac || true) return;
  const t = ac.currentTime;
  if (state.target) return; // guide tone owns the oscillator
  if (!f) { humGain.gain.setTargetAtTime(0, t, 0.05); return; }
  hum.frequency.setTargetAtTime(TONE[f.kind] || 300, t, 0.02);
  filt.frequency.setTargetAtTime(f.kind === "below" || f.kind === "service" ? 450 : 1400, t, 0.02);
  humGain.gain.setTargetAtTime(f.point ? 0.05 : 0.035, t, 0.05);
}
function click() {
  if (!ac || true) return; // sound effects are off
  const n = ac.createBufferSource(), b = ac.createBuffer(1, 600, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const g = ac.createGain(); g.gain.value = 0.25; n.buffer = b; n.connect(g).connect(ac.destination); n.start();
}
function chime() {
  if (!ac || true) return;
  [784, 1047].forEach((fq, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.14;
    o.frequency.value = fq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.4);
  });
}
function guideTone() {
  if (true) return; // the guide tone is off; the blue line and the steps lead the way
  if (!ac || !state.target || !state.pos) return;
  const m = state.map, [W, H] = m.size, diag = Math.hypot(W, H);
  const g = (window.Route && Route.goal()) || centre(state.target);
  const d = Math.hypot(state.pos[0] - g[0], state.pos[1] - g[1]);
  const near = Math.max(0, 1 - d / (diag * 0.6));
  const t = ac.currentTime;
  hum.frequency.setTargetAtTime(220 + near * near * 660, t, 0.03);
  filt.frequency.setTargetAtTime(1400, t, 0.02);
  humGain.gain.setTargetAtTime(0.04, t, 0.03);
}

/* ------------------------------------------------------------ speech */
// One voice at a time: a recorded clip when there is one, the browser voice otherwise.
// Every new line stops whatever is speaking; a dwell line waits for the current one.
const VOICE = { map: {}, audio: null, queue: [], token: 0 };
fetch("voice/index.json").then((r) => (r.ok ? r.json() : {})).then((m) => { VOICE.map = m; }).catch(() => {});
function stopVoice() {
  VOICE.token++; VOICE.queue = [];
  if (VOICE.audio) { VOICE.audio.onended = VOICE.audio.onerror = null; VOICE.audio.pause(); VOICE.audio = null; }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}
function busy() { return !!VOICE.audio || ("speechSynthesis" in window && (speechSynthesis.speaking || speechSynthesis.pending)); }
function next() { const t = VOICE.queue.shift(); if (t) speakNow(t); }
function speakSynth(text, tok) {
  if (!("speechSynthesis" in window) || tok !== VOICE.token) return;
  const u = new SpeechSynthesisUtterance(text); u.rate = 1.05; u.lang = "en-US";
  u.onend = () => { if (tok === VOICE.token) next(); };
  speechSynthesis.speak(u);
}
function speakNow(item) {
  const [text, synth] = item, tok = VOICE.token, file = VOICE.map[text.trim()];
  if (!file) return synth ? speakSynth(text, tok) : next();
  const a = new Audio("voice/" + file); VOICE.audio = a;
  const end = () => { if (VOICE.audio === a) VOICE.audio = null; if (tok === VOICE.token) next(); };
  a.onended = end;
  // a clip that cannot load falls back to the browser voice, never both
  a.onerror = () => { if (VOICE.audio === a) VOICE.audio = null; if (synth) speakSynth(text, tok); else if (tok === VOICE.token) next(); };
  a.play().catch((e) => { if (e && e.name === "NotAllowedError" && VOICE.audio === a) { VOICE.audio = null; if (synth) speakSynth(text, tok); } });
}
function say(text, { interrupt = true, voice = false } = {}) {
  // only what the finger touches, or what the person asks to hear, is spoken aloud
  $("#now").textContent = text;
  // voice: "name" = a hovered place name, the only line the browser voice may read;
  // voice: true = play the recorded clip if there is one, otherwise stay silent
  if (state.srOnly || !voice) return;
  const item = [text, voice === "name"];
  if (interrupt) { stopVoice(); speakNow(item); return; }
  if (busy()) VOICE.queue.push(item); else speakNow(item);
}

/* ------------------------------------------------------------ descriptions */
const unitWord = () => (state.map.units === "m" ? "metres" : "feet");
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
function roundDist(d) { return d < 30 ? Math.round(d / 5) * 5 : Math.round(d / 10) * 10; }
function relDir(from, to) {
  const dx = to[0] - from[0], dy = to[1] - from[1], top = state.map.top === "North" ? "north" : "toward the river";
  const bottom = state.map.top === "North" ? "south" : "toward the city side";
  const parts = [];
  if (Math.abs(dx) > Math.abs(dy) * 0.4) parts.push(dx > 0 ? "to the right" : "to the left");
  if (Math.abs(dy) > Math.abs(dx) * 0.4) parts.push(dy < 0 ? top : bottom);
  return parts.join(" and ") || "right here";
}
function sessionsFor(f) {
  if (!f.code) return [];
  return (state.data.programme.rooms[f.code] || []);
}
function sessionNow(f) {
  const c = state.clock; if (!c) return null;
  const list = sessionsFor(f).filter((s) => s.date === c.date);
  return list.find((s) => s.start <= c.time && c.time < s.end) || list.find((s) => s.start > c.time) || null;
}
function detail(f) {
  const bits = [f.name];
  if (f.desc) bits.push(cap(f.desc));
  if (f.seats) bits.push(`${f.seats} seats theatre style`);
  else if (f.sqft) bits.push(`${f.sqft.toLocaleString()} square feet`);
  const s = sessionNow(f);
  if (s) bits.push(`${s.start <= state.clock.time ? "Now" : "Next, at " + s.start}: ${s.title}. Sample programme`);
  return bits.join(". ") + ".";
}
function neighbours(f, k = 3) {
  const c = centre(f);
  return state.map.features.filter((g) => g !== f && visible(g) && g.kind !== "street")
    .map((g) => [g, dist(c, centre(g))]).sort((a, b) => a[1] - b[1]).slice(0, k);
}

/* ------------------------------------------------------------ rendering */
let svg, cursor, scale = 1;
function render() {
  const m = state.map, [W, H] = m.size, pad = Math.max(W, H) * 0.03;
  $("#surface").innerHTML = "";
  svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", `${-pad} ${-pad * 2} ${W + 2 * pad} ${H + 3 * pad}`);
  svg.setAttribute("aria-hidden", "true");
  const order = ["water", "park", "below", "service", "street", "building", "venue", "hall", "terrace", "public", "ballroom", "lecture", "room", "poi", "restroom", "elevator"];
  const feats = m.features.filter(visible).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  for (const f of feats) {
    let el;
    if (f.point) { el = document.createElementNS(SVGNS, "circle"); el.setAttribute("cx", f.point[0]); el.setAttribute("cy", f.point[1]); el.setAttribute("r", f.r * 0.6); }
    else if (f.lines) { el = document.createElementNS(SVGNS, "path"); el.setAttribute("d", f.lines.map((l) => "M" + l.map((p) => p.join(",")).join("L")).join(" ")); }
    else { el = document.createElementNS(SVGNS, "polygon"); el.setAttribute("points", f.poly.map((p) => p.join(",")).join(" ")); }
    el.setAttribute("class", `f k-${f.kind}`); f._el = el; svg.appendChild(el);
  }
  const fs = Math.max(W, H) / 70;
  for (const f of feats) {
    if (f.point || f.lines) continue;
    const label = f.code || (f.stage === 1 && area(f.poly) > W * H * 0.004 ? f.name.replace("Spirit of Pittsburgh ", "").replace(", one floor below", " below") : null);
    if (!label) continue;
    const t = document.createElementNS(SVGNS, "text"), c = centre(f);
    t.setAttribute("x", c[0]); t.setAttribute("y", c[1]); t.setAttribute("text-anchor", "middle"); t.setAttribute("dominant-baseline", "middle");
    t.setAttribute("font-size", f.code ? fs * 0.75 : fs); t.setAttribute("class", "lbl"); t.textContent = label; svg.appendChild(t);
  }
  const top = document.createElementNS(SVGNS, "text");
  top.setAttribute("x", W / 2); top.setAttribute("y", -pad * 0.8); top.setAttribute("text-anchor", "middle");
  top.setAttribute("font-size", fs); top.setAttribute("class", "toplab"); top.textContent = "Top: " + m.top;
  svg.appendChild(top);
  cursor = document.createElementNS(SVGNS, "circle"); cursor.setAttribute("r", fs * 0.6); cursor.setAttribute("class", "cursor"); cursor.style.display = "none";
  svg.appendChild(cursor);
  $("#surface").appendChild(svg);
  scale = Math.max(W, H);
  if (state.target && state.target._el) state.target._el.classList.add("target");
  renderList();
  if (window.Route) Route.draw();
  if (window.Twin) Twin.draw();
}
function renderList() {
  const ul = $("#list"); ul.innerHTML = "";
  const seen = new Set();
  state.map.features.filter(visible).forEach((f) => {
    const key = f.name + (f.point ? centre(f).join() : "");
    if (seen.has(f.name) && (f.kind === "restroom" || f.kind === "elevator")) return;
    seen.add(f.name);
    const li = document.createElement("li"), b = document.createElement("button");
    b.textContent = f.name; b.addEventListener("click", () => { say(f.name, { voice: "name" }); $("#now").textContent = detail(f); startGuide(f); });
    li.appendChild(b); ul.appendChild(li);
  });
}

/* ------------------------------------------------------------ interaction */
function toMap(evt) {
  const p = svg.createSVGPoint(); p.x = evt.clientX; p.y = evt.clientY;
  const q = p.matrixTransform(svg.getScreenCTM().inverse()); return [q.x, q.y];
}
function moveTo(pt) {
  state.pos = pt;
  cursor.style.display = ""; cursor.setAttribute("cx", pt[0]); cursor.setAttribute("cy", pt[1]);
  const f = hitTest(pt);
  if (state.target) {
    if (window.Route) Route.onMove(pt);
    if (!state.target) return;
    guideTone(); guidePulse();
    if (f === state.target) { const t = state.target; stopGuide(); chime(); Haptics.found(); say(`You found ${t.name}. ${detail(t)}`); state.hot = f; f._el && f._el.classList.add("hot"); return; }
  }
  if (f === state.hot) return;
  if (state.hot && state.hot._el) state.hot._el.classList.remove("hot");
  state.hot = f; clearTimeout(state.dwellTimer);
  if (f) {
    f._el && f._el.classList.add("hot");
    click(); setHum(f); if (!state.target) Haptics.place(f.kind);
    if (!state.target) say(f.name, { voice: "name" });
    state.dwellTimer = setTimeout(() => { if (state.hot === f && !state.target) say(detail(f), { interrupt: false }); }, 1100);
  } else {
    setHum(null); if (!state.target) Haptics.edge();
  }
}
let lastPulse = 0;
function guidePulse() {
  // vibration pulses come faster as the finger nears the target
  const [W, H] = state.map.size, d = dist(state.pos, (window.Route && Route.goal()) || centre(state.target));
  const near = Math.max(0, 1 - d / (Math.hypot(W, H) * 0.6));
  const gap = 700 - near * 600, now = performance.now();
  if (now - lastPulse > gap) { lastPulse = now; Haptics.pulse(); }
}
function bindSurface() {
  const s = $("#surface");
  let down = false;
  s.addEventListener("pointerdown", (e) => { down = true; s.setPointerCapture(e.pointerId); moveTo(toMap(e)); });
  s.addEventListener("pointermove", (e) => { if (down || e.pointerType === "mouse" || e.pointerType === "pen") moveTo(toMap(e)); });
  const up = () => { down = false; };
  s.addEventListener("pointerup", up); s.addEventListener("pointercancel", up);
  s.addEventListener("pointerleave", () => { if (!down) { setHum(null); } });
  s.addEventListener("keydown", (e) => {
    const [W, H] = state.map.size, step = (e.shiftKey ? 0.08 : 0.025) * Math.max(W, H);
    const p = state.pos ? [...state.pos] : [W / 2, H / 2];
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv) { e.preventDefault(); p[0] = Math.max(0, Math.min(W, p[0] + mv[0])); p[1] = Math.max(0, Math.min(H, p[1] + mv[1])); moveTo(p); }
    else if (e.key === "Enter" && state.hot) { e.preventDefault(); say(detail(state.hot)); }
  });
}
function setMap(id, announce = true) {
  stopGuide(true);
  state.map = state.data.maps.find((m) => m.id === id); state.hot = null; state.pos = null;
  document.querySelectorAll("#maps button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.id === id));
  $("#source").textContent = (state.map.attribution ? state.map.attribution + ". " : "") + state.data.source;
  render(); svg.classList.add("enter");
  document.dispatchEvent(new CustomEvent("mapchange", { detail: id }));
  if (announce) say(`${state.map.name}. Stage ${state.stage}. ${countVisible()} places you can touch now.`);
}
function countVisible() { const s = new Set(); state.map.features.filter(visible).forEach((f) => s.add(f.name + (f.point ? centre(f).join() : ""))); return s.size; }
function setStage(n, silent) {
  state.stage = n;
  document.querySelectorAll(".stage").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.stage === n));
  render();
  if (silent) return;
  const names = { 1: "Main areas", 2: "Rooms", 3: "Restrooms and elevators" };
  say(`Stage ${n}, ${names[n]}. ${countVisible()} places you can touch now.`);
}
function startGuide(f) {
  stopGuide(true);
  if (state.stage < f.stage) setStage(f.stage, true);
  f = state.map.features.find((g) => g.name === f.name && String(centre(g)) === String(centre(f))) || f;
  state.target = f; f._el && f._el.classList.add("target");
  if (state.pos) guideTone();
}
function stopGuide(silent) {
  if (state.target && state.target._el) state.target._el.classList.remove("target");
  state.target = null;
  if (ac) humGain.gain.setTargetAtTime(0, ac.currentTime, 0.05);
  if (!silent) { if (window.Route) Route.clear(true); say("Guide stopped."); }
}

/* ------------------------------------------------------------ questions */
function allFeatures() { return state.data.maps.flatMap((m) => m.features.map((f) => [m, f])); }
function findByText(q) {
  const num = q.match(/\b([1-4]\d\d)\b/);
  if (num) { const hit = allFeatures().find(([, f]) => f.code === num[1] || f.name.includes(num[1])); if (hit) return hit; }
  const words = q.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 &&
    !["where", "the", "what", "how", "many", "seats", "find", "take", "guide", "is", "are", "room", "nearest", "closest", "near", "on", "in", "there", "now", "show", "me", "get", "far"].includes(w));
  if (!words.length) return null;
  let best = null, bestN = 0;
  for (const [m, f] of allFeatures()) {
    const n = words.filter((w) => f.name.toLowerCase().includes(w)).length;
    // prefer the place whose kind is the word asked (ballroom, hall), then the current map
    const kindHit = words.some((w) => w.startsWith(f.kind)) ? 0.7 : 0;
    const prefer = (m === state.map ? 0.5 : 0) + kindHit + (f.stage === 1 ? 0.1 : 0);
    if (n + prefer > bestN) { bestN = n + prefer; best = [m, f]; }
  }
  return bestN >= 1 ? best : null;
}
function hereOnMap() { const h = window.Route && Route.here; return h && h.mapId === state.map.id ? (h.f ? centre(h.f) : h.pt) : null; }
function nearest(kind) {
  const from = hereOnMap() || state.pos || [state.map.size[0] / 2, state.map.size[1] / 2];
  const c = state.map.features.filter((f) => f.kind === kind).map((f) => [f, dist(from, centre(f))]).sort((a, b) => a[1] - b[1]);
  return c[0] || null;
}
// with a known starting place, give turn-by-turn directions; otherwise point from the finger
function guideTo(f, m, fallback) {
  if (window.Route && Route.here) {
    const msg = Route.start(f, m);
    if (msg) { say(msg); return startGuide(f); }
  }
  if (m !== state.map) setMap(m.id, false);
  say(fallback + (window.Route && !Route.here ? ' For step-by-step directions, tell me where you are, like "I am at room 301".' : ""));
  startGuide(state.map.features.find((g) => g.name === f.name && String(centre(g)) === String(centre(f))) || f);
}
function setHereFrom(text) {
  const hit = findByText(text);
  if (!hit) { say("I could not find that place. Try a room number like 301, or a name like West Atrium."); return null; }
  const [m, f] = hit;
  if (m !== state.map) setMap(m.id, false);
  Route.setHere(f, null, m.id);
  return f;
}
function answer(q) {
  let ql = q.toLowerCase().trim().replace(/[.?!]+$/, "");
  if (!ql) return;
  const mHere = ql.match(/^(?:i'?m|i am|we'?re|we are)\s+(?:at|in|near|by|outside|next to)\s+(?:the\s+)?(.+)$/);
  if (mHere) {
    const f = setHereFrom(mHere[1]);
    if (f) say(`Got it: you are at ${f.name}. Now ask where to go, for example "nearest restroom" or "room 405".`);
    return;
  }
  const mFrom = ql.match(/^(?:how do i get |directions? |route )?from\s+(?:the\s+)?(.+?)\s+to\s+(?:the\s+)?(.+)$/);
  if (mFrom) { if (!setHereFrom(mFrom[1])) return; ql = mFrom[2]; }
  const from = state.pos, here = state.hot;
  if (/where am i|what('| i)s here/.test(ql)) {
    if (!here) return say("Your finger is not on a place. Move it onto the map.");
    const nb = neighbours(here).map(([g, d]) => `${g.name}, ${relDir(centre(here), centre(g))}`).join("; ");
    return say(`${detail(here)} Nearby: ${nb}.`);
  }
  if (/restroom|toilet|bathroom|elevator|lift/.test(ql)) {
    const kind = /elevator|lift/.test(ql) ? "elevator" : "restroom";
    const hit = nearest(kind);
    if (!hit) return say(`There is no ${kind} marked on ${state.map.name}.`);
    let [f, d] = hit;
    if (window.Route && Route.here && Route.here.mapId === state.map.id) {
      // pick by walking distance among the closest few
      const cands = state.map.features.filter((g) => g.kind === kind).sort((a, b) => dist(hereOnMap(), centre(a)) - dist(hereOnMap(), centre(b))).slice(0, 4);
      let best = null; for (const c of cands) { const r = Route.plan(c, state.map); if (r && (!best || r.total < best[1])) best = [c, r.total]; }
      if (best) f = best[0];
      return guideTo(f, state.map, "");
    }
    const where = from ? `${relDir(from, centre(f))}, about ${roundDist(d)} ${unitWord()} from your finger` : "";
    return guideTo(f, state.map, `Nearest ${f.name.toLowerCase()}: ${where}. Guide on, the tone rises as you get closer.`);
  }
  if (/around|nearby|next to|close to/.test(ql) && here && !/\d{3}/.test(ql)) {
    return say("Near " + here.name + ": " + neighbours(here, 4).map(([g, d]) => `${g.name}, ${relDir(centre(here), centre(g))}, ${roundDist(d)} ${unitWord()}`).join("; ") + ".");
  }
  const hit = findByText(ql);
  if (!hit) return say("I could not find that place. Try a room number like 301, or a name like ballroom or Westin.");
  const [m, f] = hit;
  if (/what('?s| is)? on|session|talk|programme|program|schedule/.test(ql)) {
    const list = sessionsFor(f).filter((s) => !state.clock || s.date === state.clock.date);
    if (!list.length) return say(`No sample sessions listed for ${f.name} on ${state.clock ? state.clock.label : "this day"}.`);
    return say(`${f.name}, sample programme for ${state.clock.label}: ` + list.slice(0, 4).map((s) => `${s.start} to ${s.end}, ${s.title}`).join("; ") + ".");
  }
  if (/seat|capacity|how big|size/.test(ql)) return say(detail(f));
  if (m !== state.map) {
    const whereMap = m.id === "OUT" ? "outside the convention center. I switched to the map around the venue" : `on ${m.name}. I switched to ${m.name}`;
    return guideTo(f, m, `${f.name} is ${whereMap}. ${f.desc ? cap(f.desc) + "." : ""} Guide on: touch the map, the tone rises as you get closer.`);
  }
  const where = from ? `${relDir(from, centre(f))}, about ${roundDist(dist(from, centre(f)))} ${unitWord()} from your finger` : (f.desc ? "the " + f.desc.replace(/^the /, "") : "on this map");
  guideTo(f, m, `${f.name} is ${where}. Guide on: the tone rises as you get closer.`);
}

/* ------------------------------------------------------------ setup */
function buildClock() {
  const sel = $("#clock"), days = new Map();
  Object.values(state.data.programme.rooms).flat().forEach((s) => days.set(s.date, s.day));
  const opts = [];
  [...days.entries()].sort().forEach(([date, label]) => ["09:00", "11:00", "14:30", "16:30"].forEach((t) => opts.push({ date, label, time: t })));
  opts.forEach((o, i) => { const op = document.createElement("option"); op.value = i; op.textContent = `${o.label}, ${o.time} (sample)`; sel.appendChild(op); });
  const pick = () => { state.clock = opts[+sel.value]; };
  // start at the sample time with the most sessions running
  const all = Object.values(state.data.programme.rooms).flat();
  let bestI = 0, bestN = -1;
  opts.forEach((o, i) => { const n = all.filter((s) => s.date === o.date && s.start <= o.time && o.time < s.end).length; if (n > bestN) { bestN = n; bestI = i; } });
  sel.addEventListener("change", pick); sel.value = bestI; pick();
  $("#progNote").textContent = state.data.programme.note;
}
function addMapButton(m) {
  const b = document.createElement("button"); b.textContent = m.id === "OUT" ? "Street" : m.id.replace("L", "");
  b.setAttribute("aria-label", m.id === "OUT" ? "Around the venue" : m.name); b.title = m.id === "OUT" ? "Around the venue" : m.name;
  b.dataset.id = m.id; b.setAttribute("aria-pressed", "false"); b.addEventListener("click", () => setMap(m.id)); $("#maps").appendChild(b);
}
async function main() {
  state.data = await (await fetch("data/venue.json")).json();
    [...state.data.maps].reverse().forEach(addMapButton);
  document.querySelectorAll(".stage").forEach((b) => b.addEventListener("click", () => setStage(+b.dataset.stage)));
  $("#stopBtn").addEventListener("click", () => stopGuide(false));
  $("#vibBtn").addEventListener("click", (e) => {
    Haptics.enabled = !Haptics.enabled; e.target.setAttribute("aria-pressed", Haptics.enabled);
    e.target.textContent = Haptics.enabled ? "Vibration on" : "Vibration off"; if (Haptics.enabled) Haptics.place("room");
  });
  $("#vibNote").textContent = { full: "Vibration: each kind of place has its own pattern, and pulses speed up as the guide brings you closer.",
    tap: "Vibration: this iPhone gives one light tap when you enter a place.",
    none: "Vibration: this device or browser cannot vibrate from a web page. Android phones can; on iPhone it needs iOS 18 or later." }[Haptics.kind];
  if (!Haptics.supported) { $("#vibBtn").hidden = true; }
  $("#srBtn").addEventListener("click", (e) => { state.srOnly = !state.srOnly; e.target.setAttribute("aria-pressed", state.srOnly); if (state.srOnly) stopVoice(); });
  buildClock(); bindSurface();
  $("#hereBtn").addEventListener("click", () => {
    if (!state.hot && !state.pos) return say("Put your finger on the place where you are first, then press I am here.");
    const f = state.hot && !state.hot.lines ? state.hot : null;
    Route.setHere(f, state.pos);
    say(`You are at ${f ? f.name : "this point"}. Now ask where to go, for example "nearest restroom".`);
  });
  $("#hereClear").addEventListener("click", () => { Route.clearHere(); say("Starting place cleared."); });
  $("#stepsRead").addEventListener("click", () => Route.readAll());
  
  document.querySelectorAll(".stage").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.stage === state.stage));
  const first = new URLSearchParams(location.search).get("map") || "L3";
  setMap(first, false);
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.key === "Escape") stopGuide(false);
    if (e.key === "/") { e.preventDefault(); $("#q").focus(); }
  });
}
main();
