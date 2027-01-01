const CACHE_NAME = "agenda-simple-v28";
const APP_SHELL = ["./tasks.js","./calendar-sync-core.js","./money-sync-core.js","./money.js","./cloud-sync.js","./pwa-offline.js","./pwa-latest.js?v=1","./", "./index.html","./pwa-contact.js?v=1", "./styles-v3.css", "./app-v3.js", "./pwa-update.js?v=5", "./pwa-dialogs.js?v=1", "./manifest.json", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-512-maskable.png"];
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
self.addEventListener("fetch", event => {if(new URL(event.request.url).pathname===new URL("pwa-release.json",self.registration.scope).pathname)return;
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
self.addEventListener('message',event=>{if(event.data?.type==='PWA_GET_RELEASE_NOTES'&&event.ports[0])event.ports[0].postMessage({"type":"PWA_RELEASE_NOTES","version":"28","notes":"Agenda recuerda la última sección que estabas usando y vuelve a abrirla automáticamente: Calendario, Objetivos y tareas, Hitos o Dinero.","history":[["15","Agenda guarda automáticamente el borrador de un evento nuevo y permite recuperarlo después de cerrar o recargar la aplicación."],["16","La búsqueda comprueba la última publicación, permite saltar versiones intermedias y muestra las novedades acumuladas disponibles antes de instalar. Se conservan los datos."],["17","Aviso comprobable de preparación sin conexión, recursos faltantes y funciones que requieren internet."],["18","Inicio de sesión con Google y sincronización privada entre dispositivos mediante Firebase."],["19","Nueva sección Dinero: saldos separados, ingresos, gastos, transferencias, historial, categorías y respaldo local independiente."],["20","Egresos pendientes con fecha opcional, saldos comprometidos y libres; confirmación manual del pago."],["21","Dinero se sincroniza por cuenta de Google con Firebase, conserva cambios offline y detecta conflictos."],["22","Pie fijo compacto con versión, compartir y búsqueda de actualizaciones; apariencia, instalación, contacto y diagnóstico sin conexión en Preferencias. Conserva el calendario, el dinero y la sincronización."],["23","Calendario separado por cuenta y modo local; sincronización confirmada por Firebase, conflictos y rescate de datos anteriores sin mezclar ni borrar originales. Dinero conserva registros ante lecturas inesperadamente vacías."],["24","Nueva sección Objetivos y tareas: objetivos con tareas, fechas, prioridades, edición, eliminación y porcentaje de progreso. Se conserva el funcionamiento sin conexión."],["25","Objetivos y tareas sincronizados por cuenta de Google con Firebase. Las copias generales incluyen objetivos y tareas; las copias anteriores siguen siendo compatibles."],["26","Nueva sección Hitos: registro manual con fecha y descripción, conversión de objetivos cumplidos, sincronización privada y copias de seguridad compatibles."],["27","Los avisos y confirmaciones de objetivos, tareas e hitos usan modales propios de Agenda; se eliminan los cuadros nativos del navegador en esas acciones."],["28","Agenda recuerda la última sección abierta y la restaura al volver a iniciar la aplicación."]]});});

// Protocolo de comprobación de la caché de esta versión.
self.addEventListener('message',event=>{if(event.data?.type!=='PWA_OFFLINE_CHECK'||!event.ports[0])return;
event.waitUntil((async()=>{const port=event.ports[0];try{const missing=[];const cache=await caches.open(CACHE_NAME);for(const path of APP_SHELL){const u=new URL(path,self.registration.scope);const response=await cache.match(u.href);if(!response||!response.ok)missing.push(u.origin===self.location.origin?decodeURIComponent(u.pathname.slice(new URL(self.registration.scope).pathname.length))+u.search:u.href);}port.postMessage({version:"28",missing});}catch{port.postMessage({version:"28",error:true});}})());});
