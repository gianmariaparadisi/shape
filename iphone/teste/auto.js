// Só no teste automático (npm run telas -- --teste): roda dentro do simulador e escreve TESTE ok/falhou no console.
(async () => {
  const N = window.ShapeNativo, CHAVE = 'diario-dieta-v1', dorme = ms => new Promise(r => setTimeout(r, ms));
  const diz = (nome, ok, extra = '') => console.log(`TESTE ${ok ? 'ok' : 'falhou'} ${nome} ${extra}`);
  const caso = async (nome, fn) => { try { const r = await fn(); diz(nome, r !== false, typeof r === 'string' ? r : ''); } catch (e) { diz(nome, false, e && e.message); } };
  addEventListener('error', e => diz('erro na tela', false, e.message));
  const d = new Date(), hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fase = localStorage.getItem('teste-fase');
  if (!fase) {
    localStorage.setItem('teste-fase', '1');
    await caso('arquivo', async () => { await N.guardar('{"á":1}'); return (await Capacitor.Plugins.Shape.ler()).texto === '{"á":1}'; });
    await caso('saude sem permissao', async () => (await N.saudeGravar([{id: 'x', tipo: 'agua', valor: 100, quando: Date.now()}], [])).feitos.length === 0);
    await caso('nuvem responde', async () => { const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + (await (await fetch('app.js')).text()).match(/AIza[\w-]+/)[0], {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'}); const j = await r.json(); if (j.error.message !== 'MISSING_EMAIL') throw new Error(j.error.message); return j.error.message; });
    // some com os dados da tela e deixa só o arquivo: na próxima abertura eles têm de voltar
    await N.guardar(JSON.stringify({settings: {owner: 'eu', consent: {at: new Date().toISOString(), v: 1}, demoSeen: 1, guided: 1, u: 1, mods: {}, un: {n: 'teste', uid: 'teste'}, gen: {born: '1990-01-01'}}, foods: {}, days: {[hoje]: {meals: {m1: [{id: 'e1', n: 'Arroz', q: 200, k: 130, p: 2.5, c: 28, g: .3}]}, water: 750, w: 73.5, u: 1}}}));
    localStorage.setItem('shape-conta', JSON.stringify({uid: 'teste', email: 'teste@exemplo.com', how: 'email', id: 'x', rt: 'x', exp: Date.now() + 864e5, last: 1}));
    localStorage.removeItem(CHAVE);
    location.reload();
    return;
  }
  // o app só abre com conta: uma de mentira, sem internet para o Firebase (os dados ficam só no simulador)
  const busca = window.fetch.bind(window);
  window.fetch = (u, o) => /googleapis\.com/.test(String((u && u.url) || u)) ? Promise.reject(new TypeError('Failed to fetch')) : busca(u, o);
  await dorme(2500);
  if (fase === '1') {
    localStorage.setItem('teste-fase', '2');
    await caso('dados voltaram do arquivo', () => JSON.parse(localStorage.getItem(CHAVE)).days[hoje].water === 750 && !!document.querySelector('#tabs button'));
    diz('camera disponivel', !!navigator.mediaDevices?.getUserMedia);
    // sem await: em máquina lenta o leitor demora minutos, e o resto não depende dele
    caso('leitor de tabela', async () => {
      const t0 = Date.now();
      const el = document.createElement('script'); el.src = 'ocr/tesseract.min.js'; document.head.appendChild(el); await new Promise((r, x) => { el.onload = r; el.onerror = x; });
      const base = new URL('ocr/', location.href).href, w = await Tesseract.createWorker('por', 1, {workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true, workerBlobURL: false});
      console.log(`TESTE info leitor carregado em ${Math.round((Date.now() - t0) / 1000)} s`);
      const c = document.createElement('canvas'); c.width = 600; c.height = 120; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 120); x.fillStyle = '#000'; x.font = '48px Helvetica'; x.fillText('Carboidratos 28 g', 20, 80);
      const t = (await w.recognize(c)).data.text.trim(); await w.terminate(); return /28/.test(t) && `${t} (${Math.round((Date.now() - t0) / 1000)} s)`;
    });
  }
  // o resto depende de alguém tocar em permitir (teste/Toques): avisa quando acontecer
  const visto = {};
  for (let i = 0; i < 3600; i++) { // meia hora: a máquina do GitHub às vezes demora a começar os toques
    const c = JSON.parse(localStorage.getItem('shape-celular') || '{}'), s = JSON.parse(localStorage.getItem(CHAVE) || '{}'), x = (s.days || {})[hoje] || {};
    const marca = (nome, ok, extra) => { if (ok && !visto[nome]) { visto[nome] = 1; diz(nome, true, extra); } };
    if (c.lemb) { const n = (await N.lembretesMarcados()).length; marca('lembretes marcados', n > 0, n + ''); }
    const env = (c.env || {})[hoje] || {}, jenv = JSON.stringify(env); if (jenv !== visto.env) { visto.env = jenv; console.log('TESTE info enviado ao Saúde ' + jenv); }
    marca('saude recebeu', Object.keys(env).length >= 6, jenv);
    marca('peso veio do saude', x.w_saude != null, x.w_saude + ' kg, gordura ' + x.bf_saude + '%');
    marca('treino veio do saude', (x.cardio || []).length > 0, JSON.stringify(x.cardio));
    await dorme(500);
  }
})();
