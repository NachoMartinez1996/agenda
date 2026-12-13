const CACHE_NAME = "agenda-simple-v16";
const APP_SHELL = ["./", "./index.html","./pwa-contact.js?v=1", "./styles-v3.css", "./app-v3.js", "./pwa-update.js?v=4", "./pwa-dialogs.js?v=1", "./manifest.json", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-512-maskable.png"];
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(APP_SHELL.map(url => new Request(url, {cache:"reload"})));
  // Solo la primera migración activa el aviso en instalaciones anteriores.
  if ((await caches.keys()).includes('agenda-simple-v3')) await self.skipWaiting();

})()));
self.addEventListener("message", event => { if (event.data?.type === "SKIP_WAITING") event.waitUntil(self.skipWaiting()); });
self.addEventListener("activate", event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => /^agenda-simple-v[0-9]+$/.test(key) && key !== CACHE_NAME).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Keep the HTML and assets from the same installed release, even during an update.
    event.respondWith(caches.open(CACHE_NAME).then(cache => cache.match("./index.html")).then(response => response || fetch(request)));
    return;
  }
  event.respondWith(caches.open(CACHE_NAME).then(cache => cache.match(request)).then(response => response || fetch(request)));
});

// Actualizar estos datos en cada publicación.
self.addEventListener('message',event=>{if(event.data?.type==='PWA_GET_RELEASE_NOTES'&&event.ports[0])event.ports[0].postMessage({"type":"PWA_RELEASE_NOTES","version":"16","notes":"Los borradores de nuevos eventos, ediciones, repeticiones y duplicados se recuperan por separado. Podés descargar una copia antes de importar."});});
