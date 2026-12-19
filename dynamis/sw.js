// Dynamis Quantum site — cache offline same-origin. Sem telemetria.
const CACHE = "dynamis-quantum-site-v8";
const CORE = ["./", "index.html", "pt.html", "LICENSE.txt",
  "assets/logo-bloch.png", "assets/favicon.png", "assets/chandelier.jpg",
  "fonts/source-sans-3-normal-latin-var.woff2",
  "fonts/source-sans-3-normal-latin-ext-var.woff2",
  "fonts/newsreader-normal-latin-var.woff2",
  "fonts/newsreader-normal-latin-ext-var.woff2",
  "fonts/newsreader-italic-latin-var.woff2",
  "fonts/newsreader-italic-latin-ext-var.woff2",
  "fonts/ibm-plex-mono-latin-400-normal.woff2",
  "fonts/ibm-plex-mono-latin-500-normal.woff2",
  "vendor/three.module.min.js", "vendor/lenis.min.js", "vendor/scroll-rig.js",
  "THIRD_PARTY_NOTICES.md"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks =>
    Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return;
  if (url.pathname.includes("/downloads/")) return; // nunca cachear binario
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  })));
});
