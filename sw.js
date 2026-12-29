const CACHE_NAME = "sudanese-certificate-v42";
const RUNTIME_CACHE = "sudanese-runtime-v1";
// Force deployment of the refreshed local AI loader cache.
const APP_FILES = ["./","./index.html","./style.css?v=20261227-3","./premium.css?v=20261227-2","./icon.svg","./app.js?v=20261227-5","./assistant.js?v=20261229-3","./grammar-reference.js?v=20261229-1","./data/grammar-pages.json","./shared-books.js?v=20261229-1","./local-model-check.js?v=20261227-2","./manifest.webmanifest","./vendor/pdfjs/pdf.min.js","./vendor/pdfjs/pdf.worker.min.js"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_FILES)));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME && key !== RUNTIME_CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  const runtimeHosts = ["esm.run", "esm.sh", "cdn.jsdelivr.net", "raw.githubusercontent.com", "tessdata.projectnaptha.com"];
  if (!sameOrigin && !runtimeHosts.includes(url.hostname)) return;
  const isNavigation = sameOrigin && request.mode === "navigate";
  event.respondWith((async () => {
    const cache = await caches.open(sameOrigin ? CACHE_NAME : RUNTIME_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && (response.ok || response.type === "opaque")) {
        try { await cache.put(request, response.clone()); } catch (_) {}
      }
      return response;
    } catch (error) {
      if (isNavigation) {
        const fallback = await caches.match("./index.html");
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
