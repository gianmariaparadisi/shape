// Funciona offline: com internet busca sempre a versão nova; sem internet usa a cópia guardada.
const CACHE = 'shape-v130';
// leitor de tabela (Tesseract): arquivos que não mudam, ficam guardados entre versões (baixa uma vez só)
const OCR_CACHE = 'shape-ocr-7';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'foods.js', 'taco.js', 'lanches.js', 'ibge.js', 'oba.js', 'precos.js', 'micro.js', 'medidas.js', 'arte.js', 'fontes/square-peg.woff2', 'fontes/hanken-grotesk.woff2', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png'];
self.addEventListener('install', e => {
  // cache: 'reload' ignora o cache HTTP do navegador (o GitHub Pages guarda por 10 min)
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('shape-') && k !== CACHE && k !== OCR_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.includes('/ocr/')) {
    e.respondWith(caches.open(OCR_CACHE).then(async c => (await c.match(req)) || fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; })));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async cache => {
    try {
      const res = await fetch(req, {cache: 'no-cache'});
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      return (await cache.match(req, {ignoreSearch: true})) || Response.error();
    }
  }));
});
