// Small randomness helpers shared by the rules engines.
// An rng is any function returning a float in [0, 1). Engines never call
// Math.random directly so tests can pass a seeded generator.

/** Deterministic PRNG for tests (mulberry32). */
export function seeded(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cryptographically strong rng, used by the server. */
export function cryptoRng() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 4294967296;
}

export function randInt(n, rng) {
  return Math.floor(rng() * n);
}

/** In-place Fisher-Yates shuffle; returns the array. */
export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rng);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function clone(value) {
  return structuredClone(value);
}

/** Shared result helpers for applyAction. */
export const ok = (state) => ({ ok: true, state });
export const fail = (error) => ({ ok: false, error });
