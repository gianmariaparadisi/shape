// animações e interações do site. Não guarda nem envia nada.
(() => {
  const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
  const calmo = matchMedia('(prefers-reduced-motion: reduce)'), raiz = document.documentElement;
  const fmt = n => Math.round(n).toLocaleString('pt-BR');
  raiz.classList.add('js');

  // aparece ao rolar; o que está fora da tela fica parado
  const ver = new IntersectionObserver(l => l.forEach(e => {
    e.target.classList.toggle('fora', !e.isIntersecting);
    if (e.isIntersecting && e.intersectionRatio >= .2) { e.target.classList.add('visto'); e.target.dispatchEvent(new Event('visto')); }
  }), {threshold: [0, .2]});
  $$('.capa, .cartao, .feira, .fatos').forEach(e => ver.observe(e));

  // número que sobe
  const conta = (el, ate, de = 0, ms = 900) => {
    cancelAnimationFrame(el._r); el._v = ate;
    if (calmo.matches) { el.textContent = fmt(ate) + (el.dataset.u || ''); return; }
    const t0 = performance.now(), f = t => {
      const x = Math.min(1, (t - t0) / ms), y = 1 - (1 - x) ** 3;
      el.textContent = fmt(de + (ate - de) * y) + (el.dataset.u || '');
      if (x < 1) el._r = requestAnimationFrame(f);
    };
    el._r = requestAnimationFrame(f);
  };

  // capa: folhas acompanham o ponteiro e a fruta escolhida muda a cor
  const capa = $('.capa');
  if (matchMedia('(hover: hover)').matches) capa.addEventListener('pointermove', e => {
    if (calmo.matches) return;
    const r = capa.getBoundingClientRect();
    capa.style.setProperty('--mx', ((e.clientX - r.left) / r.width - .5).toFixed(3));
    capa.style.setProperty('--my', ((e.clientY - r.top) / r.height - .5).toFixed(3));
  });
  const frutas = $('.frutas');
  if (frutas) {
    frutas.hidden = false;
    $$('.aneis b[data-n]').forEach(b => conta(b, +b.dataset.n, 0, 1500));
    let vez = 0;
    frutas.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      const f = b.dataset.fruta, n = ++vez, i = new Image();
      $$('button', frutas).forEach(x => x.setAttribute('aria-pressed', x === b));
      i.src = `/tela-hoje-${f}.webp`;
      await i.decode().catch(() => {});
      if (n !== vez) return;
      $('#tela').src = i.src;
      capa.dataset.fruta = f;
      $('meta[name=theme-color]').content = getComputedStyle(capa).getPropertyValue('--f').trim();
    });
  }

  // trocar o arroz
  const tr = $('.troca');
  if (tr) {
    const L = [['a-arroz', 'Arroz branco', '120 g · 154 kcal'], ['a-batata', 'Batata-doce', '160 g · 123 kcal'], ['a-macarrao', 'Macarrão', '120 g · 190 kcal']];
    let i = 0, t;
    const passa = () => {
      i = (i + 1) % L.length;
      const im = $('img', tr);
      im.src = `/arte/${L[i][0]}.webp`; $('b', tr).textContent = L[i][1]; $('i', tr).textContent = L[i][2];
      if (!calmo.matches) im.animate([{transform: 'scale(.3) rotate(-40deg)', opacity: 0}, {transform: 'scale(1.18) rotate(6deg)', opacity: 1, offset: .6}, {transform: 'none'}], {duration: 480, easing: 'ease-out'});
    };
    tr.hidden = false;
    tr.addEventListener('click', () => { clearTimeout(t); passa(); });
    tr.closest('.cartao').addEventListener('visto', () => { if (!calmo.matches) t = setTimeout(passa, 1800); }, {once: true});
  }

  // compensar em outros dias: as bandeirinhas são a meta de cada dia
  const ps = $('#passou');
  if (ps) {
    const META = 2008, MAX = 306, bd = $$('.bd');
    const pinta = () => {
      let falta = +ps.value, n = 0;
      $('#quanto').textContent = fmt(falta) + ' kcal';
      bd.forEach((b, i) => {
        const tira = i ? Math.min(MAX, falta) : 0, k = i ? META - tira : META + falta;
        if (i) { falta -= tira; if (tira) n = i; }
        b.style.setProperty('--h', (k / META).toFixed(3));
        b.classList.toggle('muda', !!tira);
        $('span', b).textContent = fmt(k);
      });
      ps.style.setProperty('--p', ps.value / ps.max * 100 + '%');
      $('#volta').textContent = !n ? 'Dia na meta. Amanhã segue igual.' : n === 1 ? 'Em 1 dia, a meta volta ao normal.' : `Em ${n} dias, a meta volta ao normal.`;
    };
    ps.addEventListener('input', pinta); pinta();
  }

  // montar o prato
  const prato = $('#prato');
  if (prato) {
    const META = 600, CABE = 7, no = new Map(), bts = $$('.feira li button'), anel = $('.conta .v');
    ['tp', 'tc', 'tg'].forEach(i => { $('#' + i).dataset.u = ' g'; });
    let mexeu = false;
    const lugar = () => {
      const L = [...no.values()], n = L.length, meio = n > 5 || n === 1, roda = n - (meio ? 1 : 0), t = [0, 52, 40, 37, 34, 31, 29, 27][n], raio = n < 4 ? 20 : 25;
      L.forEach((im, i) => {
        const c = meio && i === 0, a = ((i - (meio ? 1 : 0)) / roda) * Math.PI * 2 - Math.PI / 2 - (n === 2 ? Math.PI / 2 : 0);
        im.style.width = t + '%';
        im.style.left = 50 + (c ? 0 : Math.cos(a) * raio) - t / 2 + '%';
        im.style.top = 50 + (c ? 0 : Math.sin(a) * raio) - t / 2 + '%';
      });
    };
    const soma = extra => {
      const s = [0, 0, 0, 0];
      no.forEach((_, b) => { const [g, ...v] = b.dataset.v.split(',').map(Number); v.forEach((x, i) => { s[i] += x * g / 100; }); });
      [$('#kcal'), $('#tp'), $('#tc'), $('#tg')].forEach((el, i) => conta(el, s[i], el._v || 0, 500));
      const p = s[0] / META;
      anel.style.strokeDasharray = `${Math.min(100, p * 100)} 200`;
      $('#recado').textContent = extra || (!no.size ? 'Prato vazio. Por onde você começa?' : p < .85 ? `Ainda cabe mais num almoço de ${META} kcal.` : p <= 1.12 ? `Fechou um almoço de ${META} kcal.` : 'Passou um pouco? O jantar ajusta.');
    };
    const poe = b => {
      if (no.has(b)) {
        const im = no.get(b); no.delete(b); b.setAttribute('aria-pressed', false);
        if (calmo.matches) im.remove(); else im.animate([{transform: 'none', opacity: 1}, {transform: 'scale(.2) rotate(30deg)', opacity: 0}], {duration: 220, easing: 'ease-in', fill: 'forwards'}).onfinish = () => im.remove();
        lugar(); return soma();
      }
      if (no.size >= CABE) return soma('Prato cheio. Tire um para pôr outro.');
      const de = $('img', b), im = de.cloneNode(); im.className = 'no'; prato.append(im);
      no.set(b, im); b.setAttribute('aria-pressed', true); lugar(); soma();
      if (calmo.matches) return;
      const a = de.getBoundingClientRect(), z = im.getBoundingClientRect(), dx = a.left + a.width / 2 - z.left - z.width / 2, dy = a.top + a.height / 2 - z.top - z.height / 2;
      im.animate([{transform: `translate(${dx}px, ${dy}px) scale(${a.width / z.width})`}, {transform: `translate(${dx * .4}px, ${dy * .4 - 70}px) scale(1.15) rotate(-10deg)`, offset: .55}, {transform: 'scale(1.1, .88)', offset: .86}, {transform: 'none'}], {duration: 620, easing: 'ease-in-out'});
    };
    bts.forEach(b => b.addEventListener('click', () => { mexeu = true; poe(b); }));
    soma();
    // começa com o prato da logo: arroz, feijão e ovo
    $('.feira').addEventListener('visto', () => [0, 1, 3].forEach((i, n) => setTimeout(() => { if (!mexeu) poe(bts[i]); }, calmo.matches ? 0 : 500 + n * 420)), {once: true});
  }
})();
