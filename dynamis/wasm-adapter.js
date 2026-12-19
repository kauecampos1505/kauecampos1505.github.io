/**
 * Quantum Forge — WASM adapter (browser).
 *
 * Loads the wasm-pack output (`./pkg/qforge_wasm.js`) and exposes the same
 * JSON API the native core exposes (see docs/api.md):
 *
 *   QForgeWasm.simulate(circuitJson, method, optionsJson) -> SimResult JSON string
 *   QForgeWasm.features(circuitJson)                      -> CircuitFeatures JSON string
 *   QForgeWasm.estimate(circuitJson, method)               -> ResourceEstimate JSON string
 *   QForgeWasm.parseQasm(qasmText)                         -> circuit JSON string
 *   QForgeWasm.methods()                                   -> JSON array string
 *   QForgeWasm.version()                                   -> "0.1.0"
 *   QForgeWasm.recommendMethod(circuitJson)                -> browser-side estimate (see below)
 *
 * Usage (ES module):
 *   import { initQForge } from './wasm-adapter.js';
 *   const qf = await initQForge();
 *   const resultJson = qf.simulate(circuitJson, 'statevector', '{}');
 *
 * Or as a classic script (non-module pages), which sets `window.QForgeWasm`
 * to a promise resolving to the same API object.
 *
 * What is NOT in the browser build (honest limits):
 * QEC, variational, the full oracle and cost estimation need the Python
 * sidecar (Stim, PyMatching, pricing data) and are NOT available here.
 * The dashboard shows "available in desktop / CLI / Python package" panels
 * for those features instead of fake results.
 */

/* global window */

const PKG_URL = new URL('./pkg/qforge_wasm.js', import.meta.url).href;

let wasm = null;
let initPromise = null;

async function loadWasm() {
  if (wasm) return wasm;
  if (!initPromise) {
    initPromise = (async () => {
      const mod = await import(PKG_URL);
      const { WASM_B64 } = await import(new URL('./pkg/qforge_wasm_b64.js', import.meta.url).href);
      const bin = atob(WASM_B64); const bytes = new Uint8Array(bin.length);
      for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
      await mod.default(bytes);
      wasm = mod;
      return wasm;
    })();
  }
  return initPromise;
}

function requireWasm() {
  if (!wasm) {
    throw new Error(
      'Quantum Forge WASM module is not loaded yet — await initQForge() first.'
    );
  }
  return wasm;
}

/**
 * Browser-side method recommendation.
 *
 * This is a BROWSER-SIDE ESTIMATE, not a benchmark and not a separate model:
 * it calls the WASM `estimate` function — the exact same documented
 * heuristic resource model as the native core (docs/api.md §3, 8 GiB
 * reference machine, memory lower bound) — once per method, and picks the
 * feasible method with the smallest estimated memory. The full oracle
 * (measured predictions) is available only in the desktop app / CLI /
 * Python package.
 *
 * Returns an object:
 *   { method, feasible, memory_bytes, warning, estimates: {method: ResourceEstimate},
 *     label: "browser-side estimate — same resource model as the core, not a benchmark" }
 */
function recommendMethod(circuitJson) {
  const w = requireWasm();
  const methods = JSON.parse(w.methods());
  const estimates = {};
  for (const method of methods) {
    estimates[method] = JSON.parse(w.estimate(circuitJson, method));
  }
  const feasible = methods.filter((m) => estimates[m].feasible);
  let method;
  if (feasible.length > 0) {
    // Cheapest feasible method by estimated memory. Prefer exact
    // statevector when it is feasible and not absurdly larger than the
    // cheapest option — exactness is worth a small memory premium.
    feasible.sort((a, b) => estimates[a].memory_bytes - estimates[b].memory_bytes);
    method = feasible[0];
    const sv = estimates.statevector;
    if (
      sv &&
      sv.feasible &&
      sv.memory_bytes <= estimates[method].memory_bytes * 4
    ) {
      method = 'statevector';
    }
  } else {
    // Nothing feasible on the 8 GiB reference machine: MPS is the fallback
    // for low-entanglement circuits (its memory depends on chi, not on
    // qubit count), with its warning carried through.
    method = 'mps';
  }
  const chosen = estimates[method];
  return {
    method,
    feasible: chosen.feasible,
    memory_bytes: chosen.memory_bytes,
    warning: chosen.warning || null,
    estimates,
    label:
      'browser-side estimate — same resource model as the core (docs/api.md §3), not a benchmark',
  };
}

export async function initQForge() {
  const w = await loadWasm();
  const api = {
    simulate: (circuitJson, method, optionsJson = '{}') =>
      w.simulate(circuitJson, method, optionsJson),
    features: (circuitJson) => w.features(circuitJson),
    estimate: (circuitJson, method) => w.estimate(circuitJson, method),
    parseQasm: (qasmText) => w.parse_qasm(qasmText),
    methods: () => w.methods(),
    version: () => w.version(),
    recommendMethod,
    ready: true,
  };
  if (typeof window !== 'undefined') {
    window.QForgeWasm = api;
  }
  return api;
}

// Classic-script usage: loading this file as a module script auto-initialises
// and exposes `window.QForgeWasm` (a promise until ready, then the API).
if (typeof window !== 'undefined') {
  window.QForgeWasm = initQForge();
}

export default initQForge;
