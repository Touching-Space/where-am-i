/* Find your way: a short conversation. The attendee says where they are
   (a photo, what is around them, the session they just left, a room number),
   then where they want to go, and the map draws the route.
   The replies that read words or photos are written by hand to show the
   planned language-model step; places, routes and distances come from the map. */
"use strict";
{
  const chat = document.getElementById("chat"), choices = document.getElementById("choices");
  const stepsEl = document.getElementById("steps"), title = document.getElementById("aTitle"), resetBtn = document.getElementById("aReset");
  const assistant = document.getElementById("assistant");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let phase = "where", run = 0;

  const ICON = {
    photo: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    see: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    session: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    room: '<path d="M6 21V4h12v17M3 21h18"/><circle cx="14.5" cy="12.5" r="1"/>',
    restroom: '<circle cx="8" cy="5" r="2"/><circle cx="16" cy="5" r="2"/><path d="M6 21v-6H5l1.5-7h3L11 15h-1v6M14 21V9h4v12M14 14h4"/>',
    next: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    people: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15 14.5c3 0 6 2 6 5.5"/>',
    leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7"/>',
    walk: '<circle cx="13" cy="4" r="2"/><path d="M10 21l2-6 3 3v3M9 12l2-4 4 1 2 4M12 15l-1-5"/>',
    back: '<path d="M10 6l-6 6 6 6M4 12h16"/>',
  };
  const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ""}</svg>`;
  const wait = (ms) => new Promise((ok) => setTimeout(ok, calm ? Math.min(ms, 150) : ms));
  const scroll = () => requestAnimationFrame(() => chat.scrollTo({ top: chat.scrollHeight, behavior: calm ? "auto" : "smooth" }));

  /* ---------------- messages */
  function bubble(who, content) {
    const d = document.createElement("div"); d.className = "msg " + who;
    if (typeof content === "string") d.textContent = content; else d.appendChild(content);
    chat.appendChild(d); scroll(); return d;
  }
  async function think(ms = 750, label) {
    const d = document.createElement("div"); d.className = "msg sys typing";
    d.innerHTML = '<span></span><span></span><span></span>';
    if (label) { const t = document.createElement("em"); t.textContent = label; d.appendChild(t); }
    chat.appendChild(d); scroll();
    const my = run; await wait(ms); d.remove();
    return my === run;
  }
  async function reply(text, { speak = true, ms } = {}) {
    if (!(await think(ms))) return false;
    bubble("sys", text); if (speak) say(text);
    return true;
  }
  const you = (text) => bubble("you", text);

  /* ---------------- choices */
  function offer(list, style = "chips") {
    choices.textContent = ""; choices.className = style;
    list.forEach((c) => {
      const b = document.createElement("button"); b.type = "button";
      b.innerHTML = (c.icon ? icon(c.icon) : "") + "<span></span>";
      b.querySelector("span").textContent = c.label;
      if (c.sub) { const s = document.createElement("small"); s.textContent = c.sub; b.querySelector("span").appendChild(s); }
      b.addEventListener("click", () => { choices.textContent = ""; c.run(); });
      choices.appendChild(b);
    });
  }

  /* ---------------- places */
  const firstSession = (room) => { const s = (state.data.programme.rooms[room] || [])[0]; return s && { room, title: s.title }; };
  function setHere(m, f) {
    if (m !== state.map) setMap(m.id, false);
    Route.setHere(f, null, m.id); render();
  }
  function hereByName(name) { const hit = findByText(name); if (hit) setHere(hit[0], hit[1]); return hit && hit[1]; }
  async function located(f) {
    phase = "to"; title.textContent = "Where to?"; resetBtn.hidden = false;
    if (!(await reply("Where do you want to go?", { ms: 500, speak: false }))) return;
    offerTo();
  }

  /* ---------------- 1. where are you */
  function offerWhere() {
    offer([
      { icon: "photo", label: "Take a photo", sub: "of what is around you", run: WHERE.photo },
      { icon: "see", label: "Say what you see", sub: "a window, a door, a sound", run: WHERE.near },
      { icon: "session", label: "The session I just left", sub: "from the program", run: WHERE.session },
      { icon: "room", label: "A room number", sub: "on a sign or a door", run: WHERE.room },
    ], "tiles");
  }
  const WHERE = {
    photo() {
      choices.textContent = ""; choices.className = "camera";
      const head = document.createElement("div"); head.className = "camhead";
      head.innerHTML = "<b>Photos of the venue</b><small>Sample photos from Wikimedia Commons. Pick one to send.</small>";
      const strip = document.createElement("div"); strip.className = "strip";
      Twin.photos.filter((p) => p.scene).forEach((p) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "shot";
        const im = document.createElement("img"); im.src = p.file; im.alt = `Photo taken at ${p.place}`; b.appendChild(im);
        b.addEventListener("click", () => sendPhoto(p));
        strip.appendChild(b);
      });
      const back = document.createElement("button"); back.type = "button"; back.className = "ghost"; back.textContent = "Cancel";
      back.addEventListener("click", offerWhere);
      choices.append(head, strip, back);
    },
    async near() {
      you("I can tell you what is around me.");
      if (!(await reply("What do you see or hear nearby?", { ms: 500 }))) return;
      offer([
        { icon: "see", label: "Windows over the river", run: river },
        { icon: "see", label: "Ballroom doors", run: ballroom },
        { icon: "see", label: "Walls of falling water", run: water },
      ]);
    },
    async session() {
      you("I just left a session.");
      if (!(await reply("Which one?", { ms: 450 }))) return;
      offer(["312", "303", "402"].map(firstSession).filter(Boolean).map((s) => ({ icon: "session", label: s.title, sub: "Sample program", run: () => leftSession(s) })), "list");
    },
    async room() {
      you("I am next to room 323.");
      const f = hereByName("room 323");
      if (await reply(`You are at ${f.name} on Level 3.`)) located(f);
    },
  };
  async function sendPhoto(p) {
    choices.textContent = "";
    const fig = document.createElement("figure"); fig.className = "photo scanning";
    const im = document.createElement("img"); im.src = p.file; im.alt = `The photo you sent, taken at ${p.place}`;
    fig.append(im, Twin.credit(p));
    bubble("you", fig);
    if (!(await think(1700, "Matching the photo to the floor plans"))) return;
    fig.classList.remove("scanning");
    const hit = Twin.placeOf(p);
    if (hit) setHere(hit[0], hit[1]);
    bubble("sys", p.reading);
    if (hit) located(hit[1]);
  }
  async function river() {
    you("I see a long window over the river, and a big hall one floor below me.");
    if (!(await reply("Two places on Level 3 look like that: the River Concourse and the Allegheny Overlook. Is there an outdoor terrace through the window?", { ms: 1100 }))) return;
    offer([
      { label: "Yes, a terrace", run: async () => { you("Yes, there is a terrace."); const f = hereByName("River Concourse"); if (await reply("Then you are on the River Concourse, next to the River View Terrace.")) located(f); } },
      { label: "No terrace", run: async () => { you("No, just the river."); const f = hereByName("Allegheny Overlook"); if (await reply("Then you are at the Allegheny Overlook.")) located(f); } },
    ]);
  }
  async function ballroom() {
    you("I am in a wide gallery outside the ballroom doors.");
    const ok = await reply("That is the Ballroom Gallery on Level 3, outside the Spirit of Pittsburgh Ballroom.", { ms: 900 });
    if (ok) located(hereByName("Ballroom Gallery"));
  }
  async function water() {
    you("There are walls of falling water on both sides of me, under the building.");
    const ok = await reply("That is the Tenth Street water feature on Level 1.", { ms: 900 });
    if (ok) located(hereByName("Tenth Street water feature"));
  }
  async function leftSession(s) {
    you(`I just left "${s.title}".`);
    const ok = await reply(`That session was in room ${s.room}. You are just outside room ${s.room}.`, { ms: 900 });
    if (ok) located(hereByName("room " + s.room));
  }

  /* ---------------- 2. where to */
  function offerTo() {
    const next = firstSession("401");
    offer([
      { icon: "room", label: "Room 405", run: () => go("Take me to room 405.", "room 405") },
      { icon: "restroom", label: "Nearest restroom", run: () => go("Where is the nearest restroom?", null, () => answer("nearest restroom")) },
      { icon: "next", label: "My next session", run: () => go("Take me to my next session.", "room 401", null, next && `Your next session is "${next.title}" in room 401 on Level 4.`) },
      { icon: "session", label: "A talk on a topic", run: () => { you("I want a talk on a topic."); reply("Which topic? Say it, or pick one.", { ms: 500 }).then((ok) => ok && offerTopics()); } },
      { icon: "people", label: "My colleague", run: () => go("Take me to my colleague. We share the code 4F2.", "East Atrium", null, "Your colleague shared their place two minutes ago: the East Atrium on Level 3.") },
      { icon: "leaf", label: "Somewhere quiet outside", run: () => go("Find me somewhere quiet to sit outside.", "South Terrace", null, "The South Terrace on Level 3 is outdoors and has no session on it.") },
    ], "chips wrap");
  }
  /* a talk by topic: match the topic words against session titles in the sample program, take the soonest */
  const STOP = new Set("a an the i me my we to on of about for in at and or any some something somewhere talk talks session sessions paper papers find show take want go get next near here nearby please recommend one like would".split(" "));
  function topicTalk(q) {
    const words = q.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.length > 3 ? w.replace(/s$/, "") : w);
    if (!words.length) return null;
    const c = state.clock, all = Object.entries(state.data.programme.rooms).flatMap(([room, L]) => L.map((s) => ({ ...s, room })));
    const hits = all.filter((s) => words.some((w) => new RegExp("\\b" + w, "i").test(s.title)));
    if (!hits.length) return { words };
    const key = (s) => s.date + " " + s.start, now = c ? c.date + " " + c.time : "";
    const later = hits.filter((s) => s.date + " " + s.end > now).sort((x, y) => key(x).localeCompare(key(y)));
    return { words, s: later[0] || hits.sort((x, y) => key(x).localeCompare(key(y)))[0], n: hits.length };
  }
  function goTopic(q) {
    const t = topicTalk(q);
    if (!t || !t.s) { you(q); reply(`I found no session on "${t ? t.words.join(" ") : q}" in the sample program. Try haptics, AI, health or visualization.`).then((ok) => ok && offerTo()); return; }
    const s = t.s, more = t.n === 2 ? " One other session matches too; this one is the soonest." : t.n > 2 ? ` ${t.n - 1} other sessions match too; this one is the soonest.` : "";
    const c = state.clock, on = c && s.date === c.date && s.start <= c.time;
    return go(q, "room " + s.room, null, on ? `"${s.title}" is on now in room ${s.room}, until ${s.end}.${more}` : `"${s.title}" is in room ${s.room}, ${s.day} at ${s.start}.${more}`);
  }
  function offerTopics() {
    offer(["haptics", "AI", "health", "visualization"].map((w) => ({ icon: "session", label: w[0].toUpperCase() + w.slice(1), run: () => goTopic(`A talk on ${w}, please.`) })), "chips wrap");
  }
  async function go(said, name, how, first) {
    if (said) you(said);
    if (typeof stopGuide === "function") stopGuide(true);
    if (first && !(await reply(first, { speak: false, ms: 900 }))) return;
    if (!(await think(first ? 500 : 900))) return;
    if (how) how();
    else { const hit = findByText(name); if (hit) guideTo(hit[1], hit[0], `${hit[1].name} is on ${hit[0].name}.`); }
    showRoute();
  }
  function showRoute() {
    const r = Route.info();
    if (!r) { bubble("sys", document.getElementById("now").textContent); offerDone(); return; }
    const last = r.legs[r.legs.length - 1].map, ft = Math.round(r.total / 10) * 10, min = Math.max(1, Math.round(r.total / 250));
    const ride = r.legs.length > 1 ? ` Take the elevator from ${r.legs[0].map.name} to ${last.name}.` : "";
    bubble("sys", `${r.target.name} is on ${last.name}, about ${ft} feet away, a ${min} minute walk.${ride} Follow the blue line.`);
    const n = stepsEl.querySelectorAll("li").length, more = document.getElementById("stepsMore");
    stepsEl.classList.remove("open"); more.hidden = n <= 3; more.textContent = `Show all ${n} steps`;
    chat.appendChild(stepsEl); scroll();
    offerDone();
  }
  function offerDone() {
    phase = "done"; title.textContent = "On your way";
    offer([
      { icon: "walk", label: "Walk it in 3D", run: () => { offerDone(); walk3d(); } },
      { icon: "back", label: "Somewhere else", run: () => { phase = "to"; title.textContent = "Where to?"; offerTo(); } },
    ], "chips");
  }
  function walk3d() { document.getElementById("tab-walk").click(); if (window.Walk) Walk.walk(); }

  /* ---------------- typed or spoken words */
  async function typed(q) {
    if (!q.trim()) return;
    if (typeof initAudio === "function") initAudio();
    choices.textContent = "";
    const ql = q.toLowerCase();
    if (phase === "where") {
      you(q);
      if (/river|window/.test(ql)) { chat.lastChild.remove(); return river(); }
      if (/ballroom/.test(ql)) { chat.lastChild.remove(); return ballroom(); }
      if (/water|fountain/.test(ql)) { chat.lastChild.remove(); return water(); }
      const hit = /\b[1-4]\d\d\b/.test(ql) || q.split(/\s+/).length < 6 ? findByText(q) : null;
      if (hit) { setHere(hit[0], hit[1]); if (await reply(`You are at ${hit[1].name} on ${hit[0].name}.`)) located(hit[1]); return; }
      if (await reply('I could not place that yet. Tell me something you see, like "windows over the river", or a room number on a nearby door.')) offerWhere();
      return;
    }
    if (/restroom|toilet|bathroom/.test(ql)) return go(q, null, () => answer("nearest restroom"));
    if (/colleague|friend/.test(ql)) return go(q, "East Atrium", null, "Your colleague shared their place two minutes ago: the East Atrium on Level 3.");
    if (/quiet|outside|fresh air/.test(ql)) return go(q, "South Terrace", null, "The South Terrace on Level 3 is outdoors and has no session on it.");
    if (/\b(talk|session|paper)s?\b.*\b(on|about)\b|\btopic\b/.test(ql)) return goTopic(q);
    const hit = findByText(q);
    if (hit) return go(q, hit[1].name);
    you(q);
    if (await reply('I could not find that place. Try a room number, "nearest restroom", "my next session" or "a talk on haptics".')) offerTo();
  }

  /* ---------------- start and reset */
  function reset() {
    run++; phase = "where"; title.textContent = "Where are you?"; resetBtn.hidden = true;
    if (typeof stopGuide === "function") stopGuide(true);
    if (Route.here) Route.clearHere(); else Route.clear(true);
    assistant.insertBefore(stepsEl, choices);
    chat.textContent = "";
    bubble("sys", "Tell me where you are in any way you can. A photo of what is around you works too, even with no sign in it.");
    offerWhere();
  }
  document.getElementById("ask").addEventListener("submit", (e) => {
    e.preventDefault(); const q = document.getElementById("q"); const t = q.value; q.value = ""; typed(t);
  });
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = document.getElementById("mic");
  if (SR) mic.addEventListener("click", () => {
    const r = new SR(); r.lang = "en-US"; r.interimResults = false; mic.classList.add("on");
    r.onresult = (ev) => typed(ev.results[0][0].transcript); r.onend = () => mic.classList.remove("on"); r.start();
  });
  else mic.hidden = true;
  resetBtn.addEventListener("click", reset);
  document.getElementById("stepsMore").addEventListener("click", (e) => { const open = stepsEl.classList.toggle("open"); e.target.textContent = open ? "Show fewer steps" : `Show all ${stepsEl.querySelectorAll("li").length} steps`; scroll(); });
  document.getElementById("hereClear").addEventListener("click", () => setTimeout(reset));
  document.addEventListener("pointerdown", () => { if (typeof initAudio === "function") initAudio(); }, { once: true, capture: true });
  Twin.ready.then(reset);
  window.Assistant = { reset };
}
