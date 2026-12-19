/**
 * scroll-rig — reusable primitives for scroll-driven three.js chapters.
 * Four small tools, one contract: everything in the scene is a function of a
 * single smoothed progress scalar in [0, 1].
 *
 * Ported from TypeScript to plain JavaScript (types stripped, logic unchanged)
 * from intframe/scroll-rig (MIT). See LICENSE-scroll-rig.txt beside this file.
 */
import * as THREE from "three";

/** Clamp a number to [0, 1]. */
export const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Hermite smoothstep between edges `a` and `b`. */
export const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Cubic ease-out: fast start, soft landing. */
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

/**
 * Scroll → progress for a tall sticky section.
 * `raw` is read in a passive scroll listener (0 when the section top hits the
 * viewport top, 1 when its bottom leaves). Call `update(dt)` once per frame to
 * advance `value`, a framerate-independent exponential smoothing of `raw`:
 *     s += (want - s) * (1 - Math.exp(-dt * rate))
 * `rate` 3.6 gives a ~0.28 s time constant.
 */
export class SmoothProgress {
  raw = 0;
  value = 0;
  #onScroll;
  #section;
  #rate;
  constructor(section, rate = 3.6) {
    this.#section = section;
    this.#rate = rate;
    this.#onScroll = () => this.#measure();
    addEventListener("scroll", this.#onScroll, { passive: true });
    addEventListener("resize", this.#onScroll, { passive: true });
    this.#measure();
    this.value = this.raw;
  }
  #measure() {
    const r = this.#section.getBoundingClientRect();
    const span = r.height - innerHeight;
    this.raw = span > 0 ? clamp01(-r.top / span) : 0;
  }
  update(dt) {
    this.value += (this.raw - this.value) * (1 - Math.exp(-dt * this.#rate));
    return this.value;
  }
  dispose() {
    removeEventListener("scroll", this.#onScroll);
    removeEventListener("resize", this.#onScroll);
  }
}

/**
 * Lerps camera position and look-target between beats across progress windows.
 * A beat: { at, pos:[x,y,z], look:[x,y,z], ease? } — `at` ascending.
 */
export class CameraBeats {
  #pos = new THREE.Vector3();
  #look = new THREE.Vector3();
  #a = new THREE.Vector3();
  #b = new THREE.Vector3();
  #beats;
  constructor(beats) { this.#beats = beats; }
  apply(camera, progress) {
    const bs = this.#beats;
    let i = 0;
    while (i < bs.length - 2 && progress > bs[i + 1].at) i++;
    const from = bs[i];
    const to = bs[Math.min(i + 1, bs.length - 1)];
    const span = to.at - from.at;
    const raw = span > 0 ? clamp01((progress - from.at) / span) : 1;
    const t = to.ease ? to.ease(raw) : smoothstep(0, 1, raw);
    this.#pos.lerpVectors(this.#a.fromArray(from.pos), this.#b.fromArray(to.pos), t);
    this.#look.lerpVectors(this.#a.fromArray(from.look), this.#b.fromArray(to.look), t);
    camera.position.copy(this.#pos);
    camera.lookAt(this.#look);
  }
}

/**
 * Adaptive quality governor: EMA of frame time; if it stays over `budgetMs`
 * after a cooldown, steps the device pixel ratio DOWN one notch, never up.
 */
export class QualityGovernor {
  ema = 16.7;
  px;
  #nextAt = -1;
  #floor;
  #step;
  #budgetMs;
  #cooldownMs;
  constructor(opts) {
    this.px = opts.px;
    this.#floor = opts.floor ?? 1;
    this.#step = opts.step ?? 0.15;
    this.#budgetMs = opts.budgetMs ?? 26;
    this.#cooldownMs = opts.cooldownMs ?? 1400;
  }
  sample(now, rawMs) {
    if (this.#nextAt < 0) this.#nextAt = now + this.#cooldownMs;
    this.ema = this.ema * 0.94 + Math.min(rawMs, 100) * 0.06;
    if (now < this.#nextAt || this.ema <= this.#budgetMs) return null;
    if (this.px <= this.#floor + 1e-3) return null;
    this.px = Math.max(this.#floor, this.px - this.#step);
    this.#nextAt = now + this.#cooldownMs;
    return this.px;
  }
}

/** Visibility gate: pause all work while `el` is offscreen. */
export function visibilityGate(el, onChange, threshold = 0.02) {
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => onChange(e.isIntersecting)), { threshold });
  io.observe(el);
  return () => io.disconnect();
}
