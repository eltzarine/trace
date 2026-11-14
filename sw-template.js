/* Trace — service worker (généré par scripts/build-sw.mjs, ne pas modifier dist/sw.js).
   VERSION = empreinte des fichiers publiés : chaque publication est une nouvelle version,
   que l'appli propose via le bandeau « Nouvelle version disponible ». */
"use strict";
const VERSION = "@@VERSION@@";
const SHELL = `${VERSION}-shell`;
const PRECACHE = @@PRECACHE@@;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

/* L'appli vient toujours de la version installée (elle s'ouvre même sans réseau) ;
   la nouvelle n'arrive qu'en touchant « Mettre à jour ». Cartes et calculs passent par le réseau. */
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(caches.open(SHELL).then((c) => c.match("index.html")).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
