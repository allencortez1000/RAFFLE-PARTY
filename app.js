/* Rabino Year-End Party 2026 — Raffle Draw
   - One draw per department (from data.js), a Sales Agent draw (live / event guests, typed in
     on the page), plus a Grand Draw of everyone, Sales Agents included.
   - Anyone who wins any draw is removed from every other draw (department and Grand).
   - Winners and the Sales Agent names are saved in this browser (localStorage), so a refresh
     does not lose them.
   - Two ways to stop: "Pin wheel" (simulated like a real prize wheel: every pin costs it
     momentum; it slows to a stop, then rocks back and forth in a random number of long, slow
     rolls and settles somewhere random) and "Smooth". The winner is always picked fairly up front. */
(() => {
  'use strict';

  const DEPTS = window.RAFFLE_DEPARTMENTS || [];
  const ALL = 'all';
  const SALES = 'sales';                 // Sales Agent: live / event guests, typed in on the page
  const OLD_RSSC = ['bataan', 'cavite', 'calapan', 'resorts'];   // merged into 'rssc'
  const STORE = 'rabino-raffle-2026-v2';
  try { localStorage.removeItem('rabino-raffle-2026-v1'); } catch (e) { /* old test data */ }
  // main spin time (ms); the pin wheel adds its rock-back / tip-over on top of this
  const SPEEDS = { quick: 6500, normal: 9500, suspense: 50000 };      // Smooth: whole spin (ms)
  const PIN_TOTAL = { quick: 24000, normal: 30000, suspense: 50000 };  // Pin wheel: whole spin, every roll (ms)
  const STOPS = { pins: 1, smooth: 1 };
  const SHORT = {
    construction: 'Construction', office: 'Office & Holdings', rssc: 'RSSC',
    amica: 'Amica Mart · Coastline · RBAC', [SALES]: 'Sales Agent'
  };

  const $ = (s) => document.querySelector(s);
  const mod = (a, n) => ((a % n) + n) % n;

  /* ---------- people ---------- */
  const deptLabel = { [ALL]: 'Grand Draw', [SALES]: 'Sales Agent' };
  DEPTS.forEach((d) => { deptLabel[d.key] = d.label; });

  /* ---------- state ---------- */
  // every department name, cleaned, so a Sales Agent entry can be checked against the department lists
  const clean = (s) => s.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  // letters and digits only, so "DELA CRUZ, JUAN" and "Dela Cruz Juan." count as the same person
  // (one person can never get two entries in the Grand Draw)
  const nameKey = (s) => clean(s).replace(/[^\p{L}\p{N}]/gu, '');
  const deptNames = new Map();
  DEPTS.forEach((d) => d.names.forEach((n) => deptNames.set(nameKey(n), d.key)));
  const inDeptList = (name) => deptNames.has(nameKey(name));

  const state = loadState();
  function loadState() {
    const def = { winners: [], sales: [], tab: DEPTS[0] ? DEPTS[0].key : ALL, speed: 'normal', style: 'pins', sound: true, view: 'draw' };
    // the four RSSC lists became one: move winners saved under the old keys over to 'rssc'
    const fix = (k) => (OLD_RSSC.includes(k) ? 'rssc' : k);
    const fixPid = (pid) => {
      const i = String(pid).indexOf('|');
      return i > 0 && OLD_RSSC.includes(pid.slice(0, i)) ? 'rssc' + pid.slice(i) : pid;
    };
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && Array.isArray(s.winners)) {
        const tab = fix(s.tab);
        return {
          winners: s.winners.map((w) => Object.assign({}, w, { dept: fix(w.dept), draw: fix(w.draw), pid: fixPid(w.pid) })),
          sales: Array.isArray(s.sales) ? s.sales.filter((x) => typeof x === 'string' && x && !inDeptList(x)) : [],
          tab: (tab === ALL || tab === SALES || DEPTS.some((d) => d.key === tab)) ? tab : def.tab,
          speed: SPEEDS[s.speed] ? s.speed : def.speed,
          style: STOPS[s.style] ? s.style : def.style,
          sound: s.sound !== false,
          view: s.view === 'all' ? 'all' : 'draw'
        };
      }
    } catch (e) { /* fresh start */ }
    return def;
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* storage blocked */ }
  }

  // everyone in the raffle: the department lists, then the Sales Agents typed in on the page
  let people = [];
  function buildPeople() {
    people = [];
    DEPTS.forEach((d) => d.names.forEach((name) => people.push({ id: d.key + '|' + name, name, dept: d.key })));
    state.sales.forEach((name) => people.push({ id: SALES + '|' + name, name, dept: SALES }));
  }
  buildPeople();

  function takenIds() { return new Set(state.winners.map((w) => w.pid)); }
  function poolFor(key) {
    const t = takenIds();
    return people.filter((p) => !t.has(p.id) && (key === ALL || p.dept === key));
  }
  function totalFor(key) { return key === ALL ? people.length : people.filter((p) => p.dept === key).length; }

  /* ---------- fair random ---------- */
  function rint(n) {
    const a = new Uint32Array(1);
    const lim = Math.floor(0x100000000 / n) * n;
    let x;
    do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim);
    return x % n;
  }
  const rnd = () => rint(1e9) / 1e9;
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rint(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* ---------- easing ---------- */
  function bezier(p1x, p1y, p2x, p2y) {
    const cx = 3 * p1x, bx = 3 * (p2x - p1x) - cx, ax = 1 - cx - bx;
    const cy = 3 * p1y, by = 3 * (p2y - p1y) - cy, ay = 1 - cy - by;
    const sx = (t) => ((ax * t + bx) * t + cx) * t;
    const sy = (t) => ((ay * t + by) * t + cy) * t;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let lo = 0, hi = 1, t = x;
      for (let i = 0; i < 40; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
      return sy(t);
    };
  }
  // quick wind-up, then a long, slow coast to a stop
  const ease = bezier(0.24, 0, 0.03, 1);

  /* ---------- spin plans ---------- */
  // Each plan is a list of segments; f(u) gives the reel position for u in [0,1].
  // dir (optional) fixes which way the flappers lean during that segment.
  // Pin wheel: a small physics simulation of a real prize wheel.
  // - Every pin must bend the flapper to get past, which costs the wheel a fixed amount of
  //   energy. At full speed that is barely felt; as it slows, each pin takes a bigger bite
  //   (tick... tick... tick...).
  // - When it can no longer get over the next pin it stops, then rocks back and forth in long,
  //   slow rolls: a random number of them (back; back-forward; back-forward-back; or
  //   back-forward-back-forward), each a random length. Where it finally rests is also random:
  //   anywhere from 10 names before to 10 names after the place it first stopped, so the first
  //   stop gives nothing away.
  // The run is simulated first; the fairly-picked winner is then placed in the slot where it stops.
  const HZ = 240;                    // simulation steps per second
  const PIN_W = 0.45;                // how far (in names) a pin bends the flapper before slipping past
  const PIN_K = 12;                  // flapper stiffness: sets how much each pin slows the wheel
  function simulateWheel(from, dur) {
    const dt = 1 / HZ;
    const v0 = 20 + rnd() * 4;       // top speed, names per second
    const TW = 0.7;                  // wind-up time (s)
    const TD = 1.4;                  // how long each push builds up (s)
    // the rolls after the first stop, in names (negative = backwards). Pick where it should end
    // up relative to the first stop (-10..+10, never the same name), then a random number of
    // rolls of random length that get there; the last roll takes up the difference.
    const legs = (() => {
      let D = 0;
      while (!D) D = rint(21) - 10;
      for (;;) {
        const L = 1 + rint(4), out = [];
        let sum = 0;
        for (let i = 0; i < L - 1; i++) { const m = (i % 2 ? 1 : -1) * (6 + rint(11)); out.push(m); sum += m; }
        const last = D - sum, dir = (L - 1) % 2 ? 1 : -1;
        if (dir * last >= 4 && dir * last <= 18) { out.push(last); return out; }
      }
    })();

    // one physics step; extra = an added push (used for the roll back)
    const step = (s, drag, extra) => {
      if (s.eng) {                                     // still touching? (slipped past, or pushed clear)
        const d = s.x - s.pin;
        if ((s.eng < 0 && (d >= 0 || d < -PIN_W)) || (s.eng > 0 && (d <= 0 || d > PIN_W))) s.eng = 0;
      }
      if (!s.eng) {                                    // touching a new pin?
        const pp = Math.round(s.x - 0.5) + 0.5, d = s.x - pp;
        if (s.v > 0 && d >= -PIN_W && d < 0) { s.eng = -1; s.pin = pp; }
        else if (s.v < 0 && d <= PIN_W && d > 0) { s.eng = 1; s.pin = pp; }
      }
      let acc = -drag * s.v + extra, defl = 0;
      if (Math.abs(s.v) < 2) acc -= 0.8 * s.v;         // a little extra friction when crawling
      if (s.eng) {
        const dep = s.eng < 0 ? s.x - s.pin + PIN_W : s.pin + PIN_W - s.x;   // how far the flapper is bent
        // flapper pushes against the motion that bent it; at speed it only grazes the pins
        acc += s.eng * PIN_K * dep / (1 + (s.v / 6) * (s.v / 6));
        if (Math.sign(s.v) === Math.sign(s.eng)) acc -= 2.4 * s.v;          // energy lost as it springs back
        defl = s.eng * dep / PIN_W;
      }
      s.v += acc * dt; s.x += s.v * dt; s.t += dt;
      return defl;
    };
    // forward: wind up, then coast through the pins until it can't get over the next one
    const forward = (drag, X, F) => {
      const s = { x: from, v: 0, t: 0, eng: 0, pin: 0 };
      while (s.t < 60) {
        let defl = 0;
        if (s.t < TW) { const k = s.t / TW; s.v = v0 * k * k * (3 - 2 * k); s.x += s.v * dt; s.t += dt; }
        else defl = step(s, drag, 0);
        if (X) { X.push(s.x); F.push(defl); }
        if (s.t > TW && (s.v <= 0 || (!s.eng && s.v < 0.02))) break;   // stopped (against a pin, or between pins)
      }
      return s;
    };
    // a slow roll: pushed gently in direction dir (+1 forward, -1 back), rolls through the pins
    // until it stops. The last roll (final) also waits for the rocking to die down.
    const roll = (s0, drag, A, dir, final, X, F) => {
      const s = Object.assign({}, s0), t0 = s0.t;
      while (s.t - t0 < 40) {
        const tt = s.t - t0;
        const defl = step(s, drag, tt < TD ? dir * A * Math.sin(Math.PI * tt / TD) : 0);
        if (X) { X.push(s.x); F.push(defl); }
        if (final) { if (tt > TD + 0.3 && !s.eng && Math.abs(s.v) < 0.02) break; }
        else if (tt > 0.3 && (dir * s.v <= 0 || (!s.eng && Math.abs(s.v) < 0.02))) break;
      }
      return s;
    };
    // the push that makes a roll travel about `names` names
    const findPush = (s0, drag, dir, final, names) => {
      let lo = 0, hi = 80;
      for (let i = 0; i < 26; i++) { const A = (lo + hi) / 2; if (dir * (roll(s0, drag, A, dir, final).x - s0.x) < names) lo = A; else hi = A; }
      return (lo + hi) / 2;
    };

    // friction that brings the first (forward) roll to a stop at time fwdGoal
    const dragFor = (fwdGoal) => {
      let lo = 0, hi = 3;
      for (let i = 0; i < 22; i++) { const c = (lo + hi) / 2; if (forward(c).t > fwdGoal) lo = c; else hi = c; }
      return (lo + hi) / 2;
    };
    // the rolls after the first stop; they have their own friction (rDrag), so how long they
    // take does not depend on how long the first spin was
    const rollAll = (s, rDrag, X, F) => {
      legs.forEach((m, i) => {
        const dir = Math.sign(m), final = i === legs.length - 1;
        s = roll(s, rDrag, findPush(s, rDrag, dir, final, Math.abs(m)), dir, final, X, F);
      });
      return s;
    };
    const build = (fwdGoal, rDrag, X, F) => rollAll(forward(dragFor(fwdGoal), X, F), rDrag, X, F);

    // time for the rolls: about half a second a name plus a beat for each turn, at most 55% of the spin
    const total = dur / 1000;
    const names = legs.reduce((a, m) => a + Math.abs(m), 0);
    const rollGoal = Math.min(total * 0.55, 1.3 * legs.length + 0.5 * names);
    // friction for the rolls that makes them take rollGoal (from a typical first stop)
    const ref = forward(dragFor(total - rollGoal));
    let lo = 0.05, hi = 6;
    for (let i = 0; i < 14; i++) { const c = (lo + hi) / 2; if (rollAll(ref, c).t - ref.t > rollGoal) lo = c; else hi = c; }
    const rDrag = (lo + hi) / 2;
    // aim the whole spin at the chosen length: up to four tries, each correcting the first
    // spin's length; keep the closest
    let fwdGoal = Math.max(3, total - rollGoal), best = null;
    for (let i = 0; i < 4; i++) {
      const t = build(fwdGoal, rDrag).t;
      if (!best || Math.abs(t - total) < Math.abs(best.t - total)) best = { t, fwdGoal };
      if (Math.abs(t - total) < 0.6) break;
      fwdGoal = Math.max(3, fwdGoal + total - t);
    }
    const X = [], F = [];
    const end = build(best.fwdGoal, rDrag, X, F);
    const target = Math.round(end.x);
    const settle = Math.round(HZ * 0.45);              // ease the last hair into the centre of the slot
    for (let i = 1; i <= settle; i++) { const k = i / settle; X.push(end.x + (target - end.x) * k * k * (3 - 2 * k)); F.push(0); }
    return { target, samples: X, flaps: F };
  }

  function planSpin(from, style, dur) {
    if (style === 'pins') return simulateWheel(from, PIN_TOTAL[state.speed] - 450);
    const target = from + Math.round(dur / 1000 * 8.5);
    return { target, segs: [{ d: dur, f: (u) => from + (target - from) * ease(u) }] };
  }

  /* ---------- reel ---------- */
  const reelEl = $('#reel');
  const machineEl = $('#machine');
  const flapL = reelEl.querySelector('.flap.left');
  const flapR = reelEl.querySelector('.flap.right');
  const N_SLATS = 13;                 // slats for offsets -6..+6
  const STEP = 20 * Math.PI / 180;    // angle between neighbouring slats on the drum
  const WHITE = [255, 255, 255], DARK = [11, 1, 90], PINC = [146, 238, 4];
  const slats = [], pinsL = [], pinsR = [];
  for (let i = 0; i < N_SLATS; i++) {
    const el = document.createElement('div');
    el.className = 'slat';
    el._txt = null; el._fs = 0;
    reelEl.appendChild(el);
    slats.push(el);
    const pl = document.createElement('i'); pl.className = 'pin'; reelEl.appendChild(pl); pinsL.push(pl);
    const pr = document.createElement('i'); pr.className = 'pin'; reelEl.appendChild(pr); pinsR.push(pr);
  }
  const geo = { w: 0, h: 0, R: 0, slatH: 60, slatW: 400, side: 40 };
  let pos = 0;           // continuous reel position; the item at the payline is round(pos)
  let list = [];         // names on the reel, in display order
  let mode = 'idle';     // idle | spin | landed
  let landedIdx = null;
  let flapDir = 1;       // +1 while the reel moves down, -1 while it rolls back up
  let flapAng = 0;       // signed angle of the right flapper (left mirrors it)

  const mix = (a, b, t) => `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;

  const fitCache = new Map();
  const mctx = document.createElement('canvas').getContext('2d');
  function fitSize(txt) {
    let v = fitCache.get(txt);
    if (v) return v;
    const base = Math.min(geo.slatH * 0.5, 48);
    mctx.font = `800 ${base}px Epilogue, "Arial Black", sans-serif`;
    const w = mctx.measureText(txt).width * 0.98;
    const max = geo.slatW - 32;
    v = w > max ? Math.max(10, base * max / w) : base;
    fitCache.set(txt, v);
    return v;
  }

  function measure() {
    const r = reelEl.getBoundingClientRect();
    if (!r.width || !r.height) return;
    geo.w = r.width; geo.h = r.height;
    geo.R = r.height / 2 - 2;
    geo.slatH = 2 * geo.R * Math.sin(STEP / 2) * 0.86;
    geo.side = Math.max(34, Math.min(56, r.width * 0.07));
    geo.slatW = r.width - 2 * geo.side;
    reelEl.style.setProperty('--slat-h', geo.slatH.toFixed(1) + 'px');
    reelEl.style.setProperty('--slat-w', geo.slatW.toFixed(1) + 'px');
    reelEl.style.setProperty('--flap-l', (geo.side - 6).toFixed(1) + 'px');
    fitCache.clear();
    slats.forEach((s) => { s._fs = 0; });
    render();
  }

  function render() {
    const base = Math.floor(pos);
    const centre = Math.round(pos);
    const n = list.length;
    const poolEmpty = poolFor(state.tab).length === 0;
    const pinOff = geo.slatW / 2 + geo.side * 0.3;
    for (let m = 0; m < N_SLATS; m++) {
      const j = base - 6 + m;

      // slat j
      const el = slats[m];
      const th = (j - pos) * STEP;
      if (Math.abs(th) >= Math.PI / 2 - 0.03) el.style.visibility = 'hidden';
      else {
        el.style.visibility = 'visible';
        const c = Math.cos(th);
        const y = -geo.R * Math.sin(th);
        const sx = 0.72 + 0.28 * c;
        el.style.transform = `translate(-50%,-50%) translateY(${y.toFixed(2)}px) scale(${sx.toFixed(4)},${c.toFixed(4)})`;
        el.style.zIndex = String(Math.round(c * 100));
        el.style.backgroundColor = mix(WHITE, DARK, Math.min(0.82, (1 - c) * 1.05));
        el.style.opacity = c < 0.2 ? (c / 0.2).toFixed(3) : '1';

        let txt = '';
        let isQ = false;
        if (mode === 'idle') {
          if (j === centre) { if (poolEmpty) txt = totalFor(state.tab) ? 'ALL NAMES DRAWN' : 'NO NAMES YET'; else { txt = '?'; isQ = true; } }
        } else if (n) {
          txt = list[mod(j, n)].name;
        }
        if (el._txt !== txt) { el.textContent = txt; el._txt = txt; el._fs = 0; }
        el.classList.toggle('is-q', isQ);
        if (txt && !isQ) {
          const fs = fitSize(txt);
          if (el._fs !== fs) { el.style.fontSize = fs.toFixed(1) + 'px'; el._fs = fs; }
        }
        el.classList.toggle('is-win', mode === 'landed' && j === landedIdx);
      }

      // pins sit between slat j and j+1, at the drum's edges
      const pth = (j + 0.5 - pos) * STEP;
      if (Math.abs(pth) >= Math.PI / 2 - 0.05) { pinsL[m].style.visibility = pinsR[m].style.visibility = 'hidden'; }
      else {
        const c = Math.cos(pth);
        const y = (-geo.R * Math.sin(pth)).toFixed(2);
        const x = (pinOff * (0.72 + 0.28 * c)).toFixed(2);
        const s = (0.45 + 0.55 * c).toFixed(3);
        const col = mix(PINC, DARK, Math.min(0.8, (1 - c) * 0.95));
        pinsL[m].style.visibility = pinsR[m].style.visibility = 'visible';
        pinsL[m].style.transform = `translate(${-x}px,${y}px) scale(${s})`;
        pinsR[m].style.transform = `translate(${x}px,${y}px) scale(${s})`;
        pinsL[m].style.backgroundColor = pinsR[m].style.backgroundColor = col;
      }
    }
    renderFlaps();
  }

  // The flappers: a pin pushes a flapper over; when the pin slips past, the flapper flicks
  // back on a spring (quick, with a small overshoot, but never jumping between frames).
  // In the pin wheel the bend comes from the simulation (flapPush); in Smooth it is worked out here.
  const FLAP_MAX = 26;
  let flapPush = null;
  let flapT = 0, flapVel = 0;
  const FK = Math.pow(2 * Math.PI * 4.5, 2), FC = 2 * 0.38 * Math.sqrt(FK);
  function renderFlaps() {
    const now = performance.now();
    const dt = flapT ? Math.min(0.05, (now - flapT) / 1000) : 1 / 60;
    flapT = now;
    let push = 0;
    if (mode === 'spin' && flapPush !== null) push = flapPush;
    else if (mode === 'spin') {
      const W = 0.4;
      const f = pos - Math.floor(pos);
      const ahead = flapDir >= 0 ? mod(0.5 - f, 1) : mod(f - 0.5, 1);
      if (ahead < W) push = -flapDir * FLAP_MAX * (1 - ahead / W);
    }
    const touching = Math.abs(push) > 0.3 && (flapAng === 0 || Math.sign(flapAng) === Math.sign(push));
    if (touching && (flapPush !== null || Math.abs(push) >= Math.abs(flapAng))) {
      // a pin is holding the flapper: it rides the pin, slightly softened
      const next = flapAng + (push - flapAng) * Math.min(1, dt * 30);
      flapVel = Math.max(-900, Math.min(900, (next - flapAng) / dt));
      flapAng = next;
    } else {
      // free: spring back with a light overshoot
      const steps = Math.ceil(dt / 0.004), h = dt / steps;
      for (let i = 0; i < steps; i++) { flapVel += (-FK * flapAng - FC * flapVel) * h; flapAng += flapVel * h; }
    }
    if (Math.abs(push) <= 0.3 && Math.abs(flapAng) < 0.05 && Math.abs(flapVel) < 1) { flapAng = 0; flapVel = 0; }
    flapR.style.transform = `rotate(${flapAng.toFixed(2)}deg)`;
    flapL.style.transform = `rotate(${(-flapAng).toFixed(2)}deg)`;
  }
  let settleRaf = 0;
  function settleFlaps() {
    cancelAnimationFrame(settleRaf);
    const step = () => { renderFlaps(); if (flapAng !== 0 || flapVel !== 0) settleRaf = requestAnimationFrame(step); };
    settleRaf = requestAnimationFrame(step);
  }

  /* ---------- sound ---------- */
  // Everything is synthesised (no sound files). It all runs through a limiter, so the
  // celebration can be loud without crackling.
  let ac = null, out = null, noiseBuf = null;
  function audioInit() {
    if (!ac) {
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6;
        comp.attack.value = 0.003; comp.release.value = 0.2;
        out = ac.createGain(); out.gain.value = 1.4;
        out.connect(comp); comp.connect(ac.destination);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { ac = null; }
    }
    if (ac && ac.state === 'suspended') ac.resume();
  }
  const soundOn = () => state.sound && ac;
  // o: { to: glide to this pitch, detune, attack, hold, lp: [cutoff start, cutoff end] }
  function tone(freq, t0, dur, type, vol, o) {
    o = o || {};
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    if (o.detune) osc.detune.value = o.detune;
    const atk = o.attack || 0.006;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + atk);
    if (o.hold) g.gain.setValueAtTime(vol, t0 + atk + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (o.lp) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass'; f.Q.value = 1.5;
      f.frequency.setValueAtTime(o.lp[0], t0);
      f.frequency.exponentialRampToValueAtTime(o.lp[1], t0 + Math.min(dur, 0.3));
      osc.connect(f); node = f;
    }
    node.connect(g); g.connect(out);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }
  function noise(t0, dur, vol, type, freq, q, attack) {
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    f.type = type; f.frequency.value = freq; f.Q.value = q || 1;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + (attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t0, Math.random() * 1.8); src.stop(t0 + dur + 0.05);
  }

  // A pin hitting the flapper: a sharp clack, a little ping from the flapper and a woody thock.
  // At speed the clicks blur into a rattle; as the wheel slows each one rings out louder.
  let lastTick = 0;
  function tick(speed) {
    if (!soundOn()) return;
    const t = ac.currentTime;
    if (t - lastTick < 0.02) return;
    lastTick = t;
    const slow = Math.max(0, Math.min(1, 1 - (speed || 0) / 18));
    const v = 0.3 + 0.4 * slow;
    noise(t, 0.025 + 0.035 * slow, v, 'bandpass', 2400 + Math.random() * 700, 3.5);
    tone(1700 + Math.random() * 200, t, 0.03 + 0.05 * slow, 'triangle', 0.1 + 0.12 * slow);
    tone(340, t, 0.05 + 0.07 * slow, 'sine', 0.18 + 0.22 * slow, { to: 190 });
  }
  // the reel settling on the winner
  function thunk() {
    if (!soundOn()) return;
    const t = ac.currentTime;
    tone(110, t, 0.5, 'sine', 0.8, { to: 45 });
    noise(t, 0.18, 0.5, 'lowpass', 1200, 0.8);
    tone(880, t, 0.25, 'triangle', 0.15);
  }
  // the winner: boom and crash, brass fanfare with timpani, a big chord, sparkles, a whistle and applause
  function celebrate() {
    if (!soundOn()) return;
    const t = ac.currentTime + 0.03;
    tone(130, t, 0.8, 'sine', 1, { to: 38 });
    noise(t, 0.3, 0.7, 'lowpass', 900, 0.8);
    noise(t, 2.8, 0.6, 'highpass', 4500, 0.7);
    const brass = (f, at, d, v) => {
      [-8, 8].forEach((dt) => tone(f, t + at, d, 'sawtooth', v, { detune: dt, attack: 0.025, hold: d * 0.55, lp: [600, 4200] }));
      tone(f / 2, t + at, d, 'square', v * 0.45, { attack: 0.025, hold: d * 0.5, lp: [400, 1600] });
    };
    const G4 = 392, C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5;
    [[G4, 0, 0.15], [C5, 0.16, 0.15], [E5, 0.32, 0.15], [G5, 0.48, 0.36], [E5, 0.86, 0.15], [G5, 1.02, 1.9]]
      .forEach(([f, a, d]) => brass(f, a, d, 0.2));
    [C5, E5, G5, C6].forEach((f) => brass(f, 1.02, 2.6, 0.11));
    [[0.48, 98], [1.02, 131], [1.18, 98], [1.34, 131]].forEach(([a, f]) => {
      tone(f, t + a, 1, 'sine', 0.85, { to: f * 0.78 });
      tone(f * 1.5, t + a, 0.5, 'sine', 0.3);
      noise(t + a, 0.12, 0.35, 'lowpass', 600, 0.7);
    });
    noise(t + 1.02, 3.2, 0.55, 'highpass', 5000, 0.7);
    const bells = [C6, 1174.7, E6, 1568, 1760, 2093, 2637];
    for (let i = 0; i < 22; i++) {
      const a = 1.05 + i * 0.11 + Math.random() * 0.05, f = bells[(Math.random() * bells.length) | 0];
      tone(f, t + a, 0.6, 'sine', 0.16); tone(f * 2, t + a, 0.3, 'sine', 0.05);
    }
    tone(1900, t + 1.5, 0.35, 'sine', 0.12, { to: 2900 });
    tone(2000, t + 1.95, 0.5, 'sine', 0.12, { to: 3100 });
    for (let i = 0; i < 420; i++) {
      const a = 0.45 + Math.pow(Math.random(), 0.8) * 4.6;
      const fade = a < 0.9 ? (a - 0.45) / 0.45 : a > 3.8 ? Math.max(0.05, (5.05 - a) / 1.25) : 1;
      noise(t + a, 0.02 + Math.random() * 0.035, 0.02 + 0.16 * Math.random() * fade, 'bandpass', 800 + Math.random() * 2200, 1.3);
    }
  }

  /* ---------- spin ---------- */
  const spinBtn = $('#spinBtn');
  const editBtn = $('#editSalesBtn');   // Sales Agent: edit the names (shown on that tab only)
  const prizeEl = $('#prize');
  const modal = $('#modal');
  let raf = 0;

  function spin() {
    if (mode === 'spin' || !modal.hidden) return;
    const pool = poolFor(state.tab);
    if (!pool.length) return;
    audioInit();
    cancelAnimationFrame(settleRaf);
    list = shuffle(pool);
    const n = list.length;
    pos = Math.round(pos);
    const dur = SPEEDS[state.speed];
    const plan = planSpin(pos, state.style, dur);
    const target = plan.target;
    // the winner is picked fairly, then placed where the reel will come to rest
    const w = rint(n), at = mod(target, n);
    [list[w], list[at]] = [list[at], list[w]];
    const winner = list[at];
    mode = 'spin';
    landedIdx = null;
    flapDir = 1;
    machineEl.classList.add('is-spinning');
    machineEl.classList.remove('is-landed');
    updateControls();

    const start = performance.now();
    let prev = pos, lastIdx = Math.round(pos), lastSample = 0, lastNow = start;
    const frame = (now) => {
      let done;
      if (plan.samples) {
        const S = plan.samples, F = plan.flaps;
        const fi = Math.max(0, (now - start) / 1000 * HZ);   // a frame can be stamped just before start
        done = fi >= S.length - 1;
        if (done) pos = target;
        else { const i = Math.floor(fi); pos = S[i] + (S[i + 1] - S[i]) * (fi - i); }
        // flapper: average of how bent it was since the last frame (no strobing at speed)
        const i1 = Math.min(F.length - 1, Math.floor(fi));
        let sum = 0, cnt = 0;
        for (let k = Math.min(lastSample, i1); k <= i1; k++) { sum += F[k]; cnt++; }
        lastSample = i1 + 1;
        flapPush = done ? 0 : FLAP_MAX * (sum / cnt);
      } else {
        const u = Math.min(1, (now - start) / plan.segs[0].d);
        done = u >= 1;
        pos = done ? target : plan.segs[0].f(u);
        const v = pos - prev;
        if (Math.abs(v) > 0.0005) flapDir = Math.sign(v);
      }
      const speed = Math.abs(pos - prev) / Math.max(0.008, (now - lastNow) / 1000);   // names per second
      prev = pos; lastNow = now;
      const idx = Math.round(pos);
      if (idx !== lastIdx) { lastIdx = idx; tick(speed); }
      render();
      if (!done) raf = requestAnimationFrame(frame);
      else { flapPush = null; land(winner, target); }
    };
    raf = requestAnimationFrame(frame);
  }

  function land(winner, target) {
    pos = target;
    landedIdx = target;
    mode = 'landed';
    machineEl.classList.remove('is-spinning');
    machineEl.classList.add('is-landed');
    render();
    settleFlaps();
    thunk();
    const rec = {
      id: Date.now().toString(36) + rint(1e6).toString(36),
      pid: winner.id, name: winner.name, dept: winner.dept,
      draw: state.tab, prize: prizeEl.value.trim(), status: 'won', at: Date.now()
    };
    state.winners.push(rec);
    save();
    renderAll(rec.id);
    setTimeout(() => openModal(rec), 800);
  }

  function backToIdle() {
    mode = 'idle';
    landedIdx = null;
    machineEl.classList.remove('is-spinning', 'is-landed');
    render();
    updateControls();
  }

  /* ---------- winner modal ---------- */
  let current = null;
  let openedAt = 0;
  function openModal(rec) {
    current = rec;
    $('#winName').textContent = rec.name;
    $('#winDept').textContent = deptLabel[rec.dept] + (rec.draw === ALL ? ' · Grand Draw' : '');
    const pz = $('#winPrize');
    if (rec.prize) {
      pz.innerHTML = '';
      const sm = document.createElement('small'); sm.textContent = 'Prize';
      pz.append(sm, document.createTextNode(rec.prize));
      pz.hidden = false;
    } else pz.hidden = true;
    modal.hidden = false;
    openedAt = performance.now();
    $('#announce').textContent = 'Winner: ' + rec.name + ', ' + deptLabel[rec.dept];
    $('#doneBtn').focus();
    celebrate();
    confetti();
  }
  function closeModal() {
    modal.hidden = true;
    stopConfetti();
    current = null;
    backToIdle();
    spinBtn.focus();
  }
  $('#doneBtn').addEventListener('click', () => {
    if (performance.now() - openedAt < 400) return;
    closeModal();
  });
  $('#absentBtn').addEventListener('click', () => {
    if (performance.now() - openedAt < 400 || !current) return;
    current.status = 'absent';
    save();
    closeModal();
    renderAll();
    if (poolFor(state.tab).length) setTimeout(spin, 350);
  });

  /* ---------- confetti & fireworks ---------- */
  // Confetti (squares, triangles, dots and ribbons) in waves from cannons in the corners, a pop
  // from the centre and a rain from the top; fireworks burst behind the winner's card.
  const cv = $('#confetti'), cx = cv.getContext('2d');
  const fwc = $('#fireworks'), fx = fwc.getContext('2d');
  const CCOL = ['#7AC604', '#92EE04', '#DF371D', '#FFFFFF', '#FFC7BD', '#B9B6DC', '#FFD23F'];
  const R = Math.random;
  let parts = [], sparks = [], rockets = [], timeline = [], craf = 0, cStart = 0, cLast = 0, rainUntil = 0, dpr = 1;
  function fitCanvas(c, ctx) {
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function addPiece(x, y, vx, vy) {
    if (parts.length > 1300) return;                            // keeps weaker laptops smooth
    const k = R();
    parts.push({
      x, y, vx, vy, s: 7 + R() * 9, r: R() * 6.28, vr: (R() - 0.5) * 0.35, f: R() * 6.28, vf: 0.07 + R() * 0.16,
      kind: k < 0.12 ? 'ribbon' : k < 0.34 ? 'tri' : k < 0.48 ? 'dot' : 'rect',
      c: CCOL[(R() * CCOL.length) | 0], w: R() * 6.28
    });
  }
  function cannon(x, y, n, ang, spread, vmin, vmax) {
    for (let i = 0; i < n; i++) { const a = ang + (R() - 0.5) * spread, v = vmin + R() * (vmax - vmin); addPiece(x, y, Math.cos(a) * v, Math.sin(a) * v); }
  }
  function rocket() {
    const H = innerHeight;
    rockets.push({ x: innerWidth * (0.12 + R() * 0.76), y: H + 10, vx: (R() - 0.5) * 2.5, vy: -Math.sqrt(2 * 0.13 * H * (0.45 + R() * 0.3)), c: CCOL[(R() * CCOL.length) | 0] });
  }
  function explode(r) {
    const n = 70 + ((R() * 40) | 0), twoTone = R() < 0.5 ? CCOL[(R() * CCOL.length) | 0] : r.c;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + R() * 0.1, v = 2 + R() * 5;
      sparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 0.009 + R() * 0.008, c: i % 2 ? r.c : twoTone });
    }
  }
  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    fitCanvas(cv, cx); fitCanvas(fwc, fx);
    const W = innerWidth, H = innerHeight, UP = -Math.PI / 2;
    parts = []; sparks = []; rockets = [];
    cannon(0, H, 170, UP + 0.55, 0.7, 14, 27);                  // first blast from both bottom corners
    cannon(W, H, 170, UP - 0.55, 0.7, 14, 27);
    cannon(W / 2, H * 0.45, 150, 0, Math.PI * 2, 4, 16);         // pop from the centre
    rainUntil = performance.now() + 5000;
    timeline = [
      { at: 250, fn: rocket }, { at: 600, fn: rocket },
      { at: 750, fn: () => { cannon(0, H, 120, UP + 0.45, 0.6, 13, 24); cannon(W, H, 120, UP - 0.45, 0.6, 13, 24); } },
      { at: 1000, fn: rocket }, { at: 1350, fn: rocket },
      { at: 1500, fn: () => { cannon(0, 0, 90, 0.5, 0.6, 6, 16); cannon(W, 0, 90, Math.PI - 0.5, 0.6, 6, 16); } },
      { at: 1700, fn: rocket }, { at: 2100, fn: rocket }, { at: 2300, fn: () => cannon(W / 2, H, 160, UP, 0.5, 15, 28) },
      { at: 2500, fn: rocket }, { at: 2900, fn: rocket }, { at: 3400, fn: rocket }, { at: 4000, fn: rocket }
    ];
    cStart = cLast = performance.now();
    cancelAnimationFrame(craf);
    craf = requestAnimationFrame(cFrame);
  }
  function cFrame(now) {
    const dt = Math.min(3, (now - cLast) / 16.67);
    cLast = now;
    const el = now - cStart, W = innerWidth, H = innerHeight;
    while (timeline.length && timeline[0].at <= el) timeline.shift().fn();
    if (now < rainUntil) for (let i = 0; i < 3 * dt; i++) addPiece(R() * W, -20, (R() - 0.5) * 2, 1 + R() * 2);

    // confetti
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, W, H);
    parts = parts.filter((p) => p.y < H + 40 && p.x > -80 && p.x < W + 80);
    for (const p of parts) {
      p.vy += 0.3 * dt; p.vx *= Math.pow(0.985, dt);
      p.vy = Math.min(p.vy, p.kind === 'ribbon' ? 3 : 4.8);
      p.w += 0.06 * dt;
      p.x += (p.vx + Math.sin(p.w) * 0.6) * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.f += p.vf * dt;
      const cr = Math.cos(p.r), sr = Math.sin(p.r), sy = Math.cos(p.f);
      cx.setTransform(dpr * cr, dpr * sr, -dpr * sr * sy, dpr * cr * sy, dpr * p.x, dpr * p.y);
      cx.fillStyle = cx.strokeStyle = p.c;
      const s = p.s;
      if (p.kind === 'rect') cx.fillRect(-s / 2, -s / 4, s, s / 2);
      else if (p.kind === 'tri') { cx.beginPath(); cx.moveTo(-s / 2, s / 3); cx.lineTo(0, -s / 2); cx.lineTo(s / 2, s / 3); cx.closePath(); cx.fill(); }
      else if (p.kind === 'dot') { cx.beginPath(); cx.arc(0, 0, s / 3, 0, 6.283); cx.fill(); }
      else { cx.lineWidth = 3; cx.beginPath(); for (let k = 0; k <= 8; k++) { const x = (k - 4) * s * 0.45, y = Math.sin(p.w * 3 + k * 0.9) * s * 0.35; k ? cx.lineTo(x, y) : cx.moveTo(x, y); } cx.stroke(); }
    }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // fireworks (on their own canvas behind the card; they leave short glowing trails)
    fx.globalCompositeOperation = 'destination-out';
    fx.fillStyle = 'rgba(0,0,0,0.28)';
    fx.fillRect(0, 0, W, H);
    fx.globalCompositeOperation = 'lighter';
    rockets = rockets.filter((r) => {
      const px = r.x, py = r.y;
      r.vy += 0.13 * dt; r.x += r.vx * dt; r.y += r.vy * dt;
      fx.strokeStyle = '#FFE9A8'; fx.lineWidth = 2.5; fx.beginPath(); fx.moveTo(px, py); fx.lineTo(r.x, r.y); fx.stroke();
      if (r.vy >= -0.5) { explode(r); return false; }
      return true;
    });
    sparks = sparks.filter((sp) => {
      sp.px = sp.x; sp.py = sp.y;
      sp.vy += 0.06 * dt; sp.vx *= Math.pow(0.975, dt); sp.vy *= Math.pow(0.975, dt);
      sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.life -= sp.decay * dt;
      if (sp.life <= 0) return false;
      fx.globalAlpha = Math.min(1, sp.life * 1.4);
      fx.strokeStyle = sp.c; fx.lineWidth = 2.2;
      fx.beginPath(); fx.moveTo(sp.px, sp.py); fx.lineTo(sp.x, sp.y); fx.stroke();
      return true;
    });
    fx.globalAlpha = 1;
    fx.globalCompositeOperation = 'source-over';

    const busy = parts.length || sparks.length || rockets.length || timeline.length || now < rainUntil;
    if (busy && el < 15000) craf = requestAnimationFrame(cFrame);
    else stopConfetti();
  }
  function stopConfetti() {
    cancelAnimationFrame(craf);
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height);
    fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, fwc.width, fwc.height);
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    parts = []; sparks = []; rockets = []; timeline = []; rainUntil = 0;
  }

  /* ---------- UI: tabs, header, winners ---------- */
  const tabsEl = $('#tabs');
  const tabKeys = DEPTS.map((d) => d.key).concat(SALES, ALL);
  const tabBtns = {};
  tabKeys.forEach((key) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab' + (key === ALL ? ' grand' : key === SALES ? ' sales' : '');
    b.setAttribute('role', 'tab');
    const label = document.createElement('span');
    label.textContent = key === ALL ? 'Grand Draw · All' : SHORT[key] || deptLabel[key];
    const count = document.createElement('span');
    count.className = 'count';
    b.append(label, count);
    b.title = key === ALL ? 'Everyone who has not won yet, Sales Agents included' : key === SALES ? 'Live and event guests (you type the names in)' : deptLabel[key];
    b.addEventListener('click', () => selectTab(key));
    tabsEl.appendChild(b);
    tabBtns[key] = b;
  });
  tabsEl.setAttribute('role', 'tablist');

  function selectTab(key) {
    if (mode === 'spin' || state.tab === key) return;
    state.tab = key;
    save();
    list = [];
    backToIdle();
    renderAll();
  }

  function renderTabs() {
    const t = takenIds();
    tabKeys.forEach((key) => {
      const left = people.filter((p) => !t.has(p.id) && (key === ALL || p.dept === key)).length;
      const b = tabBtns[key];
      b.querySelector('.count').textContent = left;
      b.setAttribute('aria-selected', String(state.tab === key));
      b.classList.toggle('empty', left === 0);
      b.disabled = mode === 'spin' && state.tab !== key;
    });
  }

  function renderHead() {
    const key = state.tab;
    const left = poolFor(key).length, total = totalFor(key);
    $('#drawEyebrow').textContent = key === ALL ? 'Grand Draw · All departments & Sales Agents' : key === SALES ? 'Live & event guests' : 'Department draw';
    $('#drawTitle').textContent = key === ALL ? 'Everyone' : deptLabel[key];
    const c = $('#drawCount');
    c.innerHTML = '';
    if (!total) c.textContent = key === SALES ? 'No names yet: press Edit names to add them' : 'No names in this list';
    else {
      const b = document.createElement('b'); b.textContent = left;
      c.append(b, document.createTextNode(` of ${total} names still in the draw`));
    }
    editBtn.hidden = key !== SALES;
    editBtn.disabled = mode === 'spin';
  }

  function updateControls() {
    const left = poolFor(state.tab).length;
    const addFirst = state.tab === SALES && !totalFor(SALES);   // empty Sales Agent list: the button opens the editor
    spinBtn.disabled = mode === 'spin' || (left === 0 && !addFirst);
    spinBtn.textContent = mode === 'spin' ? 'Spinning…' : addFirst ? 'Add names' : left === 0 ? 'All drawn' : 'Spin';
    editBtn.disabled = mode === 'spin';
    speedEl.disabled = styleEl.disabled = mode === 'spin';
    renderTabs();
  }

  const listEl = $('#winnerList');
  const UNDO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5"/></svg>';
  function renderWinners(newId) {
    const viewAll = state.view === 'all';
    document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
    const items = state.winners.filter((w) => viewAll || w.draw === state.tab);
    $('#winnerTotal').textContent = state.winners.filter((w) => w.status === 'won').length;
    listEl.innerHTML = '';
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'w-empty';
      li.textContent = viewAll ? 'No winners yet. Pick a draw and press Spin.' : 'No winners in this draw yet. Press Spin or the space bar.';
      listEl.appendChild(li);
      return;
    }
    let n = 0;
    const numbered = items.map((w) => ({ w, no: w.status === 'won' ? ++n : null }));
    numbered.reverse().forEach(({ w, no }) => {
      const li = document.createElement('li');
      li.className = 'w-item' + (w.status === 'absent' ? ' absent' : '') + (w.id === newId ? ' is-new' : '');
      const num = document.createElement('span');
      num.className = 'w-no';
      num.textContent = no == null ? '–' : String(no).padStart(2, '0');
      const main = document.createElement('div');
      main.className = 'w-main';
      const nm = document.createElement('p');
      nm.className = 'w-name';
      nm.textContent = w.name;
      if (w.status === 'absent') { const tg = document.createElement('span'); tg.className = 'tag-absent'; tg.textContent = 'Absent'; nm.appendChild(tg); }
      const meta = document.createElement('p');
      meta.className = 'w-meta';
      const bits = [];
      if (viewAll || w.draw === ALL) bits.push(SHORT[w.dept] || deptLabel[w.dept] || w.dept);
      if (viewAll) bits.push(w.draw === ALL ? 'Grand Draw' : 'Dept. draw');
      bits.push(new Date(w.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      meta.textContent = bits.join(' · ');
      if (w.prize) {
        const pt = document.createElement('span');
        pt.className = 'prize-tag';
        pt.textContent = w.prize;
        meta.prepend(pt, document.createTextNode(' · '));
      }
      main.append(nm, meta);
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.className = 'w-undo';
      undo.title = 'Remove from winners and put back in the draw';
      undo.innerHTML = UNDO_SVG;
      undo.addEventListener('click', () => {
        if (mode === 'spin') return;
        if (!confirm(`Remove ${w.name} from the winners list and put them back in the draw?`)) return;
        state.winners = state.winners.filter((x) => x.id !== w.id);
        save();
        renderAll();
        render();
      });
      li.append(num, main, undo);
      listEl.appendChild(li);
    });
  }

  function renderAll(newId) {
    renderTabs();
    renderHead();
    renderWinners(newId);
    updateControls();
  }

  document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
    state.view = b.dataset.view; save(); renderWinners();
  }));

  /* ---------- tools ---------- */
  const speedEl = $('#speed');
  speedEl.value = state.speed;
  speedEl.addEventListener('change', () => { state.speed = speedEl.value; save(); speedEl.blur(); });
  const styleEl = $('#style');
  styleEl.value = state.style;
  styleEl.addEventListener('change', () => { state.style = styleEl.value; save(); styleEl.blur(); });

  const soundBtn = $('#soundBtn');
  function syncSound() { soundBtn.setAttribute('aria-pressed', String(state.sound)); }
  function toggleSound() { state.sound = !state.sound; save(); syncSound(); if (state.sound) audioInit(); }
  soundBtn.addEventListener('click', toggleSound);
  syncSound();

  function toggleFs() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen && document.exitFullscreen();
  }
  $('#fsBtn').addEventListener('click', toggleFs);

  $('#resetBtn').addEventListener('click', () => {
    if (mode === 'spin') return;
    const n = state.winners.length;
    if (!n) { alert('There are no winners to clear yet.'); return; }
    if (!confirm(`Clear all ${n} recorded winner(s) and put everyone back in every draw?\n\nTip: download the winners CSV first if you want a copy.`)) return;
    state.winners = [];
    save();
    list = [];
    backToIdle();
    renderAll();
  });

  $('#exportBtn').addEventListener('click', () => {
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['No.', 'Name', 'Department', 'Draw', 'Prize', 'Status', 'Time']];
    state.winners.forEach((w, i) => rows.push([
      i + 1, w.name, deptLabel[w.dept] || w.dept, w.draw === ALL ? 'Grand Draw' : 'Department draw',
      w.prize, w.status === 'absent' ? 'Absent (forfeited)' : 'Winner', new Date(w.at).toLocaleString()
    ]));
    const csv = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Rabino-YearEnd-2026-Raffle-Winners.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  spinBtn.addEventListener('click', () => {
    if (state.tab === SALES && !totalFor(SALES)) openEditor();
    else spin();
  });

  /* ---------- Sales Agent list: typed in on the page ---------- */
  const editor = $('#editor');
  const edText = $('#edText');
  const edStatus = $('#edStatus');
  // names typed in the box: one per line; blank lines and repeats are dropped, and so is any name
  // that is already in a department list (that person stays in their department, not in Sales Agent)
  function parseNames(text) {
    const seen = new Set(), names = [], inDept = [];
    let repeats = 0;
    text.split(/\r?\n/).map(clean).filter((n) => nameKey(n)).forEach((n) => {
      const k = nameKey(n);
      if (seen.has(k)) { repeats++; return; }
      seen.add(k);
      if (deptNames.has(k)) inDept.push(n); else names.push(n);
    });
    return { names, repeats, inDept };
  }
  function editorStatus() {
    const { names, repeats, inDept } = parseNames(edText.value);
    const won = new Set(state.winners.map((w) => w.pid));
    const bits = [`${names.length} name${names.length === 1 ? '' : 's'}`];
    if (repeats) bits.push(`${repeats} repeated line${repeats === 1 ? '' : 's'} will be removed`);
    const wonN = names.filter((n) => won.has(SALES + '|' + n)).length;
    if (wonN) bits.push(`${wonN} already won`);
    edStatus.textContent = bits.join(' · ');
    if (inDept.length) {
      const w = document.createElement('span');
      w.className = 'ed-warn';
      w.textContent = `${inDept.length} already in a department list, will not be added here (stays in the department): ` +
        inDept.map((n) => `${n} (${SHORT[deptNames.get(nameKey(n))]})`).join(', ');
      edStatus.append(document.createElement('br'), w);
    }
  }
  function openEditor() {
    if (mode === 'spin') return;
    edText.value = state.sales.join('\n') + (state.sales.length ? '\n' : '');
    editor.hidden = false;
    editorStatus();
    edText.focus();
    edText.setSelectionRange(edText.value.length, edText.value.length);
  }
  function closeEditor() { editor.hidden = true; editBtn.focus(); }
  edText.addEventListener('input', editorStatus);
  editBtn.addEventListener('click', openEditor);
  $('#edCancel').addEventListener('click', closeEditor);
  editor.addEventListener('mousedown', (e) => { if (e.target === editor) closeEditor(); });
  $('#edForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.sales = parseNames(edText.value).names;
    save();
    buildPeople();
    list = [];
    closeEditor();
    backToIdle();
    renderAll();
    render();
  });

  document.addEventListener('keydown', (e) => {
    if (!editor.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); closeEditor(); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#edForm').requestSubmit(); }
      return;
    }
    if (!modal.hidden) {
      if (e.key === 'Enter') { e.preventDefault(); $('#doneBtn').click(); }
      if (e.key === ' ') e.preventDefault();
      return;
    }
    if (e.target.matches('input, select, textarea')) {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); spin(); }
    else if (e.key === 'f' || e.key === 'F') toggleFs();
    else if (e.key === 'm' || e.key === 'M') toggleSound();
  });

  /* ---------- boot ---------- */
  new ResizeObserver(() => measure()).observe(reelEl);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitCache.clear(); slats.forEach((s) => { s._fs = 0; }); render(); });
  renderAll();
  measure();
})();
