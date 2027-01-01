// Funciona offline: com internet busca sempre a versão nova; sem internet usa a cópia guardada.
const CACHE = 'shape-v182';
// leitor de tabela (Tesseract): arquivos que não mudam, ficam guardados entre versões (baixa uma vez só)
const OCR_CACHE = 'shape-ocr-7';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'foods.js', 'taco.js', 'lanches.js', 'ibge.js', 'mercado.js', 'precos.js', 'micro.js', 'medidas.js', 'receitas.js', 'arte.js', 'arte/comidas.webp', 'arte/abas.webp', 'arte/toldo-l.webp', 'arte/toldo-f.webp', 'arte/toldo-t.webp', 'arte/pincel.webp', 'arte/folha-1.webp', 'arte/folha-1v.webp', 'arte/folha-2.webp', 'arte/folha-2o.webp', 'arte/folha-2v.webp', 'arte/folha-3.webp', 'arte/f-cacau.webp', 'arte/f-carambola.webp', 'arte/f-pitaia.webp', 'arte/f-caqui.webp', 'arte/l-alamanda.webp', 'arte/l-flamboyant.webp', 'arte/l-flordemaio.webp', 'arte/l-heliconia.webp', 'arte/l-ipe.webp', 'arte/l-manaca.webp', 'arte/l-mulungu.webp', 'arte/l-paineira.webp', 'arte/l-paubrasil.webp', 'arte/l-primavera.webp', 'arte/l-quaresmeira.webp', 'arte/l-saojoao.webp', 'arte/f-acerola.webp', 'arte/f-abacaxi.webp', 'arte/f-goiaba.webp', 'arte/f-manga.webp', 'arte/f-maracuja.webp', 'arte/f-mexerica.webp', 'arte/f-morango.webp', 'arte/c-ajustes-d.webp', 'arte/c-ajustes-e.webp', 'arte/c-alim-d.webp', 'arte/c-alim-e.webp', 'arte/c-desaf-d.webp', 'arte/c-desaf-e.webp', 'arte/c-desp-d.webp', 'arte/c-desp-e.webp', 'arte/c-dieta-d.webp', 'arte/c-dieta-e.webp', 'arte/c-evo-d.webp', 'arte/c-evo-e.webp', 'arte/c-hoje-d.webp', 'arte/c-hoje-e.webp', 'arte/c-medidas-d.webp', 'arte/c-medidas-e.webp', 'arte/c-plano-d.webp', 'arte/c-plano-e.webp', 'arte/c-tplano-d.webp', 'arte/c-tplano-e.webp', 'arte/c-treino-d.webp', 'arte/c-treino-e.webp', 'arte/f-acai.webp', 'arte/f-banana.webp', 'arte/f-caju.webp', 'arte/f-jabuticaba.webp', 'arte/f-limao.webp', 'arte/f-maca.webp', 'arte/f-pitanga.webp', 'arte/f-uva.webp', 'fontes/square-peg.woff2', 'fontes/hanken-grotesk.woff2', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png'];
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
