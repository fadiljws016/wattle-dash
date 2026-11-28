// Wattle Dash — small deterministic random helpers. A seeded generator makes
// every run (and every screenshot) reproducible from its seed alone.
'use strict';

// mulberry32: a tiny, fast, well-distributed seeded PRNG.
function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngRange(rng, min, max) {
  return min + rng() * (max - min);
}

function rngInt(rng, min, max) {
  return Math.floor(rngRange(rng, min, max + 1));
}

function rngPick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

// The seed for this page load: ?seed=N when given (screenshots use it),
// otherwise a fresh one from the clock.
function pageSeed() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('seed');
  if (raw !== null && raw !== '') {
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n)) return n >>> 0;
  }
  return (Date.now() % 2147483647) >>> 0;
}
