/* Vibration for the touch map.
   Android browsers: the Vibration API, with a pattern per kind of place.
   iPhone (Safari 18 and later): no Vibration API, but toggling a switch-style
   checkbox through its label gives one light system tap, so each pattern
   becomes a single tap there. Desktop trackpads cannot be vibrated from a web page. */
"use strict";
const Haptics = (() => {
  const canVibrate = typeof navigator.vibrate === "function";
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let tapLabel = null;
  if (!canVibrate && isIOS) {
    tapLabel = document.createElement("label");
    tapLabel.setAttribute("aria-hidden", "true");
    tapLabel.style.cssText = "position:fixed;left:-200px;top:0;opacity:0;pointer-events:none";
    const input = document.createElement("input");
    input.type = "checkbox"; input.setAttribute("switch", ""); input.tabIndex = -1;
    tapLabel.appendChild(input);
    document.addEventListener("DOMContentLoaded", () => document.body.appendChild(tapLabel));
  }
  // one pattern per kind of place, in milliseconds (on, off, on ...)
  const PATTERN = {
    room: [28], lecture: [28], ballroom: [22, 40, 22], hall: [22, 40, 22], venue: [22, 40, 22], building: [18],
    public: [8], terrace: [10, 25, 10], park: [10, 25, 10], below: [6, 30, 6, 30, 6], service: [6, 30, 6, 30, 6],
    street: [12], water: [5, 15, 5, 15, 5, 15, 5], poi: [40], restroom: [40], elevator: [40, 30, 40],
  };
  let enabled = false, lastAt = 0; // vibration is off in this build
  function fire(pattern) {
    if (!enabled) return;
    const now = performance.now();
    if (now - lastAt < 60) return; // never buzz continuously
    lastAt = now;
    if (canVibrate) { try { navigator.vibrate(pattern); } catch (e) { /* blocked in some frames */ } }
    else if (tapLabel) tapLabel.click();
  }
  return {
    supported: canVibrate || !!tapLabel,
    kind: canVibrate ? "full" : tapLabel ? "tap" : "none",
    get enabled() { return enabled; },
    set enabled(v) { enabled = v; if (!v && canVibrate) navigator.vibrate(0); },
    place(kind) { fire(PATTERN[kind] || [20]); },
    edge() { fire([5]); },
    found() { fire([60, 60, 60, 60, 120]); },
    pulse() { fire([15]); },
  };
})();
