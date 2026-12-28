// Funciona offline: com internet busca sempre a versão nova; sem internet usa a cópia guardada.
const CACHE = 'shape-v139';
// leitor de tabela (Tesseract): arquivos que não mudam, ficam guardados entre versões (baixa uma vez só)
const OCR_CACHE = 'shape-ocr-7';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'foods.js', 'taco.js', 'lanches.js', 'ibge.js', 'oba.js', 'precos.js', 'micro.js', 'medidas.js', 'arte.js', 'arte/a-alface.webp', 'arte/a-arroz.webp', 'arte/a-aveia.webp', 'arte/a-banana.webp', 'arte/a-batata.webp', 'arte/a-brocolis.webp', 'arte/a-cafe.webp', 'arte/a-camarao.webp', 'arte/a-castanha.webp', 'arte/a-couve.webp', 'arte/a-feijao.webp', 'arte/a-frango.webp', 'arte/a-grao.webp', 'arte/a-iogurte.webp', 'arte/a-laranja.webp', 'arte/a-maca.webp', 'arte/a-macarrao.webp', 'arte/a-mamao.webp', 'arte/a-minas.webp', 'arte/a-ovo.webp', 'arte/a-pao.webp', 'arte/a-patinho.webp', 'arte/a-peixe.webp', 'arte/a-pera.webp', 'arte/a-prato.webp', 'arte/a-preto.webp', 'arte/a-queijo.webp', 'arte/c-ajustes-d.webp', 'arte/c-ajustes-e.webp', 'arte/c-alim-d.webp', 'arte/c-alim-e.webp', 'arte/c-desp-d.webp', 'arte/c-desp-e.webp', 'arte/c-dieta-d.webp', 'arte/c-dieta-e.webp', 'arte/c-evo-d.webp', 'arte/c-evo-e.webp', 'arte/c-hoje-d.webp', 'arte/c-hoje-e.webp', 'arte/c-medidas-d.webp', 'arte/c-medidas-e.webp', 'arte/c-plano-d.webp', 'arte/c-plano-e.webp', 'arte/c-tplano-d.webp', 'arte/c-tplano-e.webp', 'arte/c-treino-d.webp', 'arte/c-treino-e.webp', 'arte/f-acai.webp', 'arte/f-banana.webp', 'arte/f-caju.webp', 'arte/f-jabuticaba.webp', 'arte/f-limao.webp', 'arte/f-maca.webp', 'arte/f-pitanga.webp', 'arte/f-uva.webp', 'fontes/square-peg.woff2', 'fontes/hanken-grotesk.woff2', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png'];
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
