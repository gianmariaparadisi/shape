/* Shape Up: diário de dieta e treino — app de uma página, sem dependências.
   Os dados ficam no aparelho (localStorage) e na conta da pessoa (Firebase). Só se usa com conta: ver acctGate. */
(() => {
'use strict';

const STORE_KEY = 'diario-dieta-v1';
const DEFAULT_MEALS = [
  {id: 'cafe', name: '07:30 · Café da manhã'},
  {id: 'lanche1', name: '10:00 · Lanche da manhã'},
  {id: 'almoco', name: '12:30 · Almoço'},
  {id: 'lanche2', name: '16:00 · Lanche da tarde'},
  {id: 'jantar', name: '19:30 · Jantar'},
  {id: 'ceia', name: '22:00 · Ceia'},
];
const CARDIO_TYPES = ['Esteira (caminhada)', 'Corrida', 'Bicicleta', 'Elíptico', 'Escada', 'Natação', 'Remo', 'Pular corda', 'Caminhada na rua'];
const GYM_TYPES = ['Inferiores', 'Superiores', 'Legs', 'Pull', 'Push', 'Full body', 'Outro'];
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const r0 = n => Math.round(n);
const r1 = n => Math.round(n * 10) / 10;
const fmt1 = n => r1(n).toLocaleString('pt-BR', {maximumFractionDigits: 1});
const fmtL = ml => (ml / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 2});
const fmt0 = n => r0(n).toLocaleString('pt-BR');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const now = () => Date.now();
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '');
const dec = v => v == null ? '' : String(v).replace('.', ',');
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
const todayISO = () => iso(new Date());
const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
const prettyDate = s => {
  const d = parseISO(s);
  const diff = daysBetween(todayISO(), s);
  const base = `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (diff === 0) return `Hoje · ${base}`;
  if (diff === -1) return `Ontem · ${base}`;
  if (diff === 1) return `Amanhã · ${base}`;
  return Math.abs(diff) > 300 ? `${base} ${d.getFullYear()}` : base;
};
const fmtDM = s => { const d = parseISO(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const shortDate = s => { const d = parseISO(s); return `${d.getDate()}/${String(d.getMonth() + 1).padStart(2, '0')}`; };

/* ---------- estado ---------- */
function defaultState() {
  return {
    v: 1,
    foods: {},   // alimentos próprios ou editados (id -> alimento)
    days: {},    // 'AAAA-MM-DD' -> dia
    plan: {u: 0, meals: {}},  // id da refeição -> [itens], cada item com opções (1ª = principal)
    settings: {
      u: 0,
      ppk: 2,
      water: 3000,
      cardioMin: 30,
      cardioDays: 5,
      meals: DEFAULT_MEALS,
      split: {1: '', 2: '', 3: '', 4: '', 5: '', 6: '', 0: ''},
      splitStart: '',
      deloads: [],
    },
  };
}
// memórias de cálculo: declaradas antes de qualquer save() (na primeira abertura o app salva logo ao carregar)
// dentro do aplicativo de iPhone (pasta iphone/): notificações, app Saúde, login nativo e cópia dos dados em arquivo. No site é null
const NAT = window.ShapeNativo || null;
let saveN = 0;
let S, carryMemo = {}, fieldMemo = {}, parMemo = null, miMemo = {}, miDayMemo = {}, recMemo = {};
// volta do login do Google: o token vem depois do # no endereço
const gBack = (() => {
  if (!/[#&](id_token|error)=/.test(location.hash)) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  return {tok: h.get('id_token'), err: h.get('error'), st: h.get('state')};
})();
const APP_V = 204; // versão do app: muda junto com o CACHE do sw.js
// consentimento de saúde (ver renderConsent): fica aqui em cima porque save() já consulta na abertura
const CONSENT_V = 1;
function consentOk() { return ((S.settings.consent || {}).v || 0) >= CONSENT_V; }
let ageFix = false, wiped = false; // idade: corrigir a data; dados apagados (nada mais é salvo)
// primeira vez neste aparelho: tela de boas-vindas (começar do zero ou entrar na conta)
const FIRST_RUN = !localStorage.getItem(STORE_KEY);
try { S = JSON.parse(localStorage.getItem(STORE_KEY)) || defaultState(); } catch { S = defaultState(); }
S = Object.assign(defaultState(), S);
S.settings = Object.assign(defaultState().settings, S.settings);
// dados antigos, de antes das boas-vindas. Sem nenhum dia, a pessoa só saiu para entrar com o Google e ainda não começou
if (!FIRST_RUN && !S.settings.owner && Object.keys(S.days).length) S.settings.owner = 'eu';
// Gian 23/12 (cartões 3 e 6): a opção de gases saiu (o que saiu por ela pode voltar, com aviso) e a perda agressiva também
if (S.settings.fodmap) { delete S.settings.fodmap; S.settings.fodGone = 1; }
if (S.settings.gen && S.settings.gen.goal === 'r-1.2') S.settings.gen.goal = 'r-0.7';

function save() {
  carryMemo = {}; fieldMemo = {}; parMemo = null; miMemo = {}; miDayMemo = {}; recMemo = {};
  if (S.demo || wiped) return; saveN++; // treino com dados de mentira: nada vai para o aparelho nem para a nuvem
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); }
  catch (e) { toast('Não consegui salvar no aparelho. Libere espaço e tente de novo'); }
  donoDirty(); cloudSoon(); acctSoon(); natSoon();
}

const BASE = {};
for (const f of window.BASE_FOODS) {
  const id = 'b:' + slug(f.n);
  BASE[id] = {id, n: f.n, k: f.k, p: f.p, c: f.c, g: f.g, u: f.u || null, un: f.un || '', base: true};
}
// Lanches e cheat meals (valores por porção → por 100 g), agrupados por família
for (const f of (window.SNACK_FOODS || [])) {
  const id = 'b:' + slug(f.n), m = 100 / f.u, r = v => Math.round(v * m * 10) / 10;
  if (!BASE[id]) BASE[id] = {id, n: f.n, k: r(f.k), p: r(f.p), c: r(f.c), g: r(f.g), u: f.u, un: f.un, base: true, fam: f.fam, lan: true};
}
// IBGE (POF 2008-2009): preparações (cozido, frito, molho…) agrupadas por alimento
for (const [n, fam, k, p, c, g, ms] of (window.IBGE_FOODS || [])) {
  const id = 'b:' + slug(n);
  if (!BASE[id]) BASE[id] = {id, n, k, p, c, g, u: null, un: '', base: true, ibge: true, ms: ms || '', fam: fam || undefined};
}
// TACO completa: entra na busca sem sobrescrever os alimentos do plano
for (const [n, grp, k, p, c, g] of (window.TACO_FOODS || [])) {
  const id = 'b:' + slug(n);
  if (!BASE[id]) BASE[id] = {id, n, k, p, c, g, u: null, un: '', base: true, taco: true, grp};
}
for (const [k, n] of Object.entries(window.REC_NOME || {})) if (BASE['b:' + k]) BASE['b:' + k].n = n;
// Alimentos do mercado, sem marca (mercado.js). ind: industrializado, o nome não diz tudo o que leva
for (const [n, k, p, c, g, u, un, pr, ind, hide, mp] of (window.MERC || [])) {
  const id = 'b:' + slug(n);
  if (!BASE[id]) BASE[id] = {id, n, k, p, c, g, u: u || null, un: un || '', base: true, mer: true, ...(pr ? {pr} : {}), ...(ind ? {ind: 1} : {}), ...(hide ? {hide: true} : {}), ...(mp ? {mp: 'b:' + mp} : {})};
}
// nada de marca na tela (Gian 01/01): o item muda de nome, ou sai da busca quando já existe o mesmo sem marca (to = qual).
// O id fica, então plano, diário e receitas de quem já usa seguem iguais
for (const [k, v] of Object.entries(window.SEM_MARCA || {})) if (BASE['b:' + k] && v[0] !== '=') BASE['b:' + k].n = v;
for (const [k, v] of Object.entries(window.SEM_MARCA || {})) { const f = BASE['b:' + k], t = v[0] === '=' && BASE['b:' + v.slice(1)]; if (f && t) Object.assign(f, {n: t.n, hide: true, to: t.id}); }
for (const f of Object.values(BASE)) if (f.fam === "McDonald's") f.fam = 'Hambúrguer';
for (const [k, v] of Object.entries(window.SEM_VALOR || {})) { const f = BASE['b:' + k], t = BASE['b:' + v]; if (f && t) Object.assign(f, {k: t.k, p: t.p, c: t.c, g: t.g, hide: true, to: t.id}); else if (f) f.hide = true; }
// uma linha por alimento (Gian 01/01): nome do dia a dia, o repetido entre as tabelas vale como um só (grupos.js)
for (const [k, n] of Object.entries(window.NOMES || {})) if (BASE['b:' + k]) BASE['b:' + k].n = n;
for (const [k, v] of Object.entries(window.IGUAIS || {})) { const f = BASE['b:' + k], t = BASE['b:' + v]; if (!f || !t) continue; Object.assign(f, {n: t.n, hide: true, to: t.id}); const M = (window.MICRO || {f: {}}).f; if (!M[t.id] && M[f.id]) t.mp ||= f.id; } // vitaminas de um valem para o outro
for (const k of [...(window.FORA || []), ...(window.REC_FORA || [])]) if (BASE['b:' + k]) BASE['b:' + k].hide = true;
for (const [k, [t, kc, p, c, g, u, tg]] of Object.entries(window.MERC_OLD || {})) { const b = BASE['b:' + t], id = 'o:' + k; if (b) BASE[id] = {id, n: b.n, k: kc, p, c, g, u: u || null, un: u ? 'porção' : '', base: true, hide: true, to: b.id, ...(tg ? {tg} : {})}; }
for (const f of Object.values(BASE)) while (f.to && BASE[f.to].to) f.to = BASE[f.to].to;
for (const [k, v] of Object.entries(window.OUTRO_NOME || {})) if (BASE['b:' + k]) BASE['b:' + k].al = v.split(';');
for (const [k, n, kc, p, c, g] of (window.REC_ING || [])) BASE['b:' + k] = {id: 'b:' + k, n, k: kc, p, c, g, u: null, un: '', base: true, hide: true};
const food = id => (S.foods[id] && !S.foods[id].del ? S.foods[id] : null) || BASE[id] || (id && String(id).startsWith('x:') ? recVirt(id) : null);
/* ---------- receitas (Gian 29 e 30/12) ----------
   "Uma receita nada mais é do que um conjunto de ingredientes", em proporção de peso. f.ing = [[id, g em uma porção]];
   tudo sai da soma deles: kcal, macros, micros, preço, o que não come, lista de compras. As nossas estão em receitas.js (r:nome).
   Mudou um ingrediente, a composição nova vai dentro do próprio id (x:nome~receita~rendimento~id=g~...): nada a mais para
   guardar, e plano, diário, compras e sugestões seguem lendo food(id) como o de qualquer alimento. Favorita = settings.fav */
function recMake(o) { // {id, n, ing, y, un, ...}: soma por 100 g do prato pronto
  const t = {k: 0, p: 0, c: 0, g: 0}; let s = 0;
  for (const [id, g] of o.ing) { const f = food(id); s += g; if (f) for (const m of ['k', 'p', 'c', 'g']) t[m] += f[m] * g / 100; }
  const u = s * o.y || 1;
  return {...o, u: r1(u), un: o.un || 'porção', base: true, ...Object.fromEntries(Object.entries(t).map(([m, v]) => [m, r1(v / u * 100)]))};
}
for (const r of (window.RECEITAS || [])) { const id = 'r:' + slug(r.n); BASE[id] = recMake({id, rb: id, n: r.n, ing: r.i, y: r.y, un: r.un, x: r.x, h: r.h, m: r.m, rgrp: r.grp, v: r.v}); }
for (const [k, v] of Object.entries(window.OUTRO_NOME2 || {})) { const f = BASE[/^r:/.test(k) ? k : 'b:' + k]; if (f) f.al = [...(f.al || []), ...v.split(';')]; }
// grupos da busca: gr = nome, gi = ordem dentro dele; GMAIN = o alimento que aparece na linha do grupo
const GMAIN = {};
for (const [n, m, ids] of window.GRUPOS || []) {
  const l = [m, ...ids.split(' ')].filter(Boolean).map(x => BASE[/^r:/.test(x) ? x : 'b:' + x]).filter(Boolean);
  l.forEach((f, i) => { f.gr = n; f.gi = i; }); if (!m || !l.length) continue;
  GMAIN[n] = l[0].id; if (l[0].al) for (const f of l.slice(1)) f.ag = l[0].al.join(' '); // "aipim" abre todos os tipos de mandioca
  if (!norm(l[0].n).includes(norm(n))) l[0].al = [...(l[0].al || []), norm(n)]; // "carne moída" acha o patinho moído
}
for (const f of Object.values(BASE)) if (f.to && BASE[f.to].gr) f.gr = BASE[f.to].gr;
/* variações de uma receita (Gian 02/01/2027: "taco de frango é super comum"; "taco de avestruz pode, mas não nas nossas opções").
   RFAM[nome] = ids, a principal primeiro. Cada variação é uma receita r: normal; a busca mostra uma linha só e a folha tem os botões
   para trocar. "Outro" põe qualquer alimento no lugar do recheio. f.v = {f: nome, w: o que se escolhe, p: 'Taco de *', l: rótulo, s: ids do recheio} */
const RFAM = {};
for (const f of Object.values(BASE)) if (f.v) (RFAM[f.v.f] ||= []).push(f.id);
const nomesVis = new Set(Object.values(BASE).filter(f => !f.hide && !f.ing).map(f => norm(f.n)));
for (const L of Object.values(RFAM)) {
  L.sort((a, b) => BASE[a].v.o - BASE[b].v.o);
  for (const id of L) { const f = BASE[id], n = /^Hamb/.test(f.n) ? norm(f.n) : norm(f.n).replace(/ caseir[oa]\b/, ''), A = [n, n.replace(/ com /, ' de '), n.replace(/ de /, ' com ')].filter((x, i, a) => x !== norm(f.n) && !nomesVis.has(x) && a.indexOf(x) === i); f.al = [...(f.al || []), ...A]; } // "tapioca de frango" e "tapioca com frango"
}
for (const L of Object.values(RFAM)) for (const id of L) { delete BASE[id].gr; delete BASE[id].gi; } // a linha delas é a da receita, nunca escondida no "+ 3 tipos" de um prato pronto
const recId = o => `x:${encodeURIComponent(o.n.replace(/~/g, ''))}~${(o.rb || '').slice(2)}~${o.y}~${o.ing.map(([id, g]) => id + '=' + r1(g)).join('~')}`;
function recVirt(id) {
  if (id in recMemo) return recMemo[id];
  let f = null;
  try {
    const [n, rb, y, ...L] = id.slice(2).split('~'), b = rb && BASE['r:' + rb], ing = L.map(x => { const i = x.lastIndexOf('='); return [x.slice(0, i), +x.slice(i + 1)]; }).filter(x => x[0] && x[1] > 0 && !/^[xr]:/.test(x[0]));
    if (ing.length) f = recMake({id, rb: b ? b.id : '', n: decodeURIComponent(n), ing, y: +y || 1, un: b ? b.un : 'porção', x: b ? b.x : [], h: b ? b.h : ''});
  } catch { /* id estragado: como alimento que não existe */ }
  return (recMemo[id] = f);
}
// a mesma composição da receita nossa volta a ser ela
const recSame = o => { const b = o.rb && BASE[o.rb]; return !!b && b.n === o.n && b.ing.length === o.ing.length && b.ing.every(([id, g]) => o.ing.some(x => x[0] === id && Math.abs(x[1] - g) < 0.06)); };
const recIdOf = o => recSame(o) ? o.rb : recId(o);
// os ingredientes que há em q gramas do prato: [[alimento, g]]. Alimento comum devolve ele mesmo
const partsOf = (f, q) => { if (!f || !f.ing) return f ? [[f, q]] : []; const s = f.ing.reduce((a, x) => a + x[1], 0) * f.y || 1; return f.ing.map(([id, g]) => [food(id), g * q / s]).filter(x => x[0]); };
const favs = () => (S.settings.fav || []).filter(id => food(id));
/* ---------- micronutrientes (Gian 23/12) ----------
   Por 100 g (micro.js: IBGE POF 2008-09, sódio sem o sal de adição, e USDA SR28). Produto de marca ou meu sem dados usa
   os do comum de que é um tipo (estimativa); o que vier do rótulo ou do Open Food Facts (f.mi) vale por cima. */
const MI = window.MICRO || {keys: [], f: {}}, MK = MI.keys;
// nome, unidade, janela em dias para a média (as vitaminas que o corpo guarda olham mais longe)
const MINFO = {fib: ['Fibras', 'g', 3], ca: ['Cálcio', 'mg', 7], fe: ['Ferro', 'mg', 7], mg: ['Magnésio', 'mg', 7], po: ['Potássio', 'mg', 5], zn: ['Zinco', 'mg', 7],
  va: ['Vitamina A', 'µg', 14], vc: ['Vitamina C', 'mg', 5], b12: ['Vitamina B12', 'µg', 14], fol: ['Folato', 'µg', 7], vd: ['Vitamina D', 'µg', 14], na: ['Sódio', 'mg', 3]};
const MORD = ['fib', 'ca', 'fe', 'mg', 'po', 'zn', 'va', 'vc', 'b12', 'fol', 'vd', 'na'];
function microOf(f) {
  if (!f || !f.id) return null;
  if (f.id in miMemo) return miMemo[f.id];
  if (f.to && !MI.f[f.id] && BASE[f.to]) { const t = microOf(BASE[f.to]); return (miMemo[f.id] = t && {...t, est: 1}); } // produto que virou alimento comum
  const arr = id => { const a = MI.f[id]; return a ? Object.fromEntries(MK.map((k, i) => [k, a[i]])) : null; };
  if (f.ing) { // receita: soma dos ingredientes; sem dado para boa parte das kcal, fica sem dado
    const m = microSum(partsOf(f, 100).map(([x, q]) => ({f: x, q})));
    return (miMemo[f.id] = Object.fromEntries(MK.map(k => [k, m.cov[k] >= 0.6 ? m.v[k] : null])));
  }
  let r = arr(f.id);
  if (!r) { const pid = f.mp || (f.pai && BASE[f.pai]) ? f.mp || f.pai : /^[omc]:/.test(f.id) ? parIndex().of[f.id] : null; const pm = pid && arr(pid); if (pm) r = {...pm, est: 1}; }
  if (f.mi) r = {...(r || {}), ...f.mi};
  return (miMemo[f.id] = r);
}
// metas do dia (IOM/NASEM por sexo e idade; sódio é limite: OMS 2.000 mg, 1.500 com "pouco sal"; o sódio dos alimentos
// não conta o sal de cozinha, que cada um põe de um jeito)
function microGoals() {
  const g = S.settings.gen || {}, w = g.sex === 'f', a = ageOf(g) || 30, teen = a < 19;
  return {fib: w ? (a > 50 ? 21 : 25) : (a > 50 ? 30 : 38), ca: teen ? 1300 : a > 70 || (w && a > 50) ? 1200 : 1000, fe: teen ? (w ? 15 : 11) : w && a <= 50 ? 18 : 8,
    mg: teen ? (w ? 360 : 410) : w ? (a <= 30 ? 310 : 320) : (a <= 30 ? 400 : 420), po: teen ? (w ? 2300 : 3000) : w ? 2600 : 3400, zn: teen ? (w ? 9 : 11) : w ? 8 : 11,
    va: w ? 700 : 900, vc: teen ? (w ? 65 : 75) : w ? 75 : 90, b12: 2.4, fol: 400, vd: a > 70 ? 20 : 15, na: restrOn().includes('sal') ? 1500 : 2000};
}
// soma de uma lista [{f, q, k}]; cobertura = parte das kcal que vem de alimentos com o dado
function microSum(list) {
  const v = Object.fromEntries(MK.map(k => [k, 0])), kc = {...v}; let K = 0;
  for (const {f, q, k} of list) {
    const kk = k ?? (f ? f.k * q / 100 : 0); K += kk;
    const mi = microOf(f); if (!mi) continue;
    for (const key of MK) if (mi[key] != null) { v[key] += mi[key] * q / 100; kc[key] += kk; }
  }
  return {v, cov: Object.fromEntries(MK.map(key => [key, K ? kc[key] / K : 0])), K, est: list.some(x => (microOf(x.f) || {}).est)};
}
// suplementos marcados no dia: "Vitamina D 2000 UI", "B12 1000 mcg", "Ferro 14 mg". Sem dose, conta como a meta do dia
const SUPP_RX = [['vd', /vitamina d|vit\.? ?d\b|\bd3\b|colecalciferol/], ['b12', /b ?12|cobalamina/], ['fe', /ferro|ferros/], ['ca', /calcio/], ['mg', /magnesio/], ['zn', /zinco/],
  ['vc', /vitamina c|vit\.? ?c\b|ascorbico/], ['fol', /folato|acido folico|metilfolato|\bb9\b/], ['va', /vitamina a\b|vit\.? ?a\b|retinol/], ['po', /potassio/], ['fib', /psyllium|psilium|fibra/]];
function suppDose(name) {
  const n = norm(name), out = {}, G = microGoals();
  if (/polivitamin|multivitamin|centrum|complexo vitaminico/.test(n)) { for (const k of ['va', 'vc', 'vd', 'b12', 'fol', 'zn', 'fe']) out[k] = G[k]; out.ca = G.ca * 0.15; out.mg = G.mg * 0.15; return out; }
  const hits = SUPP_RX.filter(([, rx]) => rx.test(n)).map(([k]) => k), m = /(\d+(?:[.,]\d+)?)\s*(ui|iu|mcg|µg|ug|mg|g)\b/.exec(n);
  if (hits.length === 1 && m) {
    const k = hits[0], x = +m[1].replace(',', '.'), u = m[2], un = MINFO[k][1], f = {g: 1, mg: 1e-3, µg: 1e-6}, uu = u === 'mcg' || u === 'ug' ? 'µg' : u;
    const v = u === 'ui' || u === 'iu' ? (k === 'vd' ? x / 40 : k === 'va' ? x * 0.3 : null) : x * f[uu] / f[un];
    if (v != null) out[k] = v; return out;
  }
  for (const k of hits) out[k] = G[k];
  return out;
}
function suppMicro(d) { const out = {}; for (const n of supps()) if ((d.supp || {})[n]) for (const [k, x] of Object.entries(suppDose(n))) out[k] = (out[k] || 0) + x; return out; }
// o que foi comido no dia (sugestões aceitas e itens cinza não contam) + suplementos marcados
function dayMicro(date) {
  if (miDayMemo[date]) return miDayMemo[date];
  const d = S.days[date] || {}, list = [];
  for (const arr of Object.values(d.meals || {})) for (const e of arr) list.push({f: food(e.f), q: e.q || 0, k: (e.k || 0) * (e.q || 0) / 100});
  const r = microSum(list); r.supp = suppMicro(d);
  for (const [k, x] of Object.entries(r.supp)) r.v[k] += x;
  return (miDayMemo[date] = r);
}
// planejado do dia = comido + o que falta comer (toEat) + suplementos da lista ainda não marcados. Dia que já acabou: só o comido
function plannedMicro(date) {
  const r = dayMicro(date), p = microSum(toEat(date)), K = r.K + p.K, d = S.days[date] || {}, supp = {...r.supp};
  const v = Object.fromEntries(MK.map(k => [k, r.v[k] + p.v[k]]));
  if (date >= todayISO() && mod('supps')) for (const n of supps()) if (!(d.supp || {})[n]) for (const [k, x] of Object.entries(suppDose(n))) { v[k] += x; supp[k] = (supp[k] || 0) + x; }
  return {v, supp, K, cov: Object.fromEntries(MK.map(k => [k, K ? (r.cov[k] * r.K + p.cov[k] * p.K) / K : 0]))};
}
// média nos N dias antes de date (só dias que já acabaram, com comida e com dado para 60% das kcal)
function microAvg(date, k, N = MINFO[k][2]) {
  const t = todayISO(); let sum = 0, n = 0;
  for (let i = 1; i <= N; i++) { const d = addDays(date, -i); if (d >= t) continue; const x = S.days[d]; if (!x || !dayHasFood(x)) continue; const r = dayMicro(d); if (r.cov[k] < 0.6 && !(r.supp[k] > 0)) continue; sum += r.v[k]; n++; }
  return {avg: n ? sum / n : null, n, N};
}
const planMicro = P => microSum(pmeals(P).flatMap(m => (P.meals[m.id] || []).map(it => ({f: food(it.opts[0]?.f), q: it.opts[0]?.q || 0})).filter(x => x.f)));
// nota de nutrição de uma porção: quanto cobre das metas (cada uma até 100%; fibra em dobro), sódio acima de 25% do limite pesa contra
function nutScore(f, q) {
  const mi = microOf(f); if (!mi) return 0; const G = microGoals(); let sc = 0;
  for (const k of MORD) if (k !== 'na' && mi[k] != null) sc += Math.min(1, mi[k] * q / 100 / G[k]) * (k === 'fib' ? 2 : 1);
  return sc - Math.max(0, (mi.na || 0) * q / 100 / G.na - 0.25);
}
const fmtMi = v => v >= 10 ? fmt0(v) : fmt1(v);

// "tipo de" (Gian 22/12): produto de marca (de outro usuário ou meu) fica junto do alimento comum na busca:
// "Queijo cottage" abre e mostra "Comum", "Light", "Tradicional"..., em vez de parecerem
// alimentos diferentes. Quem cria escolhe o comum (campo pai); os outros ligam pelo começo do nome.
const normW = s => norm(String(s || '')).replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim();
const PAR_NO = /liofiliz|desidrat|chips|conserva|pelad|cubos|molho|crocante|goiabada|margarina|extrato|polpa|suco|geleia/;
const isGeneric = f => !!f && String(f.id).startsWith('b:') && !f.hide && !f.fam && !f.taco && !f.ibge;
function parIndex() {
  if (parMemo) return parMemo;
  const gen = Object.values(BASE).filter(isGeneric).map(f => ({id: f.id, k: normW(f.n)})).sort((a, b) => b.k.length - a.k.length);
  const of = {}, kids = {};
  for (const f of allFoods()) {
    if (!/^[omc]:/.test(f.id)) continue;
    let pid = f.pai && BASE[f.pai] ? f.pai : null;
    if (!pid) { const k = normW(f.n); if (!PAR_NO.test(k)) { const g = gen.find(x => k.startsWith(x.k + ' ')); if (g) pid = g.id; } }
    if (pid) { of[f.id] = pid; kids[pid] = (kids[pid] || 0) + 1; }
  }
  return (parMemo = {of, kids});
}
// nome do grupo na busca (grupos.js) ou o alimento comum de que este é um tipo
function famOf(f) {
  const b = BASE[f.id] || f; if (b.gr) return b.gr;
  const P = parIndex(), pid = P.of[f.id];
  if (pid && food(pid)) return BASE[pid]?.gr || food(pid).n;
  return P.kids[f.id] ? f.n : null;
}
const famRank = (f, fm) => f.id === GMAIN[fm] || (!GMAIN[fm] && normW(f.n) === normW(fm)) ? -1 : BASE[f.id]?.gi ?? 999;
const famSort = (l, fm) => l.sort((a, b) => famRank(a, fm) - famRank(b, fm) || a.n.localeCompare(b.n, 'pt-BR'));
// as variações da mesma receita viram uma linha: "Taco: carne, frango, camarão e mais 6". Só uma bateu com a busca: fica o nome dela
function recFold(list) {
  const by = {}; for (const f of list) if (f.v && BASE[f.id] === f) (by[f.v.f] ||= []).push(f);
  const done = {};
  return list.flatMap(f => {
    const l = f.v && BASE[f.id] === f && by[f.v.f]; if (!l || l.length < 2) return [f];
    if (done[f.v.f]) return []; done[f.v.f] = 1;
    l.sort((a, b) => RFAM[f.v.f].indexOf(a.id) - RFAM[f.v.f].indexOf(b.id));
    const ok = l.filter(x => !avoided(x.id)), me = ok.length ? ok : l.filter(recMeu), L = me.length ? me : l;
    return [{...L[0], n: f.v.f, vs: L.slice(0, 3).map(x => x.v.l).join(', ') + (L.length > 3 ? ` e mais ${L.length - 3}` : '')}];
  });
}
const recMeu = f => !f.v.s.some(avoided); // o recheio a pessoa come; o resto dá para trocar
const vsHtml = f => f.vs ? `<small class="rv-s">${esc(f.vs)}</small>` : '';
// lista da busca com uma linha por alimento: a linha é o mais comum dele, e "+ 6 tipos" abre os outros logo abaixo.
// Sem um mais comum (sucos, bolos), a linha é só o nome do grupo. row(f, é variação, botão)
function famFold(list, max, row) {
  if (!sheetCtx || !sheetCtx.sub) list = recFold(list);
  const out = [], by = {}; for (const f of list) { const fm = famOf(f); if (fm) (by[fm] ||= []).push(f); }
  const done = {};
  for (const f of list) {
    if (out.length >= max) break;
    const fm = famOf(f); if (!fm) { out.push(row(f)); continue; }
    if (done[fm]) continue; done[fm] = 1;
    const vs = famSort(by[fm], fm), open = famOpen[fm], head = famRank(vs[0], fm) === -1;
    if (vs.length < 2 || (vs.length < 3 && !head)) { out.push(...vs.map(v => row(v))); continue; }
    if (head) out.push(row(vs[0], false, `<button class="fam-n" data-action="fam-toggle" data-fam="${esc(fm)}" aria-expanded="${!!open}">+ ${vs.length - 1} ${vs.length > 2 ? 'tipos' : 'tipo'}<span class="seta${open ? ' on' : ''}"></span></button>`));
    else out.push(`<li data-action="fam-toggle" data-fam="${esc(fm)}" class="fam">${foodArt({n: fm})}<span class="nm"><b>${esc(fm)}</b> <span class="muted small">${vs.length} tipos</span></span><span class="mac seta${open ? ' on' : ''}"></span></li>`);
    if (open) out.push(...vs.slice(head ? 1 : 0).map(v => row(v, true)));
  }
  return out;
}
// o que vem depois do nome do comum ("Queijo cottage light da marca" → "light da marca")
const parDetail = (n, pn) => { const a = normW(n), b = normW(pn); if (!a.startsWith(b)) return n; const w = b.split(' ').length; return String(n).trim().split(/\s+/).slice(w).join(' '); };

/* ---------- assinatura (Gian 02/01/2027) ----------
   Ajustes › Dados tem a chave, ligada de início e sem cobrança: serve para ele testar como o app fica sem assinatura.
   O que é pago pergunta a premium() e, sem ela, aparece esmaecido (premWrap) com o botão que abre os benefícios.
   Nada é apagado: ligou de novo, volta como estava. No dia de mentira tudo funciona. */
const premium = () => !!demo || S.settings.premium !== false;
const premBtn = (k, x = '') => `<button class="prem-b" data-action="premium" data-k="${k}" data-x="${esc(x)}">${icon('cadeado')}Recurso premium</button>`;
const premWrap = (k, html, x) => premium() ? html : `<div class="prem"><div class="prem-in" inert aria-hidden="true">${html}</div>${premBtn(k, x)}</div>`;
const FREE_SUBS = 3, FREE_SHOP = 3, FREE_DAYS = 3, FREE_CARD = 3; // no Light (sem assinatura): trocas por alimento, dias da lista de compras, dias adiante para editar e variações do cardápio por semana
const shopMax = () => premium() ? 60 : pqTem('lista') ? 7 : FREE_SHOP;
// dia futuro fechado (Gian 02/01: "no máximo 3 dias. Mais do que isso você não pode editar. E ele avisa"): hoje e os 3
// seguintes se editam; do quarto em diante a pessoa vê, e o que já estava planejado continua guardado
const dayShut = date => !premium() && date > addDays(todayISO(), FREE_DAYS) && !pqTem('dia', date);
const shutCard = date => `<section class="card prem-dia"><div>No Light, dá para editar hoje e os próximos ${FREE_DAYS} dias.</div>${premBtn('dias', date)}</section>`;
const PREM_L = [
  ['sug', 'Sugestões do dia', 'Aceite com um toque o que falta para bater a meta.'],
  ['cardapio', 'Variações do cardápio', `Use quantas quiser, não só ${FREE_CARD} por semana, e veja outras opções de cada refeição.`],
  ['troca', 'Todas as trocas', 'Cada alimento com todas as opções parecidas, sem precisar buscar.'],
  ['dias', 'Planejar mais longe', `Edite qualquer dia futuro, não só os próximos ${FREE_DAYS}.`],
  ['preco', 'Preços', 'Quanto custa cada porção, refeição e troca, e o gasto do mês.'],
  ['proj', 'Projeções', 'Para onde vão o peso e a gordura nas próximas semanas.'],
  ['lista', 'Compras da semana', `Lista para mais de ${FREE_SHOP} dias, com trocas, e quanto cozinhar.`],
];
function premSheet(k, x = '') {
  // o que a pessoa tocou vem primeiro
  const L = [...PREM_L].sort((a, b) => (b[0] === k) - (a[0] === k));
  openSheet(`${pqOferta(k, x)}<h2>Shape Up Premium</h2><ul class="prem-l">${L.map(([, t, d]) => `<li><b>${t}</b><span class="small muted">${d}</span></li>`).join('')}</ul>
    <div class="small muted">A assinatura ainda não está à venda. Para testar, ligue e desligue em Ajustes › Dados.</div>
    <div class="row" style="margin-top:14px"><button class="btn" data-action="close-sheet">Fechar</button><div class="spacer"></div><button class="btn primary" data-action="premium-on">Ligar para testar</button></div>`);
}
function premSet(on) { S.settings.premium = on; S.settings.u = now(); compMemo = {}; save(); render(); toast(on ? 'Assinatura ligada' : 'Assinatura desligada: o app está no Light'); }

/* ---------- preços (opcional, Gian 22/12) ----------
   Preço de partida "como se fosse em SP" (sites de mercados, precos.js) e/ou o preço que a pessoa paga.
   Modos: off (padrão), sp (só o de SP), mine (só os meus), both (SP + os meus por cima).
   Tudo em R$ por 100 g no prato; o preço digitado é do jeito que se compra (cru, com casca) e o fator converte.
   Só informa: nunca troca nada sozinho. */
const PSP = window.PRICE_SP || {f: {}};
// Gian 22/12 (21h): três jeitos. Desligado; SP + os meus (importou os de SP e edita por cima); só os meus.
// Liga e desliga quando quiser; se não importou, um botão discreto importa depois. (priceMode antigo vira isto.)
const priceMode = () => {
  if (!premium()) return 'off'; // as escolhas dela ficam guardadas
  const st = S.settings, on = st.priceOn ?? (!!st.priceMode && st.priceMode !== 'off');
  if (!on) return 'off';
  return (st.priceSP ?? (st.priceMode === 'sp' || st.priceMode === 'both')) ? 'both' : 'mine';
};
const pricesOn = () => priceMode() !== 'off';
const myPrices = () => S.settings.prices || (S.settings.prices = {});
// preço de partida: {e: R$/100 g no prato, b: R$ como se compra (100 g, ou 1 unidade se fac 0), fac, how, ug: g por unidade}
function spInfo(id) {
  const x = PSP.f[id];
  if (x) return {e: x[0], b: x[1], fac: x[2], how: x[3] || '', ug: x[4] || 0};
  const f = BASE[id];
  if (f && f.to) return spInfo(f.to);
  if (f && f.pr) return {e: f.pr, b: f.pr, fac: 1, how: '', ug: 0};
  // sem preço de partida (TACO, lanches, produto sem preço, alimento da pessoa): estimativa pelos parecidos
  const g = food(id), e = estPrice(g);
  return e == null ? null : {e, b: e, fac: 1, how: '', ug: 0, est: foodCat(g) || 'geral'};
}
// estimativa (Gian 22/12: nenhum alimento pode ficar sem preço): mediana dos alimentos da base do mesmo grupo,
// por 100 g em frutas, legumes e bebidas; por kcal no resto (e no geral, se não tiver grupo)
const EST_G = new Set(['fruta', 'vegetal', 'bebida']);
let estMemo = null;
function estPrice(f) {
  if (!f) return null;
  if (!estMemo) {
    const med = a => { const v = [...a].sort((x, y) => x - y); return v.length ? v[v.length >> 1] : null; }, g = {}, k = {}, all = [];
    for (const [id, x] of Object.entries(PSP.f)) { const b = BASE[id]; if (!b) continue; const c = foodCat(b) || '-'; (g[c] ||= []).push(x[0]); if (b.k > 20) { (k[c] ||= []).push(x[0] / b.k); all.push(x[0] / b.k); } }
    estMemo = {g: {}, k: {}, all: med(all) || 0};
    for (const c in g) estMemo.g[c] = med(g[c]);
    for (const c in k) estMemo.k[c] = med(k[c]);
  }
  const c = foodCat(f);
  if (c && EST_G.has(c) && estMemo.g[c] != null) return estMemo.g[c];
  return Math.round((c && estMemo.k[c] != null ? estMemo.k[c] : estMemo.all) * (f.k || 0) * 100) / 100;
}
const CAT_NAME = {fruta: 'frutas', vegetal: 'verduras e legumes', bebida: 'bebidas', amido: 'arroz, batatas e massas', pao: 'pães', cereal: 'cereais', leguminosa: 'feijões', carne: 'carnes', peixe: 'peixes',
  ovo: 'ovos', laticinio: 'leite e queijos', proteina_po: 'whey', frios: 'frios', oleo: 'óleos', oleaginosa: 'castanhas', doce: 'doces', geral: 'alimentos em geral'};
function priceSrc(id) { // de onde vem o preço que vale agora: 'meu', 'sp' ou null
  const m = priceMode(); if (m === 'off' || !id) return null;
  const mine = myPrices()[id], sp = spInfo(id);
  if (m === 'mine') return mine ? 'meu' : null;
  if (m === 'sp') return sp ? 'sp' : null;
  return mine ? 'meu' : sp ? 'sp' : null;
}
function price100(id) {
  const F = food(id);
  if (F && F.ing) { let t = 0; for (const [x, q] of partsOf(F, 100)) { const v = price100(x.id); if (v == null) return null; t += v * q / 100; } return t; }
  const s = priceSrc(id); return s === 'meu' ? myPrices()[id].e : s === 'sp' ? spInfo(id).e : null; }
const costOf = (id, q) => { const v = price100(id); return v == null ? null : v * q / 100; };
const fmtR = (v, d = 2) => 'R$ ' + v.toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d});
const fmtRd = v => (v < 0 ? '−' : '+') + fmtR(Math.abs(v));
// custo de um dia do plano (opção principal de cada item)
function planCost(P) {
  let t = 0, miss = 0;
  for (const m of pmeals(P)) for (const it of (P.meals[m.id] || [])) { const o = it.opts[0]; if (!o || !food(o.f)) continue; const c = costOf(o.f, o.q); if (c == null) miss++; else t += c; }
  return {t, miss};
}
const suppR = () => S.settings.suppR || (S.settings.suppR = {});
const suppMonth = () => supps().reduce((a, n) => a + (suppR()[n] || 0), 0);
// das trocas de um item, qual sai mais barata que a principal (pelo menos 5%); só marca, não troca
function cheapestOpt(it, qOf = o => o.q) {
  const c0 = costOf(it.opts[0].f, qOf(it.opts[0], 0));
  if (c0 == null) return -1;
  let best = -1, bc = c0 * 0.95;
  const f0 = food(it.opts[0].f);
  // só entre as trocas parecidas (não marca batata como "mais barata" no lugar de fruta)
  it.opts.forEach((o, i) => { if (!i || !food(o.f) || (foodCat(f0) && !subNear(f0, food(o.f)))) return; const c = costOf(o.f, qOf(o, i)); if (c != null && c < bc) { bc = c; best = i; } });
  return best;
}
// nome do jeito que se compra: "Arroz branco cozido" + "cru (seco)" -> "arroz branco cru (seco)"
function boughtName(f, how) {
  let n = f.n.replace(/\s+(cozid[oa]s?|assad[oa]s?|grelhad[oa]s?|refogad[oa]s?|frit[oa]s?|mexid[oa]s?)$/i, '');
  n = n[0].toLowerCase() + n.slice(1);
  return how ? `${n} ${how}` : n;
}
const allFoods = () => {
  const out = {};
  for (const id in BASE) if (!BASE[id].hide) out[id] = BASE[id];
  for (const [id, f] of Object.entries(S.foods)) { if (f.del) delete out[id]; else out[id] = f; }
  for (const id of favs()) out[id] ||= food(id);
  return Object.values(out).sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));
};

// Acerta as gramas das substituições para equivalerem de verdade. Compara pelo macro principal do grupo
// (proteína, carbo ou gordura; kcal se o grupo for misto), usa a mediana do grupo como referência e mexe
// só em quem destoa mais de 15%, inclusive a opção principal se ela for a diferente.
function normPlanItem(it) {
  const os = it.opts.map(o => ({o, f: food(o.f)})).filter(x => x.f && x.o.q > 0);
  if (os.length < 3) return;
  const kc = x => ({p: x.f.p * 4, c: x.f.c * 4, g: x.f.g * 9});
  const dom = x => { const e = kc(x); return Object.keys(e).sort((a, b) => e[b] - e[a])[0]; };
  const cnt = {}; for (const x of os) cnt[dom(x)] = (cnt[dom(x)] || 0) + 1;
  const m0 = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  const share = os.map(x => { const e = kc(x), t = e.p + e.c + e.g; return t ? e[m0] / t : 0; }).sort((a, b) => a - b)[os.length >> 1];
  const key = share >= 0.6 ? m0 : 'k';
  const val = x => x.f[key] * x.o.q / 100;
  const vs = os.map(val).sort((a, b) => a - b), T = vs.length % 2 ? vs[vs.length >> 1] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2;
  const kT = os.map(x => x.f.k * x.o.q / 100).sort((a, b) => a - b)[os.length >> 1];
  if (kT < 40) return; // folhas e legumes: diferença de kcal irrelevante
  const pr = x => { const e = kc(x), t = e.p + e.c + e.g || 1; return [e.p / t, e.c / t, e.g / t]; };
  const mp = [0, 1, 2].map(i => os.map(x => pr(x)[i]).sort((a, b) => a - b)[os.length >> 1]);
  for (const x of os) {
    const v = val(x); if (!v || Math.abs(v - T) / T <= (x.o === it.opts[0] ? 0.25 : 0.2)) continue;
    // alimento de perfil diferente do grupo (ex.: sardinha no óleo entre carnes magras): não mexe
    const px = pr(x); if (Math.abs(px[0] - mp[0]) + Math.abs(px[1] - mp[1]) + Math.abs(px[2] - mp[2]) > 0.5) continue;
    const q = x.o.q * T / v;
    x.o.q = q >= 20 ? Math.max(5, Math.round(q / 5) * 5) : Math.max(1, Math.round(q));
  }
}
// macro que define a equivalência de um grupo de trocas: o principal da maioria das opções (proteína, carbo ou
// gordura), ou kcal se o grupo for misto (iogurte, queijos). null = folhas e legumes, onde kcal quase não conta
const profOf = x => { const e = [x.p * 4, x.c * 4, x.g * 9], t = e[0] + e[1] + e[2] || 1; return e.map(v => v / t); };
const profDist = (a, b) => { const x = profOf(a), y = profOf(b); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]); };
// papel do alimento: ovo, carne, queijo e tofu são proteína (mesmo com mais kcal de gordura); arroz e fruta são
// carbo; azeite e castanhas, gordura; iogurte integral e leite, misto (compara por kcal)
function macroRole(f) {
  const [p, c, g] = profOf(f);
  if (p >= 0.25 && f.p >= 8) return 'p';
  if (c >= 0.55) return 'c';
  if (g >= 0.6) return 'g';
  return 'k';
}
// macro que a troca precisa igualar: o papel da opção principal. null = folhas e legumes, onde kcal quase não conta
// folha ou legume: porção com menos de 40 kcal e alimento leve (queijo de 15 g não conta, é denso)
const vegLike = (k, q) => k < 40 && k / (q || 100) * 100 < 45;
function subKey(it) {
  const o = it.opts[0], f = o && food(o.f);
  return !f || vegLike(f.k * o.q / 100, o.q) ? null : macroRole(f);
}
// os outros macros também precisam ficar perto: ovo (cheio de gordura) não substitui peixe, mesmo com a mesma
// proteína. Soma das diferenças dos outros macros em kcal até 30% da opção principal (mínimo 20 kcal)
function subFits(key, ref, m) {
  const W = {p: 4, c: 4, g: 9}, others = ['p', 'c', 'g'].filter(x => x !== key);
  return others.reduce((t, x) => t + Math.abs(m[x] - ref[x]) * W[x], 0) <= Math.max(0.3 * ref.k, 20);
}
// cada troca igual à principal no macro do grupo (arroz integral 90 g = 23 g de carbo → batata doce 85 g);
// a que não fecha nos outros macros sai. Devolve quantas saíram (false = grupo de folhas e legumes)
function matchSubs(it) {
  const key = subKey(it), f0 = food(it.opts[0] && it.opts[0].f); if (!key || !f0) return false;
  const ref = macrosOf(f0, it.opts[0].q), T = ref[key]; if (!(T > 0)) return false;
  const keep = [it.opts[0]];
  for (const o of it.opts.slice(1)) {
    const f = food(o.f); if (!f) { keep.push(o); continue; }
    // a que a pessoa escolheu pela busca, mesmo longe da meta, fica: só acerta a quantidade
    if (o.own) { const R = {m: ref, q: it.opts[0].q, key}; o.q = swapQ(f, R) || bestQ(f, R); keep.push(o); continue; }
    const q0 = f[key] > 0 ? T / f[key] * 100 : Infinity; if (q0 > 1000) continue;
    const q = q0 >= 20 ? Math.round(q0 / 5) * 5 : Math.max(1, Math.round(q0));
    if (!subFits(key, ref, macrosOf(f, q))) continue;
    o.q = q; keep.push(o);
  }
  const out = it.opts.length - keep.length; it.opts.splice(0, it.opts.length, ...keep);
  return out;
}
if (Object.entries(S.days || {}).map(([d, x]) => freeToEntries(x, d)).some(Boolean)) save();
if (!S.planNorm) { for (const its of Object.values(S.plan.meals || {})) for (const it of its) normPlanItem(it); S.planNorm = 1; save(); }


const blankDay = () => ({meals: {}, cardio: [], u: 0});
const getDay = date => S.days[date] || blankDay();
function editDay(date, fn) {
  const d = S.days[date] || (S.days[date] = blankDay());
  fn(d);
  d.u = now();
  save();
}

// macros de uma quantidade de alimento (valores por 100 g)
const macrosOf = (f, q) => ({k: f.k * q / 100, p: f.p * q / 100, c: f.c * q / 100, g: f.g * q / 100});
const addM = (a, b) => ({k: a.k + b.k, p: a.p + b.p, c: a.c + b.c, g: a.g + b.g});
const ZERO = {k: 0, p: 0, c: 0, g: 0};
const entryMacros = e => macrosOf(e, e.q);
const mealTotal = (day, mid) => ((day.meals || {})[mid] || []).reduce((t, e) => addM(t, entryMacros(e)), ZERO);
const dayTotal = day => Object.values(day.meals || {}).flat().reduce((t, e) => addM(t, entryMacros(e)), ZERO);
const dayHasFood = day => Object.values(day.meals || {}).some(a => a.length);
// refeição livre saiu (Gian 28/12): comida de fora se marca como qualquer outra, a base tem hambúrguer, pizza e o resto.
// O que estava registrado como livre vira um item da refeição, com os mesmos macros (q 100 = os macros inteiros), e os
// itens do plano daquela refeição ficam como tirados, como a livre fazia. Sem macros, o plano fica como estava
function freeToEntries(x, date) {
  if (!x || !x.free) return false;
  const pv = [...(S.planVers || []), S.plan].filter(v => v && (v.from || '') <= date).pop() || S.plan || {};
  for (const [mid, f] of Object.entries(x.free)) {
    if (!f) continue;
    const list = ((x.meals ||= {})[mid] ||= []);
    if (f.k) for (const it of (pv.meals || {})[mid] || []) if (!list.some(e => e.pl === it.id)) (x.adj ||= {})[it.id] = 0;
    list.push({id: 'fr' + mid + uid(), n: 'Comida de fora' + (f.desc ? ': ' + f.desc : '') + (f.k ? '' : ' (sem macros)'), k: +f.k || 0, p: +f.p || 0, c: +f.c || 0, g: +f.g || 0, q: 100});
  }
  delete x.free; return true;
}

// Medidas (Gian 23/12, v105): peso, % de gordura, circunferências e dobras ficam juntos, e cada medida tem a fonte
// que a pessoa cria e nomeia ("Eu", "Nutri Ana", "Nutri 2"...). Começa sem nenhuma.
// Cada fonte tem seu campo de peso e de % no dia (só se comparam dentro da mesma fonte: cada balança e cada método
// têm seu erro); circunferências, dobras e o resto ficam em S.assess {data, src, v}.
// Antes (até a v104): balanças (w, wN, w_<id>) e métodos de % (bfS, bfN, bf_<id>) separados, e avaliações do
// nutricionista sem fonte. Quem já tinha dados vê as fontes montadas a partir deles (nada é apagado).
const MAX_SRC = 4;
const SCALE_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'];
const hasField = f => fieldMemo[f] ??= Object.values(S.days).some(d => d[f] != null);
const srcOf = a => a.src || 'nutri';
function srcList() {
  if (S.settings.src) return S.settings.src;
  const out = [], by = {};
  const add = (id, n) => by[id] || (out.push(by[id] = {id, n}), by[id]);
  const sc = S.settings.scales || [{id: 'nutri', n: 'Nutricionista', f: 'wN'}, {id: 'eu', n: 'Minha balança', f: 'w'}];
  const bm = S.settings.bfm || [{id: 'eu', n: 'Meu método', f: 'bfS'}, {id: 'nutri', n: 'Nutricionista', f: 'bfN'}];
  for (const x of sc) if (hasField(x.f)) add(x.id, x.id === 'eu' && x.n === 'Minha balança' ? 'Eu' : x.n).w = x.f;
  for (const x of bm) if (hasField(x.f)) (by[x.id] || add(x.id, x.id === 'eu' && x.n === 'Meu método' ? 'Eu' : x.n)).bf = x.f;
  if ((S.assess || []).some(a => srcOf(a) === 'nutri')) add('nutri', 'Nutricionista');
  for (const x of out) { x.w ||= x.id === 'eu' ? 'w' : x.id === 'nutri' ? 'wN' : 'w_' + x.id; x.bf ||= x.id === 'eu' ? 'bfS' : x.id === 'nutri' ? 'bfN' : 'bf_' + x.id; }
  return out;
}
// muda a lista: a partir daí ela fica salva como está
function srcEdit(fn) { S.settings.src = srcList().map(x => ({...x})); fn(S.settings.src); S.settings.u = now(); save(); }
function srcNew(n) {
  const L = srcList(), taken = new Set(L.flatMap(x => [x.w, x.bf]));
  let id = 'eu';
  if (L.some(x => x.id === id) || taken.has('w') || taken.has('bfS') || hasField('w') || hasField('bfS')) id = uid().slice(0, 6);
  const x = {id, n, w: id === 'eu' ? 'w' : 'w_' + id, bf: id === 'eu' ? 'bfS' : 'bf_' + id};
  srcEdit(l => l.push(x));
  return x;
}
const srcColor = id => SCALE_COLORS[srcList().findIndex(x => x.id === id)] || 'var(--muted)';
// fontes que têm peso (ou % de gordura) registrado: as que aparecem nos gráficos e na conta do peso
const scales = () => srcList().filter(x => hasField(x.w)).map(x => ({id: x.id, n: x.n, f: x.w}));
const myScales = scales;
const bfMethods = () => srcList().filter(x => hasField(x.bf)).map(x => ({id: x.id, n: x.n, f: x.bf}));
const bfmColor = m => srcColor(m.id);
const scaleColor = sc => srcColor(sc.id);
const dayWeight = x => { if (!x) return null; for (const sc of scales()) if (x[sc.f] != null) return {w: x[sc.f], sc}; return null; };
// peso mais recente até a data; no mesmo dia, o do nutricionista vale mais
function weightFor(date) {
  const ds = Object.keys(S.days).filter(d => dayWeight(S.days[d])).sort();
  if (!ds.length) return null;
  let best = null;
  for (const d of ds) { if (d <= date) best = d; }
  const d = best || ds[0], dw = dayWeight(S.days[d]);
  return {w: dw.w, date: d, src: dw.sc.id === 'nutri' ? 'nutri' : 'eu', scale: dw.sc.n};
}
// diferença média entre balanças, com medidas da mesma pessoa em até 3 dias de distância
function scaleOffsets() {
  const out = [], sc = scales();
  const pts = s => Object.keys(S.days).filter(d => S.days[d][s.f] != null).sort().map(d => ({d, v: S.days[d][s.f]}));
  for (let i = 0; i < sc.length; i++) for (let j = i + 1; j < sc.length; j++) {
    const A = pts(sc[i]), B = pts(sc[j]), diffs = [];
    for (const b of B) {
      let best = null;
      for (const a of A) { const g = Math.abs((parseISO(a.d) - parseISO(b.d)) / 864e5); if (g <= 3 && (!best || g < best.g)) best = {g, a}; }
      if (best) diffs.push(b.v - best.a.v);
    }
    if (diffs.length) out.push({a: sc[i], b: sc[j], n: diffs.length, avg: diffs.reduce((x, y) => x + y, 0) / diffs.length});
  }
  return out;
}
function offsetsHtml() {
  const o = scaleOffsets();
  if (!o.length) return '';
  return `<div class="small muted" style="margin-top:6px">${o.map(x => `“${esc(x.b.n)}” marca em média <b>${fmt1(Math.abs(x.avg))} kg a ${x.avg >= 0 ? 'mais' : 'menos'}</b> que “${esc(x.a.n)}” (${x.n} ${x.n === 1 ? 'par' : 'pares'} de pesagens com até 3 dias de distância).`).join('<br>')}</div>`;
}
// meta de proteína = proteína do plano do nutricionista
const proteinGoal = () => { const p = S.settings.meals.reduce((t, m) => t + planMealTotal(m.id).p, 0); return p ? {goal: p} : null; };

// programador de treino escondido (Gian 28/12: "vai ser um app só de dieta mesmo", "Por ora", "Apenas esconda essa
// parte de treino", "Nao apague"). Com false somem a divisão da semana, o previsto do dia, os exercícios, os músculos,
// a sugestão de treino, o gerador e o deload, para todo mundo. Fica o registro: treinou ou não, o tipo, o aeróbico e o
// que vem do app Saúde, que seguem na semana, em Hoje e na Evolução. Código e dados (split, tplan, tgen, deloads) ficam
// guardados: true traz tudo de volta como estava
const TREINO_PROG = false;
function plannedTraining(date) {
  const st = S.settings;
  if (!TREINO_PROG || !st.splitStart || date < st.splitStart) return null;
  const label = st.split[parseISO(date).getDay()] || '';
  const deload = (st.deloads || []).some(d => date >= d && daysBetween(d, date) < 7);
  return {label, deload};
}

/* ---------- comparação de substituições ---------- */
function rateSwap(ref, cand) {
  const dk = ref.k > 0 ? Math.abs(cand.k - ref.k) / ref.k : (cand.k > 0 ? 1 : 0);
  // macro que mais contribui com energia na opção principal
  const e = {p: ref.p * 4, c: ref.c * 4, g: ref.g * 9};
  const main = Object.keys(e).sort((a, b) => e[b] - e[a])[0];
  const dm = Math.abs(cand[main] - ref[main]);
  const dmRel = ref[main] > 0 ? dm / ref[main] : 0;
  const mainOk = dm <= 3 || dmRel <= 0.15;
  const mainMeh = dm <= 6 || dmRel <= 0.3;
  if (dk <= 0.12 && mainOk) return {cls: 'good', txt: '✓ Boa troca'};
  if (dk <= 0.25 && mainMeh) return {cls: 'warn', txt: '≈ Razoável'};
  return {cls: 'bad', txt: '! Bem diferente'};
}
// quantidade de um alimento que mais se parece com a opção do plano (pelo macro principal, ou pelas kcal se ela
// for mista). null = nenhuma quantidade razoável chega perto: aí ele nem aparece como substituição
function swapQ(f, ref) {
  if (!f || !(f.k > 0) || !ref) return null;
  const r = ref.m;
  if (vegLike(r.k, ref.q)) { const q = ref.q || 100; return Math.abs(f.k * q / 100 - r.k) <= 25 ? q : null; } // folhas e legumes: mesma quantidade
  if (ref.key && ref.key !== 'k') {
    // troca no plano: mesma quantidade do macro do grupo. Entra o que tem esse macro como principal
    // ou é parecido com a opção (ovo frito no grupo do ovo mexido)
    if (!(f[ref.key] > 0) || (macroRole(f) !== ref.key && profDist(f, r) > 0.3)) return null;
    let q = r[ref.key] / f[ref.key] * 100; q = q >= 20 ? Math.round(q / 5) * 5 : Math.max(1, Math.round(q));
    return q > 500 || !subFits(ref.key, r, macrosOf(f, q)) ? null : q;
  }
  const e = {p: r.p * 4, c: r.c * 4, g: r.g * 9}, t = e.p + e.c + e.g || 1, main = Object.keys(e).sort((a, b) => e[b] - e[a])[0];
  let q = e[main] / t >= 0.6 && f[main] > 0 ? r[main] / f[main] * 100 : r.k / f.k * 100;
  q = q >= 20 ? Math.round(q / 5) * 5 : Math.max(1, Math.round(q));
  if (q > 500) return null;
  if (ref.key === 'k' && !subFits('k', r, macrosOf(f, q))) return null;
  return rateSwap(r, macrosOf(f, q)).cls === 'bad' ? null : q;
}
// Qualquer alimento pode entrar no lugar de outro se a pessoa buscar (Gian 28/12: "permitir que a pessoa coloque e aí ele
// bata os macros ao máximo"). Aqui fica a quantidade que deixa kcal e macros juntos o mais perto possível, dentro de uma
// porção que alguém comeria. O que ficar longe as sugestões do dia compensam. As listas prontas seguem só com o que bate
function bestQ(f, ref) {
  if (!f || !ref || !(f.k > 0)) return null;
  const r = ref.m, W4 = {k: 1, p: 4, c: 4, g: 9}, ks = Object.keys(W4);
  const err = q => ks.reduce((t, x) => t + Math.abs(f[x] * q / 100 - r[x]) * W4[x], 0);
  const lo = minAdd(f), hi = Math.max(lo, f.k < 45 ? 200 : 400);
  // o erro é uma soma de módulos: o menor está sempre onde uma das quatro contas zera
  const qs = ks.filter(x => f[x] > 0).map(x => r[x] / f[x] * 100).map(q => Math.min(hi, Math.max(lo, q)));
  const q = qs.sort((a, b) => err(a) - err(b))[0];
  return q >= 20 ? Math.round(q / 5) * 5 : Math.max(1, Math.round(q));
}
const NOFIT_TAG = '<span class="far-tag">bem diferente</span>';
/* ---------- grupos de proximidade (Gian 22/12) ----------
   Troca preferida é dentro do grupo: fruta por fruta, arroz por batata/mandioca/macarrão, carne por carne ou peixe.
   Os vizinhos vêm depois, e o resto (que também bate nos macros) por último. Pelo nome; a TACO ajuda pelo grupo dela. */
const CAT_RX = [
  ['doce', /^(chocolate|bombom|brigadeiro|doce de|geleia|goiabada|sorvete|picole|bolo|pudim|mousse|mel\b|melado|acucar|achocolatado|biscoito recheado|bala\b|pacoca|rapadura|nutella|creme de avela|cocada|marmelada|arroz doce|chantilly|leite condensado|wafer|cookie|barra de cereal|brownie|madeleine|petit gateau|pave\b|bomba\b|cuca\b|rosquinha (doce|recheada)|creme de chocolate|xarope de agave|pipoca doce)/],
  ['bebida', /^(suco|refrigerante|cerveja|vinho|cafe\b|cha\b|agua|energetico|isotonico|kombucha|refresco|tubaina|nectar de|bebida (?!lactea))/],
  ['proteina_po', /^(whey|albumina|caseina|proteina (isolada|em po|do soro|vegetal|de ervilha)|blend proteico)/],
  ['carne', /texturizada|^(carne de soja|hamburguer de soja|hamburguer vegetal|tofu)/],
  ['frios', /^(peito de peru|presunto|blanquet|rosbife|salame|mortadela|apresuntado|lombo canadense|pastrami|salsicha|linguica)/],
  ['peixe', /^(file de )?(tilapia|salmao|atum|sardinha|merluza|pescada|bacalhau|camarao|peixe|cacao|truta|linguado|polvo|lula|robalo|anchova|corvina|dourado|pintado|tambaqui|badejo|namorado|mexilhao|ostra|marisco|kani|surimi|cavala|garoupa|tainha|caviar|lagosta)/],
  ['ovo', /^(ovo|ovos|clara|gema|omelete|crepioca)/],
  ['carne', /^(peito de frango|frango|sobrecoxa|coxa|asa\b|file de frango|patinho|alcatra|carne|bife|file mignon|contra ?file|coxao|maminha|picanha|musculo|acem|fraldinha|cupim|costela|lagarto|lombo|pernil|porco|bisteca|peru\b|cordeiro|figado|hamburguer|almondega|miolo|paleta|chester|pato|cabrito|steak|coelho|javali|carpaccio de carne|tempeh)/],
  ['oleo', /^(azeite|oleo|manteiga|margarina|banha|ghee|gordura)/],
  ['laticinio', /^(leite(?! de coco)|iogurte|queijo|requeijao|cottage|ricota|coalhada|kefir|skyr|petit suisse|creme de leite|nata|bebida lactea|danoninho|yakult|mu(c|ss|s)arela|parmesao|provolone|gorgonzola|burrata|cream cheese|labneh|creme de ricota|sobremesa lactea)/],
  ['oleaginosa', /^(castanha|amendoa|amendoim|nozes|noz\b|pasta de (amendoim|castanha|amendoa)|avela|macadamia|pistache|baru|semente|chia|linhaca|gergelim|mix de (castanhas|nuts)|coco (seco|ralado)|pinhao|tahine)/],
  ['leguminosa', /^(feijao|lentilha|grao[ -]de[ -]bico|ervilha(?! torta)|soja|edamame|fava|tremoco|homus|hummus|feijoada)/],
  ['amido', /^(arroz|batata|mandioca|aipim|macaxeira|mandioquinha|inhame|cara\b|macarrao|massa|espaguete|talharim|penne|lasanha|nhoque|cuscuz|polenta|milho|quinoa|farofa|farinha de mandioca|pure|risoto|canjica|canjiquinha|angu|fuba)/],
  ['pao', /^(pao|torrada|tapioca|goma|wrap|rap ?10|tortilha|biscoito de (arroz|polvilho)|bolacha|biscoito|cream cracker|panqueca|beiju|sanduiche|bisnaguinha|croissant|waffle|pretzel|brioche)/],
  ['cereal', /^(aveia|granola|farelo|cereal|flocos|muesli|sucrilhos|corn flakes)/],
  ['fruta', /^(banana|maca\b|pera\b|mamao|melao|melancia|abacaxi|manga\b|uva|laranja|tangerina|mexerica|bergamota|ponca|morango|kiwi|goiaba|ameixa|pessego|caqui|pitaia|pitaya|acerola|acai|maracuja|limao|lima\b|figo|damasco|tamara|jabuticaba|carambola|cereja|framboesa|mirtilo|blueberry|amora|nectarina|lichia|graviola|cupuacu|jaca|caju|abacate|coco verde|polpa|salada de frutas|frutas|seriguela|pinha|fruta|atemoia|nespera|passas?\b|roma\b)/],
  ['vegetal', /^(alface|rucula|agriao|couve|espinafre|acelga|chicoria|almeirao|repolho|brocolis|abobrinha|abobora|berinjela|cenoura|beterraba|chuchu|vagem|quiabo|jilo|pepino|tomate|pimentao|cebola|alho|aspargo|rabanete|broto|palmito|cogumelo|champignon|shimeji|shiitake|salada|bertalha|maxixe|nabo|salsao|aipo|mostarda|escarola|endivia|legumes|mix de folhas|folhas|ervilha torta)/],
];
const CAT_TACO = {'Frutas e derivados': 'fruta', 'Verduras, hortaliças e derivados': 'vegetal', 'Cereais e derivados': 'amido', 'Pescados e frutos do mar': 'peixe', 'Carnes e derivados': 'carne',
  'Leite e derivados': 'laticinio', 'Ovos e derivados': 'ovo', 'Gorduras e óleos': 'oleo', 'Leguminosas e derivados': 'leguminosa', 'Nozes e sementes': 'oleaginosa', 'Produtos açucarados': 'doce', 'Bebidas (alcoólicas e não alcoólicas)': 'bebida'};
const CAT_NEAR = {amido: ['pao', 'cereal', 'leguminosa'], pao: ['cereal', 'amido'], cereal: ['pao', 'amido'], leguminosa: ['amido'], carne: ['peixe', 'ovo', 'frios'], peixe: ['carne', 'ovo'],
  ovo: ['carne', 'peixe', 'laticinio'], laticinio: ['proteina_po', 'ovo'], proteina_po: ['laticinio', 'ovo'], frios: ['carne', 'laticinio'], oleo: ['oleaginosa'], oleaginosa: ['oleo']};
const recTop = f => partsOf(f, 100).sort((a, b) => b[0].k * b[1] - a[0].k * a[1])[0]?.[0]; // o ingrediente que mais pesa nas kcal
const catMemo = {};
function foodCat(f) {
  if (!f) return null;
  const k = f.id + '|' + f.n; if (k in catMemo) return catMemo[k];
  const n = norm(f.n).replace(/^(file|fatia|porcao|pote|lata) de /, m => /^file de$/.test(m.trim()) ? m : '');
  let c = null;
  for (const [cat, rx] of CAT_RX) if (rx.test(n)) { c = cat; break; }
  if (!c && f.fam) { const fn = norm(f.fam); for (const [cat, rx] of CAT_RX) if (rx.test(fn)) { c = cat; break; } }
  if (!c && f.grp) c = CAT_TACO[f.grp] || null;
  if (!c && f.ing) c = foodCat(recTop(f));
  return (catMemo[k] = c);
}
// 0 = mesmo grupo, 1 = vizinho, 2 = outro
const catTier = (a, b) => !a || !b ? 2 : a === b ? 0 : (CAT_NEAR[a] || []).includes(b) ? 1 : 2;
// troca "próxima" (destaque na cor do tema): mesmo grupo, ou carne e peixe, iogurte/queijo e whey, pão e aveia
const CAT_CLOSE = new Set(['carne|peixe', 'peixe|carne', 'laticinio|proteina_po', 'proteina_po|laticinio', 'pao|cereal', 'cereal|pao']);
const subNear = (a, b) => { const x = foodCat(a), y = foodCat(b); return !!x && !!y && (x === y || CAT_CLOSE.has(x + '|' + y)); };
const FAR_TAG = '<span class="far-tag">outro tipo</span>';

/* ----- o que conta como troca (Gian 02/01/2027) -----
   "Ovos mexidos, ovos cozidos [...] é só um preparo diferente": outro preparo ou tipo do mesmo alimento não é troca.
   sameFood usa os grupos da busca (grupos.js); ovo, frango, arroz, macarrão e feijão contam como um alimento só.
   foodKind junta os parecidos demais (cortes de boi, peixes, queijos): as primeiras trocas trazem um de cada. */
const keyMemo = {};
function foodKey(f) {
  const id = f.id + '|' + f.n; if (id in keyMemo) return keyMemo[id];
  const n = norm(f.n), g = norm(famOf(f) || f.n).replace(/-/g, ' '), c = foodCat(f);
  const m = c === 'ovo' ? ['ovo'] : c === 'carne' && TAG_RX.frango.test(n) ? ['frango'] : n.match(/^(patinho|alcatra|maminha|acem)/) || g.match(/^(arroz|macarrao|feijao|iogurte|pao de forma)(?! doce)/);
  return (keyMemo[id] = m ? m[0] : g);
}
const sameFood = (a, b) => !!a && !!b && foodKey(a) === foodKey(b);
function foodKind(f) {
  const n = norm(f.n), c = foodCat(f);
  if (c === 'carne') return ['frango', 'boi', 'porco'].find(k => TAG_RX[k].test(n)) || foodKey(f);
  if (c === 'peixe') return TAG_RX.frutos_mar.test(n) ? 'frutos_mar' : 'peixe';
  return c === 'laticinio' && /^(queijo|ricota)/.test(n) ? 'queijo' : foodKey(f);
}
// tira os outros preparos, deixa um de cada alimento e põe na frente um de cada tipo. L já vem da mais parecida para a menos
function spreadSwaps(L, main, has = []) { // has: o que o item já oferece
  const keys = new Set([main, ...has].map(foodKey)), kinds = new Set(['carne', 'peixe'].includes(foodCat(main)) ? [foodKind(main)] : []), a = [], b = [];
  for (const x of L) { const k = foodKey(x.f), t = foodKind(x.f); if (keys.has(k)) continue; keys.add(k); if (kinds.has(t)) b.push(x); else { kinds.add(t); a.push(x); } }
  const far = x => x.t > 1; // de outro grupo só no fim
  return [...a.filter(x => !far(x)), ...b.filter(x => !far(x)), ...a.filter(far), ...b.filter(far)];
}

// principais trocas de uma opção do plano: as que chegam mais perto na quantidade certa. Primeiro o que ele já
// usa (plano, diário, alimentos dele), depois a base comum do app; sem lanches nem variações de preparo
// all: também outros preparos e tipos (arroz integral), para a prioridade, as restrições e os micros
function topSwaps(ref, it, n = 10, all = false) {
  if (!ref || !it) return [];
  const known = new Set(Object.keys(S.foods));
  for (const its of Object.values(S.plan.meals || {})) for (const x of its) for (const o of x.opts) known.add(o.f);
  for (const d of Object.values(S.days)) for (const arr of Object.values(d.meals || {})) for (const e of arr) known.add(e.f);
  for (const id of [...known]) if (!S.foods[id] && (BASE[id] || {}).to) { known.delete(id); known.add(BASE[id].to); } // produto antigo vale como o alimento comum
  const pool = new Set([...known, ...window.BASE_FOODS.map(f => 'b:' + slug(f.n)).filter(id => !hardHere(food(id)))]);
  const prof = x => { const e = [x.p * 4, x.c * 4, x.g * 9], t = e[0] + e[1] + e[2] || 1; return e.map(v => v / t); };
  const pr = prof(ref.m), have = new Set(it.opts.map(o => o.f)), main = food(it.opts[0].f), c0 = foodCat(main);
  let out = [];
  const sweet = x => x.c > 60 && x.p < 4 && x.g < 3 && !/arroz|mandioca|tapioca|macarr|aveia|farinha|pão|biscoito|bolacha|cuscuz|milho/i.test(x.n);
  const rq = ref.q || 100, dens = ref.m.k / rq * 100; // kcal por 100 g da opção do plano
  for (const id of pool) {
    const f = food(id);
    // o que já está nas trocas do item fica de fora (aparece com ✓ se buscar)
    if (!f || f.ing || f.fam || avoided(f.id) || outOf(f.id) || have.has(f.id) || [...have].some(h => food(h) && food(h).n === f.n)) continue;
    // sem doce (chocolate), sem açúcar/mel no lugar de comida (só se a opção já for doce) e sem alimento cru
    if ((f.c > 40 && f.g > 15) || (sweet(f) && !(main && sweet(main))) || (/\bcru[as]?\b/i.test(f.n) && !(main && /\bcru[as]?\b/i.test(main.n)))) continue;
    const q = swapQ(f, ref); if (!q) continue;
    // porção que alguém comeria no lugar: nada de 385 g de cenoura no lugar de 100 g de arroz
    if ((!vegLike(ref.m.k, rq) && (q > rq * 3 || q < rq / 4)) || (q > 120 && foodCat(f) === 'frios')) continue;
    const pf = prof(f), dist = Math.abs(pf[0] - pr[0]) + Math.abs(pf[1] - pr[1]) + Math.abs(pf[2] - pr[2]);
    if (!vegLike(ref.m.k, rq) && dist > 0.6) continue;
    const rt = rateSwap(ref.m, macrosOf(f, q));
    // parecido no perfil de macros e na densidade (arroz ↔ batata, mandioca, macarrão; não fruta ou legume)
    const dd = !vegLike(ref.m.k, rq) && f.k > 0 ? Math.abs(Math.log(f.k / dens)) * 0.35 : 0;
    out.push({f, kn: known.has(id) || GEN_ALL.has(f.n) ? 0 : 1, t: catTier(c0, foodCat(f)), s: dist + dd + (rt.cls === 'good' ? 0 : 0.2) + (known.has(id) ? -0.1 : 0) + (f.taco || f.ibge ? 0.1 : 0) + (/^Jaca/.test(f.n) ? 0.4 : 0)});
  }
  out.sort((a, b) => a.t - b.t || a.s - b.s);
  if (!all) out = spreadSwaps(out, main, it.opts.map(o => food(o.f)).filter(Boolean));
  // o mesmo grupo vem primeiro, mas não toma a lista inteira: arroz tem 13 parecidos e o pão, que também bate, nunca
  // aparecia (Gian 28/12). Até 3 lugares do fim ficam para os vizinhos, começando pelos mais comuns
  const near = out.filter(x => x.t === 1), keep = Math.min(3, near.length, Math.floor(n / 2)), top = out.slice(0, n);
  if (top.filter(x => x.t === 1).length < keep) {
    near.sort((a, b) => a.kn - b.kn || a.s - b.s);
    const pick = [...out.filter(x => x.t === 0).slice(0, n - keep), ...near.slice(0, keep)];
    return (all ? pick : out.filter(x => pick.includes(x))).map(x => x.f);
  }
  return top.map(x => x.f);
}
function deltaText(ref, cand) {
  const part = (lab, a, b, unit = 'g') => {
    const d = b - a;
    const v = unit === '' ? r0(d) : r1(d);
    if (Math.abs(d) < (unit === '' ? 5 : 0.5)) return `${lab} =`;
    return `${lab} ${d > 0 ? '+' : '−'}${unit === '' ? fmt0(Math.abs(v)) : fmt1(Math.abs(v))}${unit}`;
  };
  return [part('kcal', ref.k, cand.k, ''), part('P', ref.p, cand.p), part('C', ref.c, cand.c), part('G', ref.g, cand.g)].join(' · ');
}

/* ---------- navegação ---------- */
const AREAS = {
  hoje: {label: 'Hoje', icon: '⌂', subs: []},
  alim: {label: 'Plano', icon: '◍', subs: [['plano', 'Meu plano'], ['cardapio', 'Cardápio'], ['despensa', 'Despensa'], ['alimentos', 'Alimentos']]},
  treino: {label: 'Treino', icon: '↯', subs: TREINO_PROG ? [['dia', 'Diário'], ['plano', 'Plano']] : [['dia', 'Diário']]},
  desafios: {label: 'Perfil', icon: '⚑', subs: [['meus', 'Perfil'], ['desafios', 'Desafios']]},
  corpo: {label: 'Medidas', icon: '◎', subs: [['dia', 'Medidas']]},
  evo: {label: 'Evolução', icon: '↗', subs: []},
  ajustes: {label: 'Ajustes', icon: '⚙', subs: [['aparencia', 'Aparência'], ['acomp', 'Acompanhar'], ['ajuda', 'Ajuda'], ['dados', 'Dados']]},
};
// Gian 02/01/2027: o Diário da Dieta passou inteiro para Hoje (qualquer dia), e a Dieta virou Plano: plano, cardápio, despensa
// e alimentos. Na barra de baixo: Plano, Evolução (com Medidas dentro), Hoje grande no meio, Perfil e Ajustes
const tabOf = a => a === 'corpo' ? 'evo' : a;
const evoSubs = () => [['evo', 'evo', 'Evolução'], ...(mod('body') ? [['corpo', 'dia', 'Medidas']] : [])];
function tabBar() {
  const btn = k => `<button data-area="${k}" class="${tabOf(cur.area) === k ? 'active' : ''}${k === 'hoje' ? ' big' : ''}"><span class="ti">${icon(k)}${k === 'desafios' && dzPonto() ? '<b class="pt"></b>' : ''}</span>${AREAS[k].label}</button>`;
  const show = k => k && !(introArea(k) && introHid(introArea(k))) ? btn(k) : '<span></span>';
  // Gian 29/12: volta a ter 5, com os Desafios e os Ajustes de novo embaixo. Se o Treino voltar (TREINO_PROG), decidir quem sai
  return ['alim', 'evo', 'hoje', TREINO_PROG ? 'treino' : 'desafios', 'ajustes'].map(k => areaOn(k) ? k : null).map(show).join('');
}
// volta cada seção para o começo dela: primeira subpágina, dia de hoje, sem gráfico nem lista aberta (Gian 29/12: abria
// Evolução horas depois e ainda estava no mesmo gráfico)
function secHome() {
  for (const a in cur.sub) if (AREAS[a] && AREAS[a].subs.length) cur.sub[a] = AREAS[a].subs[0][0];
  cur.date = todayISO(); evoSel = 'tudo'; dpView = 'casa'; foodFilter = ''; stayReset();
}
// depois de um tempo sem usar, o app abre em Hoje, no dia de hoje (Gian 28/12: "quando você não tiver utilizado ele,
// volta sempre no hoje, no dia"). 10 minutos foi escolha minha. diario-visto = quando o app saiu da tela
const IDLE_MS = 10 * 60e3;
const idleBack = () => Date.now() - (+localStorage.getItem('diario-visto') || 0) > IDLE_MS;
let cur = {area: (idleBack() ? 'hoje' : localStorage.getItem('diario-area')) || 'hoje', sub: {alim: 'plano', treino: 'dia', corpo: 'dia', desafios: 'meus', ajustes: 'aparencia'}, date: todayISO(), range: 90, calMonth: null};
// voltou de uma troca de versão: mesma tela, mesmo dia, mesma altura
const volta = (() => { try { const v = JSON.parse(sessionStorage.getItem('shape-volta')); sessionStorage.removeItem('shape-volta'); return v && v.hoje === todayISO() && !idleBack() ? v : null; } catch { return null; } })();
if (volta) { cur.area = volta.area; Object.assign(cur.sub, volta.sub); cur.date = volta.date; if (cur.sub.alim === 'dia') { cur.sub.alim = 'plano'; if (cur.area === 'alim') cur.area = 'hoje'; } } // vinha do Diário de antes
if (!AREAS[cur.area]) cur.area = 'hoje';
Object.defineProperty(cur, 'tab', {get() { return this.sub[this.area] || this.area; }, set(v) { if (this.sub[this.area] !== undefined) this.sub[this.area] = v; }});
const view = $('#view');

function setDate(d) {
  cur.date = d;
  render();
}
const SHAPE_PITCH = 'Seu plano de dieta e treino no celular, com um assistente que ajuda a bater a meta do dia.';
/* ---------- funcionalidades: prints do app com dados de uma pessoa fictícia ---------- */
const TOUR = [
  ['Hoje: seu dia num olhar', 'Calorias, macros, todas as refeições e a água. Toque numa bandeirinha para ver outro dia.'],
  ['Refeições com assistente', 'Marque o que comeu. Se algo mudar, ele mostra como ainda bater a meta, em gramas.'],
  ['Trocar ou tirar com um gesto', 'Arraste o alimento para a direita se comeu, ou para a esquerda para trocar ou tirar.'],
  ['Seu plano alimentar', 'Registre o que come, acompanhe suas metas e siga a sua dieta.'],
  ['Despensa e compras', 'Diga o que tem em casa. A lista de compras sai do seu plano.'],
  ['Evolução', 'Peso, medidas, calorias e treinos ao longo do tempo.'],
  ['Do seu jeito', 'Escolha as cores e o que acompanhar. Para treinar sem medo, use o dia de mentira em Ajustes › Ajuda.'],
];
function tourSheet() {
  openSheet(`<h2>O que o Shape Up faz</h2>
    <div class="tour" id="tour">${TOUR.map(([t, d], i) => `<figure class="tour-s"><img src="tour/${i + 1}.webp" alt="" width="390" height="844" ${i > 1 ? 'loading="lazy"' : ''}><figcaption><b>${t}</b><span>${d}</span></figcaption></figure>`).join('')}</div>
    <div class="tour-dots" id="tour-dots">${TOUR.map((_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('')}</div>
    <div class="row" style="margin-top:8px"><button class="btn" data-action="close-sheet">Fechar</button><div class="spacer"></div><button class="btn primary" data-action="tour-next">Próximo</button></div>`);
  const tr = $('#tour');
  tr.addEventListener('scroll', () => {
    const i = Math.round(tr.scrollLeft / tr.clientWidth);
    $('#tour-dots').querySelectorAll('span').forEach((d, j) => d.classList.toggle('on', j === i));
    const nb = $('[data-action=tour-next]'); if (nb) nb.textContent = i >= TOUR.length - 1 ? 'Entendi' : 'Próximo';
  }, {passive: true});
}

/* ---------- guia do primeiro uso: destaca cada parte da tela, só do que a pessoa acompanha ---------- */
let guideI = -1;
const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
function guideSteps() {
  const tr = mod('gym') || mod('cardio'), L = [['#view .goals', 'Metas do dia', 'Aqui você vê o que já fez e o que deveria ter feito até agora.']];
  if (mod('water')) L.push(['#view [data-action=water]', 'Água', 'Bebeu? Toque aqui para somar 250 ml.']);
  if (tr || mod('supps')) L.push(['#view .todo .td', 'Tarefas do dia', `Toque para marcar ${[tr && 'o treino', mod('supps') && 'os suplementos'].filter(Boolean).join(' e ')} quando fizer.`]);
  if (mod('diet')) L.push(['#view .food[data-item] .check', 'Marcar o que comeu', 'Comeu? Toque aqui ou arraste para a direita. Para a esquerda, troca ou tira. Toque no nome para mudar a quantidade.'],
    ['#view [data-action=add-food]', 'Comeu outra coisa?', 'Toque no + e busque o alimento.'],
    ['#tabs [data-area=alim]', 'Plano', 'O seu plano (com Editar em cada refeição), o cardápio, a despensa e a busca de alimentos.']);
  if (tr && TREINO_PROG) L.push(['#tabs [data-area=treino]', 'Treino', 'Marque o treino, veja os exercícios do dia e os músculos da semana.']);
  L.push(['#tabs [data-area=evo]', 'Evolução', mod('body') ? 'Os gráficos de tudo ao longo do tempo. Em Medidas, registre o peso e o % de gordura.' : 'Os gráficos de tudo ao longo do tempo.'],
    ['#tabs [data-area=desafios]', 'Perfil', 'Os seus desafios de cada dia, a sua estampa e os seus amigos.'],
    ['#tabs [data-area=ajustes]', 'Ajustes', 'Sua conta, cores e o que acompanhar. Este guia também fica aqui.']);
  return L.filter(([sel]) => visible(document.querySelector(sel)));
}
let guideL = [];
function guideStart() {
  closeSheet(true);
  if (cur.area !== 'hoje' || cur.date !== todayISO()) { cur.area = 'hoje'; cur.date = todayISO(); localStorage.setItem('diario-area', 'hoje'); render(); }
  scrollTo(0, 0); guideL = guideSteps(); guideI = 0; guideShow();
}
function guideShow() {
  if (guideI < 0 || guideI >= guideL.length) return guideEnd();
  const [sel, t, d] = guideL[guideI], el = document.querySelector(sel);
  if (!visible(el)) { guideI++; return guideShow(); }
  if (!el.closest('#tabs')) el.scrollIntoView({block: 'center'});
  let g = $('#guide');
  if (!g) { g = document.createElement('div'); g.id = 'guide'; g.innerHTML = '<div class="g-tip" role="dialog" aria-live="polite"></div>'; document.body.appendChild(g); }
  const last = guideI === guideL.length - 1, one = guideL.length === 1, tip = g.querySelector('.g-tip');
  tip.innerHTML = `<b>${t}</b><div>${d}</div><div class="row" style="margin-top:10px">${last ? '' : '<button class="linkish small" data-action="guide-end">Pular</button>'}<div class="spacer"></div>${one ? '' : `<span class="small muted">${guideI + 1} de ${guideL.length}</span>`}<button class="btn primary sm" data-action="guide-next">${last ? 'Entendi' : 'Próximo'}</button></div>`;
  spotOn(() => document.querySelector(sel), tip);
  popIn(tip);
}
let guideDone = null;
function guideEnd() {
  guideI = -1; spotOff(); $('#guide')?.remove();
  const f = guideDone; guideDone = null;
  S.settings.guided = 1; S.settings.u = now(); save();
  if (f) f();
}
const popIn = tip => { tip.classList.remove('g-pop'); void tip.offsetWidth; tip.classList.add('g-pop'); };

/* ---------- destaque (Gian 28/12: "fica tudo clarinho, só aquele quadrado verde, a pessoa não entende") ----------
   A tela inteira escurece, só o que importa fica claro, com um anel que pulsa e um dedo tocando quando é para tocar.
   get() devolve o elemento (ou null: tudo escuro). Segue o elemento a cada quadro: rolagem, folha abrindo, redesenho. */
let spot = null;
const TAP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11.24V7.5a2.5 2.5 0 0 1 5 0v3.74c1.21-.81 2-2.18 2-3.74C16 5.01 13.99 3 11.5 3S7 5.01 7 7.5c0 1.56.79 2.93 2 3.74z" class="tap-w"/><path d="M18.84 15.87l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6a1.5 1.5 0 0 0-3 0v10.74l-3.43-.72c-.38-.08-.76.04-1.03.3l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.08-.6-.24-1.22-.89-1.58z"/></svg>';
function spotOn(get, tip) {
  let box = $('#spot');
  if (!box) { box = document.createElement('div'); box.id = 'spot'; box.innerHTML = `<div class="g-hole"><i class="g-ring"></i></div><div class="g-tap">${TAP_SVG}</div>`; document.body.appendChild(box); }
  const fresh = !spot;
  spot = {get, tip, box, key: '', moveAt: performance.now(), raf: spot ? spot.raf : 0};
  box.classList.toggle('mv', !fresh);
  if (fresh) spotTick();
}
function spotOff() { if (spot) cancelAnimationFrame(spot.raf); spot = null; $('#spot')?.remove(); }
function spotTick() {
  if (!spot) return;
  spot.raf = requestAnimationFrame(spotTick);
  const {get, tip, box} = spot, el = get(), hole = box.firstChild, tap = box.lastChild, r = el && el.getBoundingClientRect();
  // troca de alvo: desliza por um instante; depois acompanha a rolagem sem atraso
  if (performance.now() - spot.moveAt > 380) box.classList.remove('mv');
  const h = tip.offsetHeight, key = r ? [r.top, r.left, r.width, r.height, h, innerHeight].map(Math.round).join() : 'none,' + h + ',' + innerHeight;
  if (key === spot.key) return;
  spot.key = key;
  box.classList.toggle('all', !r);
  if (!r) { tip.style.top = Math.max(16, (innerHeight - h) / 2) + 'px'; tip.style.bottom = 'auto'; return; }
  const pad = 6, top = Math.max(4, r.top - pad), bot = Math.min(innerHeight - 4, r.bottom + pad), left = Math.max(4, r.left - pad), right = Math.min(innerWidth - 4, r.right + pad);
  Object.assign(hole.style, {top: top + 'px', left: left + 'px', width: Math.max(0, right - left) + 'px', height: Math.max(0, bot - top) + 'px'});
  // o dedo só em alvo pequeno (botão, círculo, aba); num cartão inteiro basta o anel
  const small = r.height <= 80 && r.width <= 240;
  tap.style.display = small ? '' : 'none';
  // ponta do dedo no canto de baixo, para não tampar o que está sendo mostrado
  tap.style.top = Math.min(r.top + r.height * 0.68, innerHeight - 46) + 'px'; tap.style.left = r.left + r.width * 0.84 + 'px';
  // dica embaixo do destaque (com espaço para o dedo), em cima, ou no rodapé se o destaque ocupa a tela
  const gap = small ? 40 : 12, below = bot + gap + h < innerHeight - 8, above = top - 12 - h > 8;
  tip.style.bottom = 'auto';
  tip.style.top = (below ? bot + gap : above ? top - 12 - h : innerHeight - h - 16) + 'px';
}

/* ---------- primeiros dias: o app abre aos poucos (Gian 28/12) ----------
   Só para quem começa agora (S.settings.intro nasce em "Começar"). Hoje abre com a próxima refeição; cada parte
   aparece quando a pessoa faz a coisa anterior, ou no dia seguinte, com uma explicação curta por cima da tela escura.
   Quem já usava não tem intro e vê tudo. "Mostrar tudo" abre o resto de uma vez. Ir para uma aba escondida a abre. */
const INTRO = [
  {k: 'meal', on: () => mod('diet'), tips: [
    ['#view .meal.mc', 'Esta é a sua próxima refeição', 'O app mostra uma de cada vez, com as quantidades do seu plano.'],
    ['#view .meal.mc .food:not(.done) .check', 'Comeu? Marque aqui', 'Toque no círculo de cada alimento depois de comer.'],
    ['#view .meal.mc .food:not(.done) .subs-t', 'Quer trocar?', 'O botão Trocar mostra outras opções parecidas. O × tira o alimento só de hoje.']]},
  {k: 'goals', on: () => mod('diet'), go: () => introFood() > 0, tips: [
    ['#view .goals', 'Suas metas do dia', 'O que você marcou já entrou aqui: quanto comeu e quanto falta até o fim do dia.']]},
  {k: 'alim', on: () => mod('diet'), go: introMealDone, tips: [
    ['#tabs [data-area=alim]', 'Refeição completa. Conheça o Plano', 'Aqui fica o seu plano, que dá para mudar quando quiser. As outras refeições do dia agora aparecem em Hoje.']]},
  {k: 'todo', on: () => mod('water') || mod('gym') || mod('cardio') || mod('supps'), go: () => !mod('diet') || introSt().vis, tips: [
    ['#view .goals .gr-w', 'Água', 'Bebeu? Toque no botão para somar 250 ml.'],
    ['#view .todo .td', 'Tarefas do dia', 'Toque para marcar quando fizer.'],
    ...(TREINO_PROG ? [['#tabs [data-area=treino]', 'Treino', 'A sua divisão da semana e os exercícios de cada dia.']] : [])]},
  {k: 'hub', on: () => mod('diet') && sugState(todayISO()) === 'on', can: () => hubHtml(todayISO()).includes('hub'), go: () => introFood() > (introSt().n || 0), tips: [
    ['#view .hub', 'Sugestões do dia', 'Comeu a mais ou a menos? O app mostra como ainda bater a meta, em gramas.']]},
  {k: 'evo', on: () => true, go: () => introSt().at < todayISO(), tips: [
    ['#tabs [data-area=evo]', 'Evolução', 'Agora que já há registros, aqui ficam os seus gráficos e as suas medidas.']]},
];
function introSt() { return S.settings.intro || {}; }
function introFood() { return Object.values(S.days).reduce((n, d) => n + Object.values(d.meals || {}).reduce((a, x) => a + (x ? x.length : 0), 0), 0); }
function introMealDone() {
  const d = getDay(todayISO());
  return S.settings.meals.some(m => (d.meals[m.id] || []).length && (S.plan.meals[m.id] || []).every(it => (d.meals[m.id] || []).some(e => e.pl === it.id) || skipped(d, m.id, it)));
}
const introOn = () => { const x = S.settings.intro; return !!(x && x.at && !x.done); };
// a parte k ainda está escondida?
const introHid = k => introOn() && !(S.settings.intro.on || []).includes(k);
// falta só a central de sugestões, que espera ter o que sugerir: os primeiros dias já acabaram
const introOnlyHub = () => INTRO.every(p => p.k === 'hub' || S.settings.intro.ok.includes(p.k));
const introArea = a => ({alim: 'alim', treino: 'todo', evo: 'evo', corpo: 'evo'})[a];
function introSave() { S.settings.u = now(); save(); }
function introStart() {
  const x = S.settings.intro; if (!x || x.at) return;
  // sem plano pronto (vai cadastrar o próprio), o Plano já aparece: é lá que a pessoa começa
  const has = mod('diet') && planDayTotal().k;
  x.at = x.last = todayISO(); x.on = has ? ['meal'] : mod('diet') ? ['meal', 'goals', 'alim'] : ['meal', 'goals', 'alim', 'todo']; x.ok = has ? [] : ['meal', 'goals', 'alim'];
}
function introAll() { const x = S.settings.intro; if (!x) return; x.done = 1; introSave(); render(); }
let introTimer = 0;
function introSoon() { clearTimeout(introTimer); if (introOn() && !demo) introTimer = setTimeout(introTick, 650); }
function introTick() {
  if (!introOn() || demo || guideI >= 0 || S.settings.wiz != null || !S.settings.owner || ageGate() || acctGate() || !$('#sheet').hidden) return;
  const x = S.settings.intro;
  if (cur.area === 'alim' && x.ok.includes('alim') && !x.vis) { x.vis = 1; introSave(); }
  if (cur.area !== 'hoje' || cur.date !== todayISO() || document.body.classList.contains('welcome')) return;
  // 1) parte que já apareceu e falta explicar
  const wait = INTRO.find(p => x.on.includes(p.k) && !x.ok.includes(p.k));
  if (wait) {
    guideL = wait.tips.filter(([sel]) => visible(document.querySelector(sel)));
    const fin = () => { x.ok.push(wait.k); x.n = introFood(); if (INTRO.every(p => x.ok.includes(p.k))) x.done = 1; introSave(); if (x.done || introOnlyHub()) render(); else introSoon(); };
    if (!guideL.length) return fin();
    guideDone = fin; guideI = 0; guideShow(); return;
  }
  // 2) próxima parte: aparece quando a pessoa fez o que vem antes, ou num outro dia. O que não usa é pulado
  const next = INTRO.find(p => !x.on.includes(p.k) && !(p.can && p.on() && !p.can())); if (!next && INTRO.some(p => !x.on.includes(p.k))) return; // só faltam as sugestões, e hoje não há nenhuma
  if (!next) { x.done = 1; introSave(); return; }
  if (!next.on()) { x.on.push(next.k); x.ok.push(next.k); introSave(); return introTick(); }
  if (!next.go() && x.last >= todayISO()) return;
  x.on.push(next.k); x.last = todayISO(); introSave(); introNew = next.k; render();
}
let introNew = '';
// depois dos primeiros dias, uma novidade por vez (saíram do cadastro, que ficou mais curto)
const TIPS = [
  {k: 'supps', d: 1, on: () => mod('supps') && !supps().length, t: 'Toma algum suplemento?', x: 'Ele vira uma tarefa do dia, para marcar quando tomar.', y: 'Adicionar'},
  {k: 'carry', d: 2, on: () => mod('diet') && !diaryOnly() && !S.settings.carry, t: 'Equilibrar entre dias', x: 'O que passar ou faltar de carbo e gordura num dia é compensado nos próximos, até 20% por dia. A proteína não muda.', y: 'Ligar'},
  {k: 'price', d: 4, on: () => premium() && mod('diet') && !S.settings.priceOn, t: 'Quer ver quanto custa?', x: 'O app mostra o preço de cada porção, refeição e troca. Começa com preços de São Paulo, e você põe os seus quando quiser.', y: 'Ligar'},
];
function tipCard() {
  const x = S.settings.intro; if (!x || !x.at || !(x.done || introOnlyHub()) || S.demo) return '';
  const t = todayISO(), ans = x.tips || {}, n = daysBetween(x.at, t);
  if (Object.values(ans).includes(t)) return ''; // no máximo uma por dia
  if (!exp('dica')) return '';
  const p = TIPS.find(p => !ans[p.k] && n >= p.d && p.on()); if (!p) return '';
  return `<section class="card tip-card"><h2>${p.t}</h2><div class="small">${p.x}</div>
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn primary sm" data-action="tip" data-k="${p.k}" data-v="1">${p.y}</button><button class="btn sm" data-action="tip" data-k="${p.k}" data-v="">Agora não</button></div></section>`;
}
function tipAnswer(k, yes) {
  const st = S.settings; ((st.intro.tips ||= {}))[k] = todayISO();
  if (yes && k === 'carry') { st.carry = true; st.carryFrom = addDays(todayISO(), -1); carryMemo = {}; }
  if (yes && k === 'price') { st.priceOn = true; st.priceSP ??= true; }
  if (yes && k === 'supps') {
    openSheet(`<h2>Suplemento</h2><div class="field"><label for="tip-supp">Nome e dose</label><input class="input" id="tip-supp" placeholder="ex.: Creatina 5 g"></div>
      <div class="row" style="margin-top:14px"><button class="btn" data-action="close-sheet">Cancelar</button><div class="spacer"></div><button class="btn primary" data-action="tip-supp">Adicionar</button></div>`);
  }
  introSave(); render();
  if (yes && k !== 'supps') toast('Ligado. Para mudar: Plano › Revisar preferências');
}

/* ---------- treino com dados de mentira (Gian 23/12) ----------
   No primeiro acesso (e em Ajustes › Ajuda): o dia inventado da "Ana", para tocar em tudo sem medo de estragar.
   Nada é salvo (save() não grava no aparelho nem na nuvem) e no fim tudo volta como estava.
   Cada passo destaca onde tocar e avança sozinho quando a pessoa faz a ação. */
const DEMO_NOW = 12 * 60 + 10;
let demo = null;
function demoState() {
  const t = todayISO(), st = defaultState(), B = n => 'b:' + n;
  const it = (mid, j, ...opts) => ({id: `${mid}-g${j}`, opts: opts.map(([f, q]) => ({f: B(f), q}))});
  const plan = {id: 'demo', from: addDays(t, -30), name: 'Plano da Ana', u: 1, sugAsk: 1, meals: {
    cafe: [it('cafe', 0, ['pao-de-forma-integral', 50], ['goma-de-tapioca', 40]), it('cafe', 1, ['ovo-frito', 100]), it('cafe', 2, ['aveia-em-flocos', 30]), it('cafe', 3, ['banana-prata', 100], ['maca', 130], ['pera', 130])],
    lanche1: [it('lanche1', 0, ['iogurte-natural-integral', 170]), it('lanche1', 1, ['castanha-de-caju', 15]), it('lanche1', 2, ['pera', 130], ['maca', 130])],
    almoco: [it('almoco', 0, ['salada-de-folhas', 50]), it('almoco', 1, ['brocolis-cozido', 80]), it('almoco', 2, ['arroz-branco-cozido', 120], ['batata-doce-cozida', 160], ['macarrao-cozido', 120]), it('almoco', 3, ['feijao-carioca-cozido', 80]), it('almoco', 4, ['peito-de-frango-grelhado', 110], ['patinho-moido-refogado', 110], ['file-de-tilapia-cozido', 140]), it('almoco', 5, ['azeite-de-oliva', 8])],
    lanche2: [it('lanche2', 0, ['queijo-minas-frescal', 40]), it('lanche2', 1, ['pao-de-forma-integral', 50]), it('lanche2', 2, ['maca', 130], ['banana-prata', 100])],
    jantar: [it('jantar', 0, ['salada-de-folhas', 50]), it('jantar', 1, ['batata-doce-cozida', 150], ['arroz-branco-cozido', 110]), it('jantar', 2, ['file-de-tilapia-cozido', 140], ['peito-de-frango-grelhado', 110]), it('jantar', 3, ['brocolis-cozido', 80]), it('jantar', 4, ['azeite-de-oliva', 8])],
  }};
  Object.assign(st.settings, {owner: 'eu', guided: 1, since: Date.parse(addDays(t, -30) + 'T08:00:00'), u: 1, water: 2500, src: [{id: 'eu', n: 'Eu', w: 'w', bf: 'bfS'}],
    split: {0: '', 1: 'Inferiores', 2: 'Superiores', 3: '', 4: 'Inferiores', 5: 'Superiores', 6: ''}, splitStart: addDays(t, -30), cardioMin: 30, cardioDays: 3, supps: ['Creatina 5 g'],
    gen: {sex: 'f', w: 62, h: 165, born: (+t.slice(0, 4) - 30) + '-05-10', age: 30, goal: 'r-0.5'}, demoSeen: 1, hq: {d: {a: 'nao', at: t, v: 1}, t: {a: 'nao', at: t, v: 1}}});
  st.plan = plan; st.planVers = [];
  const mk = (fid, q, extra = {}) => { const f = food(fid); return {id: uid(), f: f.id, n: f.n, k: f.k, p: f.p, c: f.c, g: f.g, q, ...extra}; };
  // duas semanas perto do plano, com variação; peso caindo devagar
  for (let i = 13; i >= 1; i--) {
    const d = addDays(t, -i), wd = parseISO(d).getDay(), day = {u: 1, meals: {}, water: 2000 + (i % 3) * 250};
    for (const [mid, its] of Object.entries(plan.meals)) day.meals[mid] = its.map((x, j) => mk(x.opts[0].f, Math.round(x.opts[0].q * (1 + ((i * 7 + j * 3) % 5 - 2) * 0.06)), {pl: x.id, oi: 0}));
    day.gym = [1, 2, 4, 5].includes(wd); if (day.gym) day.gymT = st.settings.split[wd];
    if (i % 2) day.cardio = [{id: uid(), t: 'Esteira (caminhada)', min: 30}];
    if (i % 3 === 0) day.w = Math.round((63.4 - (13 - i) * 0.08) * 10) / 10;
    if (i % 6 === 0) day.bfS = Math.round((24.6 - (13 - i) * 0.07) * 10) / 10;
    st.days[d] = day;
  }
  // hoje, 12:10: café com aveia a mais; o lanche da manhã ainda sem marcar
  st.days[t] = {u: 1, water: 750, w: 62.4, meals: {cafe: plan.meals.cafe.map(x => mk(x.opts[0].f, x.id === 'cafe-g2' ? 70 : x.opts[0].q, {pl: x.id, oi: 0}))}};
  st.assess = [{data: addDays(t, -10), src: 'eu', v: {cCintura: 74}}, {data: addDays(t, -3), src: 'eu', v: {cCintura: 73}}];
  return st;
}
const DEMO_STEPS = [
  {t: 'Este é um dia de mentira', d: 'É o dia da Ana, não o seu. Toque onde estiver claro: no fim eu desfaço o que você fizer.', next: 'Começar'},
  {sel: ['#view .ask'], t: 'Já comeu?', d: 'O lanche da manhã passou da hora e ainda não foi marcado. Responda do jeito que quiser.', on: ['ask-ate', 'ask-later', 'ask-no']},
  {sel: ['.hub .comp-o:not(.hide)'], optional: true, t: 'Sugestões do dia', d: 'A Ana comeu mais aveia no café do que o plano previa. Toque na sugestão para voltar à meta.', on: ['comp-add']},
  {sel: ['#view .meal.mc .food:not(.done) .check'], t: 'Marcar o que comeu', d: 'Toque no círculo de um alimento para marcar que comeu.', on: ['eat-item', 'extra-eat']},
  {sel: ['#view .meal.mc .food:not(.done) .x-btn'], t: 'Não vai comer?', d: 'O × tira o alimento só de hoje. O que faltar entra nas sugestões, e o ↺ traz de volta.', on: ['skip-item', 'extra-del', 'extra-out']},
  {sel: ['#view .meal.mc .food:not(.done) .subs-t', '#view .subs'], only: '[data-action=eat-opt], [data-action=auto-swap]', t: 'Trocar um alimento', d: 'Toque em Trocar para ver as opções.', d2: 'Agora escolha uma delas.', on: ['eat-opt', 'auto-swap']},
  {sel: ['#tabs [data-area=alim]', '#subtabs [data-sub=plano]'], t: 'O plano', d: 'Agora toque em Plano.', done: () => cur.area === 'alim' && cur.tab === 'plano'},
  {sel: ['#view [data-action=prefs]'], t: 'Preferências', d: 'Toque em Revisar preferências.', on: ['prefs']},
  {sel: ['#view [data-action=prefs]', '#sheet [data-action=restr-tog][data-k=vegetariano]', '#sheet [data-action=close-sheet].btn.primary'], t: 'Mude uma preferência', d: 'Marque Vegetariano e toque em Pronto. O app mostra como o plano mudaria.', d2: 'Agora toque em Pronto. Só então o app mostra como o plano mudaria.',
    done: () => /muda o seu plano/.test(($('#sheet:not([hidden]) h2') || {}).textContent || ''), pick: () => $('#sheet').hidden ? 0 : $('#sheet [data-k=vegetariano].on') ? 2 : 1},
  {sel: ['#sheet .btn.primary'], free: '#sheet', t: 'Aceitar ou não', d: 'Aceite ou recuse, tanto faz: no fim eu desfaço.', done: () => $('#sheet').hidden},
  {sel: ['#tabs [data-area=evo]', '#view .evo-tile'], t: 'Evolução', d: 'Toque em Evolução e depois num dos quadros.', on: ['evo']},
  {t: 'Pronto!', d: 'Esse é o principal. Agora desfaço tudo o que você fez aqui e volta o seu app.', next: 'Terminar', final: true},
];
function demoStart() {
  closeSheet(true); $('#guide')?.remove(); guideI = -1;
  hubTab = 'macro';
  demo = {saved: JSON.stringify(S), area: cur.area, i: 0, shown: -1};
  S = demoState(); S.demo = true;
  carryMemo = {}; fieldMemo = {}; parMemo = null; miMemo = {}; miDayMemo = {}; compMemo = {}; compCache = {}; stayReset();
  document.body.classList.remove('welcome'); document.body.classList.add('demo');
  cur.area = 'hoje'; cur.date = todayISO(); scrollTo(0, 0); render();
}
function demoEnd(done) {
  if (!demo) return;
  S = JSON.parse(demo.saved); demo = null;
  spotOff(); $('#demo-tip')?.remove();
  document.body.classList.remove('demo');
  // na tela de boas-vindas (ainda sem dados) não grava nada: senão o app pularia as boas-vindas na próxima vez
  if (S.settings.owner) { S.settings.demoSeen = 1; S.settings.guided = 1; S.settings.u = now(); save(); }
  carryMemo = {}; fieldMemo = {}; parMemo = null; miMemo = {}; miDayMemo = {}; compMemo = {}; compCache = {}; stayReset();
  closeSheet(true); cur.area = 'hoje'; cur.date = todayISO(); scrollTo(0, 0); render();
  toast(done ? 'Pronto: desfiz tudo o que você fez no treino' : 'Treino encerrado: desfiz tudo');
}
function demoNext() { if (!demo) return; demo.i++; if (demo.i >= DEMO_STEPS.length) return demoEnd(true); demoPaint(); }
// depois de cada ação: avança se era a que o passo pedia
function demoAfter(act) { if (!demo) return; const st = DEMO_STEPS[demo.i]; if (st && st.on && st.on.includes(act)) setTimeout(demoNext, 350); else demoPaint(); }
function demoPaint() {
  if (!demo) return;
  const st = DEMO_STEPS[demo.i];
  if (st.done && st.done()) return demoNext();
  // o seletor mais adiantado que aparece na tela (ex.: depois de abrir o Plano, destaca a seção)
  let el = null;
  let hq = '';
  if (st.sel) { const order = st.pick ? [st.sel[st.pick()]] : [...st.sel].reverse(); for (const q of order) { const x = [...document.querySelectorAll(q)].find(visible); if (x) { el = x; hq = q; break; } } }
  if (!el && st.optional) return demoNext();
  // rola até o destaque quando o passo começa e sempre que o destaque muda (ex.: marcou Vegetariano → Pronto lá embaixo)
  if (el) { if ((demo.shown !== demo.i || demo.hq !== hq) && !el.closest('#tabs')) el.scrollIntoView({block: 'center', behavior: 'smooth'}); }
  const moved = demo.hq !== hq || demo.shown !== demo.i;
  demo.hq = hq;
  const d = st.d2 && st.sel && hq === st.sel[st.sel.length - 1] ? st.d2 : st.d;
  let tip = $('#demo-tip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'demo-tip'; tip.className = 'g-tip demo-tip'; tip.setAttribute('role', 'dialog'); document.body.appendChild(tip); }
  const n = DEMO_STEPS.length;
  tip.innerHTML = `<div class="dt-top"><span class="eyebrow">Treino · nada fica salvo</span>${st.final ? '' : '<button class="linkish small" data-action="demo-exit">Sair</button>'}</div>
    <b>${st.t}</b><div class="small">${d}</div>
    <div class="row" style="margin-top:10px"><span class="small muted">${demo.i + 1} de ${n}</span><div class="spacer"></div>${st.next ? `<button class="btn primary sm" data-action="demo-next">${st.next}</button>` : '<button class="linkish small" data-action="demo-next">Pular</button>'}</div>`;
  if (moved || !spot) spotOn(() => hq ? [...document.querySelectorAll(hq)].find(visible) || null : null, tip);
  if (demo.shown !== demo.i) { popIn(tip); demo.shown = demo.i; }
}
// no treino só responde o que está claro; tocar no escuro balança a dica (rolar a tela continua valendo)
function demoGuard(ev) {
  if (!demo || !ev.target.closest) return;
  const st = DEMO_STEPS[demo.i], t = ev.target;
  if (!st || t.closest('#demo-tip') || (st.free && t.closest(st.free))) return;
  const inSel = demo.hq && t.closest(demo.hq);
  if (inSel && !(st.only && t.closest('[data-action]') && demo.hq === '#view .subs' && !t.closest(st.only))) return;
  ev.stopPropagation();
  if (ev.type !== 'click') return;
  ev.preventDefault();
  const tip = $('#demo-tip'); if (tip) { tip.classList.remove('g-pop', 'nudge'); void tip.offsetWidth; tip.classList.add('nudge'); }
}
for (const e of ['click', 'pointerdown', 'touchstart']) window.addEventListener(e, demoGuard, {capture: true, passive: e !== 'click'});
function renderWelcome() {
  document.body.classList.add('welcome');
  view.innerHTML = `<div class="home-head"><div class="eyebrow">Bem-vindo</div><h1>Shape Up</h1><div class="muted">${SHAPE_PITCH}</div></div>
  <button class="btn soft wide" data-action="tour">Ver funcionalidades</button>
  <button class="btn soft wide" data-action="demo" style="margin-top:8px">Testar com dados de mentira</button>
  <section class="card">
    <button class="btn primary wide" data-action="owner" data-v="eu">Começar</button>
    <div class="small muted">Você ${acct() ? '' : 'cria a sua conta, '}responde algumas perguntas e o seu plano já sai pronto.</div>
  </section>
  <section class="card">${acct() ? `<h2>Sua conta</h2>
    <div class="small muted" style="margin-bottom:10px">Você entrou como <b>${esc(acct().email || acct().name || 'Google')}</b>. Toque em Começar para montar o app.</div>
    <button class="btn soft wide" data-action="acct-out" style="margin-bottom:0">Sair da conta</button>` : `<h2>Já usa o Shape Up?</h2>
    <div class="small muted" style="margin-bottom:10px">Entre na sua conta e seus dados aparecem aqui.</div>
    <button class="btn soft wide" data-action="acct-open" style="margin-bottom:0">Entrar na minha conta</button>`}
  </section>`;
}
// partes do app que a pessoa usa (Ajustes › O que acompanhar). Sem escolha = ligada
const MODS = [['diet', 'Dieta', 'plano, refeições e calorias'], ['water', 'Água', 'meta diária'], ['supps', 'Suplementos', 'tarefas do dia'], ['micro', 'Micronutrientes', 'fibras, vitaminas e minerais'],
  ['gym', 'Musculação', TREINO_PROG ? 'divisão, músculos e sugestão de treino' : 'treinou ou não, e o tipo'], ['cardio', 'Aeróbico', 'minutos por dia'], ['body', 'Medidas', 'peso, % de gordura, circunferências e dobras']];
const mod = k => (S.settings.mods || {})[k] !== false;
// micronutrientes (Gian 29/12): desligado, somem das telas; o gerador continua escolhendo comida nutritiva, sem comentar
const microOn = () => mod('micro') && mod('diet');
// sem o programador, a aba Treino sai (Gian 28/12, cartão: "Tirar também a aba Treino"): o treino e o aeróbico se marcam em Hoje
const areaOn = k => k === 'alim' ? mod('diet') : k === 'treino' ? TREINO_PROG && (mod('gym') || mod('cardio')) : k === 'corpo' ? mod('body') : true;
const isStandalone = () => !!NAT || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;

/* ---------- país (Gian 24/12: o app começa pelo Brasil; outro país, ou uma versão neutra, troca só isto) ----------
   themes: nome de cada tema de fruta (o id fica, então quem usa um tema continua nele); icons: desenho de outra fruta.
   hard: comida difícil de achar no dia a dia daquele lugar. O app não oferece sozinho (trocas, micronutrientes,
   gerador, "Montar meu dia"), a não ser que a pessoa já coma. A busca continua achando tudo. */
const COUNTRY = 'BR';
const LOCALE = {
  BR: {
    themes: {maca: 'Pitanga', pessego: 'Caju', banana: 'Banana', lima: 'Limão', mirtilo: 'Jabuticaba', uva: 'Açaí'},
    icons: {maca: 'pitanga', uva: 'acai', pessego: 'caju', lima: 'limao', mirtilo: 'jabuticaba'},
    // importado, caro ou de nicho: Gian, "não adianta falar para a pessoa comer blueberry, mirtilo, framboesa"
    hard: /^(mirtilo|blueberry|amora|framboesa|cranberry|groselha|cereja|lichia|pitaia|pitaya|roma\b|damasco|aspargo|alcachofra|broto de alfafa|bertalha|quinoa|macadamia|pistache|avela|noz peca|pecan|kale|edamame|tempeh)|castanha de baru|^baru\b|yacon/,
  },
  // sem dados do lugar: nomes de fruta comuns e nada filtrado
  neutro: {themes: {maca: 'Pitanga', pessego: 'Caju', banana: 'Banana', lima: 'Limão', mirtilo: 'Jabuticaba', uva: 'Açaí'}, icons: {maca: 'pitanga', uva: 'acai', pessego: 'caju', lima: 'limao', mirtilo: 'jabuticaba'}, hard: null},
};
const LOC = LOCALE[COUNTRY] || LOCALE.neutro;
const thName = id => LOC.themes[id] || id;
// a pessoa já come (está no plano ou no diário) conta como fácil de achar para ela
const hardHere = (f, known) => !!(f && LOC.hard && LOC.hard.test(norm(f.n)) && !(known && known.has(f.id)));

/* ---------- aparência: 60% fundo, 30% cor secundária, 10% cor principal ---------- */
// cores de frutas (pedido do Gian, v74)
const TH_P = [['maca', '#d63c3c'], ['pessego', '#f28c62'], ['banana', '#e3b31d'], ['lima', '#78b943'], ['mirtilo', '#4a5bc4'], ['uva', '#7b3fa0']].map(([id, c]) => [id, thName(id), c]);
// cores das versões antigas → fruta mais parecida
const TH_OLD = {verde: 'lima', azul: 'mirtilo', indigo: 'mirtilo', roxo: 'uva', rosa: 'uva', ameixa: 'uva', coral: 'maca', laranja: 'pessego', ambar: 'banana', grafite: 'mirtilo'};
// fundo: [id, nome, fundo claro, cartão claro, fundo escuro, cartão escuro]
const TH_B = [['neutro', 'Cinza', '#f4f5f4', '#ffffff', '#121412', '#1c1f1c'], ['branco', 'Branco', '#ffffff', '#ffffff', '#000000', '#151515'], ['areia', 'Areia', '#f5f1ea', '#fffdf9', '#15130f', '#211e19'],
  ['gelo', 'Gelo', '#eff3f8', '#ffffff', '#0f1318', '#1a1f27'], ['menta', 'Menta', '#edf4ee', '#ffffff', '#0e1510', '#18211a'], ['lavanda', 'Lavanda', '#f3f1f9', '#ffffff', '#131119', '#1e1a26'], ['rose', 'Rosé', '#f8f0f1', '#ffffff', '#170f11', '#231a1c']];
const TH_PRE = [['maca', 'maca', 'rose'], ['pessego', 'pessego', 'areia'], ['banana', 'banana', 'areia'], ['lima', 'lima', 'neutro'],
  ['mirtilo', 'mirtilo', 'gelo'], ['uva', 'uva', 'lavanda']].map(([p, sc, b]) => [thName(p), p, sc, b]);
// desenho da fruta de cada tema (arte/f-*.webp)
const fruitSvg = id => arteImg('f-' + (LOC.icons[id] || id));
const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mixC = (a, b, t) => { const A = hx(a), B = hx(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
const lumC = h => { const [r, g, b] = hx(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const contrastC = (a, b) => { const x = lumC(a), y = lumC(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
// escurece (ou clareia, no escuro) até ler bem sobre o fundo
const fxClara = (c, txt, min) => { let t = .2, r = mixC(c, '#fff6e8', t); while (contrastC(r, txt) < min && t < 1) { t += .02; r = mixC(c, '#fff6e8', t); } return r; };
const readable = (c, on, dark, min = 4.5) => { let t = 0, r = c; while (contrastC(r, on) < min && t < 1) { t += .05; r = mixC(c, dark ? '#ffffff' : '#000000', t); } return r; };
// temas antigos → tema de fruta equivalente
const TH_OLD_PRE = {'azul/azul/gelo': 'mirtilo', 'verde/verde/menta': 'lima', 'coral/laranja/areia': 'pessego', 'roxo/rosa/lavanda': 'uva', 'grafite/azul/branco': 'mirtilo', 'ambar/laranja/areia': 'banana'};
const themeOf = () => {
  const th = S.settings.theme || {}, f = c => TH_OLD[c] || c, mode = th.mode || 'auto';
  const old = TH_PRE.find(x => x[1] === TH_OLD_PRE[[th.p, th.s || th.p, th.b].join('/')]);
  if (old) return {mode, p: old[1], s: old[2], b: old[3]};
  // só os temas prontos (Gian 22/12 tirou o "Personalizar"): quem tinha combinação própria fica com o tema da cor principal
  const pre = TH_PRE.find(x => x[1] === f(th.p || 'lima')) || TH_PRE[3];
  return {mode, p: pre[1], s: pre[2], b: pre[3]};
};
function applyTheme() {
  const th = themeOf(), r = document.documentElement;
  const dark = th.mode === 'dark' || (th.mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const col = id => (TH_P.find(x => x[0] === id) || TH_P[0])[2];
  let bg, card;
  let P = col(th.p), Sc = col(th.s);
  // Mesa posta brasileira: papel cru e cacau, com um pouco da cor da fruta
  const CACAU = '#2b1409', CRU = '#fff6e8', deep = readable(mixC(P, CACAU, .22), CRU, false, 4.5);
  bg = dark ? mixC('#17110d', P, .05) : mixC('#f6ecdd', P, .07); card = dark ? mixC('#241b16', P, .05) : '#fffdf9';
  if (dark && th.p === 'grafite') P = '#c9ced3';
  if (dark && th.s === 'grafite') Sc = '#c9ced3';
  const soft = mixC(card, Sc, dark ? .26 : .2), txt = dark ? '#f6eee4' : CACAU, acc = readable(P, card, dark, 3), vars = {
    // texto e ícone sempre brancos nos botões cheios (Gian 22/12): cor clara como a banana escurece um pouco para o branco aparecer
    // página tingida; dentro dos cartões, o que não se toca fica em cinza neutro (só o que se toca leva a cor)
    '--page': bg, '--bg': mixC(card, txt, dark ? .07 : .06), '--text': txt, '--muted': mixC(txt, card, dark ? .36 : .34),
    // estampas do alto das telas: fundo e --e-pd seguem o tema; folhas e frutas têm cor própria
    '--e-fundo': dark ? mixC(P, '#17110d', .6) : mixC(P, CRU, .48), '--e-tinta': dark ? CRU : CACAU, '--e-pd': mixC(P, CACAU, .78),
    // o que se toca direto no fundo da página (fora de cartão): o mesmo fundo suave, um tom acima do papel
    '--soft-page': mixC(bg, P, dark ? .26 : .24), '--on-soft-page': readable(P, mixC(bg, P, dark ? .26 : .24), dark),
    // faixa de cor cheia: o tema clareado até o texto escuro ficar bem legível, igual nos seis; no escuro, o tema escurecido
    '--fx-c': dark ? mixC('#17110d', readable(P, '#ffffff', false, 2.6), .58) : fxClara(P, txt, 8),
    '--card': card, '--accent-btn': readable(P, '#ffffff', false, 2.6), '--accent': acc, '--accent-strong': readable(P, card, dark),
    '--on-accent': '#ffffff', '--accent-soft': soft, '--sec-strong': readable(Sc, soft, dark),
    // tudo acompanha o tema (Gian 22/12: "não dá pra ter verde, amarelo, cinza, roxo"). Destaque vem da cor principal,
    // de negrito ou de uma caixinha atrás, nunca de outra cor. Só proteína, carbo e gordura têm cor própria.
    // na meta = cor principal; fora da meta = texto com caixinha neutra (o sinal + ou − diz o sentido)
    '--good': readable(P, mixC(card, P, dark ? .2 : .13), dark), '--good-soft': mixC(card, P, dark ? .2 : .13),
    '--warn': txt, '--warn-soft': mixC(card, txt, dark ? .12 : .07), '--bad': txt, '--bad-soft': mixC(card, txt, dark ? .2 : .12),
    // passou da meta: tom mais escuro (no escuro, mais claro) da principal
    '--over': mixC(P, dark ? '#ffffff' : '#000000', .35), '--gym': P,
    // barra do dia: planejado no tom claro, comido no escuro (no modo escuro, a cor cheia)
    '--line': mixC(card, dark ? '#ffffff' : P, dark ? .12 : .18), '--ring': mixC(card, dark ? '#ffffff' : P, dark ? .12 : .14),
    '--bar-off': mixC(card, dark ? '#ffffff' : '#141414', dark ? .16 : .15), '--bar-plan': mixC(card, P, .42), '--bar-ate': dark ? P : mixC(P, '#000000', .18),
    // gráficos com mais de uma linha: tons da principal
    '--series-1': acc, '--series-2': mixC(P, txt, .55), '--series-3': mixC(P, card, .45), '--series-4': mixC(card, txt, .45),
  };
  r.dataset.mode = dark ? 'dark' : 'light';
  for (const [k, v] of Object.entries(vars)) r.style.setProperty(k, v);
  document.querySelectorAll('meta[name=theme-color]').forEach(m => m.content = bg);
  if (NAT) NAT.barra(dark);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme());
/* ---------- o visual de 2027 (Gian 01/01) ----------
   Capa de ponta a ponta, grandes seções em faixas separadas por uma curva em três camadas, com folhas e frutas em cima.
   As peças são as mesmas aquarelas do resto do app. Cada redesenho da tela recria as peças: a animação começa com atraso
   negativo (o tempo do aparelho) e continua de onde estava, sem salto. */
const fxT = () => `-${(performance.now() / 1000).toFixed(1)}s`;
// uma peça presa na borda: desenho, lado, distâncias, largura, giro e ordem (para não balançarem juntas)
const fxPc = (n, lado, x, y, w, r, i) => `<i class="pc ${n.startsWith('folha') ? 'fo' : 'fr'} ${lado === 'left' ? 'pe' : 'pd'}" style="${lado}:${x}px;top:${y}px;width:${w}px;--r:${r}deg;--i:${i};--t:${fxT()}"><b>${arteImg(n)}</b></i>`;
const CAPA_F = {hoje: ['l-heliconia', 'f-banana', 'f-caju'], plano: ['f-maracuja', 'f-pitanga'], card: ['f-manga', 'f-goiaba'], desp: ['f-cacau', 'f-manga'], alim: ['f-goiaba', 'f-abacaxi'], evo: ['l-heliconia', 'l-primavera'], medidas: ['f-goiaba', 'f-mexerica'], treino: ['f-banana', 'f-acerola'], tplano: ['f-caqui', 'f-limao'], ajustes: ['f-morango', 'f-carambola'], desaf: ['l-ipe', 'f-abacaxi']};
const capa = k => {
  const f = CAPA_F[k], p = (...l) => l.map(x => fxPc(...x)).join('');
  return `<div class="capa-p" aria-hidden="true">${k === 'hoje'
    ? p(['folha-1', 'right', -6, 40, 190, 172, 0], ['folha-2', 'right', -20, 10, 170, 142, 1], ['folha-3', 'right', 0, 206, 170, 196, 2], ['folha-1', 'right', -16, 240, 190, 168, 3], ['folha-2', 'left', -14, 250, 130, -24, 4], ['folha-3', 'left', 30, 264, 120, -8, 5], [f[0], 'right', 96, 14, 100, 6, 1], [f[1], 'right', 74, 122, 96, 14, 2], [f[2], 'right', 6, 96, 84, -8, 3])
    : p(['folha-1', 'left', -14, 14, 130, 42, 0], ['folha-2', 'left', -16, 162, 140, -38, 1], ['folha-3', 'left', -24, 86, 90, 2, 2], [f[0], 'left', 14, 48, 76, -8, 1], ['folha-3', 'right', -14, 12, 130, 138, 3], ['folha-1', 'right', -34, 154, 140, 196, 4], ['folha-2', 'right', -24, 86, 90, 178, 5], [f[1], 'right', 14, 46, 78, 8, 2])}</div>`;
};
// a curva: um S deitado, sempre o mesmo, em 390 x 86, e espelhado a cada seção. Cada onda é um desenho parado que só
// inclina (uma ponta sobe, a outra desce): o aparelho move a imagem pronta, sem redesenhar a tela a cada quadro
const fxOnda = (cor, y, s, a) => `<svg class="onda" viewBox="0 0 390 86" preserveAspectRatio="none" style="--s:${s}s;--a:${a}deg;--t:${fxT()}"><path d="M-6 ${15 + y}C80 ${-8 + y} 148 ${1 + y} 202 ${27 + y}S310 ${62 + y} 396 ${35 + y}V${y > 20 ? 112 : 92}H-6z" style="fill:${cor}"/></svg>`;
const FX_PAR = [['f-banana', 'f-caju'], ['f-acerola', 'f-maracuja'], ['f-manga', 'f-pitanga'], ['f-goiaba', 'f-cacau'], ['f-limao', 'f-carambola']];
function fxCorte(i, de, para) {
  // três tons: se a cor forte está de um lado, os do meio fazem a passagem; se não, entram dois tons do tema
  const f = [de, para].includes('var(--fx-c)'), m = q => `color-mix(in srgb, ${de} ${q}%, ${para})`;
  // da capa para a cor cheia os dois tons são parecidos: duas ondas claras no meio deixam a curva aparecer
  const claro = !i && f && document.documentElement.dataset.mode !== 'dark' ? 'color-mix(in srgb, var(--fx-c) 28%, var(--card))' : '';
  const l = i % 2 ? 'left' : 'right', k = i % 2 ? 0 : 180, s = i % 2 ? 1 : -1;
  const ramo = !i && $('#cena .est-b') ? '' : !i ? fxPc('folha-3', 'right', -14, 62, 132, 160, 0) + fxPc('folha-2', 'right', 40, 76, 104, 188, 2)
    : fxPc('folha-2', l, -18, 36, 124, k + s * -30, 0) + fxPc('folha-1', l, -16, 54, 128, k + s * 2, 1) + fxPc('folha-3', l, 46, 54, 100, k + s * -12, 2) + fxPc(FX_PAR[i % 5][0], l, 20, 14, 54, 10 * s, 1);
  return `<div class="fx-c" aria-hidden="true"><div class="ondas"${i % 2 ? ' style="transform:scaleX(-1)"' : ''}>${fxOnda(claro || (f ? m(66) : 'var(--fx-1)'), 0, 15, 2.2)}${fxOnda(claro ? 'color-mix(in srgb, var(--fx-c) 62%, var(--card))' : f ? m(33) : 'var(--fx-2)', 10, 11, -1.7)}${fxOnda(para, 21, 13, 1.4)}</div><div class="ramo">${ramo}</div></div>`;
}
// onde começa uma grande seção (o resto fica junto com o que veio antes)
const FX_FORTE = '.goals.kcal, .summary, .nota-card:not(.proj-card)';
function fxNova(e, a, scr) {
  if (!a || e.matches('.goals.kcal, .hub, .metas-d, .evo-tiles, .nota-card, .summary')) return true;
  if (a.matches(FX_FORTE)) return true; // a seção de cor forte fica sozinha
  if (e.matches('.section-title')) return cur.area === 'hoje' ? a.matches('.hub') : true;
  if (e.matches('.meal')) return a.matches('.hub');
  if (!e.matches('.card')) return false;
  if (scr === 'alim:despensa' && a.parentElement.querySelector('.dp-back')) return a === a.parentElement.querySelector('.dp-back + .card'); // lista de compras: o alto e o resto
  return scr === 'alim:despensa' || cur.area === 'desafios' || scr === 'corpo:dia' && a === a.parentElement.firstElementChild || scr === 'alim:plano' && a.matches('.prefs-btn');
}
// véu: o conteúdo some aos poucos ao chegar no menu do alto, e a cor da faixa, a curva e as folhas continuam passando por
// trás dele (Gian 01/01). Cada faixa tem o seu, da sua cor, preso no alto da tela e recortado nela: só CSS, sem conta na rolagem.
// O recorte é clip-path, nunca overflow: com overflow em volta, o iPhone movia o véu atrasado e deixava o conteúdo à mostra (Gian 02/01)
const VEU = '<div class="veu" aria-hidden="true"><i></i></div>';
// agrupa em faixas o que a tela acabou de desenhar. Roda antes de devolver a posição, para nada andar na tela
const fxOlho = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(x => x.target.classList.toggle('fx-para', !x.isIntersecting)), {rootMargin: '80px'}) : null;
function faixas() {
  const cp = $('#cena .capa') || view.querySelector(':scope > .home-head.capa'), R = document.documentElement;
  view.classList.remove('v-in', 'v-in-l', 'v-in-r'); // senão as peças novas entrariam de novo a cada toque
  view.classList.toggle('faixas', !!cp); document.body.classList.toggle('com-capa', !!cp);
  fxOlho?.disconnect(); if (!cp) return altoCor();
  const scr = screenKey(), G = []; let ant = null;
  const L = [...view.children].filter(e => !e.matches('.home-head'));
  { const t = $('#cena .capa > span'), h = L[0]?.matches('.card') && L[0].querySelector(':scope > h2'); if (t && h && h.textContent.trim() === t.textContent.trim()) h.remove(); } // o nome já está na capa
  for (const e of L) { if (fxNova(e, ant, scr)) G.push([]); G[G.length - 1].push(e); ant = e; }
  let tom = 0;
  const veu = cur.area === 'hoje' && cur.date === todayISO() ? '' : VEU; view.classList.toggle('com-veu', !!veu);
  const C = G.map((g, i) => {
    const so = g.filter(e => e.matches('.card, .hub, .meal, .evo-tiles')), livre = so.length === 1 && so[0].matches('.card, .hub') && !g.some(e => e.matches('.section-title')) ? so[0] : null;
    const forte = g.length === 1 && (g[0].matches(FX_FORTE) || !i && !!g[0].querySelector('.pl-mac'));
    livre?.classList.add('livre'); if (forte) g[0].classList.add('cheia');
    return forte ? 'var(--fx-c)' : tom++ % 2 ? 'var(--fx-b)' : 'var(--fx-a)';
  });
  G.forEach((g, i) => {
    const s = document.createElement('div'); s.className = 'fx'; s.style.setProperty('--f', C[i]);
    s.innerHTML = '<div class="fx-f"></div>' + fxCorte(i, i ? C[i - 1] : 'var(--e-fundo)', C[i]) + veu; s.append(...g); view.append(s);
  });
  { const t = $('#cena .est-t'), s = view.querySelector('.fx-c'); if (t && s) s.after(t); } // a conta da estampa fica embaixo da curva
  document.body.style.setProperty('--fim', C[C.length - 1] || 'var(--page)');
  if (fxOlho) document.querySelectorAll('.capa-p, .fx-c, #view .bandeiras').forEach(e => fxOlho.observe(e));
  view.querySelector('.bandeiras')?.style.setProperty('--t', fxT()); altoCor();
}
// o iPhone pinta a faixa do relógio com a cor de fundo da página: ela acompanha a faixa que está no alto da tela
function altoCor() {
  if (lockY != null) return;
  const R = document.documentElement, com = document.body.classList.contains('com-capa'); let c = com ? 'var(--e-fundo)' : '';
  if (com) for (const f of view.querySelectorAll(':scope > .fx')) { if (f.getBoundingClientRect().top > 42) break; c = f.style.getPropertyValue('--f'); }
  if (R.dataset.alto !== c) { R.dataset.alto = c; R.style.backgroundColor = c; R.style.setProperty('--alto', c); }
  const cor = com ? getComputedStyle(R).backgroundColor : getComputedStyle(R).getPropertyValue('--page').trim();
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { if (m.content !== cor) m.content = cor; });
  if (estMinha && com && cur.area === 'desafios') estMinha.some();
}
// a capa passa por baixo da data e das seções
const altoTop = () => document.documentElement.style.setProperty('--hh', $('.top').offsetHeight + 'px');
if ('ResizeObserver' in window) new ResizeObserver(altoTop).observe($('.top'));
addEventListener('scroll', altoCor, {passive: true});
// alto de cada seção (Gian 28/12: as subpáginas também); rola junto com a tela
const CAPA_T = {'alim:plano': ['plano', 'Meu plano'], 'alim:cardapio': ['card', 'Cardápio'], 'alim:despensa': ['desp', 'Despensa'], 'alim:alimentos': ['alim', 'Alimentos'], 'treino:dia': ['treino', 'Treino'], 'treino:plano': ['tplano', 'Plano'], corpo: ['medidas', 'Medidas'], evo: ['evo', 'Evolução'], ajustes: ['ajustes', 'Ajustes'], 'desafios:meus': ['desaf', 'Desafios'], 'desafios:desafios': ['desaf', 'Desafios']};
function areaScene() {
  const c = CAPA_T[cur.area] || CAPA_T[cur.area + ':' + cur.tab];
  if (cur.area === 'desafios' && cur.tab === 'meus') return estHtml();
  return c ? `<div class="capa">${VEU}${capa(c[0])}<span>${c[1]}</span></div>` : '';
}
function themeCard() {
  const th = themeOf(), col = id => (TH_P.find(x => x[0] === id) || TH_P[3])[2];
  const pre = TH_PRE.find(([, p, sc, b]) => th.p === p && th.s === sc && th.b === b);
  return `<section class="card"><h2>Aparência</h2>
    <div class="seg th-modes" role="group" aria-label="Modo">${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']].map(([k, l]) => `<button class="${th.mode === k ? 'on' : ''}" data-action="theme" data-k="mode" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="th-fruits">${TH_PRE.map(([n, p, sc, b]) => { const on = pre && pre[0] === n; return `<button class="th-f ${on ? 'on' : ''}" style="--c:${col(p)}" data-action="theme-pre" data-p="${p}" data-s="${sc}" data-b="${b}" aria-pressed="${!!on}">${fruitSvg(p)}<span>${n}</span></button>`; }).join('')}</div></section>`;
}
// ícones das abas: pincelada de uma cor só, a do tema (máscara arte/abas.webp, na ordem de ABAS). Os outros são de traço
const ABAS = ['hoje', 'alim', 'evo', 'treino', 'ajustes', 'desafios'];
const ICONS = {
  cadeado: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.8"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  estrela: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  alerta: '<path d="M12 4.2 3.6 18.6a1 1 0 0 0 .9 1.5h15a1 1 0 0 0 .9-1.5zM12 10v4.2"/><path stroke-width="2.4" d="M12 17v.01"/>',
  volta: '<path d="M8.5 4 4 8.5 8.5 13M4.5 8.5H14a5.5 5.5 0 0 1 0 11h-3.5"/>',
  troca: '<path d="M4 7.5h15M15 3.5l4 4-4 4M20 16.5H5M9 12.5l-4 4 4 4"/>',
  mic: '<rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6"/>',
  camera: '<path d="M3.5 9a2 2 0 0 1 2-2h2l1.4-2.2A1.7 1.7 0 0 1 10.3 4h3.4a1.7 1.7 0 0 1 1.4.8L16.5 7h2a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.6"/>',
  corpo: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.5 10.5a3.5 3.5 0 0 1 7 0M12 10.5l1.7-1.9"/>',
  barcode: '<path d="M3.5 5v14M9.5 5v14M16 5v14"/><path stroke-width="3" stroke-linecap="butt" d="M6.6 4.1v15.8M20 4.1v15.8"/><path stroke-width="1.2" d="M12.8 5v14"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 9h8M8 12h8M8 15h5"/>',
};
const icon = k => ABAS.includes(k) ? `<i class="aba" aria-hidden="true" style="--p:${ABAS.indexOf(k) * 20}%"></i>` : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k] || ''}</svg>`;
// botão de troca da linha do alimento: setas e a palavra, embaixo das gramas, sem o número de opções (Gian 29/12: "é
// difícil entender que a pecinha do trocar é de trocar mesmo"; escolheu a opção 2 de 4)
const trocaBtn = (act, k, on) => `<button class="subs-t ${on ? 'on' : ''}" data-action="${act}" data-k="${k}" aria-expanded="${!!on}">${icon('troca')}Trocar</button>`;
// linha do alimento sem poluição (Gian 29/12: "um alimento super poluído, de nome longo, pra gente se preparar"): nome em
// até 2 linhas, gramas e kcal embaixo, e uma linha só de botões, Trocar e Desfazer iguais, com os avisos depois deles
const foodActs = (swap, undo, tags) => swap || undo || tags ? `<div class="food-acts">${swap || ''}${undo ? `<button class="subs-t undo" ${undo}>${icon('volta')}Desfazer</button>` : ''}${tags || ''}</div>` : '';
// <details> que continuam abertos quando a tela redesenha
const keepOpen = new Set();

/* ---------- primeira vez: instalar na tela de início ---------- */
let installEvt = null, installDone = false;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (!S.settings.owner) render(); });
window.addEventListener('appinstalled', () => { installDone = true; installEvt = null; if (!S.settings.owner) render(); });
// ?instalar abre a tela de instalar mesmo para quem já usa no navegador (bom para mandar o link)
const forceInstall = () => /[?&]instalar\b/.test(location.search);
function deviceInfo() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  // Android: link aberto pelo WhatsApp, Gmail etc. abre numa aba do próprio app (Custom Tab), onde não há instalar;
  // o sinal é o referrer android-app://pacote
  const ctab = android && /^android-app:\/\//.test(document.referrer) && !/com\.android\.chrome/.test(document.referrer);
  const inApp = ctab || /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|TikTok|musical_ly|GSA\//.test(ua);
  const ipad = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const sv = +((/Version\/(\d+)/.exec(ua) || [])[1] || 0);
  let br = 'outro';
  if (ios) br = /CriOS/.test(ua) ? 'chrome' : /FxiOS/.test(ua) ? 'firefox' : /EdgiOS/.test(ua) ? 'edge' : /OPiOS|OPT\//.test(ua) ? 'opera' : /Safari/.test(ua) ? 'safari' : 'outro';
  else if (android) br = /SamsungBrowser/.test(ua) ? 'samsung' : /MiuiBrowser|XiaoMi\/MiuiBrowser/.test(ua) ? 'xiaomi' : /Firefox/.test(ua) ? 'firefox' : /OPR\/|Opera/.test(ua) ? 'opera' : /EdgA/.test(ua) ? 'edge' : /Chrome/.test(ua) ? 'chrome' : 'outro';
  else br = /Edg\//.test(ua) ? 'edge' : /Chrome/.test(ua) ? 'chrome' : /Firefox/.test(ua) ? 'firefox' : /Safari/.test(ua) ? 'safari' : 'outro';
  const xiaomi = /Xiaomi|Redmi|POCO|MIUI|HyperOS/i.test(ua);
  const os = ios ? 'iPhone' : android ? (xiaomi ? 'Android (Xiaomi)' : /SM-|Samsung/i.test(ua) ? 'Android (Samsung)' : 'Android') : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'computador';
  const BRN = {safari: 'Safari', chrome: 'Chrome', firefox: 'Firefox', edge: 'Edge', opera: 'Opera', samsung: 'Samsung Internet', xiaomi: 'navegador da Xiaomi', outro: 'navegador'};
  return {ios, android, inApp, br, xiaomi, os, brName: BRN[br], mobile: ios || android, ipad, sv};
}
// desenhos simples de onde tocar (não são prints de verdade: valem para qualquer versão parecida)
const ILL = (() => {
  const W = 280, sv = (h, body) => `<svg class="ill" viewBox="0 0 ${W} ${h}" role="img" aria-hidden="true"><rect width="${W}" height="${h}" rx="14" class="i-bg"/>${body}</svg>`;
  const ln = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="7" rx="3.5" class="i-ln"/>`;
  const dots = (cx, cy, v) => [-6, 0, 6].map(d => v ? `<circle cx="${cx}" cy="${cy + d}" r="2" class="i-ink"/>` : `<circle cx="${cx + d}" cy="${cy}" r="2" class="i-ink"/>`).join('');
  const share = (x, y) => `<path d="M${x} ${y - 7}v10M${x - 4} ${y - 3}l4-4 4 4M${x - 6} ${y - 1}h-1.5v9h15v-9H${x + 6}" class="i-st"/>`;
  const plus = (x, y) => `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" rx="3.5" class="i-st"/><path d="M${x} ${y - 3.5}v7M${x - 3.5} ${y}h7" class="i-st"/>`;
  const row = (y, txt, icon, hl) => `<rect x="44" y="${y}" width="192" height="26" rx="8" class="i-cd${hl ? ' i-hl' : ''}"/>${txt ? `<text x="58" y="${y + 17}" class="i-tx">${txt}</text>` : ln(58, y + 10, 90)}${icon || ''}`;
  const url = 'gianmariaparadisi.github.io';
  const home = sv(96, [0, 1, 2, 3, 4].map(i => `<rect x="${28 + i * 48}" y="20" width="36" height="36" rx="9" class="${i === 2 ? 'i-hl i-cd' : 'i-ln'}"/>`).join('') +
    `<image href="icon-192.png" x="124" y="20" width="36" height="36" clip-path="inset(0 round 9px)"/><text x="142" y="74" class="i-tx" text-anchor="middle">Shape Up</text>`);
  return {
    // iPhone (Safari): barra de baixo com o endereço e o ⋯
    iBar: sv(84, ln(16, 12, 150) + ln(16, 25, 110) + `<circle cx="30" cy="58" r="15" class="i-cd"/><path d="M33 52l-6 6 6 6" class="i-st"/><rect x="52" y="43" width="174" height="30" rx="15" class="i-cd"/><text x="139" y="62" class="i-tx i-sm" text-anchor="middle">${url}</text><circle cx="250" cy="58" r="15" class="i-cd i-hl"/>${dots(250, 58)}`),
    iMenu: sv(100, row(10, '', '') + row(40, 'Compartilhar', share(222, 53), true) + row(70, '', '')),
    iSheet: sv(100, row(10, '', '') + row(40, '', '') + row(70, 'Adicionar à Tela de Início', plus(222, 83), true).replace('width="192"', 'width="192"')),
    iAdd: sv(108, `<text x="18" y="24" class="i-tx i-mu">Cancelar</text><rect x="196" y="9" width="70" height="22" rx="11" class="i-cd i-hl"/><text x="231" y="24" class="i-tx i-b" text-anchor="middle">Adicionar</text>
      <image href="icon-192.png" x="18" y="40" width="30" height="30" clip-path="inset(0 round 7px)"/><text x="58" y="60" class="i-tx">Shape Up</text>
      <text x="18" y="93" class="i-tx">Abrir como app</text><rect x="224" y="80" width="40" height="22" rx="11" class="i-on"/><circle cx="253" cy="91" r="9" class="i-knob"/>`),
    // Android (Chrome): barra de cima com o ⋮
    aBar: sv(84, `<rect x="16" y="14" width="214" height="30" rx="15" class="i-cd"/><text x="123" y="33" class="i-tx i-sm" text-anchor="middle">${url}</text><circle cx="254" cy="29" r="15" class="i-cd i-hl"/>${dots(254, 29, true)}` + ln(16, 56, 150) + ln(16, 69, 110)),
    aMenu: sv(100, row(10, '', '') + row(40, 'Instalar app', `<path d="M222 47v10M218 53l4 4 4-4M215 60h14" class="i-st"/>`, true) + row(70, '', '')),
    aDlg: sv(96, `<rect x="30" y="10" width="220" height="76" rx="14" class="i-cd"/><image href="icon-192.png" x="46" y="22" width="26" height="26" clip-path="inset(0 round 6px)"/><text x="82" y="40" class="i-tx i-b">Instalar app?</text>
      <text x="150" y="72" class="i-tx i-mu" text-anchor="end">Cancelar</text><rect x="164" y="57" width="74" height="22" rx="11" class="i-cd i-hl"/><text x="201" y="72" class="i-tx i-b" text-anchor="middle">Instalar</text>`),
    // dentro de outro app (Instagram, WhatsApp…): ⋯ ou ⋮ em cima e "abrir no navegador"
    inApp: android => sv(108, `<rect x="0" y="0" width="${W}" height="34" rx="14" class="i-cd"/><text x="18" y="22" class="i-tx">✕</text><text x="140" y="22" class="i-tx i-sm" text-anchor="middle">${url}</text><circle cx="258" cy="17" r="12" class="i-hl i-cd"/>${dots(258, 17, android)}` +
      row(46, '', '') + row(76, android ? 'Abrir no Chrome' : 'Abrir no navegador', `<path d="M216 85h8v8M224 85l-9 9" class="i-st"/>`, true)),
    home,
  };
})();
const istep = (n, txt, ill) => `<div class="ist-s"><div class="ist-n">${n}</div><div class="ist-b"><div class="ist-t">${txt}</div>${ill || ''}</div></div>`;
const SHAPE_HTTPS = location.origin + location.pathname.replace(/index\.html$/, '');
// iPhone: o esquema x-safari-https abre o Safari em alguns apps (o Instagram costuma bloquear); Android: intent para o Chrome
const openOut = d => { const host = SHAPE_HTTPS.replace(/^https?:\/\//, ''); return d.ios ? `x-safari-https://${host}` : `intent://${host}#Intent;scheme=https;package=com.android.chrome;end`; };
function installSteps(d, noBtn) {
  const last = n => istep(n, 'Abra o <b>Shape Up</b> pelo ícone novo na tela de início.', ILL.home);
  if (d.inApp) {
    const host = SHAPE_HTTPS.replace(/^https?:\/\//, '');
    const btn = noBtn ? '' : d.ios ? `<a class="btn primary wide" href="x-safari-https://${host}">Abrir no Safari</a>` : `<a class="btn primary wide" href="intent://${host}#Intent;scheme=https;package=com.android.chrome;end">Abrir no Chrome</a>`;
    return `<p style="margin-top:0">Você abriu o link dentro de outro app (Instagram, WhatsApp…). Ali não dá para instalar: abra no ${d.ios ? 'Safari' : 'Chrome'}.</p>${btn}
      <div class="ist">${istep(1, `Se o botão não abrir, toque em <b>${d.ios ? '⋯' : '⋮'}</b> no canto de cima.`, '')}${istep(2, `Escolha <b>${d.ios ? 'Abrir no navegador' : 'Abrir no Chrome'}</b> (ou <b>Abrir no ${d.ios ? 'Safari' : 'navegador'}</b>).`, ILL.inApp(d.android))}${istep(3, 'Lá, siga os passos que vão aparecer.', '')}</div>`;
  }
  // Safari antes do 26: o Compartilhar já fica na barra de baixo, sem o ⋯
  if (d.ios && d.br === 'safari' && d.sv && d.sv < 26) return `<div class="ist">${istep(1, 'Toque em <b>Compartilhar</b> (quadrado com seta), na barra de baixo.', ILL.iMenu)}
    ${istep(2, 'Role a lista e toque em <b>Adicionar à Tela de Início</b>.', ILL.iSheet)}
    ${istep(3, 'Toque em <b>Adicionar</b>.', ILL.iAdd)}${last(4)}</div>`;
  if (d.ios && d.br === 'safari') return `<div class="ist">${istep(1, 'Toque no <b>⋯</b> ao lado do endereço, embaixo, à direita. (Se o seu Safari mostra o botão <b>Compartilhar</b> na barra de baixo, toque nele e pule para o passo 3.)', ILL.iBar)}
    ${istep(2, 'Toque em <b>Compartilhar</b>.', ILL.iMenu)}
    ${istep(3, 'Role a lista (ou toque em <b>Ver mais</b>) e toque em <b>Adicionar à Tela de Início</b>.', ILL.iSheet)}
    ${istep(4, 'Deixe ligado <b>Abrir como app</b> e toque em <b>Adicionar</b>.', ILL.iAdd)}${last(5)}</div>`;
  if (d.ios) return `<p style="margin-top:0">No iPhone, o jeito mais garantido é pelo <b>Safari</b>. <button class="linkish" data-action="copy-link">Copiar link</button> e cole no Safari, ou tente aqui mesmo:</p>
    <div class="ist">${istep(1, 'Toque em <b>Compartilhar</b> (quadrado com seta), na barra do endereço ou no menu <b>⋯</b>.', ILL.iMenu)}${istep(2, 'Toque em <b>Adicionar à Tela de Início</b> e em <b>Adicionar</b>.', ILL.iSheet)}${last(3)}</div>`;
  if (d.br === 'xiaomi') return `<p style="margin-top:0">O navegador da Xiaomi não instala bem apps da web. Use o <b>Chrome</b>:</p><a class="btn primary wide" href="intent://${SHAPE_HTTPS.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end">Abrir no Chrome</a>
    <div class="ist">${istep(1, 'No Chrome, toque em <b>⋮</b>.', ILL.aBar)}${istep(2, 'Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).', ILL.aMenu)}${istep(3, 'Se o ícone não aparecer: Configurações › Apps › Chrome › Outras permissões › ligue <b>Atalhos na tela inicial</b>.', '')}</div>`;
  if (d.br === 'samsung') return `<div class="ist">${istep(1, 'Toque no menu <b>≡</b> (embaixo, à direita) ou no ícone de instalar na barra do endereço.', '')}${istep(2, 'Toque em <b>Adicionar página a</b> › <b>Tela inicial</b> (ou <b>Instalar</b>).', '')}${last(3)}</div>`;
  if (d.android) return `<div class="ist">${istep(1, 'Toque no menu <b>⋮</b>, em cima à direita.', ILL.aBar)}${istep(2, 'Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).', ILL.aMenu)}${istep(3, 'Confirme em <b>Instalar</b>.', ILL.aDlg)}${last(4)}</div>${d.br !== 'chrome' ? '<p class="small muted">Se não achar a opção, abra o link no <b>Chrome</b>.</p>' : ''}`;
  if (d.br === 'safari') return `<ol><li>No menu <b>Arquivo</b>, escolha <b>Adicionar ao Dock</b>.</li><li>Abra o Shape Up pelo Dock.</li></ol>`;
  return `<ol><li>Na barra do endereço, clique no ícone de <b>instalar</b> (monitor com seta), ou no menu <b>⋮</b> › <b>Transmitir, salvar e compartilhar</b> › <b>Instalar página como app</b>.</li><li>Abra o Shape Up pela janela que abrir (ou pelo menu de apps).</li></ol>`;
}
function renderInstall() {
  document.body.classList.add('welcome');
  const d = deviceInfo(), one = installEvt && !d.inApp;
  const head = `<div class="home-head"><div class="eyebrow">Bem-vindo</div><h1>Shape Up</h1><div class="muted">${SHAPE_PITCH}</div></div>`;
  const stay = `<button class="btn wide big stay" data-action="browser-ok">Continuar no navegador mesmo assim</button>`;
  if (installDone) {
    view.innerHTML = `${head}<section class="card"><h2 style="margin-top:0">Pronto, instalado ✓</h2>
      <p style="margin:0">O <b>Shape Up</b> está na sua tela de início. Abra por lá.</p></section>${stay}`;
    return;
  }
  // tela com duas escolhas claras (pedido do Gian): instalar no topo, continuar no navegador no fim; o passo a passo fica recolhido
  // iPhone no Safari: a Apple não deixa um site se instalar sozinho; o máximo é apontar o botão na tela
  const point = d.ios && d.br === 'safari' && !d.inApp && !d.ipad;
  const more = (label, body) => `<details class="ist-d"><summary>${label}</summary><div class="ist-in">${body}</div></details>`;
  const top = one
    ? `<button class="btn primary wide big" data-action="install-now">Instalar no celular</button>
       <div class="small muted ist-note">Um toque e confirme em <b>Instalar</b>. O ícone aparece na tela de início.</div>
       ${more('Não funcionou? Ver o passo a passo', installSteps(d))}`
    : d.inApp
      ? `<a class="btn primary wide big" href="${openOut(d)}">Abrir no ${d.ios ? 'Safari' : 'Chrome'} para instalar</a>
         <div class="small muted ist-note">Você abriu o link dentro de outro app (Instagram, WhatsApp…), e ali não dá para instalar.</div>
         ${more('O botão não abriu? Ver como fazer', installSteps(d, true))}`
      : `<details class="ist-d main"><summary class="btn primary wide big">Instalar no celular</summary>
          <div class="ist-in"><div class="small muted">${esc(d.os)} · ${esc(d.brName)} · fica com ícone na tela de início, em tela cheia</div>${installSteps(d)}
          <button class="btn soft sm" data-action="copy-link" style="margin-top:6px">Copiar link</button></div></details>
         ${point ? `<div class="ipoint ${d.sv >= 26 ? 'r' : 'c'}" aria-hidden="true"><span>${d.sv >= 26 ? 'Comece tocando no ⋯' : 'Comece tocando em Compartilhar'}</span><i></i></div>` : ''}`;
  view.innerHTML = `${head}<div class="inst">${top}</div>
  <button class="btn soft wide" data-action="tour">Ver funcionalidades</button>
  ${d.ios ? '<div class="small muted ist-note">Já usa no navegador? Entre com a mesma conta no app instalado e tudo aparece lá.</div>' : ''}
  ${stay}<div style="height:${point ? 90 : 24}px"></div>`;
}

/* ---------- idade (Gian 23/12): só maiores de 18 ----------
   Quem começa responde a data de nascimento antes de tudo. Quem já usa e não tem a data salva vê só essa pergunta
   (nada muda no que já registrou). Menor de 18 vê o app fechado, só com apagar os dados. */
function renderBorn() {
  document.body.classList.add('welcome');
  const g = S.settings.gen || {}, old = S.settings.wiz == null;
  view.innerHTML = `<div class="home-head"><div class="eyebrow">${old ? 'Falta uma coisa' : 'Antes de começar'}</div><h1>Sua data de nascimento</h1><div class="muted">${MSG_AGE}</div></div>
  <section class="card">
    <div class="field"><label for="ag-born">Nascimento${!g.born && g.age ? ` <span class="muted">(antes: ${g.age} anos)</span>` : ''}</label><input class="input" id="ag-born" type="date" max="${todayISO()}" value="${bornOk(g) ? g.born : ''}"></div>
    ${old ? '<div class="small muted" style="margin-top:6px">Nada do que você já registrou muda.</div>' : ''}
    <button class="btn primary wide" style="margin-top:12px" data-action="age-ok">Continuar</button>
  </section>`;
}
function renderMinor() {
  document.body.classList.add('welcome');
  view.innerHTML = `<div class="home-head"><div class="eyebrow">Shape Up</div><h1>Só para maiores de 18 anos</h1><div class="muted">${MSG_AGE} Por isso, ele fica fechado neste aparelho.</div></div>
  <section class="card"><h2>Seus dados</h2>
    <div class="small muted" style="margin-bottom:10px">Você pode apagar tudo o que está aqui${acct() ? ' e na sua conta' : ''}. Se quiser uma cópia antes, <a href="${HELP_URL}" target="_blank" rel="noopener">escreva para o suporte</a>.</div>
    <button class="btn soft wide" data-action="age-del">Apagar meus dados</button>
    ${acct() ? '<button class="btn soft wide" style="margin-top:8px" data-action="acct-del">Apagar a conta</button>' : ''}
  </section>
  <button class="linkish small" data-action="age-fix" style="margin:4px 6px">Corrigir a data de nascimento</button>`;
}
// apaga o aparelho e, com conta, as partes da conta; depois volta para as boas-vindas
async function wipeAll() {
  const a = acct();
  if (a && !a.out) {
    try {
      await acctClear(a);
    } catch (e) { toast('Não consegui apagar da conta: ' + errTxt(e) + '. Tente de novo.'); return; }
  }
  return wipeLocal();
}

/* ---------- primeira vez: passo a passo ---------- */
function wizSteps() {
  // treino antes da dieta: o gasto e o horário do treino entram no plano alimentar
  // (28/12) equilibrar, preços, água e suplementos saíram daqui: a água sai do peso e o resto o app oferece depois (TIPS)
  const st = ['about', 'mods'];
  if (mod('diet')) st.push('hq');
  if (TREINO_PROG ? mod('gym') || mod('cardio') : mod('cardio')) st.push('train');
  if (mod('diet')) st.push('restr', 'diet');
  return [...st, 'done'];
}
let wizManual = {};
function renderWizard() {
  document.body.classList.add('welcome');
  const steps = wizSteps(), i = Math.min(S.settings.wiz, steps.length - 1), k = steps[i], st = S.settings, g = st.gen || {};
  const nav = (next = 'Próximo', act = 'wiz-next') => `<div class="row" style="margin-top:16px">${i ? '<button class="btn" data-action="wiz-back">Voltar</button>' : ''}<div class="spacer"></div><button class="btn primary" data-action="${act}">${next}</button></div>`;
  const tot = planDayTotal();
  const wizBl = k === 'diet' ? (hqState('d') === 'ok' ? genBlock(g) : {k: 'hq', msg: HQ.d.no}) : null;
  let body = '';
  // o plano nasce aqui, com as respostas de antes (Gian 28/12)
  if (k === 'diet' && !tot.k && !wizManual.diet && !wizBl) body = `<div class="wiz-plan">${genPreviewHtml(wizPlan().draft, true)}</div>
    <div class="row" style="margin-top:16px"><button class="btn" data-action="wiz-back">Voltar</button><div class="spacer"></div><button class="linkish small" data-action="wiz-man" data-k="diet" data-v="1">Já tenho o meu, quero cadastrar</button></div>`;
  else if (k === 'hq') { const a = hqState('d'); body = `<h2>Alguma destas situações vale para você?</h2>
    <ul class="hq-l">${HQ.d.q.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <button class="btn soft wide" data-action="wiz-hq" data-v="sim">${a === 'no' ? '✓ ' : ''}Sim, alguma delas</button>
    <button class="btn soft wide" style="margin-top:8px" data-action="wiz-hq" data-v="nao">${a === 'ok' ? '✓ ' : ''}Nenhuma delas</button>
    <div class="small muted" style="margin-top:10px">O app guarda só a resposta, nunca qual situação.</div>
    <div class="row" style="margin-top:16px"><button class="btn" data-action="wiz-back">Voltar</button></div>`; }
  else if (k === 'about') body = `<h2>Sobre você</h2><div class="small muted" style="margin-bottom:10px">Serve para calcular o gasto de energia, a água e o plano. Fica guardado na sua conta.</div>
    ${aboutFields(g)}
    <div class="grid2" style="margin-top:4px">
      <div class="field" style="grid-column:1/-1"><label for="pg-goal">Objetivo</label>${goalSel(g)}</div>
      <div class="field"><label for="pg-tr">Treino normalmente às</label><input class="input" type="time" id="pg-tr" value="${g.tr || ''}"></div>
      <div class="field"><label for="pg-wake">Acordo às</label><input class="input" type="time" id="pg-wake" value="${g.wake || '07:00'}"></div>
      <div class="field"><label for="pg-sleep">Durmo às</label><input class="input" type="time" id="pg-sleep" value="${g.sleep || '23:00'}"></div>
    </div>${nav('Próximo', 'wiz-about')}`;
  else if (k === 'mods') body = `<h2>O que você quer acompanhar?</h2><div class="small muted" style="margin-bottom:10px">Dá para mudar depois em Ajustes.</div>
    ${MODS.map(([m, l, d]) => `<label class="row mod-row"><input type="checkbox" data-mod="${m}" ${mod(m) ? 'checked' : ''} ${m === 'micro' && !mod('diet') ? 'disabled' : ''}><span><b>${l}</b><br><span class="small muted">${d}</span></span></label>`).join('')}${nav()}`;
  else if (k === 'diet') body = `<h2>Plano alimentar</h2>
    ${tot.k ? `<div class="daystat ok">✓ Plano pronto: ${fmt0(tot.k)} kcal · ${LM.p} ${fmt0(tot.p)} · ${LM.c} ${fmt0(tot.c)} · ${LM.g} ${fmt0(tot.g)} g em ${st.meals.length} refeições</div><div class="small muted" style="margin-top:6px">Fica em Plano › Meu plano: toque em Editar em cada refeição para mudar.</div>
      <div class="row wrap" style="margin-top:10px;gap:8px"><button class="btn soft sm" data-action="plan-gen">Gerar de novo</button></div>${nav()}`
    : wizManual.diet ? `<div class="small">Combinado. Ao terminar, abra <b>Plano</b> e toque em <b>Editar</b> em cada refeição para colocar os alimentos e as gramas do seu plano.</div>
      ${S.plan.sugOff || S.plan.sugAsk ? `<div class="small muted" style="margin-top:8px">${S.plan.sugOff ? 'Sugestões desligadas nesta dieta.' : 'Anotado: as sugestões seguem a sua dieta.'}</div>` : sqHtml('sq-in').replace(/data-action="sq"/g, 'data-action="sq" data-wiz="1"')}
      <button class="linkish small" data-action="wiz-man" data-k="diet" data-v="" style="margin-top:8px">Prefiro gerar um</button>${nav()}`
    : wizBl ? `<div class="small" style="margin-bottom:12px">${esc(wizBl.msg)}</div>
      <button class="btn primary wide" data-action="wiz-man" data-k="diet" data-v="1">Cadastrar a dieta que já sigo</button>${wizBl.k === 'loss' ? '<button class="btn soft wide" style="margin-top:8px" data-action="wiz-start">Mudar o objetivo</button>' : ''}${nav('Pular')}`
    : ''}`;
  else if (k === 'restr') body = `<h2>O que você não come?</h2>
    <div class="small muted" style="margin-bottom:4px">Por gosto, alergia ou escolha, tanto faz: sai do plano e das sugestões. Se come de tudo, é só seguir.</div>
    ${noBox('avoid-add')}${nav()}`;
  else if (k === 'train') {
    const sp = Object.entries(st.split || {}).filter(([, v]) => v);
    const spTxt = [1, 2, 3, 4, 5, 6, 0].filter(d => (st.split || {})[d]).map(d => `${WEEKDAYS[d].slice(0, 3)} ${esc(st.split[d])}`).join(' · ');
    body = `<h2>${TREINO_PROG ? 'Treino' : 'Aeróbico'}</h2>
    ${!mod('gym') || !TREINO_PROG ? '' : st.tplan || (sp.length && !wizManual.train) ? `<div class="daystat ok">✓ ${spTxt || 'Treino pronto'}</div><div class="small muted" style="margin-top:6px">Os exercícios de cada dia aparecem em Treino.</div><div class="row wrap" style="margin-top:10px;gap:8px"><button class="btn soft sm" data-action="tgen">Gerar de novo</button></div>`
      : wizManual.train ? `<div class="small muted" style="margin-bottom:8px">O que você treina em cada dia? Deixe "descanso" nos dias sem treino.</div>
        <div class="grid2">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="field"><label>${WEEKDAYS[d]}</label><select class="input" data-split="${d}"><option value="">descanso</option>${GYM_TYPES.filter(x => x !== 'Outro').map(x => `<option ${st.split[d] === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`).join('')}</div>
        <button class="linkish small" data-action="wiz-man" data-k="train" data-v="" style="margin-top:8px">Prefiro gerar um</button>`
      : `<div class="small muted" style="margin-bottom:12px">Você já tem uma divisão de treino?</div>
        <div class="choice"><button class="btn primary wide" data-action="tgen">Não, monte uma para mim</button><button class="btn wide" data-action="wiz-man" data-k="train" data-v="1">Sim, vou colocar a minha</button></div>`}
    ${!mod('cardio') ? '' : `${TREINO_PROG ? '<h3>Aeróbico</h3>' : '<div class="small muted" style="margin-bottom:8px">Qual a sua meta de aeróbico?</div>'}<div class="grid2"><div class="field"><label for="s-cmin">Minutos por dia</label><input class="input" id="s-cmin" inputmode="numeric" value="${st.cardioMin || 30}"></div>
      <div class="field"><label for="s-cdays">Dias por semana</label><input class="input" id="s-cdays" inputmode="numeric" value="${st.cardioDays || 5}"></div></div>
      <div class="small muted" style="margin-top:6px">A OMS recomenda 150 a 300 min por semana de aeróbico moderado.</div>`}${nav()}`;
  }
  else body = `<h2>Tudo pronto</h2><div class="small muted">${tot.k ? 'Você começa pela próxima refeição.' : 'Você começa pela tela Hoje.'} O resto vai aparecendo conforme você usa, com uma explicação curta de cada parte.</div>${nav('Começar a usar')}`;
  view.innerHTML = `<div class="home-head"><div class="eyebrow">Passo ${i + 1} de ${steps.length}</div><h1>Vamos configurar</h1><div class="wiz-bar"><span style="width:${(i + 1) / steps.length * 100}%"></span></div></div><section class="card">${body}</section>`;
}
// transição entre telas: desliza para o lado da aba (ou do dia) para onde a pessoa foi
let lastView = null, animKey = null;
// Gian 28/12: "clicar algo e o app piscar e subir tudo e eu perder a posição". Cada toque redesenha a tela; quando algo
// acima do toque muda de altura (as sugestões do dia aparecem ou somem, o outro dia é mais curto), o resto saía do lugar.
// Antes de redesenhar guarda onde estava o que a pessoa olhava e depois devolve ao mesmo ponto da tela
let tapAt = null; // último toque: {key, y, t}
const mealBox = id => document.querySelector(`#view .mc-head[data-meal="${CSS.escape(id)}"]`)?.closest('.meal');
const screenKey = () => cur.area + ':' + cur.tab;
function posKey(el) {
  const m = el.closest('#view .meal')?.querySelector('.mc-head[data-meal]'); if (m) return {meal: m.dataset.meal};
  if (el.closest('.bandeiras')) return {sel: '#view .bandeiras'}; // a bandeirinha tocada anda para o meio
  const a = el.closest('#view [data-action]'); if (!a) return null;
  return {sel: '#view ' + [...a.attributes].filter(x => x.name.startsWith('data-')).map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('')};
}
function posFind(k) {
  if (k.meal) return mealBox(k.meal);
  const l = document.querySelectorAll(k.sel); return l.length === 1 ? l[0] : null; // repetido na tela: não dá para saber qual era
}
document.addEventListener('click', ev => { const key = ev.target.closest && posKey(ev.target); tapAt = {key, y: scrollY, t: Date.now()}; }, true);
function posSave() {
  const tap = tapAt && Date.now() - tapAt.t < 800 ? tapAt : null, y = lockY != null ? lockY : scrollY;
  if (tap && tap.y > 0 && lockY == null && y === 0) return null; // a ação mandou para o topo de propósito
  let key = tap && tap.key;
  if (!key && y > 0) {
    const h = $('.top').offsetHeight, m = [...view.querySelectorAll('.meal')].find(e => { const b = e.getBoundingClientRect(); return b.bottom > h + 24 && b.top < innerHeight * .6; });
    if (m) key = posKey(m);
  }
  const el = key && posFind(key);
  return el ? {key, scr: lastScr, top: el.getBoundingClientRect().top} : null;
}
function posBack(p) {
  // mudou de tela com a folha ainda descendo: a tela nova começa do alto, não na altura da antiga
  if (lockY != null && lastScr && lastScr !== screenKey()) { lockY = 0; document.body.style.top = '0px'; }
  if (!p || p.scr !== screenKey()) return;
  const el = posFind(p.key); if (!el) return;
  const d = Math.round(el.getBoundingClientRect().top - p.top); if (!d) return;
  // com uma folha aberta a página está presa: acerta o ponto para onde ela volta
  if (lockY != null) { lockY = Math.max(0, lockY + d); document.body.style.top = -lockY + 'px'; } else scrollTo(0, scrollY + d);
}
// os desenhos já carregados são reaproveitados: imagem recriada a cada toque pisca no iPhone
const artImgs = () => [...document.querySelectorAll('#cena img, #view img')];
let lastScr = null;
function render() {
  const pos = posSave(), imgs = artImgs();
  if (lastScr && lastScr !== screenKey()) { const h = homeMeal; stayReset(); homeMeal = h; }
  render0(); faixas();
  for (const n of artImgs()) { const i = imgs.findIndex(o => o.outerHTML === n.outerHTML); if (i >= 0) n.replaceWith(imgs.splice(i, 1)[0]); }
  posBack(pos); lastScr = screenKey();
  afterRender(); if (demo) demoPaint();
}
const setHtml = (el, h) => { if (el.htmlNow !== h) { el.innerHTML = h; el.htmlNow = h; } };
function afterRender() {
  const vk = !S.settings.owner ? 'welcome' : acctGate() ? 'conta' : S.settings.wiz != null ? 'wiz:' + S.settings.wiz : cur.area + ':' + cur.tab + ':' + (cur.tab === 'dia' || cur.area === 'hoje' ? cur.date : '');
  if (lastView && lastView !== vk) {
    const [a0, s0, d0] = lastView.split(':'), [a1, s1, d1] = vk.split(':');
    let dir = 0;
    if (a0 === 'wiz' && a1 === 'wiz') dir = +s1 - +s0;
    else if (a0 === a1 && s0 === s1) dir = (d1 || '').localeCompare(d0 || '');
    else if (a0 === a1) { const subs = (AREAS[a1]?.subs || []).map(x => x[0]); dir = subs.indexOf(s1) - subs.indexOf(s0); }
    else { const order = Object.keys(AREAS); dir = order.indexOf(a1) - order.indexOf(a0); }
    view.classList.remove('v-in', 'v-in-l', 'v-in-r');
    // só mudou o dia: troca direto, sem apagar a tela e acender de novo
    if (!(a0 === a1 && s0 === s1 && d0 !== d1)) { void view.offsetWidth; view.classList.add(dir > 0 ? 'v-in-r' : dir < 0 ? 'v-in-l' : 'v-in'); }
  }
  lastView = vk; swHint();
  if (animKey) { view.querySelectorAll('[data-anim]').forEach(e => { if (e.dataset.anim === animKey) e.classList.add('anim-in'); }); animKey = null; }
  if (introNew) { const k = introNew; introNew = ''; document.querySelectorAll({goals: '#view .goals', alim: '#tabs [data-area=alim]', todo: '#view .gr-w, #view .todo, #tabs [data-area=treino]', hub: '#view .hub', evo: '#tabs [data-area=evo]'}[k] || '#none').forEach(e => e.classList.add('sec-in')); }
  introSoon(); dzSoon(); convSoon();
}
function render0() {
  document.body.classList.toggle('browser', !isStandalone());
  $('#cena').innerHTML = '';
  if (forceInstall() && !isStandalone()) return renderInstall();
  const ga = acctGate();
  if (convGate()) return renderConvite();
  if (ga === 'consent' && !ageFix) return renderConsent();
  if (ga === 'first') return renderFirst();
  if (!S.settings.owner) return !isStandalone() && !localStorage.getItem('diario-browser-ok') ? renderInstall() : renderWelcome();
  // Gian 23/12: data de nascimento antes de qualquer tela com dados; menor de 18 não usa o app
  { const ag = ageGate(); if (ag === 'minor' && !ageFix) return renderMinor(); if (ag) return renderBorn(); }
  if (ga === 'login') return renderLogin();
  if (unGate()) return renderUser();
  if (S.settings.wiz != null) return renderWizard();
  document.body.classList.remove('welcome');
  if (!areaOn(cur.area)) cur.area = 'hoje';
  if (introArea(cur.area) && introHid(introArea(cur.area))) { const k = introArea(cur.area); S.settings.intro.on.push(k); S.settings.intro.ok.push(k); introSave(); } // chegou por outro caminho: a aba passa a existir
  const A = AREAS[cur.area];
  setHtml($('#tabs'), tabBar());
  if (cur.area === 'corpo' && cur.tab === 'avaliacoes') cur.tab = 'dia';
  // Evolução e Medidas dividem a mesma aba: a linha de cima troca entre elas
  const subs = tabOf(cur.area) === 'evo' ? evoSubs().map(([a, k, l]) => [k, l, a]) : A.subs;
  const onSub = ([k, , a]) => a ? a === cur.area && (a === 'evo' || k === cur.tab) : k === cur.tab;
  setHtml($('#subtabs'), subs.map(x => `<button data-sub="${x[0]}"${x[2] ? ` data-area="${x[2]}"` : ''} class="${onSub(x) ? 'on' : ''}">${x[1]}${x[0] === 'despensa' && missing().length ? `<b class="cnt">${missing().length}</b>` : ''}</button>`).join(''));
  $('#subtabs').style.display = subs.length > 1 ? '' : 'none';
  if (amAberto()) { setHtml($('#subtabs'), '<button data-sub="meus">‹ Meu perfil</button>'); $('#subtabs').style.display = ''; } else cur.amigo = null;
  // em Hoje a data grande da capa abre o calendário; num outro dia entra a barra com as setas, que fica à vista ao rolar
  const showDate = cur.area === 'hoje' ? cur.date !== todayISO() : A.subs.length && cur.tab === 'dia';
  $('.datebar').style.display = showDate ? '' : 'none';
  $('.top').style.display = showDate || A.subs.length || subs.length > 1 ? '' : 'none';
  $('#date-text').textContent = prettyDate(cur.date);
  $('#today-btn').hidden = cur.date === todayISO();
  altoTop();
  $('#cena').innerHTML = areaScene();
  if (cur.area === 'hoje') return renderHome();
  if (cur.area === 'ajustes') { if (!AREAS.ajustes.subs.some(x => x[0] === cur.tab)) cur.tab = 'aparencia'; return renderSettings(); }
  if (cur.area === 'evo') return renderEvo();
  if (cur.area === 'desafios') return renderDesafios();
  if (cur.area === 'treino' && cur.tab === 'plano') { if (TREINO_PROG) return renderTrainPlan(); cur.tab = 'dia'; }
  ({dia: renderDay, plano: renderPlan, evolucao: renderProgress, alimentos: renderFoods, despensa: renderDespensa, cardapio: renderCardapio})[cur.tab]();
}

const hasDiet = d => !!d && dayHasFood(d);
const hasBody = d => !!d && (!!dayWeight(d) || bfMethods().some(m => d[m.f] != null));
const hasTraining = d => !!d && (d.gym === true || (d.cardio || []).length > 0);

/* ---------- calendário ---------- */
function openCalendar() {
  cur.calMonth = cur.calMonth || cur.date.slice(0, 7);
  drawCalendar();
}
function drawCalendar() {
  const [y, mo] = cur.calMonth.split('-').map(Number);
  const first = new Date(y, mo - 1, 1);
  const lead = (first.getDay() + 6) % 7; // semana começa na segunda
  const nDays = new Date(y, mo, 0).getDate();
  const t = todayISO();
  const MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span></span>';
  let nD = 0, nT = 0;
  for (let d = 1; d <= nDays; d++) {
    const ds = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const day = S.days[ds];
    const dd = cur.area === 'hoje' ? hasDiet(day) : cur.area === 'corpo' ? hasBody(day) : false, tt = cur.area === 'treino' && hasTraining(day);
    if (dd) nD++; if (tt) nT++;
    cells += `<button class="cd ${dd ? 'diet' : ''} ${ds === cur.date ? 'sel' : ''} ${ds === t ? 'today' : ''}" data-action="cal-pick" data-d="${ds}">${d}${tt ? '<i></i>' : ''}</button>`;
  }
  openSheet(`<div class="cal-head"><button class="icon-btn" data-action="cal-nav" data-n="-1" aria-label="Mês anterior">‹</button>
    <h2>${MES[mo - 1]} ${y}</h2><button class="icon-btn" data-action="cal-nav" data-n="1" aria-label="Próximo mês">›</button></div>
    <div class="month">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(x => `<span class="h">${x}</span>`).join('')}${cells}</div>
    <div class="legend" style="margin-top:12px">${cur.area === 'treino' ? '<span><i class="lg-train"></i>treinou</span>' : `<span><i class="lg-diet"></i>${cur.area === 'corpo' ? 'medida registrada' : 'dieta registrada'}</span>`}</div>
    <div class="small muted">${cur.area === 'treino' ? `${nT} ${nT === 1 ? 'dia' : 'dias'} com treino` : `${nD} ${nD === 1 ? 'dia' : 'dias'} com ${cur.area === 'corpo' ? 'medida' : 'dieta'}`} neste mês</div>
    <div class="row" style="margin-top:12px"><button class="btn" data-action="close-sheet">Fechar</button><div class="spacer"></div><button class="btn soft" data-action="cal-pick" data-d="${t}">Ir para hoje</button></div>`);
}

/* ---------- aba Dia ---------- */
// versões do plano: S.plan é a que vale hoje (é a que o Diário usa); S.planVers guarda as outras (antigas e futuras)
// duas versões com a mesma data de início: vale a mais nova (a que recebeu essa data por último).
// A ordem não pode depender de qual está em S.plan, senão cada abertura trocava o plano de lugar.
const vAt = v => { if (v.at) return v.at; const t = /^p([0-9a-z]{8})/.exec(v.id || ''); const n = t ? parseInt(t[1], 36) : 0; return n > 1e12 ? n : 0; };
const allPlans = () => [S.plan, ...(S.planVers || [])].sort((a, b) => (a.from || '').localeCompare(b.from || '') || vAt(a) - vAt(b) || String(a.id || '').localeCompare(String(b.id || '')));
// sugestões (Gian 23/12, cartão 2): seguem a dieta da pessoa, mas não aparecem para menor de 18 nem numa dieta feita
// para tratar doença. Quem cadastra a própria dieta responde uma vez por versão (guarda só "desligadas", sem o motivo)
const SQ_MSG = 'Sua dieta foi feita para o seu caso, então o Shape Up não vai sugerir mudanças nela. Use o diário normalmente. Para trocar um alimento, fale com quem passou a dieta.';
const isMinor = () => { const g = S.settings.gen || {}; return bornOk(g) && ageOf(g) < 18; };
function sugState(date) {
  if (isMinor() || diaryOnly()) return 'off';
  const P = planFor(date);
  if (P && P.sugOff) return 'off';
  // as perguntas de saúde valem também antes das sugestões (respondidas no cartão do topo de Hoje e do Diário)
  if (hqState('d') === '') return 'hq';
  if (!P) return 'on';
  if (P.sugAsk || isGenPlan(P) || !Object.values(P.meals || {}).some(a => a && a.length)) return 'on';
  return 'ask';
}
const sugOff = date => { const s = sugState(date || cur.date || todayISO()); return s === 'off' || s === 'hq'; };
function hqCardHtml() {
  return `<section class="card sq-card"><b>Antes das sugestões: alguma destas situações vale para você?</b>
    <ul class="hq-l">${HQ.d.q.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <div style="display:grid;gap:8px"><button class="btn soft wide" style="margin:0" data-action="hq-card" data-v="sim">Sim, alguma delas</button><button class="btn soft wide" style="margin:0" data-action="hq-card" data-v="nao">Nenhuma delas</button></div>
    <div class="small muted" style="margin-top:8px">O app guarda só a resposta, nunca qual situação.</div></section>`;
}
function sqHtml(cls = 'card') {
  const g = S.settings.gen || {}, need = !bornOk(g) || !g.sex;
  return `<section class="${cls} sq-card"><b>Esta dieta foi feita para tratar alguma doença?</b>
    <div class="small muted" style="margin:4px 0 10px">Por exemplo: diabetes, pressão alta, doença celíaca, do coração, dos rins ou do fígado.</div>
    ${need ? `<div class="grid2" style="margin-bottom:8px"><div class="field"><label for="sq-sex">Sexo</label>${genSel('sq-sex', [['m', 'Masculino'], ['f', 'Feminino']], g.sex || 'm')}</div>
      <div class="field"><label for="sq-born">Nascimento</label><input class="input" id="sq-born" type="date" max="${todayISO()}" value="${g.born || ''}"></div></div>
      ${microOn() ? '<div class="small muted" style="margin:-2px 0 10px">As metas de vitaminas e minerais mudam com o sexo e a idade.</div>' : ''}` : ''}
    <div class="row" style="gap:8px"><button class="btn soft" data-action="sq" data-v="sim">Sim</button><button class="btn soft" data-action="sq" data-v="nao">Não</button></div></section>`;
}
function planFor(date) { let r = null; for (const v of allPlans()) if (!date || (v.from || '') <= date) r = v; return r || allPlans()[0]; }
// troca a versão de hoje quando chega a data de uma versão nova
function rotatePlans() {
  const want = planFor(todayISO());
  if (!want || want === S.plan) return false;
  // as refeições (nomes e horários) vão junto com a versão: a de hoje fica em S.settings.meals
  S.plan.mealsCfg = JSON.parse(JSON.stringify(S.settings.meals));
  S.planVers = [S.plan, ...(S.planVers || []).filter(v => v !== want)];
  S.plan = want;
  if (want.mealsCfg) { S.settings.meals = want.mealsCfg; delete want.mealsCfg; }
  save(); return true;
}
const pmeals = P => P === S.plan ? S.settings.meals : (P.mealsCfg || S.settings.meals);
function planMealTotal(mid, date) {
  const P = date ? planFor(date) : S.plan;
  return (P.meals[mid] || []).reduce((t, it) => { const f = food(it.opts[0]?.f); return f ? addM(t, macrosOf(f, it.opts[0].q)) : t; }, ZERO);
}
// faixa de ±10% conta como "na meta"
function status(val, target) {
  const pct = target ? val / target * 100 : 0;
  return {pct, cls: pct < 90 ? 'under' : pct <= 110 ? 'ok' : 'over'};
}
// barra do dia (Gian 28/12): fundo = nada ainda, tom claro do tema = planejado, tom escuro = comido, risco = meta.
// Vai até 130% da meta; quando passa, só cruza o risco. plan null = sem planejado (água)
function dayBar(val, target, plan) {
  const w = x => Math.max(0, Math.min(x / target * 100, 130)) / 130 * 100;
  return `<div class="db-t">${plan == null ? '' : `<span class="db-p" style="width:${w(Math.max(plan, val))}%"></span>`}<span class="db-a" style="width:${w(val)}%"></span><i style="left:${w(target)}%"></i></div>`;
}
// anel do dia (Mesa posta): volta inteira = meta; claro = planejado, cheio = comido. O que passa da meta vira uma
// segunda volta, por fora e na cor do tema (Gian 28/12: o tom escuro por cima não ficava
// claro). O lugar dela fica sempre guardado, para o anel e o número não mudarem de lugar (Gian 29/12). Sobra mínima não ganha traço, só o número
function dayRing(size, w, val, target, plan, inner, color = 'var(--bar-ate)', soft = 'var(--bar-plan)') {
  const r = (size - w) / 2, f = x => target ? Math.max(0, Math.min(1, x / target)) : 0;
  const arc = (x, c, r, w) => { const L = 2 * Math.PI * r; return x <= 0 ? '' : `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:${c}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${(L * x).toFixed(1)} ${L.toFixed(1)}"/>`; };
  const big = size > 100, fora = [r + w / 2 + (big ? 8 : 5), big ? 7 : 4.5];
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg aria-hidden="true" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${w}" style="stroke:var(--ring)"/>${plan == null ? '' : arc(f(Math.max(plan, val)), soft, r, w)}${arc(f(val), color, r, w)}${plan > target * 1.04 && plan > val ? arc(f(plan - target), 'var(--bar-plan)', ...fora) : ''}${val > target * 1.015 ? arc(f(val - target), 'var(--bar-ate)', ...fora) : ''}</svg><div class="ring-in">${inner}</div></div>`;
}
// letra do macro na cor dele, em todo resumo curto (o nome inteiro fica para o leitor de tela)
const LM = {p: '<i class="lm p" role="img" aria-label="Proteína">P</i>', c: '<i class="lm c" role="img" aria-label="Carbo">C</i>', g: '<i class="lm g" role="img" aria-label="Gordura">G</i>'};
const MCOL = {p: ['var(--prot)', 'Proteína'], c: ['var(--carb)', 'Carbo'], g: ['var(--fat)', 'Gordura']};
// sem o "agora X" embaixo de cada macro nem o "era pra estar em X kcal" (Gian 28/12): os anéis mostram o comido e o planejado
function ringsHtml(tot, goal, prev, sub = '') {
  const mais = (m, u) => { const d = Math.round(tot[m]) - Math.round(goal[m]); return d > 0 ? `<em class="mais">+${fmt0(d)}${u}</em>` : ''; };
  return `<div class="rings">${dayRing(158, 11, tot.k, goal.k, prev.k, `<b>${fmt0(tot.k)}</b><span>/ <strong>${fmt0(goal.k)}</strong> kcal</span>${mais('k', '')}`)}${sub ? `<div class="ring-sub">${sub}</div>` : ''}
    <div class="rings3">${['p', 'c', 'g'].map(m => !goal[m] ? '' : `<div>${dayRing(64, 6, tot[m], goal[m], prev[m], `<b>${fmt0(tot[m])}</b>`, MCOL[m][0], `color-mix(in srgb, ${MCOL[m][0]} 34%, var(--card))`)}<span>${MCOL[m][1]}</span><strong>${fmt0(goal[m])} g</strong>${mais(m, ' g')}</div>`).join('')}</div></div>`;
}
// desenho do alimento: pelo nome; sem regra para ele, pela família e pelo grupo (regras no arte.js)
const faMemo = {};
function faOf(f) {
  const n = String((f && f.n) || '');
  if (f && f.ing) return faHit(n) || faOf(recTop(f));
  return faMemo[n] ||= faHit(n) || (f && f.fam && faHit(String(f.fam))) || FA_CAT[foodCat(f)] || 'generico';
}
const foodArt = (f, attrs) => faImg(faOf(f), attrs);
// desenho da refeição (Gian 28/12): só conta o que está no prato (comido, ou planejado e ainda não tirado nem trocado);
// vale o alimento com mais proteína. Sem desenho para ele = prato feito
// fio do prato: enche com as calorias comidas sobre as planejadas da refeição naquele dia (Gian 29/12); sem pct, fio vazio.
// Anima da parte em que estava até a nova
const artPct = {};
function mealRing(pct, key) {
  const v = pct >= 100 ? 100 : Math.min(95, Math.round(pct || 0)), de = artPct[key] ?? v;
  if (key) artPct[key] = v;
  const c = (cls, x) => `<circle class="${cls}" cx="25" cy="25" r="23" pathLength="100"${x}/>`;
  return `<svg class="mc-ring" viewBox="0 0 50 50" aria-hidden="true">${c('t', '')}${v ? c('v' + (de !== v ? ' go' : ''), ` stroke-dasharray="${v} 100" style="--de:${de}"`) : ''}</svg>`;
}
function mealArt(list, pct, key) { // [{n, p}]: nome e proteína na porção
  const top = list.reduce((a, b) => !a || b.p > a.p ? b : a, null), k = top ? faOf(top) : 'generico';
  return `<span class="mc-art">${mealRing(pct, key)}${faImg(k === 'generico' ? 'prato' : k)}</span>`;
}
function pbar(label, val, target, unit, key, round, compact, plan) {
  if (!target) return '';
  const {cls} = status(val, target), f = round ? fmt0 : fmt1;
  // Gian 23/12: só comido / meta (meta em negrito), sem a conta do que falta
  return `<div class="pb ${cls} ${compact ? 'compact' : ''}">
    <div class="pb-h"><span class="pb-l"><i class="dot ${key}"></i>${label}</span><span class="pb-v">${f(val)} / <b>${f(target)}</b>${unit}${cls === 'ok' ? ' <i class="pb-ok">✓</i>' : ''}</span></div>
    ${dayBar(val, target, plan)}</div>`;
}
const openMeals = {}, openSubs = {}, moreOpen = {};
let homeMeal = null; // Hoje: refeição aberta pelo "Já comi"
// Gian 29/12: "Cuidado com auto-fechar refeições quando elas forem finalizadas [...] sai e você não sabe onde estão as
// coisas". Enquanto a pessoa está na tela, o que o app abriu ou pôs ali fica: a refeição terminada continua aberta e no
// lugar, e o item comprado não desce na lista. Só arruma de novo quando ela sai da tela e volta
let stay = {auto: {}, home: [], got: {}};
const stayReset = () => { homeMeal = null; stay = {auto: {}, home: [], got: {}}; };
// quantidade do item do plano no dia (pode ter sido reduzida para equilibrar)
// opção do item usada no ajuste do dia (o assistente usa o alimento que ele tem comido nesse item)
const planOi = (date, it) => { const o = ((S.days[date] || {}).adjO || {})[it.id]; return o != null && it.opts[o] && food(it.opts[o].f) ? o : 0; };
// quantidade que a pessoa mudou à mão nesse dia: conta nos totais, mas o sugestor não mexe nela
const handQ = (day, id) => (day.adjU || {})[id] != null && (day.adjU || {})[id] === (day.adj || {})[id];
const planQ = (date, it) => ((S.days[date] || {}).adj || {})[it.id] ?? it.opts[planOi(date, it)].q;
// opção que ele mais usou recentemente nesse item do plano (últimos 14 dias)
function recentOi(it, date) {
  for (let i = 1; i <= 14; i++) { const x = S.days[addDays(date, -i)]; if (!x) continue; for (const arr of Object.values(x.meals || {})) for (const e of arr) if (e.pl === it.id && e.oi >= 0 && it.opts[e.oi] && it.opts[e.oi].f === e.f && food(e.f)) return e.oi; }
  return 0;
}
// item do plano que ele tirou do dia ("não vou comer"): quantidade 0 e nada marcado
const skipped = (day, mid, it) => ((day.adj || {})[it.id] === 0) && !(day.meals[mid] || []).some(e => e.pl === it.id && e.q > 0);
// "na meta" é sobre kcal e macros, não sobre quantos alimentos foram marcados
const TOL = {p: 5, c: 10, g: 5};
// assistente: mais sensível que o status da refeição, para um saldo pequeno (ex.: −8 g de carbo) ainda virar sugestão
const STOL = {p: 3, c: 5, g: 3};
function mealStat(mt, pt) {
  const kc = status(mt.k, pt.k).cls;
  const offs = ['p', 'c', 'g'].map(m => ({m, d: mt[m] - pt[m], w: Math.abs(mt[m] - pt[m]) / TOL[m]})).filter(x => x.w > 1).sort((a, b) => b.w - a.w);
  if (kc === 'ok' && !offs.length) return {cls: 'ok', txt: 'na meta'};
  const NM = {p: 'prot.', c: 'carbo', g: 'gord.'};
  const cls = kc !== 'ok' ? kc : offs[0].d > 0 ? 'over' : 'under';
  const x = offs[0];
  const txt = x ? `${x.d > 0 ? '+' : '−'}${fmt0(Math.abs(x.d))} g ${NM[x.m]}` : `${mt.k > pt.k ? '+' : '−'}${fmt0(Math.abs(mt.k - pt.k))} kcal`;
  return {cls, txt};
}
// card recolhível de uma refeição (usado no Diário e na tela Hoje)
// cartão da refeição, igual em Hoje e na Dieta (Gian 29/12): o + no alto, à vista mesmo com ela fechada
function mealCardHtml(date, m, forceOpen) {
  const day = getDay(date), openKey = date + ':';
  const firstPend = S.settings.meals.find(m => (S.plan.meals[m.id] || []).some(it => it.opts[0] && food(it.opts[0].f) && !(day.meals[m.id] || []).some(e => e.pl === it.id) && !skipped(day, m.id, it)));
  let html = '';
    const items = day.meals[m.id] || [];
    const mt = mealTotal(day, m.id);
    const planItems = (S.plan.meals[m.id] || []).filter(it => it.opts.length && food(it.opts[0].f));
    const pending = planItems.filter(it => !items.some(e => e.pl === it.id) && !skipped(day, m.id, it));
    const nSkip = planItems.filter(it => skipped(day, m.id, it)).length;
    const cvOn = (day.card || {})[m.id], cvX = cvOn ? ((day.extra || {})[m.id] || []).filter(x => x.cv && food(x.f)) : [], nPend = pending.length + cvX.length;
    const plate = [...items.filter(e => e.q > 0), ...pending.map(it => { const f = food(it.opts[planOi(date, it)].f); return {n: f.n, p: macrosOf(f, planQ(date, it)).p}; }), ...cvX.map(x => ({n: food(x.f).n, p: macrosOf(food(x.f), x.q).p}))];
    const pt = planMealTotal(m.id);
    const st = openMeals[openKey + m.id];
    const curMeal = date === todayISO() ? (compState(date)?.next || S.settings.meals.find(x => mealTime(x) != null && nowMinutes() <= mealTime(x) + 60) || firstPend) : null;
    if (curMeal) stay.auto[date] ??= curMeal.id;
    const open = st != null ? st : forceOpen || stay.auto[date] === m.id;
    const totN = planItems.length - nSkip + cvX.length + (cvOn ? items.filter(e => e.sug && e.sug.cv).length : 0), doneN = totN - nPend;
    const ms = pt.k && items.length ? mealStat(mt, pt) : null;
    let chip;
    if (!items.length) chip = `<span class="chip-s">${totN ? `0/${totN}` : nSkip ? 'pulada' : 'nada ainda'}</span>`;
    else if (nPend) chip = `<span class="chip-s">${doneN}/${totN}</span>`;
    else if (ms) { const dk = Math.round(mt.k - pt.k), kc = status(mt.k, pt.k).cls; chip = `<span class="chip-s ${ms.cls}">${ms.cls === 'ok' ? 'na meta ✓' : kc === 'ok' ? 'quase na meta' : (dk > 0 ? '+' : '−') + Math.abs(dk) + ' kcal'}</span>`; }
    else chip = `<span class="chip-s ok">✓</span>`;
    // planejado do dia: o que já comeu mais o que ainda falta, com trocas, ajustes, tirados e o que veio de outra refeição
    const dp = [...pending.map(it => [food(it.opts[planOi(date, it)].f), planQ(date, it)]), ...((day.extra || {})[m.id] || []).map(x => [food(x.f), x.q])]
      .reduce((t, [f, q]) => f ? addM(t, macrosOf(f, q)) : t, mt);
    const sumLine = `${fmt0(mt.k)}${dp.k > mt.k ? ' / ' + fmt0(dp.k) : ''} kcal`;
    const pct = dp.k ? mt.k / dp.k * 100 : 0;
    html += `<section class="meal mc mc-dia ${open ? 'open' : ''} ${!nPend && items.length ? 'complete' : ''}">
      <button class="mc-head" data-action="toggle-meal" data-meal="${m.id}" aria-expanded="${open}">
        <div class="mc-t">${mealArt(plate, pct, date + ':' + m.id)}<h2>${esc(m.name)}</h2>${chip}</div>
        <div class="mc-s"><span>${sumLine}</span><span class="caret">▾</span></div>
      </button>`;
    html += `<button class="btn soft add-b" data-action="add-food" data-meal="${m.id}" aria-label="Adicionar alimento">+</button>`;
    { const am = askMeal(date); if (am && am.id === m.id) html += askHtml(date, m); }
    if (!open) { html += '</section>'; return html; }
    html += `<div class="mc-body" data-anim="meal:${m.id}">`;
    if (pt.k && items.length) html += `<div class="mc-macros">${LM.p} ${fmt0(mt.p)} / ${fmt0(pt.p)} · ${LM.c} ${fmt0(mt.c)} / ${fmt0(pt.c)} · ${LM.g} ${fmt0(mt.g)} / ${fmt0(pt.g)} g</div>`;
    const rows = [];
    const reps = new Set(((day.extra || {})[m.id] || []).flatMap(x => [x.rep, ...(x.reps || []).map(y => y.it)]).filter(Boolean));
    const skipList = planItems.filter(it => skipped(day, m.id, it) && !reps.has(it.id)), fora = new Set(cvOn ? skipList : []);
    for (const it of planItems) { if (skipList.includes(it) || (reps.has(it.id) && skipped(day, m.id, it))) continue; const e = items.find(x => x.pl === it.id); rows.push(e ? {e, it} : {it}); }
    for (const e of items) if (!planItems.some(it => it.id === e.pl)) rows.push({e});
    html += rows.map(({e, it}) => {
      const aSubs = !it && e ? autoSubs(food(e.f) || e, e.q) : [];
      const nSubs = it ? it.opts.length - 1 : aSubs.length;
      const sk = `${date}:${m.id}:${it ? it.id : e.id}`;
      const so = (nSubs || (it && !sugOff(date))) && openSubs[sk];
      const toggle = nSubs || (it && !sugOff(date)) ? trocaBtn('toggle-subs', sk, so) : '';
      const ak = it ? 'it:' + it.id : 'e:' + e.id;
      let row;
      if (e) {
        const em = entryMacros(e);
        row = `<div class="food sw-row done" data-anim="${ak}" data-fid="${esc(e.f || '')}" data-meal="${m.id}" data-e="${e.id}"${e.pl ? ` data-pl="${e.pl}"` : ''}${toggle ? ` data-sk="${sk}"` : ''}>
          ${foodArt(food(e.f) || e, `data-action="edit-entry" data-meal="${m.id}" data-id="${e.id}"`)}<div class="food-main" data-action="edit-entry" data-meal="${m.id}" data-id="${e.id}">
            <b>${esc(e.n)}${e.comp ? ' <span class="adj">sugestão</span>' : ''}</b>
            <div class="food-q">${fmt0(e.q)} g${mq(food(e.f), e.q)} · ${fmt0(em.k)} kcal</div>${foodActs(toggle + recBtn(food(e.f), sk))}</div>
          <button class="check on" data-action="uneat" data-meal="${m.id}" data-id="${e.id}" aria-label="Desmarcar ${esc(e.n)}">✓</button></div>`;
        row += recIngHtml(food(e.f), e.q, sk, `data-action="edit-entry" data-meal="${m.id}" data-id="${e.id}"`);
        if (so) row += `<div class="subs" data-anim="subs:${sk}">${it ? planOptsHtml(it, e.oi, 'swap-to', `data-meal="${m.id}" data-entry="${e.id}"`, `data-meal="${m.id}" data-entry="${e.id}"`) + `<button class="linkish small" data-action="eat-other" data-meal="${m.id}" data-item="${it.id}" data-entry="${e.id}">Buscar outro alimento</button>` : autoSubsHtml(aSubs, `data-meal="${m.id}" data-id="${e.id}" data-kind="entry"`)}</div>`;
      } else {
        const oi = planOi(date, it), aq = planQ(date, it), f = food(it.opts[oi].f), pm = macrosOf(f, aq), adjd = aq !== it.opts[oi].q || oi !== 0;
        row = `<div class="food sw-row ${adjd ? 'sug' : ''} ${avoided(f.id) ? 'avoid' : ''}" data-anim="${ak}" data-fid="${esc(f.id)}" data-meal="${m.id}" data-item="${it.id}">
          ${foodArt(f, `data-action="pending-sheet" data-meal="${m.id}" data-item="${it.id}"`)}<div class="food-main" data-action="pending-sheet" data-meal="${m.id}" data-item="${it.id}">
            <b>${esc(f.n)}</b>
            <div class="food-q">${fmt0(aq)} g${aq !== it.opts[oi].q ? ` <s>${fmt0(it.opts[oi].q)}</s>` : ''}${mq(f, aq)} · ${fmt0(pm.k)} kcal</div>${foodActs(toggle + recBtn(f, sk), adjd ? `data-action="unadj" data-item="${it.id}"` : '', (avoidTag(f.id) || algTag(f)) + outTag(f.id, date))}</div>
          <button class="x-btn" data-action="skip-item" data-item="${it.id}" aria-label="Não vou comer ${esc(f.n)}">×</button>
          <button class="check" data-action="eat-item" data-meal="${m.id}" data-item="${it.id}" aria-label="Marcar ${esc(f.n)} como comido"></button></div>`;
        row += recIngHtml(f, aq, sk, `data-action="pending-sheet" data-meal="${m.id}" data-item="${it.id}"`);
        if (so) row += `<div class="subs" data-anim="subs:${sk}">${planOptsHtml(it, (day.adjO || {})[it.id] ?? 0, 'eat-opt', `data-meal="${m.id}" data-item="${it.id}"`, `data-meal="${m.id}" data-item="${it.id}"`)}<button class="linkish small" data-action="eat-other" data-meal="${m.id}" data-item="${it.id}">Buscar outro alimento</button></div>`;
      }
      return row;
    }).join('');
    for (const x of ((day.extra || {})[m.id] || [])) {
      const f = food(x.f); if (!f) continue;
      const xm = macrosOf(f, x.q);
      const sk = `${date}:${m.id}:${x.id}`, subs = autoSubs(f, x.q), so = subs.length && openSubs[sk];
      html += `<div class="food sug sw-row" data-anim="x:${x.id}" data-fid="${esc(x.f)}" data-meal="${m.id}" data-x="${x.id}">${foodArt(f, `data-action="extra-sheet" data-meal="${m.id}" data-id="${x.id}"`)}<div class="food-main" data-action="extra-sheet" data-meal="${m.id}" data-id="${x.id}"><b>${esc(f.n)}${x.rep || x.reps || x.cv ? '' : ` <span class="adj">${x.own ? 'planejado' : 'sugestão'}</span>`}</b><div class="food-q">${fmt0(x.q)} g${mq(f, x.q)} · ${fmt0(xm.k)} kcal</div>${foodActs((subs.length ? trocaBtn('toggle-subs', sk, so) : '') + recBtn(f, sk), x.rep || x.reps ? `data-action="extra-del" data-meal="${m.id}" data-id="${x.id}"` : '', outTag(x.f, date))}</div>
        <button class="x-btn" data-action="extra-out" data-meal="${m.id}" data-id="${x.id}" aria-label="Tirar ${esc(f.n)} de hoje">×</button>
        <button class="check" data-action="extra-eat" data-meal="${m.id}" data-id="${x.id}" aria-label="Marcar ${esc(f.n)} como comido"></button></div>`;
      html += recIngHtml(f, x.q, sk, `data-action="extra-sheet" data-meal="${m.id}" data-id="${x.id}"`);
      if (so) html += `<div class="subs" data-anim="subs:${sk}">${autoSubsHtml(subs, `data-meal="${m.id}" data-id="${x.id}" data-kind="extra"`)}</div>`;
    }
    if (skipList.length > fora.size) html += `<div class="skipped">Tirado de hoje: ${skipList.map(it => `<button class="adj" data-action="unadj" data-item="${it.id}" aria-label="Voltar ${esc(food(it.opts[0].f).n)}">${esc(food(it.opts[0].f).n)} ↺</button>`).join(' ')}</div>`;
    if (cardOn(date) && planItems.length) html += `<div class="cd-b">${cvOn ? `<span><b>${esc(cvOn.n)}</b><small>no lugar do principal</small></span>` : ''}<button class="subs-t" data-action="card-list" data-meal="${m.id}" data-d="${date}">${icon('troca')}Trocar a refeição</button></div>`;
    html += recIdeasHtml(date, m) + '</div></section>';
  return html;
}
// aviso discreto no canto do total, em Hoje e na Dieta; sem o "faltam X kcal", que é a conta do anel (Gian 29/12)
const metaAjBtn = c => c.k || carryTxt(c) ? '<button class="linkish small meta-aj" data-action="carry-info">Meta ajustada</button>' : '';
// Treino e Medidas de um dia (as refeições ficam em Hoje)
function renderDay() {
  const showT = cur.area === 'treino', showC = cur.area === 'corpo';
  const date = cur.date, day = getDay(date), wEnd = weekEnd(date), shut = dayShut(date);
  let html = '';

  // Corpo
  if (showC) html += bodyHtml(date);

  // Treino
  const pt = plannedTraining(date);
  const cardio = day.cardio || [];
  const cmin = cardio.reduce((s, c) => s + (c.min || 0), 0);
  if (showT) html += `<section class="card">${trainWeekHtml(wEnd, date)}</section>
  ${shut ? shutCard(date) : `<section class="card">
    ${!mod('gym') ? '' : `<h2>Musculação ${pt ? `<span class="sub">Previsto: ${pt.label ? esc(pt.label) : 'descanso'}${pt.deload ? ' · semana de deload' : ''}</span>` : ''}</h2>
    <div class="row wrap">
      <div class="seg" role="group" aria-label="Treinou musculação?">
        <button class="${day.gym === true ? 'on yes' : ''}" data-action="gym" data-v="1">Treinei</button>
        <button class="${day.gym === false ? 'on' : ''}" data-action="gym" data-v="0">Não treinei</button>
      </div>
      ${day.gym ? `<select class="input" style="width:auto;flex:1" data-field="gymT" aria-label="Tipo de treino">
        <option value="">Tipo…</option>${GYM_TYPES.map(t => `<option ${day.gymT === t ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}
    </div>
    ${!TREINO_PROG ? '' : day.gym ? gymMusclesEditHtml(day) : ''}${TREINO_PROG ? todayExHtml(date) : ''}
    ${TREINO_PROG && !S.settings.splitStart && !S.settings.tplan ? '<div class="gen-ask" style="margin-top:10px">Ainda sem plano de treino. <button class="linkish" data-action="tgen">Gerar meu treino</button></div>' : ''}`}
    ${!mod('cardio') ? '' : `<h3>Aeróbico ${cmin ? `· ${cmin} min` : ''}</h3>
    ${cardio.length ? `<ul class="cardio-list">${cardio.map(c => `<li class="sw-row"${swA([['del-cardio', '−', 'Apagar', 3, {id: c.id}]])}><span style="flex:1">${esc(c.t)}</span><b>${c.min} min</b><button class="x-btn" data-action="del-cardio" data-id="${c.id}" aria-label="Remover">×</button></li>`).join('')}</ul>` : ''}
    <div class="row" style="margin-top:8px">
      <input class="input" id="c-type" list="cardio-types" placeholder="Exercício" style="flex:2">
      <input class="input" id="c-min" inputmode="numeric" placeholder="min" style="flex:1;min-width:60px">
      <button class="btn primary" data-action="add-cardio">+</button>
    </div>
    <datalist id="cardio-types">${cardioTypes().map(t => `<option value="${esc(t)}">`).join('')}</datalist>`}
  </section>`}
  ${mod('gym') && TREINO_PROG ? muscleCardHtml(date) : ''}`;

  view.innerHTML = html;
}

function lastCardioType() {
  const ds = Object.keys(S.days).filter(d => (S.days[d].cardio || []).length).sort();
  return ds.length ? S.days[ds[ds.length - 1]].cardio.slice(-1)[0].t : 'Esteira (caminhada)';
}
function cardioTypes() {
  const used = Object.values(S.days).flatMap(d => (d.cardio || []).map(c => c.t));
  return [...new Set([...used, ...CARDIO_TYPES])];
}

/* ---------- seletor de alimento (folha) ---------- */
let sheetTimer = 0, lockY = null;
// com a folha aberta, a tela de trás fica parada: rolar a lista (ou passar do fim dela) não arrasta a página
// nem tira a folha do lugar no iPhone
function lockBody(on) {
  const b = document.body.style;
  if (on && lockY == null) { lockY = scrollY; Object.assign(b, {position: 'fixed', top: -lockY + 'px', left: '0', right: '0'}); }
  else if (!on && lockY != null) { Object.assign(b, {position: '', top: '', left: '', right: ''}); scrollTo(0, lockY); lockY = null; }
}
function openSheet(html) {
  if (scan && !html.includes('id="scan"')) stopScan();
  clearTimeout(sheetTimer); $('#sheet').classList.remove('closing'); $('#sheet-backdrop').classList.remove('closing');
  $('#sheet-body').classList.remove('all');
  $('#toast').classList.remove('show');
  $('#sheet-body').innerHTML = html;
  // busca: a folha ocupa a altura toda que sobra acima do teclado, com o campo fixo no topo e a lista rolando
  // embaixo dele (senão a folha encolhe enquanto a lista muda e o campo desce para trás do teclado)
  $('#sheet').classList.toggle('find', /class="search-list[" ]/.test(html));
  $('#sheet').classList.remove('typing');
  $('#sheet').hidden = false;
  $('#sheet-backdrop').hidden = false;
  lockBody(true);
  if (demo) setTimeout(demoPaint, 30);
}
function closeSheet(now) {
  stopScan();
  if (demo) setTimeout(demoPaint, 260);
  const was = sheetCtx; sheetCtx = null;
  if (was && was.dirty) setTimeout(render, 0);
  if (was && was.onClose) { const f = was.onClose; was.onClose = null; setTimeout(f, 0); }
  if ($('#sheet').hidden) return;
  if (now === true) { $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet-body').innerHTML = ''; lockBody(false); return; }
  const done = () => { $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').classList.remove('closing'); $('#sheet-backdrop').classList.remove('closing'); $('#sheet-body').innerHTML = ''; lockBody(false); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  $('#sheet').classList.add('closing'); $('#sheet-backdrop').classList.add('closing');
  clearTimeout(sheetTimer); sheetTimer = setTimeout(done, 190);
}
let sheetCtx = null;

function recentFoods() {
  const seen = [];
  const dates = Object.keys(S.days).sort().reverse().slice(0, 30);
  for (const d of dates) for (const arr of Object.values(S.days[d].meals || {})) for (const e of arr) {
    const id = !S.foods[e.f] && (BASE[e.f] || {}).to || e.f;
    if (!seen.includes(id) && food(id)) seen.push(id);
  }
  return seen.slice(0, 12).map(food);
}

// quanto falta numa refeição (plano − comido, mais o que faltou antes, se for a refeição atual)
const FILL = {
  c: ['Arroz integral cozido', 'Batata doce cozida', 'Goma de tapioca', 'Banana prata', 'Pão francês', 'Mandioca cozida'],
  p: ['Peito de frango grelhado', 'Filé de tilápia cozido', 'Whey protein concentrado', 'Proteína texturizada de soja (seca)', 'Atum em conserva (água)', 'Patinho grelhado'],
  g: ['Azeite de oliva', 'Pasta de amendoim integral', 'Castanha de caju', 'Abacate'],
};
const MAC_NAME = {p: 'proteína', c: 'carbo', g: 'gordura'};
function mealGap(date, mid) {
  const pt = planMealTotal(mid);
  if (!pt.k) return null;
  const mt = mealTotal(getDay(date), mid);
  const gap = {k: pt.k - mt.k, p: pt.p - mt.p, c: pt.c - mt.c, g: pt.g - mt.g};
  const cs = compState(date);
  if (cs && cs.remaining.some(x => x.id === mid)) { const e = extPart(cs, mid); for (const k of ['k', 'p', 'c', 'g']) gap[k] += e[k]; }
  for (const k of ['k', 'p', 'c', 'g']) gap[k] = Math.max(0, gap[k]);
  const e = {p: gap.p * 4, c: gap.c * 4, g: gap.g * 9};
  gap.main = Object.keys(e).sort((a, b) => e[b] - e[a])[0];
  const items = getDay(date).meals[mid] || [];
  gap.pend = (S.plan.meals[mid] || []).filter(it => it.opts[0] && food(it.opts[0].f) && !items.some(x => x.pl === it.id)).length;
  if (gap[gap.main] < 3) return null;
  return gap;
}
const fillQ = (f, gap) => f && f[gap.main] > 2 ? Math.min(round5(gap[gap.main] / f[gap.main] * 100), 400) : null;

/* ----- achar pelo que a pessoa escreve (Gian 01/01) -----
   "Arroz com lentilhas" não existe na base, mas arroz e lentilha sim: a busca nunca termina vazia se um pedaço do que foi
   escrito existe. foodFind devolve o que bate com tudo; foodParts, um grupo por pedaço, para a pessoa marcar e juntar. */
const Q_LIGA = /^(com|cum|con|e|mais|ao|aos|a|c)$/, Q_STOP = /^(com|cum|con|e|mais|ao|aos|a|as|o|os|c|de|do|da|dos|das|no|na|em|um|uma)$/;
const Q_QUAL = /^(cozid|assad|grelhad|refogad|frit|mexid|cru$|crua|desfiad|ralad|moid|integra|desnatad|light|zero|diet|natura|inteir|branc|pret|caseir|tradiciona|sem$)/;
const accOf = (w, L) => L.flatMap(n => n.split(/[^\p{L}\d%]+/u)).find(x => norm(x) === norm(w)) || w; // "pao" → "Pão"
const CURADOS = new Set(window.BASE_FOODS.map(f => 'b:' + slug(f.n))), curado = f => CURADOS.has(f.id); // os do foods.js, os mais comuns
const qWords = t => t.split(/[^a-z0-9%]+/).filter(Boolean), qKey = f => ' ' + normW((f.fam ? f.fam + ' ' : '') + alTxt(f));
// outros nomes do alimento ("coca", "mussarela"): servem para achar e para falar, nunca aparecem na tela
const alTxt = f => f.al || f.ag ? [f.n, ...(f.al || []), f.ag || ''].join(' ') : f.n, alHit = (f, t) => +!!(f.al && f.al.some(x => norm(x) === t));
function foodFind(t, all) {
  const raw = t.split(/\s+/), L = all.filter(f => { const n = norm(alTxt(f)); return raw.every(w => n.includes(w)); });
  const w0 = qWords(t).filter(w => !Q_STOP.test(w)), W = w0.map(stem);
  // a base escreve "lasanha" e "lazanha": quem busca uma acha as duas
  if (L.length && w0.length === 1 && w0[0].length > 4) { const V = vocab(all), a = fon(w0[0]), L2 = V.L.filter(x => x.f === a && x.w !== w0[0] && x.s !== W[0]).map(x => x.w); if (L2.length) return all.filter(f => L.includes(f) || L2.some(w => qKey(f).includes(' ' + w))); }
  if (!W.length || (L.length && W.every((w, i) => w === w0[i]))) return L;
  const have = new Set(L); return all.filter(f => { if (have.has(f)) return true; const k = qKey(f); return W.every(w => k.includes(' ' + w)); }); // "ovos" também acha o ovo
}
function foodParts(t, all) {
  const toks = t.replace(/[,;+&/]+/g, ' e ').split(/[^a-z0-9%]+/).filter(Boolean), runs = [[]], tied = new Set(); let de = false;
  for (const w of toks) { if (Q_LIGA.test(w)) { runs.push([]); de = false; } else if (Q_STOP.test(w)) de = true; else if (w.length > 2) { const r = runs[runs.length - 1]; if (de && r.length) tied.add(r[r.length - 1] + ' ' + w); r.push(w); de = false; } }
  const K = all.map(f => [f, qKey(f)]), hits = ws => { const st = ws.map(stem); return K.filter(([, k]) => st.every(w => k.includes(' ' + w))).map(x => x[0]); };
  const near = w => { if (w.length < 5) return null; for (const [, k] of K) for (const x of k.split(' ')) if (x.length > 3 && x[0] === w[0] && lev1(x, w)) return x; return null; }; // "lentilia"
  const out = [], seen = new Set(), put = (w, l) => { const k = stem(w); if (l.length && !seen.has(k)) { seen.add(k); out.push({w, l}); } };
  // "pao minas" são duas comidas, mesmo havendo "Pão de queijo Forno de Minas" (Gian 01/01). Ficam juntas só as palavras
  // ligadas por "de", as vizinhas no nome de um alimento ("queijo minas", "batata doce") e as que só dizem como ele é
  const bond = (a, b) => tied.has(a + ' ' + b) || Q_QUAL.test(b) || (rx => K.some(([f]) => rx.test(' ' + normW(f.n))))(new RegExp(` ${stem(a)}[a-z]{0,2} ${stem(b)}`));
  const segs = [];
  for (const r of runs) {
    const S2 = []; r.forEach((w, i) => { if (i && bond(r[i - 1], w)) S2[S2.length - 1].push(w); else S2.push([w]); });
    if (S2.length > 1 && r.length < runs.reduce((a, x) => a + x.length, 0)) put(r.join(' '), hits(r)); // "iogurte granola" também é uma receita
    segs.push(...S2);
  }
  for (const r of segs) for (let i = 0; i < r.length;) { // o maior pedaço seguido que existe ("batata doce" antes de "batata")
    let j = r.length, L = []; for (; j > i; j--) { L = hits(r.slice(i, j)); if (L.length) break; }
    if (j > i) { put(r.slice(i, j).join(' '), L); i = j; } else { const x = near(r[i]); if (x) put(x, hits([x])); i++; }
  }
  return {parts: out, joined: runs.length > 1};
}
/* ----- quem escreve de ouvido ou erra a tecla (Gian 01/01) -----
   Só entra em palavra que nenhum alimento tem: "xuxu", "serveja", "kiui". fon() escreve a palavra pelo som, e duas grafias do
   mesmo som ficam iguais; depois vem a menor diferença de letras. A tela sempre diz qual palavra usou. */
function fon(w) {
  let x = norm(String(w).toLowerCase().replace(/ç/g, 'ss')).replace(/[^a-z0-9]/g, '');
  x = x.replace(/(ao|aum|on|om)$/, 'un').replace(/ph/g, 'f').replace(/gh/g, 'gu').replace(/(ch|sh)/g, 'x').replace(/lh/g, 'li').replace(/nh/g, 'n').replace(/h/g, '').replace(/y/g, 'i').replace(/w/g, 'u')
    .replace(/s?c(?=[ei])/g, 's').replace(/g(?=[ei])/g, 'j').replace(/gu(?=[ei])/g, 'g').replace(/qu(?=[ei])/g, 'k').replace(/ck|c|q/g, 'k').replace(/z/g, 's')
    .replace(/ou/g, 'o').replace(/l(?![aeiou])/g, 'u').replace(/m(?![aeiou])/g, 'n').replace(/^s(?=[^aeiou])/, 'es').replace(/e/g, 'i').replace(/o/g, 'u');
  return x.replace(/(.)\1+/g, '$1').replace(/(.)s$/, '$1').replace(/(...)fi$/, '$1f');
}
function letras(a, b, max) { // quantas letras de diferença (trocar duas vizinhas conta uma); acima de max, devolve 99
  if (Math.abs(a.length - b.length) > max) return 99;
  let p2 = null, p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1); }
    if (Math.min(...c) > max) return 99; p2 = p; p = c;
  }
  return p[b.length] <= max ? p[b.length] : 99;
}
let vocMemo = null;
function vocab(all) { // as palavras dos nomes, com o som de cada uma; as dos alimentos comuns ganham no empate
  if (vocMemo && vocMemo.n === all.length) return vocMemo;
  const T = new Map(), J = [];
  for (const f of all) {
    const ws = ((f.fam ? f.fam + ' ' : '') + alTxt(f)).toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean), g = curado(f) ? 20 : isGeneric(f) || f.ing ? 3 : 1;
    for (const o of ws) { const w = norm(o); if (w.length < 3 || Q_STOP.test(w)) continue; const x = T.get(w); if (x) x.g += g; else T.set(w, {w, o, f: fon(o), s: stem(w), g}); }
    const nm = f.n.split(/[,(]/)[0], k = normW(nm); if (k.includes(' ')) J.push({k: fon(k), t: nm.toLowerCase(), g});
  }
  return (vocMemo = {n: all.length, T, L: [...T.values()], J});
}
function palavra(o, V) { // null = está certa (ou não há nada parecido)
  const w = norm(o), st = stem(w); if (w.length < 3 || /\d/.test(w) || Q_STOP.test(w) || V.T.has(w)) return null;
  if (V.L.some(x => x.s === st)) return null;
  const a = fon(o), best = L => L.sort((x, y) => x.d - y.d || y.g - x.g || x.w.length - y.w.length)[0], half = V.L.some(x => x.w.startsWith(w));
  const same = a.length > 1 && best(V.L.filter(x => x.f === a).map(x => ({...x, d: letras(w, x.w, 9)}))); if (same && (!half || w.length > 4)) return same.o;
  if (half) return null; // ainda está escrevendo
  const jt = w.length >= 7 && best(V.J.filter(x => x.k.startsWith(a) || letras(a, x.k, 1) < 2).map(x => ({...x, w: x.t, d: letras(a, x.k, 1)}))); if (jt) return jt.t; // "paodequeijo"
  const max = a.length >= 8 ? 2 : a.length >= 4 ? 1 : 0, abc = x => [...x].sort().join(''), osso = x => x.replace(/[aiu]/g, '');
  const c = best(V.L.map(x => {
    let d = max && x.w.length > 2 ? Math.min(letras(a, x.f, max), x.w[0] === w[0] && w.length > 3 ? letras(w, x.w, max) : 99) : 99;
    const h = x.f.slice(0, a.length); if (d > 2 && a.length > 5 && abc(a) === abc(h) && letras(a, h, 2) < 3) d = 2; // "iorgute"
    if (d < 99 && osso(a) !== osso(x.f)) d += .5; // as consoantes são o que mais se ouve
    return {...x, d: Math.min(d, a.length > 2 && x.f.startsWith(a) ? 1.1 : 99)}; // pela metade: "xoco"
  }).filter(x => x.d < 99));
  return c ? c.o : null;
}
// o texto com as palavras acertadas: {q, t (sem acento), fix: trocou alguma coisa}
function acertar(q, all) {
  const V = vocab(all); let fix = false;
  const r = q.replace(/[\p{L}\d]+/gu, o => { const n = palavra(o.toLowerCase(), V); if (!n) return (V.T.get(norm(o)) || {o}).o; fix = true; return n; });
  return {q: fix ? r : q, t: norm(fix ? r : q), fix};
}
const busca = (q, all) => { const t = norm(q.trim()); return foodFind(acertar(q.trim(), all).t || t, all); };
// abre a busca; onPick(foodId, gramas) é chamado ao confirmar
let famOpen = {}, famDraw = null;
function pickFood(title, onPick, opts = {}) {
  famOpen = {};
  sheetCtx = {onPick, ing: opts.ing || null, ref: opts.ref || null, gap: opts.gap || null, sub: opts.sub || null, day: opts.day || null, title, opts, sel: opts.multi ? [...(opts.sel || [])] : null, multi: opts.multi, q: opts.q || '', joinQ: opts.joinQ || ''};
  const gap = opts.gap;
  const gapHtml = gap && ['p', 'c', 'g'].some(k => gap[k] >= 1) ? `<span class="fin-l">Falta nesta refeição</span><span class="fin gap-f">${['p', 'c', 'g'].map(k => `<span class="${gap[k] >= 1 ? 'off' : 'ok'}"><small><i class="dot ${k}"></i>${MCOL[k][1]}</small><b>${gap[k] >= 1 ? fmt0(gap[k]) + ' g' : '✓'}</b></span>`).join('')}</span>` : '';
  openSheet(`<h2>${esc(title)}</h2>${gapHtml}
    <div class="pf-top">${opts.say ? `<button class="btn soft" data-action="md-open" data-meal="${esc(opts.say)}" aria-label="Falar ou escrever">${icon('mic')}</button><button class="btn soft" data-action="ft-prato" data-meal="${esc(opts.say)}" aria-label="Foto do prato">${icon('camera')}</button>` : ''}<button class="btn soft" data-action="code-inline" aria-label="Código de barras">${icon('barcode')}</button><button class="btn soft pf-novo" data-action="new-food-inline">+ Criar novo</button></div>
    <input class="input" id="food-q" placeholder="Buscar alimento… (ex.: frango, arroz)" autocomplete="off" enterkeyhint="done" value="${esc(opts.q || '')}">
    <ul class="search-list ${opts.multi ? 'multi' : ''}" id="food-results"></ul>
    ${opts.multi ? '<div id="pf-sel"></div>' : ''}
    ${opts.sub ? '<div class="row pf-new"><div class="spacer"></div><button class="btn primary sm" data-action="close-sheet">Pronto</button></div>' : ''}`);
  const q = $('#food-q');
  const refQ = f => swapQ(f, sheetCtx.ref) || bestQ(f, sheetCtx.ref), noFit = f => sheetCtx.ref && !swapQ(f, sheetCtx.ref);
  const draw = () => {
    const every = q.value.trim() ? allFoods() : null, AC = every ? acertar(q.value.trim(), every) : {q: '', t: ''}, t = AC.t;
    let list; sheetCtx.q = q.value.trim();
    if (!t && sheetCtx.ing) list = sheetCtx.ing;
    else if (!t) list = sheetCtx.sub ? (diaryOnly() ? [] : topSwaps(sheetCtx.ref, sheetCtx.sub)) : recentFoods().length ? recentFoods() : allFoods();
    else {
      const words = t.split(/\s+/);
      const s0 = stem(words[0]), at = s => { const i = norm(s).indexOf(s0); return i < 0 ? 999 : i; };
      const nG = {}; for (const f of every) { const g = famOf(f); if (g) nG[g] = (nG[g] || 0) + 1; }
      const pos = f => { const h = head(f), i = h ? Math.min(at(f.n), at(famOf(f))) : at(f.n); return f.ing ? i + 2 : i && h && !f.ibge && !f.taco && i < 999 ? 0 : i; }; // "frango": peito de frango antes dos pratos prontos
      const top = f => normW(famOf(f)) === normW(t) ? 2 : 0, head = f => f.id === GMAIN[famOf(f)] ? 1 : 0, big = f => head(f) * nG[famOf(f)]; // "peixe": o grupo Peixe na frente, depois o que tem mais tipos
      const rar = f => (f.taco ? 1 : 0) + (f.ibge ? 2 : 0) + (f.ing ? .5 : 0) + (f.ind ? .7 : 0) + (f.mer ? .4 : 0) - (curado(f) ? .3 : 0) - (head(f) ? (big(f) > 3 ? 1.1 : .5) : 0); // o mais comum antes
      const own = f => +(!f.base || isMyRec(f)); // primeiro o que é da pessoa
      list = foodFind(t, every)
        .sort((a, b) => (alHit(b, t) - alHit(a, t)) || (own(b) - own(a)) || (top(b) - top(a)) || (pos(a) - pos(b)) || rar(a) - rar(b) || (big(b) - big(a)) || a.n.length - b.n.length);
      if (sheetCtx.ing) list = list.filter(f => !f.ing).sort((a, b) => isGeneric(b) - isGeneric(a)); // ingrediente: o comum antes de prato e marca
    }
    if (t) { // família: o nome do grupo também acha as variações (ex.: "pizza", "mc")
      const words = t.split(/\s+/), have = new Set(list.map(f => f.id));
      for (const f of every) { if (have.has(f.id)) continue; const fm = famOf(f); if (fm && words.every(w => norm(fm + ' ' + f.n).includes(w))) list.push(f); }
    }
    // troca: sem busca, só o que chega perto; buscando, qualquer um, na quantidade que mais aproxima
    if (sheetCtx.ref) list = list.filter(f => t ? refQ(f) : swapQ(f, sheetCtx.ref));
    if (sheetCtx.ref && sheetCtx.ref.f && !t && !sheetCtx.sub) { const c0 = foodCat(food(sheetCtx.ref.f)); list = list.map((f, i) => ({f, i, t: catTier(c0, foodCat(f))})).sort((a, b) => a.t - b.t || a.i - b.i).map(x => x.f); }
    const subOn = f => sheetCtx.sub && sheetCtx.sub.opts.some((o, i) => i && o.f === f.id);
    const refF = sheetCtx.ref && sheetCtx.ref.f ? food(sheetCtx.ref.f) : null;
    // a bolinha marca mais de um; tocar no nome segue abrindo a quantidade
    const ck = f => sheetCtx.multi && !f.vs ? `<button class="sel-b ${sheetCtx.sel.includes(f.id) ? 'on' : ''}" data-action="sel-toggle" data-id="${esc(f.id)}" aria-pressed="${sheetCtx.sel.includes(f.id)}" aria-label="Marcar ${esc(f.n)}"><i></i></button>` : '';
    const row = (f, sub, more = '') => sheetCtx.sub ? `<li data-action="sub-toggle" data-id="${esc(f.id)}" class="sub-r ${sub ? 'fam-v' : ''} ${subOn(f) ? 'on' : ''} ${refF && subNear(refF, f) ? 'near' : ''}">${foodArt(f)}<span class="nm">${esc(f.n)}${noFit(f) ? NOFIT_TAG : refF && !subNear(refF, f) ? FAR_TAG : ''}${f.comm ? '<span class="tag">por usuário</span>' : f.base ? '' : '<span class="tag">meu</span>'}</span><span class="mac">${fmt0(refQ(f))} g${costTxt(f.id, refQ(f))}${more}</span><i class="sub-ck" aria-hidden="true"></i></li>` : `<li data-action="pick-food" data-id="${esc(f.id)}"${sub ? ' class="fam-v"' : ''}>${foodArt(f)}<span class="nm">${esc(f.n)}${noFit(f) ? NOFIT_TAG : ''}${avoidTag(f.id) || algTag(f)}${f.ing ? `<span class="tag">${isMyRec(f) && !f.mk ? 'sua receita' : 'receita'}</span>` : f.comm ? '<span class="tag">por usuário</span>' : f.base ? '' : '<span class="tag">meu</span>'}${vsHtml(f)}</span><span class="mac">${sheetCtx.ing ? '' : sheetCtx.ref ? `≈ ${fmt0(refQ(f))} g${costTxt(f.id, refQ(f))}` : f.u && (f.fam || f.ing) ? `${fmt0(f.k * f.u / 100)} kcal · ${LM.p} ${fmt0(f.p * f.u / 100)} /${esc(f.un)}` : `${fmt0(f.k)} kcal · ${LM.p} ${fmt1(f.p)} /100 g`}${more}</span>${ck(f)}</li>`;
    let out = famFold(list, 60, row);
    const mk = t && !list.length && !sheetCtx.ing && !sheetCtx.sub ? recMount(t, every) : null; if (mk) { list = [mk]; out = [row(mk)]; }
    // pedaços do que foi escrito: quando nada bate com tudo, ou quando são duas comidas ("arroz com feijão")
    const PT = t ? foodParts(t, sheetCtx.ing ? every.filter(f => !f.ing) : every) : {parts: []}, pts = [];
    // "bife a cavalo" existe: "cavalo" só acharia ele mesmo, então não há o que separar
    if (mk) PT.parts = []; else if (out.length) { const got = new Set(list); PT.parts = PT.parts.filter(p => p.l.some(f => !got.has(f))); if (PT.parts.length < 2) PT.parts = []; }
    if (t && !mk && (!out.length || PT.joined || PT.parts.length > 1)) for (const p of PT.parts) {
      const w0 = p.w.split(' ')[0], cru = f => /\bcr[ua]a?$/.test(normW(f.n)), at = f => qKey(f).indexOf(' ' + stem(w0)), one = {}, isMain = f => f.id === GMAIN[famOf(f)], whole = f => qKey(f).split(' ').some(x => stem(x) === stem(w0));
      const l = recFold(p.l.filter(f => !sheetCtx.ref || refQ(f)).sort((a, b) => whole(b) - whole(a) || curado(b) - curado(a) || isMain(b) - isMain(a) || isGeneric(b) - isGeneric(a) || (at(a) > 0) - (at(b) > 0) || cru(a) - cru(b) || (a.ind ? 1 : 0) - (b.ind ? 1 : 0) || a.n.length - b.n.length)
        .filter(f => { const fm = famOf(f); if (!fm) return true; if (one[fm]) return false; return (one[fm] = 1); })); // da mesma família, só o comum
      if (!l.length) continue;
      // o título com o acento certo, mesmo que a pessoa tenha escrito sem
      const lab = p.w.split(' ').map(w => accOf(w, [...l.slice(0, 3).map(f => f.n), AC.q])).join(' ').toLowerCase();
      const k = '@p:' + p.w, n = famOpen[k] ? 30 : 3, more = l.length > 3 && !famOpen[k];
      pts.push(`<li class="pt-h"><span>${esc(lab[0].toUpperCase() + lab.slice(1))}</span>${more ? `<button class="linkish small" data-action="fam-toggle" data-fam="${esc(k)}" aria-label="Ver mais de ${esc(lab)}">Ver mais</button>` : ''}</li>`, ...l.slice(0, n).map(f => row(f)));
    }
    if (pts.length && PT.parts.length > 1) sheetCtx.joinQ = AC.q;
    const none = t && !out.length; if (none) out = [`<li class="pf-none">Nenhum resultado para “${esc(AC.q)}”</li>`];
    const dica = AC.fix ? `<li class="pf-fix">Mostrando <b>${esc(AC.q)}</b></li>` : '';
    // muitos resultados não podem esconder o que vem embaixo
    if (PT.parts.length > 1 && pts.length && out.length > 6 && !famOpen['@all']) out = [...out.slice(0, 5), `<li class="pt-all" data-action="fam-toggle" data-fam="@all">Ver mais ${out.length - 5} resultados</li>`];
    if (pts.length) out.push(`<li class="pt"><div class="pt-t">${none ? (PT.parts.length > 1 ? 'Encontramos separado' : 'O mais parecido') : 'Também encontramos'}</div><ul>${pts.join('')}</ul></li>`);
    $('#food-results').innerHTML = dica + (!t && sheetCtx.sub ? `<li class="muted small" style="cursor:default">${out.length ? 'Principais trocas · toque para adicionar' : 'Busque um alimento para trocar'}</li>` : !t && sheetCtx.ing ? '<li class="muted small" style="cursor:default">Parecidos</li>' : !t ? recListHtml(row) + (recentFoods().length ? '<li class="muted small" style="cursor:default">Recentes</li>' : '') : '') +
      (out.length ? out.join('') : t || !sheetCtx.sub ? `<li class="muted" style="cursor:default">Nada encontrado aqui.</li>` : '') +
      (t ? `<li class="muted small tbca" style="cursor:default">Não achou a preparação? <a href="https://www.tbca.net.br/base-dados/composicao_alimentos.php" target="_blank" rel="noopener">Ver na TBCA ↗</a> e toque em Criar novo com os valores de 100 g.</li>` : '');
  };
  famDraw = draw;
  q.addEventListener('input', () => { delete famOpen['@all']; draw(); });
  draw(); selBar();
  setTimeout(() => q.focus(), 50);
}

// os marcados na busca, numa barra embaixo: ficam guardados enquanto a pessoa procura o próximo
function selBar() {
  const b = $('#pf-sel'), c = sheetCtx; if (!b || !c || !c.sel) return;
  b.innerHTML = !c.sel.length ? '' : `<div class="sel-l">${c.sel.map(id => food(id)).filter(Boolean).map(f => `<button class="chip on" data-action="sel-toggle" data-id="${esc(f.id)}" aria-label="Desmarcar ${esc(f.n)}">${esc(f.n)} ×</button>`).join('')}</div>
    <button class="btn primary wide" data-action="sel-go">Continuar com ${c.sel.length === 1 ? '1 alimento' : c.sel.length + ' alimentos'}</button>`;
  const l = b.querySelector('.sel-l'); if (l) l.scrollLeft = l.scrollWidth;
}
function selToggle(id) {
  const c = sheetCtx, i = c.sel.indexOf(id); if (i >= 0) c.sel.splice(i, 1); else c.sel.push(id);
  document.querySelectorAll('#food-results .sel-b').forEach(b => { if (b.dataset.id === id) { b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0); } });
  selBar();
}
// volta para a busca como estava: o que foi escrito, o que foi marcado e as quantidades já postas
function pickAgain(c, sel = c.sel) {
  const o = {...(c.opts || {}), ref: c.ref, gap: c.gap, day: c.day, sel, q: c.q, joinQ: c.joinQ}; delete o.sub;
  pickFood(c.title || 'Buscar alimento', c.onPick, o); sheetCtx.confirmLabel = c.confirmLabel; sheetCtx.onClose = c.onClose;
}
// alimento novo (criado ou pelo código) com outros já marcados: entra na seleção
const pickNew = (c, id) => { if (c.sel && c.sel.length) return pickAgain(c, [...new Set([...c.sel, id])]); sheetCtx = c; if (c.ing) return c.onPick(id); quantityStep(id); };

function quantityStep(foodId, initialQ) {
  const f = food(foodId);
  if (!f) return;
  if (f.ing) return recOpen({mode: 'pick', ctx: sheetCtx}, f, initialQ ?? (sheetCtx.ref ? swapQ(f, sheetCtx.ref) || bestQ(f, sheetCtx.ref) : null) ?? f.u);
  sheetCtx.foodId = foodId;
  const g0 = sheetCtx.gap ? fillQ(f, sheetCtx.gap) : null;
  const q0 = initialQ ?? (sheetCtx.ref ? swapQ(f, sheetCtx.ref) || bestQ(f, sheetCtx.ref) : null) ?? g0 ?? ((unOf(f) || {}).g || f.u || (unitsOf(f)[0] || {}).g || 100);
  openSheet(`<h2>${esc(f.n)}</h2>
    <div class="small muted">Por 100 g: ${fmt0(f.k)} kcal · ${LM.p} ${fmt1(f.p)} g · ${LM.c} ${fmt1(f.c)} g · ${LM.g} ${fmt1(f.g)} g</div>
    ${avoided(f.id) ? `<div class="small avoid-note">Está no que você não come${avoidPor(f.id)}. Dá para lançar mesmo assim.</div>` : algWarn(f) ? `<div class="small avoid-note">Verifique os alérgenos: o app não conhece a receita nem o rótulo deste alimento.</div>` : ''}
    <div style="margin-top:12px">${qtyBox(f, q0)}</div>
    <div id="qty-cmp"></div>
    <div class="row"><button class="btn" data-action="back-to-search">Voltar</button><div class="spacer"></div>
    <button class="btn primary" data-action="confirm-qty">${esc(sheetCtx.confirmLabel || 'Adicionar')}</button></div>`);
  const inp = $('#qty');
  const upd = () => {
    const q = qtyG(), m = macrosOf(f, q);
    qtyPrev(f, m, q);
    if (sheetCtx.gap && !sheetCtx.ref) {
      const g = sheetCtx.gap, left = ['p', 'c', 'g'].map(k => [k, g[k] - m[k]]).filter(([, v]) => Math.abs(v) >= 2);
      $('#qty-cmp').innerHTML = `<div class="small" style="margin:-4px 0 12px">${left.length ? 'Depois disso: ' + left.map(([k, v]) => v > 0 ? `faltam ${fmt0(v)} g ${MAC_NAME[k]}` : `<span class="pend">+${fmt0(-v)} g ${MAC_NAME[k]}</span>`).join(' · ') : 'Fecha a refeição ✓'}</div>`;
    }
    if (sheetCtx.ref) {
      const rt = rateSwap(sheetCtx.ref.m, m);
      $('#qty-cmp').innerHTML = `<div class="small" style="margin:-4px 0 12px">Comparado a ${esc(sheetCtx.ref.label)}: <span class="rate ${rt.cls}">${rt.txt}</span><br><span class="delta">${deltaText(sheetCtx.ref.m, m)}</span>${!swapQ(f, sheetCtx.ref) && Math.abs(q - q0) < 1 ? `<br><span class="muted">É a quantidade que mais se aproxima.${sheetCtx.day && sheetCtx.day >= todayISO() && !sugOff(sheetCtx.day) ? ' As sugestões do dia ajustam o resto.' : ''}</span>` : ''}</div>`;
    }
  };
  inp.addEventListener('input', upd);
  qtyUnits(f, initialQ == null && !sheetCtx.ref);
  upd();
  setTimeout(() => { inp.focus(); inp.select(); }, 50);
}

// "Quanto você paga": preço como vem na embalagem (R$ por tantos g/kg ou unidades), do jeito que se compra
// (cru, seco, com casca). O app converte para 100 g no prato e mostra a conta, para não ter dúvida.
function priceSheet(id) {
  const f = food(id); if (!f) return;
  const sp0 = spInfo(id), mine = myPrices()[id], sp = sp0;
  const fac = sp ? sp.fac : 1, unitG = sp && !sp.fac ? sp.ug : f.u || 0, how = sp ? sp.how : '';
  const unitL = sp && !sp.fac ? (sp.how === 'ovo' ? 'ovos' : sp.how === 'maço' ? 'maços' : 'unidades') : f.u && (!sp || (sp.fac === 1 && !how)) ? `${f.un || 'porção'} (${fmt0(f.u)} g)` : '';
  const bn = boughtName(f, sp && sp.fac ? how : ''), cooked = /\b(cozid|assad|grelhad|refogad|frit|mexid)/i.test(f.n);
  const pq = (planItemsAll().find(x => x.f === id) || {}).q;
  sheetCtx = {priceId: id, fac: fac || 1, unitG};
  const spTxt = !sp ? '' : sp.fac ? `${fmtR(sp.b * 10)} o kg ${sp.fac === 1 && !how ? '' : `de ${esc(bn)} `}= <b>${fmtR(sp.e)}</b> por 100 g${sp.fac === 1 ? '' : ' no prato'}` : `${fmtR(sp.b)} por ${sp.how} (~${fmt0(sp.ug)} g) = <b>${fmtR(sp.e)}</b> por 100 g`;
  const why = [/casca|inteir/.test(how) && 'a casca e o que se descarta saem', /\bcru/.test(how) && 'perde água ao cozinhar'].filter(Boolean).join(' e ') || 'o que se descarta (talo, folhas de fora) sai';
  const conv = fac && fac < 1 ? `100 g de ${esc(f.n.toLowerCase())} usam ${fmt0(fac * 100)} g de ${esc(bn)}, porque ganha água ao cozinhar. O app faz a conta.`
    : fac > 1 ? `Para 100 g no prato você compra uns ${fmt0(fac * 100)} g${how ? ' ' + esc(how) : ''}, porque ${why}. O app faz a conta.`
    : sp && !sp.fac ? `Um ${sp.how} rende uns ${fmt0(sp.ug)} g. O app faz a conta.`
    : cooked ? `O preço vale para o alimento do jeito que está no nome (${esc(f.n.toLowerCase())}), já pronto. Se você compra cru, informe o preço de um prato pronto ou use o alimento cru no plano.`
    : `Do jeito que vem na embalagem.`;
  openSheet(`<h2>Preço: ${esc(f.n)}</h2>
    ${!sp ? '' : sp.est ? `<div class="small muted" style="margin-bottom:10px">Estimado pela média de ${CAT_NAME[sp.est] || 'alimentos parecidos'}: <b>${fmtR(sp.e)}</b> por 100 g. Ponha o que você paga para ficar certo.</div>`
      : `<div class="small muted" style="margin-bottom:10px">Preço de SP (${/^parecido/.test((PSP.src || {})[id] || '') ? `estimado pelo de ${esc(PSP.src[id].slice(10).toLowerCase())}` : 'sites de mercados'}, ${shortDateFull(PSP.data)}): ${spTxt}.</div>`}
    <div class="field"><label for="pr-r">Quanto você paga${sp && sp.fac && how ? `: <b>${esc(bn)}</b>, como vem na embalagem` : ''}</label>
      <div class="row price-in"><span>R$</span><input class="input" id="pr-r" inputmode="decimal" value="${mine ? dec(mine.r) : ''}" placeholder="${sp ? dec(sp.fac ? Math.round(sp.b * 1000) / 100 : sp.b) : '0,00'}">
        <span>por</span><input class="input" id="pr-q" inputmode="decimal" value="${mine ? dec(mine.q) : sp && !sp.fac ? (sp.how === 'ovo' ? 12 : 1) : 1}">
        <select class="input" id="pr-un">${[['kg', 'kg'], ['g', 'g'], ...(unitL ? [['un', unitL]] : [])].map(([v, l]) => `<option value="${v}" ${(mine ? mine.un : sp && !sp.fac ? 'un' : 'kg') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div></div>
    <div class="small muted" style="margin-top:8px">${conv}</div>
    <div class="daystat" id="pr-out" style="margin-top:10px"></div>
    <div class="row" style="margin-top:14px">${mine ? '<button class="btn danger" data-action="price-del">Apagar o meu</button>' : '<button class="btn" data-action="close-sheet">Cancelar</button>'}
      <div class="spacer"></div><button class="btn primary" data-action="price-save">Salvar</button></div>`);
  sheetCtx.pq = pq;
  priceCalc();
}
function priceRead() {
  const r = num($('#pr-r')?.value), q = num($('#pr-q')?.value), un = $('#pr-un')?.value, c = sheetCtx || {};
  if (r == null || !q || r < 0) return null;
  const g = un === 'kg' ? q * 1000 : un === 'g' ? q : q * (c.unitG || 0);
  if (!g) return null;
  return {r, q, un, e: Math.round(r / g * 100 * (un === 'un' ? 1 : c.fac) * 10000) / 10000};
}
function priceCalc() {
  const out = $('#pr-out'); if (!out) return;
  const x = priceRead(), pq = (sheetCtx || {}).pq;
  out.innerHTML = x ? `= <b>${fmtR(x.e)}</b> por 100 g no prato${pq ? ` · ${fmt0(pq)} g do seu plano: ${fmtR(x.e * pq / 100)}` : ''}` : 'Digite o preço e o tamanho da embalagem.';
}
document.addEventListener('input', ev => { if (/^pr-(r|q)$/.test(ev.target.id)) priceCalc(); });
document.addEventListener('change', ev => { if (ev.target.id === 'pr-un') priceCalc(); });
// alimentos do plano que vale (principal e trocas), para a lista de preços
function planItemsAll(P = S.plan) {
  const out = [], seen = new Set();
  for (const m of pmeals(P)) for (const it of (P.meals[m.id] || [])) for (const o of it.opts) for (const [f, q] of partsOf(food(o.f), o.q)) if ((!f.hide || f.to) && !seen.has(f.id)) { seen.add(f.id); out.push({f: f.id, q}); }
  return out;
}
const SP_NOTE = () => `Preços de sites de mercados de São Paulo (${shortDateFull(PSP.data)}), pelas opções mais em conta. Mudam com o tempo e de lugar para lugar: edite o de qualquer alimento quando quiser.`;
function priceCfg() {
  const m = priceMode();
  if (!premium()) return `<div class="cfg-sec"><h3>Preços</h3>${premWrap('preco', '<div class="row" style="gap:10px;align-items:flex-start"><input type="checkbox" disabled style="margin-top:3px"><span><b>Mostrar preços</b><br><span class="small muted">Quanto custa cada porção, refeição e troca, e o gasto do mês.</span></span></div>')}</div>`;
  const items = m === 'off' ? [] : planItemsAll();
  return `<div class="cfg-sec"><h3>Preços</h3>
    <label class="row" style="gap:10px;align-items:flex-start"><input type="checkbox" id="s-price" ${m !== 'off' ? 'checked' : ''} style="margin-top:3px">
      <span><b>Mostrar preços</b><br><span class="small muted">Quanto custa cada porção, refeição e troca, e o gasto do mês, para decidir com base nisso. O app não troca nada sozinho.</span></span></label>
    ${m === 'off' ? '' : `<div class="small muted" style="margin-top:8px">${m === 'both' ? `Usando os preços de São Paulo, com os seus por cima. ${SP_NOTE()}` : 'Usando só os preços que você puser.'}</div>
    ${m === 'mine' ? '<button class="linkish small" data-action="price-import" style="margin-top:4px">Importar os preços de São Paulo</button>' : ''}
    ${items.length ? `<details class="more-d" data-keep="prlist" ${keepOpen.has('prlist') ? 'open' : ''} style="margin-top:8px"><summary>Alimentos do plano (${items.length})</summary>
      <div class="pr-list">${items.map(({f: id}) => { const f = food(id), v = price100(id), src = priceSrc(id); return `<button class="pr-row" data-action="price-edit" data-id="${esc(id)}"><span class="nm">${esc(f.n)}</span><span>${v != null ? `${fmtR(v)}<small>/100 g · ${src === 'meu' ? 'meu' : spInfo(id).est ? 'estimado' : 'SP'}</small>` : '<small>pôr o meu</small>'}</span></button>`; }).join('')}</div>
      <div class="small muted" style="margin-top:6px">Toque para pôr o preço que você paga. Outros alimentos: Plano › Alimentos, toque no alimento.</div></details>` : ''}`}
  </div>`;
}
function newFoodForm(prefill = {}, onSaved) {
  const own = !prefill.id || String(prefill.id).startsWith('c:'), par = own && prefill.pai ? food(prefill.pai) : null;
  sheetCtx = Object.assign(sheetCtx || {}, {onFoodSaved: onSaved, editingId: prefill.id || null, nfPai: par ? par.id : null, nfEan: prefill.ean || null, nfMi: prefill.mi || null, nfAlc: prefill.alc || null});
  const v = k => prefill[k] ?? '';
  const nm = par ? parDetail(v('n'), par.n) : v('n');
  openSheet(`<h2>${prefill.id ? 'Editar alimento' : 'Novo alimento'}</h2>
    ${par ? `<div class="par-chip">Tipo de <b>${esc(par.n)}</b><button class="x-btn" data-action="nf-par-x" aria-label="Não é um tipo de ${esc(par.n)}">×</button></div>` : ''}
    <div class="field"><label for="nf-n">${par ? 'Marca ou detalhe' : 'Nome'}</label><input class="input" id="nf-n" value="${esc(nm)}" placeholder="${par ? 'ex.: light' : 'ex.: Queijo cottage light'}" autocomplete="off"></div>
    ${own && !par ? '<div class="nf-sug" id="nf-sug"></div>' : ''}
    ${prefill.note ? `<div class="scan-note">${esc(prefill.note)}</div>` : ''}
    ${prefill.ean ? `<div class="small muted" style="margin-top:6px">Código de barras ${esc(prefill.ean)}</div>` : ''}
    ${prefill.drinks ? `<div class="small muted" style="margin-top:10px">É bebida alcoólica? Ela não precisa ter tabela no rótulo. Use os valores comuns de:</div><div class="chips nf-drinks">${DRINKS.map(d => `<button class="chip" data-action="nf-basic" data-n="${esc(d[1])}" data-l="${esc(d[0])}">${esc(d[0])}</button>`).join('')}</div>` : ''}
    ${prefill.mi && !prefill.id && microOn() ? `<div class="small muted" style="margin-top:4px">Do rótulo também: ${MORD.filter(k => prefill.mi[k] != null).slice(0, 5).map(k => `${miLow(k)} ${fmtMi(prefill.mi[k])} ${MINFO[k][1]}`).join(', ')} por 100 g. Entram nos micronutrientes do dia.</div>` : ''}
    ${prefill.id || prefill.read ? '' : `<div class="grid2 nf-scan" style="margin-top:12px"><button class="btn soft" data-action="scan-label">${icon('scan')} Ler a tabela</button><button class="btn soft" data-action="scan-code">${icon('barcode')} Ler o código</button></div>`}
    <div class="small muted" style="margin:12px 0 6px">Valores por <b>100 g</b> (no rótulo, use a coluna de 100 g ou converta a porção).</div>
    <div class="grid4">
      <div class="field"><label for="nf-p">Proteína</label><input class="input" id="nf-p" inputmode="decimal" value="${v('p')}"></div>
      <div class="field"><label for="nf-c">Carbo</label><input class="input" id="nf-c" inputmode="decimal" value="${v('c')}"></div>
      <div class="field"><label for="nf-g">Gordura</label><input class="input" id="nf-g" inputmode="decimal" value="${v('g')}"></div>
      <div class="field"><label for="nf-k">kcal</label><input class="input" id="nf-k" inputmode="decimal" value="${v('k')}" placeholder="auto"></div>
    </div>
    <div class="grid2" style="margin-top:10px">
      <div class="field"><label for="nf-u">1 porção tem (g) <span class="muted">opcional</span></label><input class="input" id="nf-u" inputmode="decimal" value="${v('u')}"></div>
      <div class="field"><label for="nf-un">Nome da porção</label><input class="input" id="nf-un" value="${esc(v('un'))}" placeholder="unidade, fatia…"></div>
    </div>
    ${prefill.id && pricesOn() ? `<div class="price-line"><span>Preço: ${price100(prefill.id) != null ? `<b>${fmtR(price100(prefill.id))}</b> por 100 g (${priceSrc(prefill.id) === 'meu' ? 'o seu' : spInfo(prefill.id).est ? 'estimado' : 'SP'})` : 'ainda sem o seu'}</span><button class="linkish small" data-action="price-edit" data-id="${esc(prefill.id)}">${myPrices()[prefill.id] ? 'Mudar o meu' : 'Pôr o que eu pago'}</button></div>` : ''}
    <div class="row" style="margin-top:14px">
      ${prefill.id ? `<button class="btn danger" data-action="delete-food" data-id="${esc(prefill.id)}">${BASE[prefill.id] ? 'Restaurar original' : 'Excluir'}</button>` : '<button class="btn" data-action="close-sheet">Cancelar</button>'}
      <div class="spacer"></div><button class="btn primary" data-action="save-food">Salvar</button></div>`);
  if (!prefill.note) setTimeout(() => $('#nf-n')?.focus(), 50);
  // "é um tipo de...?": ao digitar, sugere o alimento comum (toque e fica só a marca ou o detalhe)
  const box = $('#nf-sug'), inp = $('#nf-n');
  if (box && inp) { const draw = () => { box.innerHTML = parSugHtml(inp.value); }; inp.addEventListener('input', draw); draw(); }
}
function parSugHtml(q) {
  const t = normW(q); if (t.length < 3) return '';
  const words = t.split(' ');
  // pontua pelas palavras digitadas que aparecem no nome; o nome comum inteiro dentro do digitado vale mais
  // ("Queijo cottage light da marca" → Queijo cottage, sem trazer todos os queijos)
  const all = Object.values(BASE).filter(f => isGeneric(f) || f.taco).map(f => ({f, k: normW(f.n), ws: normW(f.n).split(' ')}))
    .map(x => ({...x, m: words.filter(w => w.length >= 3 && x.ws.some(y => y.startsWith(w))).length}))
    .filter(x => x.m > 0)
    .map(x => ({...x, sc: x.m * 10 + (x.ws.every(y => y.length < 3 || words.includes(y)) ? 15 : 0) - (x.f.taco ? 5 : 0) - x.k.length / 20}))
    .sort((a, b) => b.sc - a.sc);
  const top = all.length ? all[0].sc : 0, hits = all.filter(x => x.sc > top - 10).slice(0, 4);
  if (!hits.length) return '';
  return `<div class="small muted">É um tipo de…? Toque e escreva só a marca ou o detalhe.</div><div class="nf-sug-l">${hits.map(x => `<button class="chip" data-action="nf-par" data-id="${esc(x.f.id)}">${esc(x.f.n)}</button>`).join('')}</div>`;
}

/* ---------- ler tabela nutricional pela câmera (no próprio celular, sem internet depois da 1ª vez) ---------- */
// Gian 22/12: a câmera fica aberta, o app lê várias vezes e vai dizendo "aproxime", "afaste", "desfocado"
// até achar kcal, carbo, proteína e gordura que batem entre si. Leitor: Tesseract.js (Apache 2.0), arquivos em ocr/.
// lê o texto de uma tabela nutricional brasileira: formato novo (RDC 429/2020: colunas 100 g, porção, %VD) ou antigo (só por porção).
// O leitor erra de jeitos conhecidos: some a vírgula ("3,0" vira "30"), o "g" colado vira 9 ou 0 ("19 g" vira "199"),
// "(g)" vira "(9)". Cada número vira algumas leituras possíveis, e fica a combinação em que as colunas e as contas batem.
function parseLabel(txt) {
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[|\[\]{}—–]/g, ' ').replace(/\(\s*[9q]\s*\)/g, '(g)').replace(/(\d)\s*[.,]\s*(\d)/g, '$1,$2')
    .replace(/(\d,?)o\b/g, '$10').replace(/\bo(?=,?\d)/g, '0').replace(/\s+/g, ' ').trim();
  const lines = String(txt || '').split(/\n+/).map(norm).filter(Boolean), all = lines.join(' \n ');
  const r = {};
  for (const l of lines) { const m = /porc(?:ao|oes)?\b[^0-9\n]{0,24}?(\d+(?:,\d+)?)\s*(?:9(?=\s*g\b)\s*)?(g|ml|9)\b/.exec(l); if (m && !/embalagem/.test(l.slice(0, m.index + 14))) { r.u = num(m[1]); r.ml = m[2] === 'ml'; break; } }
  // formato novo: coluna de 100 g, ou unidade entre parênteses no nome da linha ("Proteínas (g)")
  const fresh = /\b100\s*(g|ml|9)\b/.test(all.replace(/porc[^\n]*/g, '')) || /(?:proteinas?|carboidratos?[a-z ]*|valor energetico) \((?:g|kcal)\)/.test(all), u = r.u;
  r.per100 = fresh;
  // ordem das colunas no cabeçalho: o normal é "100 g | porção | %VD", mas tem rótulo com a porção primeiro
  let swap = false;
  if (fresh && u) for (const l of lines) {
    const a = /\b100\s*(?:g|ml|9)\b/.exec(l); if (!a) continue;
    const b = [...l.matchAll(/(\d+(?:,\d+)?)\s*(?:g|ml|9)\b/g)].find(m => num(m[1]) === u && m.index !== a.index);
    if (b) { swap = b.index < a.index; break; }
  }
  // números depois do rótulo (sem %VD nem kJ), como texto
  const toks = (l, from) => {
    let s = ' ' + l.slice(from).replace(/\(\s*(g|mg|kcal|kj)\s*\)/g, ' ');
    s = s.replace(/(\d+(?:,\d+)?)\s*kj\b/g, ' ').replace(/=/g, ' ').replace(/(\d+(?:,\d+)?)\s*%/g, ' ');
    return [...s.matchAll(/(?:^|[^\d,])(\d+(?:,\d+)?)(?![\d,])/g)].map(m => m[1]);
  };
  const cands = (t, unitGlued) => {
    // rótulo usa no máximo 1 casa decimal: "4,49" é quase certo "4,4 g" com o g lido como 9
    const two = /,\d\d/.test(t), v = num(t), out = [{v, pen: two ? 1 : 0}];
    if (unitGlued && /[90]$/.test(t) && t.replace(',', '').length >= 2) {
      const t2 = t.slice(0, -1).replace(/,$/, ''), w = num(t2);
      if (w != null) { out.push({v: w, pen: two ? 0 : .5}); if (!t2.includes(',') && t2.length >= 2) out.push({v: w / 10, pen: 1.2}); } // "1,2 g" lido "129"
    }
    if (!t.includes(',') && t.length >= 2) out.push({v: v / 10, pen: unitGlued ? 1 : .7});
    return out;
  };
  const rows = [['k', /valor energ\w*|energia\b|calorias?\b/], ['c', /carboidratos?(?: totais)?|hidratos de carbono/], ['p', /proteinas?/],
    ['g', /gorduras? tota\w*|gorduras?\b(?! (?:saturad|trans|mono|poli|insat))|lipidios/]];
  const opts = {};
  for (const l of lines) for (const [k, re] of rows) {
    if (opts[k]) continue;
    if (k === 'g' && /saturad|trans\b|monoinsat|poliinsat/.test(l)) continue;
    if (k === 'k' && /\bkj\b/.test(l) && !/kcal/.test(l)) continue;
    const m = re.exec(l); if (!m) continue;
    const t = toks(l, m.index + m[0].length); if (!t.length) continue;
    const glued = !fresh && k !== 'k', list = [];
    const add = (v, pen) => { if (v == null || !isFinite(v) || v < 0 || v > (k === 'k' ? 905 : 100)) return; v = Math.round(v * 10) / 10; const o = list.find(x => x.v === v); if (o) o.pen = Math.min(o.pen, pen); else list.push({v, pen}); };
    if (fresh && u) {
      // 100 g na 1ª coluna e porção na 2ª: as duas têm que concordar (porção = 100 g × porção / 100)
      const t0 = swap ? t[1] : t[0], t1 = swap ? t[0] : t[1];
      const c1 = t0 ? cands(t0, false).filter(x => k !== 'k' || x.pen === 0) : [], c2 = t1 ? cands(t1, false).filter(x => k !== 'k' || x.pen === 0) : [];
      for (const a of c1) { let best = c2.length ? 2.5 : 1.5; for (const b of c2) if (Math.abs(b.v - a.v * u / 100) <= Math.max(.15, b.v * .1)) best = Math.min(best, b.pen); add(a.v, a.pen + best); }
      for (const b of c2) add(b.v * 100 / u, b.pen + 1.4);
      // o leitor pode perder o número de uma coluna numa linha: aí o único número é da outra. Fica como opção
      // mais cara, e a conta kcal = 4p + 4c + 9g decide (misturar colunas faz a conta não fechar)
      if (t.length === 1) for (const a of cands(t[0], false).filter(x => k !== 'k' || x.pen === 0)) add(swap ? a.v : a.v * 100 / u, a.pen + 2.2);
    } else if (fresh) for (const a of cands(t[0], false)) add(a.v, a.pen + .4);
    else if (u) for (const a of cands(t[0], glued)) add(a.v * 100 / u, a.pen);
    else for (const a of cands(t[0], glued)) add(a.v, a.pen + .4);
    opts[k] = list.sort((a, b) => a.pen - b.pen).slice(0, 4);
  }
  // escolhe a combinação: menor penalidade, com kcal perto de 4p + 4c + 9g
  const ks = ['k', 'p', 'c', 'g'].filter(k => opts[k]);
  let best = null;
  const walk = (i, cur, pen) => {
    if (i === ks.length) {
      const v = {...cur}, full = ks.length === 4, fit = full && labelFits(v);
      const score = pen + (full && !fit ? 5 : 0) + (full ? 4 * Math.abs(v.k - 4 * v.p - 4 * v.c - 9 * v.g) / Math.max(v.k, 1) : 0);
      if (!best || score < best.score) best = {score, v, fit};
      return;
    }
    for (const o of opts[ks[i]]) walk(i + 1, {...cur, [ks[i]]: o.v}, pen + o.pen);
  };
  walk(0, {}, 0);
  if (best) Object.assign(r, best.v);
  if (!fresh && !u) for (const k of ['k', 'p', 'c', 'g']) if (r[k] != null) { r[k + 'Por'] = r[k]; delete r[k]; }
  r.ok = !!best && best.fit && best.score <= 4;
  return r;
}
// as contas batem? kcal perto de 4p + 4c + 9g (fibras e polióis deixam um pouco abaixo) e nada impossível em 100 g
function labelFits(r) {
  if (r.p + r.c + r.g > 101 || r.k > 905) return false;
  const e = 4 * r.p + 4 * r.c + 9 * r.g;
  return Math.abs(r.k - e) <= Math.max(18, r.k * 0.12);
}
// apaga as linhas da tabela (bordas e divisórias) antes de ler: com elas o leitor junta tudo numa linha só.
// "Escuro" = bem mais escuro que a vizinhança (limiar local, aguenta sombra); linha = trecho escuro e comprido.
function cleanTable(src) {
  const W = src.width, H = src.height, d = src.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, W, H).data, W1 = W + 1;
  const g = new Uint8ClampedArray(W * H), I = new Float64Array(W1 * (H + 1)), dark = new Uint8Array(W * H), mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += g[y * W + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row; } }
  const r = Math.max(8, Math.round(Math.min(W, H) / 16));
  const mean = (x, y) => { const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    return (I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0)); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x] < mean(x, y) * 0.82) dark[y * W + x] = 1;
  const minH = Math.max(40, W * 0.07), minV = Math.max(40, H * 0.07);
  for (let y = 0; y < H; y++) { let s0 = -1; for (let x = 0; x <= W; x++) { const on = x < W && dark[y * W + x]; if (on && s0 < 0) s0 = x; if (!on && s0 >= 0) { if (x - s0 >= minH) for (let k = s0; k < x; k++) mask[y * W + k] = 1; s0 = -1; } } }
  for (let x = 0; x < W; x++) { let s0 = -1; for (let y = 0; y <= H; y++) { const on = y < H && dark[y * W + x]; if (on && s0 < 0) s0 = y; if (!on && s0 >= 0) { if (y - s0 >= minV) for (let k = s0; k < y; k++) mask[k * W + x] = 1; s0 = -1; } } }
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const o = out.getContext('2d'), oi = o.createImageData(W, H), od = oi.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let m = mask[i];
    if (!m) for (let dy = -1; dy <= 1 && !m; dy++) for (let dx = -1; dx <= 1 && !m; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < H && xx >= 0 && xx < W && mask[yy * W + xx]) m = 1; }
    const v = m ? Math.min(255, mean(x, y) * 1.05) : g[i]; od[i * 4] = od[i * 4 + 1] = od[i * 4 + 2] = v; od[i * 4 + 3] = 255;
  }
  o.putImageData(oi, 0, 0); return out;
}

let scan = null;
const loadJs = src => new Promise((ok, bad) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => bad(new Error('não carregou ' + src)); document.head.appendChild(el); });
async function ocrWorker(onProg) {
  await loadJs('ocr/tesseract.min.js');
  const base = new URL('ocr/', location.href).href;
  const w = await Tesseract.createWorker('por', 1, {workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true, workerBlobURL: false,
    logger: m => onProg && onProg(m)});
  await w.setParameters({tessedit_pageseg_mode: '6', preserve_interword_spaces: '1'});
  return w;
}
function stopScan() {
  if (!scan) return;
  const s = scan; scan = null; s.alive = false; clearTimeout(s.t);
  if (s.stream) s.stream.getTracks().forEach(t => t.stop());
  if (s.worker) s.worker.then(w => w && w.terminate()).catch(() => {});
}
// une as leituras: cada campo fica com o valor que mais apareceu; para quando as contas batem
function scanMerge(acc, r) {
  for (const k of ['k', 'p', 'c', 'g', 'u']) if (r[k] != null) { const m = acc[k] ||= {}; m[r[k]] = (m[r[k]] || 0) + 1; }
  if (r.ml) acc.ml = true;
  const best = k => { const m = acc[k]; if (!m) return null; return +Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; };
  const v = {k: best('k'), p: best('p'), c: best('c'), g: best('g'), u: best('u'), ml: !!acc.ml};
  // se a mais votada não fecha, tenta a leitura inteira desta vez (que fechou sozinha)
  const full = ['k', 'p', 'c', 'g'].every(k => v[k] != null);
  if (full && !labelFits(v) && r.ok) Object.assign(v, {k: r.k, p: r.p, c: r.c, g: r.g});
  v.ok = full && labelFits(v);
  // câmera: só dá por lido quando duas leituras chegam nos mesmos números e as contas batem
  if (r.ok) { const key = [r.k, r.p, r.c, r.g].join('|'), cb = acc.combo ||= {}; cb[key] = (cb[key] || 0) + 1; if (cb[key] >= 2) Object.assign(v, {k: r.k, p: r.p, c: r.c, g: r.g, ok: true, sure: true}); }
  v.n = (acc.n = (acc.n || 0) + 1);
  return v;
}
// nitidez (variância do laplaciano) e luz de um recorte pequeno
function frameQuality(cv) {
  const w = 240, h = Math.round(cv.height * w / cv.width), t = document.createElement('canvas'); t.width = w; t.height = h;
  const x = t.getContext('2d', {willReadFrequently: true}); x.drawImage(cv, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
  let sum = 0; for (let i = 0; i < w * h; i++) { g[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114; sum += g[i]; }
  let m = 0, m2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let i = y * w + 1; i < y * w + w - 1; i++) { const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; m += l; m2 += l * l; n++; }
  return {bright: sum / (w * h), sharp: m2 / n - (m / n) ** 2};
}
function scanChips(v) {
  const it = (k, l, f) => `<span class="scan-c ${v && v[k] != null ? 'on' : ''}">${l}${v && v[k] != null ? ' ' + f(v[k]) : ''}</span>`;
  return it('k', 'kcal', x => fmt0(x)) + it('c', 'Carbo', x => dec(x) + ' g') + it('p', 'Proteína', x => dec(x) + ' g') + it('g', 'Gordura', x => dec(x) + ' g') + it('u', 'Porção', x => fmt0(x) + (v.ml ? ' ml' : ' g'));
}
// abre a câmera; ao entender, volta para o formulário do alimento com os números (por 100 g) para conferir
function scanLabel(prefill, onSaved) {
  stopScan();
  openSheet(`<h2>Ler tabela nutricional</h2>
    <div class="scan" id="scan"><video id="scan-v" playsinline muted autoplay></video><div class="scan-box"></div><div class="scan-tip" id="scan-tip">Abrindo a câmera…</div></div>
    <div class="scan-got" id="scan-got">${scanChips(null)}</div>
    <div class="small muted" id="scan-load" style="margin-top:6px"></div>
    <div class="row" style="margin-top:12px"><button class="btn" data-action="scan-back">Voltar</button><div class="spacer"></div>
      <label class="btn soft">Escolher foto<input type="file" accept="image/*" id="scan-file" hidden></label></div>`);
  const s = scan = {alive: true, acc: {}, prefill, onSaved, last: null};
  const tip = t => { const el = $('#scan-tip'); if (el && s.alive) el.textContent = t; };
  s.worker = ocrWorker(m => { const el = $('#scan-load'); if (!el || !s.alive) return; el.textContent = m.status === 'recognizing text' ? '' : m.progress < 1 && /load/.test(m.status) ? 'Preparando o leitor (só na primeira vez)…' : ''; }).catch(e => { tip('Não consegui abrir o leitor'); console.warn(e); return null; });
  const v = $('#scan-v');
  if (!navigator.mediaDevices?.getUserMedia) { tip('Sem câmera aqui: use Escolher foto'); return; }
  navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1080}}, audio: false}).then(st => {
    if (!s.alive) { st.getTracks().forEach(t => t.stop()); return; }
    s.stream = st; v.srcObject = st; v.play().catch(() => {});
    tip('Enquadre a tabela no retângulo'); s.t = setTimeout(() => scanTick(s), 700);
  }).catch(() => tip('Sem acesso à câmera: use Escolher foto'));
}
// recorta do vídeo o que aparece dentro do retângulo (o vídeo é cortado para cobrir a caixa)
function scanGrab(s, maxW = 1600) {
  const v = $('#scan-v'), box = $('.scan-box'), wrap = $('#scan'); if (!v || !box || !v.videoWidth) return null;
  const W = wrap.clientWidth, H = wrap.clientHeight, vw = v.videoWidth, vh = v.videoHeight, k = Math.max(W / vw, H / vh);
  const ox = (W - vw * k) / 2, oy = (H - vh * k) / 2, b = box.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
  const sx = Math.max(0, (b.left - wr.left - ox) / k), sy = Math.max(0, (b.top - wr.top - oy) / k);
  const sw = Math.min(vw - sx, b.width / k), sh = Math.min(vh - sy, b.height / k);
  const out = Math.min(maxW, sw) / sw, cv = document.createElement('canvas'); cv.width = Math.round(sw * out); cv.height = Math.round(sh * out);
  cv.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  return cv;
}
function lineHeights(data) {
  const hs = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) if (l.confidence > 40 && l.text.trim().length > 2) hs.push(l.bbox.y1 - l.bbox.y0);
  hs.sort((a, b) => a - b); return {n: hs.length, med: hs.length ? hs[hs.length >> 1] : 0};
}
async function scanTick(s) {
  if (!s.alive) return;
  const again = ms => { if (s.alive) s.t = setTimeout(() => scanTick(s), ms); };
  const w = await s.worker; if (!s.alive) return;
  if (!w) return;
  const cv = scanGrab(s); if (!cv) return again(400);
  const q = frameQuality(cv), tip = t => { const el = $('#scan-tip'); if (el && s.alive) el.textContent = t; };
  if (q.bright < 55) { tip('Mais luz'); return again(600); }
  let data;
  try { data = (await w.recognize(cleanTable(cv), {}, {text: true, blocks: true})).data; } catch (e) { console.warn(e); return again(800); }
  if (!s.alive) return;
  const r = parseLabel(data.text), v = scanMerge(s.acc, r), lh = lineHeights(data), rel = lh.med / cv.height;
  s.last = v; const got = $('#scan-got'); if (got) got.innerHTML = scanChips(v);
  if (v.sure) { tip('Entendi ✓'); $('#scan')?.classList.add('done'); setTimeout(() => scanDone(s, v), 650); return; }
  const found = ['k', 'p', 'c', 'g'].filter(k => r[k] != null || r[k + 'Por'] != null).length;
  tip(r.kPor != null && !r.u && lh.n >= 3 ? 'Mostre também a linha da porção (ex.: Porção de 30 g)'
    : r.ok ? 'Segure parado…'
    : lh.n < 3 ? (q.sharp < 25 ? 'Está desfocado: afaste um pouco e segure firme' : 'Aponte para a tabela nutricional')
    : rel < 0.028 ? 'Aproxime'
    : data.confidence < 55 && q.sharp < 40 ? 'Está desfocado: segure firme'
    : rel > 0.11 || (found && found < 4 && lh.n < 6) ? 'Afaste um pouco: a tabela inteira no retângulo'
    : !found ? 'Enquadre a tabela no retângulo' : 'Segure parado…');
  again(150);
}
function scanDone(s, v) {
  if (!s.alive) return;
  const pre = s.prefill || {}, cb = s.onSaved; stopScan();
  newFoodForm({...pre, p: v.p ?? '', c: v.c ?? '', g: v.g ?? '', k: v.k ?? '', u: pre.u || v.u || '', un: pre.un || (v.u ? 'porção' : ''),
    note: v.ok ? `Lido da tabela${v.ml ? ' (por 100 ml)' : ''}. Confira os números antes de salvar.` : 'Li só uma parte, e as contas não fecharam: confira cada número com a embalagem antes de salvar.'}, cb);
}
// foto da galeria: uma leitura só, com a imagem inteira
async function scanFile(file) {
  const s = scan; if (!s || !file) return;
  const tip = t => { const el = $('#scan-tip'); if (el) el.textContent = t; };
  tip('Lendo a foto…');
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const w = await s.worker; if (!w || !s.alive) return;
    s.busyFile = true; clearTimeout(s.t);
    const r = parseLabel((await w.recognize(cleanTable(cv))).data.text), v = scanMerge({}, r);
    const got = $('#scan-got'); if (got) got.innerHTML = scanChips(v);
    if (['k', 'p', 'c', 'g'].filter(x => v[x] != null).length >= 3) return scanDone(s, v);
    tip('Não consegui ler essa foto: tente outra, mais de perto'); s.t = setTimeout(() => scanTick(s), 1500);
  } catch (e) { console.warn(e); tip('Não consegui abrir essa foto'); }
}

// nome completo: com o "tipo de" escolhido, nome do comum + o que a pessoa escreveu
const parName = (pid, detail) => { const p = food(pid), d = String(detail || '').trim(); if (!p) return d; return d && !normW(d).startsWith(normW(p.n)) ? `${p.n} ${d}` : d || p.n; };
/* ---------- código de barras (Gian 22/12) ----------
   Lê pela câmera no próprio celular (BarcodeDetector quando o navegador tem; senão ZXing, Apache 2.0, em ocr/).
   Procura primeiro na base do Shape Up (meus e da comunidade, id e<código>); se não tiver, no Open Food Facts
   (base aberta, ODbL), só aquele produto. Ao salvar, entra na base compartilhada: o próximo já acha aqui. */
const CODE_FMT = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
async function codeReader() {
  if ('BarcodeDetector' in window) {
    try { const ok = await BarcodeDetector.getSupportedFormats(); if (ok.includes('ean_13')) { const d = new BarcodeDetector({formats: CODE_FMT.filter(f => ok.includes(f))}); return async cv => { const r = await d.detect(cv); return r[0] ? r[0].rawValue : null; }; } } catch {}
  }
  await loadJs('ocr/zxing-0.23.min.js');
  const Z = window.ZXing, hints = new Map(), r = new Z.MultiFormatReader();
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true); r.setHints(hints);
  return async cv => {
    const W = cv.width, H = cv.height, d = cv.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, W, H).data, L = new Uint8ClampedArray(W * H);
    for (let i = 0; i < W * H; i++) L[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    try { return r.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(L, W, H)))).getText(); } catch { return null; } finally { r.reset(); }
  };
}
// abre a câmera até ler um código; onCode(código). Também dá para digitar os números.
function scanCode(onCode, onBack) {
  stopScan();
  openSheet(`<h2>Código de barras</h2>
    <div class="scan code" id="scan"><video id="scan-v" playsinline muted autoplay></video><div class="scan-box"></div><div class="scan-tip" id="scan-tip">Abrindo a câmera…</div></div>
    <div class="row" style="margin-top:12px;gap:8px"><input class="input" id="code-in" inputmode="numeric" placeholder="ou digite os números" autocomplete="off" enterkeyhint="search"><button class="btn soft" data-action="code-go">Buscar</button></div>
    <div class="row" style="margin-top:12px"><button class="btn" data-action="scan-back">Voltar</button></div>`);
  const s = scan = {alive: true, onCode, onBack: onBack || (() => closeSheet())};
  const tip = t => { const el = $('#scan-tip'); if (el && s.alive) el.textContent = t; };
  $('#code-in')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-action="code-go"]')?.click(); } });
  s.reader = codeReader().catch(e => { console.warn(e); tip('Não consegui abrir o leitor: digite os números'); return null; });
  const v = $('#scan-v');
  if (!navigator.mediaDevices?.getUserMedia) { tip('Sem câmera aqui: digite os números'); return; }
  navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1080}}, audio: false}).then(st => {
    if (!s.alive) { st.getTracks().forEach(t => t.stop()); return; }
    s.stream = st; v.srcObject = st; v.play().catch(() => {});
    tip('Aponte para o código de barras'); s.t = setTimeout(() => codeTick(s), 500);
  }).catch(() => tip('Sem acesso à câmera: digite os números'));
}
async function codeTick(s) {
  if (!s.alive) return;
  const rd = await s.reader; if (!s.alive || !rd) return;
  const cv = scanGrab(s, 1000);
  let code = null;
  if (cv) { try { code = await rd(cv); } catch (e) { console.warn(e); } }
  if (!s.alive) return;
  if (code && /^\d{8,14}$/.test(code)) {
    $('#scan')?.classList.add('done'); const el = $('#scan-tip'); if (el) el.textContent = code + ' ✓';
    vibra(40);
    setTimeout(() => { if (!s.alive) return; stopScan(); s.onCode(code); }, 350);
    return;
  }
  s.t = setTimeout(() => codeTick(s), 120);
}
// já está na base do Shape Up? (meus, depois os da comunidade)
function codeFood(code) {
  const mine = Object.values(S.foods).find(f => f.ean === code && !f.del); if (mine) return mine.id;
  const m = BASE['m:e' + code]; return m && !m.hide ? m.id : null;
}
// bebida alcoólica não precisa ter tabela no rótulo (Anvisa, RDC 429/2020), então o código de barras vinha sem macros.
// Gian 28/12 ("puxar o basicão"): sem tabela, usa os valores da bebida comum da base, como estimativa
const ALC_RX = /\b(cervejas?|chope|chopp|vinhos?|espumante|champanhe|prosecco|sidra|cacha[cç]a|aguardente|vodka|vodca|whisky|u[ií]sque|gin|rum|tequila|conhaque|caipirinha|caipiroska)\b/i;
const DRINKS = [
  ['Cerveja', 'Cerveja (com ou sem alcool)', /cervejas?|chope|chopp/i], ['Cerveja light ou sem álcool', 'Cerveja (com ou sem alcool) light', null],
  ['Vinho', 'Vinho', /vinhos?|espumante|champanhe|prosecco|sidra/i], ['Caipirinha', 'Caipirinha', /caipirinha|caipiroska/i],
  ['Cachaça', 'Cachaça', /cacha[cç]a|aguardente/i], ['Vodka ou gin', 'Vodka', /vodka|vodca|\bgin\b|tequila/i],
  ['Uísque', 'Uísque', /whisky|u[ií]sque|conhaque/i], ['Rum', 'Rum', /\brum\b/i],
];
const drinkFood = name => food('b:' + slug(name)) || allFoods().find(f => f.n === name) || null;
// a bebida comum para um produto do Open Food Facts: pelo nome, pela categoria ou pelo teor alcoólico
function drinkOf(o) {
  const n = o.n || '', alc = o.alc || 0, cats = o.cats || [];
  if (!(ALC_RX.test(n) || alc > 0.5 || cats.some(c => /alcoholic-beverages|beers|wines|spirits|liqueurs/.test(c)))) return null;
  let row = DRINKS.find(d => d[2] && d[2].test(n));
  if (!row && cats.some(c => /beers/.test(c))) row = DRINKS[0];
  if (!row && cats.some(c => /wines/.test(c))) row = DRINKS[2];
  if (!row && alc) row = alc <= 8 ? DRINKS[0] : alc <= 16 ? DRINKS[2] : DRINKS[5];
  if (row === DRINKS[0] && /light|sem [aá]lcool|zero [aá]lcool|0[,.]0\s*%/i.test(n)) row = DRINKS[1];
  const f = row && drinkFood(row[1]);
  return f ? {f, label: row[0]} : null;
}
// Open Food Facts: só o produto lido (nada de baixar a base inteira)
async function offProduct(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_pt,generic_name_pt,brands,nutriments,serving_quantity,quantity,categories_tags`, {cache: 'no-store'});
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('erro ' + r.status);
  const j = await r.json(); if (!j || j.status !== 1 || !j.product) return null;
  const P = j.product, nu = P.nutriments || {}, v = k => { const x = nu[k + '_100g']; return x == null || x === '' || !isFinite(+x) ? null : Math.round(+x * 10) / 10; };
  let k = v('energy-kcal'); if (k == null && v('energy') != null) k = Math.round(v('energy') / 4.184);
  const brand = String(P.brands || '').split(',')[0].trim();
  let n = String(P.product_name_pt || P.product_name || P.generic_name_pt || '').trim();
  if (brand && !normW(n).includes(normW(brand))) n = (n + ' ' + brand).trim();
  // porção: a do rótulo ou, em bebida, o volume da embalagem (350 ml)
  const qm = String(P.quantity || '').match(/(\d+(?:[.,]\d+)?)\s*ml\b/i), u = +P.serving_quantity || (qm ? +qm[1].replace(',', '.') : 0);
  // micronutrientes do rótulo (o Open Food Facts guarda tudo em g por 100 g): valem por cima dos estimados
  const OFFM = {fib: ['fiber', 1], ca: ['calcium', 1e3], fe: ['iron', 1e3], mg: ['magnesium', 1e3], po: ['potassium', 1e3], zn: ['zinc', 1e3], va: ['vitamin-a', 1e6], vc: ['vitamin-c', 1e3], b12: ['vitamin-b12', 1e6], fol: ['folates', 1e6], vd: ['vitamin-d', 1e6], na: ['sodium', 1e3]};
  const mi = {};
  for (const [k, [key, m]] of Object.entries(OFFM)) { const x = nu[key + '_100g'] ?? (k === 'fol' ? nu['vitamin-b9_100g'] : undefined); if (x !== '' && x != null && isFinite(+x) && +x >= 0) mi[k] = Math.round(+x * m * 100) / 100; }
  return {n, k, p: v('proteins'), c: v('carbohydrates'), g: v('fat'), u: u > 0 && u < 2000 ? Math.round(u) : null, alc: v('alcohol'), cats: Array.isArray(P.categories_tags) ? P.categories_tags : [], ...(Object.keys(mi).length ? {mi} : {})};
}
async function codeFlow(code, pre = {}, cb) {
  const id = codeFood(code);
  if (id) { toast('Achei: ' + food(id).n); if (cb) cb(id); else { sheetCtx = {}; newFoodForm({...food(id)}, null); } return; }
  openSheet(`<h2>Código ${esc(code)}</h2><div class="muted" style="padding:18px 0">Procurando no Open Food Facts…</div>`);
  let o = null, err = false;
  try { o = await offProduct(code); } catch (e) { console.warn(e); err = true; }
  const base = {...pre, ean: code};
  for (const k of ['p', 'c', 'g', 'k']) if (base[k] === '' || base[k] == null) delete base[k];
  const dr = o && drinkOf(o), un = o && o.u ? (dr ? 'unidade' : 'porção') : '';
  if (o && o.p != null && o.c != null && o.g != null) {
    newFoodForm({...base, n: o.n || base.n || '', p: o.p, c: o.c, g: o.g, k: o.k ?? '', u: base.u || o.u || '', un: base.un || un, ...(o.mi ? {mi: o.mi} : {}),
      note: 'Do Open Food Facts (base aberta). Confira com a embalagem e salve: fica na base do Shape Up para todo mundo.'}, cb);
  } else if (dr) {
    // o que o rótulo trouxer vale; o resto vem da bebida comum
    const b = dr.f, lab = o.k != null;
    newFoodForm({...base, alc: 1, n: o.n || base.n || dr.label, p: o.p ?? b.p, c: o.c ?? b.c, g: o.g ?? b.g, k: o.k ?? b.k, u: base.u || o.u || '', un: base.un || un,
      note: `Bebida alcoólica não precisa ter tabela no rótulo. ${lab ? 'O rótulo trouxe as calorias; o resto' : 'Os valores'} vêm de ${dr.label.toLowerCase()} comum da base: é uma estimativa. Confira e salve.`}, cb);
  } else if (o && o.k != null) {
    newFoodForm({...base, n: o.n || base.n || '', p: o.p ?? 0, c: o.c ?? 0, g: o.g ?? 0, k: o.k, u: base.u || o.u || '', un: base.un || un, ...(o.mi ? {mi: o.mi} : {}),
      note: 'Do Open Food Facts, que tinha só parte da tabela: o que faltava ficou 0. Confira com a embalagem e salve.'}, cb);
  } else if (o) newFoodForm({...base, n: o.n || base.n || '', drinks: 1, note: 'Achei o nome no Open Food Facts, mas sem a tabela. Leia a tabela com a câmera e salve: da próxima vez ele aparece para todo mundo.'}, cb);
  else newFoodForm({...base, drinks: 1, note: err ? 'Sem conexão para procurar o código agora. Leia a tabela com a câmera e salve.' : 'Esse código ainda não está em nenhuma base. Leia a tabela com a câmera e salve: da próxima vez ele aparece para todo mundo.'}, cb);
}
const foodFormVals = () => { const g = id => $('#' + id)?.value ?? '', c = sheetCtx || {}; return {n: c.nfPai ? parName(c.nfPai, g('nf-n')) : g('nf-n'), p: g('nf-p'), c: g('nf-c'), g: g('nf-g'), k: g('nf-k'), u: g('nf-u'), un: g('nf-un'), ...(c.nfPai ? {pai: c.nfPai} : {}), ...(c.nfEan ? {ean: c.nfEan} : {}), ...(c.editingId ? {id: c.editingId} : {})}; };
function saveFoodFromForm() {
  const pai = sheetCtx.nfPai, typed = $('#nf-n').value.trim(), n = pai ? parName(pai, typed) : typed;
  const p = num($('#nf-p').value) ?? 0, c = num($('#nf-c').value) ?? 0, g = num($('#nf-g').value) ?? 0;
  let k = num($('#nf-k').value);
  if (!typed) { toast(pai ? 'Escreva a marca ou o detalhe' : 'Dê um nome ao alimento'); return; }
  if (k == null) k = p * 4 + c * 4 + g * 9;
  const id = sheetCtx.editingId || 'c:' + uid(), old = S.foods[id] || {};
  // Gian 22/12: compartilhar é sempre sim, sem perguntar (sobe quando a pessoa tem conta)
  const share = id.startsWith('c:') ? 1 : 0, ean = sheetCtx.nfEan || old.ean, mi = sheetCtx.nfMi || old.mi, alc = sheetCtx.nfAlc || old.alc;
  S.foods[id] = {id, n, k: r1(k), p, c, g, u: num($('#nf-u').value), un: $('#nf-un').value.trim(), u_: now(), ...(share ? {share} : {}), ...(pai ? {pai} : {}), ...(ean ? {ean} : {}), ...(mi ? {mi} : {}), ...(alc ? {alc: 1} : {}), ...(old.pub ? {pub: old.pub, pubU: old.pubU} : {})};
  save();
  const cb = sheetCtx.onFoodSaved, fits = commOk({n, p, c, g, k: r1(k), alc});
  if (share && (acct() || {}).uid) acctSync().catch(() => {});
  toast(!fits ? 'Salvo. Confira: as calorias não batem com proteína, carbo e gordura' : 'Alimento salvo');
  if (cb) cb(id); else { closeSheet(); render(); }
}

/* ---------- entradas do diário ---------- */
function makeEntry(foodId, q, extra = {}) {
  const f = food(foodId);
  return {id: uid(), f: foodId, n: f.n, k: f.k, p: f.p, c: f.c, g: f.g, q, ...extra};
}
// Trocas automáticas para qualquer alimento: entre os que você já registrou e os do plano, os de perfil
// de macros parecido, na quantidade que iguala o macro principal (ou as kcal, se o alimento for misto).
function autoSubs(f, q) {
  if (!f || !q || sugOff()) return [];
  const prof = x => { const e = [x.p * 4, x.c * 4, x.g * 9], t = e[0] + e[1] + e[2] || 1; return e.map(v => v / t); };
  const pf = prof(f), mi = pf.indexOf(Math.max(...pf)), key = pf[mi] >= 0.5 ? ['p', 'c', 'g'][mi] : 'k';
  const target = f[key] * q / 100;
  if (!target) return [];
  const ids = new Set(), c0 = foodCat(f);
  for (const d of Object.values(S.days)) for (const arr of Object.values(d.meals || {})) for (const e of arr) ids.add(e.f);
  for (const d of Object.values(S.days)) for (const arr of Object.values(d.extra || {})) for (const x of arr) ids.add(x.f);
  for (const its of Object.values(S.plan.meals || {})) for (const it of its) for (const o of it.opts) ids.add(o.f);
  const out = [];
  for (const id of ids) {
    const g = food(id); if (!g || g.ing || g.n === f.n || !g[key] || avoided(g.id) || outOf(g.id)) continue;
    const pg = prof(g), dist = Math.abs(pg[0] - pf[0]) + Math.abs(pg[1] - pf[1]) + Math.abs(pg[2] - pf[2]);
    if (dist > 0.4) continue;
    let gq = target / g[key] * 100; gq = gq >= 20 ? Math.round(gq / 5) * 5 : Math.max(1, Math.round(gq));
    if (gq > 600) continue;
    out.push({f: g, q: gq, dist, t: catTier(c0, foodCat(g)), from: f});
  }
  return spreadSwaps(out.sort((a, b) => a.t - b.t || a.dist - b.dist), f).slice(0, 12);
}
// trocas além das que o grátis usa: só o nome, sem gramas nem macros (Gian 02/01)
const lockSubs = (L, id) => L.length ? premWrap('troca', L.slice(0, 5).map(f => `<div class="opt"><div class="top-l">${foodArt(f)}<b>${esc(f.n)}</b></div></div>`).join(''), id) : '';
function autoSubsHtml(subs, attrs) {
  const de = ((subs[0] || {}).from || {}).id || '';
  if (!premium() && !pqTem('troca', de) && subs.length > FREE_SUBS) return autoSubsHtml(subs.slice(0, FREE_SUBS), attrs) + lockSubs(subs.slice(FREE_SUBS).map(x => x.f), de);
  return subs.map((x, i) => { const om = macrosOf(x.f, x.q), nr = x.t === 0 || (x.from && subNear(x.from, x.f)); return `<button class="opt ${i >= 4 ? 'more' : ''} ${nr ? 'near' : ''}" data-action="auto-swap" data-f="${esc(x.f.id)}" data-q="${x.q}" ${attrs}>
    <div class="top-l">${foodArt(x.f)}<b>${esc(x.f.n)} · ${fmt0(x.q)} g${mq(x.f, x.q)}</b>${nr ? '' : FAR_TAG}</div><div class="delta">${fmt0(om.k)} kcal · ${LM.p} ${fmt1(om.p)} · ${LM.c} ${fmt1(om.c)} · ${LM.g} ${fmt1(om.g)}${costTxt(x.f.id, x.q)}</div></button>`; }).join('')
    + (subs.length > 4 ? `<button class="linkish small show-more" data-action="opts-more">Ver mais ${subs.length - 4} ${subs.length - 4 === 1 ? 'opção' : 'opções'}<i class="seta"></i></button>` : '');
}
/* ---------- o que a pessoa não come: sai do gerador e das sugestões ---------- */
const avoidMap = () => S.settings.avoid || (S.settings.avoid = {});
// Restrições por dieta, alergia e intolerância (Gian 22/12): cada alimento ganha marcas pelo nome (e pelo grupo).
// Saem do plano gerado, das trocas e das sugestões. Industrializados e alimentos de outros usuários não dá para saber
// a composição: com alergia, intolerância ou glúten, ficam fora das sugestões automáticas ("confira o rótulo").
const TAG_RX = {
  boi: /^(patinho|alcatra|carne(?! de (soja|frango|porco|peixe))|bife(?! de (frango|soja))|file mignon|contra ?file|coxao|maminha|picanha|musculo|acem|fraldinha|cupim|costela(?! suina)|lagarto|miolo|paleta|hamburguer(?! (de )?(soja|frango|vegetal|peixe))|almondega|figado(?! de galinha)|cordeiro|cabrito|steak|rosbife|cozido de carne)/,
  frango: /^(peito de frango|frango|sobrecoxa|coxa(?!o)|asa\b|file de frango|peru\b|chester|pato|avestruz|figado de galinha|galinha|peito de peru|nuggets?)|(?<!ovos? )\bde (frango|galinha|peru|pato)\b/,
  porco: /^(lombo|pernil|porco|bisteca|costela suina|bacon|presunto|apresuntado|linguica|salame|mortadela|salsicha|copa\b|toucinho|torresmo|panceta|lombo canadense|pastrami|blanquet)|\bde porco\b|\bsuin[oa]s?\b/,
  frutos_mar: /^(camarao|lula|polvo|marisco|mexilhao|ostra|siri|caranguejo|lagosta|vieira|kani|surimi|frutos do mar)|camarao|paella|frutos do mar|mariscos?\b|lagosta|caranguejo|\bsiri\b|mexilh|\bostras?\b|\blulas?\b|\bpolvo\b|\bkani\b/,
  // prato com peixe no meio do nome (Gian 23/12: o nome do prato não diz tudo)
  peixe: /de (peixe|bacalhau|atum|salmao|sardinha|tilapia|merluza|pescada)\b|moqueca|sushi|sashimi|temaki|niguiri|uramaki|hot roll/,
  ovo: /^(ovo|ovos|clara|gema|omelete|crepioca|maionese|quindim|pao de lo|fios de ovos)|maionese|empanad|milanesa|parmegiana|carbonara|quiche|souffle|sufle|pudim|omelete|panqueca|\bbolo\b|com ovos?\b|de ovos?\b/,
  leite: /^(leite(?! de (coco|soja|amendoa|aveia|castanha|arroz))|iogurte(?! (de soja|vegetal|vegano))|queijo(?! (vegano|vegetal))|requeijao|cottage|ricota|coalhada|kefir|skyr|petit suisse|creme de leite|nata|bebida lactea|danoninho|yakult|mu(c|ss|s)arela|parmesao|provolone|gorgonzola|burrata|cream cheese|labneh|manteiga(?! de (amendoim|cacau))|ghee|whey|caseina|chocolate ao leite|doce de leite|leite condensado|sorvete|pao de queijo|chantilly|brigadeiro|pudim|e?strog[ao]n(of|ov)+e?|lasanha|pizza|parmegiana|escondidinho|fricass|carbonara|quiche|empada|empadao|mousse|bolo|panqueca|molho branco|bechamel|gratinad)|parmegiana|gratinad|bechamel|molho branco|com queijo|de queijo|ao leite|com leite|e?strog[ao]n(of|ov)+e?|escondidinho|fricass/,
  lactose_free: /(zero|sem|0%) lactose|lactose free|whey protein isolado/,
  gluten: /^(pao(?! de queijo)|torrada|macarrao(?! de arroz)|massa(?! de (mandioca|tapioca))|espaguete|talharim|penne|lasanha|nhoque|biscoito(?! de (arroz|polvilho))|bolacha(?! de arroz)|cream cracker|wrap|rap ?10|tortilha(?! de milho)|pizza|bolo|torta|croissant|cookie|wafer|panqueca|crepe|empanad|milanesa|kibe|quibe|esfiha|coxinha|pastel|sanduiche|cerveja|seitan|cevada|centeio|trigo|farinha de trigo|farelo de trigo|cuscuz marroquino|granola|aveia|farelo de aveia|cereal|sucrilhos|barra de cereal|bisnaguinha|nuggets?|hamburguer de lanchonete|e?strog[ao]n(of|ov)+e?|parmegiana|quiche|empada|empadao|torta|bechamel|molho branco)|empanad|milanesa|parmegiana|a dore\b|farinha de trigo|com farinha|e?strog[ao]n(of|ov)+e?|lasanha|nhoque|panqueca|pastel|coxinha|esfiha|\bkibe|\bquibe/,
  gluten_free: /sem gluten|gluten free/,
  soja: /^(soja|tofu|edamame|proteina (texturizada|de soja|isolada de soja)|pts\b|leite de soja|iogurte de soja|molho shoyu|shoyu|missô|misso)|(texturizada|farinha|farelo|carne|queijo) de soja/,
  amendoim: /^(amendoim|pasta de amendoim|pacoca|pe[ -]de[ -]moleque|manteiga de amendoim)/,
  castanhas: /^(castanha(?! portuguesa)|amendoa|nozes|noz\b|avela|creme de avela|macadamia|pistache|baru|pecan|mix de (castanhas|nuts)|pasta de (castanha|amendoa)|leite de (castanha|amendoa)|pinoli)|castanha[ -]do[ -]para|castanha de caju/,
  mel: /^(mel\b|melado)/,
  // Gian 23/12: gergelim, açúcar e doces, embutidos e pouco sal
  gergelim: /gergelim|tahine|tahini|homus|hummus|halva/,
  doce: /^(acucar|refrigerante|xarope|calda|sorvete|picole|achocolatado|leite condensado|doce de leite|goiabada|bala\b|chiclete|mel\b|melado|rapadura)/,
  embutido: /^(presunto|apresuntado|salame|mortadela|salsicha|linguica|blanquet|peito de peru|lombo canadense|pastrami|bacon|copa\b|pepperoni|rosbife|chester fatiado|peito de frango defumado)/,
  salgado: /^(shoyu|molho shoyu|molho ingles|sal\b|caldo(?! de cana)|tempero pronto|salgadinho|macarrao instantaneo|miojo|carne seca|charque|carne de sol|bacalhau salgado|azeitona|picles|missô|misso)|defumad/,
};
// o que o nome não diz, mas a comida costuma levar
const TAG_MAIS = [
  [/^(achocolatado (pronto|maltado)|bombom|chocolate (branco|granulado|recheado)|biscoito (recheado|folhado)|wafer|picole com|creme de (ricota|avela|chocolate)|complemento alimentar|sobremesa lactea|trufa\b|composto lacteo|molho (pesto|cremoso de queijo)|pao de (alho|mel)|cappuccino|capuccino|doce de leite|uramaki.*cream cheese)/, 'leite'],
  [/^(achocolatado maltado|hamburguer de rede|cevad|gluten de trigo|rosquinha|guioza|farinha panko|molho tare|waffle|pretzel|brioche|bisnaguinha|sanduiche|massa (filo|folhada|recheada))/, 'gluten'],
  [/^(bomba\b|pave\b|cuca\b|tortas?\b|brownie|madeleine|petit gateau|bolinho pronto|brioche|waffle|panqueca|mistura para (brownie|panqueca)|cookie)/, 'gluten leite ovo'],
  [/^(molho para salada cremoso|nuggets|massa recheada)/, 'ovo'],
  [/^(cavala|garoupa|tainha|caviar|kimchi)/, 'peixe'], [/^(carpaccio de carne|coelho|javali|proteina da carne)/, 'boi'], [/^(guioza|orelha de porco|pe de porco)/, 'porco'],
  [/^(tempeh|molho tare)/, 'soja'], [/^babaganuche/, 'gergelim'], [/^(empada|empadao|risole)( light)?$|^caruru \(/, 'frutos_mar'], [/^caruru \(/, 'castanhas amendoim'], [/^molho pesto/, 'castanhas'],
];
// feito de planta: o começo do nome engana ("leite de aveia", "linguiça vegetal")
const TAG_VEG = /^(leite|iogurte|queijo|requeijao|creme de leite|leite condensado|manteiga|carne|hamburguer|linguica|maionese|bebida) (de (soja|aveia|amendoas?|castanhas?|coco|arroz|cacau)\b|vegeta|vegan)|^requeijao de castanha/, TAG_ANIMAL = ['leite', 'lactose', 'boi', 'frango', 'porco', 'ovo', 'embutido'];
const tagMemo = {};
function foodTags(f) {
  if (!f) return new Set();
  if (f.ing) return new Set(partsOf(f, 100).flatMap(([x]) => [...foodTags(x)])); // receita: vale o que ela leva, não o nome
  const k = f.id + '|' + f.n; if (tagMemo[k]) return tagMemo[k];
  const n = norm(f.n).replace(/,/g, ''), t = new Set((f.tg || '').split(' ').filter(Boolean)), c = foodCat(f); // "Farinha, de trigo" da TACO também é farinha de trigo
  for (const [tag, rx] of Object.entries(TAG_RX)) if (rx.test(n)) t.add(tag);
  for (const [rx, l] of TAG_MAIS) if (rx.test(n)) for (const x of l.split(' ')) t.add(x);
  if (c === 'peixe') t.add(t.has('frutos_mar') ? 'frutos_mar' : 'peixe');
  if (c === 'doce') t.add('doce');
  if (c === 'frios') t.add('embutido');
  // muito sódio em 100 g, sem contar o sal que a pessoa põe (embutidos, queijos curados, molhos)
  { const mi = (window.MICRO || {f: {}}).f[f.id]; if (mi && mi[5] >= 800) t.add('salgado'); }
  if (c === 'frios') { if (!t.has('frango')) t.add('porco'); }
  if (c === 'carne' && !t.has('frango') && !t.has('porco') && !/texturizada|soja|tofu|vegetal/.test(n)) t.add('boi');
  if ((t.has('porco') || t.has('frango')) && /\bde (porco|frango|galinha|peru|pato)\b|\bsuin[oa]s?\b/.test(n) && !/\b(boi|bovin[oa]s?|vaca|mist[oa])\b/.test(n)) t.delete('boi'); // costela de porco, coração de frango
  if (c === 'laticinio' || c === 'proteina_po' && /whey|caseina/.test(n)) t.add('leite');
  if (TAG_VEG.test(n)) for (const x of TAG_ANIMAL) t.delete(x);
  if (t.has('leite') && !t.has('lactose_free') && !/^(parmesao|provolone)/.test(n)) t.add('lactose');
  if (t.has('gluten_free')) { t.delete('gluten'); }
  // composição desconhecida: industrializado, produto antigo de marca e alimento de outro usuário
  if (f.ind || /^(o|m):/.test(f.id || '')) t.add('desconhecido');
  return (tagMemo[k] = t);
}
// Não gosto e restrição são uma coisa só, "Não como" (Gian 28/12): uma lista, com grupos prontos e alimentos avulsos.
// Sem nome de doença na tela (Gian 23/12, cartão 3). Quem marca um grupo de ALLERGY segue com a proteção de alergia:
// industrializado e alimento de outra pessoa contam como composição desconhecida.
const RESTR = [
  ['Dieta', [['vegetariano', 'Vegetariano (ovo-lacto)', ['boi', 'frango', 'porco', 'peixe', 'frutos_mar']], ['vegano', 'Vegano', ['boi', 'frango', 'porco', 'peixe', 'frutos_mar', 'ovo', 'leite', 'mel']], ['pescetariano', 'Pescetariano', ['boi', 'frango', 'porco']], ['sal', 'Menos sal', ['salgado']]]],
  ['Não como', [['gluten', 'Glúten', ['gluten']], ['lactose', 'Lactose', ['lactose']], ['leite', 'Leite e derivados', ['leite']], ['ovo', 'Ovo', ['ovo']], ['peixe', 'Peixe', ['peixe']], ['frutos_mar', 'Frutos do mar', ['frutos_mar']], ['amendoim', 'Amendoim', ['amendoim']], ['castanhas', 'Castanhas', ['castanhas']], ['soja', 'Soja', ['soja']], ['gergelim', 'Gergelim', ['gergelim']], ['boi', 'Carne vermelha', ['boi']], ['porco', 'Porco', ['porco']], ['frango', 'Frango', ['frango']], ['embutido', 'Embutidos', ['embutido']], ['doce', 'Açúcar e doces', ['doce']]]],
];
const RESTR_MAP = Object.fromEntries(RESTR.flatMap(([, l]) => l.map(([k, , tags]) => [k, tags])));
const ALLERGY = new Set(['gluten', 'lactose', 'leite', 'ovo', 'peixe', 'frutos_mar', 'amendoim', 'castanhas', 'soja', 'gergelim']);
const restrOn = () => S.settings.restr || [];
function restrBlocks(f) {
  const r = restrOn();
  if (!f || !r.length) return false;
  const t = foodTags(f);
  if (f.ing) return partsOf(f, 100).some(([x]) => restrBlocks(x));
  for (const k of r) { for (const tag of RESTR_MAP[k] || []) if (t.has(tag)) return true; if (ALLERGY.has(k) && t.has('desconhecido')) return true; }
  return false;
}
const avoided = id => { const a = S.settings.avoid || {}, f = food(id); return !!a[id] || !!(f && f.to && a[f.to]) || Object.keys(a).some(k => (BASE[k] || {}).to === id) || !!(f && f.ing && (a[f.rb] || f.ing.some(x => a[x[0]]))) || restrBlocks(f); };
// aviso, sem impedir (Gian 23/12: mesmo restrição só avisa; a pessoa ainda pode comer)
const NAO_COMO = 'não como';
const avoidTag = id => { if (!avoided(id)) return ''; const w = avoidWhy(id); return `<span class="swap-tag why">${w === NAO_COMO ? w : 'evitar · ' + esc(w)}</span>`; };
const avoidPor = id => { const w = avoidWhy(id); return w === NAO_COMO ? '' : ` (${esc(w)})`; };
// por que está riscado (Gian 23/12: o iogurte apareceu riscado sem dizer que era pelos gases)
function avoidWhy(id) {
  const a = (S.settings.avoid || {})[id]; if (a) return NAO_COMO; // 'd' ou 'r' nos dados antigos: tanto faz
  const f = food(id); if (!f) return '';
  if (f.ing) { const x = partsOf(f, 100).find(([x]) => avoided(x.id)); return x ? avoidWhy(x[0].id) : NAO_COMO; }
  const t = foodTags(f);
  for (const k of restrOn()) if ((RESTR_MAP[k] || []).some(x => t.has(x)) || (ALLERGY.has(k) && t.has('desconhecido'))) { const l = RESTR.flatMap(([, l]) => l).find(x => x[0] === k); return l ? l[1].replace(/ \(.*\)$/, '').toLowerCase() : 'restrição'; }
  return '';
}
/* ---------- alérgenos (Gian 23/12: "o app não conhece a receita; para todo mundo que marcar alergia, avisar") ----------
   Quem marca algum ingrediente a evitar (menos "Menos sal") vê "verifique os alérgenos" em todo alimento que não é
   in natura: prato, produto pronto, de marca, de outra pessoa ou criado pela própria pessoa. Na dúvida, avisa. */
const allergyOn = () => restrOn().some(k => ALLERGY.has(k));
// prato ou preparação com vários ingredientes: além do aviso, não entra nas sugestões de quem marcou ingrediente
const DISH_RX = /e?strog[ao]n(of|ov)+e?|lasanha|pizza|feijoada|escondidinho|moqueca|\bbobo\b|paella|risot|fricass|carbonara|bolonhesa|parmegiana|milanesa|empanad|\btorta|quiche|empada|pastel|coxinha|esfiha|esfirra|\bkibe|\bquibe|croquete|bolinho|sanduiche|hamburguer|nuggets?|panqueca|farofa|\btutu\b|tropeiro|baiao|vatapa|acaraje|caruru(?!,? cru)|yakisoba|sushi|temaki|maionese|molho|souffle|sufle|gratinad|recheado|ensopad|cozido de|\bsopa\b|\bcaldo\b|creme de (?!leite)|\bpure\b|mousse|pudim|\bbolo\b|salpicao|arroz.doce|^arroz (a|de|com) |a baiana|gemada|cafe da manha|almondega|steak|\brole\b|salada de (batata|maionese|macarrao)|cuscuz paulista|virado|picadinho|galinhada|carreteiro|nhoque|canelone|ravioli|capeletti|macarronada|omelete|crepioca|\bcom\b(?! (casca|pele|osso|sal\b|gordura|semente))/;
const isDish = f => !!f && (!!f.lan || f.grp === 'Alimentos preparados' || DISH_RX.test(norm(f.n)));
// in natura (ou só cozido, assado, grelhado): fruta, legume, verdura, carne, peixe, ovo, feijão e afins, arroz,
// batata, castanha, e poucos outros pelo nome. Pão, queijo, conserva, pó, embutido, doce: avisa
const NAT_CAT = new Set(['fruta', 'vegetal', 'carne', 'peixe', 'ovo', 'leguminosa', 'amido', 'oleaginosa']);
const NAT_RX = /^(leite( de (vaca|cabra))?( (integral|desnatado|semidesnatado|uht|pasteurizado))*$|agua de coco|coco agua de|iogurte natural|coalhada\b|azeite|oleo de|manteiga(?! de)|ghee|aveia|farelo de aveia|quinoa|chia|linhaca|agua\b|cafe\b(?!.*(soluvel|com|capuccino))|cha\b)/;
const PROC_RX = /conserva|enlatad|tonica|batata (palha|palito|chips|smiles)|em oleo\b|uva passa|^passa\b|tomate seco|ovomaltine|pascoa|em pasta|\bvegetal\b|carne de soja|cuscuz(?! de milho)|caramelizad|amanteigad|apimentad|\bdiet\b|\blight\b|japones|crocante|confeitad|cobert|arroz.doce|\blata\b|calda|cristalizad|em barra|(^|, )doce\b(?!, (cozida|crua|assada))|doce (de|em)\b|geleia|extrato|industrializad|instantane|pronto|temperad|defumad|desidratad|texturizada|\btofu|homus|hummus|tahine|tahini|pasta de|creme de|mix de|ralado|kani|surimi|macarrao|massa\b|espaguete|talharim|penne|biscoito|bolacha|\bpao\b|torrada|cereal|granola|barra|whey|proteina|\bpo\b|em po|margarina|creme vegetal|achocolatado|refrigerante|suco (?!natural)|\bnectar\b|energetico|isotonico|bebida/;
function inNatura(f) {
  if (f && f.ing) return partsOf(f, 100).every(([x]) => x.id === 'b:sal' || inNatura(x));
  if (!f || !/^b:/.test(f.id || '') || f.lan || f.ind || isDish(f)) return false;
  if (['Miscelâneas', 'Outros alimentos industrializados', 'Produtos açucarados', 'Alimentos preparados'].includes(f.grp)) return false;
  const n = norm(f.n).replace(/,/g, '').replace(/fruta-pao/, 'fruta'), c = foodCat(f);
  if (PROC_RX.test(n)) return false;
  // cereais e farinhas: só o grão (arroz, milho, aveia, quinoa); mistura, mingau e farinha avisam
  if (c === 'amido' && (/mistura|infantil|mingau|curau|farinha|amido|fecula|polvilho|pre-cozid|flocos|puba|pamonha/.test(n) || f.grp === 'Cereais e derivados' && !/^(arroz|milho verde|milho|canjica|aveia|quinoa)\b/.test(n))) return false;
  return NAT_CAT.has(c) || NAT_RX.test(n);
}
const algWarn = f => !!f && allergyOn() && !inNatura(f) && !avoided(f.id);
const ALG_TAG = '<span class="swap-tag why">verifique os alérgenos</span>';
const algTag = f => algWarn(f) ? ALG_TAG : '';
const ALG_NOTE = 'O app não conhece a receita de cada prato. Se você tem alergia, verifique sempre os ingredientes e o preparo.';
/* ---------- restrição marcada ou retirada: o plano se ajusta (Gian 23/12) ----------
   Se o principal de algum item do plano que vale hoje muda, aparece o que muda para aceitar. Aceito, vira um plano
   novo a partir de hoje, com nome novo (os dias anteriores ficam com o de antes). Sem nada a mudar, não avisa.
   Recusado, o item fica no plano com o aviso "evitar" e a pessoa decide na hora (nunca impede de comer).
   Ao desmarcar, o que tinha saído por causa dela volta (it.was guarda o original e o que entrou no lugar). */
function planFixes(P = S.plan) {
  const out = [];
  if (!P || !P.meals) return out;
  for (const m of pmeals(P)) {
    for (const it of P.meals[m.id] || []) {
      const o0 = it.opts[0], f0 = o0 && food(o0.f); if (!f0) continue;
      if (it.was && it.was.to === o0.f && food(it.was.f) && !avoided(it.was.f)) { out.push({m, it, kind: 'back', from: {f: f0, q: o0.q}, to: {f: food(it.was.f), q: it.was.q}}); continue; }
      if (!avoided(f0.id)) continue;
      // primeiro as trocas do próprio plano (as do mesmo grupo), depois as calculadas na hora
      const refM = macrosOf(f0, o0.q);
      const pl = it.opts.map((o, i) => ({o, i, f: food(o.f)})).filter(x => x.i && x.f && !avoided(x.f.id))
        .sort((a, b) => (subNear(f0, b.f) - subNear(f0, a.f)) || RATE_ORD[rateSwap(refM, macrosOf(a.f, a.o.q)).cls] - RATE_ORD[rateSwap(refM, macrosOf(b.f, b.o.q)).cls]);
      let to = null, oi = -1;
      if (pl.length) { to = {f: pl[0].f, q: pl[0].o.q}; oi = pl[0].i; }
      else { const a = itemAutoSubs(it, 8, true)[0]; if (a) to = {f: a.f, q: a.q}; }
      out.push({m, it, kind: to ? 'swap' : 'out', from: {f: f0, q: o0.q}, to, oi, why: avoidWhy(f0.id)});
    }
    for (const it of (P.gone || {})[m.id] || []) if (it.was && food(it.was.f) && !avoided(it.was.f)) out.push({m, it, kind: 'in', to: {f: food(it.was.f), q: it.was.q}});
  }
  return out;
}
// prioridade (Gian 23/12): mudar em Configurações mostra o que muda no plano; só fica se aceitar, senão volta.
// Troca o principal só por um da mesma família (fruta por fruta, arroz por batata) e só quando a diferença vale a pena.
const PRIO_ORD = ['preco', 'meio', 'nutri'];
const prioLabel = k => (GEN_PRIO.find(x => x[0] === k) || GEN_PRIO[0])[1].toLowerCase();
function prioFixes(prio, P = S.plan) {
  const out = [], pr = (f, q) => { const v = genPrice(f.id); return v == null ? null : v * q / 100; };
  for (const m of pmeals(P)) for (const it of P.meals[m.id] || []) {
    const o0 = it.opts[0], f0 = o0 && food(o0.f); if (!f0 || avoided(f0.id)) continue;
    const c0 = pr(f0, o0.q), n0 = nutScore(f0, o0.q) + (NUTRI_PREF.includes(f0.n) ? 0.1 : 0);
    const cands = [...it.opts.slice(1).map((o, j) => ({f: food(o.f), q: o.q, oi: j + 1})), ...itemAutoSubs(it, 8, true).map(x => ({f: x.f, q: x.q, oi: -1}))]
      .filter(x => x.f && !avoided(x.f.id) && x.f.id !== f0.id && subNear(f0, x.f));
    let best = null;
    for (const x of cands) {
      const c = pr(x.f, x.q), n = nutScore(x.f, x.q) + (NUTRI_PREF.includes(x.f.n) ? 0.1 : 0);
      let gain;
      if (prio === 'preco') gain = c != null && c0 != null && c <= c0 * 0.85 && n >= n0 - 0.2 ? (c0 - c) / c0 : -1;
      else if (prio === 'nutri') gain = n >= n0 + 0.15 ? n - n0 : -1;
      else gain = c != null && c0 != null ? (n - n0) / Math.max(n0, 0.5) + (c0 - c) / c0 - 0.25 : -1;
      if (gain > 0 && (!best || gain > best.gain)) best = {...x, gain, c, n};
    }
    if (best) out.push({m, it, kind: 'swap', prio: true, from: {f: f0, q: o0.q, c: c0, n: n0}, to: {f: best.f, q: best.q, c: best.c, n: best.n}, oi: best.oi, why: prioLabel(prio)});
  }
  return out;
}
const fixSig = fx => fx.map(x => `${x.it.id}:${x.kind}:${x.to ? x.to.f.id : ''}`).join('|');
// o nome diz quais restrições moldaram o plano depois do ajuste (as que já estavam e as novas)
function fixName(fx, P = S.plan) {
  const back = new Set(fx.filter(x => x.kind === 'back' || x.kind === 'in').map(x => x.it.id)), why = new Set(fx.filter(x => x.why).map(x => x.why));
  for (const its of [...Object.values(P.meals || {}), ...Object.values(P.gone || {})]) for (const it of its) if (it.was && !back.has(it.id)) { const w = avoidWhy(it.was.f); if (w) why.add(w); }
  why.delete(NAO_COMO); // “Ajustado em 28/12 (não como)” não diz nada
  return `Ajustado em ${shortDate(todayISO())}${why.size ? ` (${[...why].join(', ')})` : ''}`;
}
function planFixSheet(fx = planFixes(), prev = null, pm = null) {
  if (!fx.length) return false;
  if (pm) return prioFixSheet(fx, pm);
  sheetCtx = {fix: fx, prev};
  const short = m => esc(m.name.replace(/^.*·\s*/, '')), it2 = x => `${esc(x.f.n)} ${fmt0(x.q)} g`, whys = [...new Set(fx.filter(x => x.why).map(x => x.why))];
  let d = ZERO;
  for (const x of fx) { if (x.from) d = addM(d, {k: -x.from.f.k * x.from.q / 100, p: -x.from.f.p * x.from.q / 100, c: -x.from.f.c * x.from.q / 100, g: -x.from.f.g * x.from.q / 100}); if (x.to) d = addM(d, macrosOf(x.to.f, x.to.q)); }
  const tot = pmeals(S.plan).reduce((t, m) => addM(t, planMealTotal(m.id)), ZERO), aft = addM(tot, d);
  const outN = fx.filter(x => x.kind === 'out').length, pDrop = aft.p < tot.p * 0.9, kDrop = aft.k < tot.k * 0.93;
  const big = outN > 0 || pDrop || kDrop || fx.filter(x => x.kind === 'swap').length >= 5;
  const rows = fx.map((x, i) => `${i && fx[i - 1].m.id === x.m.id ? '' : `<div class="comp-mt fx-h">${short(x.m)}</div>`}<div class="fx-r">${
    x.kind === 'swap' ? `<s>${it2(x.from)}</s> → <b>${it2(x.to)}</b>` :
    x.kind === 'out' ? `<s>${it2(x.from)}</s> <b>sai do plano</b><br><span class="small muted">Sem troca parecida.</span>` :
    x.kind === 'back' ? `<s>${it2(x.from)}</s> → <b>volta ${it2(x.to)}</b>` : `<b>volta ${it2(x.to)}</b>`}${x.why && whys.length > 1 ? ` <span class="swap-tag why">${esc(x.why)}</span>` : ''}</div>`).join('');
  const same = (S.plan.from || '') === todayISO();
  openSheet(`<h2>Isso muda o seu plano</h2>
    <div class="small muted" style="margin-bottom:8px">${whys.length === 1 ? `${whys[0] === NAO_COMO ? 'Pelo que você não come' : `Por causa de “${esc(whys[0])}”`}, estes itens do plano mudam:` : whys.length ? 'Pelo que você não come, estes itens do plano mudam:' : 'Com essa mudança, o que tinha saído do plano pode voltar:'}</div>
    ${S.settings.fodGone ? '<div class="small" style="margin-bottom:8px">A opção de gases saiu do app. O que tinha saído por causa dela pode voltar.</div>' : ''}
    ${rows}
    <div class="plan-sum" style="margin-top:10px">${fmt0(tot.k)} → <b>${fmt0(aft.k)}</b> kcal · ${LM.p} ${pDrop ? `<b class="fx-low">${fmt0(aft.p)}</b> (era ${fmt0(tot.p)})` : fmt0(aft.p)} · ${LM.c} ${fmt0(aft.c)} · ${LM.g} ${fmt0(aft.g)} g</div>
    ${big ? `<div class="fix-ban" style="display:block;margin:10px 0">${outN ? `${outN === 1 ? 'Um item fica' : `${outN} itens ficam`} sem troca parecida${pDrop || kDrop ? ', e o plano fica abaixo da sua meta' : ''}. ` : 'Muda bastante coisa. '}O melhor é gerar um plano novo, que já monta as refeições sem o que você não come.</div>
      <button class="btn primary wide" data-action="fix-gen">Gerar um plano novo</button>
      <button class="btn soft wide" style="margin-top:8px" data-action="fix-ok">Ajustar só estes itens</button>`
    : `<button class="btn primary wide" data-action="fix-ok">Aceitar e ajustar o plano</button>`}
    <div class="small muted" style="margin:6px 0 10px">${same ? `O plano de hoje passa a se chamar “${esc(fixName(fx))}”.` : `Ajustando, vira um plano novo, “${esc(fixName(fx))}”, valendo a partir de hoje (${shortDate(todayISO())}). Os dias anteriores continuam com o plano de antes.`}</div>
    <button class="btn soft wide" data-action="fix-no">Manter o plano como está</button>
    <div class="small muted" style="margin-top:6px">${fx.some(x => x.why) ? 'O que você marcou continua valendo para as sugestões e para o próximo plano gerado, e os itens do plano ficam com um aviso. Dá para comer mesmo assim.' : 'O plano fica como está.'}</div>
    ${prev ? `<button class="linkish small" style="margin-top:8px" data-action="fix-undo">Desmarcar o que acabei de mudar</button>` : ''}`);
  return true;
}
function prioFixSheet(fx, pm) {
  // fechar sem responder também desfaz (Gian: "só aplica a decisão se a pessoa disser sim, senão desfaz")
  const undo = () => { (S.settings.gen ||= {}).prio = pm.old; S.settings.u = now(); save(); render(); toast(`Prioridade continua: ${prioLabel(pm.old)}`); nextPref(); };
  sheetCtx = {fix: fx, prio: pm, onClose: undo, after: nextPref};
  const short = m => esc(m.name.replace(/^.*·\s*/, '')), it2 = x => `${esc(x.f.n)} ${fmt0(x.q)} g`, pOn = premium() && (pricesOn() || pm.prio !== 'nutri');
  let c0 = 0, c1 = 0; for (const x of fx) { c0 += x.from.c || 0; c1 += x.to.c ?? x.from.c ?? 0; }
  const G = microGoals(), better = x => { if (!microOn()) return []; const a = microOf(x.from.f) || {}, b = microOf(x.to.f) || {}; return MORD.filter(k => k !== 'na' && k !== 'vd' && G[k] && ((b[k] || 0) * x.to.q - (a[k] || 0) * x.from.q) / 100 / G[k] >= 0.08).slice(0, 2).map(k => MINFO[k][0].toLowerCase()); };
  const rows = fx.map((x, i) => { const bt = better(x); return `${i && fx[i - 1].m.id === x.m.id ? '' : `<div class="comp-mt fx-h">${short(x.m)}</div>`}<div class="fx-r"><s>${it2(x.from)}</s> → <b>${it2(x.to)}</b>${
    pOn && x.from.c != null && x.to.c != null ? `<br><span class="small muted">${fmtR(x.from.c)} → ${fmtR(x.to.c)}${bt.length ? ' · mais ' + bt.join(' e ') : ''}</span>` : bt.length ? `<br><span class="small muted">mais ${bt.join(' e ')}</span>` : ''}</div>`; }).join('');
  openSheet(`<h2>Isso muda o seu plano</h2>
    <div class="small muted" style="margin-bottom:8px">Priorizando <b>${esc(prioLabel(pm.prio))}</b>, estes itens trocam por outros parecidos:</div>
    ${rows}
    ${pOn && c0 ? `<div class="plan-sum" style="margin-top:10px">Custo desses itens: ${fmtR(c0)} → <b>${fmtR(c1)}</b> por dia (${c1 < c0 ? '−' : '+'}${fmtR(Math.abs(c1 - c0) * 30, 0)} por mês)</div>` : ''}
    <button class="btn primary wide" style="margin-top:12px" data-action="fix-ok">Aceitar e ajustar o plano</button>
    <div class="small muted" style="margin:6px 0 10px">Vira um plano novo, “${esc(fixName(fx))}”, valendo a partir de hoje. Os dias anteriores continuam com o plano de antes.</div>
    <button class="btn soft wide" data-action="fix-no">Não, manter ${esc(prioLabel(pm.old))}</button>`);
  return true;
}
function planFixApply(fx) {
  planVersionEdit(fixName(fx, S.plan), P => {
  const pz = fx.find(x => x.prio); if (pz && P.gen) P.gen.prio = (S.settings.gen || {}).prio;
  const ids = new Set();
  for (const x of fx) {
    const mid = x.m.id, arr = (P.meals[mid] ||= []), gone = ((P.gone ||= {})[mid] ||= []);
    const it = arr.find(y => y.id === x.it.id) || gone.find(y => y.id === x.it.id); if (!it) continue;
    ids.add(it.id);
    if (x.kind === 'swap') {
      if (!x.prio) it.was = {f: (it.was && it.was.f) || x.from.f.id, q: (it.was && it.was.q) || x.from.q, to: x.to.f.id};
      it.opts = x.oi > 0 ? [it.opts[x.oi], ...it.opts.filter((_, j) => j && j !== x.oi)] : [{f: x.to.f.id, q: x.to.q}, ...it.opts.slice(1).filter(o => o.f !== x.to.f.id)];
    } else if (x.kind === 'out') {
      it.was = {f: (it.was && it.was.f) || x.from.f.id, q: (it.was && it.was.q) || x.from.q};
      arr.splice(arr.indexOf(it), 1); gone.push(it);
    } else if (x.kind === 'back') {
      it.opts = [{f: it.was.f, q: it.was.q}, ...it.opts.filter(o => o.f !== it.was.f)]; delete it.was;
    } else {
      gone.splice(gone.indexOf(it), 1); it.opts = [{f: it.was.f, q: it.was.q}, ...it.opts.filter(o => o.f !== it.was.f)]; delete it.was; arr.push(it);
    }
    if (!gone.length) delete P.gone[mid];
  }
  if (P.gone && !Object.keys(P.gone).length) delete P.gone;
  return ids;
  });
}
// plano novo a partir de hoje com a mudança (se o de hoje já começou hoje, muda ele mesmo); desfazer pelo aviso
function planVersionEdit(name, mutate) {
  const t = todayISO(), before = JSON.stringify({plan: S.plan, vers: S.planVers || [], meals: S.settings.meals, days: Object.fromEntries(Object.entries(S.days).filter(([d]) => d >= t).map(([d, v]) => [d, {adj: v.adj, adjO: v.adjO}]))});
  const P0 = S.plan, same = (P0.from || '') === t, P = same ? P0 : JSON.parse(JSON.stringify(P0));
  if (!same) { P.id = 'p' + uid(); P.from = t; P.at = now(); P.mealsCfg = JSON.parse(JSON.stringify(S.settings.meals)); }
  P.name = name;
  const ids = mutate(P);
  // o que já estava ajustado para hoje e os próximos dias nesses itens era do alimento ou da porção antiga
  for (const [d, v] of Object.entries(S.days)) if (d >= t) for (const id of ids) { if (v.adj) delete v.adj[id]; if (v.adjO) delete v.adjO[id]; }
  P.u = now();
  if (!same) { (S.planVers ||= []).push(P); rotatePlans(); }
  S.settings.fixNo = ''; S.settings.u = now(); compMemo = {}; save(); closeSheet(true); render();
  toast(same ? 'Plano ajustado' : 'Plano novo a partir de hoje', () => {
    const b = JSON.parse(before); S.plan = b.plan; S.planVers = b.vers; S.settings.meals = b.meals;
    for (const [d, v] of Object.entries(b.days)) if (S.days[d]) { S.days[d].adj = v.adj; S.days[d].adjO = v.adjO; }
    compMemo = {}; save(); render();
  });
}
/* ---------- preferências do plano (Gian 23/12): tudo atrás de "Revisar preferências" (suplementos ficam fora) ----------
   O que muda o plano aparece ao tocar em Pronto, uma coisa de cada vez: restrições (trocas), prioridade (trocas;
   só fica se aceitar) e objetivo/proteína/treino (meta nova: ajustar as porções ou gerar outro; senão volta). */
let prefsState = null, prefQ = [];
const META_KEYS = ['goal', 'ppk', 'ppkV', 'train', 'trMin', 'cMin', 'act', 'kSrc'];
function prefsSheet() {
  const g = S.settings.gen || {}, st = S.settings;
  if (!prefsState) prefsState = {gen0: JSON.parse(JSON.stringify(g)), prio0: g.prio || 'meio', set0: setSig()};
  const pz = g.prio || 'meio', top = $('#sheet').hidden ? 0 : $('#sheet-body').scrollTop;
  openSheet(`<h2>Suas preferências</h2>
    <div class="small muted">O que mudar no plano aparece para você aceitar quando tocar em Pronto.</div>
    <h3>Objetivo e meta</h3>
    <div class="grid2">
      <div class="field" style="grid-column:1/-1"><label for="pg-goal">Objetivo</label>${goalSel(g)}</div>
      <div class="field"><label for="pg-ppk">Proteína (g por kg)</label><input class="input" id="pg-ppk" inputmode="decimal" value="${dec(ppkOf(g))}"></div>
      <div class="field" id="pg-ppk-why" style="grid-column:1/-1;margin-top:-4px">${ppkWhy(g)}</div>
    </div>
    ${bornOk(g) ? '' : `<div class="field"><label for="pg-born">Nascimento</label><input class="input" id="pg-born" type="date" max="${todayISO()}" value="${g.born || ''}"></div>`}
    <div id="pg-est">${genEstHtml(g)}</div>
    <h3>Treino e rotina</h3>
    <div class="grid2">
      <div class="field"><label for="pg-train">Musculação por semana</label><input class="input" id="pg-train" inputmode="numeric" value="${g.train ?? (Object.values(st.split || {}).filter(Boolean).length || 0)}"></div>
      <div class="field"><label for="pg-trmin">Duração do treino (min)</label><input class="input" id="pg-trmin" inputmode="numeric" value="${g.trMin || 60}"></div>
      <div class="field"><label for="pg-cmin">Aeróbico por semana (min)</label><input class="input" id="pg-cmin" inputmode="numeric" value="${g.cMin ?? cardioWeek()}"></div>
      <div class="field"><label for="pg-tr">Treino normalmente às</label><input class="input" type="time" id="pg-tr" value="${g.tr || ''}"></div>
      <div class="field"><label for="pg-wake">Acordo às</label><input class="input" type="time" id="pg-wake" value="${g.wake || '07:00'}"></div>
      <div class="field"><label for="pg-sleep">Durmo às</label><input class="input" type="time" id="pg-sleep" value="${g.sleep || '23:00'}"></div>
    </div>
    <div class="small muted" style="margin-top:6px">Horário do treino, de acordar e de dormir valem para o próximo plano gerado.</div>
    <h3>Comida</h3>
    <div class="small muted av-lab">Na escolha dos alimentos, priorizar</div>
    <div class="seg" role="group" id="pf-prio">${PRIO_ORD.map(k => `<button class="${k === pz ? 'on' : ''}" data-action="pf-prio" data-v="${k}">${esc(GEN_PRIO.find(x => x[0] === k)[1])}</button>`).join('')}</div>
    ${noBox('avoid-add-pf')}
    <h3>Como o app ajusta o dia</h3>
    ${diaryOnly() ? '' : `<label class="row" style="gap:10px;align-items:flex-start"><input type="checkbox" id="s-carry" ${st.carry ? 'checked' : ''} style="margin-top:3px">
      <span><b>Equilibrar entre dias</b><br><span class="small muted">O que passou ou faltou de carbo e gordura é compensado nos dias seguintes, até 20% da meta por dia. A proteína não muda.</span></span></label>`}
    <div class="grid2" style="margin-top:10px">
      <div class="field"><label for="s-water">Água por dia (ml)</label><input class="input" id="s-water" inputmode="numeric" value="${st.water || 3000}"></div></div>
    ${priceCfg()}
    <div class="pf-foot" id="pf-foot"><button class="btn soft wide" data-action="close-sheet" id="pf-close">Fechar</button><button class="btn primary wide" data-action="close-sheet" id="pf-ok" hidden>Pronto</button></div>`);
  sheetCtx = {prefs: true, onClose: prefsDone};
  if (top) $('#sheet-body').scrollTop = top;
  const upd = () => { if (!$('#pf-prio')) return; const x = planGenRead(); const el = $('#pg-est'); if (el) el.innerHTML = genEstHtml(x); const w = $('#pg-ppk-why'); if (w) w.innerHTML = ppkWhy(x); prefsPaint(); };
  $('#sheet-body').addEventListener('input', upd);
  $('#sheet-body').addEventListener('change', ev => { if (!$('#pf-prio')) return; ppkFollow(ev.target.id); upd(); if (ev.target.id === 's-price') prefsSheet(); });
  $('#sheet-body').addEventListener('click', () => setTimeout(prefsPaint, 0));
  prefsPaint();
}
// Gian 23/12: mudou algo, o Pronto aparece sozinho, preso no fim da folha. Sair da folha sem tocar em Pronto
// pergunta se aplica ou se volta como estava; as prévias que vêm depois não fecham sem uma resposta
const setSig = () => JSON.stringify({...S.settings, u: 0, hq: 0});
const prefsDirty = () => !!(prefsState && sheetCtx && sheetCtx.prefs && setSig() !== prefsState.set0);
function prefsPaint() {
  const ft = $('#pf-foot'); if (!ft) return;
  const d = prefsDirty();
  ft.classList.toggle('dirty', d); $('#pf-ok').hidden = !d; $('#pf-close').hidden = d;
  if (demo) demoPaint();
}
function prefsLeave() {
  openSheet(`<h2>Você mudou suas preferências</h2>
    <div class="small muted" style="margin-bottom:14px">Aplicando, o app mostra o que muda no plano para você aceitar.</div>
    <button class="btn primary wide" data-action="pf-apply">Aplicar as mudanças</button>
    <button class="btn soft wide" style="margin-top:8px" data-action="pf-discard">Manter como estava</button>`);
  sheetCtx = {lock: true};
}
// a pessoa tentou fechar a folha (arrastar, tocar fora, Esc): folha de decisão não fecha; preferências mudadas perguntam
function sheetDismiss() {
  if (sheetCtx && sheetCtx.lock) { const sh = $('#sheet'); sh.classList.remove('nudge'); void sh.offsetWidth; sh.classList.add('nudge'); return false; }
  if (prefsDirty()) { prefsLeave(); return false; }
  if (sheetCtx && sheetCtx.back === 'prefs' && prefsState) { prefsSheet(); return false; } // da lista de alimentos volta para as preferências
  closeSheet(); return true;
}
function prefsDone() {
  const ps = prefsState; prefsState = null; if (!ps) return;
  const g = S.settings.gen || {};
  prefQ = [];
  prefQ.push(() => { const prev = fixPrev; fixPrev = null; const fx = planFixes(); if (fx.length && fixSig(fx) !== (prev ? prev.sig : S.settings.fixNo)) { planFixSheet(fx, prev); sheetCtx.onClose = nextPref; sheetCtx.after = nextPref; return true; } return false; });
  if ((g.prio || 'meio') !== ps.prio0) prefQ.push(() => { const v = g.prio || 'meio', fx = prioFixes(v); if (!fx.length) { toast(`Prioridade: ${prioLabel(v)}. Nada muda no plano de agora; vale para o próximo gerado.`); return false; } prioFixSheet(fx, {prio: v, old: ps.prio0}); return true; });
  if (META_KEYS.some(k => k !== 'ppkV' && JSON.stringify(ps.gen0[k] ?? null) !== JSON.stringify(g[k] ?? null))) prefQ.push(() => metaSheet(ps.gen0));
  nextPref();
}
function nextPref() { while (prefQ.length) { const f = prefQ.shift(); if (f()) { if (sheetCtx) sheetCtx.lock = true; return; } } render(); }
// porções do plano para outra meta: cada item escala pelo macro que ele resolve (legumes e folhas ficam), algumas voltas
function scalePlan(P, T) {
  const items = [];
  for (const m of pmeals(P)) for (const it of P.meals[m.id] || []) { const f = food(it.opts[0]?.f); if (f) items.push({m, it, f, q0: it.opts[0].q, q: it.opts[0].q, key: subKey(it)}); }
  for (let n = 0; n < 6; n++) {
    const tot = items.reduce((t, x) => addM(t, macrosOf(x.f, x.q)), ZERO);
    for (const x of items) if (x.key && tot[x.key] > 0) x.q = Math.max(x.q0 * 0.4, Math.min(x.q0 * 2.5, x.q * T[x.key] / tot[x.key]));
  }
  for (const x of items) x.q = x.key ? (x.q >= 20 ? Math.round(x.q / 5) * 5 : Math.round(x.q)) : x.q0;
  return {items: items.filter(x => x.q !== x.q0), tot: items.reduce((t, x) => addM(t, macrosOf(x.f, x.q)), ZERO)};
}
function metaSheet(gen0) {
  const g = S.settings.gen || {}; if (!(g.w > 25)) return false;
  const revertMeta = () => { const gg = S.settings.gen || {}; for (const k of META_KEYS) { if (gen0[k] === undefined) delete gg[k]; else gg[k] = gen0[k]; } S.settings.u = now(); save(); };
  if (hqState('d') === '') { hqSheet('d', () => { if (metaSheet(gen0)) { if (sheetCtx) sheetCtx.lock = true; } else nextPref(); }, {hqNo: revertMeta, after: nextPref}); return true; }
  if (!bornOk(g)) { revertMeta(); blockSheet('Falta a data de nascimento', 'Para calcular a meta, preencha a data de nascimento em Gerar plano. O objetivo e a meta continuam como antes.', {onClose: nextPref}); return true; }
  const bl = genBlock(g); if (bl) { revertMeta(); blockSheet(bl.k === 'loss' ? 'Sem objetivo de perda' : HQ.d.t, bl.msg + ' O objetivo e a meta continuam como antes.', {onClose: nextPref}, bl.k === 'hq' ? 'd' : '', blFo(bl)); return true; }
  const T = genTargets(g), tot = pmeals(S.plan).reduce((t, m) => addM(t, planMealTotal(m.id)), ZERO);
  if (!tot.k) return false;
  if (Math.abs(T.k - tot.k) < tot.k * 0.03 && Math.abs(T.P - tot.p) < 8 && Math.abs(T.C - tot.c) < 15 && Math.abs(T.G - tot.g) < 6) return false;
  const sc = scalePlan(S.plan, {p: T.P, c: T.C, g: T.G});
  const revert = () => { const gg = S.settings.gen || {}; for (const k of META_KEYS) { if (gen0[k] === undefined) delete gg[k]; else gg[k] = gen0[k]; } S.settings.u = now(); save(); toast('O objetivo e a meta continuam como antes'); nextPref(); };
  const short = m => esc(m.name.replace(/^.*·\s*/, ''));
  const rows = sc.items.map((x, i) => `${i && sc.items[i - 1].m.id === x.m.id ? '' : `<div class="comp-mt fx-h">${short(x.m)}</div>`}<div class="fx-r">${esc(x.f.n)} <s>${fmt0(x.q0)} g</s> → <b>${fmt0(x.q)} g</b></div>`).join('');
  openSheet(`<h2>Sua meta muda</h2>
    <div class="plan-sum">Meta nova: <b>${fmt0(T.k)}</b> kcal · ${LM.p} ${T.P} · ${LM.c} ${T.C} · ${LM.g} ${T.G} g</div>
    <div class="small muted" style="margin-bottom:6px">O plano de hoje tem ${fmt0(tot.k)} kcal · ${LM.p} ${fmt0(tot.p)} · ${LM.c} ${fmt0(tot.c)} · ${LM.g} ${fmt0(tot.g)} g.</div>
    ${sc.items.length ? `<div class="small muted" style="margin-top:10px">Ajustando as porções, com os mesmos alimentos:</div>${rows}
    <div class="plan-sum" style="margin-top:10px">Fica: <b>${fmt0(sc.tot.k)}</b> kcal · ${LM.p} ${fmt0(sc.tot.p)} · ${LM.c} ${fmt0(sc.tot.c)} · ${LM.g} ${fmt0(sc.tot.g)} g</div>
    ${Math.abs(sc.tot.k - T.k) > T.k * 0.04 || Math.abs(sc.tot.g - T.G) > 10 || Math.abs(sc.tot.p - T.P) > 10 ? `<div class="small" style="color:var(--warn)">Com esses alimentos as porções não chegam exatamente na meta. Para acertar, gere um plano novo.</div>` : ''}
    <button class="btn primary wide" style="margin-top:12px" data-action="meta-ok">Ajustar as porções do plano</button>
    <div class="small muted" style="margin:6px 0 10px">Vira um plano novo valendo a partir de hoje. Os dias anteriores continuam com o plano de antes.</div>` : ''}
    <button class="btn ${sc.items.length ? 'soft' : 'primary'} wide" data-action="meta-gen">Gerar um plano novo</button>
    <button class="btn soft wide" style="margin-top:8px" data-action="meta-no">Manter o plano e a meta de antes</button>`);
  sheetCtx = {meta: sc, T, onClose: revert, after: nextPref};
  return true;
}
// depois de mexer nas restrições: espera parar de tocar e, se o que muda no plano ficou diferente do que era antes
// dos toques, mostra (Gian 23/12: depois de um "agora não", as restrições seguintes não avisavam mais)
let fixTimer = 0, fixPrev = null;
function fixMark() {
  if (fixPrev && now() - fixPrev.at < 120000) return;
  const st = S.settings;
  fixPrev = {at: now(), sig: fixSig(planFixes()), restr: [...(st.restr || [])], avoid: {...(st.avoid || {})}};
}
function fixSoon(ms = 1600, startup = false) {
  clearTimeout(fixTimer);
  fixTimer = setTimeout(() => {
    if (!$('#sheet').hidden || S.settings.wiz != null || !S.settings.owner || ageGate() || acctGate()) return;
    const prev = startup ? null : fixPrev; fixPrev = null;
    const fx = planFixes(), sg = fixSig(fx);
    if (!fx.length && S.settings.fodGone) { delete S.settings.fodGone; save(); }
    if (fx.length && (sg !== (startup ? S.settings.fixNo : prev ? prev.sig : '') || (startup && S.settings.fodGone))) planFixSheet(fx, prev);
  }, ms);
}
// a lista única do que a pessoa não come: dieta, grupos prontos e alimentos avulsos. add = ação do "+ Outro alimento"
function noBox(add) { return `<div class="no-box" data-add="${add || ''}">${noBoxIn(add)}</div>`; }
function noBoxIn(add) {
  const on = new Set(restrOn()), foods = Object.keys(S.settings.avoid || {}).filter(id => food(id));
  const chip = ([k, l]) => `<button class="chip ${on.has(k) ? 'on' : ''}" data-action="restr-tog" data-k="${k}">${l}</button>`;
  return RESTR.map(([lab, list], i) => `<div class="small muted av-lab" style="margin-top:8px">${lab}</div><div class="chips restr">${list.map(chip).join('')}${i ? `${
    foods.map(id => `<button class="chip on av-f" data-action="avoid-del" data-f="${esc(id)}" aria-label="Tirar ${esc(food(id).n)} da lista">${esc(food(id).n)}<span aria-hidden="true">×</span></button>`).join('')}${
    add ? `<button class="chip av-add" data-action="${add}">+ Outro alimento</button>` : ''}` : ''}</div>`).join('')
    + `<div class="small alg-note" style="margin-top:8px">É alergia? Marque o grupo (Leite e derivados, Amendoim...), não só um alimento: assim o app avisa em tudo o que pode ter. ${ALG_NOTE} O filtro vai pelo nome do alimento: confira sempre o rótulo.</div>`;
}
const noBoxDraw = () => document.querySelectorAll('.no-box').forEach(b => { b.innerHTML = noBoxIn(b.dataset.add); });
function setAvoid(fid, kind) { fixMark(); const a = avoidMap(); if (kind) a[fid] = kind; else delete a[fid]; S.settings.u = now(); compMemo = {}; save(); }
// busca para pôr alimentos na lista (fica aberta para adicionar vários)
function avoidPicker(back) {
  sheetCtx = {back, ...(back ? {} : {onClose: render})};
  openSheet(`<h2>O que você não come</h2>
    <input class="input" id="av-q" placeholder="Buscar alimento… (ex.: abacaxi)" autocomplete="off" enterkeyhint="done">
    <ul class="search-list" id="av-res"></ul>
    <div id="av-cur">${noBox('')}</div>
    <div class="row av-foot" style="margin-top:12px"><div class="spacer"></div><button class="btn primary" data-action="avoid-done">Pronto</button></div>`);
  const draw = () => {
    const t = norm($('#av-q').value.trim());
    $('#sheet').classList.toggle('typing', !!t);
    const res = t.length < 2 ? [] : busca(t, allFoods());
    $('#av-res').innerHTML = famFold(res, 30, (f, sub, more = '') => `<li${sub ? ' class="fam-v"' : ''} data-action="avoid-pick" data-f="${esc(f.id)}"><span class="nm">${avoidMap()[f.id] ? '✓ ' : ''}${esc(f.n)}</span>${more && `<span class="mac">${more}</span>`}</li>`).join('');
  };
  famOpen = {}; famDraw = draw;
  $('#av-q').addEventListener('input', draw);
}
// "Não como", no pé das folhas de quantidade e troca (antes ficava no toque longo; Gian 28/12: nenhum toque longo)
function avoidRow(f) {
  if (!f) return '';
  const a = (S.settings.avoid || {})[f.id], b = (k, l) => `<button class="linkish small" data-action="avoid-set" data-k="${k}">${l}</button>`;
  return `<div class="row wrap" style="margin-top:14px;gap:8px">${a ? '' : b('d', 'Não como')}${sheetCtx && sheetCtx.itemId && cur.date >= todayISO() && !outOf(f.id) ? `<button class="linkish small" data-action="food-out" data-f="${esc(f.id)}" data-meal="${sheetCtx.mealId}" data-item="${sheetCtx.itemId}">Acabou</button>` : ''}${a ? b('', 'Voltar a sugerir') : ''}</div>`;
}
/* arrastar para o lado, em qualquer lista (Gian 28/12). Para a esquerda abre as ações; arrastando até o fim, faz a última.
   Para a direita faz direto a ação principal (comi, comprei, tenho). A linha acompanha o dedo e volta com mola.
   Cada linha diz o que oferece em data-sw (swA); o alimento do diário monta na hora. Ação: [data-action, sinal, nome, cor, dados] */
const swA = (l, r) => ` data-sw="${esc(JSON.stringify({l, r}))}"`;
const foodSw = row => {
  const d = row.dataset, f = d.fid, meal = d.meal, l = [];
  // trocar fica no toque e no botão Trocar; aqui entra "Acabou" (Gian 28/12)
  if (f && cur.date >= todayISO() && !(food(f) || {}).ing) l.push(['food-out', '○', 'Acabou', 1, {f, meal, ...(d.item ? {item: d.item} : d.x ? {x: d.x} : {})}]);
  if (f) l.push(['avoid-quick', '✕', 'Não como', 2, {f: (food(f) || {}).rb || f, k: 'd'}]);
  if (d.item) l.push(['skip-item', '−', 'Tirar hoje', 3, {item: d.item}]);
  else if (d.e) l.push(['entry-skip', '−', d.pl ? 'Tirar hoje' : 'Tirar', 3, {meal, id: d.e}]);
  else if (d.x) l.push(['extra-out', '−', 'Tirar hoje', 3, {meal, id: d.x}]);
  const r = d.item ? ['eat-item', '✓', 'Comi', 1, {meal, item: d.item}] : d.x ? ['extra-eat', '✓', 'Comi', 1, {meal, id: d.x}] : d.e ? ['uneat', '↺', 'Desmarcar', 2, {meal, id: d.e}] : null;
  return {l, r};
};
const swBtn = ([act, ic, lab, c, d]) => `<button class="sa sa-${c}" data-action="${act}" ${Object.entries(d || {}).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(' ')}>${ic}<small>${lab}</small></button>`;
const SW_W = 76, SW_ARM = 84;
let sw = null, swOpen = null, swEat = false;
const swX = (row, x) => { row.style.setProperty('--sx', x + 'px'); row.classList.toggle('sw-r', x > 0); };
const swClean = row => { row.classList.remove('swiping', 'sw-anim', 'sw-open', 'sw-arm', 'sw-r'); row.style.removeProperty('--sx'); row.querySelectorAll('.swipe-acts').forEach(e => e.remove()); };
const swClose = row => {
  if (!row) return;
  if (swOpen === row) swOpen = null;
  row.classList.add('sw-anim'); row.classList.remove('sw-open', 'sw-arm'); swX(row, 0);
  clearTimeout(row.swT); row.swT = setTimeout(() => swClean(row), 380);
};
// a linha sai de cena, a lista fecha o espaço e só então a ação acontece; se ela não valer, a linha volta
function swLeave(row, go) {
  if (row.swGone) return; row.swGone = true; clearTimeout(row.swT);
  if (swOpen === row) swOpen = null;
  const end = () => { go(); row.swGone = false; if (row.isConnected) { row.style.height = row.style.minHeight = row.style.margin = row.style.padding = row.style.opacity = ''; row.classList.remove('sw-gone'); swClean(row); } };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return end();
  row.classList.add('swiping', 'sw-anim', 'sw-arm'); swX(row, -row.offsetWidth);
  setTimeout(() => {
    row.style.height = row.offsetHeight + 'px'; row.style.minHeight = '0'; void row.offsetHeight;
    row.classList.add('sw-gone'); Object.assign(row.style, {height: '0px', opacity: '0', marginTop: '0', marginBottom: '0', paddingTop: '0', paddingBottom: '0'});
    setTimeout(end, 210);
  }, 190);
}
const swRun = (row, btn) => btn.classList.contains('sa-3') ? swLeave(row, () => btn.click()) : (swClose(row), btn.click());
function swStart(row) {
  const a = row.dataset.sw ? JSON.parse(row.dataset.sw) : foodSw(row);
  if (!(a.l || []).length && !a.r) return null;
  clearTimeout(row.swT); swClean(row); row.classList.add('swiping');
  if (a.r) row.insertAdjacentHTML('beforeend', `<div class="swipe-acts sw-go">${swBtn(a.r)}</div>`);
  if ((a.l || []).length) row.insertAdjacentHTML('beforeend', `<div class="swipe-acts sw-more">${a.l.map(swBtn).join('')}</div>`);
  return {nl: (a.l || []).length, r: !!a.r, w: (a.l || []).length * SW_W, W: row.offsetWidth};
}
// toque num alimento de um dia fechado: abre os benefícios em vez de editar. Abrir e fechar a refeição continua
const shutTap = el => cur.area === 'hoje' && dayShut(cur.date) && !!el.closest('#view .meal') && !el.closest('[data-action=toggle-meal]');
document.addEventListener('click', ev => { if (ev.target.closest('[data-action]') && shutTap(ev.target)) { ev.stopPropagation(); ev.preventDefault(); premSheet('dias', cur.date); } }, true);
document.addEventListener('pointerdown', ev => {
  swEat = false;
  // toque fora das ações fecha a linha aberta; só engole o toque se foi na mesma linha
  if (swOpen && !ev.target.closest('.swipe-acts')) { const was = swOpen; swClose(was); if (was.isConnected && ev.target.closest('.sw-row') === was) { swEat = true; return; } }
  const row = ev.target.closest('.sw-row'); if (shutTap(ev.target)) return; if (!row || row.swGone || ev.button > 0 || ev.target.closest('.swipe-acts, input, textarea, select')) return;
  sw = {row, x0: ev.clientX, y0: ev.clientY, x: 0, px: ev.clientX, pt: ev.timeStamp, v: 0};
});
document.addEventListener('pointermove', ev => {
  if (!sw) return;
  const dx = ev.clientX - sw.x0, dy = ev.clientY - sw.y0;
  if (!sw.on) {
    if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx)) { sw = null; return; }
    if (Math.abs(dx) < 9) return;
    const o = swStart(sw.row); if (!o) { sw = null; return; }
    Object.assign(sw, o, {on: true, off: Math.sign(dx) * 9});
  }
  const dt = ev.timeStamp - sw.pt; if (dt > 0) { sw.v = .6 * (ev.clientX - sw.px) / dt + .4 * sw.v; sw.px = ev.clientX; sw.pt = ev.timeStamp; }
  let x = dx - sw.off;
  // sem ação daquele lado: a linha resiste, como um elástico
  if (x > 0 && !sw.r) x = Math.min(26, x * .2);
  if (x < 0 && !sw.nl) x = Math.max(-26, x * .2);
  if (x > SW_ARM && sw.r) x = SW_ARM + (x - SW_ARM) * .45;
  sw.x = x;
  const arm = x > 0 ? sw.r && x >= SW_ARM : !!sw.nl && -x > Math.max(sw.w + 40, sw.W * .62);
  if (arm !== !!sw.arm) { sw.arm = arm; sw.row.classList.toggle('sw-arm', arm); if (arm) vibra(10); }
  cancelAnimationFrame(sw.raf); const s = sw; s.raf = requestAnimationFrame(() => { if (!s.done) swX(s.row, s.x); });
});
document.addEventListener('pointerup', () => {
  if (!sw) return;
  const s = sw; sw = null; if (!s.on) return;
  s.done = true; swEat = true; setTimeout(() => { swEat = false; }, 60);
  const row = s.row; if (!row.isConnected) return;
  if (s.x > 0) { const b = row.querySelector('.sw-go .sa'); if (b && (s.arm || (s.v > .6 && s.x > 36))) { swClose(row); setTimeout(() => { swEat = false; b.click(); }, 170); } else swClose(row); return; }
  const last = row.querySelector('.sw-more .sa:last-child');
  if (s.arm && last) { swEat = false; swRun(row, last); return; }
  if (s.nl && s.v < .3 && (s.v < -.3 || -s.x > Math.min(60, s.w * .5))) { row.classList.add('sw-anim', 'sw-open'); swX(row, -s.w); swOpen = row; clearTimeout(row.swT); row.swT = setTimeout(() => row.classList.remove('sw-anim'), 380); }
  else swClose(row);
});
document.addEventListener('pointercancel', () => { if (sw && sw.on) { sw.done = true; swClose(sw.row); } sw = null; }, true);
document.addEventListener('click', ev => {
  const b = ev.target.closest('.swipe-acts .sa');
  if (b) { const row = b.closest('.sw-row'); if (ev.isTrusted && row) { ev.stopPropagation(); ev.preventDefault(); swRun(row, b); } return; }
  if (swEat) { swEat = false; ev.stopPropagation(); ev.preventDefault(); }
}, true);
// na primeira vez, a primeira linha se mexe um pouco para mostrar que arrasta
function swHint() {
  if (demo || guideI >= 0 || localStorage.getItem('shape-sw-hint') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  setTimeout(() => {
    const row = [...view.querySelectorAll('.sw-row')].find(r => { const b = r.getBoundingClientRect(); return b.top > 60 && b.bottom < innerHeight - 90; });
    if (!row || sw || swOpen || !$('#sheet').hidden || demo || guideI >= 0 || localStorage.getItem('shape-sw-hint') || !swStart(row)) return;
    localStorage.setItem('shape-sw-hint', '1');
    row.classList.add('sw-anim'); void row.offsetWidth; swX(row, -58); row.swT = setTimeout(() => swClose(row), 520);
  }, 900);
}

// versão aberta na aba Plano (para editar uma antiga ou uma futura)
const editPlan = () => allPlans().find(v => v.id === cur.planV) || S.plan;
// o Diário usa o plano de hoje; a aba Plano mexe na versão aberta (editPlan)
function findPlanItem(mealId, itemId, P = S.plan) { return (P.meals[mealId] || []).find(i => i.id === itemId); }

const RATE_ORD = {good: 0, warn: 1, bad: 2};
function planOptsHtml(pi, currentOi, action, extra = '', autoAttrs = null, autoAct = 'plan-auto') {
  const refF = food(pi.opts[0].f);
  const refM = refF ? macrosOf(refF, pi.opts[0].q) : ZERO;
  // principal primeiro, depois as trocas mais parecidas; só 3 aparecem de cara
  // trocas fixas saíram do plano (Gian 02/01): a lista é a calculada. Sem as calculadas
  // (dieta feita para tratar doença), as que o nutricionista passou continuam sendo o que a pessoa tem
  const calc = autoAttrs && refF && !sugOff();
  let order = pi.opts.map((o, i) => {
    const f = food(o.f); if (!f || (calc && i && i !== currentOi)) return null;
    const om = macrosOf(f, o.q), rt = i ? rateSwap(refM, om) : null;
    return {i, sc: i === 0 ? -1 : RATE_ORD[rt.cls] * 10000 + Math.abs(om.k - refM.k)};
  }).filter(Boolean).sort((a, b) => a.sc - b.sc).map(x => x.i);
  const SHOW = FREE_SUBS + 1;
  // trocas calculadas na hora (Gian 22/12: o plano gerado só tem o principal)
  let auto = calc ? itemAutoSubs({...pi, opts: pi.opts.filter((_, i) => !i || i === currentOi)}) : [], lock = [];
  if (!premium() && !pqTem('troca', pi.opts[0].f)) { // sem assinatura: o principal, 3 trocas e a que já está em uso
    const keep = (i, pos) => pos < SHOW || i === currentOi, nA = Math.max(0, SHOW - order.length);
    lock = [...order.filter((i, pos) => !keep(i, pos)).map(i => food(pi.opts[i].f)), ...auto.slice(nA).map(x => x.f)];
    order = order.filter(keep); auto = auto.slice(0, nA);
  }
  const hidden = order.length + auto.length - SHOW;
  const pOn = pricesOn(), c0 = pOn ? costOf(pi.opts[0].f, pi.opts[0].q) : null;
  let cheap = pOn && !calc ? cheapestOpt(pi) : -1, cheapA = -1;
  if (pOn && c0 != null) { let bc = cheap > 0 ? costOf(pi.opts[cheap].f, pi.opts[cheap].q) : c0 * 0.95; auto.forEach((x, j) => { if (!subNear(refF, x.f)) return; const c = costOf(x.f.id, x.q); if (c != null && c < bc) { bc = c; cheapA = j; } }); if (cheapA >= 0) cheap = -1; }
  const autoHtml = auto.map((x, j) => {
    const om = macrosOf(x.f, x.q), nr = subNear(refF, x.f), more = order.length + j >= SHOW, c = pOn ? costOf(x.f.id, x.q) : null;
    return `<button class="opt ${more ? 'more' : ''} ${nr ? 'near' : ''}" data-action="${autoAct}" data-f="${esc(x.f.id)}" data-q="${x.q}" ${autoAttrs}>
      <div class="top-l">${foodArt(x.f)}<b>${esc(x.f.n)} · ${fmt0(x.q)} g${mq(x.f, x.q)}</b>${nr ? '' : FAR_TAG}${j === cheapA ? '<span class="chip">mais barata</span>' : ''}</div>
      <div class="delta">${fmt0(om.k)} kcal · ${LM.p} ${fmt1(om.p)} · ${LM.c} ${fmt1(om.c)} · ${LM.g} ${fmt1(om.g)}${c == null ? '' : ` · ${fmtR(c)}${c0 != null ? ` (${fmtRd(c - c0)})` : ''}`}</div></button>`;
  }).join('');
  return order.map((i, pos) => {
    const o = pi.opts[i], f = food(o.f);
    const om = macrosOf(f, o.q);
    const rt = i === 0 ? null : rateSwap(refM, om);
    const more = pos >= SHOW && i !== currentOi;
    const nr = i && refF ? subNear(refF, f) : false;
    return `<button class="opt ${currentOi === i ? 'current' : ''} ${more ? 'more' : ''} ${nr ? 'near' : ''}" data-action="${action}" data-oi="${i}" ${extra}>
      <div class="top-l">${foodArt(f)}<b>${esc(f.n)} · ${fmt0(o.q)} g${mq(f, o.q)}</b>${i === 0 ? '<span class="chip">principal</span>' : (nr || !refF ? '' : FAR_TAG)}${i === cheap ? '<span class="chip">mais barata</span>' : ''}</div>
      <div class="delta">${fmt0(om.k)} kcal · ${LM.p} ${fmt1(om.p)} · ${LM.c} ${fmt1(om.c)} · ${LM.g} ${fmt1(om.g)}${(() => { const c = pOn ? costOf(f.id, o.q) : null; return c == null ? '' : ` · ${fmtR(c)}${i && c0 != null ? ` (${fmtRd(c - c0)})` : ''}`; })()}</div></button>`;
  }).join('') + autoHtml + (hidden > 0 ? `<button class="linkish small show-more" data-action="opts-more">Ver mais ${hidden} ${hidden === 1 ? 'opção' : 'opções'}<i class="seta"></i></button>` : '') + lockSubs(lock, pi.opts[0].f);
}
// trocas calculadas para um item do plano: as mesmas da folha de "+ troca" (mesmo grupo primeiro), na quantidade equivalente
function itemAutoSubs(it, n = 8, all = false) {
  const o = it.opts[0], f0 = o && food(o.f); if (!f0 || sugOff()) return [];
  const ref = {m: macrosOf(f0, o.q), q: o.q, f: f0.id, key: subKey(it)};
  return topSwaps(ref, it, n, all).map(f => ({f, q: swapQ(f, ref)})).filter(x => x.q > 0).slice(0, n);
}

// troca por um alimento que não está nas opções do item. O que já foi comido muda na hora; item cinza só fica planejado
// (como nas trocas do plano), e o dia já conta com ele, então as sugestões ajustam a diferença. Em dia passado, marca
function swapAny(date, meal, {item, entry}, fid, q) {
  const before = JSON.stringify(getDay(date)), plan = !entry && date >= todayISO();
  let pl = item;
  editDay(date, d => {
    const arr = (d.meals[meal] ||= []);
    if (entry) { const i = arr.findIndex(y => y.id === entry); if (i >= 0) { pl = arr[i].pl; arr[i] = {...makeEntry(fid, q, {pl, oi: -1}), id: entry}; } return; }
    if (d.adjO) delete d.adjO[item];
    if (d.adjU) delete d.adjU[item];
    if (!plan) { if (d.adj) delete d.adj[item]; arr.push(makeEntry(fid, q, {pl: item, oi: -1})); return; }
    (d.adj ||= {})[item] = 0;
    const ex = ((d.extra ||= {})[meal] ||= []);
    ex.push({id: uid(), f: fid, q, rep: item, own: 1});
  });
  delete openSubs[`${date}:${meal}:${pl}`];
  if (!$('#sheet').hidden) closeSheet(true);
  compMemo = {}; render();
  toast(entry ? 'Trocado' : plan ? 'Troca planejada. Marque quando comer' : `Marcado como comido: ${food(fid).n}`, () => { S.days[date] = JSON.parse(before); S.days[date].u = now(); compMemo = {}; save(); render(); });
}

// quantidade com − e +, medida caseira e macros. onQ recebe os gramas (salva sozinho, meio segundo depois)
// O campo conta em gramas ou na medida escolhida (fatia, colher, unidade: Gian 28/12, "Queijo tá sem fatia"); quem lê usa
// qtyG(), sempre em gramas. Trocar de medida não muda a quantidade: ela só muda quando a pessoa mexe no número.
// A medida escolhida fica lembrada para aquele alimento (settings.qun)
const qtyChips = f => `<button class="chip" data-qun="g">gramas</button>${unitsOf(f).map(u => `<button class="chip" data-qun="${esc(u.one)}">${esc(u.one)} <small>${dec(mdRound(u.g))} g</small></button>`).join('')}${f ? '<button class="chip add" data-qun="+">+ medida</button>' : ''}`;
const qtyBox = (f, q) => `<div class="field"><label for="qty" id="qty-l">Quantidade (g)</label><div class="step qty-s"><button class="btn" data-qstep="-1" aria-label="Menos">−</button><input class="input" id="qty" inputmode="decimal" data-g="${r1(q)}" value="${dec(r1(q))}"><button class="btn" data-qstep="1" aria-label="Mais">+</button></div>
  <div class="chips qty-u" id="qty-u" role="group" aria-label="Contar em">${qtyChips(f)}</div><div id="qty-new"></div></div><div class="preview" id="qty-prev"></div>`;
function qtyG() {
  const i = $('#qty'); if (!i) return 0;
  if (i.dataset.g) return +i.dataset.g;
  const v = num(i.value) || 0; return i.dataset.ug ? r1(v * +i.dataset.ug) : v;
}
function qtyPrev(f, m, q) {
  const ms = $('#qty').dataset.ug ? `${dec(r1(q))} g` : measure(f, q) && `cerca de ${measure(f, q)}`;
  $('#qty-prev').innerHTML = `<div><b>${fmt0(m.k)}</b><span>kcal</span></div><div><b>${fmt1(m.p)}</b><span>proteína</span></div><div><b>${fmt1(m.c)}</b><span>carbo</span></div><div><b>${fmt1(m.g)}</b><span>gordura</span></div>${ms ? `<div class="med-l">${ms}</div>` : ''}`;
}
// liga o − e +, e as medidas do campo de quantidade
// loose: a quantidade ainda é a sugerida pelo app, então a medida escolhida começa num número inteiro
function qtyUnits(f, loose) {
  const inp = $('#qty'), box = inp.closest('.field'), fire = () => inp.dispatchEvent(new Event('input'));
  const use = name => {
    const u = unitsOf(f).find(x => x.one === name), q = qtyG();
    if (u) inp.dataset.ug = u.g; else delete inp.dataset.ug;
    inp.dataset.g = q; inp.value = dec(u ? Math.round(q / u.g * 10) / 10 : r1(q));
    $('#qty-l').textContent = u ? `Quantidade (${u.many})` : 'Quantidade (g)';
    box.querySelectorAll('[data-qun]').forEach(b => { const on = b.dataset.qun === (u ? u.one : 'g'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('#qty-new').innerHTML = u && u.mine ? `<button class="linkish small" id="mn-del">Apagar a medida “${esc(u.one)}”</button>` : '';
  };
  const pick = name => { const u = loose && unitsOf(f).find(x => x.one === name); if (u) inp.dataset.g = r1(Math.max(1, Math.round(qtyG() / u.g)) * u.g); use(name); unSet(f, name); qtyPrev(f, macrosOf(f, qtyG()), qtyG()); };
  // antes dos outros: mexeu no número, vale o que está escrito
  inp.addEventListener('input', () => { delete inp.dataset.g; loose = false; }, true);
  box.addEventListener('click', ev => {
    const c = ev.target.closest('[data-qun]'), b = ev.target.closest('[data-qstep]');
    if (c && c.dataset.qun === '+') { const n = $('#qty-new'); n.innerHTML = $('#mn-n') ? '' : medForm(); if ($('#mn-n')) $('#mn-n').focus(); return; }
    if (c) return pick(c.dataset.qun);
    if (ev.target.id === 'mn-ok') { const one = medAdd(f); if (one) { $('#qty-u').innerHTML = qtyChips(f); pick(one); } return; }
    if (ev.target.id === 'mn-del') { const u = unOf(f); if (u) S.settings.med[unId(f)] = myMeds(f).filter(x => x.one !== u.one); $('#qty-u').innerHTML = qtyChips(f); return pick('g'); }
    if (!b) return;
    const v = num(inp.value) || 0, d = +b.dataset.qstep, st = inp.dataset.ug ? (v + d * 0.5 < 2 ? 0.5 : 1) : v > 40 ? 10 : v > 10 ? 5 : 1, min = inp.dataset.ug ? 0.5 : 1;
    inp.value = dec(Math.max(min, Math.round((v + st * d) * 10) / 10)); fire();
  });
  use((unOf(f) || {one: 'g'}).one);
}
function qtyBind(f, onQ) {
  const inp = $('#qty'); let tmr = 0;
  const draw = () => qtyPrev(f, macrosOf(f, qtyG()), qtyG());
  inp.addEventListener('input', () => { draw(); clearTimeout(tmr); const q = qtyG(); if (q > 0) tmr = setTimeout(() => onQ(q), 450); });
  qtyUnits(f); draw();
}
// alimento planejado, ainda não comido: mudar a quantidade só nesse dia (Gian 28/12) ou trocar
// trocar pelo pop-up do alimento (Gian 28/12: "só consegue trocar se for muito certeira pra clicar", "aparecer no pop up
// tb"): um botão largo no alto, antes da quantidade, em qualquer alimento do dia (por marcar, marcado ou fora do plano).
// Abre a folha só da troca, sem campo de número, para o teclado não cobrir as opções
const swapBtn = w => `<button class="btn soft wide sw-open-b" data-action="swap-sheet" ${Object.entries(w).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${icon('troca')} Trocar por outro alimento</button>`;
// o que está sendo trocado: item do plano (por marcar ou marcado) ou alimento solto. it é o item do plano, ou um de
// mentira com o próprio alimento, para as trocas e a quantidade saírem da mesma conta
function swapWhat({meal, item, entry, x}) {
  const day = getDay(cur.date);
  const e = entry && (day.meals[meal] || []).find(y => y.id === entry), ex = x && ((day.extra || {})[meal] || []).find(y => y.id === x), pl = item || (e && e.pl), pi = pl && findPlanItem(meal, pl);
  if (pi && pi.opts[0] && food(pi.opts[0].f)) return {it: pi, pl, oi: e ? e.oi : planOi(cur.date, pi), now: food(e ? e.f : pi.opts[planOi(cur.date, pi)].f)};
  const o = e || ex; return o && food(o.f) ? {it: {id: o.id, opts: [{f: o.f, q: o.q}]}, now: food(o.f), kind: e ? 'entry' : 'extra', id: o.id} : null;
}
function swapSheet(w) {
  const X = swapWhat(w); if (!X || !X.now) return;
  const {meal} = w, at = `data-meal="${meal}"`;
  const list = X.pl ? planOptsHtml(X.it, X.oi, w.entry ? 'swap-to' : 'eat-opt', w.entry ? `${at} data-entry="${w.entry}"` : `${at} data-item="${X.pl}"`, w.entry ? `${at} data-entry="${w.entry}"` : `${at} data-item="${X.pl}"`)
    : autoSubsHtml(itemAutoSubs(X.it).map(y => ({...y, from: X.now})), `${at} data-id="${X.id}" data-kind="${X.kind}"`);
  const only = X.pl ? X.it.opts.length < 2 && sugOff() : !list; // nada para listar: vai direto para a busca
  if (only) return swapFind(w);
  openSheet(`<h2>Trocar ${esc(X.now.n.toLowerCase())}</h2>
    <button class="btn soft wide" style="margin-bottom:12px" data-action="swap-find">Buscar outro alimento</button>
    ${list}
    <div class="row" style="margin-top:12px"><button class="btn" data-action="swap-back">Voltar</button></div>`);
  sheetCtx = {swapW: w}; $('#sheet').scrollTop = 0; $('#sheet-body').scrollTop = 0;
}
// a busca: qualquer alimento, na quantidade que mais aproxima os macros
function swapFind(w) {
  const X = swapWhat(w); if (!X) return;
  const date = cur.date, o = X.it.opts[0], f0 = food(o.f);
  pickFood(`Trocar ${X.now.n.toLowerCase()}`, (fid, q) => X.pl ? swapAny(date, w.meal, {item: X.pl, entry: w.entry}, fid, q) : swapFree(date, w.meal, X.id, X.kind, fid, q),
    // só diário (ou sem as perguntas de saúde): sem quantidade calculada, a pessoa põe a dela
    sugOff(date) ? {} : {ref: {m: macrosOf(f0, o.q), q: o.q, f: f0.id, key: subKey(X.it), label: `${f0.n} ${fmt0(o.q)} g`}, day: date});
  sheetCtx.confirmLabel = 'Trocar';
}
// troca de um alimento solto (fora do plano): fica como estava, marcado ou por marcar
function swapFree(date, meal, id, kind, fid, q) {
  const before = JSON.stringify(getDay(date));
  editDay(date, d => {
    if (kind === 'extra') { const x = ((d.extra || {})[meal] || []).find(y => y.id === id); if (x) { x.f = fid; x.q = q; } }
    else { const arr = d.meals[meal] || [], i = arr.findIndex(y => y.id === id); if (i >= 0) arr[i] = {...makeEntry(fid, q), id}; }
  });
  delete openSubs[`${date}:${meal}:${id}`];
  if (!$('#sheet').hidden) closeSheet(true);
  compMemo = {}; render(); toast('Trocado', () => { S.days[date] = JSON.parse(before); S.days[date].u = now(); compMemo = {}; save(); render(); });
}
function pendingSheet(mealId, itemId) {
  const pi = findPlanItem(mealId, itemId), date = cur.date;
  if (!pi) return;
  const oi = planOi(date, pi), f = food(pi.opts[oi].f), q0 = pi.opts[oi].q;
  if (f.ing) return recOpen({mode: 'item', date, meal: mealId, id: itemId}, f, planQ(date, pi) || q0);
  sheetCtx = {mealId, itemId, menuF: f.id};
  const orig = () => `<button class="linkish small" data-action="unadj" data-item="${itemId}">${oi ? 'Voltar ao plano' : `Voltar para ${fmt0(q0)} g`}</button>`;
  openSheet(`<h2>${esc(f.n)}</h2>${swapBtn({meal: mealId, item: itemId})}
    ${qtyBox(f, planQ(date, pi) || q0)}
    <div class="qty-n small muted"><span>${date === todayISO() ? 'Vale só hoje' : `Vale só em ${shortDate(date)}`}</span><span id="qty-o">${planQ(date, pi) !== q0 || oi ? orig() : ''}</span></div>
    ${avoidRow(f)}
    <div class="row" style="margin-top:14px"><div class="spacer"></div>
    <button class="btn primary" data-action="close-sheet">Pronto</button></div>`);
  qtyBind(f, q => {
    if (q === planQ(date, pi)) return;
    editDay(date, d => {
      if (q === q0 && !oi) { if (d.adj) delete d.adj[itemId]; if (d.adjU) delete d.adjU[itemId]; }
      else { (d.adj ||= {})[itemId] = q; (d.adjU ||= {})[itemId] = q; if (oi) (d.adjO ||= {})[itemId] = oi; }
    });
    compMemo = {}; render(); const o = $('#qty-o'); if (o) o.innerHTML = q !== q0 || oi ? orig() : '';
  });
}
// sugestão aceita ou alimento planejado à parte: mesma folha, sem trocas do plano
function extraSheet(mealId, id) {
  const date = cur.date, get = d => ((d.extra || {})[mealId] || []).find(x => x.id === id), x = get(getDay(date)), f = x && food(x.f);
  if (!f) return;
  if (f.ing) return recOpen({mode: 'extra', date, meal: mealId, id}, f, x.q);
  sheetCtx = {menuF: f.id};
  openSheet(`<h2>${esc(f.n)}</h2>${swapBtn({meal: mealId, x: id})}${qtyBox(f, x.q)}${avoidRow(f)}
    <div class="row" style="margin-top:14px"><button class="btn danger" data-action="extra-out" data-meal="${mealId}" data-id="${id}">Tirar</button><div class="spacer"></div><button class="btn primary" data-action="close-sheet">Pronto</button></div>`);
  qtyBind(f, q => { if (!get(getDay(date)) || get(getDay(date)).q === q) return; editDay(date, d => { get(d).q = q; }); compMemo = {}; render(); });
}

// o comum e as marcas ou tipos dele, para trocar no diário (Gian 23/12; no plano alimentar não entra marca)
function famMembers(f) {
  if (f && f.v) return RFAM[f.v.f].map(id => BASE[id]);
  const fm = f && famOf(f); if (!fm) return [];
  return famSort(allFoods().filter(x => famOf(x) === fm), fm);
}
function brandSelHtml(f) {
  const vs = famMembers(f).filter(v => !v.ing);
  if (vs.length < 2) return '';
  const on = vs.some(v => v.id === f.id) ? f.id : f.to;
  return `<div class="field"><label for="brand">Tipo</label><select class="input" id="brand">${vs.map(v => `<option value="${esc(v.id)}" ${v.id === on ? 'selected' : ''}>${esc(v.n)} · ${fmt0(v.k)} kcal · P ${fmt1(v.p)} g</option>`).join('')}</select></div>`;
}
function editEntrySheet(mealId, entryId) {
  const day = getDay(cur.date);
  const e = (day.meals[mealId] || []).find(x => x.id === entryId);
  if (!e) return;
  const ef = food(e.f);
  if (ef && ef.ing) return recOpen({mode: 'entry', date: cur.date, meal: mealId, id: entryId}, ef, e.q);
  sheetCtx = {mealId, entryId, menuF: e.f};
  openSheet(`<h2>${esc(e.n)}</h2>${ef ? swapBtn({meal: mealId, entry: entryId}) : ''}
    ${ef ? brandSelHtml(ef) : ''}
    ${qtyBox(ef, e.q)}
    ${avoidRow(ef)}
    <div class="row" style="margin-top:12px"><button class="btn danger" data-action="del-entry">Remover</button>
    <div class="spacer"></div><span class="small muted" id="autosave">salva sozinho</span><button class="btn primary" data-action="close-sheet">Pronto</button></div>`);
  let tmr;
  const upd = () => {
    const q = qtyG();
    const mm = macrosOf(e, q);
    clearTimeout(tmr);
    if (q > 0) tmr = setTimeout(() => { editDay(cur.date, d => { const x = (d.meals[mealId] || []).find(y => y.id === entryId); if (x) x.q = q; }); render(); const a = $('#autosave'); if (a) a.textContent = 'salvo ✓'; }, 500);
    qtyPrev(ef, mm, q);
  };
  $('#qty').addEventListener('input', upd);
  qtyUnits(ef);
  const bs = $('#brand');
  if (bs) bs.addEventListener('change', () => {
    const nf = food(bs.value); if (!nf) return;
    const q = qtyG() || e.q;
    editDay(cur.date, d => { const x = (d.meals[mealId] || []).find(y => y.id === entryId); if (x) Object.assign(x, {f: nf.id, n: nf.n, k: nf.k, p: nf.p, c: nf.c, g: nf.g, q}); });
    render(); editEntrySheet(mealId, entryId); toast('Trocado para ' + nf.n);
  });
  upd();
}

/* ---------- medidas caseiras (Gian 28/12): "400 g (2 batatas grandes)" ----------
   Peso na frente, medida entre parênteses, sempre aproximada. Os pesos e as fontes estão em medidas.js.
   No prato conta o alimento pronto; na compra, como vem do mercado (cru, com casca), pelo fator de precos.js. */
const MED = window.MEDIDAS || {}, medOf = f => (f && MED[String(f.id).replace(/^b:/, '')]) || {};
const facOf = f => { const x = PSP.f[f.id]; return x && x[2] ? x[2] : 1; };
const nTxt = n => { const i = Math.floor(n), h = n - i >= 0.5; return h ? (i || '') + '½' : String(i); };
const cnt = (n, one, many) => `${nTxt(n)} ${n >= 2 ? many : one}`;
const SIZES = ['pequen', 'médi', 'grande'];
// quantas unidades e de que tamanho dão essa quantidade (g como se compra); null se nada chega perto
function pickUnit(M, g) {
  let best = null;
  M.s.forEach((s, z) => {
    if (!s) return;
    for (const n of M.i && !M.x ? [1, 1.5, 2, 3, 4, 5, 6] : M.x ? [0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30] : [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6]) {
      const err = Math.abs(n * s - g) / g, sc = err + (n % 1 ? 0.06 : 0) + (z !== 1 ? 0.03 : 0) + n * 0.01;
      if (err <= (M.i ? 0.4 : 0.25) && (!best || sc < best.sc)) best = {n, z, sc};
    }
  });
  return best;
}
const unitTxt = (M, n, z) => { const [g, one, many] = M.u, pl = n >= 2; return `${nTxt(n)} ${pl ? many : one}${M.x ? '' : ` ${z === 2 ? 'grande' : SIZES[z] + g}${pl ? 's' : ''}`}`; };
const plUn = s => { const [w, ...r] = s.split(' '), p = x => /^p[ãa]o$/.test(x) ? 'pães' : /ão$/.test(x) ? x.slice(0, -2) + 'ões' : /m$/.test(x) ? x.slice(0, -1) + 'ns' : /[rz]$/.test(x) ? x + 'es' : /s$/.test(x) ? x : x + 's'; let k = 1; return [p(w), ...r.map(x => { if (/^(de|da|do|com|sem|para|\d.*)$/.test(x)) k = 0; return k ? p(x) : x; })].join(' '); };
// todas as medidas em que dá para contar este alimento: [{one, many, g}], a principal primeiro. As próprias (medidas.js,
// foods.js, a porção do rótulo) e as do IBGE, dele ou de um alimento igual ou da mesma família
const MUN = window.MED_UN || {}, RAW_ONLY = /\b(cr[uo]a?s?|crus|cruas)\b/, msMemo = {};
function msOf(f) {
  if (!f) return [];
  const key = f.id + '|' + f.n; if (msMemo[key]) return msMemo[key];
  let s = f.ms;
  if (s == null) {
    const n = normW(f.n), x = f.ing || f.lan || !/^b:/.test(f.id) && !(window.MED_MARCA || /^$/).test(n) ? null : (window.MED_FAM || []).find(([rx]) => rx.test(n));
    s = !x || x[2] && RAW_ONLY.test(n) ? '' : x[1];
  }
  return (msMemo[key] = s.split(' ').filter(Boolean).map(w => { const [, c, g] = /^([a-z]+)([\d.]+)$/.exec(w); return {one: MUN[c][0], many: MUN[c][1], g: +g}; }));
}
function unitsOf(f) {
  if (!f) return [];
  const M = medOf(f), egg = eggOf(f), out = myMeds(f).map(x => ({one: x.one, many: x.many || plUn(x.one), g: x.g, k: 'meu:' + x.one, mine: 1})), nMine = out.length;
  const add = (one, many, g, own) => { const k = unKey(one) || (own ? 'un' : one), sz = /pequen|médi|grande|americano|café/.exec(one); if (g > 0 && !out.some(x => x.k === k && (!sz || !x.sz || x.sz === sz[0]) || !own && (Math.abs(x.g - g) < 0.01 * g || x.k === 'un' && k === 'unidade' || x.k === 'sopa' && /sobremesa|chá/.test(one) && g >= x.g))) out.push({one, many, g, k, sz: sz && sz[0]}); };
  if (M.ov) add(M.u[1], M.u[2], M.ov, 1);
  else if (M.u) M.s.forEach((s, z) => { if (s) { const one = unitTxt(M, 1, z).slice(2), many = unitTxt(M, 2, z).slice(2); out.push({one, many, g: r1(s / facOf(f)), k: 'un', sz: SIZES[z]}); } });
  if (M.p) add(...M.p, 1);
  if (M.pp) add(...M.pp, 1);
  const own = f.u && f.un && !M.u && [f.un, plUn(f.un), f.u];
  if (own && (f.un !== 'porção' || f.ing)) add(...own, 1);
  for (const x of msOf(f)) if (!(M.u && /^unidade/.test(x.one))) add(x.one, x.many, x.g);
  if (own && f.un === 'porção') add(...own);
  if (egg) out.splice(nMine + 1, 0, ...egg.map(([one, many, g]) => ({one, many, g, k: 'un'})));
  if (isLiq(f) && !out.some(x => x.k === 'copo')) add('copo de 200 ml', 'copos de 200 ml', MD_ML.copo);
  return out.slice(0, nMine + (egg ? 6 : 5));
}
// tamanhos do ovo de galinha (medidas.js); o de marca já é de um tamanho só
const eggOf = f => { const n = normW(f.n); return /^ovos?\b/.test(n) && !/codorna|pascoa|chocolate|clara|gema|\bpo\b/.test(n) ? window.OVO_TAM : null; };
// medidas que a pessoa criou para um alimento: settings.med[id] = [{one, many, g}]
const unId = f => f.rb || f.id; // receita mudada conta na mesma medida da original
const myMeds = f => ((S.settings.med || {})[unId(f)] || []).filter(x => x.one && x.g > 0);
// a medida em que a pessoa conta este alimento (null = gramas), lembrada em settings.qun
const unOf = f => { const n = f && (S.settings.qun || {})[unId(f)]; return n ? unitsOf(f).find(u => u.one === n) || null : null; };
const unSet = (f, one) => { const M = S.settings.qun ||= {}; if (one === 'g') delete M[unId(f)]; else M[unId(f)] = one; S.settings.u = now(); save(); };
const unVal = (f, q, u = unOf(f)) => { return q > 0 ? dec(u ? Math.round(q / u.g * 10) / 10 : r1(q)) : ''; };
// a mesma escolha em linha apertada (plano, conferência da refeição): uma lista ao lado do número
const unSel = (f, attrs, c = unOf(f)) => { return `<select class="input un-sel" ${attrs} aria-label="Contar ${esc(f.n)} em"><option value="g">gramas</option>${unitsOf(f).map(u => `<option value="${esc(u.one)}" ${c && c.one === u.one ? 'selected' : ''}>${esc(u.one)} (${dec(mdRound(u.g))} g)</option>`).join('')}<option value="+">Criar medida…</option></select>`; };
const medForm = () => `<div class="med-new"><div class="grid2"><div class="field"><label for="mn-n">Nome da medida</label><input class="input" id="mn-n" maxlength="24" placeholder="fatia, pote, minha caneca" autocomplete="off"></div><div class="field"><label for="mn-g">Quanto pesa (g)</label><input class="input" id="mn-g" inputmode="decimal"></div></div><button class="btn soft sm" id="mn-ok">Criar medida</button></div>`;
// lê o formulário, guarda e devolve o nome; '' se faltou algo
function medAdd(f) {
  const one = $('#mn-n').value.replace(/[<>&"'`]/g, '').trim().replace(/\s+/g, ' ').toLowerCase(), g = num($('#mn-g').value);
  if (!one || !(g > 0) || one === 'g' || one === '+' || /^gramas?$/.test(one)) { toast('Escreva o nome e o peso em gramas'); return ''; }
  const L = (S.settings.med ||= {})[unId(f)] ||= [], o = L.find(x => x.one === one);
  if (o) o.g = g; else L.push({one, many: plUn(one), g});
  unSet(f, one); return one;
}
function medSheet(f, back) {
  sheetCtx = null;
  openSheet(`<h2>Criar medida</h2><div class="small muted" style="margin-bottom:10px">${esc(f.n)}. Ela passa a aparecer sempre que você escolher a quantidade deste alimento.</div>${medForm()}`);
  $('#mn-ok').onclick = () => { if (medAdd(f)) back(); };
}
function measure(f, q) {
  if (!f || !(q > 0)) return '';
  const M = medOf(f), part = (one, many, g) => { const n = Math.round(q / g * 2) / 2; return n < 0.5 || n > 40 || Math.abs(n * g - q) / q > 0.25 ? '' : cnt(g < 20 ? Math.max(1, Math.round(n)) : n, esc(one), esc(many)); }; // nome de medida pode vir de outra pessoa: sai escapado
  const mine = unOf(f), mt = mine && part(mine.one, mine.many, mine.g);
  if (mt) return mt;
  if (M.ov) return part(M.u[1], M.u[2], M.ov);
  if (M.pp && q < 8) return part(...M.pp);
  if (M.p) return part(...M.p);
  if (M.u) { const b = pickUnit(M, q * facOf(f)); return b ? unitTxt(M, b.n, b.z) : ''; }
  if (f.u && f.un && (f.un !== 'porção' || f.ing)) return part(f.un, plUn(f.un), f.u);
  // a primeira que dá um número fácil de contar; senão, a primeira que serve
  const us = unitsOf(f).map(u => ({n: q / u.g, t: part(u.one, u.many, u.g)})).filter(x => x.t);
  return (us.find(x => x.n >= 0.75 && x.n <= 12) || us[0] || {t: ''}).t;
}
const mq = (f, q) => { const m = measure(f, q); return m ? ` <span class="med">(${m})</span>` : ''; };

/* ---------- despensa e lista de compras (Gian 28/12) ----------
   Sem quantidades: cada alimento tem, está acabando ou acabou. S.pantry.items[chave] = {n, f, s, l, u, hide}.
   A chave é o alimento como se compra (ovo frito e ovo cozido são "ovo"). A lista (S.shop) soma o plano de N dias; as
   trocas feitas nela viram trocas planejadas só daqueles dias (o mesmo adj/adjO do diário) e depois o plano volta. */
let pkFix = null;
const pantry = () => {
  const P = (S.pantry ||= {u: 0, items: {}});
  if (pkFix !== P.items) { // o alimento mudou de nome na base (saiu a marca): o que estava guardado passa para o nome novo
    pkFix = P.items;
    for (const [k, v] of Object.entries(P.items)) { const f = v.f && !S.foods[v.f] && BASE[v.f]; if (!f) continue; const b = buyOf(f); if (b.k === k) continue; if (!P.items[b.k]) P.items[b.k] = {...v, n: b.n, ...(f.to ? {f: f.to} : {})}; delete P.items[k]; }
  }
  return P;
};
const ST = [['tem', 'Tem'], ['pouco', 'Acabando'], ['fim', 'Acabou']];
const RAW_RX = /\s+(cozid|assad|grelhad|refogad|frit|mexid|cr[uú])[oa]?s?$/i;
function buyOf(f) {
  const M = medOf(f), x = PSP.f[f.id];
  let n = M.n || f.n;
  if (!M.n && f.id.startsWith('b:') && !/^(amendoim|proteína)/i.test(n)) n = n.replace(RAW_RX, '');
  return {k: M.k || slug(n), n, how: x && x[2] && x[2] !== 1 && /seco|seca|pó/.test(x[3] || '') ? /pó/.test(x[3]) ? 'em pó' : /flocão/.test(x[3]) ? '(flocão)' : /^crua/.test(x[3]) ? 'crua' : 'cru' : ''};
}
const FRIO = new Set(['carne', 'peixe', 'ovo', 'frios', 'laticinio', 'vegetal', 'fruta']);
function pantryLoc(f, k) {
  if (!f || /conserva|em-(oleo|agua)|texturizada|passa|desidrat/.test(k)) return 'a';
  if (/^(banana|abacaxi|abacate|manga|mamao|melancia|melao|cebola|alho$)/.test(k)) return 'a';
  return FRIO.has(foodCat(f)) || /^(manteiga|acai)/.test(k) ? 'g' : 'a';
}
const AISLE = [['horti', 'Frutas, verduras e legumes'], ['carnes', 'Carnes, peixes e ovos'], ['frio', 'Leite, queijos e frios'], ['seco', 'Mercearia']];
function aisleOf(f, k) {
  const c = foodCat(f);
  if (c === 'vegetal' || (c === 'fruta' && !/passa|desidrat/.test(k)) || /^(batata|mandio|inhame|cara$|milho-verde)/.test(k)) return 'horti';
  if (/conserva|em-(oleo|agua)|texturizada/.test(k)) return 'seco';
  return ['carne', 'peixe', 'ovo'].includes(c) ? 'carnes' : ['laticinio', 'frios'].includes(c) || k === 'manteiga' ? 'frio' : 'seco';
}
// tudo o que aparece na despensa: o plano de hoje (principais) e o que a pessoa anotou
function pantryRows() {
  const it = pantry().items, out = {};
  if (S.plan.meals) for (const m of S.settings.meals) for (const x of S.plan.meals[m.id] || []) { for (const [f] of partsOf(x.opts[0] && food(x.opts[0].f), 100)) if (!f.hide || f.k || f.to) { const b = buyOf(f); out[b.k] ||= {k: b.k, n: b.n, f: f.id, plan: 1}; } }
  for (const [k, v] of Object.entries(it)) out[k] = {...(out[k] || {}), k, ...v};
  return Object.values(out).filter(x => !x.hide).map(x => ({...x, l: x.l || pantryLoc(food(x.f), x.k)})).sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));
}
function pantrySet(k, v, base) {
  const P = pantry(), r = base || pantryRows().find(x => x.k === k) || {n: k};
  P.items[k] = {n: r.n, f: r.f || null, ...(P.items[k] || {}), ...v, u: now()};
  if (v.hide == null) delete P.items[k].hide;
  if (v.s === '') delete P.items[k].s;
  if ('s' in v && !v.b) delete P.items[k].b; // b = {d, s}: comprado no dia d, quando estava s
  P.u = now(); compMemo = {};
  if (v.s != null && v.s !== 'fim') outBack(k);
}
/* ----- acabou (Gian 28/12) -----
   O que acabou na despensa não é mais sugerido nem oferecido como troca, e aparece marcado nas refeições.
   Adaptar as próximas refeições é escolha da pessoa (outSheet). O que sai ou é trocado por isso fica em
   day.fim = {item: {k, a, o, v}}: a e o são o ajuste de antes, v é o que foi posto. Comprou, volta tudo sozinho. */
const isOut = k => { const x = pantry().items[k]; return !!x && x.s === 'fim' && !x.hide; };
const outOf = id => { const f = id && food(id); return !!f && partsOf(f, 100).some(([x]) => isOut(buyOf(x).k)); };
const outTag = (id, date) => date >= todayISO() && outOf(id) ? '<span class="swap-tag why">acabou</span>' : '';
const OUT_DAYS = () => premium() ? 7 : FREE_DAYS + 1;
function outMark(day, it, k, q, oi) {
  const old = (day.fim || {})[it.id], a = old ? old.a : (day.adj || {})[it.id] ?? null, o = old ? old.o : (day.adjO || {})[it.id] ?? null;
  (day.fim ||= {})[it.id] = {k, a, o, v: q};
  (day.adj ||= {})[it.id] = q;
  if (oi) (day.adjO ||= {})[it.id] = oi; else if (day.adjO) delete day.adjO[it.id];
  day.u = now();
}
function outBack(k) {
  const t = todayISO();
  for (const [d, v] of Object.entries(S.days)) if (d >= t && v.fim) for (const [id, x] of Object.entries(v.fim)) {
    if (x.k !== k) continue;
    delete v.fim[id]; v.u = now();
    if ((v.adj || {})[id] !== x.v || Object.values(v.meals || {}).some(l => l.some(e => e.pl === id))) continue; // a pessoa mudou ou já comeu: fica o dela
    if (x.a == null) delete v.adj[id]; else v.adj[id] = x.a;
    if (x.o == null) { if (v.adjO) delete v.adjO[id]; } else (v.adjO ||= {})[id] = x.o;
  }
}
// onde o que acabou ainda aparece, de hoje até daqui a uma semana (inclui o que saiu por ter acabado)
function outNext(k) {
  const out = [];
  for (let i = 0; i < OUT_DAYS(); i++) {
    const d = addDays(todayISO(), i), P = planFor(d), day = getDay(d);
    for (const m of pmeals(P)) {
      for (const it of P.meals[m.id] || []) {
        if (!it.opts[0] || (day.meals[m.id] || []).some(e => e.pl === it.id)) continue;
        const f = food(it.opts[planOi(d, it)].f), mk = (day.fim || {})[it.id];
        if ((mk && mk.k === k && (day.adj || {})[it.id] === mk.v) || (f && (day.adj || {})[it.id] !== 0 && buyOf(f).k === k)) out.push({d, m, it});
      }
    }
  }
  return out;
}
function outSnap() {
  const t = todayISO(), ds = Array.from({length: 7}, (_, i) => addDays(t, i));
  return JSON.stringify({p: pantry(), d: ds.map(d => [d, S.days[d] || null])});
}
function outUndo(snap) {
  const b = JSON.parse(snap);
  S.pantry = b.p; S.pantry.u = now();
  for (const [d, v] of b.d) if (v) { S.days[d] = v; v.u = now(); } else if (S.days[d]) S.days[d] = {...blankDay(), u: now()};
  compMemo = {}; save(); render();
}
// quantidade da troca num item do plano: a do próprio plano, ou a que bate com o principal
function outQ(it, id) {
  const o = it.opts.find(x => x.f === id); if (o) return o.q;
  const p = it.opts[0], f0 = food(p.f); return f0 ? swapQ(food(id), {m: macrosOf(f0, p.q), q: p.q, f: f0.id, key: subKey(it)}) : 0;
}
function outSheet(k, n, snap) {
  const rows = outNext(k); if (!rows.length) return false;
  const it = rows[0].it, seen = new Set(), opts = [];
  for (const o of [...it.opts.map(x => ({f: food(x.f), q: x.q})), ...itemAutoSubs(it, 12)]) {
    if (!o.f || avoided(o.f.id) || outOf(o.f.id) || seen.has(o.f.id)) continue;
    seen.add(o.f.id); opts.push(o);
  }
  sheetCtx = {outK: k, outN: n, outSnap: snap};
  openSheet(`<h2>${esc(n)} acabou</h2><div class="small muted">Está na lista de compras.</div>
    <h3 style="margin:18px 0 8px">Trocar até você comprar</h3>
    ${opts.slice(0, 12).map((o, i) => { const m = macrosOf(o.f, o.q); return `<button class="opt near ${i >= 4 ? 'more' : ''}" data-action="out-swap" data-f="${esc(o.f.id)}"><div class="top-l">${foodArt(o.f)}<b>${esc(o.f.n)} · ${fmt0(o.q)} g${mq(o.f, o.q)}</b></div><div class="delta">${fmt0(m.k)} kcal · ${LM.p} ${fmt1(m.p)} · ${LM.c} ${fmt1(m.c)} · ${LM.g} ${fmt1(m.g)}</div></button>`; }).join('')}
    ${opts.length > 4 ? '<button class="linkish small show-more" data-action="opts-more">Ver mais opções<i class="seta"></i></button>' : ''}
    <div class="row wrap" style="margin-top:14px;gap:8px"><button class="btn soft" data-action="out-skip">Tirar</button><div class="spacer"></div><button class="btn primary" data-action="close-sheet">Deixar no plano</button></div>
    ${snap ? '<div class="row" style="margin-top:14px"><button class="linkish small" data-action="out-undo">Desfazer</button></div>' : ''}`);
  return true;
}
function outApply(k, fid) {
  let touched = false;
  for (const {d, it} of outNext(k)) {
    const day = S.days[d] || (S.days[d] = blankDay());
    if (!fid) { outMark(day, it, k, 0, 0); continue; }
    const q = outQ(it, fid); if (!(q > 0)) continue;
    let oi = it.opts.findIndex(o => o.f === fid);
    if (oi < 0) { it.opts.push({f: fid, q}); oi = it.opts.length - 1; touched = true; }
    outMark(day, it, k, q, oi);
  }
  if (touched) S.plan.u = now();
  compMemo = {}; save();
}
const stSeg = (act, k, s) => `<div class="seg st-seg" role="group">${ST.map(([v, l]) => `<button class="${s === v ? 'on ' + v : ''}" data-action="${act}" data-k="${esc(k)}" data-s="${v}" aria-pressed="${s === v}">${l}</button>`).join('')}</div>`;

/* ----- a conta: o que o plano pede nos dias da lista ----- */
const shopDates = sh => Array.from({length: sh.n}, (_, i) => addDays(sh.from, i));
const pickAt = (parts, i) => { let c = 0; for (const p of parts || []) { c += p.n; if (i < c) return p; } return parts && parts.length ? parts[parts.length - 1] : null; };
// ao mudar uma lista já feita, as trocas dela não contam como plano: são desfeitas e refeitas ao confirmar
const listSwap = (sh, d, it) => sh.edit && S.shop && (S.shop.undo || []).find(x => x.d === d && x.id === it.id && (getDay(d).adj || {})[it.id] === x.q);
// saiu do dia só porque acabou em casa (day.fim[item] = {k, a, o}, com o que havia antes): continua na conta, senão a
// lista deixaria de pedir justamente o que falta
const fimOf = (d, it) => { const D = getDay(d), x = (D.fim || {})[it.id]; return x && x.a !== 0 && (D.adj || {})[it.id] === x.v ? x : null; };
const effOi = (sh, d, it) => { const z = fimOf(d, it); if (z) return it.opts[z.o ?? 0] ? z.o ?? 0 : 0; const x = listSwap(sh, d, it); return x ? x.o ?? 0 : planOi(d, it); };
const effQ = (sh, d, it) => { const z = fimOf(d, it); if (z) return z.a ?? it.opts[effOi(sh, d, it)].q; const x = listSwap(sh, d, it); return x ? x.a ?? it.opts[x.o ?? 0].q : planQ(d, it); };
// itens do plano no período: [{key, mid, meal, it, days: [datas]}], sem o que já foi comido ou tirado
function shopItems(sh) {
  const by = new Map();
  for (const d of shopDates(sh)) {
    const P = planFor(d), day = getDay(d);
    for (const m of pmeals(P)) {
      for (const it of P.meals[m.id] || []) {
        if (!it.opts[0] || !food(it.opts[0].f) || (day.meals[m.id] || []).some(e => e.pl === it.id) || ((day.adj || {})[it.id] === 0 && !fimOf(d, it))) continue;
        const key = m.id + '|' + it.id; if (!by.has(key)) by.set(key, {key, mid: m.id, meal: m, it, days: [], its: []});
        const r = by.get(key); r.days.push(d); r.its.push(it);
      }
    }
  }
  return [...by.values()];
}
// passa por tudo o que se vai comer no período: fn(alimento, g no prato, dia)
function shopEach(sh, fn) {
  for (const x of shopItems(sh)) x.days.forEach((d, i) => { const p = pickAt(sh.picks[x.key], i), it = x.its[i]; if (p) fn(food(p.f), p.q, d); else fn(food(it.opts[effOi(sh, d, it)].f), effQ(sh, d, it), d);
    // o que a pessoa pôs no lugar do que acabou também se come naquele dia
    if (!p && fimOf(d, it) && (getDay(d).adj || {})[it.id] > 0) fn(food(it.opts[planOi(d, it)].f), planQ(d, it), d); });
  for (const d of shopDates(sh)) for (const arr of Object.values(getDay(d).extra || {})) for (const x of arr) fn(food(x.f), x.q, d);
}
// soma, como se compra, uma lista de [alimento, g no prato, dia]. Receita vira os ingredientes dela
function buySum(list, ds) {
  const acc = {};
  const add = (f, q, d) => {
    if (!f || !(q > 0) || f.id === 'b:sal') return;
    if (f.ing) return partsOf(f, q).forEach(([x, g]) => add(x, g, d));
    const b = buyOf(f), M = medOf(f), r = acc[b.k] ||= {k: b.k, n: b.n, f: f.id, how: b.how, g: 0, per: {}, last: 0, cost: []};
    const g = q * facOf(f); r.g += g; r.last = Math.max(r.last, ds.indexOf(d)); r.cost.push([f.id, q]);
    if (M.i) { const u = pickUnit(M, g); if (u) r.per[u.z] = (r.per[u.z] || 0) + u.n; else r.loose = 1; }
  };
  for (const [f, q, d] of list) add(f, q, d);
  for (const r of Object.values(acc)) { const c = {}; for (const [f, q] of r.cost) c[f] = (c[f] || 0) + q; r.cost = Object.entries(c); }
  return Object.values(acc);
}
function shopNeed(sh) { const L = []; shopEach(sh, (f, q, d) => L.push([f, q, d])); return buySum(L, shopDates(sh)); }
const wTxt = (g, liq) => { const u = liq ? ['ml', 'L'] : ['g', 'kg']; return g >= 995 ? `${fmt1(Math.ceil(g / 100 - 0.2) / 10)} ${u[1]}` : `${fmt0(g >= 100 ? Math.ceil(g / 10 - 0.2) * 10 : g >= 20 ? Math.ceil(g / 5 - 0.2) * 5 : Math.ceil(g))} ${u[0]}`; };
// "1,7 kg (13 peras pequenas)". have = conferir em casa: diz a fração da embalagem, não quantas comprar
function buyTxt(r, have) {
  const f = food(r.f); if (!f) return '';
  const M = medOf(f), x = PSP.f[f.id], up = (n, tol = 0.15) => Math.max(1, Math.ceil(n - tol));
  if (M.ov) return cnt(Math.ceil(r.g / M.ov - 0.1), M.u[1], M.u[2]);
  const w = wTxt(M.l && f.id !== 'b:leite-integral' && f.id !== 'b:leite-desnatado' ? r.g / 0.92 : r.g, M.l);
  let m = '';
  const per = Object.entries(r.per || {});
  if (x && !x[2] && x[3] === 'maço') { const n = r.g / x[4]; m = have && n < 0.8 ? 'cerca de ½ maço' : cnt(up(n), 'maço', 'maços'); }
  else if (M.i && per.length && !r.loose) m = per.length === 1 ? unitTxt(M, Math.ceil(per[0][1]), +per[0][0]) : per.map(([z, n]) => unitTxt(M, Math.ceil(n), +z)).join(' e ');
  else if (M.u) { const z = M.s[1] ? 1 : M.s[2] ? 2 : 0; m = unitTxt(M, up(r.g / M.s[z]), z); }
  else if (M.b) { const n = r.g / M.b[2]; m = !have || n >= 1 ? cnt(have ? Math.round(n * 2) / 2 : up(n, 0.05), M.b[0], M.b[1]) : n < 0.35 ? `cerca de ¼ de ${M.b[0]}` : n < 0.65 ? `cerca de ½ ${M.b[0]}` : `quase 1 ${M.b[0]}`; }
  else if (M.c) m = cnt(up(r.g / facOf(f) / M.p[2]), M.p[0], M.p[1]);
  return w + (m ? ` (${m})` : '');
}
// aviso ao lado do item quando não dura até o último dia em que o plano usa
function keepTxt(r) {
  const f = food(r.f), c = f && foodCat(f), n = r.last + 1;
  if (!f || /conserva|em-(oleo|agua)|texturizada|passa|desidrat/.test(r.k)) return '';
  if (c === 'peixe' || (c === 'carne' && !/^tofu/.test(r.k))) { const d = c === 'peixe' || /frango|moid|coxa/.test(r.k) ? 2 : 4; return n > d ? `Congele o que for usar depois de ${d} dias` : ''; }
  const h = (window.DURA || []).find(([rx]) => rx.test(norm(r.n))); if (!h || n <= h[1]) return '';
  return /^pao/.test(r.k) ? `Dura uns ${h[1]} dias. Congele o resto` : `Dura uns ${h[1]} dias, e o plano usa até o ${n}º`;
}

/* ----- trocas da compra dentro do diário ----- */
function shopUndoSwaps() {
  const sh = S.shop; if (!sh || !sh.undo) return;
  for (const x of sh.undo) {
    const day = S.days[x.d]; if (!day || (day.adj || {})[x.id] !== x.q || (day.adjO || {})[x.id] !== x.oi) continue; // a pessoa mudou depois: fica o dela
    if (Object.values(day.meals || {}).some(a => a.some(e => e.pl === x.id))) continue;
    if (x.a == null) delete day.adj[x.id]; else day.adj[x.id] = x.a;
    if (x.o == null) delete day.adjO[x.id]; else day.adjO[x.id] = x.o;
    day.u = now();
  }
  sh.undo = [];
}
function shopApply() {
  const sh = S.shop; shopUndoSwaps(); sh.undo = []; let touched = false;
  for (const x of shopItems(sh)) {
    const parts = sh.picks[x.key]; if (!parts) continue;
    x.days.forEach((d, i) => {
      const p = pickAt(parts, i), it = x.its[i]; let oi = it.opts.findIndex(o => o.f === p.f);
      if (oi < 0) { it.opts.push({f: p.f, q: p.q}); oi = it.opts.length - 1; touched = true; }
      const day = S.days[d] || (S.days[d] = blankDay()), a = (day.adj || {})[it.id], o = (day.adjO || {})[it.id];
      if (oi === 0 && a == null) return;
      (day.adj ||= {})[it.id] = p.q; (day.adjO ||= {})[it.id] = oi; day.u = now();
      sh.undo.push({d, id: it.id, q: p.q, oi, a: a ?? null, o: o ?? null});
    });
  }
  if (touched) S.plan.u = now();
}
// mexer na ordem das trocas de um item não pode mudar o que já foi planejado para os próximos dias
function remapOi(id, map) {
  const t = todayISO(), fix = o => map(o);
  for (const [d, v] of Object.entries(S.days)) if (d >= t && v.adjO && v.adjO[id] != null) { const n = fix(v.adjO[id]); if (n == null) { delete v.adjO[id]; if (v.adj) delete v.adj[id]; } else v.adjO[id] = n; v.u = now(); }
  if (S.shop && S.shop.undo) S.shop.undo = S.shop.undo.map(x => x.id === id ? {...x, oi: fix(x.oi), o: x.o == null ? null : fix(x.o)} : x).filter(x => x.oi != null);
}

// as trocas fixas saem dos planos salvos (Gian 02/01/2027: "Apagar de vez"). Uma vez por plano (tf). A que já está marcada
// para hoje ou adiante fica até esses dias passarem, para a escolha da pessoa não mudar. Dieta que desliga as trocas
// calculadas fica como está: lá as do nutricionista são as únicas. u sobe só 1, para uma edição mais nova de outro aparelho valer
function fixasFora() {
  if (S.demo || diaryOnly() || hqState('d') === '') return false;
  const t = todayISO(); let mudou = false;
  for (const P of [S.plan, ...(S.planVers || [])]) {
    if (!P || P.tf || P.sugOff) continue;
    let resta = false;
    for (const it of [...Object.values(P.meals || {}), ...Object.values(P.gone || {})].flat()) {
      if (!it || !it.opts || it.opts.length < 2) continue;
      const usa = new Set([0]);
      for (const [d, v] of Object.entries(S.days)) if (d >= t) { const o = (v.adjO || {})[it.id]; if (o > 0) usa.add(o); }
      if (S.shop) for (const x of S.shop.undo || []) if (x.id === it.id && x.d >= t) { usa.add(x.oi); if (x.o) usa.add(x.o); }
      const fica = [...usa].filter(i => it.opts[i]).sort((a, b) => a - b);
      if (fica.length > 1) resta = true;
      if (fica.length === it.opts.length) continue;
      it.opts = fica.map(i => it.opts[i]); mudou = true;
      if (fica.length > 1) remapOi(it.id, o => { const n = fica.indexOf(o); return n < 0 ? null : n; });
    }
    if (!resta) { P.tf = 1; mudou = true; }
  }
  if (mudou) { S.plan.u = (S.plan.u || 0) + 1; compMemo = {}; }
  return mudou;
}

/* ----- a lista que se monta sozinha (Gian 28/12) -----
   Tudo o que está acabando ou acabou, com a quantidade que o plano pede nos próximos dias. Não se guarda: sai da despensa
   a cada vez. Uma lista feita pela pessoa, com dias e trocas, vale no lugar dela até o último dia do período. */
const missing = () => Object.entries(pantry().items).filter(([, v]) => !v.hide && (v.s === 'fim' || v.s === 'pouco')).map(([k, v]) => ({k, ...v})).sort((a, b) => (a.s === 'pouco') - (b.s === 'pouco') || a.n.localeCompare(b.n, 'pt-BR'));
const ownShop = () => { const sh = S.shop; return sh && sh.items.length && addDays(sh.from, sh.n - 1) >= todayISO() ? sh : null; };
function autoShop() {
  const t = todayISO(), P = pantry().items, sh = {auto: 1, from: t, n: Math.min(shopMax(), (S.shop && S.shop.n) || 7), picks: {}, force: {}, got: {}};
  for (const [k, v] of Object.entries(P)) if (v.b && v.b.d === t && v.s === 'tem' && !v.hide) sh.got[k] = v.b.s;
  sh.items = shopNeed(sh).filter(x => x.k in sh.got || (P[x.k] && !P[x.k].hide && ['pouco', 'fim'].includes(P[x.k].s)));
  return sh;
}
const curShop = () => ownShop() || autoShop();
// marcado como comprado e que acabou de novo volta para a lista
const isGot = (sh, k) => k in sh.got && (pantry().items[k] || {}).s === 'tem';
const missNames = (L, max = 3) => { const n = L.map(x => esc(x.n.toLowerCase())), a = n.length > max + 1 ? [...n.slice(0, max), `mais ${n.length - max}`] : n; return a.length > 1 ? a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1] : a[0] || ''; };
// aviso em Hoje: fica até comprar; o × guarda até faltar alguma coisa nova
function missCard() {
  const L = missing(), seen = pantry().seen || []; if (!L.some(x => !seen.includes(x.k))) return '';
  return `<section class="reminders"><div class="rem miss"><button class="miss-t" data-action="dp-open"><b>${L.length === 1 ? 'Falta comprar 1 item' : `Falta comprar ${L.length} itens`}</b><span class="small muted">${missNames(L)}</span></button><button class="btn soft sm" data-action="dp-open">Ver lista</button><button class="miss-x" data-action="dp-seen" aria-label="Dispensar aviso">×</button></div></section>`;
}

/* ----- telas ----- */
let dpView = 'casa', dpDraft = null, dpEdit = null, dpPlan = null;
const newShop = () => ({u: now(), from: todayISO(), n: Math.min(7, shopMax()), picks: {}, items: [], got: {}, force: {}, undo: []});
const shopSpan = sh => `${sh.n} ${sh.n === 1 ? 'dia' : 'dias'} (${shortDate(sh.from)}${sh.n > 1 ? ` a ${shortDate(addDays(sh.from, sh.n - 1))}` : ''})`;
function renderDespensa() {
  if (dpView === 'periodo') return renderShopPlan();
  if (dpView === 'cozinha' && premium()) return renderCook();
  if (dpView === 'lista') { const sh = curShop(), L = shopLists(sh); if (L.buy.length || L.have.length) return renderShopList(sh, L); }
  dpView = 'casa';
  const rows = pantryRows(), sh = curShop(), own = !sh.auto, set = rows.some(x => x.s);
  const row = x => `<div class="dp-r sw-row"${swA([['dp-hide', '−', 'Tirar', 3, {k: x.k}]], x.s === 'tem' ? null : ['dp-st', '✓', 'Tenho', 1, {k: x.k, s: 'tem'}])}>${foodArt({n: x.n})}<button class="dp-n" data-action="dp-item" data-k="${esc(x.k)}">${esc(x.n)}</button>${stSeg('dp-st', x.k, x.s)}</div>`;
  const box = (l, t) => { const a = rows.filter(x => x.l === l); return a.length ? `<section class="card"><h2>${t}</h2>${a.map(row).join('')}</section>` : ''; };
  const L = shopLists(sh), left = L.buy.length - L.done, miss = missing();
  view.innerHTML = `${own || L.buy.length ? `<section class="card dp-open" data-action="dp-list" role="button" tabindex="0"><div><h2>Lista de compras</h2><div class="small muted">${left ? own ? `${shopSpan(sh)} · ${L.done} de ${L.buy.length} comprados` : missNames(miss) : 'Tudo comprado'}</div></div><span aria-hidden="true">${left ? `<b class="cnt">${left}</b>` : ''}›</span></section>` : ''}
    <section class="card">${rows.length && set ? '' : `<div class="small muted" style="margin-bottom:10px">${rows.length ? 'Estes são os alimentos do seu plano. Marque o que tem em casa ou descreva tudo de uma vez.' : 'Anote o que tem em casa, sem quantidade.'}</div>`}
      <button class="btn primary wide" data-action="dp-say">Descrever o que tenho</button>
      <button class="btn soft wide" data-action="ft-casa">Foto da geladeira ou do armário</button>
      <button class="btn soft wide" data-action="dp-new" style="margin-bottom:0">${own ? 'Nova lista para vários dias' : 'Fazer lista para vários dias'}</button>${planDayTotal(todayISO()).k ? `<button class="btn soft wide" data-action="rc-cook" style="margin:10px 0 0">${premium() ? '' : icon('cadeado')}Quanto cozinhar para a semana</button>` : ''}</section>
    ${box('g', 'Geladeira')}${box('a', 'Armário e fruteira')}
    <button class="btn soft wide" data-action="dp-add">+ Adicionar</button>`;
}
function dpItemSheet(k) {
  const x = pantryRows().find(y => y.k === k); if (!x) return;
  openSheet(`<h2>${esc(x.n)}</h2>${stSeg('dp-st', k, x.s)}
    <div class="small muted av-lab" style="margin-top:14px">Onde fica</div>
    <div class="seg" role="group">${[['g', 'Geladeira'], ['a', 'Armário']].map(([v, l]) => `<button class="${x.l === v ? 'on' : ''}" data-action="dp-loc" data-k="${esc(k)}" data-l="${v}">${l}</button>`).join('')}</div>
    <div class="row" style="margin-top:16px"><button class="btn danger" data-action="dp-hide" data-k="${esc(k)}">Tirar da despensa</button><div class="spacer"></div><button class="btn primary" data-action="close-sheet">Pronto</button></div>`);
}
// 1º passo: quantos dias e se é esse mesmo o plano
function renderShopPlan() {
  const sh = dpPlan, rows = shopItems(sh);
  const line = x => {
    const parts = sh.picks[x.key], o = x.it.opts[0], n = x.days.length;
    // sem troca nova: mostra o que já está planejado em cada dia (pode haver troca feita no diário)
    const cur0 = parts || (() => { const m = new Map(); x.days.forEach((d, i) => { const it = x.its[i], k = it.opts[effOi(sh, d, it)].f, e = m.get(k) || {f: k, q: effQ(sh, d, it), n: 0}; e.n++; m.set(k, e); }); return [...m.values()]; })();
    const main = food(o.f), sw = cur0.some(p => p.f !== o.f);
    return `<div class="dp-r">${foodArt(food(cur0[0].f))}<div class="dp-t">${cur0.map(p => { const f = food(p.f); return `<div><b>${esc(f.n)}</b> <span class="small muted">${fmt0(p.q)} g${mq(f, p.q)}${cur0.length > 1 || n < sh.n ? ` · ${p.n} ${p.n === 1 ? 'dia' : 'dias'}` : ''}</span></div>`; }).join('')}${sw ? `<div class="small muted">no lugar de ${esc(main.n.toLowerCase())}</div>` : ''}</div>${premium() ? `<button class="btn soft sm" data-action="dp-swap" data-k="${esc(x.key)}">Trocar</button>` : ''}</div>`;
  };
  let html = `<button class="linkish dp-back" data-action="dp-home">‹ Despensa</button>
    <section class="card"><h2>Comprar para quantos dias?</h2>
      <div class="grid2"><div class="field"><label for="dp-from">A partir de</label><input class="input" type="date" id="dp-from" min="${todayISO()}" value="${sh.from}"></div>
      <div class="field"><label for="dp-n">Dias</label><div class="step"><button class="btn" data-action="dp-n" data-n="-1" aria-label="Menos um dia">−</button><input class="input" id="dp-n" inputmode="numeric" value="${sh.n}"><button class="btn" data-action="dp-n" data-n="1" aria-label="Mais um dia">+</button></div></div></div>
      <div class="small muted" style="margin-top:8px">${prettyDate(sh.from)} até ${prettyDate(addDays(sh.from, sh.n - 1))}</div>${premium() ? '' : `<div class="prem-n"><span class="small muted">${shopMax() > FREE_SHOP ? `Liberada com moedas, até ${shopMax()} dias e sem trocas.` : `No Light, até ${FREE_SHOP} dias e sem trocas.`}</span>${premBtn('lista')}</div>`}</section>`;
  if (!rows.length) html += `<section class="card"><div class="small muted">Não há alimentos no plano nesses dias. Monte o plano em Plano › Meu plano para o app calcular a lista.</div></section>`;
  else {
    html += `<section class="card"><h2>É esse o plano que você quer seguir?</h2>${premium() ? '<div class="small muted">O que você trocar aqui vale só nesses dias. Depois o plano volta ao normal.</div>' : ''}</section>`;
    const ms = []; for (const x of rows) if (!ms.some(m => m.id === x.mid)) ms.push(x.meal);
    ms.sort((a, b) => (mealTime(a) ?? 9999) - (mealTime(b) ?? 9999));
    for (const m of ms) html += `<section class="card"><h2>${esc(m.name)}</h2>${rows.filter(x => x.mid === m.id).map(line).join('')}</section>`;
    html += `<button class="btn primary wide" data-action="dp-make">É esse, fazer a lista</button>`;
  }
  view.innerHTML = html;
  $('#dp-from').addEventListener('change', e => { const v = e.target.value; dpPlan.from = v && v >= todayISO() ? v : todayISO(); dpFit(); render(); });
  $('#dp-n').addEventListener('change', e => { const v = Math.max(1, Math.round(num(e.target.value) || 1)); dpPlan.n = Math.min(shopMax(), v); dpFit(); render(); if (v > shopMax() && !premium()) premSheet('lista'); });
}
// mudou o período: as divisões por dia se ajustam ao número novo (a sobra vai para a última)
function dpFit() {
  for (const x of shopItems(dpPlan)) { const p = dpPlan.picks[x.key]; if (p) dpPlan.picks[x.key] = fitParts(p, x.days.length); }
}
function fitParts(parts, n) {
  const out = []; let left = n;
  for (const p of parts) { const k = Math.min(p.n, left); if (k > 0) out.push({...p, n: k}); left -= k; }
  if (left > 0 && out.length) out[out.length - 1].n += left;
  return out;
}
function dpSwapSheet() {
  sheetCtx = null;
  const rows = shopItems(dpPlan), x = rows.find(y => y.key === dpEdit.key); if (!x) return closeSheet();
  dpEdit.also = rows.filter(y => y.key !== x.key && y.it.opts[0].f === x.it.opts[0].f).map(y => y.key); dpEdit.on ||= {};
  const E = dpEdit, it = x.it, N = x.days.length, f0 = food(it.opts[0].f);
  const opts = [...it.opts.filter(o => food(o.f) && !avoided(o.f)).map(o => ({f: food(o.f), q: o.q})), ...itemAutoSubs(it).filter(a => !it.opts.some(o => o.f === a.f.id))];
  for (const p of E.parts) if (!opts.some(o => o.f.id === p.f) && food(p.f)) opts.push({f: food(p.f), q: p.q});
  const on = id => E.parts.some(p => p.f === id);
  openSheet(`<h2>${esc(f0.n)}</h2><div class="small muted" style="margin-bottom:10px">${esc(mealShort(x.meal))} · ${N} ${N === 1 ? 'dia' : 'dias'}</div>
    ${N > 1 ? `<div class="seg" role="group" style="margin-bottom:10px"><button class="${E.split ? '' : 'on'}" data-action="dp-split" data-v="">Todos os dias</button><button class="${E.split ? 'on' : ''}" data-action="dp-split" data-v="1">Dividir os dias</button></div>` : ''}
    ${E.split ? `<div class="small muted" style="margin-bottom:6px">${E.parts.length > 1 ? 'Ajuste quantos dias de cada um.' : 'Escolha outra opção para dividir os dias.'}</div>${E.parts.map((p, i) => `<div class="dp-r">${foodArt(food(p.f))}<div class="dp-t"><b>${esc(food(p.f).n)}</b></div><div class="step sm"><button class="btn sm" data-action="dp-day" data-i="${i}" data-n="-1" ${E.parts.length < 2 || p.n < 2 ? 'disabled' : ''} aria-label="Menos um dia">−</button><span>${p.n} ${p.n === 1 ? 'dia' : 'dias'}</span><button class="btn sm" data-action="dp-day" data-i="${i}" data-n="1" ${E.parts.every((y, j) => j === i || y.n < 2) ? 'disabled' : ''} aria-label="Mais um dia">+</button></div></div>`).join('')}<div style="height:10px"></div>` : ''}
    ${opts.map((o, i) => { const m = macrosOf(o.f, o.q), nr = i ? subNear(f0, o.f) : false; return `<button class="opt ${on(o.f.id) ? 'current' : ''} ${nr ? 'near' : ''}" data-action="dp-pick" data-f="${esc(o.f.id)}" data-q="${o.q}" aria-pressed="${on(o.f.id)}"><div class="top-l">${foodArt(o.f)}<b>${esc(o.f.n)} · ${fmt0(o.q)} g${mq(o.f, o.q)}</b>${i ? '' : '<span class="chip">do plano</span>'}</div><div class="delta">${fmt0(m.k)} kcal · ${LM.p} ${fmt1(m.p)} · ${LM.c} ${fmt1(m.c)} · ${LM.g} ${fmt1(m.g)}${costTxt(o.f.id, o.q)}</div></button>`; }).join('')}
    ${E.also.length ? `<div class="small muted av-lab">Mesma troca também em</div><div class="chips">${E.also.map(k => { const y = rows.find(r => r.key === k); return `<button class="chip ${E.on[k] ? 'on' : ''}" data-action="dp-also" data-k="${esc(k)}" aria-pressed="${!!E.on[k]}">${esc(mealShort(y.meal))}</button>`; }).join('')}</div>` : ''}
    <div class="row dp-foot"><button class="linkish" data-action="dp-other">Buscar outro</button><div class="spacer"></div><button class="btn primary" data-action="dp-swap-ok">Pronto</button></div>`);
}
// a lista: o que comprar, o que conferir em casa e o que acabou fora do plano
function shopLists(sh) {
  const P = pantry().items, buy = [], have = [], keys = new Set(sh.items.map(x => x.k));
  for (const x of sh.items) { const s = (P[x.k] || {}).s; (s === 'tem' && !sh.force[x.k] && !isGot(sh, x.k) ? have : buy).push({...x, s}); }
  for (const [k, v] of Object.entries(P)) if (!keys.has(k) && !v.hide && (v.s === 'pouco' || v.s === 'fim' || isGot(sh, k))) buy.push({k, n: v.n, f: v.f, s: v.s, free: 1});
  return {buy, have, done: buy.filter(x => isGot(sh, x.k)).length};
}
const buyName = x => esc(x.n) + (x.how ? ` ${x.how}` : '');
function renderShopList(sh, L) {
  const gotAt = k => stay.got[k] ??= isGot(sh, k) ? 1 : 0; // comprado agora fica na mesma linha; vai para o fim só na próxima visita
  const cost = r => (r.cost || []).reduce((t, [f, q]) => t + (costOf(f, q) || 0), 0);
  const tag = x => isGot(sh, x.k) ? '' : x.s === 'pouco' ? '<span class="chip">acabando</span>' : '';
  const row = x => { const on = isGot(sh, x.k), k = keepTxt(x), c = pricesOn() ? cost(x) : 0; return `<div class="dp-r buy sw-row ${on ? 'done' : ''}"${swA(on ? [] : [['dp-st', '✓', 'Já tenho', 2, {k: x.k, s: 'tem'}]], ['dp-got', on ? '↺' : '✓', on ? 'Desmarcar' : 'Comprei', on ? 2 : 1, {k: x.k}])}><button class="check ${on ? 'on' : ''}" data-action="dp-got" data-k="${esc(x.k)}" aria-label="Comprei ${esc(x.n)}">${on ? '✓' : ''}</button>${foodArt({n: x.n})}<div class="dp-t"><b>${buyName(x)}</b> ${tag(x)}<div class="small muted">${x.free ? 'fora do plano' : buyTxt(x)}${c ? ` · ${fmtR(c)}` : ''}</div>${k && !on ? `<div class="small dp-w">${k}</div>` : ''}</div></div>`; };
  const g = x => x.free && !x.f ? 'outros' : aisleOf(food(x.f), x.k), tot = L.buy.reduce((t, x) => t + (pricesOn() ? cost(x) : 0), 0);
  view.innerHTML = `<button class="linkish dp-back" data-action="dp-home">‹ Despensa</button>
    <section class="card"><h2>Lista de compras</h2><div class="small muted">${sh.auto ? `O que falta para ${shopSpan(sh)}` : shopSpan(sh)}${tot ? ` · cerca de ${fmtR(tot, 0)}` : ''}. Os tamanhos são aproximados.</div>
      <div class="row wrap" style="gap:8px;margin-top:10px"><button class="btn primary" data-action="dp-send">Enviar lista</button><button class="btn soft" data-action="${sh.auto ? 'dp-new' : 'dp-edit'}">${sh.auto ? 'Lista completa' : 'Mudar dias ou trocas'}</button></div></section>
    ${L.have.length ? `<section class="card"><h2>Você já tem: confira</h2>${L.have.map(x => `<div class="dp-r">${foodArt({n: x.n})}<div class="dp-t"><b>${buyName(x)}</b><div class="small muted">Verifique se tem pelo menos ${buyTxt(x, true)}</div></div><button class="btn soft sm" data-action="dp-force" data-k="${esc(x.k)}">Comprar</button></div>`).join('')}</section>` : ''}
    ${[...AISLE, ['outros', 'Outros']].map(([k, t]) => { const a = L.buy.filter(x => g(x) === k).sort((p, q) => gotAt(p.k) - gotAt(q.k) || p.n.localeCompare(q.n, 'pt-BR')); return a.length ? `<section class="card"><h2>${t}</h2>${a.map(row).join('')}</section>` : ''; }).join('')}
    <button class="btn soft wide" data-action="dp-add">+ Outro item</button>`;
}
function shopText(sh) {
  const L = shopLists(sh), out = [`Lista de compras para ${shopSpan(sh)}`], g = x => x.free && !x.f ? 'outros' : aisleOf(food(x.f), x.k);
  for (const [k, t] of [...AISLE, ['outros', 'Outros']]) { const a = L.buy.filter(x => g(x) === k && !isGot(sh, x.k)); if (a.length) out.push('', t, ...a.map(x => `- ${x.n}${x.how ? ' ' + x.how : ''}${x.free ? '' : ': ' + buyTxt(x)}`)); }
  if (L.have.length) out.push('', 'Conferir em casa', ...L.have.map(x => `- ${x.n}${x.how ? ' ' + x.how : ''}: pelo menos ${buyTxt(x, true)}`));
  return out.join('\n');
}

/* ----- "descrever o que tenho" (Gian 28/12: por áudio, sem inteligência artificial) -----
   A pessoa dita com o microfone do teclado; aqui só se acham os alimentos e o estado de cada um, por regras. */
const NUM_W = 'um uma uns umas dois duas tres quatro cinco seis sete oito nove dez meia meio duzia'.split(' ');
const SAY_STOP = new Set(('a o as os e de do da dos das no na nos nas em com pra para por la ca aqui ali ai eu tu ele ela a gente nos meu minha meus minhas mais menos muito muita muitos muitas bastante ainda tambem so ja agora tipo assim ne entao ta to esta estao tao estou acho que mas porem nem casa geladeira despensa dispensa armario freezer congelador fruteira quilo quilos kg g grama gramas litro litros pacote pacotes caixa caixas lata latas pote potes garrafa saco maco pedaco unidade unidades resto inteiro inteira aberto aberta fechado fechada comprei compra comprar guardado guardada isso ah bom bem algum alguma alguns algumas outro outra tudo nada cheio cheia hoje ontem la dentro deixa ver ok certo sim nao foi vou ir ser tenho tem').split(' ').concat(NUM_W));
// [expressão, estado, só vale para o próximo alimento]
const SAY_ST = [[/^(nao|nem) (tenho|tem|ha|sobrou)( mais)?\b/, 'fim'], [/^(acabou|acabaram|acabo|cabou|terminou|zerou|faltando|falta|faltam|faltou|preciso(?: de)?(?: comprar)?|tem que comprar|tenho que comprar|sem)\b/, 'fim'],
  [/^((ta|to|esta|estao|tao) )?(quase )?(acabando|no fim|no finzinho|terminando)\b/, 'pouco'], [/^quase (acabou|sem|nada de|no fim)\b/, 'pouco'], [/^(so )?(tem|tenho) (so )?(um )?(pouco|pouca|pouquinho|restinho|resto)( de)?\b/, 'pouco', 1], [/^(um )?(pouco|pouca|poucos|poucas|pouquinho|restinho)( de)?\b/, 'pouco', 1],
  [/^(tira|tirar|tire|remove|remover|apaga|apagar|exclui|excluir|esquece)\b/, 'tira'], [/^(tenho|tem|temos|sobrou|comprei|ainda (tenho|tem)|tambem (tenho|tem))\b/, 'tem']];
const stem = w => w.length < 4 ? w : w.replace(/oes$/, 'ao').replace(/aes$/, 'ao').replace(/ns$/, 'm').replace(/([aeou])is$/, '$1l').replace(/([rz])es$/, '$1').replace(/s$/, '');
const SAY_ALIAS = {ovo: 'ovo-inteiro-cozido', frango: 'peito-de-frango-grelhado', peixe: 'file-de-tilapia-cozido', tilapia: 'file-de-tilapia-cozido', arroz: 'arroz-branco-cozido', feijao: 'feijao-carioca-cozido', macarrao: 'macarrao-cozido', massa: 'macarrao-cozido', 'pao de forma': 'pao-de-forma-integral', pao: 'pao-frances', aveia: 'aveia-em-flocos',
  tapioca: 'goma-de-tapioca', cuscuz: 'cuscuz-de-milho-cozido', batata: 'batata-inglesa-cozida', leite: 'leite-integral', iogurte: 'iogurte-natural-integral', queijo: 'queijo-mucarela', mussarela: 'queijo-mucarela', mucarela: 'queijo-mucarela', cottage: 'queijo-cottage', 'queijo minas': 'queijo-minas-frescal', 'queijo branco': 'queijo-minas-frescal', requeijao: 'requeijao-cremoso',
  azeite: 'azeite-de-oliva', oleo: 'oleo-de-soja', whey: 'whey-protein-concentrado', banana: 'banana-prata', laranja: 'laranja-pera', mamao: 'mamao-formosa', manga: 'manga', goiaba: 'goiaba-vermelha', tangerina: 'tangerina-ponca', mexerica: 'tangerina-ponca', bergamota: 'tangerina-ponca', couve: 'couve-manteiga-crua', espinafre: 'espinafre-cru', cenoura: 'cenoura-crua',
  cebola: 'cebola-crua', pimentao: 'pimentao-verde-cru', repolho: 'repolho-cru', abobora: 'abobora-cabotia-cozida', aipim: 'mandioca-cozida', macaxeira: 'mandioca-cozida', atum: 'atum-em-conserva-agua', sardinha: 'sardinha-em-conserva-oleo', presunto: 'presunto-cozido', 'peito de peru': 'peito-de-peru-fatiado', patinho: 'patinho-grelhado', 'carne moida': 'patinho-moido-refogado',
  'file mignon': 'file-mignon-grelhado', amendoim: 'amendoim-torrado', 'pasta de amendoim': 'pasta-de-amendoim-integral', castanha: 'castanha-de-caju', amendoa: 'amendoas', cafe: 'cafe-coado-sem-acucar', acai: 'acai-polpa-sem-acucar', milho: 'milho-verde-cozido', chocolate: 'chocolate-70-cacau', salada: 'salada-de-folhas', folha: 'salada-de-folhas', ameixa: 'ameixa-crua', 'grao de bico': 'grao-de-bico-cozido'};
// coisas de casa que não precisam de tabela nutricional
const SAY_PLAIN = ['Limão', 'Alho', 'Sal', 'Pimenta', 'Pimenta do reino', 'Linhaça', 'Vinagre', 'Molho de tomate', 'Farinha de trigo', 'Farinha de mandioca', 'Fermento', 'Canela', 'Chá', 'Água', 'Água com gás', 'Creatina', 'Adoçante', 'Papel toalha', 'Papel higiênico', 'Guardanapo', 'Detergente', 'Sabão'];
function sayDict() {
  const plan = pantryRows(), D = new Map(), put = (p, f, alt) => { const k = normW(p).split(' ').map(stem).join(' '); if (k && !D.has(k)) D.set(k, {f, alt}); };
  const base = Object.values(BASE).filter(isGeneric).filter(f => !f.lan), firsts = {};
  for (const f of base) { const b = buyOf(f), w = stem(normW(b.n).split(' ')[0]); ((firsts[w] ||= {})[b.k] ||= f); }
  // "arroz" é o do plano ou o que já está na despensa; senão, o mais comum
  for (const x of plan) { const f = x.f && food(x.f); put(x.n, f || {id: null, n: x.n, x: x.k}); }
  for (const x of plan) { const f = x.f && food(x.f); if (!f) continue; const w = normW(x.n).split(' ')[0]; if (firsts[stem(w)] && !/^(peito|coxa|file|goma|farelo|mix|semente|pasta|leite|pao)$/.test(w)) put(w, f, Object.values(firsts[stem(w)])); if (/^goma-de-tapioca/.test(x.k)) put('tapioca', f); if (/aveia/.test(x.k)) put('aveia', f, [f, BASE['b:aveia-em-flocos'], BASE['b:farelo-de-aveia']]); if (/^peito-de-frango/.test(x.k)) put('frango', f); if (/^file-de-tilapia/.test(x.k)) put('tilapia', f); }
  for (const f of base) put(buyOf(f).n, f);
  for (const [a, id] of Object.entries(SAY_ALIAS)) { const f = BASE['b:' + id]; if (f) put(a, f, Object.values(firsts[stem(a)] || {})); }
  for (const f of allFoods()) for (const a of f.al || []) put(a, f);
  for (const n of SAY_PLAIN) put(n, {id: null, n, x: slug(n)});
  return D;
}
const lev1 = (a, b) => { // até uma letra de diferença ("brocoles", "abobrinia")
  if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1;
};
// texto → {items: [{k, n, f, s, alt}], unk: ['...']}. s 'tira' = tirar da lista
function parseSay(text) {
  const D = sayDict(), keys = [...D.keys()], maxW = Math.max(...keys.map(k => k.split(' ').length)), out = [], unk = [];
  const raw = Object.fromEntries(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).map(w => [norm(w), w])); // com os acentos, para mostrar o que não entendeu
  for (const sent of norm(text).split(/[.;!?\n]+/)) {
    const T = []; // sequência de alimento, estado, separador e palavra solta
    for (const [ci, cl] of sent.split(',').entries()) {
      if (ci) T.push({t: 'sep'});
      let w = cl.replace(/[^a-z0-9% ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
      while (w.length) {
        const rest = w.join(' '); let hit = null;
        for (const [rx, s, one] of SAY_ST) { const m = rx.exec(rest); if (m) { hit = {t: 'st', s, one, many: /aram\b|^(estao|tao)\b/.test(m[0]), len: m[0].trim().split(' ').length}; break; } }
        if (hit) { T.push(hit); w = w.slice(hit.len); continue; }
        for (let n = Math.min(maxW, w.length); n > 0 && !hit; n--) {
          const p = w.slice(0, n).map(stem).join(' '); let k = D.has(p) ? p : null;
          if (!k && p.length >= 6 && !SAY_STOP.has(p)) k = keys.find(x => x.split(' ').length === n && x.length >= 6 && lev1(x, p));
          if (k) hit = {t: 'food', ...D.get(k), len: n};
        }
        if (hit) { T.push(hit); w = w.slice(hit.len); continue; }
        if (w[0] === 'e' || w[0] === 'mas') T.push({t: 'sep', mas: w[0] === 'mas'});
        else if (w[0] === 'tambem') T.push({t: 'tb'});
        else if (!SAY_STOP.has(w[0]) && !/^\d/.test(w[0])) { const l = T[T.length - 1]; if (l && l.t === 'unk') l.w += ' ' + w[0]; else T.push({t: 'unk', w: w[0]}); }
        w = w.slice(1);
      }
    }
    // estado antes ("acabou o leite, o café") vale para os seguintes; depois ("o leite acabou") vale para o anterior
    let run = 'tem', prev = null, group = [];
    T.forEach((x, i) => {
      if (x.t === 'food' || x.t === 'unk') {
        const l = T[i - 1], one = l && l.t === 'st' && l.one ? l.s : null;
        const it = {...x, s: one || run}; out.push(it); prev = it; group.push(it);
      } else if (x.t === 'st') {
        if (x.one && T[i + 1] && /food|unk/.test(T[i + 1].t)) return;
        const near = T[i - 1] && /food|unk/.test(T[i - 1].t), next = T[i + 1] && /food|unk/.test(T[i + 1].t);
        if ((near || !next) && prev) { prev.s = x.s; if (x.many) group.forEach(y => { y.s = x.s; }); run = 'tem'; group = []; }
        else { run = x.s; group = []; }
      } else if (x.t === 'tb' && prev && out.length > 1 && T[i - 1] && /food|unk/.test(T[i - 1].t)) prev.s = out[out.length - 2].s;
    });
  }
  const by = new Map();
  for (const x of out) {
    if (x.t === 'unk') { unk.push({w: x.w.split(' ').map(w => raw[w] || w).join(' '), s: x.s}); continue; }
    const b = x.f.id ? buyOf(x.f) : {k: x.f.x, n: x.f.n};
    by.set(b.k, {k: b.k, n: b.n, f: x.f.id, s: x.s, alt: (x.alt || []).filter((f, i, a) => a.findIndex(y => buyOf(y).k === buyOf(f).k) === i)});
  }
  return {items: [...by.values()], unk};
}
function dpSaySheet() {
  openSheet(`<h2>O que você tem em casa?</h2>
    <div class="small muted" style="margin-bottom:8px">Fale pelo microfone do teclado, ou escreva.</div>
    <textarea class="input" id="dp-txt" rows="5" placeholder="Tenho arroz, ovo e banana. O azeite está acabando. O leite acabou."></textarea>
    <button class="btn primary wide" data-action="dp-read" style="margin-top:10px">Conferir</button>`);
  $('#dp-txt').focus();
}
const sayBuy = f => f.id ? buyOf(f) : {k: f.x, n: f.n}; // alimento da base ou só um nome anotado
function dpCheckSheet() {
  sheetCtx = null;
  const D = dpDraft;
  openSheet(`<h2>É isso mesmo?</h2>${D.foto ? `<img class="ft-img sm" src="${D.foto}" alt="A foto lida">` : ''}
    ${D.items.length ? D.items.map((x, i) => `<div class="dp-r say"><div class="dp-t">${x.alt && x.alt.length > 1 ? `<select class="input dp-alt" data-i="${i}" aria-label="Qual ${esc(x.n)}">${x.alt.map((f, j) => { const b = sayBuy(f); return `<option value="${j}" ${b.k === x.k ? 'selected' : ''}>${esc(b.n)}</option>`; }).join('')}</select>` : `<b>${esc(x.n)}</b>`}</div>${stSeg('dp-say-st', String(i), x.s)}<button class="x-btn" data-action="dp-say-del" data-i="${i}" aria-label="Tirar ${esc(x.n)}">×</button></div>`).join('') : '<div class="small muted" style="margin-bottom:8px">Nenhum alimento reconhecido ainda.</div>'}
    ${D.unk.map((x, i) => `<div class="dp-unk"><div>Não entendi: <b>${esc(x.w)}</b></div><div class="row wrap" style="gap:8px"><button class="btn sm" data-action="dp-unk-find" data-i="${i}">Procurar</button><button class="btn sm" data-action="dp-unk-keep" data-i="${i}">Anotar assim</button><button class="btn sm" data-action="dp-unk-del" data-i="${i}">Ignorar</button></div></div>`).join('')}
    <div class="field" style="margin-top:12px"><label for="dp-txt">Faltou algo ou tem erro? Fale de novo</label><textarea class="input" id="dp-txt" rows="2" placeholder="Tira a banana. O café acabou."></textarea></div>
    <div class="row wrap" style="gap:16px"><button class="linkish" data-action="dp-more">Corrigir a lista</button>${D.foto ? '<button class="linkish" data-action="ft-casa" data-add="1">Juntar outra foto</button>' : ''}</div>
    <button class="btn primary wide" data-action="dp-say-ok" style="margin-top:8px" ${D.items.length ? '' : 'disabled'}>É isso, salvar</button>`);
  $('#sheet-body').querySelectorAll('.dp-alt').forEach(s => s.addEventListener('change', () => { const x = D.items[+s.dataset.i], f = x.alt[+s.value], b = sayBuy(f); Object.assign(x, {k: b.k, n: b.n, f: f.id || null}); dpCheckSheet(); }));
}
function dpMerge(r) {
  for (const x of r.items) {
    const i = dpDraft.items.findIndex(y => y.k === x.k);
    if (x.s === 'tira') { if (i >= 0) dpDraft.items.splice(i, 1); } else if (i >= 0) dpDraft.items[i].s = x.s; else dpDraft.items.push(x);
  }
  dpDraft.unk.push(...r.unk.filter(x => x.s !== 'tira'));
}
function dpAddSheet() {
  sheetCtx = null;
  openSheet(`<h2>Adicionar</h2><input class="input" id="dp-q" placeholder="Alimento ou outro item (ex.: café, guardanapo)" autocomplete="off" enterkeyhint="done"><ul class="search-list" id="dp-res"></ul>`);
  const draw = () => {
    const t = normW($('#dp-q').value), have = {};
    const L = t.length < 2 ? [] : busca(t, allFoods()).filter(f => !f.fam).sort((a, b) => (isGeneric(b) - isGeneric(a)) || a.n.length - b.n.length).filter(f => { const k = buyOf(f).k; return have[k] ? false : (have[k] = 1); }).slice(0, 20);
    $('#dp-res').innerHTML = (t.length >= 2 ? `<li data-action="dp-add-x"><span class="nm">Anotar “${esc($('#dp-q').value.trim())}”</span></li>` : '') + L.map(f => `<li data-action="dp-add-f" data-f="${esc(f.id)}"><span class="nm">${esc(buyOf(f).n)}</span></li>`).join('');
  };
  $('#dp-q').addEventListener('input', draw); $('#dp-q').focus();
}
/* ----- "descrever a refeição" no + do diário (Gian 28/12: falar ou escrever e entrar tudo de uma vez) -----
   Mesmo caminho da despensa: ditado do teclado e regras, sem inteligência artificial. A quantidade vem do que a pessoa
   disse ("2 ovos", "150 g de arroz", "3 colheres de sopa"); se não disse, vale a do plano para aquele alimento; se não
   está no plano, o app pede. Nunca inventa. mdOpen(refeição, dia, itens) abre a conferência com itens de outra origem. */
let mdDraft = null, mdDict = null;
const NUMS = Object.fromEntries('um:1 uma:1 dois:2 duas:2 tres:3 quatro:4 cinco:5 seis:6 sete:7 oito:8 nove:9 dez:10 onze:11 doze:12 treze:13 quatorze:14 catorze:14 quinze:15 dezesseis:16 dezessete:17 dezoito:18 dezenove:19 vinte:20 trinta:30 quarenta:40 cinquenta:50 sessenta:60 setenta:70 oitenta:80 noventa:90 cem:100 cento:100 duzentos:200 duzentas:200 trezentos:300 trezentas:300 quatrocentos:400 quatrocentas:400 quinhentos:500 quinhentas:500 seiscentos:600 setecentos:700 oitocentos:800 novecentos:900'.split(' ').map(x => x.split(':')).map(([w, n]) => [w, +n]));
// medida dita → chave; a mesma lista lê os nomes de medida das tabelas ("filé médio", "pote de 170 g")
const MD_UN = [[/^(g|gr|grs|gramas?)\b/, 'g'], [/^(kg|kgs|quilos?|kilos?)\b/, 'kg'], [/^(ml|mls|mililitros?)\b/, 'ml'], [/^(l|litros?)\b/, 'l'],
  [/^colher(es)? (de )?sopa\b/, 'sopa'], [/^colher(es)? (de )?sobremesa\b/, 'sobremesa'], [/^colher(es)? (de )?cha\b/, 'cha'], [/^colher(es)? (de )?servir\b/, 'servir'], [/^colher(es)?\b/, 'colher'],
  [/^conchas?\b/, 'concha'], [/^xicaras?( de cha)?\b/, 'xicara'], [/^copos?( americanos?)?\b/, 'copo'], [/^fatias?\b/, 'fatia'], [/^files?\b/, 'file'], [/^bifes?\b/, 'bife'], [/^pegador(es)?\b/, 'pegador'], [/^rodelas?\b/, 'rodela'],
  [/^pedacos?\b/, 'pedaco'], [/^latas?\b/, 'lata'], [/^latinhas?\b/, 'lata'], [/^(potes?|potinhos?)\b/, 'pote'], [/^(scoops?|dosador(es)?|doses?)\b/, 'scoop'], [/^capsulas?\b/, 'capsula'], [/^bolas?\b/, 'bola'], [/^tacas?\b/, 'taca'],
  [/^prato fundo\b/, 'fundo'], [/^(pratos?|pratinhos?)\b/, 'prato'], [/^(porcao|porcoes)\b/, 'porcao'], [/^punhados?\b/, 'punhado'], [/^folhas?\b/, 'folha'], [/^espigas?\b/, 'espiga'], [/^gomos?\b/, 'gomo'], [/^postas?\b(?! (branca|vermelha))/, 'posta'], [/^escumadeiras?\b/, 'escumadeira'], [/^quadradinhos?\b/, 'quadradinho'], [/^barras?\b/, 'barra'], [/^(garrafas?|pacotes?|caixas?|potao|tigelas?|pitadas?|fio|sache|saches)\b/, 'outra'], [/^(unidades?|un)\b/, 'un']];
const unKey = s => { const t = normW(s), u = MD_UN.find(([rx]) => rx.test(t)); return u ? u[1] : /^(ovos?|claras?|lanches?|pecas?|sanduiches?|cookies?|folha)/.test(t) ? 'un' : ''; };
const MD_ML = {xicara: 200, copo: 200, fundo: 250, sopa: 10, cha: 5}; // Anvisa, RDC 359/2003, item 3.1
const isLiq = f => medOf(f).l === 1 || (/^(leite|cafe|cha|suco|agua|cerveja|vinho|refrigerante|vitamina|iogurte liquido|bebida)\b|\bsuco\b/.test(normW(f.n)) && !/\b(po|condensado|torrado|concentrado|farinha)\b/.test(normW(f.n)));
// quanto pesa uma medida deste alimento; null quando não há fonte
function unitG(f, un, z) {
  const M = medOf(f), L = [M.p, M.pp, f.u && f.un ? [f.un, '', f.u] : null, M.b, ...msOf(f).filter(x => !(M.u && /^unidade/.test(x.one)) && !/^copo|pequen|de café/.test(x.one)).map(x => [x.one, '', x.g])].filter(Boolean).map(x => [unKey(x[0]), x[2]]), get = k => (L.find(x => x[0] === k) || [])[1];
  const dens = M.l && /azeite|oleo/.test(f.id) ? 0.92 : 1;
  if (un === 'g' || un === 'kg') return un === 'g' ? 1 : 1000;
  if (un === 'ml' || un === 'l') return (un === 'ml' ? 1 : 1000) * dens;
  if (un === 'un' || !un) {
    const eg = z != null && eggOf(f); if (eg) return eg[z][2];
    if (M.ov) return M.ov;
    if (M.u) { const s = M.s[z ?? 1] || (z == null ? M.s[2] || M.s[0] : 0); return s ? s / facOf(f) : null; }
    for (const k of ['un', 'folha', 'espiga', 'fatia', 'file', 'bife', 'bola', 'capsula', 'lata', 'pote', ...(/^cafe\b/.test(normW(f.n)) ? ['xicara'] : [])]) if (get(k)) return get(k);
    // castanha, morango, uva: a medida é o próprio alimento
    if (f.ing) return f.u; // "um picadinho": uma porção
    return M.p && normW(f.n).startsWith(normW(M.p[0]).slice(0, 5)) ? M.p[2] : null;
  }
  if (un === 'colher') return unitG(f, 'sopa') ?? get('servir') ?? null;
  if (get(un)) return get(un);
  if (un === 'pedaco' && M.u && unKey(M.u[1]) === 'pedaco') return unitG(f, 'un', z);
  if (un === 'sopa' && get('cha')) return get('cha') * 2;
  if (un === 'cha' && get('sopa')) return get('sopa') / 2;
  return MD_ML[un] && isLiq(f) ? MD_ML[un] * dens : null;
}
const mdRound = q => q >= 20 ? Math.round(q) : r1(q);

// nomes que a pessoa pode dizer → alimento. O que está no plano da refeição ganha do resto
function mealDict(mid, date) {
  const D = new Map(), key = s => normW(s).split(' ').map(stem).join(' '), put = (p, f, alt) => { const k = key(p); if (k && f && !D.has(k)) D.set(k, {f, alt}); };
  const all = allFoods(), base = all.filter(isGeneric), has = (f, a) => (' ' + key(f.n) + ' ').includes(' ' + a + ' ');
  const alts = a => base.filter(f => has(f, a) && !/\bcr[ua]a?$/.test(normW(f.n))).slice(0, 14);
  const plan = [], ms = [...S.settings.meals].sort((a, b) => (b.id === mid) - (a.id === mid));
  for (const m of ms) for (const it of S.plan.meals[m.id] || []) { const oi = planOi(date, it); for (const o of [it.opts[oi], ...(m.id === mid ? it.opts : [])]) { const f = o && food(o.f); if (f && !plan.includes(f)) plan.push(f); } }
  for (const f of plan) put(f.n, f);
  const own = Object.values(S.foods).filter(f => !f.del && !BASE[f.id]);
  for (const f of [...favs().map(food), ...own, ...Object.values(BASE).filter(f => f.ing)]) put(f.n, f);
  for (const f of plan) {
    put(buyOf(f).n, f, alts(key(buyOf(f).n)));
    const m = /^(?:(?:peito|file|coxa|farelo|goma) de )?([a-z]+)/.exec(normW(f.n)); // "frango" é o peito de frango do plano
    if (m && !/^(pasta|mix|semente|proteina|creme|molho|castanha|suco)$/.test(m[1])) put(m[1], f, alts(stem(m[1])));
  }
  for (const f of base) put(f.n, f);
  for (const [a, id] of Object.entries(SAY_ALIAS)) put(a, BASE['b:' + id], alts(key(a)));
  for (const f of all) for (const a of f.al || []) put(a, f);
  for (const f of base) if (!/\bcr[ua]a?$/.test(normW(f.n))) put(buyOf(f).n, f, alts(key(buyOf(f).n)));
  put('suco de laranja', BASE['b:laranja-pera-suco']); put('clara', BASE['b:clara-de-ovo-cozida']); put('refrigerante', BASE['b:refrigerante-comum']); put('refri', BASE['b:refrigerante-comum']); put('cerveja', BASE['b:cerveja-comum']); put('cafezinho', BASE['b:cafe-coado-sem-acucar']); put('batata frita', BASE['b:batata-inglesa-frita']); put('ovo inteiro', D.get('ovo').f, D.get('ovo').alt);
  // "peixe frito" acha o "Peixe refogado ou frito"; "peixe", o mais comum do grupo
  for (const f of all) { const m = /^(.+) (\S+) ou (\S+)$/.exec(f.ibge ? f.n : ''); if (m) { put(m[1] + ' ' + m[2], f); put(m[1] + ' ' + m[3], f); if (/^assad/.test(m[3]) && f.gr !== 'Frango') put(m[1] + ' ' + m[3].replace('assad', 'grelhad'), f); } }
  for (const [n, L] of Object.entries(RFAM)) if (!nomesVis.has(norm(n).replace(/ caseir[oa]$/, ''))) put(n.replace(/ caseir[oa]$/, ''), food(L[0]), L.slice(1).map(food)); // só "batata recheada": a mais comum
  for (const [g, id] of Object.entries(GMAIN)) put(g, food(id), famMembers(food(id)).slice(1, 14));
  D.set('bife', {f: null, w: 'bife', alt: base.filter(f => unKey((medOf(f).p || [''])[0]) === 'bife')});
  // preparações das tabelas TACO e IBGE e lanches: só pelo nome inteiro. "Arroz com feijão" são dois alimentos
  for (const f of all) if (!isGeneric(f) && !/ com | cr[ua]a?$/.test(normW(f.n).replace(/^cafe com leite$/, ''))) put(f.n, f);
  const heads = {}; for (const f of all) if (!/\bcr[ua]a?$/.test(normW(f.n))) (heads[stem(normW(f.n).split(' ')[0])] ||= []).push(f);
  for (const L of Object.values(heads)) L.sort((a, b) => a.n.length - b.n.length);
  return {D, keys: [...D.keys()], max: Math.min(8, Math.max(...[...D.keys()].map(k => k.split(' ').length))), heads, all};
}
const MD_STOP = new Set([...SAY_STOP, ...'comi comemos comendo bebi tomei tomar beber almocei jantei lanchei fiz coloquei pus depois antes acompanhado junto prato refeicao cheia cheio rasa raso cheias rasas boa bom belo so apenas cerca aproximadamente uns umas quase meio meia ao comer estava era eram teve deu gostoso gostosa delicioso mesmo'.split(' ')]);
const MD_COOK = /^(cozid|assad|grelhad|refogad|frit|mexid|cru|crua|quente|gelad|fri[oa]$|pic[ad]|ralad|desfiad|temperad|puro|pura|fresc|natural|tostad|amassad|fatiad|caseir)/;
const MD_ADD = /^(coloca|colocar|poe|por|bota|adiciona|adicionar|acrescenta|inclui|era|eram)$/;
const MD_ZERO = /^(agua com gas|agua|sal|gelo|adocante|pimenta do reino|pimenta|vinagre|canela|alho|limao|oregano)\b/;
// número no começo da lista de palavras: {n, len} ("2", "1/2", "meia", "cento e cinquenta", "meia duzia")
function numAt(w) {
  const m = /^(\d+)\/(\d+)$/.exec(w[0]); if (m && +m[2]) return {n: m[1] / m[2], len: 1};
  let n, len = 1;
  if (/^\d+(\.\d+)?$/.test(w[0])) n = +w[0];
  else if (/^mei[oa]$/.test(w[0])) n = 0.5;
  else if (NUMS[w[0]]) { n = NUMS[w[0]]; let last = n; while (w[len] === 'e' && NUMS[w[len + 1]] && last >= 20 && NUMS[w[len + 1]] < (last >= 100 ? 100 : 10)) { last = NUMS[w[len + 1]]; n += last; len += 2; } }
  else return null;
  if (w[len] === 'e' && /^mei[oa]$/.test(w[len + 1] || '')) { n += 0.5; len += 2; }
  if (/^duzias?$/.test(w[len] || '')) { n *= 12; len++; }
  return {n, len};
}
// texto → {items: [{f, q, alt, del}], unk: ['...'], zero: ['...']}. q null = não disse quanto
function parseMeal(text, X) {
  const {D, keys, max, heads, all} = X, out = [], unk = [], zero = [];
  const raw = Object.fromEntries(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).map(w => [norm(w), w]));
  const txt = norm(text).replace(/½/g, ' 1/2 ').replace(/¼/g, ' 1/4 ').replace(/(\d)[.,](\d)/g, '$1_$2').replace(/(\d)([a-z])/g, '$1 $2').replace(/\b(no|na|de|do|meu|minha) (cafe da manha|almoco|jantar|janta|lanche( da (manha|tarde))?|ceia)\b/g, ' ');
  for (const sent of txt.split(/[.;!?\n]+/)) {
    const T = [];
    for (const [ci, cl] of sent.split(',').entries()) {
      if (ci) T.push({t: 'sep'});
      let w = cl.replace(/_/g, '.').replace(/[^a-z0-9./% ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
      const foodAt = (w, lim = max) => {
        for (let n = Math.min(lim, w.length); n > 0; n--) {
          const p = w.slice(0, n).map(stem).join(' '); let k = D.has(p) ? p : null;
          if (!k && p.length >= 3 && w[0].length > 2 && !MD_STOP.has(w[0]) && !MD_COOK.test(p)) { X.som ||= new Map([...keys].reverse().map(x => [x.split(' ').map(fon).join(' '), x])); k = X.som.get(p.split(' ').map(fon).join(' ')); } // "xuxu", "kejo"
          if (!k && p.length >= 6 && w[0].length > 2 && !MD_STOP.has(w[0]) && !MD_COOK.test(p)) k = keys.find(x => x.length >= 6 && Math.abs(x.length - p.length) < 2 && x.split(' ').length === n && lev1(x, p));
          if (k) return {t: 'food', ...D.get(k), len: n};
        }
        return null;
      };
      while (w.length) {
        const rest = w.join(' '), last = T[T.length - 1]; let m;
        const eat = (x, n) => { T.push(x); w = w.slice(n); };
        if ((m = /^(tira|tirar|tire|remove|remover|apaga|apagar|troca|trocar|troque|sem|nem|nao (comi|tomei|bebi|teve|tinha|quis|foi))\b/.exec(rest))) { eat({t: 'no', del: /^(tir|rem|apag|troc)/.test(m[0])}, m[0].split(' ').length); continue; }
        if ((m = /^(um |uma )?(pouco|pouca|pouquinho|pouquinha|bocado|tiquinho)( de)?\b/.exec(rest))) { eat({t: 'qty', n: null, de: true}, m[0].split(' ').length); continue; }
        const N = numAt(w);
        let v = N ? w.slice(N.len) : w, ug = null;
        const longF = foodAt(v), un = !(longF && longF.len > 1) && MD_UN.find(([rx]) => rx.test(v.join(' ')));
        const bif = un && un[1] === 'bife' && !(v[1] === 'de' && foodAt(v.slice(2))); // só "bife": qual carne, a pessoa escolhe
        if (un && !bif && (N || un[1].length > 2)) { // "150 g", "3 colheres de sopa", "filé de frango"
          const um = un[0].exec(v.join(' ')), plural = /s$/.test(um[0].split(' ')[0]); v = v.slice(um[0].split(' ').length); ug = un[1];
          let n = N ? N.n : plural ? null : 1; if (N && v[0] === 'e' && /^mei[oa]$/.test(v[1] || '')) { n += 0.5; v = v.slice(2); }
          let z = null; while (v[0] && /^(pequen|medi[oa]|grand|jumbo|chei|ras[oa]|bem$|gord)/.test(v[0])) { z = v[0][0] === 'p' ? 0 : v[0][0] === 'm' ? 1 : /^gran/.test(v[0]) ? 2 : v[0] === 'jumbo' ? 4 : z; v = v.slice(1); }
          const de = /^(de|do|da|dos|das)$/.test(v[0] || ''); T.push({t: 'qty', n, un: ug, z, de}); w = de ? v.slice(1) : v; continue;
        }
        if (N) {
          if (v[0] === 'ou' && numAt(v.slice(1))) { eat({t: 'qty', n: null}, N.len + 1 + numAt(v.slice(1)).len); continue; } // "2 ou 3": a pessoa decide
          eat({t: 'qty', n: N.n}, N.len); continue;
        }
        if ((m = /^(pequen|medi[oa]|grand|jumbo)/.exec(w[0]))) { eat({t: 'size', z: m[1][0] === 'p' ? 0 : m[1][0] === 'm' ? 1 : m[1][0] === 'j' ? 4 : 2}, 1); continue; }
        if (longF && !(longF.len === 1 && last && last.t === 'food' && MD_COOK.test(w[0]))) { eat(longF, longF.len); continue; }
        if ((m = MD_ZERO.exec(rest))) { eat({t: 'zero', w: m[0]}, m[0].split(' ').length); continue; }
        const s0 = stem(w[0]).replace(/[ao]$/, '');
        if (last && last.t === 'food' && s0.length > 3 && !MD_STOP.has(w[0])) { // "frango assado", "queijo prato": a variação que tem essa palavra
          const hd = stem(normW(last.said || (last.f ? last.f.n : last.w)).split(' ')[0]), hw = w0 => (' ' + normW(w0) + ' '), said = last.words || [hd];
          const c = last.f && normW(last.f.n).includes(s0) ? last.f : all.filter(f => said.every(x => hw(f.n).includes(' ' + x)) && hw(f.n).includes(' ' + s0)).sort((a, b) => isGeneric(b) - isGeneric(a) || a.n.length - b.n.length)[0];
          if (c) { last.f = c; w = w.slice(1); continue; }
        }
        if (MD_COOK.test(w[0])) { w = w.slice(1); continue; }
        if (w[0] === 'e' || w[0] === 'com' || w[0] === 'mais' || w[0] === 'mas' || w[0] === 'por' || MD_ADD.test(w[0])) T.push({t: 'sep', cut: !/^(e|com)$/.test(w[0])});
        else if (!MD_STOP.has(w[0]) && w[0].length > 1 && !/^\d/.test(w[0])) {
          const H = heads[stem(w[0])]; // "lasanha": existe na base, mas só com sobrenome. A pessoa escolhe qual
          if (H && w[0].length > 3 && !(last && last.t === 'unk')) T.push({t: 'food', f: null, alt: H.slice(0, 14), w: w[0]});
          else if (last && last.t === 'unk') last.w += ' ' + w[0]; else T.push({t: 'unk', w: w[0]});
        }
        w = w.slice(1);
      }
    }
    // quem é dono de cada quantidade: "2 ovos" (antes) ou "arroz 150 g" (depois)
    const isF = x => x && /food|unk|zero/.test(x.t);
    T.forEach((x, i) => {
      if (x.t === 'size') { const p = T[i - 1]; if (isF(p)) { p.z = x.z; } else if (isF(T[i + 1])) T[i + 1].z = x.z; return; }
      if (x.t !== 'qty') return;
      let nx = i + 1; while (T[nx] && T[nx].t === 'size') nx++;
      let e = i; while (T[e + 1] && T[e + 1].t !== 'sep' && T[e + 1].t !== 'no') e++;
      const prev = isF(T[i - 1]) && !T[i - 1].qy ? T[i - 1] : null, next = isF(T[nx]) ? T[nx] : null;
      const to = next && (x.de || !prev || T[e].t !== 'qty') ? next : prev || (T[i - 1] && T[i - 1].t === 'sep' && isF(T[i - 2]) && !T[i - 2].qy && !next ? T[i - 2] : null);
      if (to) to.qy = x;
    });
    T.forEach((x, i) => {
      if (!isF(x)) return;
      let j = i - 1; while (j >= 0 && /size|qty/.test(T[j].t)) j--;
      let no = T[j] && T[j].t === 'no' ? T[j] : null;
      if (!no && !x.qy && T[j] && T[j].t === 'sep' && !T[j].cut) { const b = T.slice(0, j).reverse().find(y => isF(y) || y.cut); if (b && b.no && b.no.del) no = b.no; } // "tira o pão e a manteiga"
      x.no = no;
      if (no && !no.del) return;
      if (x.t === 'unk') { if (!no) unk.push(x.w.split(' ').map(w => raw[w] || w).join(' ')); return; }
      if (x.t === 'zero') { zero.push(x.w.split(' ').map(w => raw[w] || w).join(' ')); return; }
      const said = x.qy || (x.z != null ? {n: 1} : null);
      out.push({f: x.f ? x.f.id : null, said: said && {n: said.n, un: said.un, z: x.z ?? said.z}, alt: (x.alt || []).map(f => f.id), w: x.w ? raw[x.w] || x.w : '', del: !!no});
    });
  }
  return {items: out, unk, zero};
}
// quantidade do item e se ele é um dos previstos no plano da refeição
function mdResolve(x) {
  const {mid, date} = mdDraft, f = x.f && food(x.f), day = getDay(date);
  x.pl = null; x.fromPlan = false; if (!x.hand) { x.q = x.q0 ?? null; x.un = x.ant = null; }
  if (!f || mdDraft.plan) return x; // montando o plano, não há previsto para casar
  const used = new Set([...(day.meals[mid] || []).map(e => e.pl), ...mdDraft.items.filter(y => y !== x && y.pl).map(y => y.pl)]);
  let best = null;
  for (const it of S.plan.meals[mid] || []) {
    if (used.has(it.id) || !it.opts[0] || skipped(day, mid, it)) continue;
    const oi = planOi(date, it), k = it.opts.findIndex(o => o.f === f.id), same = food(it.opts[oi].f) && buyOf(food(it.opts[oi].f)).k === buyOf(f).k;
    const sc = it.opts[oi].f === f.id ? 3 : same ? 2 : k >= 0 ? 1 : 0;
    if (sc && (!best || sc > best.sc)) best = {sc, it, oi: sc === 3 ? oi : k >= 0 ? k : -1, q: sc >= 2 ? planQ(date, it) : it.opts[k].q};
  }
  if (best) { x.pl = best.it.id; x.oi = best.oi; }
  if (x.hand) return x;
  if (x.said) { const u = x.said.n > 0 ? unitG(f, x.said.un, x.said.z) : null; x.q = u ? mdRound(u * x.said.n) : null; const v = u && unitsOf(f).find(v => Math.abs(v.g - u) <= 0.01 * u); x.un = x.said.un === 'g' || x.said.un === 'kg' ? 'g' : v ? v.one : null; }
  else if (x.q == null && best) { x.q = best.q; x.fromPlan = true; }
  return x;
}
function mdOpen(mid, date, items = [], r = {}) {
  mdDraft = {mid, date, items: [], unk: r.unk || [], zero: r.zero || []}; mdDict = null;
  mdMerge({items, unk: [], zero: []}); mdCheckSheet();
}
// os marcados na busca caem na mesma conferência, já com uma quantidade: a do plano ou uma porção
function mdPick(c, mid, date, plan) {
  const prev = c.opts.prev || [], usual = f => (unOf(f) || {}).g || f.u || (unitsOf(f)[0] || {}).g || 100;
  mdDraft = {mid, date, items: [], unk: [], zero: [], pick: c, plan}; mdDict = null;
  for (const id of c.sel) {
    const old = prev.find(x => x.f === id), f = food(id); if (old) { mdDraft.items.push(old); continue; } if (!f) continue;
    const fm = famOf(f), y = {f: id, said: null, q0: null, alt: fm && !f.ing ? [id, ...famMembers(f).map(x => x.id).filter(x => x !== id && !food(x).ing)].slice(0, 14) : [], w: ''};
    mdDraft.items.push(y); mdResolve(y); if (y.q == null) { y.q0 = usual(f); mdResolve(y); }
  }
  mdCheckSheet();
}
// "Você gostaria de criar uma receita com isso?" (Gian 01/01): os itens viram uma receita da pessoa, com o nome que ela buscou
const recShort = f => f.n.replace(/\s*[,(].*$/, '').replace(/\s+(cozid|assad|grelhad|refogad|frit|mexid|cru|crua)[a-z]*\b.*$/i, '');
function mdRecName(D) {
  const q = (D.pick && D.pick.joinQ) || '', W = qWords(norm(q)).filter(w => !Q_STOP.test(w)).map(stem), F = D.items.map(x => food(x.f));
  if (W.length > 1 && F.every(f => W.some(w => qKey(f).includes(' ' + w) || qWords(normW(f.n)).some(n => lev1(n, w)))) && W.every(w => F.some(f => qKey(f).includes(' ' + w)))) { const n = q.toLowerCase().replace(/[\p{L}\d%]+/gu, w => accOf(w, F.map(f => f.n)).toLowerCase()); return (n[0].toUpperCase() + n.slice(1)).slice(0, 50); }
  const N = F.slice(0, 3).map(recShort).map((n, i) => i ? n[0].toLowerCase() + n.slice(1) : n); return (N.length > 2 ? `${N[0]}, ${N[1]} e ${N[2]}` : N.join(' com ')).slice(0, 50);
}
function mdRec() {
  const D = mdDraft, ing = []; if (D.items.some(x => !x.f || !(x.q > 0))) { toast('Falta a quantidade de um item'); return; }
  for (const x of D.items) for (const [f, g] of partsOf(food(x.f), x.q)) { const y = ing.find(z => z[0] === f.id); if (y) y[1] += g; else ing.push([f.id, g]); }
  const onPick = (fid, q) => {
    if (D.plan) return D.plan([{f: fid, q}]);
    const was = JSON.stringify(S.days[D.date] || null), P = D.items.filter(x => x.pl).sort((a, b) => food(b.f).k * b.q - food(a.f).k * a.q);
    // o que estava previsto e entrou na receita não fica esperando: um vira a receita, os outros saem de hoje
    editDay(D.date, d => { (d.meals[D.mid] ||= []).push(makeEntry(fid, q, P[0] ? {pl: P[0].pl, oi: -1, rcp: 1} : {})); for (const x of P.slice(1)) (d.adj ||= {})[x.pl] = 0; });
    compMemo = {}; mdDraft = null; closeSheet(); render();
    toast(`${food(fid).n} está nas suas receitas`, () => { S.days[D.date] = {...(JSON.parse(was) || blankDay()), u: now()}; compMemo = {}; save(); render(); });
  };
  rc = {mode: 'pick', ctx: {onPick, confirmLabel: 'Guardar e adicionar', mdBack: D}, isNew: 1, n: mdRecName(D), rb: '', y: 1, un: 'porção', h: '', x: [], ing, open: true};
  rc.q = r1(recSum(rc)); recSheet();
}
function mdMerge(r, fix) {
  const D = mdDraft;
  for (const x of r.items) {
    const i = fix || x.del ? D.items.findIndex(y => y.f && y.f === x.f || (y.f && x.f && buyOf(food(y.f)).k === buyOf(food(x.f)).k) || (!y.f && y.w && x.w && stem(norm(y.w)) === stem(norm(x.w)))) : -1;
    if (x.del) { if (i >= 0) D.items.splice(i, 1); continue; }
    if (i >= 0) { if (x.said || x.q != null) Object.assign(D.items[i], {f: x.f, said: x.said, q0: x.q, hand: false}); mdResolve(D.items[i]); continue; }
    const y = {f: x.f, said: x.said || null, q0: x.q ?? null, alt: x.alt || [], w: x.w || ''}; D.items.push(y); mdResolve(y);
  }
  D.unk.push(...r.unk); for (const z of r.zero) if (!D.zero.includes(z)) D.zero.push(z);
}
function mdSaySheet(mid, date) {
  mdDraft = {mid, date, items: [], unk: [], zero: []}; mdDict = null; sheetCtx = null;
  openSheet(`<h2>O que você comeu?</h2>
    <div class="small muted" style="margin-bottom:8px">Fale pelo microfone do teclado, ou escreva.</div>
    <textarea class="input" id="md-txt" rows="4" placeholder="2 ovos, uma banana grande e 3 colheres de sopa de aveia"></textarea>
    <button class="btn primary wide" data-action="md-read" style="margin-top:10px">Conferir</button>`);
  $('#md-txt').focus();
}
// a medida em que cada linha da conferência está contada: a tocada ou dita (x.un), senão a lembrada do alimento
const mdUn = x => { const f = food(x.f); return !x.un ? unOf(f) : unitsOf(f).find(u => u.one === x.un) || null; };
// os atalhos "1 fatia, 2 fatias": duas medidas, de tipos diferentes, com a que está em uso sempre entre elas. Ficam na
// tela depois do toque (Gian 29/12: "continuarem ali"); tocar de novo no que está marcado volta ao que era antes
function mdShort(x) {
  const us = unitsOf(food(x.f)), c = mdUn(x), L = [];
  for (const k of new Set(us.map(u => u.k))) { const g = us.filter(u => u.k === k); L.push(c && c.k === k ? c : g.find(u => !u.sz) || g.find(u => u.sz === 'médi') || g[0]); }
  const S2 = L.slice(0, 2); if (c && !S2.includes(c)) S2[S2.length - 1] = c;
  return S2;
}
function mdSet(x, n, one) {
  const f = food(x.f), u = unitsOf(f).find(v => v.one === one), c = mdUn(x); if (!u) return;
  if (x.ant && c && c.one === one && Math.abs(x.q - n * u.g) < 0.06 * u.g) { const a = x.ant; unSet(f, a.qun); Object.assign(x, a.x, {ant: null}); return; }
  x.ant ||= {qun: (unOf(f) || {one: 'g'}).one, x: {q: x.q, un: x.un, hand: x.hand, fromPlan: x.fromPlan}};
  Object.assign(x, {q: r1(n * u.g), un: one, hand: true, fromPlan: false}); unSet(f, one);
}
function mdCheckSheet() {
  sheetCtx = null;
  const D = mdDraft, need = D.items.filter(x => !x.f || !(x.q > 0)).length, tot = D.items.reduce((t, x) => x.f && x.q > 0 ? addM(t, macrosOf(food(x.f), x.q)) : t, ZERO);
  const row = (x, i) => {
    const f = x.f && food(x.f), ids = [...new Set([...(x.f ? [x.f] : []), ...x.alt])].filter(id => food(id));
    const un = f ? mdShort(x) : [], cu = f && mdUn(x);
    return `<div class="md-r ${f && x.q > 0 ? '' : 'need'}">${foodArt(f || {n: x.w || ''})}
      <select class="input md-alt" data-i="${i}" aria-label="Alimento">${f ? '' : `<option value="" selected>${esc(fotoCap(x.w || 'alimento'))}: qual?</option>`}${ids.map(id => `<option value="${esc(id)}" ${id === x.f ? 'selected' : ''}>${esc(food(id).n)}</option>`).join('')}<option value="?">Buscar outro…</option></select>
      <button class="x-btn" data-action="md-del" data-i="${i}" aria-label="Tirar ${esc(f ? f.n : x.w)}">×</button>
      ${f ? `<div class="md-q"><input class="input" inputmode="decimal" data-i="${i}" value="${unVal(f, x.q, cu)}" placeholder="?" aria-label="Quantidade de ${esc(f.n)}">${unSel(f, `data-i="${i}"`, cu)}<span class="md-m small muted">${mdNote(x)}</span></div>` : ''}
      ${un.length ? `<div class="unit-btns">${un.flatMap(u => [1, 2].map(n => { const on = !!cu && cu.one === u.one && Math.abs(x.q - n * u.g) < 0.06 * u.g; return `<button class="btn sm ${on ? 'on' : ''}" data-action="md-set" data-i="${i}" data-n="${n}" data-un="${esc(u.one)}" aria-pressed="${on}">${n} ${esc(n > 1 ? u.many : u.one)}</button>`; })).join('')}</div>` : ''}
      ${f && avoided(f.id) ? `<div class="small avoid-note">Está no que você não come${avoidPor(f.id)}.</div>` : f && algWarn(f) ? '<div class="small avoid-note">Verifique os alérgenos deste alimento.</div>' : ''}</div>`;
  };
  // já estava aberta: continua no mesmo lugar da rolagem (a foto só ganha altura quando carrega)
  const y = $('#md-tot') ? [$('#sheet').scrollTop, $('#sheet-body').scrollTop] : null;
  openSheet(`<h2>${D.pick ? 'Quanto de cada um?' : 'É isso mesmo?'}</h2>${D.foto ? `<img class="ft-img sm" src="${D.foto}" alt="A foto lida">` : ''}
    ${D.items.length ? D.items.map(row).join('') : '<div class="small muted" style="margin-bottom:8px">Nenhum alimento reconhecido ainda.</div>'}
    ${D.unk.map((x, i) => `<div class="dp-unk"><div>Não entendi: <b>${esc(x)}</b></div><div class="row wrap" style="gap:8px"><button class="btn sm" data-action="md-find" data-i="${i}">Procurar</button><button class="btn sm" data-action="md-unk-del" data-i="${i}">Ignorar</button></div></div>`).join('')}
    ${D.zero.length ? `<div class="small muted" style="margin-top:8px">Não entra na conta: ${esc(D.zero.join(', '))}</div>` : ''}
    <div class="md-tot" id="md-tot"></div>
    ${D.items.filter(x => x.f).length > 1 ? `<div class="md-rec"><div><b>Criar uma receita com isso?</b><span class="small muted">Ela fica guardada com os seus alimentos.</span></div><button class="btn soft" data-action="md-rec">Criar receita</button></div>` : ''}
    ${D.pick ? `<button class="linkish" data-action="md-back">+ Mais alimentos</button>` : `<div class="field" style="margin-top:12px"><label for="md-txt">Faltou algo ou tem erro? Fale de novo</label><textarea class="input" id="md-txt" rows="2" placeholder="Eram 3 ovos. Tira a banana."></textarea></div>
    <div class="row wrap" style="gap:16px"><button class="linkish" data-action="md-more">Corrigir a lista</button>${D.foto ? `<button class="linkish" data-action="ft-prato" data-meal="${esc(D.mid)}" data-add="1">Juntar outra foto</button>` : ''}</div>`}
    <button class="btn primary wide" id="md-ok" data-action="md-ok" style="margin-top:8px"></button>`);
  mdFoot();
  const B = $('#sheet-body'), im = B.querySelector('.ft-img'), stay = () => { if (y) { $('#sheet').scrollTop = y[0]; B.scrollTop = y[1]; } };
  stay(); if (y && im) im.addEventListener('load', stay, {once: true});
  B.querySelectorAll('.md-alt').forEach(s => s.addEventListener('change', () => {
    const i = +s.dataset.i, x = D.items[i];
    if (s.value === '?') return mdFind(x.w || (x.f ? food(x.f).n : ''), (fid, q) => { Object.assign(x, {f: fid, q, hand: true, un: null, ant: null}); mdResolve(x); });
    if (!s.value) return; x.f = s.value; x.un = x.ant = null; x.hand = x.hand && x.q > 0; mdResolve(x); mdCheckSheet();
  }));
  B.querySelectorAll('.md-q .un-sel').forEach(s => s.addEventListener('change', () => { const x = D.items[+s.dataset.i], f = food(x.f); if (s.value === '+') return medSheet(f, () => { x.un = null; mdCheckSheet(); }); x.un = s.value; x.ant = null; unSet(f, s.value); mdCheckSheet(); }));
  B.querySelectorAll('.md-q input').forEach(n => n.addEventListener('input', () => { const x = D.items[+n.dataset.i]; const u = mdUn(x); x.q = (num(n.value) || 0) * (u ? u.g : 1) || null; x.hand = true; x.ant = null; x.fromPlan = false; const r = n.closest('.md-r'); r.classList.toggle('need', !(x.q > 0)); r.querySelector('.md-m').innerHTML = mdNote(x); r.querySelectorAll('.unit-btns .btn').forEach(b => { const on = !!u && b.dataset.un === u.one && Math.abs(x.q - +b.dataset.n * u.g) < 0.06 * u.g; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); mdFoot(); }));
}
const mdNote = x => { const f = food(x.f); return x.q > 0 ? [mdUn(x) ? `${dec(r1(x.q))} g` : measure(f, x.q), x.fromPlan ? 'do plano' : ''].filter(Boolean).join(' · ') : 'quanto?'; };
function mdFoot() {
  const D = mdDraft, bad = D.items.filter(x => !x.f || !(x.q > 0)).length, t = D.items.reduce((t, x) => x.f && x.q > 0 ? addM(t, macrosOf(food(x.f), x.q)) : t, ZERO), b = $('#md-ok');
  $('#md-tot').innerHTML = t.k ? `<b>${fmt0(t.k)} kcal</b> · ${LM.p} ${fmt0(t.p)} · ${LM.c} ${fmt0(t.c)} · ${LM.g} ${fmt0(t.g)} g` : '';
  b.disabled = !D.items.length || bad > 0;
  b.textContent = bad ? `Falta completar ${bad} ${bad === 1 ? 'item' : 'itens'}` : D.pick ? (D.items.length === 1 ? 'Adicionar' : `Adicionar os ${D.items.length}`) : 'É isso, adicionar';
}
// busca normal do diário; escolher ou fechar volta para a conferência
function mdFind(q0, cb) {
  const D = mdDraft, back = () => { mdDraft = D; mdCheckSheet(); };
  pickFood('Buscar alimento', (fid, q) => { sheetCtx.onClose = null; cb(fid, q); back(); });
  sheetCtx.confirmLabel = 'Usar'; sheetCtx.onClose = back;
  $('#food-q').value = q0; $('#food-q').dispatchEvent(new Event('input'));
}
function mealAct(a, el) {
  const D = mdDraft, i = +el.dataset.i;
  switch (a) {
    case 'md-open': mdSaySheet(el.dataset.meal, cur.date); break;
    case 'md-read': case 'md-more': {
      const t = $('#md-txt').value.trim(); if (!t) { toast('Fale ou escreva alguma coisa'); break; }
      mdMerge(parseMeal(t, mdDict ||= mealDict(D.mid, D.date)), a === 'md-more'); mdCheckSheet(); break;
    }
    case 'md-rec': mdRec(); break;
    case 'md-back': { const c = D.pick; c.opts = {...c.opts, prev: D.items.filter(x => x.f)}; pickAgain(c, c.opts.prev.map(x => x.f)); break; }
    case 'md-del': D.items.splice(i, 1); D.items.forEach(mdResolve); mdCheckSheet(); break;
    case 'md-set': mdSet(D.items[i], +el.dataset.n, el.dataset.un); mdCheckSheet(); break;
    case 'md-unk-del': D.unk.splice(i, 1); mdCheckSheet(); break;
    case 'md-find': mdFind(D.unk[i], (fid, q) => { D.unk.splice(i, 1); const x = {f: fid, q, hand: true, alt: [], w: ''}; D.items.push(x); mdResolve(x); }); break;
    case 'md-ok': {
      if (!D.items.length || D.items.some(x => !x.f || !(x.q > 0))) break;
      if (D.plan) { mdDraft = null; D.plan(D.items); break; }
      const was = JSON.stringify(S.days[D.date] || null), n = D.items.length;
      editDay(D.date, d => { for (const x of D.items) (d.meals[D.mid] ||= []).push(makeEntry(x.f, x.q, x.pl ? {pl: x.pl, oi: x.oi} : {})); });
      mdDraft = null; closeSheet(); render();
      toast(n === 1 ? '1 alimento adicionado' : `${n} alimentos adicionados`, () => { S.days[D.date] = {...(JSON.parse(was) || blankDay()), u: now()}; save(); render(); }); break;
    }
  }
}
/* ---------- receitas nas telas (Gian 29 e 30/12) ----------
   Na busca, a receita entra como um alimento. Na folha dela, "Ingredientes" abre a lista: dá para mudar os gramas, trocar, tirar
   e pôr o que costuma levar também, e a conta se refaz só naquela refeição. O básico continua sendo o alimento solto. */
let recTap = false; // tocou na lista de ingredientes: a folha já abre com ela aberta
let rc = null; // {mode, n, rb, y, un, h, x, ing: [[id, g por porção]], q, open, mode: pick|entry|extra|item|idea|view, ...}
const recSum = o => o.ing.reduce((a, x) => a + x[1], 0) * o.y;
const recNow = () => food(recIdOf(rc));
function recOpen(o, f, q) {
  rc = {open: recTap, ...o, n: f.n, rb: f.rb || '', y: f.y, un: f.un, h: f.h, x: f.x || [], ing: f.ing.map(x => [...x]), q, id0: f.id, q0: q};
  recSheet();
}
// receita com variações: as opções, qual está escolhida e a troca de uma pela outra sem perder o que a pessoa mudou no resto
const famRec = c => { const b = c.rb && BASE[c.rb]; return b && b.v ? b : null; };
const curto = n => { const t = n.toLowerCase().replace(/\s*\(.*?\)/g, ''), m = /^(?:carne de (?!sol|soja))?(.+?) (?=(?:grelhad|cozid|assad|refogad|frit|desfiad|ensopad|moíd|cru|em pedaços|em conserva|sem |com ))/.exec(t); return m ? m[1] : t; };
const recNome = (b, x) => { const n = b.v.p.replace('*', curto(x.n)); return n[0].toUpperCase() + n.slice(1); };
function recOutro(c) { // o alimento que entrou pelo "Outro" no lugar do recheio
  const b = famRec(c); if (!b) return null;
  if (c.oth && c.ing.some(x => x[0] === c.oth)) return c.oth;
  const x = c.ing.find(([id]) => !b.ing.some(y => y[0] === id) && food(id) && c.n === recNome(b, food(id))); return x ? x[0] : null;
}
const recAuto = c => { const b = famRec(c), o = recOutro(c); return RFAM[b.v.f].some(id => BASE[id].n === c.n) || !!(o && c.n === recNome(b, food(o))); };
function recVar(id) {
  const c = rc, A = famRec(c), B = BASE[id], o = recOutro(c), open = c.open, auto = recAuto(c); if (!B || (A.id === id && !o)) return;
  recEdit(() => {
    const ing = [];
    for (const [k, g] of B.ing) { const a = A.ing.find(x => x[0] === k), m = c.ing.find(x => x[0] === k); if (!a || (m && Math.abs(m[1] - a[1]) < 0.06) || (!m && A.v.s.includes(k))) ing.push([k, g]); else if (m) ing.push([k, m[1]]); }
    for (const [k, g] of c.ing) if (k !== o && !A.ing.some(x => x[0] === k) && !ing.some(x => x[0] === k)) ing.push([k, g]);
    Object.assign(c, {ing, rb: id, y: B.y, un: B.un, h: B.h, x: B.x, oth: null}, auto ? {n: B.n} : {});
  }, open);
}
function recPoe(fid) { // "Outro": o recheio sai e entra este, no mesmo peso
  const c = rc, b = famRec(c), o = recOutro(c), auto = recAuto(c), open = c.open, x = food(fid); if (!b || !x) return;
  const same = RFAM[b.v.f].find(id => BASE[id].v.s.length === 1 && BASE[id].v.s[0] === fid); if (same) return recVar(same);
  recEdit(() => {
    const out = o ? [o] : b.v.s, i = c.ing.findIndex(y => out.includes(y[0])), g = c.ing.filter(y => out.includes(y[0])).reduce((a, y) => a + y[1], 0) || 50;
    c.ing = c.ing.filter(y => !out.includes(y[0])); const e = c.ing.find(y => y[0] === fid);
    if (e) e[1] += g; else c.ing.splice(i < 0 ? c.ing.length : i, 0, [fid, g]);
    c.oth = fid; if (auto) c.n = recNome(b, x);
  }, open);
}
// "taco de avestruz": não está nas opções, mas a pessoa escreveu a receita e o recheio, então a linha já vem montada
function recMount(t, all) {
  const W = t.split(/\s+/).filter(Boolean), kw = s => normW(s).split(' ').filter(w => !/^(de|da|do|com|e|a|ao|caseir[oa])$/.test(w));
  for (const [n, ids] of Object.entries(RFAM).sort((a, b) => b[0].length - a[0].length)) {
    const b = BASE[ids.find(id => recMeu(BASE[id])) || ids[0]], ks = kw(b.v.p.replace('*', '')), nome = ks.length ? ks : kw(n);
    if (!nome.every(k => W.some(w => stem(w) === stem(k)))) continue;
    const q = W.filter(w => !nome.some(k => stem(w) === stem(k)) && !/^(de|da|do|com|e|a|ao|no|na|caseir[oa])$/.test(w)).join(' '); if (q.length < 3) return null;
    const at = f => (' ' + normW(f.n)).indexOf(' ' + stem(normW(q).split(' ')[0])), l = foodFind(q, all).filter(f => !f.ing && at(f) >= 0);
    const pr = f => (/\bcr[ua]a?$/.test(normW(f.n)) ? 4 : 0) + (/empanad|sopa|molho|frit|suco|diet|light/.test(normW(f.n)) ? 2 : 0) + (f.id === GMAIN[famOf(f)] ? -1 : 0);
    const x = l.sort((a, b) => at(a) - at(b) || pr(a) - pr(b) || a.n.length - b.n.length)[0]; if (!x) return null;
    const i = b.ing.findIndex(y => b.v.s.includes(y[0])), g = b.ing.filter(y => b.v.s.includes(y[0])).reduce((a, y) => a + y[1], 0) || 50, ing = b.ing.filter(y => !b.v.s.includes(y[0]) && y[0] !== x.id);
    ing.splice(i < 0 ? ing.length : i, 0, [x.id, g]);
    return {...food(recId({n: recNome(b, x), rb: b.id, y: b.y, ing})), mk: 1};
  }
  return null;
}
function recVarHtml(c) {
  const b = famRec(c); if (!b || c.mode === 'idea') return '';
  const o = recOutro(c), has = o || b.v.s.every(k => c.ing.some(x => x[0] === k)), L = RFAM[b.v.f].map(id => BASE[id]).filter(f => f.id === b.id || recMeu(f)), cut = c.more || L.length <= 6 ? L.length : 5;
  const S = L.slice(0, cut); if (!S.includes(b)) S.push(b);
  return `<div class="rc-v" role="group" aria-label="${esc(b.v.w)}"><span class="small muted">${esc(b.v.w)}</span><div class="chips">${S.map(f => { const on = has && !o && f.id === b.id; return `<button class="chip ${on ? 'on' : ''}" data-action="rc-var" data-id="${f.id}" aria-pressed="${on}">${esc(f.v.l[0].toUpperCase() + f.v.l.slice(1))}</button>`; }).join('')}${S.length < L.length ? `<button class="chip" data-action="rc-var-more">Mais ${L.length - S.length}</button>` : ''}<button class="chip ${o ? 'on' : ''}" data-action="rc-var-o" aria-pressed="${!!o}">${o ? esc(food(o).n) : 'Outro'}</button></div></div>`;
}
const recN = f => f.id === 'b:ovo-inteiro-cozido' ? 'Ovo' : f.n; // na receita ele entra cru, o peso é que é igual
const recBtn = (f, sk) => f && f.ing ? `<button class="subs-t ${openSubs[sk + ':ing'] ? 'on' : ''}" data-action="toggle-subs" data-k="${sk}:ing" aria-expanded="${!!openSubs[sk + ':ing']}">Ingredientes <span class="caret">▾</span></button>` : '';
const recIngHtml = (f, q, sk, act) => !f || !f.ing || !openSubs[sk + ':ing'] ? '' : `<div class="subs" data-anim="subs:${sk}:ing"><button class="rc-l" ${act} data-rc="1">${partsOf(f, q).map(([x, g]) => `<span>${esc(recN(x))}<b>${fmtG(g)} g</b></span>`).join('')}<em>Mudar nesta refeição</em></button></div>`;
const fmtG = g => g >= 10 ? fmt0(g) : dec(r1(g));
// na busca vazia: favoritas à mão e todas as nossas num grupo só, fechado
function recListHtml(row) {
  if (sheetCtx.sub || sheetCtx.ref) return '';
  const fv = favs().map(food).filter(f => f.ing), all = recFold(Object.values(BASE).filter(f => f.ing)), open = famOpen['@rec'];
  return (fv.length ? `<li class="muted small" style="cursor:default">Receitas favoritas</li>${fv.map(f => row(f)).join('')}` : '')
    + `<li data-action="fam-toggle" data-fam="@rec" class="fam">${faImg('prato')}<span class="nm"><b>Receitas</b> <span class="muted small">${all.length} opções</span></span><span class="mac seta${open ? ' on' : ''}"></span></li>`
    + (open ? `<li data-action="rc-new" class="fam-v"><span class="nm"><b>+ Montar a minha</b></span></li>` + [...new Set(all.map(f => f.rgrp))].map(g => `<li class="muted small" style="cursor:default">${esc(g)}</li>${all.filter(f => f.rgrp === g).map(f => row(f)).join('')}`).join('') : '');
}
function recSheet() {
  const y = $('#rc-ing') ? [$('#sheet').scrollTop, $('#sheet-body').scrollTop] : null;
  const c = rc, f = c.ing.length ? recNow() : null, s = c.ing.length ? c.q / recSum(c) : 1, keep0 = c.mode === 'view' && (S.settings.fav || []).includes(c.id0), fav = !!f && (keep0 || (S.settings.fav || []).includes(f.id)), own = !!f && !recSame(c);
  const add = c.x.filter(([id]) => food(id) && !c.ing.some(x => x[0] === id) && !avoided(id));
  const w = c.mode === 'entry' ? {meal: c.meal, entry: c.id} : c.mode === 'item' ? {meal: c.meal, item: c.id} : c.mode === 'extra' ? {meal: c.meal, x: c.id} : null;
  sheetCtx = c.mode === 'pick' ? c.ctx : {rec: 1};
  const row = ([id, g], i) => { const x = food(id); return !x ? '' : `<div class="rc-r">${foodArt(x)}<span class="rc-n">${esc(recN(x))}${avoided(id) ? avoidTag(id) : ''}</span>
    <span class="rc-g"><input class="input" inputmode="decimal" data-i="${i}" value="${fmtG(g * s)}" aria-label="Gramas de ${esc(x.n)}"> g</span>
    <button class="x-btn rc-t" data-action="rc-swap" data-i="${i}" aria-label="Trocar ${esc(x.n)}">${icon('troca')}</button><button class="x-btn" data-action="rc-del" data-i="${i}" aria-label="Tirar ${esc(x.n)}">×</button></div>`; };
  const ok = {pick: (c.ctx || {}).confirmLabel || 'Adicionar', idea: 'Usar nesta refeição', view: 'Pronto'}[c.mode] || 'Salvar';
  openSheet(`<div class="rc-h"><h2>${esc(c.n || 'Minha receita')}</h2>${f && !(c.ctx && c.ctx.mdBack) ? `<button class="rc-fav ${fav ? 'on' : ''}" data-action="rc-fav" aria-pressed="${fav}" aria-label="${fav ? 'Tirar das favoritas' : 'Guardar nas favoritas'}">${icon('estrela')}</button>` : ''}</div>
    ${c.isNew || (own && fav) ? `<div class="field"><label for="rc-name">Nome da receita</label><input class="input" id="rc-name" maxlength="50" value="${esc(c.n)}" placeholder="Meu frango com legumes" autocomplete="off"></div>` : ''}
    ${recVarHtml(c)}
    ${w ? swapBtn(w) : ''}
    ${f && c.mode !== 'idea' ? qtyBox(f, c.q) : f ? '<div class="preview" id="rc-prev"></div>' : ''}
    <details class="rc-d" ${c.open ? 'open' : ''}><summary>Ingredientes <span class="muted">${c.ing.length}</span></summary><div id="rc-ing">
      ${c.ing.map(row).join('')}
      <div class="chips rc-x">${add.map(([id, g]) => `<button class="chip" data-action="rc-add" data-f="${esc(id)}" data-g="${g}">+ ${esc(food(id).n)}</button>`).join('')}<button class="chip" data-action="rc-add">+ Outro ingrediente</button></div>
    </div></details>
    ${c.h ? `<details class="rc-d" ${c.how ? 'open' : ''} data-how="1"><summary>Como fazer</summary><p>${esc(c.h)}</p></details>` : ''}
    ${f && algWarn(f) ? `<div class="small avoid-note">Verifique os alérgenos: o rótulo dos ingredientes pode variar.</div>` : ''}
    <div class="row rc-foot">${c.mode === 'pick' ? '<button class="btn" data-action="back-to-search">Voltar</button>' : c.mode === 'entry' || c.mode === 'extra' ? '<button class="btn danger" data-action="rc-out">Tirar</button>' : ''}<div class="spacer"></div><button class="btn primary" data-action="rc-ok" ${f ? '' : 'disabled'}>${esc(ok)}</button></div>`);
  if (y) { $('#sheet').scrollTop = y[0]; $('#sheet-body').scrollTop = y[1]; }
  const B = $('#sheet-body'), inputs = () => B.querySelectorAll('.rc-g input');
  B.querySelectorAll('.rc-d').forEach(d => d.addEventListener('toggle', () => { c[d.dataset.how ? 'how' : 'open'] = d.open; }));
  const nm = $('#rc-name'); if (nm) nm.addEventListener('change', () => { const was = recIdOf(c), n = nm.value.replace(/[<>~]/g, '').trim(); if (!n || !c.ing.length) { c.n = n; return; } c.n = n; if (!keep0) recFavMove(was, recIdOf(c)); });
  const prev = () => { const F = c.ing.length ? recNow() : null, p = $('#rc-prev'); if (F && p) { const m = macrosOf(F, c.q); p.innerHTML = `<div><b>${fmt0(m.k)}</b><span>kcal</span></div><div><b>${fmt1(m.p)}</b><span>proteína</span></div><div><b>${fmt1(m.c)}</b><span>carbo</span></div><div><b>${fmt1(m.g)}</b><span>gordura</span></div>`; } };
  if ($('#qty')) {
    const q = $('#qty');
    q.addEventListener('input', () => { const v = qtyG(); if (!(v > 0)) return; c.q = v; qtyPrev(f, macrosOf(f, v), v); inputs().forEach(i => { i.value = fmtG(c.ing[+i.dataset.i][1] * v / recSum(c)); }); });
    qtyUnits(f, false); qtyPrev(f, macrosOf(f, c.q), c.q);
  } else prev();
  // mudou os gramas de um ingrediente: os outros ficam como estão, e o peso e os macros da receita se refazem
  inputs().forEach(i => i.addEventListener('change', () => { const v = num(i.value); if (!(v > 0)) return recSheet(); recEdit(() => { c.ing[+i.dataset.i][1] = v / s; }); }));
}
// muda a composição mantendo os gramas dos outros ingredientes desta refeição
function recEdit(fn, open = true) { const c = rc, s = c.ing.length ? c.q / recSum(c) : 1; fn(s); c.open = open; c.q = r1(recSum(c) * s) || 0; recSheet(); }
function recFavMove(a, b) { const L = S.settings.fav || []; if (a === b || !L.includes(a)) return; S.settings.fav = L.map(x => x === a ? b : x); S.settings.u = now(); save(); }
// busca de um ingrediente: escolher já volta para a receita, sem perguntar gramas
function recFind(title, near, cb) {
  const R = rc, back = () => { rc = R; recSheet(); }, F = near && food(near);
  const like = (F ? window.BASE_FOODS.map(x => food('b:' + slug(x.n))).filter(x => x.id !== near && subNear(F, x) && !avoided(x.id) && !hardHere(x) && !(/\bcr[ua]/.test(norm(x.n)) && !/\bcr[ua]/.test(norm(F.n)))) : recentFoods().filter(x => !x.ing)).slice(0, 14);
  pickFood(title, fid => { sheetCtx.onClose = null; rc = R; cb(fid); }, {ing: like});
  sheetCtx.onClose = back;
}
/* ----- dá para fazer: receita com o que já está na refeição -----
   Só o que está por comer. As quantidades são as da refeição; o que a receita leva a mais aparece como "+", fora da conta. */
function recPend(date, m) {
  const day = getDay(date);
  return [...(S.plan.meals[m.id] || []).filter(it => it.opts[0] && food(it.opts[0].f) && !(day.meals[m.id] || []).some(e => e.pl === it.id) && !skipped(day, m.id, it)).map(it => ({it: it.id, f: food(it.opts[planOi(date, it)].f), q: planQ(date, it)})),
    ...((day.extra || {})[m.id] || []).filter(x => food(x.f)).map(x => ({x: x.id, f: food(x.f), q: x.q}))].filter(p => p.f && !p.f.ing && p.q > 0 && !avoided(p.f.id) && !outOf(p.f.id));
}
function recIdeas(date, m) {
  if (date < todayISO() || sugOff(date)) return [];
  const P = recPend(date, m), out = []; if (P.length < 2) return out;
  for (const r of Object.values(BASE)) {
    if (!r.m) continue;
    const got = []; for (const rx of r.m) { const p = P.find(p => !got.includes(p) && rx.test(normW(p.f.n).replace(/-/g, ' '))); if (!p) break; got.push(p); }
    if (got.length < r.m.length) continue;
    const keys = new Set([...r.ing, ...r.x].map(([id]) => buyOf(food(id)).k)); // o que mais está na refeição e a receita leva
    for (const p of P) if (!got.includes(p) && keys.has(buyOf(p.f).k)) got.push(p);
    out.push({r, got, k: got.reduce((a, p) => a + p.f.k * p.q, 0)});
  }
  return out.sort((a, b) => b.got.length - a.got.length || b.k - a.k).slice(0, 2);
}
function recIdeasHtml(date, m) {
  const L = recIdeas(date, m);
  return !L.length ? '' : `<div class="rc-i"><span class="small muted">Dá para fazer</span>${L.map(x => `<button class="linkish small" data-action="rc-idea" data-meal="${m.id}" data-r="${x.r.id}">${esc(x.r.n)}</button>`).join('')}</div>`;
}
function recIdeaOpen(date, m, rid) {
  const x = recIdeas(date, m).find(y => y.r.id === rid); if (!x) return;
  const {r, got} = x, by = {}; for (const p of got) by[p.f.id] = (by[p.f.id] || 0) + p.q;
  // proporção do que falta: pelo peso do que já está na refeição e também está na receita
  const has = new Set(got.map(p => buyOf(p.f).k)), base = r.ing.filter(([id]) => has.has(buyOf(food(id)).k)).reduce((a, i) => a + i[1], 0);
  const s = base ? Math.min(3, got.filter(p => r.ing.some(([id]) => buyOf(food(id)).k === buyOf(p.f).k)).reduce((a, p) => a + p.q, 0) / base) : 1;
  const ing = Object.entries(by), more = [...r.ing, ...r.x].filter(([id]) => !has.has(buyOf(food(id)).k) && !outOf(id)).map(([id, g]) => [id, r1(g * s)]);
  rc = {mode: 'idea', date, meal: m.id, got, n: r.n, rb: r.id, y: r.y, un: r.un, h: r.h, x: more, ing, open: true, how: true};
  rc.q = r1(recSum(rc)); recSheet();
}
// junta os itens por comer numa linha só; Desfazer separa de novo
function recJoin(c) {
  const f = recNow(), before = JSON.stringify(getDay(c.date));
  editDay(c.date, d => {
    const reps = [], L = ((d.extra ||= {})[c.meal] ||= []);
    for (const p of c.got) {
      if (p.it) { reps.push({it: p.it, a: (d.adj || {})[p.it] ?? null}); (d.adj ||= {})[p.it] = 0; }
      else { const i = L.findIndex(y => y.id === p.x); if (i >= 0) reps.push({x: L.splice(i, 1)[0]}); }
    }
    L.push({id: uid(), f: f.id, q: c.q, own: 1, reps});
  });
  compMemo = {}; closeSheet(); render();
  toast(`${f.n} nesta refeição`, () => { S.days[c.date] = JSON.parse(before); S.days[c.date].u = now(); compMemo = {}; save(); render(); });
}
function recSplit(d, meal, x) {
  for (const r of x.reps) {
    if (r.x) ((d.extra ||= {})[meal] ||= []).push(r.x);
    else if (d.adj && d.adj[r.it] === 0) { if (r.a == null) delete d.adj[r.it]; else d.adj[r.it] = r.a; }
  }
}
function recSave() {
  const c = rc, f = recNow(), {date, meal, id} = c, q = c.q; if (!f || !(q > 0)) return;
  if (c.mode === 'pick') { sheetCtx = c.ctx; sheetCtx.onPick(f.id, q); return; }
  if (c.mode === 'idea') return recJoin(c);
  if (c.mode === 'view' || (f.id === c.id0 && Math.abs(q - c.q0) < 0.05)) { closeSheet(); render(); return; }
  if (c.mode === 'item' && f.id !== c.id0) return swapAny(date, meal, {item: id}, f.id, q);
  editDay(date, d => {
    if (c.mode === 'entry') { const e = (d.meals[meal] || []).find(y => y.id === id); if (e) Object.assign(e, {f: f.id, n: f.n, k: f.k, p: f.p, c: f.c, g: f.g, q}, f.id !== c.id0 && e.pl ? {oi: -1} : {}); }
    else if (c.mode === 'extra') { const e = ((d.extra || {})[meal] || []).find(y => y.id === id); if (e) Object.assign(e, {f: f.id, q}); }
    else { const it = findPlanItem(meal, id), oi = planOi(date, it); (d.adj ||= {})[id] = q; (d.adjU ||= {})[id] = q; if (oi) (d.adjO ||= {})[id] = oi; }
  });
  compMemo = {}; closeSheet(); render();
}
function recAct(a, el) {
  const c = rc, i = +el.dataset.i;
  switch (a) {
    case 'rc-idea': recIdeaOpen(cur.date, S.settings.meals.find(m => m.id === el.dataset.meal), el.dataset.r); break;
    case 'rc-new': rc = {mode: sheetCtx && sheetCtx.onPick ? 'pick' : 'view', ctx: sheetCtx, isNew: 1, n: '', rb: '', y: 1, un: 'porção', h: '', x: [], ing: [], q: 0, open: true}; recSheet(); break;
    case 'rc-del': recEdit(() => c.ing.splice(i, 1)); break;
    case 'rc-var': recVar(el.dataset.id); break;
    case 'rc-var-more': c.more = 1; recSheet(); break;
    case 'rc-var-o': { const b = famRec(c); recFind(b.v.p.replace('*', '…').replace(/^…/, '… '), recOutro(c) || b.v.s[0], fid => recPoe(fid)); break; }
    case 'rc-swap': { const [id] = c.ing[i], b = famRec(c), main = b && (recOutro(c) || (b.v.s.length === 1 && b.v.s[0])) === id; recFind(`Trocar ${food(id).n.toLowerCase()}`, id, fid => main ? recPoe(fid) : recEdit(() => { const j = c.ing.findIndex((x, k) => k !== i && x[0] === fid); if (j >= 0) { c.ing[j][1] += c.ing[i][1]; c.ing.splice(i, 1); } else c.ing[i][0] = fid; })); break; }
    case 'rc-add': {
      const put = (fid, g) => recEdit(s => { const x = c.ing.find(x => x[0] === fid); if (x) x[1] += g; else c.ing.push([fid, g / (c.mode === 'idea' ? s : 1)]); });
      if (el.dataset.f) put(el.dataset.f, +el.dataset.g); else recFind('Pôr na receita', null, fid => { const x = food(fid); put(fid, Math.min(100, (unitsOf(x)[0] || {}).g || x.u || 50) / (c.ing.length ? c.q / recSum(c) : 1)); });
      break;
    }
    case 'rc-fav': {
      const L = S.settings.fav || [], id = c.mode === 'view' && L.includes(c.id0) ? c.id0 : recNow().id, on = L.includes(id);
      if (c.isNew && !c.n) { $('#rc-name').focus(); toast('Dê um nome para guardar'); break; }
      S.settings.fav = on ? L.filter(x => x !== id) : [id, ...L]; S.settings.u = now(); save(); recSheet();
      toast(on ? 'Tirada das favoritas' : 'Guardada nas favoritas'); break;
    }
    case 'rc-out': closeSheet(); recOut(c); break;
    case 'rc-ok': {
      const nm = $('#rc-name'), was = c.ing.length ? recIdOf(c) : ''; if (nm) c.n = nm.value.replace(/[<>~]/g, '').trim() || (c.isNew ? '' : c.n);
      if (!c.ing.length) break;
      if (c.isNew && !c.n) { if (c.ctx && c.ctx.mdBack) { nm.focus(); toast('Dê um nome para guardar'); break; } c.n = 'Minha receita'; }
      else if (c.isNew) { const id = recNow().id, L = S.settings.fav || []; if (!L.includes(id) && !L.includes(was)) { S.settings.fav = [id, ...L]; S.settings.u = now(); save(); } } // receita com nome fica guardada
      if (c.mode === 'view' && !c.isNew) recFavMove(c.id0, recNow().id); else if (was) recFavMove(was, recNow().id);
      const q = $('#qty'); if (q) c.q = qtyG() || c.q; recSave(); break;
    }
    case 'rc-apaga': {
      const id = el.dataset.id, L = [...(S.settings.fav || [])]; S.settings.fav = L.filter(x => x !== id); S.settings.u = now(); save(); render();
      toast('Receita apagada', () => { S.settings.fav = L; S.settings.u = now(); save(); render(); }); break;
    }
    case 'rc-cook': if (!premium()) { premSheet('lista'); break; } dpView = 'cozinha'; window.scrollTo(0, 0); render(); break;
    case 'rc-cook-n': cookN = Math.min(14, Math.max(1, cookN + +el.dataset.n)); render(); break;
  }
}
function recOut(c) {
  const before = JSON.stringify(getDay(c.date));
  editDay(c.date, d => { const B = c.mode === 'extra' ? d.extra : d.meals; B[c.meal] = (B[c.meal] || []).filter(x => x.id !== c.id); });
  compMemo = {}; render();
  toast(`${c.n} tirado`, () => { S.days[c.date] = JSON.parse(before); S.days[c.date].u = now(); compMemo = {}; save(); render(); });
}
/* ----- quanto cozinhar (Gian 29/12): "quantos quilos eu coloco ali para cozinhar pela semana?" -----
   A mesma conta da lista de compras, por preparo: quanto separar cru, quanto rende pronto e em quantas porções. */
let cookN = 7;
const COOK_RX = /\b(cozid|assad|grelhad|refogad|frit|mexid|desfiad)[oa]s?\b/;
function cookList(sh) {
  const by = {}, ds = shopDates(sh);
  shopEach(sh, (f, q, d) => { if (!f || !(q > 0) || !(f.ing || COOK_RX.test(norm(f.n)))) return; const r = by[f.id] ||= {f, q: 0, L: [], parts: []}; r.q += q; r.L.push([f, q, d]); r.parts.push(q); });
  return Object.values(by).map(r => ({...r, buy: buySum(r.L, ds)})).sort((a, b) => !!b.f.ing - !!a.f.ing || b.q - a.q);
}
function renderCook() {
  const sh = {from: todayISO(), n: cookN, picks: {}, force: {}, got: {}}, L = cookList(sh);
  const how = x => { const p = PSP.f[x.f]; return p && p[2] && p[2] !== 1 && /^(cr[uú]|flocão)/.test(p[3] || '') ? ', peso ' + p[3].replace(/^crua/, 'cru') : ''; };
  // na panela conta o peso e, no que se conta inteiro, quantos são; pacote e garrafa são da lista de compras
  const amt = x => { const M = medOf(food(x.f)); return M.ov || (M.u && !(PSP.f[x.f] || [])[3]?.startsWith('maço')) ? buyTxt(x) : wTxt(x.g, M.l); };
  const row = r => {
    const a = Math.min(...r.parts), b = Math.max(...r.parts), n = r.parts.length;
    return `<div class="dp-r buy">${foodArt(r.f)}<div class="dp-t"><b>${esc(r.f.n)}</b>
      ${r.f.ing ? `<div class="rc-c">${r.buy.sort((x, y) => y.g - x.g).map(x => `<span>${esc(x.n)}<b>${amt(x)}</b></span>`).join('')}</div>` : `<div class="rc-sep">Separe <b>${amt(r.buy[0])}</b>${how(r.buy[0])}</div>`}
      <div class="small muted">Rende ${wTxt(r.q)}: ${n} ${n === 1 ? 'porção' : 'porções'} de ${fmt0(a)}${b - a >= 1 ? ` a ${fmt0(b)}` : ''} g</div></div></div>`;
  };
  view.innerHTML = `<button class="linkish dp-back" data-action="dp-home">‹ Despensa</button>
    <section class="card"><h2>Quanto cozinhar</h2><div class="rc-n7"><span>Para quantos dias?</span><div class="step"><button class="btn" data-action="rc-cook-n" data-n="-1" aria-label="Menos um dia">−</button><b>${cookN}</b><button class="btn" data-action="rc-cook-n" data-n="1" aria-label="Mais um dia">+</button></div></div>
      <div class="small muted">${shopSpan(sh)}, pelo seu plano.${cookN > 5 ? ' Comida pronta dura até 5 dias na geladeira, a 4 °C ou menos. Congele o que for comer depois.' : ''}</div></section>
    ${L.length ? `<section class="card">${L.map(row).join('')}</section>` : '<section class="card"><div class="small muted">Nada para cozinhar nesses dias.</div></section>'}`;
}
/* ----- foto da geladeira, do armário ou do prato (Gian 28/12) -----
   A foto vai para a função lerFoto (pasta funcao-foto/), que pede ao Claude Haiku só os NOMES. Nunca peso nem calorias.
   A pessoa confere na mesma tela de quem fala ou escreve. Só funciona com o acordo da foto (S.settings.foto), separado do
   consentimento geral: quem não concorda usa o resto do app. Mudou para onde a foto vai? Suba FOTO_V. */
const FOTO_URL = 'https://southamerica-east1-shape-app-60c03.cloudfunctions.net/lerFoto', FOTO_V = 1, FOTO_LADO = 1024;
const fotoOk = () => ((S.settings.foto || {}).v || 0) >= FOTO_V;
let foto = null; // {onde, mid, date, add, ctl, url, body}
function fotoSet(v) { S.settings.foto = v; S.settings.u = now(); save(); }
const fotoLine = () => fotoOk() ? `<div class="row" style="margin-top:8px"><div class="small muted">Leitura de alimentos por foto ligada em ${shortDateFull(S.settings.foto.at.slice(0, 10))}.</div><div class="spacer"></div><button class="btn sm" data-action="ft-off">Desligar</button></div>` : '';
function fotoConsentSheet() {
  sheetCtx = null;
  openSheet(`<h2>Antes da primeira foto</h2>
    <div class="consent">
      <p>O app lista os alimentos que aparecem. Você confere e diz as quantidades.</p>
      <p>Para isso, a foto sai do aparelho e é lida por inteligência artificial, o Claude, da empresa Anthropic, fora do Brasil. Ela vai sem o seu nome e sem o local onde foi tirada.</p>
      <p>O Shape Up não guarda a foto. A Anthropic não a usa para treinar a inteligência artificial e, em regra, apaga em até 30 dias.</p>
      <p>Evite fotografar pessoas, receitas médicas e documentos.</p>
      <p><a href="${PRIV_URL}" target="_blank" rel="noopener">Política de privacidade</a></p>
    </div>
    <label class="btn primary wide">Concordo e quero usar<input type="file" accept="image/*" id="ft-first" hidden></label>
    <button class="btn soft wide" data-action="close-sheet">Agora não</button>
    <div class="small muted">Dá para desligar em Ajustes › Dados.</div>`);
  const i = $('#ft-first');
  i.addEventListener('click', () => { if (!fotoOk()) fotoSet({at: new Date().toISOString(), v: FOTO_V, app: APP_V}); });
  i.addEventListener('change', () => fotoGo(i.files[0]));
}
function fotoPick() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.hidden = true;
  document.body.append(i); // o Safari só avisa a escolha se o campo estiver na página
  i.addEventListener('change', () => { const f = i.files[0]; i.remove(); fotoGo(f); });
  i.addEventListener('cancel', () => i.remove());
  i.click();
}
// reduz e grava de novo: a cópia que sai não leva local, data nem modelo do celular
async function fotoShrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = u; await im.decode();
    const k = Math.min(1, FOTO_LADO / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .85);
  } finally { URL.revokeObjectURL(u); }
}
async function fotoGo(file) {
  if (!file || !foto) return;
  const F = foto;
  try { F.url = await fotoShrink(file); } catch { toast('Esta foto não abriu. Tente outra.'); return; }
  if (foto === F) fotoRead(F);
}
async function fotoRead(F) {
  const ctl = F.ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
  sheetCtx = {onClose: () => { if (foto === F) foto = null; ctl.abort(); if (F.add) fotoBack(F); }};
  openSheet(`<h2>Lendo a foto</h2><img class="ft-img wait" src="${F.url}" alt="A foto escolhida"><div class="small muted" role="status">Leva alguns segundos.</div>
    <button class="btn soft wide" data-action="close-sheet" style="margin-top:12px">Cancelar</button>`);
  let r = null, msg = '';
  try { r = await fotoCall(F, ctl.signal); } catch (e) { msg = e.dito || (navigator.onLine === false ? 'Sem internet agora.' : 'Não deu para ler a foto agora.'); F.fim = e.fim; }
  clearTimeout(t);
  if (foto !== F) return; // cancelou
  sheetCtx = null;
  if (r && !r.itens.length) msg = 'Não vi nenhum alimento nesta foto.';
  if (msg) return fotoFail(F, msg, !!r);
  foto = null;
  if (F.onde === 'casa') {
    if (!F.add || !dpDraft) dpDraft = {items: [], unk: []};
    dpDraft.foto = F.url; dpMerge({items: fotoCasa(r.itens), unk: []}); dpCheckSheet();
  } else {
    const {items, zero} = fotoPrato(r.itens, mealDict(F.mid, F.date));
    if (!F.add || !mdDraft) { mdDraft = {mid: F.mid, date: F.date, items: [], unk: [], zero: []}; mdDict = null; }
    mdDraft.foto = F.url; mdMerge({items, unk: [], zero}, true); mdCheckSheet();
  }
  if (r.restam <= 3) toast(r.restam ? `${r.restam === 1 ? 'Resta 1 foto' : `Restam ${r.restam} fotos`} hoje` : 'Essa foi a última foto de hoje');
}
async function fotoCall(F, signal, again) {
  const tok = await fbToken(again);
  const res = await fetch(FOTO_URL, {method: 'POST', signal, headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + tok}, body: JSON.stringify({data: {foto: F.url.split(',')[1], onde: F.onde}})});
  if (res.status === 401 && !again) return fotoCall(F, signal, true);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.result) {
    const st = (j.error || {}).status, e = new Error('foto ' + res.status);
    if (/^(RESOURCE_EXHAUSTED|INVALID_ARGUMENT|UNAVAILABLE|UNAUTHENTICATED)$/.test(st || '') && / /.test(j.error.message)) e.dito = j.error.message;
    e.fim = st === 'RESOURCE_EXHAUSTED'; throw e;
  }
  return j.result;
}
const fotoBack = F => F.onde === 'casa' ? dpCheckSheet() : mdCheckSheet();
function fotoFail(F, msg, vazia) {
  const back = F.add ? 'ft-back' : 'ft-text';
  openSheet(`<h2>${esc(msg)}</h2>${F.fim ? '' : `<img class="ft-img" src="${F.url}" alt="A foto escolhida">`}
    ${F.fim ? '' : `<button class="btn primary wide" data-action="${vazia ? 'ft-new' : 'ft-again'}">${vazia ? 'Tentar outra foto' : 'Tentar de novo'}</button>`}
    <button class="btn soft wide" data-action="${back}">${F.add ? 'Voltar para a lista' : 'Falar ou escrever'}</button>`);
}
// "suco de laranja Tropicana" → suco de laranja. Se o começo do nome não é o alimento achado ("creme de leite" → leite), não vale
const fotoName = n => n.replace(/\s+/g, ' ').trim(), fotoCap = n => n[0].toUpperCase() + n.slice(1);
function fotoFoods(n, X) {
  const p = parseMeal(n.replace(/[-–/()]+/g, ' ').replace(/ sem .*$/i, ''), X), w0 = stem(norm(n).split(/[^a-z0-9]+/)[0]);
  if (!p.items.length && p.zero.length) return {zero: true};
  if (p.unk.some(u => stem(norm(u).split(' ')[0]) === w0)) return {items: []};
  return {items: / com | e /i.test(n) ? p.items : p.items.slice(0, 1)}; // "arroz com feijão" são dois; o resto é marca ou preparo
}
function fotoPrato(itens, X) {
  const out = [], zero = [];
  for (const it of itens) {
    const n = fotoName(it.n), r = fotoFoods(n, X); if (r.zero) { zero.push(n); continue; }
    const ou = it.ou.flatMap(o => (fotoFoods(fotoName(o), X).items || []).slice(0, 1)).flatMap(x => x.f ? [x.f] : x.alt.slice(0, 5));
    // sem quantidade, mesmo que o nome pareça medida ("bife grelhado"): quem diz quanto é a pessoa ou o plano
    if (r.items.some(x => x.f)) r.items.forEach((x, i) => out.push({f: x.f, q: null, alt: i ? x.alt : [...new Set([...ou, ...x.alt])], w: x.w}));
    else out.push({f: null, q: null, alt: [...new Set([...(r.items[0] ? r.items[0].alt : []), ...ou])], w: n});
  }
  return {items: out, zero};
}
function fotoCasa(itens) {
  const one = n0 => { // {id, …} da base ou {id: null, x, n} só com o nome
    const n = fotoName(n0), p = parseSay(n.replace(/[-–/()]+/g, ' ')), x = p.items[0];
    return p.items.length === 1 && !p.unk.length && !/ sem /i.test(n) ? {k: x.k, n: x.n, f: x.f, alt: x.alt} : {k: slug(n), n: fotoCap(n), f: null, alt: []};
  };
  const as = x => x.f ? food(x.f) : {id: null, x: x.k, n: x.n}, seen = new Set(), out = [];
  for (const it of itens) {
    const x = one(it.n); if (!x.k || seen.has(x.k)) continue; seen.add(x.k);
    const alt = [as(x), ...it.ou.map(o => as(one(o))), ...x.alt].filter((f, i, a) => a.findIndex(y => sayBuy(y).k === sayBuy(f).k) === i);
    out.push({k: x.k, n: x.n, f: x.f, s: 'tem', alt});
  }
  return out;
}
function fotoAct(a, el) {
  const F = foto;
  switch (a) {
    case 'ft-casa': case 'ft-prato':
      if (S.demo || !acct()) { toast('Entre na sua conta para usar a foto'); break; }
      foto = {onde: a.slice(3), mid: el.dataset.meal, date: a === 'ft-prato' && el.dataset.add ? mdDraft.date : cur.date, add: !!el.dataset.add};
      if (fotoOk()) fotoPick(); else fotoConsentSheet();
      break;
    case 'ft-new': fotoPick(); break;
    case 'ft-again': fotoRead(F); break;
    case 'ft-back': foto = null; fotoBack(F); break;
    case 'ft-text': foto = null; if (F.onde === 'casa') { dpDraft = {items: [], unk: []}; dpSaySheet(); } else mdSaySheet(F.mid, F.date); break;
    case 'ft-off': fotoSet(null); render(); toast('Leitura por foto desligada'); break;
  }
}
function despAct(a, el) {
  const k = el.dataset.k, sh = curShop(), done = () => { save(); render(); };
  switch (a) {
    case 'dp-st': { const r = pantryRows().find(x => x.k === k), s = r && r.s === el.dataset.s ? '' : el.dataset.s; pantrySet(k, {s}); done(); if (s === 'fim' && outNext(k).length) toast(`${r.n} acabou, mas está no plano`, () => outSheet(k, r.n), 'Trocar'); if (!$('#sheet').hidden) dpItemSheet(k); break; }
    case 'dp-item': dpItemSheet(k); break;
    case 'dp-loc': pantrySet(k, {l: el.dataset.l}); done(); dpItemSheet(k); break;
    case 'dp-hide': { const was = JSON.stringify(pantry()); pantrySet(k, {hide: 1, s: ''}); closeSheet(); done(); toast('Tirado da despensa', () => { S.pantry = JSON.parse(was); S.pantry.u = now(); done(); }); break; }
    case 'dp-say': sheetCtx = null; dpDraft = {items: [], unk: []}; dpSaySheet(); break;
    case 'dp-read': case 'dp-more': { const t = $('#dp-txt').value.trim(); if (!t) { toast('Fale ou escreva alguma coisa'); break; } dpMerge(parseSay(t)); dpCheckSheet(); break; }
    case 'dp-say-st': dpDraft.items[+k].s = el.dataset.s; dpCheckSheet(); break;
    case 'dp-say-del': dpDraft.items.splice(+el.dataset.i, 1); dpCheckSheet(); break;
    case 'dp-unk-del': dpDraft.unk.splice(+el.dataset.i, 1); dpCheckSheet(); break;
    case 'dp-unk-keep': { const [x] = dpDraft.unk.splice(+el.dataset.i, 1), n = x.w[0].toUpperCase() + x.w.slice(1); dpMerge({items: [{k: slug(n), n, f: null, s: x.s}], unk: []}); dpCheckSheet(); break; }
    case 'dp-unk-find': { const i = +el.dataset.i, x = dpDraft.unk[i]; dpAddSheet(); sheetCtx = {dpPick: f => { dpDraft.unk.splice(i, 1); const b = f.id ? buyOf(f) : {k: slug(f.n), n: f.n}; dpMerge({items: [{k: b.k, n: b.n, f: f.id || null, s: x.s}], unk: []}); dpCheckSheet(); }}; $('#dp-q').value = x.w; $('#dp-q').dispatchEvent(new Event('input')); break; }
    case 'dp-say-ok': { const n = dpDraft.items.length; for (const x of dpDraft.items) pantrySet(x.k, {s: x.s}, x); dpDraft = null; closeSheet(); done(); toast(n === 1 ? '1 item anotado' : `${n} itens anotados`); break; }
    case 'dp-add': dpAddSheet(); break;
    case 'dp-add-x': case 'dp-add-f': {
      const f = a === 'dp-add-f' ? food(el.dataset.f) : {n: $('#dp-q').value.trim()}; if (!f || !f.n) break;
      if (sheetCtx && sheetCtx.dpPick) { sheetCtx.dpPick(f); break; }
      const b = f.id ? buyOf(f) : {k: slug(f.n), n: f.n[0].toUpperCase() + f.n.slice(1)}, inList = dpView === 'lista';
      if (inList && sh.items.some(x => x.k === b.k)) sh.force[b.k] = 1; else pantrySet(b.k, {s: inList ? 'fim' : 'tem'}, {n: b.n, f: f.id || null});
      closeSheet(); done(); toast(inList ? 'Entrou na lista' : 'Anotado'); break;
    }
    case 'dp-home': stay.got = {}; dpView = 'casa'; window.scrollTo(0, 0); render(); break;
    case 'dp-open': cur.area = 'alim'; localStorage.setItem('diario-area', cur.area); cur.tab = 'despensa'; dpView = 'lista'; window.scrollTo(0, 0); render(); break;
    case 'dp-seen': pantry().seen = missing().map(x => x.k); S.pantry.u = now(); done(); break;
    case 'dp-list': stay.got = {}; dpView = 'lista'; window.scrollTo(0, 0); render(); break;
    case 'dp-new': shopStart(newShop()); break;
    case 'dp-edit': { // os dias que já passaram saem do começo, também das divisões
      const gone = Math.min(sh.n - 1, Math.max(0, daysBetween(sh.from, todayISO()))), picks = {};
      for (const [key, P] of Object.entries(sh.picks)) { let g = gone; picks[key] = P.map(p => { const c = Math.min(g, p.n); g -= c; return {...p, n: p.n - c}; }).filter(p => p.n > 0); if (!picks[key].length) delete picks[key]; }
      shopStart({...newShop(), edit: 1, from: gone ? todayISO() : sh.from, n: Math.min(shopMax(), sh.n - gone), picks, got: {...sh.got}, force: {...sh.force}}); break;
    }
    case 'dp-n': if (!premium() && dpPlan.n + +el.dataset.n > shopMax()) { premSheet('lista'); break; } dpPlan.n = Math.min(shopMax(), Math.max(1, dpPlan.n + +el.dataset.n)); dpFit(); render(); break;
    case 'dp-swap': { const x = shopItems(dpPlan).find(y => y.key === k); if (!x) break; const p = dpPlan.picks[k]; dpEdit = {key: k, split: !!p && p.length > 1, parts: p ? p.map(y => ({...y})) : [{f: x.it.opts[0].f, q: x.it.opts[0].q, n: x.days.length}]}; dpSwapSheet(); break; }
    case 'dp-split': { dpEdit.split = !!el.dataset.v; if (!dpEdit.split) { const n = dpEdit.parts.reduce((t, p) => t + p.n, 0); dpEdit.parts = [{...dpEdit.parts[0], n}]; } dpSwapSheet(); break; }
    case 'dp-pick': { dpPick(el.dataset.f, +el.dataset.q); dpSwapSheet(); if (dpEdit.split) { $('#sheet').scrollTop = 0; $('#sheet-body').scrollTop = 0; } break; }
    case 'dp-also': dpEdit.on[k] = !dpEdit.on[k]; dpSwapSheet(); break;
    case 'dp-day': { const P = dpEdit.parts, i = +el.dataset.i, d = +el.dataset.n, js = P.map((_, j) => j).filter(j => j !== i && (d < 0 || P[j].n > 1)), j = js.pop(); if (j == null || P[i].n + d < 1) break; P[i].n += d; P[j].n -= d; dpSwapSheet(); break; }
    case 'dp-other': { const x = shopItems(dpPlan).find(y => y.key === dpEdit.key), o = x.it.opts[0], f0 = food(o.f); pickFood('Trocar ' + f0.n.toLowerCase(), (fid, q) => { dpPick(fid, q); dpSwapSheet(); }, {ref: {m: macrosOf(f0, o.q), q: o.q, f: f0.id, key: subKey(x.it), label: `${f0.n} ${fmt0(o.q)} g`}}); sheetCtx.confirmLabel = 'Usar'; break; }
    case 'dp-swap-ok': {
      const rows = shopItems(dpPlan), x0 = rows.find(y => y.key === dpEdit.key), q0 = x0.it.opts[0].q;
      for (const x of rows) {
        if (x !== x0 && !dpEdit.on[x.key]) continue;
        // na outra refeição a porção acompanha a do plano dela
        const r = x.it.opts[0].q / q0, main = x.it.opts[0], P = fitParts(dpEdit.parts.map(p => { const q = p.q * r; return {...p, q: x === x0 ? p.q : p.f === main.f ? main.q : q >= 20 ? Math.round(q / 5) * 5 : Math.max(1, Math.round(q))}; }), x.days.length);
        if (P.length === 1 && P[0].f === main.f && !x.days.some((d, i) => effOi(dpPlan, d, x.its[i]))) delete dpPlan.picks[x.key]; else dpPlan.picks[x.key] = P;
      }
      closeSheet(); render(); break;
    }
    case 'dp-make': {
      const chg = Object.keys(dpPlan.picks).length;
      if (dpPlan.edit) shopUndoSwaps(); // lista nova: as trocas da anterior já fazem parte do diário e ficam
      delete dpPlan.edit; S.shop = dpPlan; S.shop.undo = []; S.shop.items = shopNeed(S.shop); shopApply(); S.shop.u = now(); dpPlan = null; compMemo = {}; dpView = 'lista'; window.scrollTo(0, 0); done();
      if (chg) toast('As trocas já estão no diário desses dias'); break;
    }
    case 'dp-got': {
      const it = sh.items.find(x => x.k === k), was = (pantry().items[k] || {}).s || '';
      if (isGot(sh, k)) { const s = sh.got[k]; delete sh.got[k]; pantrySet(k, {s}, it); }
      else { sh.got[k] = was; pantrySet(k, {s: 'tem', b: {d: todayISO(), s: was}}, it); }
      if (!sh.auto) sh.u = now(); done(); break;
    }
    case 'dp-force': sh.force[k] = 1; sh.u = now(); done(); break;
    case 'dp-send': {
      const t = shopText(sh);
      if (navigator.share) navigator.share({text: t}).catch(() => {});
      else navigator.clipboard.writeText(t).then(() => toast('Lista copiada'), () => toast('Não consegui copiar'));
      break;
    }
  }
}
function shopStart(sh) { dpPlan = sh; dpFit(); dpView = 'periodo'; window.scrollTo(0, 0); render(); }
function dpPick(fid, q) {
  const P = dpEdit.parts, i = P.findIndex(p => p.f === fid), N = P.reduce((t, p) => t + p.n, 0);
  if (!dpEdit.split) { dpEdit.parts = [{f: fid, q, n: N}]; return; }
  if (i >= 0) { if (P.length > 1) { const [x] = P.splice(i, 1); P[0].n += x.n; } return; }
  if (P.length >= N) return;
  // a opção nova divide os dias por igual com as outras
  P.push({f: fid, q, n: 0}); const b = Math.floor(N / P.length); let r = N - b * P.length; for (const p of P) { p.n = b + (r > 0 ? 1 : 0); r--; }
}

/* ---------- aba Plano ---------- */

function planNewSheet() {
  const P = editPlan();
  openSheet(`<h2>Nova versão do plano</h2>
    <div class="grid2"><div class="field"><label for="pn-from">Vale a partir de</label><input class="input" type="date" id="pn-from" value="${todayISO()}"></div>
    <div class="field"><label for="pn-name">Nome</label><input class="input" id="pn-name" placeholder="ex.: Nutri janeiro"></div></div>
    <div style="margin-top:12px"><b>Esta dieta foi feita para tratar alguma doença?</b><div class="small muted" style="margin:2px 0 6px">Por exemplo: diabetes, pressão alta, doença celíaca, do coração, dos rins ou do fígado.</div>
      <div class="seg" role="group" id="pn-sq"><button data-action="pn-sq" data-v="sim">Sim</button><button data-action="pn-sq" data-v="nao">Não</button></div></div>
    <label class="row" style="margin-top:10px;gap:8px"><input type="checkbox" id="pn-copy" checked> Começar com uma cópia de “${esc(P.name || (P.from ? 'desde ' + shortDate(P.from) : 'plano atual'))}”</label>
    <div class="small muted" style="margin-top:6px">Os dias antes dessa data continuam medidos pelo plano anterior.</div>
    <div class="row" style="margin-top:14px"><div class="spacer"></div><button class="btn primary" data-action="plan-new-ok">Criar</button></div>`);
}
// ---- gerador: perguntas → kcal e macros → refeições com alimentos da base e substituições ----
function lastField(f) { for (const d of Object.keys(S.days).sort().reverse()) if (S.days[d][f] != null) return S.days[d][f]; return null; }
/* ---------- gasto de energia ----------
   Repouso: com % de gordura e treino de 2x e 3 h por semana ou mais, Cunningham (500 + 22 × massa magra), que acertou
   ±10% em 85% dos homens e 78% das mulheres que treinam (ten Haaf & Weijs 2014). Sem % de gordura, Mifflin-St Jeor, a
   mais precisa em adultos em geral (Frankenfield 2005). A fórmula de ten Haaf por peso não é usada: foi feita com atletas
   magros (homens com 12% de gordura e 10 h de treino por semana, em média) e superestima quem não é assim.
   Dia a dia: fator de atividade da FAO/OMS/UNU 2004 (1,4 a 1,7; o exemplo de escritório sem exercício dá 1,53).
   Treinos: METs do Compendium (musculação 3,5; aeróbico moderado 4,5), descontando o que aquela hora já gastaria no
   fator do dia a dia, para não contar duas vezes. */
const MET_GYM = 3.5, MET_CARDIO = 4.5, KCAL_KG = 7700;
const ACT_PAL = {'1.2': 1.4, '1.3': 1.55, '1.45': 1.7};
const cardioWeek = () => mod('cardio') ? (S.settings.cardioMin || 0) * (S.settings.cardioDays || 0) : 0;
function energyEst(g) {
  const male = g.sex !== 'f', ffm = g.bf > 2 ? g.w * (1 - g.bf / 100) : null, gymN = +g.train || 0, trMin = +g.trMin || 60;
  const cMin = g.cMin != null ? +g.cMin || 0 : cardioWeek(), trained = gymN >= 2 && gymN * trMin + cMin >= 180;
  let rmr, how;
  const age = ageOf(g);
  if (ffm && (trained || !age)) { rmr = 500 + 22 * ffm; how = 'Cunningham'; }
  else if (age) { rmr = 9.99 * g.w + 6.25 * g.h - 4.92 * age + (male ? 5 : -161); how = 'Mifflin-St Jeor'; }
  else { rmr = 500 + 22 * g.w * 0.8; how = 'Cunningham'; }
  const base = ACT_PAL[g.act] || +g.act || 1.4, baseH = base * rmr / 24;
  const exK = (gymN * trMin / 60 * Math.max(0, MET_GYM * g.w - baseH) + cMin / 60 * Math.max(0, MET_CARDIO * g.w - baseH)) / 7;
  return {rmr, how, base, exK, tdee: rmr * base + exK};
}
// gasto medido pelo registro: média do que comeu nos dias completos menos a variação do peso (tendência) × 7.700 kcal/kg
function measuredTDEE(span = 35) {
  const t = todayISO(), intake = [], cnt = {};
  for (let i = span; i >= 1; i--) {
    const d = addDays(t, -i), x = S.days[d]; if (!x) continue;
    for (const sc of scales()) if (x[sc.f] != null) cnt[sc.f] = (cnt[sc.f] || 0) + 1;
    if (!dayHasFood(x)) continue;
    const k = dayTotal(x).k, pk = planDayTotal(d).k;
    if (!pk || k >= pk * 0.6) intake.push(k);
  }
  const f = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  if (!f || intake.length < 14) return null;
  const pts = []; for (let i = span; i >= 0; i--) { const x = S.days[addDays(t, -i)]; if (x && x[f] != null) pts.push([-i, x[f]]); }
  if (pts.length < 3 || pts[pts.length - 1][0] - pts[0][0] < 14) return null;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const slope = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  const avg = intake.reduce((a, b) => a + b, 0) / intake.length;
  return {k: avg - slope * KCAL_KG, avg, slope, n: intake.length, nw: pts.length};
}
// 2,2 só para quem treina e está em déficit; sem musculação, 1,6 (dentro da faixa dos estudos, escolha do app)
const gymWeek = g => +(g.train ?? Object.values(S.settings.split || {}).filter(Boolean).length) || 0;
const defPpk = g => gymWeek(g) < 1 ? 1.6 : goalRate(g.goal) < 0 ? 2.2 : 1.8;
// até a v170 o número vinha preenchido (2,2 na perda, 1,8 no resto) e ficava salvo mesmo sem a pessoa escolher: esse
// valor antigo sem a marca ppkV vira o padrão de agora. O plano em uso não muda sozinho: a meta nova passa pela prévia
const ppkOf = g => g.ppk && !(!g.ppkV && g.ppk === (goalRate(g.goal) < 0 ? 2.2 : 1.8)) ? +g.ppk : defPpk(g);
// proteína por kg vale até o peso de IMC 30: acima disso o peso a mais é quase todo gordura e a conta exagerava
const ppkW = g => g.h > 100 ? Math.min(g.w, 30 * (g.h / 100) ** 2) : g.w;
// ao mudar objetivo ou musculação, o campo acompanha o padrão; número digitado pela pessoa só muda com o objetivo
function ppkFollow(id) {
  const pp = $('#pg-ppk'); if (!pp || (id !== 'pg-goal' && id !== 'pg-train')) return;
  if (id === 'pg-train' && ![1.6, 1.8, 2.2].includes(num(pp.value))) return;
  const g = {...(S.settings.gen || {}), goal: ($('#pg-goal') || {}).value ?? (S.settings.gen || {}).goal}, tr = $('#pg-train'); if (tr) g.train = num(tr.value) || 0;
  pp.value = dec(defPpk(g));
}
// por que esse número e quais outros caberiam (Gian 23/12). Morton 2018: com musculação o ganho de massa magra
// para de subir por volta de 1,6 g/kg (limite de cima 2,2). Helms 2014: magro, treinado e em déficit, 2,3 a 3,1 g por kg
// de massa magra. Moore 2015: idoso precisa de ~0,40 g/kg por refeição (jovem 0,24). Devries 2018: rim saudável, sem problema.
function ppkWhy(g) {
  const cut = goalRate(g.goal) < 0, age = ageOf(g) || 0, lvl = (S.settings.tgen || {}).level, v = ppkOf(g), gym = gymWeek(g) > 0, wk = ppkW(g);
  const lean = g.bf > 2 && g.bf <= (g.sex === 'f' ? 24 : 15), lbm = g.bf > 2 && g.w ? g.w * (1 - g.bf / 100) : 0;
  const hi = cut && lean && lvl === 'av' && lbm ? Math.round(2.7 * lbm / g.w * 10) / 10 : 0;
  const ch = [[1.6, 'suficiente'], [1.8, 'com folga'], [2.2, 'déficit']];
  if (hi > 2.2) ch.push([hi, 'magro no déficit']);
  const why = !gym ? 'Sem musculação, 1,6 g/kg é suficiente.' : cut ? 'Para quem treina e quer perder peso, 2,2 g/kg ajuda a não perder massa magra.' : 'Com musculação, o ganho de massa magra para de subir por volta de 1,6 g/kg; 1,8 dá uma folga.';
  return `<div class="ppk-why small muted">${why}${wk < g.w - 0.5 ? ` A conta usa ${fmt0(wk)} kg, o peso de IMC 30, para não exagerar.` : ''}${hi > 2.2 ? ` Para quem já é magro, treina há anos e está em déficit, dá para ir a 2,3–3,1 g por kg de massa magra: com ${dec(g.bf)}% de gordura, uns ${dec(hi)} g/kg.` : ''}${age >= 65 ? ' Com 65 anos ou mais o músculo responde menos à proteína: fique perto de 1,6 se treina, com uns 0,4 g/kg em cada refeição, e confira os rins.' : ''} Com doença nos rins, quem define é o médico.
    <div class="chips" style="margin-top:6px">${ch.map(([x, l]) => `<button class="chip ${Math.abs(x - v) < 0.05 ? 'on' : ''}" data-action="ppk-set" data-v="${x}">${dec(x)} · ${l}</button>`).join('')}</div></div>`;
}
function genTargets(g) {
  const e = energyEst(g), m = measuredTDEE(), useReg = g.kSrc === 'reg' && m;
  const tdee = useReg ? m.k : e.tdee;
  // ritmo em % do peso por semana × 7.700 kcal/kg ÷ 7 dias. Na perda, piso de 1.200 kcal (mulheres) e 1.500 (homens),
  // regra do app a partir das faixas da diretriz AHA/ACC/TOS 2013 (ela só exige supervisão abaixo de 800)
  const rate = goalRate(g.goal), floor = g.sex === 'f' ? 1200 : 1500;
  let k = Math.round((tdee + rate / 100 * g.w * KCAL_KG / 7) / 10) * 10, floored = false;
  if (rate < 0 && k < floor) { k = floor; floored = true; }
  const P = Math.round(ppkOf(g) * ppkW(g)), G = Math.round(Math.max(0.7 * g.w, k * 0.25 / 9)), C = Math.max(0, Math.round((k - P * 4 - G * 9) / 4));
  return {e, m, useReg, tdee, k, P, C, G, floored, floor};
}
/* ---------- de onde vem cada cálculo (lista pedida para a loja: "mostrar a fonte de cada cálculo") ----------
   Cada item: [chave, título, como o app calcula (linhas), fontes]. Aparece em "De onde vêm os números", no fim do Plano (Gian 29/12: para ver quando quiser, fora do dia a dia),
   e inteiro em Ajustes › Ajuda. Mudou uma regra no código, muda aqui também. */
const FONTES = [
  ['meta', 'Calorias da meta', [
    'Gasto em repouso: fórmula de Mifflin-St Jeor, a mais precisa em adultos em geral. Com % de gordura e treino de 2 vezes e 3 horas por semana ou mais, a de Cunningham, que usa a massa magra.',
    'Dia a dia: fator de atividade de 1,4 a 1,7, da FAO e da OMS. Cada treino soma o gasto da atividade (musculação 3,5 MET, aeróbico moderado 4,5 MET), menos o que aquela hora já gastaria.',
    'Ritmo: perder até 0,5 a 1% do peso por semana ajuda a não perder músculo. Ganhar: 0,25 a 0,5% por semana. Cada kg conta como 7.700 kcal.',
    'Na perda, a meta não fica abaixo de 1.200 kcal para mulheres e 1.500 kcal para homens. Esse piso é regra do app, baseada nas faixas da diretriz americana de 2013.',
    'Pelo meu registro: a média do que você comeu em até 35 dias, corrigida pela tendência do peso. Precisa de 14 dias registrados.'],
    ['Mifflin e cols., Am J Clin Nutr, 1990', 'Frankenfield e cols., J Am Diet Assoc, 2005', 'Cunningham, Am J Clin Nutr, 1980', 'ten Haaf e Weijs, PLoS One, 2014',
      'FAO/OMS/UNU, Human energy requirements, 2004', 'Ainsworth e cols., Compendium of Physical Activities, 2011', 'Helms e cols., J Int Soc Sports Nutr, 2014',
      'Garthe e cols., Int J Sport Nutr Exerc Metab, 2011', 'Iraki e cols., Sports, 2019', 'Jensen e cols., diretriz AHA/ACC/TOS, Circulation, 2014', 'Wishnofsky, Am J Clin Nutr, 1958']],
  ['projecao', 'Projeção do peso e da gordura', [
    'Com poucas medidas, a conta parte do que você come contra o gasto estimado ou, sem comida registrada, do ritmo da meta. A faixa começa larga.',
    'Cada medida puxa a conta para o seu ritmo de verdade e estreita a faixa. Com 6 pesagens em 2 semanas, valem sobretudo as pesagens dos últimos 21 dias.',
    'O que você comeu nos últimos 7 dias, quando muda em relação às 3 semanas, também muda o ritmo. Cada kg conta como 7.700 kcal.',
    '% de gordura: as suas medidas de até 3 meses e a projeção do peso. Quem tem menos gordura perde uma parte maior de massa magra, por isso a conta muda com o seu %.',
    'É a faixa provável se nada mudar. Vai até 12 semanas, porque com o tempo o corpo se adapta e o ritmo costuma diminuir. O tamanho inicial da faixa é escolha do app.',
    'Sem projeção quando o peso cai mais de 1% por semana, abaixo do peso de IMC 18,5 e abaixo de 5% de gordura (homens) ou 12% (mulheres).'],
    ['Hall e cols., Lancet, 2011', 'Hall, Br J Nutr, 2007 (relação de Forbes)', 'Siedler e cols., Br J Nutr, 2023', 'Wishnofsky, Am J Clin Nutr, 1958', 'Helms e cols., J Int Soc Sports Nutr, 2014', 'OMS, Physical status: the use and interpretation of anthropometry, 1995']],
  ['nota', 'Nota da semana', [
    'Conta a média dos últimos dias com comida registrada e a tendência do peso, não um dia só.',
    'Para perder peso, pesam mais o peso e as calorias. Para manter, as calorias. Para ganhar, o treino.'], []],
  ['macros', 'Proteína, gordura e carboidrato', [
    'Proteína: 1,6 g por kg de peso. Com musculação, 1,8, ou 2,2 quando o objetivo é perder. Com IMC acima de 30, a conta usa o peso de IMC 30. Com musculação, o ganho de massa magra para de subir por volta de 1,6 g/kg. Em quem tem rim saudável, mais proteína não piorou o rim.',
    'A proteína é dividida entre as refeições, uns 0,4 g por kg em cada. A partir dos 65 anos o músculo precisa de mais proteína por refeição.',
    'Gordura: 25% das calorias, e nunca menos de 0,7 g por kg.',
    'Carboidrato: o que sobra das calorias.'],
    ['Morton e cols., Br J Sports Med, 2018', 'Helms e cols., J Int Soc Sports Nutr, 2014', 'Devries e cols., J Nutr, 2018', 'Schoenfeld e Aragon, J Int Soc Sports Nutr, 2018',
      'Moore e cols., J Gerontol, 2015', 'Iraki e cols., Sports, 2019 (gordura de 0,5 a 1,5 g/kg)', 'Institute of Medicine, Dietary Reference Intakes, 2005 (gordura de 20 a 35% das calorias)']],
  ['micro', 'Fibra, vitaminas e minerais', [
    'Metas por sexo e idade, das ingestões de referência (DRI) dos Estados Unidos.',
    'Sódio é limite: até 2.000 mg por dia, ou 1.500 mg com "Menos sal". O sódio dos alimentos não conta o sal que você põe.',
    'O valor de cada alimento vem da tabela de composição ou do rótulo. Sem dado, o alimento fica fora da conta.'],
    ['Institute of Medicine e NASEM, Dietary Reference Intakes, 1997 a 2019', 'OMS, Sodium intake for adults and children, 2012', 'NASEM, Dietary Reference Intakes for Sodium and Potassium, 2019', 'Vizzotto e cols., Ciência Rural, 2017, CC BY 4.0 (vitamina A da batata-doce)', 'USDA, FoodData Central (vitamina A do cará e do inhame, fibra do feijão)']],
  ['agua', 'Água', [
    '35 ml por kg de peso, arredondado para 250 ml. É uma regra prática, sem um estudo só por trás. Beba mais em dias de calor e de treino.'],
    ['Para comparar: EFSA, Dietary Reference Values for water, 2010 (2,0 litros por dia para mulheres e 2,5 para homens, somando a água da comida)']],
  ['imc', 'Peso baixo', [
    'Com IMC abaixo de 18,5, ou até 22 a partir dos 60 anos, o app não monta plano para perder peso.',
    'Abaixo de 17, que a OMS chama de magreza moderada ou grave, o app fica só no diário.'],
    ['Ministério da Saúde, Guia para a organização da vigilância alimentar e nutricional, 2022, p. 31 e 33', 'OMS, Physical status: the use and interpretation of anthropometry, 1995']],
  ['perguntas', 'Perguntas de saúde', [
    'Antes do treino automático, as perguntas seguem o PAR-Q, questionário usado antes de começar exercício.',
    'Antes da meta e das sugestões, o app pergunta pelas situações em que um cálculo por regras não serve, como gravidez, doença ou dieta passada por um profissional. Essa lista é regra do app.'],
    ['PAR-Q: Thomas, Reading e Shephard, Can J Sport Sci, 1992']],
  ['treino', 'Treino', [
    'Frequência: cada músculo 2 vezes por semana cresce mais do que 1 vez. Com 1 vez por semana e carga alta, dá para manter.',
    'Volume: 10 séries ou mais por músculo na semana para crescer; 12 a 20 em quem já treina. Na dieta, manter o volume ajuda a não perder músculo.',
    'Aeróbico: 150 a 300 minutos por semana de moderado. Para perder gordura, perto de 200 ou mais.'],
    ['Schoenfeld e cols., Sports Med, 2016', 'Spiering e cols., J Strength Cond Res, 2021', 'Schoenfeld e cols., J Sports Sci, 2017', 'Baz-Valle e cols., J Hum Kinet, 2022',
      'Roth e cols., Eur J Appl Physiol, 2022', 'Schoenfeld e cols., J Strength Cond Res, 2017 (carga e força)', 'OMS, Diretrizes de atividade física, 2020', 'Donnelly e cols., ACSM, Med Sci Sports Exerc, 2009']],
  ['alimentos', 'Alimentos, trocas e sugestões', [
    'Calorias e nutrientes vêm da TACO, das tabelas do IBGE e da USDA. Alguns industrializados, do que é comum nos rótulos (Open Food Facts). O que você lê pelo código de barras, do rótulo dele. Os da comunidade, de quem os criou.',
    'As trocas dão a mesma quantidade do nutriente principal do item. As sugestões do dia procuram o que falta para a meta. Essas duas são regras do app.',
    'O app só oferece comida fácil de achar no Brasil, ou que você já come. Mirtilo, framboesa e outros continuam na busca.'],
    ['TACO, 4ª edição, NEPA/Unicamp, 2011', 'IBGE, Tabelas de composição nutricional dos alimentos consumidos no Brasil (POF 2008-2009), 2011', 'IBGE, Tabela de medidas referidas para os alimentos consumidos no Brasil (POF 2008-2009), 2011', 'Ministério da Agricultura, Portaria SDA/MAPA 1.179/2024 (tamanho dos ovos)', 'USDA, FoodData Central', 'Open Food Facts, licença ODbL']]];
const fonteOf = k => FONTES.find(x => x[0] === k);
const fonteBody = ([, , how, refs]) => `${how.map(x => `<div class="fo-l">${esc(x)}</div>`).join('')}${refs.length ? `<div class="fo-refs"><b>Fontes</b>${refs.map(x => `<div>${esc(x)}</div>`).join('')}</div>` : ''}`;
// "De onde vem", fechado, junto do cálculo (fica aberto entre as telas, como os outros detalhes)
function fonteDet(...ks) {
  const fs = ks.map(fonteOf).filter(Boolean); if (!fs.length) return '';
  const key = 'fo-' + ks.join('-');
  return `<details class="fonte" data-keep="${key}" ${keepOpen.has(key) ? 'open' : ''}><summary class="linkish small">De onde vem</summary>
    ${fs.map(f => `<div class="fo-b">${fs.length > 1 ? `<div class="fo-t">${esc(f[1])}</div>` : ''}${fonteBody(f)}</div>`).join('')}</details>`;
}
function fontesSheet() {
  openSheet(`<h2>De onde vêm os números</h2>
    <div class="small muted" style="margin-bottom:10px">O app calcula por regras: não é consulta e não trata doença.</div>
    ${FONTES.filter(f => (TREINO_PROG || f[0] !== 'treino') && (microOn() || f[0] !== 'micro')).map(f => `<div class="fo-b fo-all"><h3>${esc(f[1])}</h3>${fonteBody(f)}</div>`).join('')}
    <button class="btn wide" data-action="close-sheet" style="margin-top:12px">Fechar</button>`);
}
function genEstHtml(g) {
  if (!(g.w > 25) || !(g.h > 100) || !bornOk(g)) return '<div class="small muted">Preencha peso, altura e data de nascimento para ver a meta.</div>';
  const bl = genBlock(g); if (bl) return `<div class="est est-block small">${esc(bl.msg)}</div>${blFo(bl) === 'imc' ? fonteDet('imc') : ''}`;
  if (hqState('d') !== 'ok') return `<div class="small muted">A meta aparece depois das perguntas de saúde. <button class="linkish small" data-action="hq-ask-pf">Responder</button></div>`;
  const T = genTargets(g), m = T.m, lvl = (S.settings.tgen || {}).level;
  // avisos com base: avançado ganha músculo devagar (Iraki e cols. 2019: 0,25 a 0,5%/sem para iniciante e
  // intermediário, menos para avançado); % de gordura de competição medido em casa costuma estar errado e sobe a meta
  const fast = goalRate(g.goal) > 0.25 && lvl === 'av', lowBf = g.bf > 2 && g.bf < (g.sex === 'f' ? 14 : 6);
  return `<div class="est"><div><b>${fmt0(T.k)} kcal</b> por dia · ${LM.p} ${T.P} · ${LM.c} ${T.C} · ${LM.g} ${T.G} g</div>${T.floored ? `<div class="small muted">No mínimo de ${fmt0(T.floor)} kcal: abaixo disso, só com acompanhamento.</div>` : ''}
    ${fast ? `<div class="small est-warn">Quem treina há anos ganha músculo devagar. Acima de 0,25% por semana, o que sobra tende a virar gordura.</div>` : ''}
    ${lowBf ? `<div class="small est-warn">${dec(g.bf)}% de gordura é nível de competição. Se a medida foi feita em casa, confira: um % baixo demais deixa a meta mais alta.</div>` : ''}
    ${m ? `<div class="seg" style="margin-top:8px" role="group"><button class="${T.useReg ? '' : 'on'}" data-action="gen-src" data-v="calc">Pela fórmula</button><button class="${T.useReg ? 'on' : ''}" data-action="gen-src" data-v="reg">Pelo meu registro</button></div>` : ''}</div>`;
}
function planGenRead() {
  const g = {...(S.settings.gen || {})};
  if (!$('#pg-w') && !$('#pg-goal')) return g;
  const F = [['pg-sex', 'sex'], ['pg-born', 'born'], ['pg-w', 'w', 1], ['pg-h', 'h', 1], ['pg-bf', 'bf', 1], ['pg-train', 'train', 1], ['pg-trmin', 'trMin', 1], ['pg-cmin', 'cMin', 1], ['pg-act', 'act'], ['pg-goal', 'goal'], ['pg-ppk', 'ppk', 1],
    ['pg-wake', 'wake'], ['pg-sleep', 'sleep'], ['pg-tr', 'tr'], ['pg-from', 'from'], ['pg-prio', 'prio']];
  for (const [id, k, isNum] of F) { const el = $('#' + id); if (!el) continue; if (isNum) { const v = parseFloat(el.value.replace(',', '.')); g[k] = isNaN(v) ? null : v; } else g[k] = el.value; }
  if ($('#pg-ppk')) g.ppkV = 2;
  if (!(g.bf > 2)) g.bf = null;
  if (g.born) g.age = ageOf(g); // a idade vem da data de nascimento (e atualiza sozinha)
  g.wake ||= '07:00'; g.sleep ||= '23:00';
  S.settings.gen = g; S.settings.u = now(); save();
  return g;
}
const genSel = (id, opts, v) => `<select class="input" id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
// objetivo = ritmo em % do peso por semana. Perder até ~0,5–1%/semana preserva o músculo (Helms 2014); em atletas,
// 0,7%/semana ganhou massa magra e 1,4%/semana não (Garthe 2011). Ganho: 0,25–0,5%/semana (Iraki 2019).
// (Gian 23/12, cartão 6: sem perda agressiva; quem tinha 1,2%/sem passa para a moderada)
const GOALS = [['r-0.7', 'Perda moderada', ''], ['r-0.5', 'Perda leve', 'preserva melhor o músculo'],
  ['r-0.25', 'Perda bem leve', ''], ['0', 'Manter o peso', ''], ['r0.25', 'Ganhar massa devagar', 'menos gordura junto'], ['r0.5', 'Ganhar massa', '']];
const DEF_GOAL = 'r-0.7';
// objetivos antigos (fração do gasto) viram ritmo
const goalRate = v => { v = String(v ?? DEF_GOAL); if (v === 'r-1.2') return -0.7; if (v[0] === 'r') return +v.slice(1); return {'-0.2': -0.7, '-0.1': -0.25, '0': 0, '0.1': 0.25}[v] ?? 0; };
const goalKey = v => { v = String(v ?? DEF_GOAL); if (v === 'r-1.2') return 'r-0.7'; if (v[0] === 'r' || v === '0') return v; const r = goalRate(v); return r ? 'r' + r : '0'; };
const goalLabel = (k, w) => { const [, l, note] = GOALS.find(x => x[0] === k), r = goalRate(k);
  return r ? `${l} · ${String(Math.abs(r)).replace('.', ',')}%/sem${w > 25 ? ` (${r < 0 ? '−' : '+'}${fmt1(Math.abs(r) * w / 100)} kg)` : ''}${note ? ' · ' + note : ''}` : l; };
const goalOpts = w => GOALS.map(([k]) => [k, goalLabel(k, w)]);
const goalSel = g => genSel('pg-goal', goalOpts(g.w), goalKey(g.goal));
const ACTS = [['1.2', 'Sentado quase o dia todo (escritório)'], ['1.3', 'Em pé ou andando boa parte do dia'], ['1.45', 'Trabalho físico pesado']];
// campos de "sobre você" (usados no passo a passo e no gerador)
function aboutFields(g) {
  const w = g.w || (myScales().map(sc => lastField(sc.f)).find(v => v != null)) || lastField('wN') || '';
  const bf = g.bf ?? (bfMethods().map(m => lastField(m.f)).find(v => v != null) ?? '');
  const h = g.h || ((S.assess || []).map(a => a.v && a.v.altura).filter(Boolean).pop()) || '';
  return `<div class="grid2">
    <div class="field"><label for="pg-sex">Sexo</label>${genSel('pg-sex', [['m', 'Masculino'], ['f', 'Feminino']], g.sex || 'm')}</div>
    <div class="field"><label for="pg-born">Nascimento${!g.born && g.age ? ` <span class="muted">(antes: ${g.age} anos)</span>` : ''}</label><input class="input" id="pg-born" type="date" max="${todayISO()}" value="${g.born || ''}"></div>
    <div class="field"><label for="pg-w">Peso (kg)</label><input class="input" id="pg-w" inputmode="decimal" value="${dec(w)}"></div>
    <div class="field"><label for="pg-h">Altura (cm)</label><input class="input" id="pg-h" inputmode="numeric" value="${h}"></div>
    <div class="field"><label for="pg-bf">% gordura (se souber)</label><input class="input" id="pg-bf" inputmode="decimal" value="${dec(bf)}"></div>
    <div class="field" style="grid-column:1/-1"><label for="pg-act">Dia a dia, fora do treino</label>${genSel('pg-act', ACTS, g.act || '1.2')}</div>
  </div>`;
}
// idade pela data de nascimento (quem preencheu só a idade nas versões antigas continua com ela)
const ageOf = g => { if (!g.born) return g.age; const [y, m, d] = g.born.split('-').map(Number), t = new Date(); return t.getFullYear() - y - ((t.getMonth() + 1) * 100 + t.getDate() < m * 100 + d ? 1 : 0); };
const aboutDone = g => g.w > 25 && g.h > 100 && (g.bf > 2 || ageOf(g) > 10);
// travas do gerador (Gian 23/12, cartão 6). Sem plano e sem meta para: menor de 18, quem marca alguma situação de
// saúde, IMC abaixo de 17. Sem objetivo de perda: IMC abaixo de 18,5, ou 60 anos ou mais com IMC até 22
// (cortes do Guia de vigilância alimentar e nutricional, Ministério da Saúde, 2022, p. 31 e 33)
const HQ_V = 1, HQ_DAYS = 90;
const HQ = {
  d: {q: ['Estou grávida, tentando engravidar ou amamentando', 'Tenho ou já tive transtorno alimentar', 'Tenho doença diagnosticada, como diabetes, pressão alta, doença celíaca, do coração, dos rins ou do fígado', 'Uso remédio contínuo para tratar uma doença (anticoncepcional não conta)', 'Fiz cirurgia bariátrica', 'Um profissional já me passou dieta por motivo de saúde'],
    t: 'Só o diário', no: 'O Shape Up não monta plano nem sugere mudanças nesses casos. Você pode registrar a dieta que já segue.'},
  // treino (Gian 23/12, cartão 4), pelas perguntas do PAR-Q
  t: {q: ['Sinto dor no peito, parado ou fazendo esforço', 'Já desmaiei ou perdi o equilíbrio por tontura', 'Tenho doença do coração, ou um médico já limitou meu exercício', 'Tenho lesão ou dor que o exercício pode piorar', 'Estou grávida'],
    t: 'Sem treino automático', no: 'O Shape Up não monta treino nesses casos. Fale com um médico antes de começar ou aumentar o exercício. Você pode registrar o treino que já faz.'}
};
// guarda só a resposta, a data e a versão do texto (nunca qual situação). '' = falta responder (ou faz mais de 90 dias)
const hqState = k => { const h = (S.settings.hq || {})[k]; if (!h || h.v !== HQ_V) return ''; if (h.a === 'sim') return 'no'; return h.at && daysBetween(h.at, todayISO()) <= HQ_DAYS ? 'ok' : ''; };
const bornOk = g => /^\d{4}-\d{2}-\d{2}$/.test(g.born || '') && g.born <= todayISO() && ageOf(g) <= 110;
const bmiOf = g => g.w > 25 && g.h > 100 ? g.w / (g.h / 100) ** 2 : null;
const MSG_AGE = 'O Shape Up é só para maiores de 18 anos.';
/* Gian 23/12 ("não atende", cartão "Menor fora; os demais só no diário"):
   - menor de 18 não usa nada do app (a data de nascimento vem antes de qualquer tela com dados);
   - quem marca alguma situação de saúde (doença, transtorno alimentar, gravidez...) ou tem IMC abaixo de 17 só
     registra a dieta e o treino que já tem: sem plano, meta calculada, sugestões, micronutrientes, trocas
     calculadas, equilibrar entre dias nem treino automático. Guarda só a resposta, nunca qual situação. */
const lowBmi = () => { const b = bmiOf(S.settings.gen || {}); return !!(b && b < 17); };
const diaryOnly = () => hqState('d') === 'no' || lowBmi();
const MSG_TRAIN_D = 'O Shape Up não monta treino nem sugere mudanças nesses casos. Você pode registrar o treino que já faz.';
// '' = pode usar; 'born' = falta a data de nascimento; 'minor' = menor de 18
const ageGate = () => { if (S.demo || !S.settings.owner) return ''; const g = S.settings.gen || {}; return !bornOk(g) ? 'born' : ageOf(g) < 18 ? 'minor' : ''; };
function genBlock(g, goal = g.goal) {
  if (hqState('d') === 'no') return {k: 'hq', msg: HQ.d.no};
  if (bornOk(g) && ageOf(g) < 18) return {k: 'age', msg: MSG_AGE};
  const b = bmiOf(g);
  if (b && b < 17) return {k: 'bmi', msg: 'Com o seu peso e a sua altura, o Shape Up não monta plano nem sugere mudanças. Você pode registrar a dieta que já segue. Fale com um nutricionista ou com um médico.'};
  if (b && goalRate(goal) < 0 && (b < 18.5 || (bornOk(g) && ageOf(g) >= 60 && b <= 22))) return {k: 'loss', msg: 'Com o seu peso e a sua altura, o Shape Up não monta plano para perder peso. Fale com um nutricionista.'};
  return null;
}
function hqSheet(k, onOk, ctx = {}) {
  openSheet(`<h2>Alguma destas situações vale para você?</h2>
    <ul class="hq-l">${HQ[k].q.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <button class="btn soft wide" data-action="hq-ans" data-v="sim">Sim, alguma delas</button>
    <button class="btn soft wide" style="margin-top:8px" data-action="hq-ans" data-v="nao">Nenhuma delas</button>
    `);
  sheetCtx = {...ctx, hq: k, hqOk: onOk};
}
const blFo = bl => bl.k === 'bmi' || bl.k === 'loss' ? 'imc' : bl.k === 'hq' ? 'perguntas' : '';
function blockSheet(title, msg, ctx = {}, redo = '', fo = '') {
  openSheet(`<h2>${esc(title)}</h2>
    <div style="margin-bottom:14px">${esc(msg)}</div>${fo ? `<div style="margin:-6px 0 14px">${fonteDet(fo)}</div>` : ''}
    <button class="btn primary wide" data-action="hq-done">Entendi</button>
    ${redo ? `<button class="linkish small" style="margin-top:12px" data-action="hq-redo" data-k="${redo}">Mudar minha resposta</button>` : ''}`);
  sheetCtx = {...ctx};
}
// toda entrada do gerador passa pelas perguntas de saúde antes (plano, "gerar um plano novo", primeiro uso)
function planGenSheet() {
  const s = hqState('d');
  if (s === 'ok') return planGenSheet0();
  if (s === 'no') return blockSheet(HQ.d.t, HQ.d.no, {}, 'd', 'perguntas');
  hqSheet('d', planGenSheet0);
}
// toda entrada do gerador de treino passa pelas perguntas de saúde antes
function tgenGo() {
  if (diaryOnly()) return blockSheet('Sem treino automático', MSG_TRAIN_D, {redoOk: () => tgenGo()}, hqState('d') === 'no' ? 'd' : '');
  const s = hqState('t');
  if (s === 'ok') return tgenSheet();
  if (s === 'no') return blockSheet(HQ.t.t, HQ.t.no, {}, 't', 'perguntas');
  hqSheet('t', tgenSheet);
}
// Gian 28/12: "ela coloca todas as informações e ele não cria o plano". As respostas do cadastro bastam:
// a meta e os horários saem delas, a pessoa só confere a prévia. Os formulários ficam em "Mudar dados" e "Mudar horários".
let wizGen = null;
const wizOn = () => S.settings.wiz != null && !!S.settings.owner;
function genFill() {
  const g = (S.settings.gen ||= {});
  const n = mod('gym') ? Object.values(S.settings.split || {}).filter(Boolean).length : 0;
  g.train = n || (mod('gym') && !wizOn() ? g.train || 0 : 0);
  if (mod('cardio')) g.cMin ??= cardioWeek(); else g.cMin = 0;
  g.wake ||= '07:00'; g.sleep ||= '23:00'; if (g.born) g.age = ageOf(g);
  return g;
}
function quickCtx() {
  const g = genFill();
  return {gen: g, from: todayISO(), seed: 0, chosen: proposeMeals(toMin(g.wake), toMin(g.sleep), toMin(g.tr))};
}
function planQuick() {
  const s = hqState('d');
  if (s === 'no') return planGenSheet();
  if (s !== 'ok') return hqSheet('d', planQuick);
  const g = genFill(), bl = genBlock(g);
  if (!aboutDone(g) || !bornOk(g) || bl) return planGenSheet0();
  sheetCtx = quickCtx(); planGenBuild(); planGenPreview();
}
// no cadastro o plano aparece na própria tela; refaz só se alguma resposta mudou
const wizSig = () => { const st = S.settings, {from, ...g} = st.gen || {}; return JSON.stringify([g, st.restr || [], st.avoid || {}]); };
function wizPlan() {
  genFill();
  if (!wizGen || wizGen.sig !== wizSig()) {
    const keep = sheetCtx, pk = wizGen && wizGen.pick; sheetCtx = quickCtx(); if (pk) sheetCtx.pick = pk; planGenBuild(); wizGen = sheetCtx; wizGen.sig = wizSig(); sheetCtx = keep;
  }
  return wizGen;
}
function planGenSheet0() {
  const g = S.settings.gen || {};
  const me = aboutDone(g) ? `${g.sex === 'f' ? 'Feminino' : 'Masculino'} · ${ageOf(g) ? ageOf(g) + ' anos · ' : ''}${dec(g.w)} kg · ${g.h} cm${g.bf ? ' · ' + dec(g.bf) + '%' : ''}` : '';
  openSheet(`<h2>Gerar plano alimentar</h2>
    <details class="more-d" ${me ? '' : 'open'}><summary>${me ? 'Seus dados: ' + esc(me) : 'Seus dados'}</summary>${aboutFields(g)}</details>
    <div class="grid2" style="margin-top:8px">
      <div class="field" style="grid-column:1/-1"><label for="pg-goal">Objetivo</label>${goalSel(g)}</div>
      <div class="field"><label for="pg-ppk">Proteína (g por kg)</label><input class="input" id="pg-ppk" inputmode="decimal" value="${dec(ppkOf(g))}"></div>
      <div class="field" id="pg-ppk-why" style="grid-column:1/-1;margin-top:-4px">${ppkWhy(g)}</div>
      <div class="field"><label for="pg-train">Musculação por semana</label><input class="input" id="pg-train" inputmode="numeric" value="${g.train ?? (Object.values(S.settings.split || {}).filter(Boolean).length || 0)}"></div>
      <div class="field"><label for="pg-trmin">Duração do treino (min)</label><input class="input" id="pg-trmin" inputmode="numeric" value="${g.trMin || 60}"></div>
      <div class="field"><label for="pg-cmin">Aeróbico por semana (min)</label><input class="input" id="pg-cmin" inputmode="numeric" value="${g.cMin ?? cardioWeek()}"></div>
      <div class="field"><label for="pg-tr">Treino normalmente às</label><input class="input" type="time" id="pg-tr" value="${g.tr || ''}"></div>
      <div class="field"><label for="pg-wake">Acordo às</label><input class="input" type="time" id="pg-wake" value="${g.wake || '07:00'}"></div>
      <div class="field"><label for="pg-sleep">Durmo às</label><input class="input" type="time" id="pg-sleep" value="${g.sleep || '23:00'}"></div>
      <div class="field"><label for="pg-from">Vale a partir de</label><input class="input" type="date" id="pg-from" value="${g.from && g.from >= todayISO() ? g.from : todayISO()}"></div>
      <div class="field" style="grid-column:1/-1"><label for="pg-prio">Na escolha dos alimentos, priorizar</label>${genSel('pg-prio', GEN_PRIO.map(([k, l]) => [k, l]), g.prio || 'meio')}</div>
    </div>
    <div class="small muted" style="margin-top:6px">Vale para o alimento principal de cada item; os outros continuam como trocas no dia a dia. ${GEN_PRIO.map(([, l, d]) => `<b>${l}</b>: ${d}`).join(' ')}</div>
    <div class="small muted" style="margin-top:6px">Treino com horário: o plano põe mais carbo nas refeições de 1 a 3h antes e até 2h30 depois. Se varia, deixe vazio.</div>
    <h3>O que você não come</h3>${noBox('avoid-gen')}
    <h3>Estimativa</h3><div id="pg-est">${genEstHtml(g)}</div>
    <div class="row" style="margin-top:14px"><button class="btn" data-action="close-sheet">Cancelar</button><div class="spacer"></div><button class="btn primary" data-action="plan-gen-next">Próximo: horários</button></div>`);
  const upd = () => { const x = planGenRead(); const el = $('#pg-est'); if (el) el.innerHTML = genEstHtml(x); const w = $('#pg-ppk-why'); if (w) w.innerHTML = ppkWhy(x); };
  upd();
  $('#sheet-body').addEventListener('input', upd);
  $('#sheet-body').addEventListener('change', ev => { ppkFollow(ev.target.id); upd(); });
}
const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = v => { const x = /^(\d{1,2}):(\d{2})/.exec(v || ''); return x ? +x[1] * 60 + +x[2] : null; };
// nome da refeição pelo horário
const mealNameAt = t => t < 600 ? 'Café da manhã' : t < 690 ? 'Lanche da manhã' : t < 900 ? 'Almoço' : t < 1110 ? 'Lanche da tarde' : t < 1290 ? 'Jantar' : 'Ceia';
// proposta: café 30 min depois de acordar, almoço perto de 12h30, jantar perto de 19h30, lanches nos intervalos longos
// (e um antes do treino, se ele cair longe das refeições), ceia se o jantar ficar longe da hora de dormir
function proposeMeals(wake, sleep, tr) {
  if (sleep <= wake) sleep += 24 * 60;
  const r30 = t => Math.round(t / 30) * 30, last = sleep - 90;
  const ts = [wake + 30];
  const lunch = Math.max(ts[0] + 180, 750); if (lunch <= last) ts.push(lunch);
  const dinner = Math.min(Math.max(lunch + 300, 1170), last); if (dinner - ts[ts.length - 1] >= 150) ts.push(dinner);
  if (last - ts[ts.length - 1] >= 180) ts.push(last);
  // lanches nos intervalos de mais de 4h
  for (let k = 0; k < ts.length - 1; k++) if (ts[k + 1] - ts[k] >= 270) { ts.splice(k + 1, 0, (ts[k] + ts[k + 1]) / 2); k++; }
  // antes do treino: se nenhuma refeição cai de 1 a 3h antes, encaixa um lanche 2h antes (se couber)
  if (tr != null && !ts.some(t => tr - t >= 60 && tr - t <= 180) && tr - 120 > ts[0] + 90 && ts.length < 7) ts.push(tr - 120);
  const pre = tr != null ? r30(tr - 120) : null, out = [];
  for (const t0 of ts.map(r30).sort((a, b) => a - b).slice(0, 7)) if (!out.length || t0 - out[out.length - 1].t >= 90) out.push({t: t0});
  // nomes: o primeiro é café; almoço e jantar pelo horário; depois do jantar ou de madrugada, ceia
  const closest = (c, lo, hi, skip) => { let bi = -1, bd = 1e9; out.forEach((x, i) => { const d = Math.abs(x.t - c); if (i && i !== skip && x.t >= lo && x.t <= hi && d < bd) { bd = d; bi = i; } }); return bi; };
  const lunchI = closest(750, 660, 900, -1), dinI = closest(1170, 1050, 1320, lunchI);
  const seen = {};
  out.forEach((x, i) => {
    const t = x.t % 1440;
    let nm = i === 0 ? 'Café da manhã' : i === lunchI ? 'Almoço' : i === dinI ? 'Jantar' : (dinI >= 0 && i > dinI) || t >= 1290 || t < 240 ? 'Ceia' : x.t === pre ? 'Lanche pré-treino' : lunchI < 0 || i < lunchI ? 'Lanche da manhã' : 'Lanche da tarde';
    seen[nm] = (seen[nm] || 0) + 1; if (seen[nm] > 1) nm += ' ' + seen[nm];
    x.name = nm;
  });
  return out.map(x => ({t: x.t % 1440, name: x.name}));
}
function planGenNext(keep) {
  const g = keep ? (S.settings.gen || {}) : planGenRead();
  if (!(g.w > 25 && g.h > 100) || !bornOk(g)) { toast(!(g.w > 25 && g.h > 100) ? 'Preencha peso e altura' : 'Preencha a data de nascimento'); const d = $('#sheet-body details'); if (d) d.open = true; if (g.w > 25 && g.h > 100) $('#pg-born')?.focus(); return; }
  const bl = genBlock(g);
  if (bl && bl.k === 'loss') { toast('Escolha manter ou ganhar'); $('#pg-est')?.scrollIntoView({block: 'center', behavior: 'smooth'}); return; }
  if (bl) return blockSheet(HQ.d.t, bl.msg, {}, bl.k === 'hq' ? 'd' : '', blFo(bl));
  const trm = toMin(g.tr);
  const ms = keep && sheetCtx && sheetCtx.chosen ? sheetCtx.chosen : proposeMeals(toMin(g.wake), toMin(g.sleep), trm);
  const seed = sheetCtx && sheetCtx.seed || 0;
  openSheet(`<h2>Horários das refeições</h2>
    <div class="small muted" style="margin-bottom:10px">Proposta para quem acorda às ${esc(g.wake)} e dorme às ${esc(g.sleep)}${trm != null ? ` e treina às ${esc(g.tr)}` : ''}. Esses horários funcionam? Mude o que precisar e desmarque a refeição que você não consegue fazer: o plano redistribui nas outras.</div>
    ${ms.map((m, i) => `<div class="row pg-meal" style="margin-bottom:6px;gap:8px"><input type="checkbox" id="pgm-on-${i}" ${m.off ? '' : 'checked'}><input class="input" type="time" id="pgm-t-${i}" value="${hm(m.t)}" style="width:128px;flex:none"><input class="input" id="pgm-n-${i}" value="${esc(m.name)}"></div>`).join('')}
    <button class="linkish small" data-action="plan-gen-addmeal">+ refeição</button>
    <div class="row" style="margin-top:14px"><button class="btn" data-action="plan-gen">Voltar</button><div class="spacer"></div><button class="btn primary" data-action="plan-gen-ok">Ver o plano</button></div>`);
  sheetCtx = {gen: g, from: g.from || todayISO(), n: ms.length, seed};
}
// prioridade do gerador (Gian 22/12): escolhe o principal de cada item pelo preço, pela nutrição ou um meio termo
const GEN_PRIO = [['meio', 'Meio termo', 'equilibra os dois.'], ['nutri', 'Melhor nutrição', 'mais fibra, menos processado e carne magra.'], ['preco', 'Menor preço', 'o que sai mais barato para o mesmo tanto de proteína, carbo ou gordura.']];
// ordem nutricional dentro de cada lista (quem não está aqui fica na ordem da lista)
const NUTRI_PREF = ['Arroz integral cozido', 'Batata doce cozida', 'Aveia em flocos', 'Pão de forma integral', 'Cuscuz de milho cozido', 'Mandioca cozida', 'Pão francês', 'Macarrão cozido', 'Arroz branco cozido', 'Goma de tapioca',
  'Ovo inteiro cozido', 'Ovo mexido', 'Ovo frito', 'Whey protein concentrado', 'Queijo cottage', 'Ricota', 'Queijo minas frescal', 'Peito de peru fatiado'];
// preço para o gerador: o da pessoa, se pôs; senão o de SP (mesmo com os preços escondidos)
const genPrice = id => { const m = myPrices()[id]; if (m) return m.e; const sp = spInfo(id); return sp ? sp.e : null; };
// R$ por grama do macro que o item resolve (kcal: legumes e folhas, mesma quantidade)
const genCost = (f, key) => { const v = genPrice(f.id); if (v == null) return null; return key === 'k' ? v : f[key] > 0 ? v / f[key] : null; };
function prioSort(names, key, prio, F) {
  const nr = names.map((n, i) => ({n, i, nut: NUTRI_PREF.includes(n) ? NUTRI_PREF.indexOf(n) : 100 + i, c: genCost(F(n), key)}));
  if (prio === 'nutri') return nr.sort((a, b) => a.nut - b.nut).map(x => x.n);
  const byNut = [...nr].sort((a, b) => a.nut - b.nut), byC = [...nr].sort((a, b) => (a.c ?? 1e9) - (b.c ?? 1e9) || a.nut - b.nut);
  if (prio === 'preco') return byC.map(x => x.n);
  // meio termo: soma das duas posições (sem preço conta como o meio da lista)
  const rN = new Map(byNut.map((x, k) => [x.n, k])), rC = new Map(byC.map((x, k) => [x.n, x.c == null ? (nr.length - 1) / 2 : k]));
  return nr.sort((a, b) => (rN.get(a.n) + rC.get(a.n)) - (rN.get(b.n) + rC.get(b.n)) || a.nut - b.nut).map(x => x.n);
}
const GEN = {
  protMain: ['Peito de frango grelhado', 'Filé de tilápia cozido', 'Patinho grelhado', 'Patinho moído refogado', 'Atum em conserva (água)'],
  carbMain: ['Arroz branco cozido', 'Arroz integral cozido', 'Batata doce cozida', 'Mandioca cozida', 'Macarrão cozido', 'Cuscuz de milho cozido'],
  bean: ['Feijão carioca cozido', 'Lentilha cozida'],
  leaf: ['Salada de folhas'],
  veg: ['Brócolis cozido', 'Abobrinha cozida', 'Cenoura cozida', 'Tomate'],
  protBf: ['Ovo mexido', 'Ovo inteiro cozido', 'Ovo frito'],
  carbBf: ['Aveia em flocos', 'Pão de forma integral', 'Goma de tapioca', 'Pão francês'],
  fruit: ['Banana prata', 'Maçã', 'Mamão formosa', 'Pera', 'Laranja pera', 'Tangerina poncã'],
  yog: ['Iogurte natural integral'],
  yogSL: ['Iogurte natural integral sem lactose'], // só quando a pessoa não pode o comum
  whey: ['Whey protein concentrado', 'Queijo cottage', 'Proteína isolada de soja (pó)'],
  lean: ['Peito de frango desfiado', 'Peito de peru fatiado', 'Ovo inteiro cozido', 'Whey protein concentrado'],
  cottage: ['Queijo cottage', 'Queijo minas frescal', 'Ricota'],
  bread: ['Pão de forma integral', 'Pão francês', 'Goma de tapioca', 'Cuscuz de milho cozido'],
  tapioca: ['Goma de tapioca', 'Pão de forma integral', 'Cuscuz de milho cozido'],
  egg: ['Ovo mexido', 'Ovo inteiro cozido'],
  // quando a pessoa não come carne, peixe ou ovo (vegetariano, vegano, alergia)
  protVeg: ['Proteína texturizada de soja (seca)', 'Tofu', 'Ovo inteiro cozido', 'Grão-de-bico cozido', 'Lentilha cozida'],
  clara: ['Clara de ovo cozida'],
  oil: ['Azeite de oliva'],
  nut: ['Castanha de caju', 'Mix de castanhas', 'Amendoim cru', 'Pasta de amendoim integral'],
};
const GEN_PROC = new Set(['Whey protein concentrado', 'Proteína isolada de soja (pó)', 'Proteína texturizada de soja (seca)', 'Peito de peru fatiado', 'Pão de forma integral', 'Atum em conserva (água)']);
/* para o plano fechar os micronutrientes (Gian 02/01/2027: "o ideal é que o plano gere um bom"): só entram quando falta algum.
   GEN_MI = opções a mais para o mesmo lugar do prato; GEN_MAIS = o que pode entrar a mais em cada tipo de refeição [nome, gramas] */
const GEN_MI = {
  // espinafre só refogado, no lugar do legume e uma vez no dia: o cálcio e o ferro dele o corpo aproveita pouco
  leaf: ['Agrião', 'Rúcula', 'Couve manteiga crua'],
  veg: ['Couve refogada', 'Espinafre refogado', 'Abóbora cabotiá cozida', 'Quiabo cozido', 'Vagem cozida'],
  bean: ['Feijão preto cozido', 'Grão-de-bico cozido'],
  fruit: ['Goiaba vermelha', 'Manga', 'Kiwi'],
  yog: ['Iogurte natural desnatado'],
  lean: ['Tofu'],
};
const GEN_MAIS = {
  main: [['Couve refogada', 60]],
  bf: [['Leite desnatado', 200], ['Leite semidesnatado', 200], ['Leite desnatado sem lactose', 200], ['Chia', 10], ['Linhaça', 10]],
  snack: [['Leite desnatado', 200], ['Leite semidesnatado', 200], ['Leite desnatado sem lactose', 200], ['Chia', 10], ['Linhaça', 10], ['Semente de abóbora', 15], ['Goiaba vermelha', 100]],
};
// quanto pode crescer uma porção fixa (feijão, legumes, folhas, fruta, iogurte) para fechar os micronutrientes
const GEN_MAX = {leaf: 80, veg: 150, bean: 140, yog: 200, yogSL: 200};
// lê a tela de horários e monta o rascunho
function planGenerate() {
  const all = [];
  for (let i = 0; i < sheetCtx.n; i++) { const t = toMin($('#pgm-t-' + i).value); if (t == null) continue; all.push({t, name: $('#pgm-n-' + i).value.trim() || mealNameAt(t), off: !$('#pgm-on-' + i).checked}); }
  if (all.filter(m => !m.off).length < 2) { toast('Deixe pelo menos 2 refeições'); return; }
  sheetCtx.chosen = all.sort((a, b) => a.t - b.t);
  planGenBuild(); planGenPreview();
}
function planGenBuild() {
  const g = sheetCtx.gen, from = sheetCtx.from, seed = sheetCtx.seed || 0;
  const chosen = sheetCtx.chosen.filter(m => !m.off);
  // reaproveita os ids das refeições atuais na ordem, para o que já foi registrado hoje continuar no lugar
  const oldIds = pmeals(planFor(from)).map(m => m.id);
  const meals = chosen.map((m, i) => ({id: oldIds[i] || 'm' + uid(), name: `${hm(m.t)} · ${m.name}`}));
  const T = genTargets(g), tdee = T.tdee, k = T.k, P = T.P, G = T.G, C = T.C;
  // tipo de cada refeição: a primeira é café; as mais perto de 12h30 e 19h30 são almoço e jantar; o resto é lanche
  const kind = {};
  meals.forEach((m, i) => kind[m.id] = i === 0 ? 'bf' : 'snack');
  const near = (h, used) => { let b = null, bd = 1e9; meals.forEach((m, i) => { if (!i || used.includes(m.id)) return; const t = mealTime(m), d = t == null ? (/almo/i.test(m.name) && h < 900 ? 0 : /jant/i.test(m.name) && h > 900 ? 0 : 500 + i) : Math.abs(t - h); if (d < bd) { bd = d; b = m.id; } }); return b; };
  const named = meals.filter((m, i) => i && /almo|jant/i.test(m.name)).map(m => m.id);
  const mains = named.length ? named.slice(0, 2) : []; if (!named.length) for (const h of [750, 1170]) { const id = near(h, mains); if (id && meals.length > 2) mains.push(id); }
  mains.forEach(id => kind[id] = 'main');
  const wt = {bf: 1, main: 1.4, snack: 0.7}, wsum = meals.reduce((t, m) => t + wt[kind[m.id]], 0);
  // carbo: mais nas refeições de 1 a 3h30 antes do treino e nas até 2h30 depois (recuperação)
  const trm = toMin(g.tr), nearTr = m => { const t = mealTime(m); if (trm == null || t == null) return false; const d = t - trm; return (d >= -210 && d <= -60) || (d >= 0 && d <= 150); };
  const wc = m => wt[kind[m.id]] * (nearTr(m) ? 1.5 : 1), wcsum = meals.reduce((t, m) => t + wc(m), 0);
  const FM = {}, F = n => FM[n] ||= food('b:' + slug(n)) || allFoods().find(f => f.n === n); // guardado: a conta pergunta milhares de vezes
  const rq = q => q >= 20 ? Math.round(q / 5) * 5 : Math.round(q);
  // tira o que a pessoa não come; "gerar de novo" gira a ordem para variar a opção principal
  let slot = 0;
  const prio = g.prio || 'meio';
  // a escolha da pessoa (Gian 28/12: ela decide o principal ao montar o plano) vai na frente e não gira
  const pick = sheetCtx.pick || {}, gname = l => Object.keys(GEN).find(k => GEN[k] === l) || '';
  // o principal é "o básico do básico (alimentos in natura)" (Gian 02/01): pó, embutido e pão de pacote só entram se faltar
  // (menos na lista de quem não come carne nem ovo: sem a soja texturizada, os macros não fecham)
  const gproc = list => list === GEN.protVeg ? new Set() : GEN_PROC, basico = (l, X) => [...l.filter(n => !X.has(n)), ...l.filter(n => X.has(n))];
  const L = (list, key, pk) => { const ok0 = prioSort(list.filter(n => { const f = F(n); return f && !avoided(f.id) && !hardHere(f) && !(allergyOn() && isDish(f)); }), key, prio, F), X = gproc(list), ok = basico(ok0, X), nb = ok.filter(n => !X.has(n)).length || ok.length; const r = ok.length ? (seed * (slot++ + 1)) % nb : 0; const rot = [...ok.slice(r, nb), ...ok.slice(0, r), ...ok.slice(nb)], gone = n => { const f = F(n); return !!f && outOf(f.id); }, l0 = [...rot.filter(n => !gone(n)), ...rot.filter(gone)]; if (pk && pick[pk] && (ok.includes(pick[pk]) || (GEN_MI[gname(list)] || []).includes(pick[pk]) && !avoided(F(pick[pk]).id))) { const l = [pick[pk], ...l0.filter(n => n !== pick[pk])]; l.def = l0[0]; return l; } return l0; };
  const out = {}, built = []; let snackN = 0;
  // proteína quase igual em todas as refeições (uns 0,4 g/kg em cada, Schoenfeld e Aragon 2018): antes o café e os
  // lanches ficavam com 13 a 17 g e o almoço e o jantar com tudo
  const pw = m => kind[m.id] === 'main' ? 1.1 : 1, psum = meals.reduce((t, m) => t + pw(m), 0);
  meals.forEach((m, mi) => {
    const share = wt[kind[m.id]] / wsum, tg = {p: P * pw(m) / psum, c: C * wc(m) / wcsum, g: G * share};
    // itens fixos (folhas, legumes, feijão, iogurte, fruta) e variáveis (proteína, carbo, gordura).
    // As variáveis são acertadas juntas, uma de cada vez, até os três macros baterem (cada uma resolve o seu macro).
    const items = [];
    const pkOf = l => mi + '|' + gname(l), picked = (pk, list) => !!pick[pk] && list[0] === pick[pk];
    const fix = (list0, q, key) => { const pk = pkOf(list0), list = L(list0, key, pk); if (list.length && q > 0) items.push({list, q, key, fixed: true, pk, picked: picked(pk, list), def: list.def}); };
    const vary = (list0, key, min, max, keep) => { let pk = pkOf(list0), list = L(list0, key, pk), pv = false; if (!list.length && key === 'p' && keep) { pk = pkOf(GEN.protVeg); list = L(GEN.protVeg, key, pk); pv = true; } if (list.length) items.push({list, q: 0, key, min, max, keep, pk, picked: picked(pk, list), def: list.def, ...(pv ? {minP: min * 0.25, maxP: max * 0.25} : {})}); };
    const kd = kind[m.id];
    if (kd === 'main') { fix(GEN.leaf, 50, 'k'); fix(GEN.veg, 100, 'k'); fix(GEN.bean, 80, 'c'); vary(GEN.protMain, 'p', 80, 250, true); vary(GEN.carbMain, 'c', 30, 350); vary(GEN.oil, 'g', 2, 15); }
    else if (kd === 'bf') { fix(GEN.fruit, 80, 'c'); vary(GEN.protBf, 'p', 50, 150, true); vary(GEN.clara, 'p', 30, 150); vary(GEN.carbBf, 'c', 15, 100); vary(GEN.nut, 'g', 8, 30); }
    else {
      // lanches variados: iogurte com fruta e whey; pão com queijo; à noite, tapioca com ovo
      const n = snackN++, late = (mealTime(m) ?? 0) >= 20 * 60 || /ceia/i.test(m.name);
      if (late) { vary(GEN.egg, 'p', 50, 150); vary(GEN.clara, 'p', 30, 150); vary(GEN.tapioca, 'c', 15, 60); vary(GEN.nut, 'g', 8, 30); }
      else if (n % 2 === 0) { fix(L(GEN.yog, 'p').length ? GEN.yog : GEN.yogSL, 170, 'p'); vary(GEN.fruit, 'c', 60, 200); vary(GEN.whey, 'p', 15, 40); if (items.length && items[items.length - 1].key === 'p') items[items.length - 1].leve = [40, 150]; vary(GEN.nut, 'g', 8, 30); }
      else { vary(GEN.cottage, 'p', 30, 80); vary(GEN.lean, 'p', 15, 90); vary(GEN.bread, 'c', 20, 80); fix(GEN.fruit, 80, 'c'); vary(GEN.nut, 'g', 8, 30); }
    }
    built.push({m, tg, items});
  });
  // mínimos quadrados em kcal (proteína pesa mais): cada item variável vai para a quantidade que mais aproxima
  // os três macros ao mesmo tempo, sem passar dos limites práticos (abaixo do mínimo, sai da refeição)
  const WM = {p: 8, c: 4, g: 9}, WPX = 3, sumOf = (items, mm) => items.reduce((t, x) => t + F(x.list[0])[mm] * x.q / 100, 0);
  // limites do item em gramas de alimento (proteína vegetal: em gramas de proteína, até 400 g de alimento)
  const lims = x => { const d = (F(x.list[0]).p || 0) / 100; return x.leve && d < 0.4 ? x.leve : x.minP && d ? [Math.min(400, x.minP / d), Math.min(400, x.maxP / d)] : [x.min, x.max]; };
  const opt = ({items, tg}) => {
    for (const x of items) if (!x.fixed) x.q = 0;
    for (let it = 0; it < 60; it++) for (const x of items) {
      if (x.fixed) continue;
      const f0 = F(x.list[0]), a = {}, rest = {};
      for (const mm of ['p', 'c', 'g']) { a[mm] = f0[mm] / 100; rest[mm] = sumOf(items, mm) - a[mm] * x.q; }
      const solve = wp => { let num = 0, den = 0; for (const mm of ['p', 'c', 'g']) { const w = mm === 'p' ? wp : WM[mm]; num += w * w * a[mm] * (tg[mm] - rest[mm]); den += w * w * a[mm] * a[mm]; } return den ? num / den : 0; };
      let q = solve(WM.p);
      // proteína é piso: passar dela pesa pouco, para a carne mínima e a proteína do macarrão não tirarem o carbo do prato
      if (a.p && rest.p + a.p * q > tg.p) { const q2 = solve(WPX); q = rest.p + a.p * q2 >= tg.p ? q2 : (tg.p - rest.p) / a.p; }
      // a carne do almoço e do jantar nunca sai nem fica migalha (o macarrão também tem proteína, e ela sumia)
      const [mn, mx] = lims(x); x.q = q < mn * 0.6 && !x.keep ? 0 : Math.min(mx, Math.max(mn, q));
    }
  };
  built.forEach(opt);
  // se alguma refeição bateu no limite das porções e o dia ficou abaixo da meta: primeiro troca o principal
  // por uma opção mais densa da mesma lista (arroz no lugar de batata-doce), depois passa a falta para as
  // refeições que ainda têm espaço (Gian 22/12: o plano de 3.250 kcal saía com 2.868)
  // Proteína é piso (Gian, v83 e v84): a carne do almoço e do jantar tem pelo menos 80 g e cada refeição fica com
  // proteína parecida, então o que passa da meta por causa disso não sai dos lanches. As calorias dessa proteína a mais
  // saem do carbo (como na meta, o carbo é o que sobra), e o que passa da meta de carbo e gordura sai das refeições que
  // ainda podem diminuir. Antes o plano de 3.250 kcal saía com 3.456 (P 178 para meta 126).
  const dayTot = () => { const t = {p: 0, c: 0, g: 0}; for (const b of built) for (const mm in t) t[mm] += sumOf(b.items, mm); return t; };
  let overP = 0;
  for (let pass = 0; pass < 4; pass++) {
    const tot = dayTot();
    overP = Math.max(0, tot.p - P);
    const Tm = {p: P, c: Math.max(C * 0.5, C - overP), g: G};
    const short = Object.fromEntries(Object.keys(tot).map(mm => [mm, Tm[mm] - tot[mm]]));
    if (!Object.keys(short).some(mm => Math.abs(short[mm]) > Tm[mm] * 0.03 && (mm !== 'p' || short[mm] > 0))) break;
    // no limite e faltando: troca por uma opção mais densa da mesma lista; com proteína de sobra, conta o carbo sem
    // a proteína que ele traz (mandioca ou arroz antes do macarrão)
    for (const b of built) for (const x of b.items) if (!x.fixed && !x.picked && x.q >= lims(x)[1] && short[x.key] > 0 && x.list.length > 1) {
      // a primeira na ordem da lista que for bem mais densa (e não sempre a mais densa), para variar entre os dias
      const dens = n => (F(n)[x.key] || 0) - (overP > P * 0.03 && x.key !== 'p' ? F(n).p || 0 : 0), best = x.list.find(n => dens(n) > dens(x.list[0]) * 1.1 && !outOf(F(n).id));
      if (best) x.list = [best, ...x.list.filter(n => n !== best)];
    }
    for (const mm of Object.keys(short)) {
      if (Math.abs(short[mm]) <= Tm[mm] * 0.03) continue;
      if (short[mm] > 0) {
        const room = b => b.items.reduce((t, x) => t + (!x.fixed && x.key === mm ? Math.max(0, lims(x)[1] - x.q) * (F(x.list[0])[mm] || 0) / 100 : 0), 0);
        const all = built.reduce((t, b) => t + room(b), 0); if (!all) continue;
        for (const b of built) b.tg[mm] += short[mm] * room(b) / all;
      } else if (mm !== 'p') {
        // passou: tira das refeições em que o item desse macro ainda pode diminuir
        const room = b => b.items.reduce((t, x) => t + (!x.fixed && x.key === mm && x.q > 0 ? Math.max(0, x.q - lims(x)[0]) * (F(x.list[0])[mm] || 0) / 100 : 0), 0);
        const all = built.reduce((t, b) => t + room(b), 0); if (!all) continue;
        for (const b of built) b.tg[mm] = Math.max(0, b.tg[mm] + Math.max(short[mm], -all) * room(b) / all);
      }
    }
    built.forEach(opt);
  }
  // micronutrientes (Gian 23/12: "escolhendo como principal os alimentos que ajudem a fechar isso"): troca o principal
  // de um item por outra opção do topo da mesma lista (fruta por fruta, legume por legume) quando o dia sobe bem nas
  // metas, sem estragar os macros da refeição. Em menor preço, a troca pode custar no máximo uns R$ 0,60 a mais no dia.
  {
    const MG = microGoals(), MKS = MORD.filter(k => k !== 'vd'), depth = prio === 'nutri' ? 6 : 4;
    const mCost = b => b.items.reduce((t, x) => { const v = genPrice(F(x.list[0]).id); return t + (v == null ? 0 : v * x.q / 100); }, 0);
    const mealMi = b => { const v = Object.fromEntries(MK.map(k => [k, 0])); for (const x of b.items) { const mi = x.q > 0 && microOf(F(x.list[0])); if (mi) for (const k of MK) v[k] += (mi[k] || 0) * x.q / 100; } return v; };
    const adq = (v, k) => Math.min(1, v[k] / MG[k]) * (k === 'fib' ? 2 : 1);
    const miScore = v => MKS.reduce((t, k) => t + (k === 'na' ? -2 * Math.max(0, v.na / MG.na - 1) : adq(v, k)), 0);
    const mErr = b => ['p', 'c', 'g'].reduce((t, mm) => t + Math.abs(sumOf(b.items, mm) - b.tg[mm]) * (mm === 'g' ? 9 : 4), 0);
    const mv = built.map(mealMi), dayV = () => Object.fromEntries(MK.map(k => [k, mv.reduce((t, v) => t + v[k], 0)]));
    for (let n = 0; n < 6; n++) {
      const v0 = dayV(), s0 = miScore(v0); let best = null;
      built.forEach((b, bi) => {
        const e0 = mErr(b), c0 = mCost(b), save = b.items.map(x => [x.list, x.q]);
        b.items.forEach((x, xi) => {
          if (x.miDone || x.picked) return;
          for (let j = 1; j < Math.min(depth, x.list.length); j++) {
            if (outOf(F(save[xi][0][j]).id)) continue;
            const l0 = save[xi][0]; x.list = [l0[j], ...l0.filter((_, i) => i !== j)];
            // item fixo (a fruta do café) troca pela mesma quantidade do macro principal, até 2,5 vezes em gramas
            if (x.fixed && x.key !== 'k') { const d0 = F(l0[0])[x.key] || 0, d1 = F(l0[j])[x.key] || 0; if (d0 && d1) x.q = rq(Math.min(save[xi][1] * 2.5, save[xi][1] * d0 / d1)); }
            opt(b);
            if (mErr(b) <= Math.max(e0 * 1.15, e0 + 40) && (prio !== 'preco' || mCost(b) <= c0 + 0.6)) {
              const vb = mealMi(b), v1 = Object.fromEntries(MK.map(k => [k, v0[k] - mv[bi][k] + vb[k]])), gain = miScore(v1) - s0;
              if (gain > 0.12 && (!best || gain > best.gain)) best = {bi, xi, list: x.list, q: x.fixed ? x.q : null, gain, v1};
            }
            b.items.forEach((y, yi) => { y.list = save[yi][0]; y.q = save[yi][1]; });
          }
        });
      });
      if (!best) break;
      const b = built[best.bi], x = b.items[best.xi]; x.list = best.list; if (best.q != null) x.q = best.q; opt(b); x.miDone = true; mv[best.bi] = mealMi(b);
      let kb = null, db = 0; for (const k of MKS) { if (k === 'na') continue; const d = adq(best.v1, k) - adq(v0, k); if (d > db) { db = d; kb = k; } }
      if (kb) x.mi = kb;
    }
    // ainda falta algum? Passa da troca simples: outras opções para o mesmo lugar do prato, porção maior de feijão, legume e
    // folha, e até 3 alimentos a mais no dia. Cada passo é o que mais diminui a falta sem tirar os macros do lugar
    const gapK = MKS.filter(k => k !== 'na'), falta = v => gapK.reduce((t, k) => { const d = Math.max(0, 1 - v[k] / MG[k]); return t + d + 3 * d * d; }, 0) + 3 * Math.max(0, v.na / MG.na - 1);
    const podeMi = n => { const f = F(n); return f && !avoided(f.id) && !hardHere(f) && !(allergyOn() && isDish(f)) && !outOf(f.id); };
    const e1 = built.map(mErr), pkn = x => (x.pk || '').split('|')[1]; let mais = 0;
    const foto = b => b.items.map(x => [x, x.list, x.q]), volta = (b, ph) => { b.items = ph.map(([x, l, q]) => { x.list = l; x.q = q; return x; }); };
    const passos = b => { // cada passo muda a refeição e diz em que item mexeu
      const out = [], pl = n => n.split(' ')[0], ver = /^(Couve|Espinafre|Iogurte|Ovo|Feijão)$/; // couve crua e refogada no mesmo prato é repetir
      const tem = (n, y) => b.items.some(x => x !== y && x.q > 0 && (x.list[0] === n || ver.test(pl(n)) && pl(x.list[0]) === pl(n))) || /^Espinafre/.test(n) && built.some(c => c.items.some(x => x !== y && /^Espinafre/.test(x.list[0])));
      for (const x of b.items) {
        if (x.extra || !(x.q > 0)) continue;
        const nm = pkn(x), X = GEN_PROC;
        if (!x.picked) for (const n of new Set([...x.list.slice(1), ...(GEN_MI[nm] || [])])) if (n !== x.list[0] && !tem(n, x) && !X.has(n) && podeMi(n)) out.push(() => {
          const q0 = x.q, f0 = F(x.list[0]), f1 = F(n); x.list = [n, ...x.list.filter(y => y !== n)];
          if (x.fixed && x.key !== 'k' && f0[x.key] && f1[x.key]) x.q = rq(Math.min(q0 * 1.6, 200, q0 * f0[x.key] / f1[x.key]));
          return x;
        });
        const mx = x.fixed && GEN_MAX[nm]; if (mx && x.q < mx) out.push(() => { x.q = Math.min(mx, x.q + (nm === 'leaf' ? 15 : 30)); return x; });
      }
      if (mais < 3 && !b.items.some(x => x.extra)) for (const [n, q] of GEN_MAIS[kind[b.m.id]]) {
        if (tem(n) || !podeMi(n) || /sem lactose/.test(n) && podeMi('Leite desnatado') || /^Leite/.test(n) && b.items.some(x => /^Iogurte/.test(x.list[0]))) continue;
        out.push(() => { const x = {list: [n], q, key: 'k', fixed: true, extra: 1}; b.items = [...b.items, x]; return x; });
      }
      return out;
    };
    for (let n = 0; n < 14; n++) {
      const v0 = dayV(), s0 = falta(v0); if (!gapK.some(k => v0[k] < MG[k])) break;
      let best = null;
      built.forEach((b, bi) => {
        const ph = foto(b), c0 = mCost(b), ne = ph.length;
        for (const go of passos(b)) {
          const x = go(); opt(b);
          if (!b.items.some(y => y.picked && !(y.q > 0)) && mErr(b) <= Math.max(e1[bi] * 1.15, e1[bi] + 40) && (prio !== 'preco' || mCost(b) <= c0 + 0.6)) {
            const vb = mealMi(b), v1 = Object.fromEntries(MK.map(k => [k, v0[k] - mv[bi][k] + vb[k]])), gain = s0 - falta(v1) - (b.items.length > ne ? 0.06 : 0);
            if (gain > 0.02 && (!best || gain > best.gain)) best = {bi, x, ph: foto(b), gain, v1};
          }
          volta(b, ph);
        }
      });
      if (!best) break;
      const b = built[best.bi]; volta(b, best.ph); mv[best.bi] = mealMi(b); if (best.x.extra) mais++;
      let kb = null, db = 0; for (const k of gapK) { const d = Math.min(1, best.v1[k] / MG[k]) - Math.min(1, v0[k] / MG[k]); if (d > db) { db = d; kb = k; } }
      if (kb) best.x.mi = kb;
    }
  }
  {
    const mErr = b => ['p', 'c', 'g'].reduce((t, mm) => t + Math.abs(sumOf(b.items, mm) - b.tg[mm]) * (mm === 'g' ? 9 : 4), 0);
    for (const b of built) {
      // a própria escolha do app às vezes erra a refeição em uns 20%: a tolerância acompanha o tamanho da refeição
      const e0 = mErr(b), save = b.items.map(x => [x.list, x.q]), tol = Math.max(e0 + 40, 80, (b.tg.p * 4 + b.tg.c * 4 + b.tg.g * 9) * 0.25);
      b.items.forEach((x, xi) => {
        x.alts = [];
        if (!(x.q > 0)) return;
        const l0 = save[xi][0];
        for (let j = 1; j < Math.min(7, l0.length); j++) {
          x.list = [l0[j], ...l0.filter((_, i) => i !== j)];
          if (x.fixed && x.key !== 'k') { const d0 = F(l0[0])[x.key] || 0, d1 = F(l0[j])[x.key] || 0; if (d0 && d1) x.q = Math.min(save[xi][1] * 2.5, save[xi][1] * d0 / d1); }
          opt(b);
          // fecha a meta: erro da refeição perto do atual, ou pequeno de todo jeito (assim dá para voltar à anterior)
          if (x.q > 0 && mErr(b) <= tol) x.alts.push(l0[j]);
          b.items.forEach((y, yi) => { y.list = save[yi][0]; y.q = save[yi][1]; });
        }
        // o que o app tinha posto antes da escolha fica sempre entre as opções, para dar para voltar
        if (x.picked && x.def && x.def !== l0[0] && !x.alts.includes(x.def)) x.alts.unshift(x.def);
      });
    }
  }
  // o que o app pôs em cada lugar, para a pessoa poder voltar depois de escolher outro
  for (const {items} of built) for (const x of items) { const was = (sheetCtx.def ||= {}); if (!x.pk) continue; if (!x.picked) was[x.pk] = x.list[0]; else if (was[x.pk] && was[x.pk] !== x.list[0] && x.alts && !x.alts.includes(was[x.pk]) && !avoided(F(was[x.pk]).id)) x.alts.unshift(was[x.pk]); }
  const choices = {};
  for (const {m, items} of built) {
    for (const x of items) x.q = rq(x.q);
    for (let i = items.length - 1; i >= 0; i--) if (!(items[i].q > 0)) items.splice(i, 1);
    // substituições: mesma quantidade do macro principal do item (kcal para folhas e legumes)
    out[m.id] = items.map((x, i) => {
      const f0 = F(x.list[0]), key = x.key, v0 = f0[key] * x.q;
      // só o principal (Gian 22/12): as trocas são calculadas na hora, no dia a dia, as parecidas primeiro
      if (x.alts && x.alts.length) choices[`${m.id}-g${i}`] = {pk: x.pk, alts: x.alts, picked: x.picked};
      return {id: `${m.id}-g${i}`, opts: [{f: f0.id, q: x.q}], ...(x.mi ? {mi: x.mi} : {})};
    });
  }
  // choices fica só no rascunho (planGenUse tira): o plano guarda só o principal
  sheetCtx.draft = {id: 'p' + uid(), from, name: 'Gerado em ' + shortDate(todayISO()), u: now(), meals: out, mealsCfg: meals, gen: {k, p: P, c: C, g: G, tdee: Math.round(tdee), prio}, choices};
}
// rascunho: a pessoa vê tudo e confirma (ou ajusta e gera de novo) antes de salvar
const GEN_NOTE = 'Este plano é uma sugestão calculada por regras automáticas, com o que você informou. Nenhum nutricionista ou médico avaliou o seu caso. Ele não trata doenças e não substitui consulta. Se você tem alguma condição de saúde, fale com um profissional antes de mudar a alimentação.';
const isGenPlan = P => !!(P && (P.gen || /^Gerado em/.test(P.name || '')));
function planGenPreview() {
  if (wizOn()) { // no cadastro: volta para a tela do passo, já com o plano novo
    wizGen = sheetCtx; genFill(); wizGen.sig = wizSig(); sheetCtx = null;
    closeSheet(true); wizManual.diet = false; render(); return;
  }
  openSheet(genPreviewHtml(sheetCtx.draft));
}
function genPreviewHtml(v, first) {
  const tot = v.mealsCfg.reduce((t, m) => (v.meals[m.id] || []).reduce((a, it) => { const f = food(it.opts[0].f); return f ? addM(a, macrosOf(f, it.opts[0].q)) : a; }, t), ZERO);
  return `<h2>${first ? 'Seu plano está pronto' : 'Seu plano'}</h2>
    <div class="plan-sum"><b>${fmt0(tot.k)}</b> kcal · ${LM.p} ${fmt0(tot.p)} · ${LM.c} ${fmt0(tot.c)} · ${LM.g} ${fmt0(tot.g)} g</div>
    ${(() => { let t = 0, miss = 0; for (const its of Object.values(v.meals)) for (const it of its) { const pr = genPrice(it.opts[0].f); if (pr == null) miss++; else t += pr * it.opts[0].q / 100; }
      return t && pricesOn() ? `<div class="small muted" style="margin-bottom:6px">Custo estimado: <b>${fmtR(t)}</b> por dia, uns ${fmtR(t * 30, 0)} por mês. Prioridade: ${GEN_PRIO.find(x => x[0] === (v.gen.prio || 'meio'))[1].toLowerCase()}.</div>` : ''; })()}
    ${tot.k < v.gen.k * 0.95 ? `<div class="small" style="margin-bottom:8px;color:var(--warn)">Ficou ${fmt0(v.gen.k - tot.k)} kcal abaixo da meta. Para chegar lá, acrescente uma refeição em <b>Mudar horários</b>.</div>` : ''}
    ${tot.p > v.gen.p * 1.1 ? `<div class="small muted" style="margin-bottom:6px">A proteína ficou ${fmt0(tot.p - v.gen.p)} g acima da meta, com menos carbo no lugar.</div>` : ''}
    ${(() => { const t = microLine(v), b = t && restrOn().includes('vegano') && planMicro(v).v.b12 < microGoals().b12 * 0.7; return t ? `<div class="small muted" style="margin-bottom:6px">${esc(t)}${b ? ' ' + B12_VEG : ''}</div>` : ''; })()}
    <div class="small muted" style="margin-bottom:10px">Meta: ${fmt0(v.gen.k)} kcal · ${LM.p} ${v.gen.p} · ${LM.c} ${v.gen.c} · ${LM.g} ${v.gen.g} g. Toque num alimento para trocar. No ×, sai o que você não come.</div>
    ${v.mealsCfg.map(m => `<div class="gp-meal"><h3>${esc(m.name)}</h3>${(v.meals[m.id] || []).map(it => { const f = food(it.opts[0].f); if (!f) return ''; const ch = (v.choices || {})[it.id], open = ch && v.openIt === it.id;
      const why = ch && ch.picked ? '<em class="gp-mi">escolha sua</em>' : outOf(f.id) ? '<em class="gp-mi">acabou na despensa</em>' : it.mi && microOn() ? `<em class="gp-mi">${miPor(it.mi)}</em>` : '';
      return `<div class="gp-it${open ? ' open' : ''}">${ch ? `<button class="gp-pick" data-action="plan-gen-pick" data-it="${it.id}" aria-expanded="${open}">${esc(f.n)}<i class="gp-ar" aria-hidden="true"></i>${why}</button>` : `<span>${esc(f.n)}${why}</span>`}<b>${fmt0(it.opts[0].q)} g</b>${ch ? `<small class="gp-t">${icon('troca')}</small>` : '<small></small>'}<button class="x-btn" data-action="plan-gen-no" data-f="${esc(f.id)}" aria-label="Não como ${esc(f.n)}">×</button></div>
        ${open ? `<div class="gp-alts"><div class="small muted">No lugar de ${esc(f.n.toLowerCase())}:</div><div class="chips">${ch.alts.map(n => { const a = genFood(n); return a ? `<button class="chip" data-action="plan-gen-alt" data-pk="${esc(ch.pk)}" data-n="${esc(n)}">${esc(a.n)}${outOf(a.id) ? ' <small>acabou</small>' : ''}</button>` : ''; }).join('')}</div></div>` : ''}`; }).join('')}</div>`).join('')}
    ${(() => { const n = Object.values(cardGen(v, v.mealsCfg)).reduce((a, l) => a + l.length, 0); return n ? `<div class="small muted" style="margin-bottom:10px">O plano já vem com ${n} ${n === 1 ? 'variação' : 'variações'} de refeição, em <b>Plano › Cardápio</b>.</div>` : ''; })()}
    <div class="gen-ask"><b>Ficou bom?</b> Os horários funcionam e a comida está a seu gosto?</div>
    <div class="small muted gen-note">${esc(GEN_NOTE)}</div>
    <button class="btn primary wide" data-action="plan-gen-use">Sim, usar este plano</button>
    <div class="row wrap" style="margin-top:8px;gap:8px;justify-content:center">
      <button class="btn soft sm" data-action="plan-gen-again">Trocar os alimentos</button>
      <button class="btn soft sm" data-action="plan-gen-times">Mudar horários</button>
      <button class="btn soft sm" data-action="plan-gen">Mudar dados</button>
      <button class="btn soft sm" data-action="plan-gen-avoid">O que não como</button>
    </div>`;
}
const genFood = n => food('b:' + slug(n)) || allFoods().find(f => f.n === n);
function planGenUse() {
  const v = sheetCtx.draft; if (!v) return;
  delete v.choices; delete v.openIt;
  (S.planVers ||= []).push(v); S.plan.u = now(); S.settings.u = now(); rotatePlans(); cur.planV = v.id;
  if (wizOn()) { wizGen = null; S.settings.wiz++; save(); closeSheet(true); render(); scrollTo(0, 0); toast('Plano salvo'); return; }
  save(); closeSheet(); render();
  toast(v.from > todayISO() ? `Plano salvo: começa em ${shortDate(v.from)} (Plano › Meu plano)` : 'Plano salvo em Plano › Meu plano');
}
const planEdit = {}, planOpen = {};
// troca o principal de um item do plano (Gian 02/01: "qualquer troca seja possível"). O que estava ajustado de hoje em diante para o alimento antigo volta para a porção nova
function planSet(mid, iid, fid, q) {
  const P = editPlan(), it = findPlanItem(mid, iid, P), f = food(fid); if (!it || !f || !(q > 0)) return;
  const t = todayISO(), opts = JSON.stringify(it.opts), was = it.was, adj = [];
  if (P === S.plan) for (const [d, v] of Object.entries(S.days)) if (d >= t && v.adj && v.adj[iid] > 0 && !(v.adjO || {})[iid]) { adj.push([v, v.adj[iid], (v.adjU || {})[iid]]); delete v.adj[iid]; if (v.adjU) delete v.adjU[iid]; v.u = now(); }
  it.opts[0] = {f: fid, q}; delete it.was;
  const end = () => { S.plan.u = now(); compMemo = {}; save(); };
  end(); for (const k in openSubs) if (k.startsWith('plan:')) delete openSubs[k];
  if (!$('#sheet').hidden) closeSheet(true); render();
  toast(`${f.n} agora está no plano`, () => { it.opts = JSON.parse(opts); if (was) it.was = was; for (const [v, a, u] of adj) { v.adj[iid] = a; if (u != null) (v.adjU ||= {})[iid] = u; v.u = now(); } end(); render(); });
}
/* ---------- cardápio (Gian 02/01/2027) ----------
   "Uma nova feature de cardápio que já mostre as variações das respectivas refeições batendo os mesmos macros e micros."
   A 1 é a refeição do plano (o básico, para todos). As outras (até 5) saem dos modelos de cardapio.js, com as gramas
   acertadas para os macros daquela refeição e sem o que a pessoa não come. Nada é guardado: a conta é sempre a mesma
   para o mesmo plano, e muda junto quando o plano ou o "Não como" mudam. No dia, a escolhida entra como itens por marcar
   (extra com cv) e os do plano ficam em 0, então diário, sugestões e lista de compras já contam com ela.
   day.card[refeição] = {v: modelo, n: nome}. */
const CARD_MAX = 5;
const CARD_KEEP = f => /^(omega|creatina)|capsula/.test(norm(f.n)) || foodCat(f) === 'bebida' && f.k < 15; // suplemento e café ficam como estão
const cardTol = T => ({k: Math.max(25, T.k * 0.06), p: Math.max(3, T.p * 0.1), c: Math.max(5, T.c * 0.1), g: Math.max(2.5, T.g * 0.15)});
const cardSum = l => l.reduce((t, x) => addM(t, macrosOf(x.f, x.q)), ZERO);
const cardKind = (m, i) => { const n = norm(m.name), t = mealTime(m); return /almoc|jantar/.test(n) ? 'p' : /ceia/.test(n) ? 'n' : /cafe da manha|desjejum/.test(n) ? 'c' : /lanche|treino/.test(n) ? (t >= 1230 ? 'n' : 'l') : t == null ? (i ? 'l' : 'c') : t < 600 ? 'c' : t >= 690 && t < 870 || t >= 1110 && t < 1260 ? 'p' : t >= 1260 ? 'n' : 'l'; };
// acerta as gramas: mínimos quadrados nos três macros, um item de cada vez, e depois um ajuste fino já arredondado
function cardSolve(items, T, tol) {
  const M = ['p', 'c', 'g'], W = M.map(m => 1 / tol[m]), n = items.length, A = items.map(x => M.map(m => x.f[m] / 100)), q = items.map(x => x.fix ? x.q : (x.min + x.max) / 4), s = [0, 0, 0], t = M.map(m => T[m]);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) s[j] += A[i][j] * q[i];
  const set = (i, v) => { const d = v - q[i]; if (!d) return; for (let j = 0; j < 3; j++) s[j] += A[i][j] * d; q[i] = v; };
  let mv = 0;
  const pass = () => { mv = 0; for (let i = 0; i < n; i++) { const x = items[i], q0 = q[i]; if (x.fix || x.off) continue; let a = 0, b = 0; for (let j = 0; j < 3; j++) { const w = W[j] * W[j] * A[i][j]; a += w * (t[j] - s[j] + A[i][j] * q[i]); b += w * A[i][j]; } set(i, Math.min(x.max, Math.max(x.min, b ? a / b : x.min))); mv = Math.max(mv, Math.abs(q[i] - q0)); } return mv > 0.2; };
  for (let r = 0; r < 60 && pass(); r++);
  // migalha não vai para o prato: o que pode sair e ficou pouco, sai
  for (let i = 0; i < n; i++) { const x = items[i]; if (!x.fix && !x.min && q[i] * x.f.k / 100 < (x.f.k > 400 ? 15 : 25)) { x.off = 1; set(i, 0); } }
  for (let r = 0; r < 30 && pass(); r++);
  const st = i => items[i].f.k > 450 || q[i] < 20 ? 1 : 5;
  for (let i = 0; i < n; i++) if (!items[i].fix && !items[i].off) set(i, Math.max(items[i].min ? 5 : 0, Math.round(q[i] / st(i)) * st(i)));
  const err = () => { let e = 0; for (let j = 0; j < 3; j++) e += ((s[j] - t[j]) * W[j]) ** 2; return e; };
  for (let r = 0, e = err(); r < 30; r++) { let hit = false; for (let i = 0; i < n; i++) { const x = items[i]; if (x.fix || x.off) continue; for (const d of [st(i), -st(i)]) { const v = q[i] + d, o = q[i]; if (v < x.min || v > x.max || v <= 0) continue; set(i, v); const e2 = err(); if (e2 < e - 1e-9) { e = e2; hit = true; } else set(i, o); } } if (!hit) break; }
  return items.map((x, i) => ({f: x.f, q: q[i]})).filter(x => x.q > 0);
}
const cardMi = l => { const v = {}; for (const k of MORD) v[k] = 0; for (const {f, q} of l) { const mi = microOf(f); if (mi) for (const k of MORD) v[k] += (mi[k] || 0) * q / 100; } return v; };
let cardMemo = {};
function cardGen(P, ms = pmeals(P)) {
  const key = JSON.stringify([P.meals, ms, S.settings.avoid, restrOn(), (S.settings.gen || {}).sex, (S.settings.gen || {}).born, COUNTRY]);
  if (cardMemo.key === key) return cardMemo.r;
  const MG = microGoals(), ok = n => { const f = genFood(n); return f && !avoided(f.id) && !hardHere(f) && !(allergyOn() && isDish(f)) ? f : null; }, out = {}, used = new Set();
  const lst = n => (Array.isArray(n) ? n : [n]).map(ok).filter(Boolean), isFolha = f => f.k < 30 && /^(alface|rucula|agriao|acelga|chicoria|almeirao|salada|espinafre cru|couve manteiga crua|folhas|mix de folhas)/.test(norm(f.n));
  ms.forEach((m, mi) => {
    const base = (P.meals[m.id] || []).map(it => ({f: food(it.opts[0]?.f), q: it.opts[0]?.q || 0})).filter(x => x.f && x.q > 0);
    const keep = base.filter(x => CARD_KEEP(x.f)), eat = base.filter(x => !keep.includes(x)), T = cardSum(eat);
    if (T.k < 60) return;
    const kind = cardKind(m, mi), tol = cardTol(T), b0 = cardMi(eat), L = window.CARDAPIO_LADO, lado = [];
    // o prato do plano tem salada, legume ou fruta: a variação também tem, de outro tipo quando ajuda
    if (kind === 'p') for (const x of eat) { const c = foodCat(x.f), l = c === 'fruta' ? 'fruta' : c === 'vegetal' ? (isFolha(x.f) ? 'folha' : 'legume') : ''; if (l && lado.length < 4) lado.push({...x, l}); }
    const main = eat.filter(x => !lado.some(y => y.f === x.f)).sort((a, b) => b.f.p * b.q - a.f.p * a.q)[0], cand = [];
    const veg = /vegetariano|vegano/.test(restrOn().join()), melhor = (T_, ti) => { // monta o modelo, prova as opções de cada lista e fica com a que mais se aproxima
      const rows = T_.i.map(([n, a, b]) => ({l: lst(n), a, b})); if (rows.some(r => !r.l.length && (r.b == null ? false : r.a > 0))) return null;
      const R = rows.filter(r => r.l.length), sl = lado.map(x => { const l = L[x.l].map(ok).filter(Boolean); const g = l.length ? ti * 3 % l.length : 0; return {l: [...(avoided(x.f.id) ? [] : [x.f]), ...[...l.slice(g), ...l.slice(0, g)].filter(f => f !== x.f).slice(0, 3)], x}; }).filter(x => x.l.length);
      const pick = R.map(() => 0), ps = sl.map((_, i) => 0);
      const mk = () => {
        const items = R.map((r, i) => { const f = r.l[pick[i]]; return r.b == null ? {f, q: r.a, fix: 1} : {f, min: r.a, max: r.b}; }), seen = new Set(items.map(x => x.f.id));
        sl.forEach((s, i) => { const f = s.l[ps[i]]; if (seen.has(f.id) || items.some(y => norm(y.f.n).split(' ')[0] === norm(f.n).split(' ')[0])) return; seen.add(f.id); const q0 = s.x.q; items.push({f, fix: 1, q: s.x.l === 'fruta' ? Math.min(200, Math.max(50, Math.round(q0 * s.x.f.c / (f.c || 1) / 5) * 5)) : Math.min(150, Math.max(30, Math.round(q0 / 5) * 5))}); });
        const l = cardSolve(items, T, tol), t = cardSum(l), v = cardMi(l);
        const e = Math.max(...['k', 'p', 'c', 'g'].map(x => Math.abs(t[x] - T[x]) / tol[x]));
        let d = 0; for (const k of MORD) { if (k === 'vd') continue; const x = (b0[k] - v[k]) / MG[k] * (k === 'na' ? -1 : 1); if (x > 0.03) d += Math.min(x, 0.6); }
        return {l, t, v, e, j: d + 0.15 * e + (e > 1 ? 4 * e : 0)};
      };
      let best = mk();
      for (let r = 0, j0 = 1e9; r < 2 && best.j < j0 - 0.02; r++) { j0 = best.j; for (const [arr, src] of [[pick, R], [ps, sl]]) src.forEach((s, i) => { const o = arr[i]; let bi = o; for (let j = 0; j < Math.min(s.l.length, 7); j++) { if (j === o) continue; arr[i] = j; const x = mk(); if (x.j < best.j - 0.02) { best = x; bi = j; } } arr[i] = bi; }); }
      return best;
    };
    window.CARDAPIO.forEach((t, ti) => {
      if (!t.m.includes(kind)) return;
      const r = melhor(t, ti + mi); if (!r || r.e > 1) return;
      const p0 = r.l.slice().sort((a, b) => b.f.p * b.q - a.f.p * a.q)[0], c0 = r.l.slice().sort((a, b) => b.f.c * b.q - a.f.c * a.q)[0];
      // o que fica bem abaixo do principal naquela refeição (mais de um décimo da meta do dia) é dito na tela
      const low = MORD.filter(k => k !== 'na' && k !== 'vd' && (b0[k] - r.v[k]) / MG[k] > 0.1);
      const n1 = genFood(t.i[0][0][0]) ? r.l.find(x => t.i[0][0].includes(x.f.n)) : null;
      cand.push({id: 't' + slug(t.n), n: t.n.replace('#', n1 ? n1.f.n.replace(/^Queijo c/, 'C') : ''), l: [...r.l, ...keep], t: addM(r.t, cardSum(keep)), low, p0, c0, r: t.r, v: t.v, j: r.j + (used.has('t' + slug(t.n)) ? 0.25 : 0) + (t.v && !veg ? 0.8 : 0) + ti * 0.002});
    });
    // variedade: a proteína muda em relação ao plano e às outras; só depois repete a proteína com outro acompanhamento
    // primeiro as 5 mais variadas; as que sobram viram outras levas, com a mesma regra, para quem pede "Ver outras" (Gian 02/01)
    const all = [], bc = eat.slice().sort((a, b) => b.f.c * b.q - a.f.c * a.q)[0], igual = (a, b) => a && b && (a.f.id === b.f.id || sameFood(a.f, b.f));
    cand.sort((a, b) => a.j - b.j);
    for (let pg = 0; ; pg++) {
      const res = [];
      // a leva 1 usa a reserva (r) só se faltar; da 2 em diante, prato vegetal (v) só para quem é vegetariano
      for (const falta of pg ? [1] : [0, 1]) for (const nivel of [0, 1, 2]) for (const x of cand) {
        if (res.length >= CARD_MAX) break; if (res.includes(x) || all.includes(x) || (x.r && !falta) || (pg && x.v && !veg)) continue;
        const todos = [{p0: main, c0: bc}, ...res];
        if (nivel === 0 ? todos.some(y => igual(x.p0, y.p0)) : todos.some(y => igual(x.p0, y.p0) && (nivel === 1 || !res.includes(y)) && igual(x.c0, y.c0))) continue;
        res.push(x);
      }
      if (!res.length) break;
      if (!pg) res.forEach(x => used.add(x.id));
      all.push(...res.sort((a, b) => a.j - b.j).map(x => Object.assign(x, {pg})));
    }
    out[m.id] = all;
  });
  cardMemo = {key, r: out}; return out;
}
// os dias em que dá para escolher: hoje e os próximos 6, enquanto valer o mesmo plano que o diário usa
// Light (Gian 02/01): "escolher uma variação do cardápio apenas 3x por semana", com pergunta antes de gastar, e "vai renovando toda sexta à noite" (18h).
// S.settings.cardUso = {hora do uso: 1, ou 0 se foi desfeito}; mergeData junta os dos dois aparelhos. Ver não gasta, e voltar à principal também não
const cardWeek = () => { const d = new Date(), a = (d.getDay() + 2) % 7; return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (a || d.getHours() >= 18 ? a : 7), 18).getTime(); };
const cardLeft = () => { const w = cardWeek(); return Math.max(0, FREE_CARD - Object.entries(S.settings.cardUso || {}).filter(([t, v]) => v && +t >= w).length); };
function cardSpend() { // gasta um uso e devolve a função que o devolve
  const u = S.settings.cardUso ||= {}, t = now(), w = cardWeek() - 7 * 864e5; for (const k in u) if (+k < w) delete u[k];
  u[t] = 1; S.settings.u = t;
  return () => { (S.settings.cardUso ||= {})[t] = 0; S.settings.u = now(); };
}
const cardLeftTxt = n => n ? `${n === 1 ? 'resta 1' : 'restam ' + n} nesta semana` : 'sem usos nesta semana';
function cardAsk(date, m, v) {
  const n = cardLeft(), back = sheetCtx && sheetCtx.cardL, ver = `data-action="card-see" data-meal="${m.id}" data-v="${v.id}" data-d="${date}"`;
  openSheet(n ? `<h2>Usar 1 das suas variações da semana?</h2><div style="margin-top:6px"><b>${esc(v.n)}</b><div class="small muted">${esc(m.name)}, ${cardDayN(date)}</div></div>
    <div class="cd-u" aria-hidden="true">${Array.from({length: Math.max(FREE_CARD, n)}, (_, i) => `<i class="${i < n - 1 ? 'on' : i === n - 1 ? 'vai' : ''}"></i>`).join('')}</div>
    <div class="small muted" style="text-align:center">${n === 1 ? 'É a última desta semana.' : `Depois desta, ${n === 2 ? 'sobra 1' : 'sobram ' + (n - 1)}.`} Renova na sexta, às 18h.</div>
    <div class="row" style="margin-top:16px"><button class="btn" ${ver}>Agora não</button><div class="spacer"></div><button class="btn primary" data-action="card-use" data-ok="1" data-meal="${m.id}" data-v="${v.id}" data-d="${date}">Sim, usar 1</button></div>`
    : `<h2>Suas variações da semana acabaram</h2><div class="muted">No Light são ${FREE_CARD} por semana. Na sexta, às 18h, voltam a ser ${FREE_CARD}.</div>
    <div class="small muted" style="margin-top:8px">Trocar um alimento de cada vez continua livre.</div>
    ${S.demo ? '' : pqBt('card', v.id, `data-action="card-pq" data-meal="${m.id}" data-v="${v.id}" data-d="${date}"`)}
    <div class="row" style="margin-top:16px"><button class="btn" ${ver}>Voltar</button><div class="spacer"></div>${premBtn('cardapio')}</div>`);
  sheetCtx = {cardL: back};
}
// "Ver outras": mostra a próxima leva de variações daquela refeição; depois da última volta à primeira. Não mexe no que já está marcado em algum dia
const cardPgs = vs => vs.length ? vs[vs.length - 1].pg + 1 : 0;
const cardPg = (mid, vs) => { const n = cardPgs(vs); return n ? ((S.settings.cardPg || {})[mid] || 0) % n : 0; };
const cardOutras = mid => premium() || pqTem('outras', mid);
function cardMore(mid, date, sheet) {
  const vs = cardGen(S.plan)[mid] || [], n = cardPgs(vs); if (!cardOutras(mid)) return premSheet('cardapio', mid); if (n < 2) return;
  (S.settings.cardPg ||= {})[mid] = (cardPg(mid, vs) + 1) % n; S.settings.u = now(); save();
  if (sheet) { const y = $('#sheet').scrollTop; cardSheet(date, mid); $('#sheet').scrollTop = y; } else render();
}
const cardDays = () => { const t = todayISO(); return Array.from({length: 7}, (_, i) => addDays(t, i)).filter(d => planFor(d) === S.plan); };
const cardOn = date => mod('diet') && date >= todayISO() && !sugOff(date) && planFor(date) === S.plan;
const cardBase = m => ({id: '', n: 'Principal', l: (S.plan.meals[m.id] || []).map(it => ({f: food(it.opts[0]?.f), q: it.opts[0]?.q || 0})).filter(x => x.f)});
const cardDayN = d => d === todayISO() ? 'hoje' : d === addDays(todayISO(), 1) ? 'amanhã' : `${WEEKDAYS[parseISO(d).getDay()].toLowerCase()}, ${shortDate(d)}`;
// sim: a pessoa já confirmou o uso. pago: o uso saiu das moedas e não conta nos da semana
function cardUse(date, mid, id, sim, pago) {
  const m = S.settings.meals.find(x => x.id === mid), v = id ? (cardGen(S.plan)[mid] || []).find(x => x.id === id) : null; if (!m || (id && !v)) return;
  if (dayShut(date)) return premSheet('dias', date);
  const gasta = v && !premium(); if (gasta && ((getDay(date).card || {})[mid] || {}).v === id) return;
  if (gasta && !pago && (!sim || !cardLeft())) return cardAsk(date, m, v);
  if (gasta && pago && !pqGasta(PQ_USO.card.q, 'card', id)) return;
  const volta = gasta ? pago ? pqVolta() : cardSpend() : null;
  const before = JSON.stringify(getDay(date));
  editDay(date, d => {
    for (const it of S.plan.meals[mid] || []) { for (const k of ['adj', 'adjO', 'adjU', 'fim']) if (d[k]) delete d[k][it.id]; if (v) (d.adj ||= {})[it.id] = 0; }
    if (d.extra) delete d.extra[mid];
    if (d.card) delete d.card[mid];
    if (v) { (d.extra ||= {})[mid] = v.l.map(x => ({id: uid(), f: x.f.id, q: x.q, own: 1, cv: v.id})); (d.card ||= {})[mid] = {v: v.id, n: v.n}; }
  });
  compMemo = {}; if (!$('#sheet').hidden) closeSheet(true); render();
  toast(`${v ? v.n : 'Principal'} no ${mealShort(m).toLowerCase()} de ${cardDayN(date)}`.replace(/ no (ceia)/, ' na $1'), () => { S.days[date] = JSON.parse(before); S.days[date].u = now(); if (volta) volta(); compMemo = {}; save(); render(); });
}
const cardMac = t => `${fmt0(t.k)} kcal · ${LM.p} ${fmt0(t.p)} · ${LM.c} ${fmt0(t.c)} · ${LM.g} ${fmt0(t.g)} g`;
const cardArt = l => mealArt(l.map(x => ({n: x.f.n, p: macrosOf(x.f, x.q).p})));
const cardLow = x => x.low && x.low.length ? `Menos ${juntaE(x.low.slice(0, 3).map(k => MINFO[k][0].toLowerCase()))}` : '';
const juntaE = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1];
function cardRow(x, date, m, on) {
  const nomes = x.l.map(y => y.f.n.split(',')[0].replace(/ (cozid[oa]|grelhad[oa])$/, '')).join(', ');
  return `<button class="opt cd-o ${on ? 'current' : ''}" data-action="card-see" data-meal="${m.id}" data-v="${x.id}" data-d="${date}">${cardArt(x.l)}<span class="cd-t"><b>${esc(x.id ? x.n : 'Do seu plano')}</b><small>${esc(nomes)}</small><small>${cardMac(x.t || cardSum(x.l))}</small></span>${on ? `<span class="chip-s ok">no dia</span>` : '<i class="seta cd-s"></i>'}</button>`;
}
// as opções de uma refeição: a do plano e as variações. No Light todas se abrem, e usar gasta um dos usos da semana
function cardListHtml(date, m) {
  const b = cardBase(m), vs = cardGen(S.plan)[m.id] || [], act = ((getDay(date).card || {})[m.id] || {}).v || '', pr = premium();
  const ou = cardOutras(m.id), pg = ou ? cardPg(m.id, vs) : 0, n = cardPgs(vs), i0 = vs.findIndex(x => x.pg === pg), leva = vs.filter(x => x.pg === pg), dia = vs.find(x => x.id === act);
  const lista = dia && !leva.includes(dia) ? [dia, ...leva] : leva; // a do dia fica sempre à vista
  if (!b.l.length) return '<div class="small muted">Sem alimentos nesta refeição do plano.</div>';
  return `<div class="cd-h">Principal</div>${cardRow(b, date, m, !act)}
    ${vs.length ? `<div class="cd-m"><div class="cd-h">Variações${!pr ? ` <small>${cardLeftTxt(cardLeft())}</small>` : n > 1 ? ` <small>${leva.length > 1 ? `${i0 + 1} a ${i0 + leva.length}` : i0 + 1} de ${vs.length}</small>` : ''}</div>${n > 1 ? `<button class="btn soft sm" data-action="card-more" data-meal="${m.id}" data-d="${date}">${ou ? '' : icon('cadeado')}${pg + 1 < n ? 'Ver outras' : 'Ver as primeiras'}</button>` : ''}</div>${lista.map(x => cardRow(x, date, m, act === x.id)).join('')}` : '<div class="small muted">Nenhuma variação fecha os macros desta refeição com o que você come.</div>'}`;
}
function cardSee(date, mid, id) {
  const m = S.settings.meals.find(x => x.id === mid), b = m && cardBase(m), x = id ? (cardGen(S.plan)[mid] || []).find(y => y.id === id) : b; if (!x) return;
  const day = getDay(date), act = ((day.card || {})[mid] || {}).v || '', on = act === id, ate = (day.meals[mid] || []).length > 0, low = cardLow(x), back = sheetCtx && sheetCtx.cardL;
  openSheet(`<h2>${id ? esc(x.n) : 'Principal'}</h2><div class="small muted" style="margin-bottom:6px">${esc(m.name)}</div>
    <div class="plan-sum">${cardMac(x.t || cardSum(x.l))}</div>
    ${x.l.map(y => `<div class="plan-ro">${foodArt(y.f)}<div class="nm"><b>${esc(y.f.n)}</b>${algTag(y.f)}${outTag(y.f.id, date)}${measure(y.f, y.q) ? `<span class="med">${measure(y.f, y.q)}</span>` : ''}</div><span class="q">${fmt0(y.q)} g</span></div>`).join('')}
    ${id && microOn() ? `<div class="small muted" style="margin-top:8px">${low ? `${low} que a principal.` : 'Vitaminas e minerais parecidos com os da principal.'}</div>` : ''}
    ${ate ? '<div class="small" style="margin-top:10px">Você já marcou comida nesta refeição. Desmarque para trocar a refeição toda.</div>' : ''}
    <div class="row" style="margin-top:14px"><button class="btn" data-action="${back ? 'card-list' : 'close-sheet'}" data-meal="${mid}" data-d="${date}">Voltar</button><div class="spacer"></div>${on ? '<span class="chip-s ok">no dia</span>' : `<button class="btn primary" data-action="card-use" data-meal="${mid}" data-v="${id}" data-d="${date}" ${ate ? 'disabled' : ''}>Usar ${cardDayN(date)}</button>`}</div>`);
  sheetCtx = {cardL: back};
}
function cardSheet(date, mid) {
  const m = S.settings.meals.find(x => x.id === mid); if (!m) return;
  openSheet(`<h2>Trocar a refeição</h2><div class="small muted" style="margin-bottom:4px">${esc(m.name)}</div>${cardListHtml(date, m)}
    <div class="row" style="margin-top:12px"><button class="btn" data-action="close-sheet">Fechar</button></div>`);
  sheetCtx = {cardL: 1}; $('#sheet').scrollTop = 0;
}
function renderCardapio() {
  const has = S.settings.meals.some(m => (S.plan.meals[m.id] || []).length), days = cardDays();
  if (!days.includes(cur.cardD)) cur.cardD = todayISO();
  const date = cur.cardD;
  if (!has || sugOff(date)) { view.innerHTML = `<section class="card"><div class="small muted">${has ? (sugState(date) === 'hq' ? 'Antes do cardápio, responda às perguntas de saúde no alto de Hoje.' : 'O cardápio fica desligado para a sua dieta.') : 'O cardápio sai do seu plano. Gere ou monte um plano em <b>Plano</b> primeiro.'}</div></section>`; return; }
  const day = getDay(date), vs = cardGen(S.plan);
  view.innerHTML = `<section class="card"><div class="cd-d" role="group" aria-label="Dia">${days.map((d, i) => `<button class="${d === date ? 'on' : ''}" data-action="card-day" data-d="${d}" aria-pressed="${d === date}"><small>${i ? WEEKDAYS[parseISO(d).getDay()] : 'Hoje'}</small><b>${parseISO(d).getDate()}</b></button>`).join('')}</div>
    <div class="small muted" style="margin-top:10px">Cada variação fecha os macros da refeição do seu plano. Escolha uma para este dia.</div></section>${dayShut(date) ? shutCard(date) : ''}
    <h2 class="section-title">Refeições</h2>${S.settings.meals.map(m => {
      const b = cardBase(m); if (!b.l.length) return '';
      const c = (day.card || {})[m.id], op = planOpen['cd' + m.id], n = (vs[m.id] || []).length, v = c && (vs[m.id] || []).find(x => x.id === c.v);
      return `<section class="meal mc pl-m ${op ? 'open' : ''}"><button class="mc-head" data-action="card-open" data-meal="${m.id}" aria-expanded="${!!op}"><div class="mc-t">${cardArt(v ? v.l : b.l)}<h2>${esc(m.name)}</h2>${n ? `<span class="chip-s">${n} ${n === 1 ? 'variação' : 'variações'}</span>` : ''}<span class="caret">▾</span></div>
        ${op ? '' : `<div class="mc-s">${esc(c ? c.n : b.l.map(x => x.f.n.split(',')[0]).join(', '))}</div>`}</button>${op ? `<div class="mc-body" data-anim="cd:${m.id}">${cardListHtml(date, m)}</div>` : ''}</section>`;
    }).join('')}`;
}
// custo do plano: dia, mês e suplementos (só com preços ligados)
const costTxt = (id, q) => { const c = pricesOn() ? costOf(id, q) : null; return c != null ? ' · ' + fmtR(c) : ''; };
function mealCostTxt(items) {
  if (!pricesOn()) return '';
  let t = 0, any = false;
  for (const it of items) { const o = it.opts[0]; const c = o && food(o.f) ? costOf(o.f, o.q) : null; if (c != null) { t += c; any = true; } }
  return any ? `<br>${fmtR(t)}` : '';
}
function costLine(P) {
  if (!pricesOn()) return '';
  const {t, miss} = planCost(P), sm = suppMonth();
  if (!t && !sm) return `<div class="small muted plan-cost">Ponha o preço que você paga em Revisar preferências › Preços, no fim desta tela.</div>`;
  return `<div class="plan-cost"><b>${fmtR(t)}</b> por dia · <b>${fmtR(t * 30 + sm, 0)}</b> por mês${sm ? ` (com ${fmtR(sm, 0)} de suplementos)` : ''}${miss && priceMode() === 'mine' ? '<span class="small muted"> · conta só os seus preços</span>' : ''}</div>`;
}
function renderPlan() {
  const P = editPlan(), vers = allPlans(), t0 = todayISO(), meals = pmeals(P);
  const optM = it => { const f = food(it.opts[0]?.f); return f ? macrosOf(f, it.opts[0].q) : ZERO; };
  const tot0 = meals.reduce((t, m) => (P.meals[m.id] || []).reduce((a, it) => addM(a, optM(it)), t), ZERO);
  const vlabel = v => `${v.from ? (v.from > t0 ? 'a partir de ' : 'desde ') + shortDate(v.from) : 'desde o início'}${v.name ? ' · ' + esc(v.name) : ''}`;
  const state = P === S.plan ? 'Valendo hoje' : (P.from || '') > t0 ? 'Começa ' + shortDate(P.from) : 'Versão antiga';
  let html = `<section class="card"><div class="eyebrow">${state}</div><h2 style="margin-top:2px">${esc(P.name || 'Meu plano alimentar')}</h2>
    ${tot0.k ? `<div class="plan-sum"><b>${fmt0(tot0.k)}</b> kcal por dia</div>
      <div class="pl-mac">${['p', 'c', 'g'].map(k => `<div style="--m:${MCOL[k][0]}"><b>${fmt0(tot0[k])} g</b><span>${MCOL[k][1]}</span></div>`).join('')}</div>${costLine(P)}
      ${isGenPlan(P) ? '<div class="small muted gen-note">Sugestão calculada pelo app, sem avaliação de nutricionista ou médico. Não trata doença nem substitui consulta.</div>' : ''}
      ${planMicroHtml(P)}
      ${(() => { if (P !== S.plan) return ''; const fx = planFixes(); return fx.length ? `<div class="fix-ban"><span>${fx.some(x => x.why) ? `${fx.length === 1 ? 'Um item do plano está' : `${fx.length} itens do plano estão`} na lista do que você não come.` : 'Itens que tinham saído do plano podem voltar.'}</span><button class="btn sm" data-action="fix-open">Ver o que muda</button></div>` : ''; })()}
`
    : `<div class="small muted" style="margin-bottom:10px">Ainda sem alimentos. Gere um plano com algumas perguntas, ou monte refeição por refeição (copiando o do seu nutricionista, por exemplo).</div>
      <div class="row wrap" style="gap:8px">${aboutDone(S.settings.gen || {}) && !diaryOnly() ? '<button class="btn primary" data-action="plan-quick">Montar com as minhas respostas</button>' : '<button class="btn primary" data-action="plan-gen">Gerar meu plano</button>'}</div>`}</section>
    <h2 class="section-title">Refeições</h2>`;
  for (const [mi, m] of meals.entries()) {
    const items = P.meals[m.id] || [], ed = !!planEdit[m.id];
    const tot = items.reduce((a, it) => addM(a, optM(it)), ZERO);
    if (!ed) {
      const op = planOpen[m.id], fs = items.map(it => ({f: food(it.opts[0]?.f), q: it.opts[0]?.q || 0})).filter(x => x.f);
      html += `<section class="meal mc pl-m ${op ? 'open' : ''}">
        <button class="mc-head" data-action="plan-open" data-meal="${m.id}" aria-expanded="${!!op}"><div class="mc-t">${mealArt(fs.map(x => ({n: x.f.n, p: macrosOf(x.f, x.q).p})))}<h2>${esc(m.name)}</h2>${items.length ? `<span class="chip-s">${fmt0(tot.k)} kcal</span>` : ''}<span class="caret">▾</span></div>
        ${op ? '' : `<div class="mc-s">${fs.length ? fs.map(x => esc(x.f.n.split(',')[0])).join(', ') : 'sem alimentos'}</div>`}</button>
        ${!op ? '</section>' : `<div class="mc-body" data-anim="pv:${m.id}">${items.length ? `<div class="mc-macros">${LM.p} ${fmt0(tot.p)} · ${LM.c} ${fmt0(tot.c)} · ${LM.g} ${fmt0(tot.g)} g${mealCostTxt(items)}</div>` : ''}
        ${items.length ? items.map(it => {
          const f = food(it.opts[0]?.f), k = `plan:${P.id}:${m.id}:${it.id}`, n = f && (!sugOff() || it.opts.length > 1), so = n && openSubs[k];
          const pc = f && pricesOn() ? costOf(f.id, it.opts[0].q) : null;
          return `<div class="plan-ro sw-row"${swA([['plan-edit', '±', 'Editar', 1, {meal: m.id}], ['plan-del-item', '−', 'Apagar', 3, {meal: m.id, item: it.id}]])}>${f ? foodArt(f) : ''}<div class="nm"><b>${f ? esc(f.n) : '(alimento apagado)'}</b>${f ? avoidTag(f.id) || algTag(f) : ''}${pc != null ? `<span class="pr">${fmtR(pc)}</span>` : ''}${f && measure(f, it.opts[0].q) ? `<span class="med">${measure(f, it.opts[0].q)}</span>` : ''}</div><span class="q">${fmt0(it.opts[0]?.q || 0)} g</span>
            ${n ? `<button class="subs-t ic ${so ? 'on' : ''}" data-action="plan-subs" data-k="${k}" aria-label="Ver as trocas" aria-expanded="${!!so}">${icon('troca')}</button>` : '<span style="width:38px"></span>'}</div>
            ${so ? `<div class="subs" data-anim="ps:${k}">${planOptsHtml(it, 0, 'plan-set', `data-meal="${m.id}" data-item="${it.id}"`, `data-meal="${m.id}" data-item="${it.id}"`, 'plan-set')}<button class="linkish small" data-action="plan-swap" data-meal="${m.id}" data-item="${it.id}">Buscar outro alimento</button></div>` : ''}`;
        }).join('') : ''}
        <div class="row pl-f"><button class="btn soft sm" data-action="plan-edit" data-meal="${m.id}">Editar</button><button class="btn soft sm" data-action="plan-add-item" data-meal="${m.id}">+ Alimento</button></div></div></section>`}`;
      continue;
    }
    html += `<section class="card editing" data-anim="pm:${m.id}"><div class="meal-head"><div class="row" style="flex:1;gap:4px"><input class="input plan-mname" data-meal-name="${mi}" value="${esc(m.name)}" aria-label="Horário e nome da refeição"><button class="x-btn" data-action="del-meal" data-i="${mi}" aria-label="Remover refeição">×</button></div>
      <button class="btn primary sm" data-action="plan-edit" data-meal="${m.id}">Pronto</button></div>
      `;
    // só o principal: as trocas fixas saíram (Gian 02/01; ver fixasFora). Na dieta que desliga as
    // calculadas, as do nutricionista seguem à vista
    for (const it of items) {
      html += `<div class="plan-item">` + (sugOff() ? it.opts : it.opts.slice(0, 1)).map((o, i) => {
        const f = food(o.f);
        if (!f) return `<div class="plan-opt ${i ? 'sub' : ''}"><span class="nm muted">(alimento apagado)</span><button class="x-btn" data-action="plan-del-opt" data-meal="${m.id}" data-item="${it.id}" data-oi="${i}">×</button></div>`;
        const om = macrosOf(f, o.q), f0 = food(it.opts[0].f), nr = i && f0 ? subNear(f0, f) : false;
        return `<div class="plan-opt sw-row ${i ? 'sub' : ''} ${nr ? 'near' : ''}"${swA([[i ? 'plan-del-opt' : 'plan-del-item', '−', 'Apagar', 3, {meal: m.id, item: it.id, oi: i}]], i ? ['plan-main', '✓', 'Principal', 1, {meal: m.id, item: it.id, oi: i}] : null)}>${foodArt(f)}
          <div class="nm" ${i ? `data-action="plan-main" data-meal="${m.id}" data-item="${it.id}" data-oi="${i}" role="button" aria-label="Tornar ${esc(f.n)} a opção principal"` : ''}><b>${esc(f.n)}</b>${i && f0 && !nr ? ' ' + FAR_TAG : ''}<br><span class="delta">${unOf(f) ? `${fmt0(o.q)} g · ` : ''}${fmt0(om.k)} kcal · ${LM.p} ${fmt1(om.p)} · ${LM.c} ${fmt1(om.c)} · ${LM.g} ${fmt1(om.g)}${costTxt(f.id, o.q)}</span></div>
          <input class="input plan-q" inputmode="decimal" data-plan-q="${m.id}|${it.id}|${i}" value="${unVal(f, o.q)}" aria-label="Quantidade">${unSel(f, `data-un-f="${esc(f.id)}"`)}
          <button class="x-btn" data-action="${i ? 'plan-del-opt' : 'plan-del-item'}" data-meal="${m.id}" data-item="${it.id}" data-oi="${i}" aria-label="Remover">×</button></div>`;
      }).join('') + `<button class="linkish small" data-action="plan-swap" data-meal="${m.id}" data-item="${it.id}">Trocar</button></div>`;
    }
    html += `<div class="meal-actions"><button class="btn soft sm" data-action="plan-add-item" data-meal="${m.id}">+ Alimento</button></div></section>`;
  }
  html += `<button class="btn soft wide" data-action="add-meal" >+ Refeição</button>
    <h2 class="section-title">Meus planos</h2><section class="card pl-v">${tot0.k || vers.length > 1 ? [...vers].reverse().map(v => { const now1 = v === S.plan, k = pmeals(v).reduce((a, m) => (v.meals[m.id] || []).reduce((b, it) => b + optM(it).k, a), 0);
      return `<div class="pl-r sw-row" data-action="plan-ver" data-id="${v.id}" role="button" tabindex="0" aria-pressed="${v === P}"${swA([['plan-del-ver', '−', now1 ? 'Cancelar' : 'Apagar', 3, {id: v.id}]])}><div class="nm"><b>${esc(v.name || 'Meu plano alimentar')}</b><span>${v.from ? (v.from > t0 ? 'a partir de ' : 'desde ') + shortDate(v.from) : 'desde o início'}${k ? ` · ${fmt0(k)} kcal` : ''}</span></div>${now1 ? '<span class="chip-s">valendo hoje</span>' : v === P ? '<span class="chip-s">aberto</span>' : ''}</div>`; }).join('') : ''}
      <details class="more-d" data-keep="planv" ${keepOpen.has('planv') ? 'open' : ''} style="margin-top:12px"><summary>Editar data e nome</summary>${vers.length > 1 ? `<div class="small muted" style="margin-top:6px">Do plano aberto: ${esc(P.name || 'Meu plano alimentar')}. Para mudar outro, toque nele na lista.</div>` : ''}
      <div class="grid2" style="margin-top:6px">
        <div class="field"><label for="pv-from">Vale a partir de</label><input class="input" type="date" id="pv-from" value="${P.from || ''}"></div>
        <div class="field"><label for="pv-name">Nome</label><input class="input" id="pv-name" value="${esc(P.name || '')}" placeholder="ex.: Nutri dezembro"></div>
      </div>
      ${P.gen ? `<div class="small muted" style="margin-top:6px">Gerado para ${fmt0(P.gen.k)} kcal · ${LM.p} ${fmt0(P.gen.p)} · ${LM.c} ${fmt0(P.gen.c)} · ${LM.g} ${fmt0(P.gen.g)} g</div>` : ''}
      <div class="small muted" style="margin-top:6px">Cada dia usa o plano que valia nele. Um plano com data futura entra sozinho no dia.</div>
      ${tot0.k ? `<button class="linkish small" data-action="plan-del-ver" data-id="${P.id}" style="margin-top:8px">${P === S.plan ? 'Cancelar este plano' : 'Apagar este plano'}</button>` : ''}
    </details>
      <div class="row wrap" style="margin-top:12px;gap:8px"><button class="btn soft sm" data-action="plan-gen">Gerar outro</button><button class="btn soft sm" data-action="plan-new">+ Novo plano</button></div></section>` + cfgDiet() + '<button class="linkish small fo-btn" data-action="fontes">De onde vêm os números</button>';
  view.innerHTML = html;
}

/* ---------- aba Evolução ---------- */
function rangeStart() {
  if (!cur.range) return '0000-00-00';
  return addDays(todayISO(), -cur.range + 1);
}
function seriesOf(field, start) {
  return Object.keys(S.days).filter(d => d >= start && S.days[d][field] != null).sort().map(d => ({x: d, y: S.days[d][field]}));
}

/* ---------- traço à mão dos gráficos (Gian 28/12) ----------
   Só o traço muda: a linha passa exatamente pelos valores. O tremido é sempre o mesmo para o mesmo desenho. */
const shake = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
// pincelada por uma lista de pontos: largura que varia, com a ponta do começo e do fim mais fina
function brushPath(P, w, sd = 1) {
  const n = P.length, W = P.map((_, i) => w / 2 * (n > 1 && (!i || i === n - 1) ? .55 : .95 + .12 * shake(sd + i))), f = v => v.toFixed(1);
  let d = '';
  for (let i = 0; i < n; i++) {
    const [x, y] = P[i], r = W[i];
    d += `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0z`;
    if (i === n - 1) break;
    const [X, Y] = P[i + 1], len = Math.hypot(X - x, Y - y); if (len < .1) continue;
    const nx = -(Y - y) / len, ny = (X - x) / len, m = Math.max(1, Math.min(24, Math.round(len / 13))), a = [], b = [];
    for (let j = 0; j <= m; j++) {
      const t = j / m, e = Math.sin(Math.PI * t), k = sd + i * 41 + j, o = .4 * e * shake(k), h = r + (W[i + 1] - r) * t, g = x + (X - x) * t, q = y + (Y - y) * t;
      const u = o + h * (1 + .3 * e * shake(k + 7)), v = o - h * (1 + .3 * e * shake(k + 19));
      a.push(`${f(g + nx * u)} ${f(q + ny * u)}`); b.unshift(`${f(g + nx * v)} ${f(q + ny * v)}`);
    }
    d += `M${a.join('L')}L${b.join('L')}z`;
  }
  return d;
}
// a pincelada e, nas grossas, o rastro seco das cerdas por cima
const brushLine = (P, color, w, sd) => `<path d="${brushPath(P, w, sd)}" style="fill:${color}"/>` + (w < 3.6 ? '' : `<polyline class="cerda" points="${P.map((p, i) => `${p[0].toFixed(1)},${(p[1] - w * .12).toFixed(1)}`).join(' ')}" stroke-width="${(w * .2).toFixed(2)}"/>`);
// linha fina à mão, para meta e média
function handLine(x1, x2, y, sd = 1) {
  let d = `M${x1} ${y.toFixed(1)}`; const n = Math.max(2, Math.round((x2 - x1) / 26));
  for (let i = 1; i <= n; i++) { const a = x1 + (x2 - x1) * (i - .5) / n, b = x1 + (x2 - x1) * i / n; d += `Q${a.toFixed(1)} ${(y + shake(sd + i) * 1.1).toFixed(1)} ${b.toFixed(1)} ${(y + (i < n ? shake(sd + i + 50) * .4 : 0)).toFixed(1)}`; }
  return d;
}
// barra pintada: lados e topo levemente tortos; a altura no meio é a do valor
function handBar(x, y, w, h, sd) {
  const k = Math.min(1.3, w * .09), s = i => (shake(sd + i) * k).toFixed(1), q = Math.min(3, w / 4, h / 2);
  return `M${(x + +s(1)).toFixed(1)} ${(y + h).toFixed(1)}Q${(x + +s(2)).toFixed(1)} ${(y + h / 2).toFixed(1)} ${(x + +s(3)).toFixed(1)} ${(y + q).toFixed(1)}Q${(x + q * .3).toFixed(1)} ${(y + +s(4) * .4).toFixed(1)} ${(x + q).toFixed(1)} ${y.toFixed(1)}Q${(x + w / 2).toFixed(1)} ${(y - Math.abs(s(5)) * .5).toFixed(1)} ${(x + w - q).toFixed(1)} ${(y + Math.abs(s(6)) * .5).toFixed(1)}Q${(x + w - q * .2).toFixed(1)} ${(y + +s(7) * .3).toFixed(1)} ${(x + w + +s(8)).toFixed(1)} ${(y + q).toFixed(1)}Q${(x + w + +s(9)).toFixed(1)} ${(y + h / 2).toFixed(1)} ${(x + w + +s(10)).toFixed(1)} ${(y + h).toFixed(1)}z`;
}
// tendência: em cada dia medido, a média das medidas dos últimos 7 dias. Com poucas medidas não há tendência (null) e o
// gráfico só liga os valores: precisa de 6 medidas e de 3 ou mais por semana em pelo menos metade delas
function trendOf(pts) {
  if (!pts || pts.length < 6) return null;
  let full = 0;
  const out = pts.map((p, i) => { const a = addDays(p.x, -6); let s = 0, n = 0; for (let j = i; j >= 0 && pts[j].x >= a; j--) { s += pts[j].y; n++; } if (n >= 3) full++; return {x: p.x, y: s / n}; });
  return full * 2 >= pts.length ? out : null;
}
// gráfico de linhas em SVG com tooltip
function lineChart(id, series, opts = {}) {
  const W = 380, H = 200, L = 36, R = 44, T = 12, B = 24;
  const pts = series.flatMap(s => s.pts);
  if (!pts.length) return `<div class="empty">${opts.empty || 'Sem dados no período.'}</div>`;
  const xs = pts.map(p => parseISO(p.x).getTime());
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 86400000 * 3; x1 += 86400000 * 3; }
  const goals = (opts.goals || []).filter(o => o.y > 0), ysAll = [...pts.map(p => p.y), ...goals.map(o => o.y)];
  let y0 = Math.min(...ysAll), y1 = Math.max(...ysAll);
  const pad = Math.max((y1 - y0) * 0.15, opts.minPad || 0.5);
  y0 -= pad; y1 += pad;
  const sx = t => L + (t - x0) / (x1 - x0) * (W - L - R);
  const sy = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const ticks = 4;
  let g = '<g class="grid axis">';
  for (let i = 0; i <= ticks; i++) {
    const v = y0 + (y1 - y0) * i / ticks, y = sy(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${fmt1(v)}</text>`;
  }
  const nx = Math.min(5, new Set(pts.map(p => p.x)).size);
  for (let i = 0; i < nx; i++) {
    const t = x0 + (x1 - x0) * (nx === 1 ? 0.5 : i / (nx - 1));
    g += `<text x="${sx(t)}" y="${H - 6}" text-anchor="middle">${shortDate(iso(new Date(t)))}</text>`;
  }
  g += '</g>';
  let marks = '', trends = 0;
  for (const o of goals) marks += `<path class="meta" d="${handLine(L, W - R, sy(o.y), o.y)}" style="stroke:${o.color || 'var(--muted)'}"/>`;
  for (const s of series) {
    if (!s.pts.length) continue;
    const P = s.pts.map(p => [sx(parseISO(p.x).getTime()), sy(p.y)]);
    const tr = opts.trend && trendOf(s.pts), sd = marks.length % 97, r = s.pts.length > 45 ? 0 : s.pts.length > 20 ? 2.6 : 3.6;
    const dots = P.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${tr ? 3 : r}" style="fill:${s.color}"${tr ? ' opacity=".34"' : ' stroke="var(--card)" stroke-width="1.5"'}/>`).join('');
    // com tendência: medidas em pontos claros e a tendência na linha cheia; sem ela, a linha liga as medidas
    if (tr) trends++;
    marks += tr ? dots + brushLine(tr.map(p => [sx(parseISO(p.x).getTime()), sy(p.y)]), s.color, 4, sd) : (P.length > 1 ? brushLine(P, s.color, P.length > 45 ? 2.6 : 3.6, sd) : '') + (r ? dots : '');
    const last = s.pts[s.pts.length - 1], lp = P[P.length - 1];
    marks += `<text class="lbl" x="${lp[0] + 8}" y="${lp[1] + 4}">${fmt1(last.y)}${opts.unit || ''}</text>`;
  }
  const legend = series.length > 1 ? `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  chartData[id] = {series, sx, sy, W, L, R, unit: opts.unit || ''};
  const note = trends ? 'Pontos: medidas. Linha: média de 7 dias.' : opts.goalName ? `Tracejado: ${opts.goalName}.` : '';
  return `${legend}<div class="chart" data-chart="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || '')}">${g}${marks}
    <line class="hover-line" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--muted)" stroke-width="1" visibility="hidden"/>
    <rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" class="hit"/></svg></div>${note ? `<div class="small muted">${note}</div>` : ''}`;
}
const chartData = {};
function bindCharts() {
  document.querySelectorAll('.chart[data-chart]').forEach(el => {
    const cd = chartData[el.dataset.chart];
    if (!cd) return;
    const svg = el.querySelector('svg');
    const line = el.querySelector('.hover-line');
    let tip = null;
    const move = ev => {
      const r = svg.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width * cd.W;
      let best = null;
      for (const s of cd.series) for (const p of s.pts) {
        const px = cd.sx(parseISO(p.x).getTime());
        if (!best || Math.abs(px - x) < Math.abs(best.px - x)) best = {px, x: p.x};
      }
      if (!best) return;
      const vals = cd.series.map(s => { const p = s.pts.find(q => q.x === best.x); return p ? `${cd.series.length > 1 ? esc(s.name) + ': ' : ''}<b>${fmt1(p.y)}${cd.unit}</b>` : null; }).filter(Boolean);
      line.setAttribute('x1', best.px); line.setAttribute('x2', best.px); line.setAttribute('visibility', 'visible');
      if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; el.appendChild(tip); }
      tip.innerHTML = `${shortDate(best.x)}<br>${vals.join('<br>')}`;
      tip.style.left = (best.px / cd.W * r.width) + 'px';
      tip.style.top = '20px';
    };
    const leave = () => { line.setAttribute('visibility', 'hidden'); tip?.remove(); tip = null; };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', leave);
  });
}

function proteinBars(start) {
  const end = todayISO();
  const n = Math.min(daysBetween(start < '2000' ? end : start, end) + 1, 60);
  const days = [];
  for (let i = n - 1; i >= 0; i--) days.push(addDays(end, -i));
  const vals = days.map(d => {
    const day = S.days[d];
    if (!day || !dayHasFood(day)) return {d, v: null};
    const pg = proteinGoal(d);
    return {d, v: pg ? dayTotal(day).p / pg.goal * 100 : null, p: dayTotal(day).p};
  });
  if (!vals.some(v => v.v != null)) return '<div class="empty">Registre refeições e peso para ver a meta de proteína por dia.</div>';
  const W = 380, H = 150, L = 36, T = 10, B = 20, R = 6;
  const maxV = Math.max(120, ...vals.map(v => v.v || 0));
  const bw = (W - L - R) / n;
  const sy = v => T + (1 - v / maxV) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Proteína em % da meta por dia"><g class="grid axis">`;
  for (const v of [0, 50, 100]) s += `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}"/><text x="${L - 5}" y="${sy(v) + 4}" text-anchor="end">${v}%</text>`;
  s += '</g>';
  vals.forEach((v, i) => {
    if (v.v == null) return;
    const x = L + i * bw + 1, h = Math.max(2, sy(0) - sy(v.v)), w = Math.max(2, bw - 2);
    s += `<path d="${handBar(x, sy(0) - h, w, h, i * 13)}" fill="${v.v >= 100 ? 'var(--good)' : 'var(--series-3)'}"><title>${shortDate(v.d)}: ${r0(v.v)}% (${fmt1(v.p)} g)</title></path>`;
  });
  s += `<g class="ref"><path d="${handLine(L, W - R, sy(100))}"/></g>`;
  s += `<g class="axis"><text x="${L}" y="${H - 5}">${shortDate(days[0])}</text><text x="${W - R}" y="${H - 5}" text-anchor="end">${shortDate(days[n - 1])}</text></g></svg>`;
  return `<div class="chart">${s}</div><div class="legend" style="margin-top:6px"><span><i style="background:var(--good)"></i>meta batida</span><span><i style="background:var(--series-3)"></i>abaixo da meta</span></div>`;
}

function trainingCalendar(weeks = 8) {
  const t = todayISO();
  const dow = (parseISO(t).getDay() + 6) % 7; // segunda = 0
  const monday = addDays(t, -dow);
  let html = '<div class="cal"><span></span>' + ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(x => `<span class="h">${x}</span>`).join('');
  for (let w = weeks - 1; w >= 0; w--) {
    const ws = addDays(monday, -7 * w);
    html += `<span class="wk">${shortDate(ws)}</span>`;
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i);
      const day = S.days[d];
      const cmin = (day?.cardio || []).reduce((s, c) => s + c.min, 0);
      const tip = `${shortDate(d)}${day?.gym ? ' · musculação' + (day.gymT ? ' (' + day.gymT + ')' : '') : ''}${cmin ? ` · aeróbico ${cmin} min` : ''}`;
      html += `<button class="c ${d > t ? 'off' : ''} ${day?.gym ? 'gym' : ''} ${d === t ? 'today' : ''}" title="${esc(tip)}" data-action="goto-day" data-d="${d}">${parseISO(d).getDate()}${cmin ? '<i class="cd"></i>' : ''}</button>`;
    }
  }
  return html + '</div><div class="legend" style="margin-top:8px"><span><i style="background:var(--gym);height:10px;width:10px;border-radius:3px"></i>musculação</span><span><i style="background:var(--over);height:6px;width:6px;border-radius:50%"></i>aeróbico</span></div>';
}

/* ---------- relatórios ---------- */
const mealTime = m => { const x = m.name.match(/(\d{1,2}):(\d{2})/); return x ? +x[1] * 60 + +x[2] : null; };
const planDayTotal = date => pmeals(date ? planFor(date) : S.plan).reduce((t, m) => addM(t, planMealTotal(m.id, date)), ZERO);
// Equilibrar entre dias (opcional; Gian 25/12: "pode", levar o que sobra até zerar): o app guarda um saldo do que passou
// ou faltou desde que a pessoa ligou. Cada dia compensa até 20% da meta de cada macro, e o que não cabe vai para os dias
// seguintes, até zerar (antes, o que passava de 3 dias se perdia). Dia sem registro, hoje e dias adiante contam como se
// a pessoa seguisse a meta ajustada. A meta de proteína não muda: a falta de um dia não vira dívida (sem base para isso)
// e a proteína a mais sai metade do carbo, metade da gordura. O ajuste não leva a meta abaixo do piso de calorias.
const CARRY_CAP = 0.20;
const kFloor = () => (S.settings.gen || {}).sex === 'm' ? 1500 : 1200;
// o que a pessoa comeu a mais (+) ou a menos (−) que o plano do dia, sem o ajuste; null = dia sem registro
function dayRawDev(d) {
  const x = S.days[d];
  if (!x || !dayHasFood(x)) return null;
  let eat = dayTotal(x), plan = planDayTotal(d);
  const neg = v => ({k: -v.k, p: -v.p, c: -v.c, g: -v.g});
  return {p: eat.p - plan.p, c: eat.c - plan.c, g: eat.g - plan.g};
}
const kOf = v => v.p * 4 + v.c * 4 + v.g * 9;
// carryMemo[dia] = {a: ajuste da meta do dia, L: saldo que entra no dia (+ = comeu a mais)}. Calcula do dia em que
// ligou até a data, um dia depois do outro, guardando cada um.
function carryCalc(date) {
  const from = S.settings.carryFrom, Z0 = {p: 0, c: 0, g: 0};
  const todo = []; let d = date;
  while (d > from && !carryMemo[d]) { todo.push(d); d = addDays(d, -1); }
  const t = todayISO();
  for (const x of todo.reverse()) {
    const prev = addDays(x, -1), pm = carryMemo[prev], pa = pm ? pm.a : Z0;
    // o que aconteceu no dia anterior; sem registro (ou ainda não acabou) = seguiu a meta ajustada. Registro com menos de
    // 60% da meta conta como incompleto (esqueceu de marcar), para um esquecimento não virar dias comendo a mais
    let dv = prev < t ? dayRawDev(prev) : null;
    if (dv && kOf(dv) < -0.4 * planDayTotal(prev).k) dv = null;
    dv ||= pa;
    const L = {p: (pm ? pm.L.p : 0) + dv.p, c: (pm ? pm.L.c : 0) + dv.c, g: (pm ? pm.L.g : 0) + dv.g};
    if (L.p > 0) { L.c += L.p / 2; L.g += L.p * 4 / 9 / 2; }
    L.p = 0;
    // dieta que desliga as sugestões (feita para tratar doença): sem ajuste e o saldo zera
    if (sugOff(x)) { carryMemo[x] = {a: {...Z0, k: 0}, L: {...Z0}}; continue; }
    const plan = planDayTotal(x), a = {p: 0}, room = Math.max(0, plan.k - kFloor());
    // plano já no piso: não há de onde tirar, e o que passou não fica guardado para sempre
    if (room < 1 && kOf(L) > 0) { L.c = 0; L.g = 0; }
    for (const m of ['c', 'g']) { const cap = plan[m] * CARRY_CAP; a[m] = Math.round(Math.max(-cap, Math.min(cap, -L[m]))); }
    if (kOf(a) < -room) {
      const cut = Math.min(0, a.c) * 4 + Math.min(0, a.g) * 9, f = Math.max(0, (cut - kOf(a) - room) / cut);
      for (const m of ['c', 'g']) if (a[m] < 0) a[m] = Math.ceil(a[m] * f) || 0;
    }
    a.k = kOf(a);
    carryMemo[x] = {a, L};
  }
  return carryMemo[date];
}
function carryDelta(date) {
  const from = S.settings.carryFrom, Z = {p: 0, c: 0, g: 0, k: 0};
  if (!S.settings.carry || !from || date <= from || sugOff(date)) return Z;
  return (carryMemo[date] || carryCalc(date)).a;
}
// o que ainda fica para os dias depois deste, se a pessoa seguir a meta ajustada (+ = ainda comer menos)
function carryLeft(date) {
  const a = carryDelta(date), mm = carryMemo[date]; if (!mm) return {p: 0, c: 0, g: 0, k: 0};
  const v = {p: mm.L.p + a.p, c: mm.L.c + a.c, g: mm.L.g + a.g};
  return {...v, k: kOf(v)};
}
// meta do dia = plano + ajuste dos dias anteriores
const dayGoal = date => { const p = planDayTotal(date), a = carryDelta(date); return {k: p.k + a.k, p: p.p + a.p, c: p.c + a.c, g: p.g + a.g}; };
const carryTxt = a => ['p', 'c', 'g'].filter(m => a[m]).map(m => `${({p: 'proteína', c: 'carbo', g: 'gordura'})[m]} ${a[m] > 0 ? '+' : '−'}${fmt0(Math.abs(a[m]))} g`).join(' · ');
const lastSelfWeigh = (f) => Object.keys(S.days).filter(d => (f ? S.days[d][f] != null : myScales().some(sc => S.days[d][sc.f] != null)) && d <= todayISO()).sort().pop() || null;

// barras de kcal por dia, com linha da média e do plano
function kcalBars(n) {
  const end = todayISO();
  const days = [];
  for (let i = n - 1; i >= 0; i--) days.push(addDays(end, -i));
  const vals = days.map(d => { const x = S.days[d]; return {d, v: x && dayHasFood(x) ? dayTotal(x).k : null}; });
  const got = vals.filter(v => v.v != null && v.d !== end); // média só de dias completos
  if (!got.length) return '<div class="empty">Marque as refeições em Hoje para ver as calorias aqui.</div>';
  const avg = got.reduce((s, v) => s + v.v, 0) / got.length;
  const plan = planDayTotal().k;
  const W = 380, H = 170, L = 38, R = 8, T = 18, B = 22;
  const maxV = Math.max(plan * 1.25 || 0, ...got.map(v => v.v)) * 1.08;
  const bw = (W - L - R) / n;
  const sy = v => T + (1 - v / maxV) * (H - T - B);
  const step = maxV > 3000 ? 1000 : 500;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Calorias por dia"><g class="grid axis">`;
  for (let v = 0; v <= maxV; v += step) s += `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}"/><text x="${L - 5}" y="${sy(v) + 4}" text-anchor="end">${fmt0(v)}</text>`;
  s += '</g>';
  vals.forEach((v, i) => {
    const cx = L + i * bw + bw / 2;
    if (n <= 14) s += `<text class="axis-t" x="${cx}" y="${H - 6}" text-anchor="middle">${n <= 7 ? WEEKDAYS[parseISO(v.d).getDay()] : parseISO(v.d).getDate()}</text>`;
    if (v.v == null) return;
    const w = Math.max(3, Math.min(30, bw - 4)), h = Math.max(2, sy(0) - sy(v.v));
    const st = plan ? status(v.v, plan).cls : 'ok';
    s += `<path class="kb ${st}" d="${handBar(cx - w / 2, sy(0) - h, w, h, i * 13)}" data-action="goto-day" data-d="${v.d}"><title>${shortDate(v.d)}: ${fmt0(v.v)} kcal</title></path>`;
    if (n <= 7) s += `<text class="lbl" x="${cx}" y="${sy(0) - h - 4}" text-anchor="middle">${fmt0(v.v)}</text>`;
  });
  if (plan) s += `<g class="ref"><path d="${handLine(L, W - R, sy(plan))}"/></g>`;
  s += `<path class="avg" d="${handLine(L, W - R, sy(avg), 9)}"/>`;
  if (n > 14) s += `<g class="axis"><text x="${L}" y="${H - 5}">${shortDate(days[0])}</text><text x="${W - R}" y="${H - 5}" text-anchor="end">${shortDate(days[n - 1])}</text></g>`;
  s += '</svg>';
  return `<div class="kpis"><div><b>${fmt0(avg)}</b><span>kcal/dia em média (${got.length} ${got.length === 1 ? 'dia' : 'dias'})</span></div>${plan ? `<div><b>${fmt0(plan)}</b><span>kcal do plano</span></div>` : ''}</div>
    <div class="chart">${s}</div>
    <div class="legend" style="margin-top:6px"><span><i class="lg-avg"></i>média</span>${plan ? '<span><i class="lg-plan"></i>plano</span>' : ''}<span><i class="lg-ok"></i>±10% do plano</span><span><i class="lg-over"></i>acima</span><span><i class="lg-under"></i>abaixo</span></div>
`;
}

function bfChart(id, start, empty) {
  return lineChart(id, bfMethods().map(m => ({name: m.n, color: bfmColor(m), pts: seriesOf(m.f, start)})), {unit: '%', label: 'Percentual de gordura', empty, minPad: 0.5, trend: true})
    + (bfMethods().length > 1 ? '<div class="small muted" style="margin-top:6px">Cada linha é uma fonte: compare cada uma com ela mesma.</div>' : '');
}
function weightChart(id, start, empty) {
  return lineChart(id, scales().map(sc => ({name: sc.n, color: scaleColor(sc), pts: seriesOf(sc.f, start)})), {unit: '', label: 'Peso ao longo do tempo', empty, trend: true}) + offsetsHtml();
}

/* ---------- compensar o que faltou ---------- */
const COMP_PROT = ['Proteína texturizada de soja (seca)', 'Whey protein concentrado', 'Peito de frango grelhado', 'Filé de tilápia cozido', 'Atum em conserva (água)', 'Iogurte natural desnatado', 'Queijo cottage'];
const COMP_CARB = ['Laranja pera', 'Banana prata', 'Tangerina poncã', 'Maçã', 'Goma de tapioca', 'Batata doce cozida', 'Arroz integral cozido'];
const COMP_MAX = {'Whey protein concentrado': 40, 'Proteína texturizada de soja (seca)': 50, 'Goma de tapioca': 60};
const round5 = q => Math.max(5, Math.round(q / 5) * 5);
const nowMinutes = () => { if (S.demo) return DEMO_NOW; const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
// ainda tem item do plano em cinza (nem comido nem tirado) ou sugestão aceita por comer
const mealOpen = (day, mid) => (S.plan.meals[mid] || []).some(it => it.opts[0] && food(it.opts[0].f) && !((day.meals || {})[mid] || []).some(e => e.pl === it.id) && (day.adj || {})[it.id] !== 0)
  || ((day.extra || {})[mid] || []).length > 0;
// "Já comeu?" (Gian 23/12): 15 min depois do horário de uma refeição com item por marcar, o app pergunta.
// Sem resposta, o sugestor conta a refeição como planejada: não trata como pulada e não põe sugestão nela.
// day.ask[mid] = {t: minuto até quando não pergunta de novo, s: 'later' (ainda vou comer) | 'ate' (já comi, vai marcar)}
const ASK_AFTER = 15, ASK_AGAIN = 15;
function mealWaits(day, m, cut) {
  return mod('diet') && mealOpen(day, m.id) && !notStarted(day, m, cut);
}
// hoje: 'open' (ainda pode receber sugestão), 'held' (passou e espera resposta: conta como planejada) ou 'past'
function mealPhase(day, m, nm, cut) {
  const mt = mealTime(m);
  if (mt == null || nm < 0) return 'open';
  const a = (day.ask || {})[m.id];
  if (a && a.s === 'later' && a.t > nm) return 'open';
  const waits = mealWaits(day, m, cut);
  if (a && a.s === 'ate' && waits) return 'held';
  if (nm <= mt + 60) return 'open';
  return waits ? 'held' : 'past';
}
// a refeição que o app está perguntando agora (só hoje; uma de cada vez, a mais cedo)
function askMeal(date) {
  if (date !== todayISO() || !mod('diet') || !S.plan) return null;
  const day = getDay(date), nm = nowMinutes(), cut = startCut(date);
  return S.settings.meals.find(m => {
    const mt = mealTime(m), a = (day.ask || {})[m.id];
    return mt != null && nm >= mt + ASK_AFTER && !(a && a.t > nm) && mealWaits(day, m, cut);
  }) || null;
}
const mealShort = m => m.name.replace(/^.*?·\s*/, '');
function askHtml(date, m) {
  const some = (getDay(date).meals[m.id] || []).length > 0, b = (a, t) => `<button class="linkish" data-action="${a}" data-meal="${m.id}">${t}</button>`;
  return `<div class="ask"><div class="ask-q">${esc(mealShort(m))} (${hm(mealTime(m))}): ${some ? 'terminou?' : 'já comeu?'}</div>
    <div class="ask-b">${some ? b('ask-no', 'Já comi, não vou comer o resto') + b('ask-later', 'Ainda vou') : b('ask-ate', 'Já comi') + b('ask-later', 'Ainda vou') + b('ask-no', 'Hoje não')}</div></div>`;
}
// itens cinza de uma refeição que o sugestor pode mexer
function pendOf(date, mid) {
  const day = getDay(date), m = S.settings.meals.find(x => x.id === mid);
  return (S.plan.meals[mid] || []).filter(it => it.opts[0] && food(it.opts[0].f) && !(day.meals[mid] || []).some(e => e.pl === it.id) && (day.adj || {})[it.id] !== 0 && !handQ(day, it.id))
    .map(it => {
      const hasAdj = (day.adj || {})[it.id] != null, oi = (day.adjO || {})[it.id] != null ? planOi(date, it) : recentOi(it, date);
      const q = hasAdj ? day.adj[it.id] : it.opts[oi].q, f = food(it.opts[oi].f);
      // a troca que ele costuma fazer (melão no lugar do abacaxi) não é igual ao item do plano: ao mexer nela,
      // essa diferença passa a contar (é o que acontece depois de aceitar), então a sugestão já considera
      let sw = null;
      if (!hasAdj && oi !== 0 && food(it.opts[0].f)) { const a = macrosOf(f, q), b = macrosOf(food(it.opts[0].f), it.opts[0].q); sw = {k: a.k - b.k, p: a.p - b.p, c: a.c - b.c, g: a.g - b.g}; }
      // o que já foi aumentado hoje não é sugerido para diminuir (e vice-versa): nada de vai e volta
      const lock = hasAdj ? Math.sign(q - it.opts[oi].q) : 0;
      return {it, oi, f, q, meal: m, sw, lock};
    });
}
// central de sugestões: um saldo só para o dia, resolvido com os itens cinza de todas as refeições que faltam.
// Alimento novo vai para a refeição que já tem mais daquele macro (proteína no almoço/jantar, por exemplo).
function dayOpts(date, cs) {
  if (shareOk(cs.def)) return [];
  const pend = cs.remaining.flatMap(m => pendOf(date, m.id));
  const big = {}; for (const k of ['p', 'c', 'g']) big[k] = [...cs.remaining].sort((a, b) => (planMealTotal(b.id)[k] || 0) - (planMealTotal(a.id)[k] || 0))[0];
  const addMeal = f => { const e = {p: 4 * f.p, c: 4 * f.c, g: 9 * f.g}; return big[Object.keys(e).sort((a, b) => e[b] - e[a])[0]] || cs.next; };
  addMeal.meals = cs.remaining;
  // trava de bom senso: carbo ou gordura que já foi comido até a meta do dia não recebe mais nada
  // (nem alimento novo rico nele, nem aumento de item do plano rico nele)
  const eat = dayTotal(getDay(date)), goal = dayGoal(date);
  addMeal.full = ['c', 'g'].filter(m => eat[m] >= goal[m] - STOL[m]);
  // sem modo "relaxado": se nada resolve de verdade, para (o resto vai para amanhã) em vez de soltar migalhas
  const o = compOptions(cs.def, pend, date, cs.next.id, false, addMeal);
  return o.length ? o : fatCut(cs, pend);
}
// Passou muito da gordura (Gian 29/12: polpa de coco, e nenhuma sugestão de reduzir). As opções normais precisam resolver boa
// parte do saldo, e as próximas refeições quase nunca têm tanta gordura assim: com 30 g de coco sugeria, com 50 g parava.
// Aqui sai o que dá: menos dos itens em que a gordura é o principal, sem tirar proteína nem carbo da meta (se a proteína
// cair, sobe um item magro que já está no plano). Um item que já mudou hoje não entra de novo, para não virar migalha
function fatCut(cs, pend) {
  const over = -cs.def.g; if (over < TOL.g) return [];
  const mk = (x, d) => { const sw = x.sw || ZERO, v = {}; for (const m of ['k', 'p', 'c', 'g']) v[m] = x.f[m] * d / 100 + (sw[m] || 0); return {c: {kind: 'adj', f: x.f, it: x.it, q: x.q, oi: x.oi, meal: x.meal, sw: x.sw, lock: x.lock, pen: 1}, x: d, v}; };
  const share = (f, m) => W[m] * f[m] / (4 * f.p + 4 * f.c + 9 * f.g || 1), ok = pend.filter(x => !x.lock && x.q > 0 && !/ômega|omega|cápsula/i.test(x.f.n));
  // mesmos limites das outras sugestões: tira inteiro só o que é pouco (até 20 g); do resto, até 60%
  const cuts = ok.filter(x => share(x.f, 'g') >= 0.45).map(x => mk(x, x.q < 20 ? -x.q : -Math.round(x.q * 0.6 / 5) * 5)).filter(o => o.x && o.v.g <= -1).sort((a, b) => a.v.g - b.v.g).slice(0, 6);
  const lean = [null, ...ok.filter(x => share(x.f, 'p') >= 0.6 && share(x.f, 'g') < 0.25 && !avoided(x.f.id) && !outOf(x.f.id)).flatMap(x => { const o = []; for (let d = 5; d <= Math.min(50, x.q * 0.5); d += 5) o.push(mk(x, d)); return o; })];
  let best = null;
  for (let b = 1; b < 1 << cuts.length; b++) {
    const cut = cuts.filter((_, i) => b >> i & 1); if (cut.length > 4) continue;
    for (const l of lean) {
      const items = l ? [...cut, l] : cut, m = items.reduce((t, o) => addM(t, o.v), ZERO);
      const left = floorP({p: cs.def.p - m.p, c: cs.def.c - m.c, g: cs.def.g - m.g}, cs.def.kx || 0);
      if (-m.g < STOL.g || left.g >= STOL.g) continue;
      if (['p', 'c'].some(k => Math.abs(Math.round(left[k])) >= STOL[k] && Math.abs(left[k]) > Math.abs(cs.def[k]) + 0.5)) continue;
      const score = -m.g - 0.7 * items.length;
      if (!best || score > best.score) best = {score, items, m, left};
    }
  }
  return best ? [best] : [];
}
// perto o bastante (dentro da tolerância do ✓ da refeição): não vale ficar sugerindo migalha
const nearOk = d => ['p', 'c', 'g'].every(m => Math.abs(d[m]) < TOL[m]) && Math.abs(kcalLeft(d)) < 60;
// hora (em minutos do dia) antes da qual as refeições sem registro não contam como puladas: o dia em que a pessoa
// começou a usar o app ou em que o plano vigente foi criado (gerou o plano às 19h29 = café e almoço não foram "pulados")
function startCut(date) {
  const ts = [S.settings.since, vAt(planFor(date))].filter(t => t && iso(new Date(t)) === date);
  if (!ts.length) return -1;
  const d = new Date(Math.max(...ts)); return d.getHours() * 60 + d.getMinutes();
}
const notStarted = (day, m, cut) => cut >= 0 && mealTime(m) + 60 <= cut && !(day.meals[m.id] || []).length;
// planejado do dia = comido + o que ainda falta comer, com trocas, sugestões aceitas e itens tirados.
// É a mesma conta do saldo das sugestões (compState): refeição que passou vale o que foi comido, a que espera o
// "Já comeu?" vale como planejada. Dia que já acabou: só o comido
const plannedTotal = date => toEat(date).reduce((t, x) => addM(t, macrosOf(x.f, x.q)), dayTotal(getDay(date)));
// o que ainda falta comer no dia: [{f, q}] (a mesma lista serve para os macros e para os micronutrientes)
function toEat(date) {
  const t = todayISO(), day = getDay(date), out = [];
  if (date < t) return out;
  const fut = date > t, nm = fut ? -1 : nowMinutes(), cut = fut ? -1 : startCut(date);
  for (const m of S.settings.meals) {
    const early = notStarted(day, m, cut);
    if (!early && mealPhase(day, m, nm, cut) === 'past') continue;
    for (const it of S.plan.meals[m.id] || []) {
      if (!it.opts[0] || !food(it.opts[0].f) || (day.meals[m.id] || []).some(e => e.pl === it.id)) continue;
      const a = early ? null : (day.adj || {})[it.id];
      out.push(a != null ? {f: food(it.opts[planOi(date, it)].f), q: a} : {f: food(it.opts[0].f), q: it.opts[0].q});
    }
    if (!early) for (const x of (day.extra || {})[m.id] || []) { const f = food(x.f); if (f) out.push({f, q: x.q}); }
  }
  return out;
}
function compState(date, sempre) {
  const t = todayISO();
  if (date < t) return null;
  // dia adiante (planejando): nenhuma refeição passou ainda
  const day = getDay(date), fut = date > t;
  const nm = fut ? -1 : nowMinutes();
  const meals = S.settings.meals, cut = fut ? -1 : startCut(date);
  const ph = {}; for (const m of meals) ph[m.id] = mealPhase(day, m, nm, cut);
  const past = meals.filter(m => ph[m.id] === 'past');
  const ca = carryDelta(date);
  let plan = ZERO, ate = ZERO;
  for (const m of past) if (!notStarted(day, m, cut)) { plan = addM(plan, planMealTotal(m.id)); ate = addM(ate, mealTotal(day, m.id)); }
  // ajuste entre dias: entra inteiro no saldo de hoje (negativo = comer menos)
  // de fora das refeições que faltam: refeições que já passaram + ajuste de ontem. Vai para todas, proporcional ao tamanho
  const ext = {k: plan.k - ate.k + ca.k, p: plan.p - ate.p + ca.p, c: plan.c - ate.c + ca.c, g: plan.g - ate.g + ca.g};
  // de cada refeição que falta: o que mudou nela (×, ↑/↓, comido diferente, extra). Resolve na própria refeição
  const own = {};
  let cur;
  const sub = m => { for (const k of ['k', 'p', 'c', 'g']) cur[k] -= m[k]; };
  for (const m of meals.filter(x => !past.includes(x))) {
    cur = own[m.id] = {k: 0, p: 0, c: 0, g: 0};
    const done = day.meals[m.id] || [];
    for (const it of S.plan.meals[m.id] || []) {
      const f = it.opts[0] && food(it.opts[0].f); if (!f) continue;
      const orig = macrosOf(f, it.opts[0].q);
      const e = done.find(x => x.pl === it.id);
      if (e) { const em = entryMacros(e); sub({k: em.k - orig.k, p: em.p - orig.p, c: em.c - orig.c, g: em.g - orig.g}); }
      else { const a = (day.adj || {})[it.id]; if (a != null) { const r = macrosOf(food(it.opts[planOi(date, it)].f), a); sub({k: r.k - orig.k, p: r.p - orig.p, c: r.c - orig.c, g: r.g - orig.g}); } }
    }
    for (const e of done) if (!e.pl) sub(entryMacros(e));
    // sugestões aceitas e ainda não comidas
    for (const x of ((day.extra || {})[m.id] || [])) { const f = food(x.f); if (f) sub(macrosOf(f, x.q)); }
  }
  // refeições abertas: horário ainda não passou e ainda tem item cinza (ou sugestão) por comer.
  // As fechadas ficam como estão; o que mudou nelas vai para as abertas.
  // a que espera o "Já comeu?" fica como planejada: nem pulada, nem recebe sugestão
  const open = meals.filter(x => ph[x.id] === 'open' && mealOpen(day, x.id));
  const remaining = open;
  for (const m of meals) if (!past.includes(m) && !remaining.includes(m)) for (const k of ['k', 'p', 'c', 'g']) ext[k] += own[m.id][k];
  const def = {...ext}; for (const m of remaining) for (const k of ['k', 'p', 'c', 'g']) def[k] += own[m.id][k];
  const cs = {def: protFloor(def), raw: def, ext, own, next: remaining[0] || null, remaining, open};
  // sem refeição em aberto: não tem o que sugerir, mas o saldo aparece (antes dizia "fechando" mesmo fora)
  if (!sempre && shareOk(cs.def)) return null;
  return cs;
}
// Procura 1 ou 2 ajustes (adicionar alimento e/ou comer menos de um item do plano da próxima refeição)
// que deixem proteína, carbo e gordura juntos o mais perto possível do plano. Peso de cada macro = kcal por grama.
const COMP_FAT = ['Azeite de oliva', 'Pasta de amendoim integral', 'Castanha de caju'];
const W = {p: 4, c: 4, g: 9};
// porção mínima prática para adicionar (ninguém abre uma lata para 5 g de atum)
const MIN_ADD = {'Whey protein concentrado': 15, 'Azeite de oliva': 5, 'Pasta de amendoim integral': 10, 'Castanha de caju': 10, 'Goma de tapioca': 20, 'Proteína texturizada de soja (seca)': 15};
const minAdd = f => MIN_ADD[f.n] || (f.k > 400 ? 10 : 30);
let compMemo = {};
// alimentos que ele comeu nos últimos 7 dias (fora do plano ou como troca)
function recentSet(date) {
  const ids = new Set();
  for (let i = 0; i <= 7; i++) { const x = S.days[addDays(date, -i)]; if (!x) continue; for (const arr of Object.values(x.meals || {})) for (const e of arr) if (e.q > 0 && food(e.f)) ids.add(e.f); }
  return ids;
}
// Monta opções para fechar o saldo. Prioridade: mexer na quantidade do que já está nas próximas refeições
// (com o alimento que ele costuma comer naquele item); depois adicionar algo que ele comeu nos últimos dias;
// por último, alimentos de apoio. Adições sempre em porção prática.
function compOptions(def, pend, date, nextId, relax = false, addMeal = null) {
  const recent = recentSet(date);
  const kx = def.kx || 0;
  const fullM = (addMeal && addMeal.full) || [], rich = f => fullM.some(m => profOf(f)[{c: 1, g: 2}[m]] >= 0.3);
  const key = (relax ? 'r' : '') + (addMeal ? 'd' + fullM.join('') : '') + JSON.stringify([def.p, def.c, def.g, kx].map(r0)) + pend.map(x => x.it.id + x.q + x.oi + (x.sw ? 's' : '') + (x.lock || '')).join();
  if (compMemo[key]) return compMemo[key];
  // erro em kcal de cada macro + o total de kcal (inclui as kcal da proteína que passou, que saem de carbo ou gordura)
  const err = (rp, rc, rg) => (W.p * rp) ** 2 + (W.c * rc) ** 2 + (W.g * rg) ** 2 + 0.6 * (W.p * rp + W.c * rc + W.g * rg + kx) ** 2;
  const base = err(def.p, def.c, def.g);
  const contrib = (c, x, m) => c.f[m] * x / 100 + (x && c.sw ? c.sw[m] : 0);
  // equilíbrio: não "tira de uma e põe na outra" e espalha a mudança pelas refeições, proporcional ao tamanho de cada uma
  const mealK = {}; for (const m of S.settings.meals) mealK[m.id] = planMealTotal(m.id).k || 300;
  // quando falta um macro e sobra outro, trocar um pelo outro é legítimo; senão, mexer nos dois sentidos é desperdício
  const mixed = ['p', 'c', 'g'].some(m => def[m] > TOL[m]) && ['p', 'c', 'g'].some(m => def[m] < -TOL[m]);
  const shape = items => {
    let sum = 0, abs = 0, rel = 0; const load = {};
    for (const {c: C, x} of items) {
      const k = C.f.k * x / 100, mid = C.meal ? C.meal.id : nextId; sum += k; abs += Math.abs(k); load[mid] = (load[mid] || 0) + k;
      if (C.kind === 'adj' && C.q) rel += (x / C.q) ** 2; // cortar ou dobrar um item inteiro pesa
    }
    let lp = 0; for (const mid in load) lp += (load[mid] / mealK[mid]) ** 2;
    return (mixed ? 0.1 : 1) * (abs - Math.abs(sum)) ** 2 + 8000 * lp + 2500 * rel;
  };
  const adjC = pend.filter(x => !/ômega|omega|cápsula/i.test(x.f.n)).map(x => ({kind: 'adj', f: x.f, it: x.it, q: x.q, oi: x.oi, meal: x.meal, sw: x.sw, lock: x.lock, pen: 1,
    steps: (() => {
      // mexer em algo que já está no prato: 5 g já vale. De 1 em 1 g só em alimento denso e pouco (azeite, castanha);
      // o resto vai de 5 em 5 e não fica com 1 a 9 g no prato (3 g de tapioca não é porção)
      const o = [], fine = x.q < 20 && x.f.k >= 350, st = fine ? 1 : 5, up = x.f.k < 50 ? 0 : Math.max(fine ? 2 : 5, Math.round(x.q * 0.5 / st) * st);
      const lo = x.q < 20 ? -x.q : -Math.round(x.q * 0.6 / 5) * 5;
      // teto pela quantidade do plano: aceitar várias vezes não vai somando (350 g de batata-doce virou 1.175 g)
      const q0 = (x.it.opts[x.oi] || x.it.opts[0]).q, capT = fine ? q0 + Math.max(2, Math.round(q0 * 0.5)) : Math.round(q0 * 1.5 / st) * st;
      const upT = Math.min(up, capT - x.q);
      for (let d = lo; d <= upT; d += st) { const left = x.q + d; if (d && (fine || left === 0 || left >= 10)) o.push(d); }
      if (!fine && x.q < 20 && !o.includes(-x.q)) o.unshift(-x.q);
      return o;
    })()}));
  const addC = [];
  for (const c of adjC) if (avoided(c.f.id) || outOf(c.f.id)) c.steps = c.steps.filter(x => x < 0);
  for (const c of adjC) if (c.lock) c.steps = c.steps.filter(x => Math.sign(x) === c.lock);
  for (const c of adjC) if (rich(c.f)) c.steps = c.steps.filter(x => x < 0);
  // não sugere adicionar o que já está nas próximas refeições (aí é melhor aumentar o item) nem ovo
  const seenF = new Set(pend.flatMap(x => x.it.opts.map(o => o.f)));
  // nem o que já foi aceito hoje como sugestão (banana 200 g duas vezes no mesmo jantar)
  { const dd = getDay(date); for (const m of S.settings.meals) for (const x of ((dd.extra || {})[m.id] || [])) seenF.add(x.f); }
  // nem doce/lanche (Nutella, pizza…) como compensação, mesmo que tenha comido esta semana
  const treat = f => (f.fam && !f.ibge) || (f.c > 40 && f.g > 15);
  // porção que faz sentido: até ~350 kcal de um alimento novo; gordura (castanha, azeite) e açúcar (mel) até ~200
  const kcalCap = f => (9 * f.g > 4 * Math.max(f.p, f.c) || (f.c > 70 && f.p < 3)) ? 200 : 350;
  const pushAdd = (f, pen, max) => { if (!f || f.ing || seenF.has(f.id) || avoided(f.id) || outOf(f.id) || (allergyOn() && isDish(f)) || rich(f) || /^ovo/i.test(f.n) || f.k < 30 || treat(f)) return; seenF.add(f.id); const mn = minAdd(f), o = []; max = Math.min(max, Math.max(mn, Math.floor(kcalCap(f) / f.k * 100 / 5) * 5)); for (let x = mn; x <= max; x += 5) o.push(x); addC.push({kind: 'add', f, pen, steps: o, meal: addMeal ? addMeal(f) : null}); };
  for (const id of recent) { const f = food(id); if (f) pushAdd(f, 1.5, COMP_MAX[f.n] || 200); }
  for (const n of [...COMP_PROT, ...COMP_CARB, ...COMP_FAT]) pushAdd(food('b:' + slug(n)), 1.8, COMP_MAX[n] || 200);
  const cands = [...adjC, ...addC];
  const res = [], single = [];
  const rest = (items) => { let p = def.p, c = def.c, g = def.g; for (const {c: C, x} of items) { p -= contrib(C, x, 'p'); c -= contrib(C, x, 'c'); g -= contrib(C, x, 'g'); } return [p, c, g]; };
  // ---- opções que fecham a refeição de uma vez (P, C e G no ✓): primeiro só mexendo nas quantidades dos itens
  // cinza dela (1 a 3 itens); se não der 3 opções assim, entra 1 alimento a mais. Assim, aceitar uma opção encerra
  // as sugestões da refeição, em vez de puxar outra sugestão atrás da outra.
  // (arredondado como aparece na tela: "P −3" sem ✓ não conta como fechado)
  const fam = n => norm(n).split(/[ ,(]/)[0].replace(/e?s$/, ''); // tipo de alimento: "Noz, crua" = "Nozes"
  // o que fica na tela depois da opção: P, C, G e kcal da proteína a mais, cada um com ✓ ou não
  const marks = r => { const d = floorP({p: r[0], c: r[1], g: r[2]}, kx); return [Math.abs(Math.round(d.p)) < STOL.p, Math.abs(Math.round(d.c)) < STOL.c, Math.abs(Math.round(d.g)) < STOL.g, Math.abs(kcalLeft(d)) < 30]; };
  const okLeft = r => marks(r).every(Boolean);
  const full = [], near = [], mfull = []; // mfull: P, C e G no ✓, só as kcal da proteína a mais não fecham
  // quantidade que mais aproxima com um item só (o erro é quadrático: dá para achar direto) e os passos perto dela
  const Wv = [W.p, W.c, W.g];
  const nearSteps = (C, r) => {
    if (C.sw) r = [r[0] - C.sw.p, r[1] - C.sw.c, r[2] - C.sw.g];
    const a = [C.f.p / 100, C.f.c / 100, C.f.g / 100]; let num = 0, den = 0, sW = 0, sA = 0;
    for (let m = 0; m < 3; m++) { num += Wv[m] ** 2 * r[m] * a[m]; den += Wv[m] ** 2 * a[m] ** 2; sW += Wv[m] * r[m]; sA += Wv[m] * a[m]; }
    num += 0.6 * (sW + kx) * sA; den += 0.6 * sA * sA;
    const xs = den ? num / den : 0, o = C.steps.filter(st => Math.abs(st - xs) <= 12);
    return o.length ? o : [C.steps.reduce((b, st) => Math.abs(st - xs) < Math.abs(b - xs) ? st : b, C.steps[0])];
  };
  const solve = sub => {
    const x = sub.map(() => 0);
    const itsOf = xs => { const o = []; sub.forEach((C, i) => { if (xs[i]) o.push({c: C, x: xs[i]}); }); return o; };
    // o objetivo aqui é fechar: o equilíbrio entre refeições pesa pouco (só desempata)
    // e sair da faixa do ✓ pesa muito, para a busca mirar dentro dela
    const box = r => { let t = 0; ['p', 'c', 'g'].forEach((m, i) => { const v = Math.max(0, Math.abs(r[i]) - 0.75 * STOL[m]); t += (Wv[i] * v) ** 2; }); return 30 * t; };
    const obj = xs => { const o = itsOf(xs), r = rest(o); return err(...r) + box(r) + 0.1 * shape(o); };
    for (let round = 0; round < 6; round++) {
      let moved = false;
      for (let i = 0; i < sub.length; i++) {
        const t = x.slice(); t[i] = 0; const r = rest(itsOf(t));
        let bx = x[i], be = x[i] ? obj(x) : Infinity;
        for (const st of nearSteps(sub[i], r)) { t[i] = st; const e = obj(t); if (e < be - 1e-9) { be = e; bx = st; } }
        if (bx !== x[i]) { x[i] = bx; moved = true; }
      }
      if (!moved) break;
    }
    // acabamento: um passo para cima ou para baixo em 1 ou 2 itens, se isso entrar na faixa
    if (!okLeft(rest(itsOf(x)))) {
      let bo = obj(x), bx = x;
      const nb = (xs, i, d) => { const k = sub[i].steps.indexOf(xs[i]) + d, t = xs.slice(); if (k < 0 || k >= sub[i].steps.length) return null; t[i] = sub[i].steps[k]; return t; };
      for (let i = 0; i < sub.length; i++) for (const d of [-1, 1]) {
        const t = nb(x, i, d); if (!t) continue; const e = obj(t); if (e < bo) { bo = e; bx = t; }
        for (let j = i + 1; j < sub.length; j++) for (const d2 of [-1, 1]) { const t2 = nb(t, j, d2); if (!t2) continue; const e2 = obj(t2); if (e2 < bo) { bo = e2; bx = t2; } }
      }
      x.splice(0, x.length, ...bx);
    }
    if (x.some(v => !v)) return null;
    const its = sub.map((C, i) => ({c: C, x: x[i]})), r = rest(its);
    if (!okLeft(r)) { const mk = marks(r); (mk[0] && mk[1] && mk[2] ? mfull : near).push({items: its, e: err(...r) + 0.1 * shape(its) + 60 * its.length}); return null; }
    return {items: its, full: true, cost: its.length + its.reduce((t, o) => t + (o.c.kind === 'add' ? 2.5 * o.c.pen : 3 * (o.x / o.c.q) ** 2), 0) + err(...r) / 400};
  };
  const subsets = (arr, k, st = 0, acc = [], o = []) => { if (acc.length === k) { o.push(acc.slice()); return o; } for (let i = st; i < arr.length; i++) { acc.push(arr[i]); subsets(arr, k, i + 1, acc, o); acc.pop(); } return o; };
  const d0 = [def.p, def.c, def.g], one = C => Math.min(...nearSteps(C, d0).map(x => err(...rest([{c: C, x}])))) * C.pen;
  // com o dia todo são muitos itens cinza: a busca usa os 8 que mais ajudam sozinhos
  const adjS = adjC.filter(C => C.steps.length).map(C => [one(C), C]).sort((a, b) => a[0] - b[0]).slice(0, 8).map(a => a[1]);
  for (let k = 1; k <= Math.min(3, adjS.length); k++) for (const sub of subsets(adjS, k)) { const r = solve(sub); if (r) full.push(r); }
  if (full.length < 3) {
    // 1 alimento a mais (os 8 que mais ajudam sozinhos) com até 2 itens cinza
    // sem repetir o tipo de alimento que já está no prato (outro iogurte junto do iogurte)
    const inMeal = new Set(adjS.map(C => fam(C.f.n)));
    // os 3 melhores de cada tipo (proteína, carbo, gordura), para não vir só castanha e nozes
    const kind = f => { const k = [4 * f.p, 4 * f.c, 9 * f.g]; return k.indexOf(Math.max(...k)); }, per = [0, 0, 0], famSeen = new Set();
    const adds = addC.filter(C => !inMeal.has(fam(C.f.n))).map(C => [one(C), C]).sort((a, b) => a[0] - b[0]).map(a => a[1])
      .filter(C => { const k = kind(C.f), fm = fam(C.f.n); if (per[k] >= 3 || famSeen.has(fm)) return false; per[k]++; famSeen.add(fm); return true; });
    const subs = [[], ...subsets(adjS, 1), ...subsets(adjS, 2)];
    for (const A of adds) for (const sub of subs) { const r = solve([...sub, A]); if (r) full.push(r); }
    // falta muito: 2 alimentos a mais (de tipos diferentes) com até 2 itens cinza
    if (full.length < 3) {
      for (const ss of [[[], ...subsets(adjS, 1)], subsets(adjS, 2)]) {
        if (full.length >= 3) break;
        for (let i = 0; i < adds.length; i++) for (let j = i + 1; j < adds.length; j++) for (const sub of ss) { const r = solve([...sub, adds[i], adds[j]]); if (r) full.push(r); }
      }
      // falta uma refeição inteira (pulou refeição): 3 alimentos a mais, um de cada tipo
      if (full.length < 3 && Math.abs(def.k) > 450) {
        const tk = adds.map(C => [4 * C.f.p, 4 * C.f.c, 9 * C.f.g]).map(k => k.indexOf(Math.max(...k)));
        for (let i = 0; i < adds.length; i++) for (let j = i + 1; j < adds.length; j++) for (let l = j + 1; l < adds.length; l++) {
          if (new Set([tk[i], tk[j], tk[l]]).size < 2) continue;
          for (const sub of [[], ...subsets(adjS, 1)]) { const r = solve([...sub, adds[i], adds[j], adds[l]]); if (r) full.push(r); }
        }
      }
    }
  }
  full.sort((a, b) => a.cost - b.cost);
  const fullOut = [];
  // opções diferentes de verdade: não repete a mesma base com um retoque mínimo a mais (−2 g de azeite),
  // nem a mesma combinação de itens cinza mais de 2 vezes (cottage + fruta A / fruta B / fruta C)
  const core = r => r.items.filter(o => Math.abs(o.c.f.k * o.x / 100) >= 40).map(o => o.c.f.id).sort().join('+');
  const adjKey = r => r.items.filter(o => o.c.kind === 'adj').map(o => o.c.f.id).sort().join('+');
  for (const r of full) {
    const ids = r.items.map(o => o.c.f.id);
    if (fullOut.some(o => o.items.every(a => ids.includes(a.c.f.id)))) continue; // mesma opção com um ajuste a mais
    if (fullOut.some(o => core(o) === core(r))) continue;
    if (fullOut.filter(o => adjKey(o) === adjKey(r)).length >= 2 && adjKey(r)) continue;
    r.m = r.items.reduce((t, it) => { for (const m of ['k', 'p', 'c', 'g']) t[m] += contrib(it.c, it.x, m); return t; }, {k: 0, p: 0, c: 0, g: 0});
    r.left = floorP({p: def.p - r.m.p, c: def.c - r.m.c, g: def.g - r.m.g}, kx);
    fullOut.push(r); if (fullOut.length === 5) break;
  }
  if (!fullOut.length) {
    const pool = mfull.length ? mfull : near;
    pool.sort((a, b) => a.e - b.e);
    const nOut = [];
    for (const r of pool) { if (nOut.some(o => core(o) === core(r))) continue; nOut.push(r); if (nOut.length === 3) break; }
    for (const r of nOut) res.push({e: r.e * 0.5, items: r.items});
  }
  for (let i = 0; i < cands.length; i++) {
    const A = cands[i];
    let best = null;
    for (const x of A.steps) { const its = [{c: A, x}], e = (err(...rest(its)) + shape(its)) * A.pen; if (!best || e < best.e) best = {e, items: its}; }
    if (best) res.push(best);
    single[i] = best ? best.e / A.pen : base;
  }
  for (let i = 0; i < cands.length; i++) {
    const A = cands[i];
    for (let j = i + 1; j < cands.length; j++) {
      const B = cands[j];
      if (A.kind === 'add' && B.kind === 'add') continue;
      let bp = null;
      for (const x of A.steps) {
        const [rp, rc, rg] = rest([{c: A, x}]);
        for (const y of B.steps) { const its = [{c: A, x}, {c: B, x: y}], e = err(rp - contrib(B, y, 'p'), rc - contrib(B, y, 'c'), rg - contrib(B, y, 'g')) + shape(its); if (!bp || e < bp.e) bp = {e, items: its}; }
      }
      // o segundo ajuste só entra se fizer diferença de verdade
      if (bp && bp.e < 0.6 * Math.min(single[i], single[j])) res.push({...bp, e: (bp.e + 30) * 1.1 * Math.max(A.pen, B.pen)});
    }
  }
  // várias porções do plano ao mesmo tempo (até 3 itens), uma pitada em cada refeição
  if (adjC.length > 2) {
    const x = adjC.map(() => 0);
    for (let round = 0; round < 6; round++) for (let k = 0; k < adjC.length; k++) {
      const others = adjC.map((C, i) => ({c: C, x: i === k ? 0 : x[i]})).filter(o => o.x);
      const [rp, rc, rg] = rest(others);
      let bx = 0, be = err(rp, rc, rg) + shape(others) + (others.length >= 3 ? 1e9 : 0);
      for (const d of adjC[k].steps) { const e = err(rp - contrib(adjC[k], d, 'p'), rc - contrib(adjC[k], d, 'c'), rg - contrib(adjC[k], d, 'g')) + 40 + shape([...others, {c: adjC[k], x: d}]); if (e < be && (others.length < 3)) { be = e; bx = d; } }
      x[k] = bx;
    }
    const items = adjC.map((C, i) => ({c: C, x: x[i]})).filter(o => o.x);
    if (items.length > 2) res.push({e: (err(...rest(items)) + shape(items)) * 1.05, items});
  }
  // saldo grande: escolhe até 4 ajustes, um de cada vez, preferindo os itens do plano
  for (const pool of [cands, adjC]) {
    const items = [], used = new Set();
    for (let n = 0; n < 4; n++) {
      const [rp, rc, rg] = rest(items), cur = err(rp, rc, rg);
      let best = null;
      pool.forEach((C, i) => { if (used.has(i)) return; for (const x of C.steps) { const raw = err(rp - contrib(C, x, 'p'), rc - contrib(C, x, 'c'), rg - contrib(C, x, 'g')), gain = (cur + shape(items) - raw - shape([...items, {c: C, x}])) / C.pen; if (!best || gain > best.gain) best = {gain, raw, i, x}; } });
      if (!best || best.raw > cur * 0.8) break;
      used.add(best.i); items.push({c: pool[best.i], x: best.x});
    }
    if (items.length) res.push({e: (err(...rest(items)) + shape(items) + 30 * items.length) * Math.max(...items.map(o => o.c.pen)), items});
  }
  res.sort((a, b) => a.e - b.e);
  const out = [], seen = new Set(fullOut.map(o => o.items.map(it => fam(it.c.f.n)).sort().join('+')));
  for (const r of res) {
    if (err(...rest(r.items)) > base * (relax ? 0.9 : out.length < 3 ? 0.6 : 0.8)) continue; // precisa melhorar de verdade
    const k = r.items.map(it => fam(it.c.f.n)).sort().join('+');
    const lead = fam(r.items[0].c.f.n);
    if (seen.has(k) || (r.items.length < 3 && seen.has(lead))) continue;
    const lf = rest(r.items); if (['p', 'c', 'g'].some((m, i) => Math.abs(def[m]) < STOL[m] && Math.abs(Math.round(lf[i])) >= STOL[m])) continue; // estraga o que já estava ✓
    // no dia: ou deixa algo que estava fora no ✓ (sem estragar outro), ou resolve a maior parte do saldo.
    // Cortar um pouquinho aqui e ali sem fechar nada só gera vai e volta: aí para e o resto fica para amanhã
    if (addMeal) { const a = marks(d0), b = marks(lf); if (b.some((v, i) => !v && a[i]) || (!b.some((v, i) => v && !a[i]) && err(...lf) > 0.6 * base)) continue; }
    if (out.some(o => o.items.every(a => r.items.some(b => b.c.f.id === a.c.f.id)))) continue; // só acrescenta um ajuste pequeno a uma opção já mostrada
    seen.add(k); seen.add(lead);
    r.m = r.items.reduce((t, it) => { for (const m of ['k', 'p', 'c', 'g']) t[m] += contrib(it.c, it.x, m); return t; }, {k: 0, p: 0, c: 0, g: 0});
    r.left = floorP({p: def.p - r.m.p, c: def.c - r.m.c, g: def.g - r.m.g}, kx);
    out.push(r);
    if (out.length === 6) break;
  }
  // saldo pequeno: ou fecha com um toque, ou não sugere nada (migalha que não fecha só gera vai e volta)
  const small = ['p', 'c', 'g'].every(m => Math.abs(def[m]) < TOL[m]);
  const all = small ? fullOut : [...fullOut, ...out];
  // central do dia: espalha os alimentos novos entre as refeições que faltam, pelo tamanho de cada uma,
  // preferindo a que já tem mais daquele macro (não joga 600 kcal num jantar só)
  const ms = addMeal && addMeal.meals || [];
  if (ms.length > 1) for (const r of all) {
    const load = {}; for (const m of ms) load[m.id] = 0;
    for (const it of r.items) if (it.c.kind === 'adj' && it.c.meal && load[it.c.meal.id] != null) load[it.c.meal.id] += contrib(it.c, it.x, 'k');
    for (const it of r.items.filter(o => o.c.kind === 'add').sort((a, b) => contrib(b.c, b.x, 'k') - contrib(a.c, a.x, 'k'))) {
      const k = contrib(it.c, it.x, 'k'), e = {p: 4 * it.c.f.p, c: 4 * it.c.f.c, g: 9 * it.c.f.g}, mac = Object.keys(e).sort((a, b) => e[b] - e[a])[0];
      const tot = ms.reduce((t, m) => t + (planMealTotal(m.id)[mac] || 0), 0) || 1;
      const best = ms.map(m => [(load[m.id] + k) / mealK[m.id] - 0.4 * (planMealTotal(m.id)[mac] || 0) / tot, m]).sort((a, b) => a[0] - b[0])[0][1];
      load[best.id] += k; it.c = {...it.c, meal: best};
    }
  }
  compMemo = {[key]: all, ...(Object.keys(compMemo).length > 20 ? {} : compMemo)};
  return all;
}
// sugestões aceitas que ainda valem: reduções e adições em itens não comidos de refeições que não passaram
// (o × "não vou comer" tem o próprio ↺ e não entra aqui; o que a sugestão mandou tirar entra, marcado em d.adjS)
function liveAdj(date) {
  const d = getDay(date), nm = date === todayISO() ? nowMinutes() : -1, cut = nm < 0 ? -1 : startCut(date);
  const open = S.settings.meals.filter(m => mealPhase(d, m, nm, cut) !== 'past');
  const adj = [], extra = [];
  for (const m of open) {
    for (const it of S.plan.meals[m.id] || []) {
      const a = (d.adj || {})[it.id];
      if (a != null && (a !== 0 || (d.adjS || {})[it.id]) && !handQ(d, it.id) && !(d.fim || {})[it.id] && !((S.shop || {}).undo || []).some(u => u.d === date && u.id === it.id && u.q === a) && !((d.meals || {})[m.id] || []).some(e => e.pl === it.id)) adj.push(it.id);
    }
    for (const x of ((d.extra || {})[m.id] || [])) if (!(x.own && (x.rep || x.reps || x.cv))) extra.push([m.id, x.id]); // troca que a pessoa fez não é sugestão
  }
  return {adj, extra};
}
// parte do saldo do dia que cabe a cada refeição que ainda vai acontecer (proporcional ao tamanho dela no plano)
// parte do saldo do dia para cada refeição, proporcional ao tamanho. Se a parte de uma refeição
// é pequena demais para ajustar, ela passa para a próxima (a última fica com o que sobrar),
// para que um saldo pequeno não se perca dividido em pedaços que nunca viram sugestão.
// parte "de fora" (refeições passadas + ontem) que cabe a cada refeição, proporcional ao tamanho.
// Se a parte de uma refeição é pequena demais para virar sugestão, passa para a próxima (a última fica com o resto).
function extPart(cs, mid) {
  const Z = {k: 0, p: 0, c: 0, g: 0}, tot = cs.remaining.reduce((t, m) => t + (planMealTotal(m.id).k || 1), 0);
  let acc = {...Z};
  for (let i = 0; i < cs.remaining.length; i++) {
    const m = cs.remaining[i], f = (planMealTotal(m.id).k || 1) / tot, last = i === cs.remaining.length - 1;
    for (const k of ['k', 'p', 'c', 'g']) acc[k] += cs.ext[k] * f;
    // decide só pelo pedaço "de fora": se dependesse do que já foi aceito na refeição, aceitar uma sugestão
    // mudaria a divisão e a sugestão seguinte desfaria a anterior (vai e volta)
    const take = last || !shareOk(protFloor(acc));
    if (m.id === mid) return take ? acc : {...Z};
    if (take) acc = {...Z};
  }
  return {...Z};
}
// o que esta refeição precisa resolver = o que mudou nela + a parte dela do que vem de fora
function mealShare(cs, mid) {
  const e = extPart(cs, mid), o = cs.own[mid] || {k: 0, p: 0, c: 0, g: 0};
  return protFloor({k: e.k + o.k, p: e.p + o.p, c: e.c + o.c, g: e.g + o.g});
}
// proteína é piso: a mais não é cortada, mas as kcal dela ficam como meta (kx) para sair de carbo ou gordura
function protFloor(d) {
  d = {...d};
  if (d.p < 0) { d.kx = (d.kx || 0) + d.p * 4; d.p = 0; }
  return d;
}
// kcal da proteína a mais que carbo e gordura ainda não compensaram (comendo menos deles). 0 se não passou proteína.
// O que passou de carbo ou gordura já aparece no C e no G, então não conta de novo aqui
const kcalLeft = d => (d.kx || 0) < 0 ? Math.max(0, -d.kx - 4 * Math.max(0, d.c) - 9 * Math.max(0, d.g)) : 0;
// depois de mexer na proteína com ela já passando: tirar proteína primeiro diminui o que passou
const floorP = (d, kx) => { const raw = d.p + (kx || 0) / 4; return raw < 0 ? {...d, p: 0, kx: raw * 4} : {...d, p: raw, kx: 0}; };
const shareOk = d => ['p', 'c', 'g'].every(m => Math.abs(d[m]) < STOL[m]) && Math.abs(kcalLeft(d)) < 30;
// central de sugestões do dia (topo do Diário e do Hoje)
/* ---------- micronutrientes na tela (Gian 23/12) ---------- */
const miLow = k => MINFO[k][0].replace(/^(\S+)/, w => w.toLowerCase());
const miPor = k => (k === 'fib' ? 'pelas ' : /^vitamina/.test(miLow(k)) ? 'pela ' : 'pelo ') + miLow(k);
// resumo curto: quantas metas o plano bate e o que fica abaixo (vitamina D e sódio à parte)
function microLine(P) {
  if (!microOn()) return '';
  const r = planMicro(P), G = microGoals(); if (!r.K) return '';
  const ks = MORD.filter(k => k !== 'na' && k !== 'vd'), ok = ks.filter(k => r.v[k] >= G[k] * 0.95), low = ks.filter(k => r.cov[k] >= 0.5 && r.v[k] < G[k] * 0.95);
  return `Micronutrientes: ${ok.length} de ${ks.length} na meta${low.length ? `; abaixo: ${low.map(k => `${miLow(k)} (${fmt0(r.v[k] / G[k] * 100)}%)`).join(', ')}` : ''}.${r.v.na > G.na ? ` Sódio acima do limite (${fmt0(r.v.na)} mg, sem o sal de cozinha).` : ''}`;
}
// barra cheia = meta. Mesmas cores dos macros (Gian 29/12): cinza = não vai bater, porque não está planejado; tom claro =
// planejado do dia; tom escuro = comido. Sem p (tela do plano), só o tom escuro.
// O que passa da meta vira uma segunda barra embaixo, como a segunda volta dos anéis e com os mesmos mínimos (Gian 29/12).
// Sódio é limite, não meta: a segunda barra dele é neutra, sem a cor do tema
function microRows(r, G, p) {
  return MORD.map(k => {
    const v = r.v[k], g = G[k], lim = k === 'na', none = (p || r).cov[k] < 0.5 && !((p || r).supp || {})[k];
    const w = x => none || !g ? 0 : Math.min(100, x / g * 100), cls = none ? 'none' : lim ? (v > g ? 'over' : 'ok') : v >= g ? 'ok' : '';
    const pl = p ? Math.max(p.v[k], v) : v, sob = none ? '' : `${pl > g * 1.04 && pl > v ? `<span class="db-p" style="width:${w(pl - g)}%"></span>` : ''}${v > g * 1.015 ? `<span class="db-a" style="width:${w(v - g)}%"></span>` : ''}`;
    return `<div class="mi ${cls}"><div class="mi-h"><span>${MINFO[k][0]}</span><b>${none ? '—' : fmtMi(v)}<small> / ${lim ? 'até ' : ''}${fmtMi(g)} ${MINFO[k][1]}</small></b></div><div class="mi-t">${p ? `<span class="db-p" style="width:${w(pl)}%"></span>` : ''}<span class="db-a" style="width:${w(v)}%"></span></div>${sob ? `<div class="mi-x${lim ? ' lim' : ''}">${sob}</div>` : ''}</div>`;
  }).join('');
}
// Gian 29/12: no dia só as barras; explicação e fonte ficam no Plano (planMicroHtml)
// Gian 23/12: uma linha logo abaixo dos macros do dia, com cara de botão; tocar abre a lista ali mesmo
function microCardHtml(date) {
  if (!microOn() || sugOff(date)) return '';
  const r = dayMicro(date), G = microGoals(), p = plannedMicro(date);
  if (!p.K && !Object.keys(p.supp).length) return '';
  return `<details class="mi-in" data-keep="mi-d" ${keepOpen.has('mi-d') ? 'open' : ''}><summary class="linkish small">Micronutrientes</summary>
    <div class="mi-grid">${microRows(r, G, p)}</div>
  </details>`;
}
function planMicroHtml(P) {
  if (!microOn() || isMinor() || diaryOnly() || P.sugOff) return '';
  const r = planMicro(P), G = microGoals(); if (!r.K) return '';
  // o aviso é só o símbolo (Gian 02/01/2027: "mais discreto, talvez um botão com alertas"); o que falta aparece ao abrir.
  // Suplemento da lista com o nutriente cobre a falta
  const sup = {}; if (mod('supps')) for (const n of supps()) for (const [k, x] of Object.entries(suppDose(n))) sup[k] = (sup[k] || 0) + x;
  const low = MORD.filter(k => k !== 'na' && k !== 'vd' && r.cov[k] >= 0.5 && r.v[k] + (sup[k] || 0) < G[k] * 0.7), b12 = low.includes('b12') && restrOn().includes('vegano');
  const falta = low.length ? `<div class="small mi-falta">Abaixo da meta: <b>${esc(juntaE(low.map(miLow)))}</b>.${b12 ? ` ${B12_VEG}` : ''}${P === S.plan && low.some(k => k !== 'b12' || !b12) ? ' Um plano novo já sai perto das metas. <button class="linkish small" data-action="plan-gen">Gerar outro plano</button>' : ''}</div>` : '';
  return `<details class="mi-in pmi" data-keep="pmi" ${keepOpen.has('pmi') ? 'open' : ''}><summary class="linkish small">Micronutrientes${low.length ? `<span class="mi-al" role="img" aria-label="Há nutrientes abaixo da meta">${icon('alerta')}</span>` : ''}</summary>
    ${falta}<div class="mi-grid">${microRows(r, G)}</div>
    <div class="small muted mi-note">O dia inteiro do plano, com o principal de cada item e sem suplementos. Sódio sem o sal que você põe. Vitamina D vem mais do sol.</div></details>`;
}
const B12_VEG = 'Comida vegetal quase não tem B12: numa dieta vegana ela costuma vir de suplemento.';
// refeições do dia que ainda dá para mudar: hoje, as que não passaram; dia adiante, todas
function microOpenMeals(date) {
  const t = todayISO(); if (date < t) return [];
  const day = getDay(date), nm = date > t ? -1 : nowMinutes();
  const cut = nm < 0 ? -1 : startCut(date);
  return S.settings.meals.filter(m => mealPhase(day, m, nm, cut) === 'open' && mealOpen(day, m.id));
}
// o que anda faltando (Gian 23/12): média abaixo de 70% da meta na janela do nutriente, com dias registrados suficientes.
// Vitamina D fica de fora (o sol faz a maior parte) e sódio é limite.
function dayProjMicro(date) {
  const r = dayMicro(date), v = {...r.v}, day = getDay(date), add = (f, q) => { const mi = microOf(f); if (mi) for (const k of MK) v[k] += (mi[k] || 0) * q / 100; };
  for (const m of S.settings.meals) {
    for (const p of pendOf(date, m.id)) add(p.f, p.q);
    for (const x of ((day.extra || {})[m.id] || [])) { const f = food(x.f); if (f) add(f, x.q); }
  }
  return v;
}
function microNeeds(date) {
  const G = microGoals(), out = [], proj = dayProjMicro(date);
  for (const k of MORD) {
    if (k === 'na' || k === 'vd') continue;
    const a = microAvg(date, k); if (a.avg == null || a.n < (a.N >= 7 ? 3 : 2)) continue;
    if (a.avg < G[k] * 0.7 && proj[k] < G[k]) out.push({k, pct: a.avg / G[k], n: a.n, N: a.N, need: G[k] - proj[k]});
  }
  return out.sort((a, b) => a.pct - b.pct);
}
// troca num item ainda não comido do plano: primeiro da mesma família (fruta por fruta), com os mesmos macros
// o que a pessoa costuma ter em casa: comeu nos últimos 60 dias ou está no plano (Gian 23/12: "só sugere amora... não tenho amora")
function miKnown(date) {
  const ids = new Set(), from = addDays(date, -60);
  for (const [d, day] of Object.entries(S.days)) if (d >= from && d <= date) for (const arr of Object.values(day.meals || {})) for (const e of arr) ids.add(e.f);
  for (const P of allPlans()) for (const its of Object.values(P.meals || {})) for (const it of its) for (const o of it.opts) ids.add(o.f);
  return ids;
}
// sugestão de micro não estraga os macros (Gian 29/12: "tá dando muita sugestão que tá estragando os macros"): com ela, P, C
// e G do dia ficam no ✓ ou, se já estavam fora, não pioram. Parte do dia como ele está agora, então as já aceitas contam.
// d = o que a sugestão soma ao dia. Volta o quanto mexe (0 = nada) ou null se não pode
function microCabe(raw, d) {
  const a = protFloor(raw), b = protFloor({k: raw.k - d.k, p: raw.p - d.p, c: raw.c - d.c, g: raw.g - d.g});
  const ok = (x, y, t) => Math.abs(y) < t || Math.abs(y) <= Math.abs(x);
  if (!['p', 'c', 'g'].every(m => ok(a[m], b[m], STOL[m])) || !ok(kcalLeft(a), kcalLeft(b), 30)) return null;
  return ['p', 'c', 'g'].reduce((t, m) => t + Math.max(0, Math.abs(b[m]) - Math.abs(a[m])) / STOL[m], 0);
}
const MI_GAIN = 0.1; // ganho mínimo para valer a sugestão: 10% da meta do dia
const GEN_ALL = new Set(Object.values(GEN).flat());
// troca num item ainda não comido do plano: primeiro da mesma família (fruta por fruta), com os mesmos macros, e do que a
// pessoa já come; fruta rara ou cara (amora, mirtilo) fica por último. Volta o item e até 3 opções.
function microSwap(date, k, used, need, known) {
  const day = getDay(date), G = microGoals(), no = new Set(day.miNo || []), raw = (compState(date, true) || {}).raw; let best = null; if (!raw) return null;
  for (const m of microOpenMeals(date)) for (const p of pendOf(date, m.id)) {
    if ((day.adj || {})[p.it.id] != null || used.has(p.it.id)) continue;
    const mi0 = microOf(p.f); if (!mi0) continue;
    const v0 = (mi0[k] || 0) * p.q / 100, pr0 = genPrice(p.f.id);
    const cands = [...p.it.opts.map((o, j) => ({f: food(o.f), q: o.q, oi: j})).filter(x => x.oi !== p.oi), ...itemAutoSubs(p.it, 30, true).map(x => ({f: x.f, q: x.q, oi: -1}))];
    const opts = [];
    for (const c of cands) {
      if (!c.f || avoided(c.f.id) || outOf(c.f.id) || no.has(c.f.id) || c.f.id === p.f.id || opts.some(o => o.c.f.id === c.f.id)) continue;
      const mi = microOf(c.f); if (!mi || mi[k] == null) continue;
      const gain = mi[k] * c.q / 100 - v0; if (gain < G[k] * MI_GAIN) continue;
      if (c.q > Math.max(p.q * 2.2, p.q + 150)) continue;
      const x = macrosOf(c.f, c.q), y = macrosOf(p.f, p.q), mexe = microCabe(raw, {k: x.k - y.k, p: x.p - y.p, c: x.c - y.c, g: x.g - y.g}); if (mexe == null) continue;
      const pr = genPrice(c.f.id), dear = pr != null && pr > 6 && pr > (pr0 || 3) * 2;
      const sc = (subNear(p.f, c.f) ? 10 : 0) + Math.min(gain / need, 1.2) * 2 - Math.max(0, c.q / p.q - 1.3) + (c.oi > 0 ? 1 : 0)
        + (known.has(c.f.id) ? 1 : GEN_ALL.has(c.f.n) ? 0.5 : 0) - (dear ? 1.5 : 0) - mexe * 0.5;
      opts.push({c, gain, sc});
    }
    if (!opts.length) continue;
    opts.sort((a, b) => b.sc - a.sc);
    if (!best || opts[0].sc > best.opts[0].sc) best = {k, m, p, opts: opts.slice(0, 2).sort((a, b) => b.gain - a.gain)};
  }
  return best;
}
// o que não se sugere pelo nutriente (Gian 23/12: "chocolate fibra?")
const MI_SRC_NO = /chocolate|cacau|doce|bolo|biscoito|bolacha|sorvete|acucar|\bmel\b|geleia|refrigerante|pudim|brigadeiro|achocolatado|frit|whey|proteina isolada|suplement|farinha lactea/;
// sem troca possível (Gian 23/12: "escreveu isso e não deu sugestão nenhuma"): acrescentar uma porção leve
// (verdura, fruta, leguminosa) numa refeição que ainda vai acontecer; o sugestor de macros ajusta o resto
function microAdd(date, k, need, known, used) {
  const open = microOpenMeals(date); if (!open.length) return null;
  const m = open.find(x => /almo|jant/i.test(x.name)) || open[0];
  const day = getDay(date), g = microGoals()[k] || 1, no = new Set(day.miNo || []), raw = (compState(date, true) || {}).raw; if (!raw) return null;
  // o que já está no dia (comido ou sugestão aceita) não aparece de novo
  for (const arr of [...Object.values(day.meals || {}), ...Object.values(day.extra || {})]) for (const e of arr) no.add(e.f);
  const opts = window.BASE_FOODS.map(f => food('b:' + slug(f.n))).filter(f => f && f.k >= 15 && !avoided(f.id) && !outOf(f.id) && !hardHere(f, known) && !no.has(f.id) && !used.has(f.id) && !MI_SRC_NO.test(norm(f.n)))
    .map(f => { const q = round5(f.u || 100), gain = ((microOf(f) || {})[k] || 0) * q / 100, kc = f.k * q / 100;
      return {f, q, gain, kc, mexe: microCabe(raw, macrosOf(f, q)), sc: Math.min(gain / need, 1.2) * 2 + (known.has(f.id) ? 1 : GEN_ALL.has(f.n) ? 0.5 : 0) - kc / 100}; })
    .filter(x => x.mexe != null && x.gain >= g * MI_GAIN && x.kc <= 120).sort((a, b) => (b.sc - b.mexe * 0.5) - (a.sc - a.mexe * 0.5))
    // um de cada (cenoura crua, cozida e baby contam como uma só)
    .filter((x, i, A) => A.findIndex(y => norm(y.f.n).split(' ')[0] === norm(x.f.n).split(' ')[0]) === i).slice(0, 2);
  return opts.length ? {m, opts} : null;
}
function microHubHtml(date) {
  if (!microOn() || date < todayISO() || S.settings.microHub === false || !S.settings.meals.some(m => planMealTotal(m.id).k)) return '';
  // um nutriente por vez: o que mais falta e tem o que fazer sem mexer nos macros. Sem nada assim, não sugere
  const known = miKnown(date), list = [];
  for (const n of microNeeds(date)) {
    const sw = microSwap(date, n.k, new Set(), n.need, known), add = sw ? null : microAdd(date, n.k, n.need, known, new Set());
    if (sw || add) { list.push({...n, sw, add}); break; }
  }
  if (!list.length) return '';
  compCache.micro = list;
  const G = microGoals(), short = m => esc(m.name.replace(/^.*·\s*/, ''));
  return {n: list.length, html: `${list.map((x, i) => { const u = MINFO[x.k][1], nl = miLow(x.k);
      const head = `<div class="mi low"><div class="mi-h"><span>${MINFO[x.k][0]}</span><b>${fmt0(x.pct * 100)}%<small> da meta · média de ${x.n} dias</small></b></div><div class="mi-t"><span class="db-a" style="width:${Math.min(100, x.pct * 100)}%"></span></div></div>`;
      const vegB12 = x.k === 'b12' && restrOn().includes('vegano') ? '<div class="small muted">No vegano, a B12 só vem de suplemento ou alimento fortificado: vale falar com o nutricionista.</div>' : '';
      if (!x.sw && x.add) return `<div class="mi-s">${head}${vegB12}${premWrap('sug', `<div class="small mi-do">Acrescentar no ${short(x.add.m)}</div>
        ${x.add.opts.map((o, j) => `<button class="comp-o" data-action="micro-add" data-i="${i}" data-j="${j}"><span><b>+ ${esc(o.f.n)} ${fmt0(o.q)} g</b></span><small>+${fmtMi(o.gain)} ${u} de ${nl} · ${fmt0(o.kc)} kcal</small></button>`).join('')}
        <button class="linkish small" data-action="micro-no" data-i="${i}">Não tenho ${x.add.opts.length > 1 ? 'nenhum destes' : 'esse'}</button>`)}</div>`;
      const {p, m, opts} = x.sw;
      return `<div class="mi-s">${head}${vegB12}${premWrap('sug', `<div class="small mi-do">No ${short(m)}, trocar <s>${esc(p.f.n)} ${fmt0(p.q)} g</s> por</div>
        ${opts.map((o, j) => `<button class="comp-o" data-action="micro-swap" data-i="${i}" data-j="${j}"><span><b>${esc(o.c.f.n)} ${fmt0(o.c.q)} g</b></span><small>+${fmtMi(o.gain)} ${u} de ${nl}${subNear(p.f, o.c.f) ? '' : ' · outro tipo'}</small></button>`).join('')}
        <button class="linkish small" data-action="micro-no" data-i="${i}">Não tenho ${opts.length > 1 ? 'nenhum destes' : 'esse'}</button>`)}</div>`; }).join('')}`};
}
function hubHtml(date) { const st = sugState(date); if (st === 'off' || date < todayISO()) return ''; if (st === 'hq') return S.settings.meals.some(m => planMealTotal(m.id).k) || Object.values((S.days[date] || {}).meals || {}).some(a => a && a.length) ? hqCardHtml() : ''; if (st === 'ask') return S.settings.meals.some(m => planMealTotal(m.id).k) ? sqHtml() : ''; 
  // uma caixa só, com macros e micros para alternar (Gian 29/12: "o micronutrientes teria que estar ali dentro também").
  // Sem sugestão de macro, hubMacroHtml devolve só o aviso de como está o dia, que fica fora da caixa
  const ma = hubMacroHtml(date), mi = microHubHtml(date), has = {macro: ma && ma.html, micro: mi && mi.html}, aviso = has.macro ? '' : ma;
  if (!has.macro && !has.micro) return aviso;
  const both = has.macro && has.micro, tab = both ? hubTab : has.macro ? 'macro' : 'micro', n = (ma.n || 0) + (mi.n || 0);
  const bt = (k, l, x) => `<button class="${tab === k ? 'on' : ''}" data-action="hub-tab" data-v="${k}" aria-pressed="${tab === k}">${l} <small>${x}</small></button>`;
  return `${aviso}<div class="comp hub" data-anim="comp:day">
    <div class="comp-h comp-tg"><span class="hub-t">Sugestões do dia</span><span class="hub-n" aria-label="${n} ${n === 1 ? 'sugestão' : 'sugestões'}">${n}</span></div>
    ${both ? `<div class="seg hub-seg" role="group">${bt('macro', 'Macros', ma.n)}${bt('micro', 'Micros', mi.n)}</div>` : has.micro ? '<div class="fin-l">Micronutrientes</div>' : ''}${has[tab]}</div>`;
}
function hubMacroHtml(date) {
  if (date < todayISO() || !S.settings.meals.some(m => planMealTotal(m.id).k)) return '';
  const fut = date > todayISO(), esteDia = fut ? 'Esse dia' : 'Hoje', prox = fut ? 'do dia seguinte' : 'de amanhã';
  const dd = S.days[date] || {}, cs = compState(date);
  const lv = liveAdj(date), nAdj = lv.adj.length + lv.extra.length;
  const undoAdj = nAdj ? `<button class="linkish small" data-action="unadj-all">Desfazer ${nAdj === 1 ? 'sugestão aceita' : `sugestões aceitas (${nAdj})`}</button>` : '';
  const okBadge = `<div class="daystat ok">✓ Dia dentro da meta${nAdj ? ` ${undoAdj}` : ''}</div>`;
  if (!cs) return okBadge;
  const short = m => esc(m.name.replace(/^.*·\s*/, ''));
  // sem mais o que ajustar: como o dia termina e, com "Equilibrar entre dias", para onde vai o resto
  const fim = `<div class="daystat done"><span class="fin-l">${esteDia} termina assim</span>${finHtml(cs.def)}${cs.next && cs.def.g <= -TOL.g ? `<span class="small">O que falta comer ${fut ? 'nesse dia' : 'hoje'} quase não tem gordura para tirar.</span>` : ''}${S.settings.carry ? `<span class="small">A diferença entra na meta ${prox}.</span>` : ''}${undoAdj}</div>`;
  if (!cs.next) return !dayHasFood(dd) ? '' : nearOk(cs.def) ? okBadge : fim;
  const opts = dayOpts(date, cs);
  compCache.day = opts;
  // nada mais resolve hoje (já comeu a mais e não sobra de onde tirar): para de sugerir. Com "Equilibrar entre dias"
  // ligado, o resto entra na meta de amanhã
  if (!opts.length) return nearOk(cs.def) ? okBadge : fim;
  const more = compMore.day;
  const itemTxt = it => it.c.kind === 'add' ? `+ ${esc(it.c.f.n)} <b>${fmt0(it.x)} g</b>` : `${esc(it.c.f.n)} <s class="muted">${fmt0(it.c.q)} g</s> → <b>${it.c.q + it.x ? fmt0(it.c.q + it.x) + ' g' : 'tirar'}</b>`;
  // itens agrupados pela refeição onde entram
  const optTxt = o => S.settings.meals.map(m => [m, o.items.filter(it => (it.c.meal ? it.c.meal.id : cs.next.id) === m.id)]).filter(x => x[1].length)
    .map(([m, its]) => `<span class="comp-mt">${short(m)}</span>${its.map(itemTxt).join('<br>')}`).join('');
  // primeiro as opções que fecham o dia de uma vez; os ajustes pequenos ficam em "Ver mais opções"
  // na tela Hoje só a primeira (Gian 23/12: a caixa ocupava muito espaço)
  const nFull = opts.filter(o => o.full).length, nVis = cur.area === 'hoje' ? 1 : Math.min(3, nFull || opts.length), pr = premium();
  return {n: Math.min(3, nFull || opts.length), html: `<span class="fin-l">Sem mudar nada, ${fut ? 'o dia' : 'hoje'} termina assim</span>${finHtml(cs.def)}
    ${premWrap('sug', (pr ? opts : opts.slice(0, nVis)).map((o, i) => `${i === nFull && i > 0 && more && nFull < opts.length ? '<div class="comp-sep small muted">Pequenos ajustes</div>' : ''}<button class="comp-o ${o.full ? 'full' : ''} ${i >= nVis && !more ? 'hide' : ''}" data-action="comp-add" data-i="${i}"><span>${optTxt(o)}</span><span class="selo ${o.full ? 'cheio' : 'meio'}"><i aria-hidden="true">${o.full ? '✓' : ''}</i>${o.full ? 'Meta fechada' : 'Meta parcial'}</span></button>`).join(''))}
${(pr && opts.length > nVis) || nAdj ? `<div class="comp-f">${pr && opts.length > nVis ? `<button class="linkish small" data-action="comp-more">${more ? 'Ver menos' : 'Ver mais opções'}</button>` : ''}${undoAdj}</div>` : ''}`};
}
let compCache = {}, undoComp = () => {}, compSplit = true, compMore = {};
// a caixa de sugestões fica sempre aberta (Gian 02/01: "deixam de ser um drop down")
let hubTab = 'macro';
// como o dia termina, por macro (Gian 29/12: "P 0 · C +2 · G −9 g" não dizia se era o que falta, o que sobra ou o efeito de
// aceitar). Fica só no alto da caixa; cada sugestão leva um selo, "Meta fechada" ou "Meta parcial" (Gian 29/12: "não precisa detalhar")
const finTxt = (def, m) => { const d = Math.round(def[m]); return Math.abs(d) < STOL[m] ? '' : d > 0 ? `faltam ${d} g` : `${-d} g a mais`; };
function finHtml(def) {
  const kc = kcalLeft(def);
  return `<span class="fin">${['p', 'c', 'g'].map(m => { const t = finTxt(def, m); return `<span class="${t ? 'off' : 'ok'}"><small><i class="dot ${m}"></i>${MCOL[m][1]}</small><b>${t || '✓'}</b></span>`; }).join('')}${kc >= 30 ? `<span class="off"><small>Calorias</small><b>${fmt0(kc)} a mais</b></span>` : ''}</span>`;
}
// divide x gramas em n partes de 5 em 5 g (a primeira refeição leva a sobra)
function splitQ(x, n) {
  n = Math.max(1, Math.min(n, Math.floor(x / 5)));
  const base = Math.floor(x / n / 5) * 5, out = Array(n).fill(base);
  out[0] += x - base * n;
  return out;
}

/* ---------- faixa de 7 dias: o dia aberto sempre no meio, com 3 dias de cada lado (Gian 29/12), sem título; a data fica
   embaixo de cada bandeirinha. Nos dias à frente aparece o planejado, mais claro. */
const weekEnd = date => addDays(date, 3);
const twDate = d => `<small class="tw-dt">${fmtDM(d)}</small>`;
const kShort = k => k >= 1000 ? fmt1(k / 1000) + 'k' : fmt0(k);
/* ---------- semana da dieta: plano x comido ---------- */
function dietWeekHtml(t, sel = t) {
  const cells = [], today = todayISO();
  for (let i = 6; i >= 0; i--) {
    const d = addDays(t, -i), x = S.days[d], fut = d > today;
    const has = x && dayHasFood(x), tot = has ? dayTotal(x) : null;
    const plan = planDayTotal(d);
    let cls = '', mark = '';
    // hoje ainda não acabou e os dias à frente nem começaram: aparece o total, sem selo
    if (has && plan.k && d < today) {
      // no plano = até 5% da meta de kcal
      const r = tot.k / plan.k, st = Math.abs(r - 1) <= 0.05 ? 'ok' : r > 1 ? 'over' : 'miss';
      cls = st;
      mark = st === 'ok' ? '✓' : st === 'over' ? '+' : '−';
    }
    cells.push(`<div class="tw-c"><button class="tw ${cls} ${fut ? 'fut' : ''} ${d === sel ? 'today' : ''}" data-action="goto-day" data-area="hoje" data-d="${d}" aria-label="${fmtDM(d)}${has ? `, ${fmt0(tot.k)} kcal` : fut && plan.k ? `, planejado ${fmt0(plan.k)} kcal` : ''}">
      <span class="tw-d">${WEEKDAYS[parseISO(d).getDay()][0]}</span>
      <span class="tw-l">${has ? kShort(tot.k) : fut && plan.k ? kShort(plan.k) : '—'}</span>
      <span class="tw-m">${mark}</span></button>${twDate(d)}</div>`);
  }
  return `<div class="tweek bandeiras">${cells.join('')}</div>`;
}
// a média da semana fica só na Evolução (Gian 02/01): os 7 dias que já acabaram, os mesmos da nota. Só a média e a meta
// (a meta em negrito; Gian 23/12)
function mediaSemHtml() {
  if (!mod('diet')) return '';
  const t = todayISO(), a = {k: 0, p: 0, c: 0, g: 0}, goal = {k: 0, p: 0, c: 0, g: 0}; let n = 0;
  for (let i = 7; i >= 1; i--) {
    const d = addDays(t, -i), x = S.days[d]; if (!x || !dayHasFood(x) || !planDayTotal(d).k) continue;
    const tot = dayTotal(x), dg = dayGoal(d); n++;
    for (const m of ['k', 'p', 'c', 'g']) { a[m] += tot[m]; goal[m] += dg[m]; }
  }
  if (!n) return '';
  const v = m => `${fmt0(a[m] / n)} / <b>${fmt0(goal[m] / n)}</b>`;
  return `<section class="card media-sem"><h2>Média da semana <span class="sub">últimos 7 dias</span></h2><div class="wk-avg">${v('k')} kcal<br>${LM.p} ${v('p')} · ${LM.c} ${v('c')} · ${LM.g} ${v('g')} g</div></section>`;
}

/* ---------- semana de treino: previsto x feito ---------- */
const cardioOf = d => ((S.days[d] || {}).cardio || []).reduce((s, c) => s + (c.min || 0), 0);
function trainWeek(t) {
  const st = S.settings, need = st.cardioMin || 30;
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(t, -i), pt = plannedTraining(d), x = S.days[d] || {}, now = todayISO();
    days.push({d, label: pt ? pt.label : null, gym: x.gym, gymT: x.gymT, cm: cardioOf(d), today: d === now, fut: d > now});
  }
  // só conta como perdido o que já passou (hoje e os dias à frente ainda podem acontecer)
  const missed = days.filter(x => !x.today && !x.fut && x.label && x.gym !== true);
  const cardioDays = days.filter(x => x.cm >= need).length;
  const gymDone = days.filter(x => x.gym === true).length;
  const gymPlan = days.filter(x => x.label).length;
  return {days, missed, cardioDays, cardioGoal: st.cardioDays || 5, need, gymDone, gymPlan, started: days.some(x => x.label != null)};
}
const wdShort = d => WEEKDAYS[parseISO(d).getDay()].toLowerCase();
function trainWeekHtml(t, sel = t) {
  const w = trainWeek(t);
  const cells = w.days.map(x => {
    const past = !x.today && !x.fut, cls = x.gym === true ? 'ok' : x.label && past ? 'miss' : x.label === '' ? 'rest' : '';
    return `<div class="tw-c"><button class="tw ${cls} ${x.fut ? 'fut' : ''} ${x.d === sel ? 'today' : ''}" data-action="goto-day" data-area="treino" data-d="${x.d}" aria-label="${esc(shortDate(x.d) + ' ' + (x.label || 'descanso'))}">
      <span class="tw-d">${WEEKDAYS[parseISO(x.d).getDay()][0]}</span>
      <span class="tw-l">${x.label ? esc(({Inferiores: 'Inf.', Superiores: 'Sup.'})[x.label] || x.label.slice(0, 5)) : x.label === '' ? 'desc.' : x.gym === true && x.gymT && x.gymT !== 'Outro' ? esc(({Inferiores: 'Inf.', Superiores: 'Sup.', 'Full body': 'Full'})[x.gymT] || x.gymT.slice(0, 5)) : '—'}</span>
      <span class="tw-m">${x.gym === true ? '✓' : x.label && past ? '✗' : ''}</span>
      <i class="${x.cm >= w.need ? 'on' : ''}"></i></button>${twDate(x.d)}</div>`;
  }).join('');
  const lines = [];
  // mesmo jeito da Dieta: feito / meta (meta em negrito), pequeno
  if (mod('gym')) lines.push(w.started ? `Musculação: ${w.gymDone} / <b>${w.gymPlan}</b> treinos` : `Musculação: ${w.gymDone} ${w.gymDone === 1 ? 'treino' : 'treinos'}`);
  if (mod('cardio')) lines.push(`Aeróbico: ${w.cardioDays} / <b>${w.cardioGoal}</b> dias com ${w.need} min ou mais`);
  if (w.missed.length) lines.push(`Faltou: ${w.missed.map(x => `${esc(x.label)} (${wdShort(x.d)})`).join(', ')}`);
  return `<div class="tweek bandeiras">${cells}</div><div class="small muted wk-avg">${lines.join('<br>')}</div>`;
}
// ---- grupos musculares: estímulos na semana (meta 2x, espaçados) e recuperação ----
// nível 1 = principais, 2 = secundários, 3 = terciários; rec = dias para recuperar
const MUSCLES = [
  ['peito', 'Peito', 1], ['costas', 'Costas', 1], ['ombro-l', 'Ombro lateral', 1], ['quad', 'Quadríceps', 1], ['post', 'Posterior de coxa', 1], ['gluteo', 'Glúteos', 1],
  ['ombro-a', 'Ombro anterior', 2], ['ombro-p', 'Ombro posterior', 2], ['biceps', 'Bíceps', 2], ['triceps', 'Tríceps', 2], ['pant', 'Panturrilha', 2], ['trap', 'Trapézio', 2],
  ['antebraco', 'Antebraço', 3], ['abdut', 'Abdutores', 3], ['adut', 'Adutores', 3], ['abd', 'Abdômen', 3], ['obliq', 'Oblíquos', 3], ['lombar', 'Lombar', 3],
].map(([id, n, t]) => ({id, n, t, rec: t === 1 ? 3 : 2}));
const TIER_N = {1: 'Principais', 2: 'Secundários', 3: 'Terciários'};
// 1 = estímulo direto, 0.5 = indireto (ajuda, mas conta meio)
const TYPE_MUSCLES = {
  Push: {peito: 1, 'ombro-a': 1, 'ombro-l': 1, triceps: 1},
  Pull: {costas: 1, 'ombro-p': 1, biceps: 1, trap: 1, antebraco: 0.5, lombar: 0.5},
  Legs: {quad: 1, post: 1, gluteo: 1, pant: 1, adut: 0.5, abdut: 0.5, lombar: 0.5},
  Inferiores: {quad: 1, post: 1, gluteo: 1, pant: 1, adut: 1, abdut: 1, abd: 0.5, obliq: 0.5},
  Superiores: {peito: 1, costas: 1, 'ombro-l': 1, 'ombro-a': 0.5, 'ombro-p': 0.5, biceps: 1, triceps: 1, trap: 0.5},
  'Full body': {peito: 0.5, costas: 0.5, 'ombro-l': 0.5, quad: 0.5, post: 0.5, gluteo: 0.5, biceps: 0.5, triceps: 0.5, abd: 0.5},
};
// meta de estímulos por músculo em 7 dias: 2x cresce mais que 1x (Schoenfeld 2016); 1x por semana mantém (Spiering 2021)
const muscleGoal = () => (S.settings.tplan || {}).freq || 2;
/* Exercícios: nome na academia, em casa com halteres e sem equipamento; músculos (1 direto, 0,5 ajuda) */
const EX = {
  sq: [['Agachamento livre ou no Smith', 'Agachamento goblet com halter', 'Agachamento livre'], {quad: 1, gluteo: 1, adut: 0.5}, 1],
  lp: [['Leg press', 'Afundo com halteres', 'Afundo'], {quad: 1, gluteo: 0.5}, 1],
  ext: [['Cadeira extensora', 'Agachamento búlgaro com halteres', 'Agachamento búlgaro'], {quad: 1}, 0],
  rdl: [['Levantamento terra romeno', 'Terra romeno com halteres', 'Terra romeno unilateral'], {post: 1, gluteo: 1, lombar: 0.5}, 1],
  lcurl: [['Mesa flexora', 'Stiff unilateral com halter', 'Flexão nórdica com apoio'], {post: 1}, 0],
  hip: [['Elevação de quadril (hip thrust)', 'Hip thrust com halter', 'Elevação de quadril unilateral'], {gluteo: 1, post: 0.5}, 0],
  abdm: [['Cadeira abdutora', 'Abdução de quadril com elástico', 'Abdução de quadril deitado de lado'], {abdut: 1}, 0],
  adm: [['Cadeira adutora', 'Agachamento sumô com halter', 'Agachamento sumô'], {adut: 1, gluteo: 0.5}, 0],
  calf: [['Panturrilha em pé (máquina)', 'Panturrilha em pé com halteres', 'Panturrilha unilateral no degrau'], {pant: 1}, 0],
  bench: [['Supino reto (barra ou halteres)', 'Supino com halteres', 'Flexão de braços'], {peito: 1, triceps: 0.5, 'ombro-a': 0.5}, 1],
  incl: [['Supino inclinado com halteres', 'Supino inclinado com halteres', 'Flexão com pés elevados'], {peito: 1, 'ombro-a': 0.5, triceps: 0.5}, 1],
  ohp: [['Desenvolvimento com halteres', 'Desenvolvimento com halteres', 'Flexão pike'], {'ombro-a': 1, 'ombro-l': 0.5, triceps: 0.5}, 1],
  lat: [['Elevação lateral', 'Elevação lateral com halteres', 'Elevação lateral com elástico'], {'ombro-l': 1}, 0],
  pull: [['Puxada na frente (pulley) ou barra fixa', 'Pullover com halter', 'Barra fixa ou remada invertida'], {costas: 1, biceps: 0.5}, 1],
  row: [['Remada baixa ou curvada', 'Remada curvada com halteres', 'Remada invertida (mesa ou barra baixa)'], {costas: 1, 'ombro-p': 0.5, biceps: 0.5, trap: 0.5}, 1],
  rear: [['Crucifixo inverso ou face pull', 'Crucifixo inverso com halteres', 'Y-T deitado de bruços'], {'ombro-p': 1, trap: 0.5}, 0],
  shrug: [['Encolhimento com halteres', 'Encolhimento com halteres', 'Encolhimento com mochila'], {trap: 1, antebraco: 0.5}, 0],
  bi: [['Rosca direta', 'Rosca alternada com halteres', 'Rosca com mochila ou elástico'], {biceps: 1, antebraco: 0.5}, 0],
  tri: [['Tríceps na polia', 'Tríceps francês com halter', 'Flexão fechada (diamante)'], {triceps: 1}, 0],
  core: [['Abdominal na polia ou prancha', 'Abdominal supra e prancha', 'Abdominal supra e prancha'], {abd: 1, obliq: 0.5}, 0],
  back: [['Extensão lombar (banco romano)', 'Superman no chão', 'Superman no chão'], {lombar: 1, gluteo: 0.5}, 0],
};
// ordem = prioridade dentro do treino (compostos primeiro)
const SESS = {
  'Full body': ['sq', 'bench', 'row', 'rdl', 'ohp', 'pull', 'lat', 'calf', 'bi', 'tri', 'core', 'rear'],
  Superiores: ['bench', 'row', 'ohp', 'pull', 'incl', 'lat', 'rear', 'bi', 'tri', 'shrug'],
  Inferiores: ['sq', 'rdl', 'lp', 'lcurl', 'hip', 'calf', 'ext', 'abdm', 'adm', 'core', 'back'],
  Push: ['bench', 'ohp', 'incl', 'lat', 'tri'],
  Pull: ['pull', 'row', 'rear', 'bi', 'shrug'],
  Legs: ['sq', 'rdl', 'lp', 'lcurl', 'hip', 'calf', 'ext', 'core'],
};
const TGOALS = [['hip', 'Ganhar músculo (estética)'], ['gord', 'Perder gordura sem perder músculo'], ['forca', 'Ficar mais forte'], ['saude', 'Saúde e condicionamento']];
const TLEVEL = [['ini', 'Iniciante (menos de 1 ano)'], ['int', 'Intermediário (1 a 3 anos)'], ['av', 'Avançado (mais de 3 anos)']];
const TPLACE = [['gym', 'Academia'], ['home', 'Em casa, com halteres'], ['body', 'Sem equipamento']];
function splitFor(n, q) {
  if (n <= 2) return Array(Math.max(1, n)).fill('Full body');
  if (n === 3) return q.level === 'ini' || q.goal === 'saude' || q.goal === 'gord' ? ['Full body', 'Full body', 'Full body'] : ['Superiores', 'Inferiores', 'Full body'];
  if (n === 4) return ['Superiores', 'Inferiores', 'Superiores', 'Inferiores'];
  if (n === 5) return ['Superiores', 'Inferiores', 'Push', 'Pull', 'Legs'];
  return ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs'].slice(0, n);
}
// séries por semana por músculo: 10+ para crescer (Schoenfeld 2017); 12 a 20 em quem já treina (Baz-Valle 2022)
const SET_T = {ini: 10, int: 14, av: 18};
function buildTrain(q) {
  const days = [...q.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)), types = splitFor(days.length, q);
  const T = Math.round(SET_T[q.level] * (q.goal === 'saude' ? 0.6 : 1));
  const prio = {1: 1, 2: 0.7, 3: 0.35}, need = {};
  for (const m of MUSCLES) need[m.id] = m.t === 1 ? T : Math.round(T * (m.t === 2 ? 0.6 : 0.4));
  // cada série leva ~2,5 min com descanso, mais ~8 min de aquecimento
  const cap = Math.max(6, Math.floor((q.min - 8) / 2.6));
  const pi = {gym: 0, home: 1, body: 2}[q.place] || 0;
  const uniq = [...new Set(types)], mult = Object.fromEntries(uniq.map(t => [t, types.filter(x => x === t).length]));
  const plan = Object.fromEntries(uniq.map(t => [t, SESS[t].map(k => ({k, s: 0}))])), tot = Object.fromEntries(uniq.map(t => [t, 0]));
  const rem = {...need};
  for (let it = 0; it < 500; it++) {
    let best = null;
    for (const t of uniq) plan[t].forEach((x, idx) => {
      const inc = x.s ? 1 : 2; if (x.s + inc > 4 || tot[t] + inc > cap) return;
      let gain = 0; for (const [m, w] of Object.entries(EX[x.k][1])) { const mm = MUSCLES.find(z => z.id === m); gain += Math.min(Math.max(rem[m], 0), w * inc * mult[t]) * prio[mm.t]; }
      gain = gain / inc * (1 - 0.03 * idx);
      if (!best || gain > best.gain) best = {gain, t, x, inc};
    });
    if (!best || best.gain < 0.05) break;
    best.x.s += best.inc; tot[best.t] += best.inc;
    for (const [m, w] of Object.entries(EX[best.x.k][1])) rem[m] -= w * best.inc * mult[best.t];
  }
  const reps = (c) => q.goal === 'forca' ? (c ? '4–6' : '8–12') : q.goal === 'saude' ? (c ? '8–12' : '12–15') : (c ? '6–10' : '10–15');
  const sessions = {}, mus = {}, weekly = {};
  for (const t of uniq) {
    sessions[t] = plan[t].filter(x => x.s).map(x => [EX[x.k][0][pi], x.s, reps(EX[x.k][2]), x.k]);
    mus[t] = {}; for (const x of plan[t]) if (x.s) for (const [m, w] of Object.entries(EX[x.k][1])) mus[t][m] = Math.max(mus[t][m] || 0, w);
    for (const x of plan[t]) if (x.s) for (const [m, w] of Object.entries(EX[x.k][1])) weekly[m] = (weekly[m] || 0) + w * x.s * mult[t];
  }
  const short = MUSCLES.filter(m => m.t === 1 && (weekly[m.id] || 0) < need[m.id] * 0.8).map(m => m.n);
  // aeróbico: OMS 150 a 300 min/semana de moderado; para perder gordura, perto de 200+ (ACSM 2009)
  const cTot = q.goal === 'gord' ? 200 : 150, cDays = q.cdays, cMin = cDays ? Math.max(20, Math.round(cTot / cDays / 5) * 5) : 0;
  return {goal: q.goal, level: q.level, place: q.place, min: q.min, days, types, sessions, mus, weekly, need, cap, short, T, freq: days.length >= 2 ? 2 : 1, cDays, cMin, made: todayISO()};
}
function tgenSheet() {
  const q = S.settings.tgen || {goal: (goalRate((S.settings.gen || {}).goal) < 0 ? 'gord' : 'hip'), days: [1, 2, 4, 5], min: 60, place: 'gym', level: 'int', cdays: 4};
  const opt = (name, list, v) => list.map(([k, l]) => `<button class="chip ${v === k ? 'on' : ''}" data-action="tg-set" data-k="${name}" data-v="${k}">${l}</button>`).join('');
  sheetCtx = {tq: {...q, days: [...q.days]}};
  openSheet(`<h2>Gerar plano de treino</h2>
    <h3>Objetivo</h3><div class="chips">${opt('goal', TGOALS, q.goal)}</div>
    <h3>Em quais dias você pode fazer musculação?</h3><div class="chips">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="chip ${q.days.includes(d) ? 'on' : ''}" data-action="tg-day" data-d="${d}">${WEEKDAYS[d].slice(0, 3)}</button>`).join('')}</div>
    <h3>Tempo por treino</h3><div class="chips">${opt('min', [[30, '30 min'], [45, '45 min'], [60, '1 h'], [75, '1h15'], [90, '1h30']], q.min)}</div>
    <h3>Onde</h3><div class="chips">${opt('place', TPLACE, q.place)}</div>
    <h3>Há quanto tempo treina</h3><div class="chips">${opt('level', TLEVEL, q.level)}</div>
    <h3>Aeróbico: quantos dias por semana?</h3><div class="chips">${opt('cdays', [0, 1, 2, 3, 4, 5, 6, 7].map(n => [n, n ? String(n) : 'nenhum']), q.cdays)}</div>
    <div class="row" style="margin-top:14px"><button class="btn" data-action="close-sheet">Cancelar</button><div class="spacer"></div><button class="btn primary" data-action="tg-next">Ver o treino</button></div>`);
}
function tgenPreview() {
  const P = sheetCtx.tdraft;
  const byDay = [1, 2, 3, 4, 5, 6, 0].map(d => { const i = P.days.indexOf(d); return `<div class="tg-d ${i >= 0 ? 'on' : ''}"><b>${WEEKDAYS[d].slice(0, 3)}</b><span>${i >= 0 ? esc(P.types[i]) : 'descanso'}</span></div>`; }).join('');
  const why = [P.days.length >= 2 ? 'Cada músculo 2x por semana: cresce mais do que 1x (Schoenfeld, 2016).' : 'Com 1 treino por semana dá para manter força e músculo, desde que com carga alta (Spiering, 2021).',
    P.goal === 'saude' ? 'OMS: força 2 ou mais dias por semana e 150 a 300 min de aeróbico moderado.' : `Meta de ~${P.T} séries por semana nos músculos principais: 10 ou mais cresce mais, e 12 a 20 em quem já treina (Schoenfeld, 2017; Baz-Valle, 2022).`,
    P.goal === 'gord' ? 'Na dieta, manter o volume de treino ajuda a não perder músculo (Roth, 2022), e perder até cerca de 0,7% do peso por semana também (Garthe, 2011).' : P.goal === 'forca' ? 'Para força, cargas mais altas (poucas repetições) rendem mais (Schoenfeld, 2017).' : 'Hipertrofia acontece numa faixa larga de repetições, se a série for perto da falha (1 a 3 repetições sobrando).'];
  openSheet(`<h2>Seu treino</h2>
    <div class="tg-week">${byDay}</div>
    ${Object.entries(P.sessions).map(([t, ex]) => `<div class="gp-meal"><h3>${esc(t)}${P.types.filter(x => x === t).length > 1 ? ` <span class="muted">· ${P.types.filter(x => x === t).length}x por semana</span>` : ''}</h3>${ex.map(([n, sets, r]) => `<div class="gp-it"><span>${esc(n)}</span><b>${sets} × ${r}</b></div>`).join('')}</div>`).join('')}
    <h3>Séries por semana</h3><div class="av-list">${MUSCLES.filter(m => m.t < 3 || (P.weekly[m.id] || 0) >= 1).map(m => `<span class="av">${esc(m.n)} <b>${fmt0(P.weekly[m.id] || 0)}</b></span>`).join('')}</div>
    ${P.short.length ? `<div class="daystat warn" style="margin-top:8px">Com ${P.min} min por treino cabem ~${P.cap} séries; ${esc(P.short.join(', '))} ${P.short.length > 1 ? 'ficam' : 'fica'} abaixo do ideal. Mais tempo ou mais dias resolve.</div>` : ''}
    ${P.cDays ? `<h3>Aeróbico</h3><div class="small">${P.cDays} × ${P.cMin} min por semana, moderado (dá para conversar com esforço). Total ${P.cDays * P.cMin} min.</div>` : ''}
    <h3>Por quê</h3><ul class="small muted tg-why">${why.map(w => `<li>${w}</li>`).join('')}</ul>${fonteDet('treino')}
    <div class="gen-ask"><b>Ficou bom?</b> Os dias e o tempo funcionam?</div>
    <button class="btn primary wide" data-action="tg-use">Sim, usar este treino</button>
    <div class="row wrap" style="margin-top:8px;gap:8px;justify-content:center"><button class="btn soft sm" data-action="tg-back">Mudar respostas</button></div>`);
}
function tgenUse() {
  const P = sheetCtx.tdraft, q = sheetCtx.tq, st = S.settings;
  st.tgen = q; st.tplan = P;
  st.split = {0: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: ''}; P.days.forEach((d, i) => st.split[d] = P.types[i]);
  st.splitStart = st.splitStart && st.splitStart <= todayISO() ? st.splitStart : todayISO();
  if (P.cDays) { st.cardioDays = P.cDays; st.cardioMin = P.cMin; }
  (st.mods ||= {}).gym = true; if (P.cDays) st.mods.cardio = true;
  // o gerador de dieta passa a contar o aeróbico do treino novo (antes ficava com o número antigo)
  const g = st.gen || (st.gen = {}); g.train = P.days.length; g.trMin = P.min; if (P.cDays) g.cMin = P.cDays * P.cMin;
  st.u = now(); save(); closeSheet(); render(); toast('Treino salvo: aparece em Treino e na tela Hoje');
}
function todayExHtml(date) {
  const tp = S.settings.tplan, pt = plannedTraining(date), d = getDay(date), t = d.gymT || (pt && pt.label);
  const ex = tp && t && tp.sessions[t]; if (!ex) return '';
  return `<details class="more-d" data-keep="tex" ${keepOpen.has('tex') ? 'open' : ''} style="margin-top:8px"><summary>Exercícios de ${esc(t)} (${ex.length})</summary>
    ${ex.map(([n, sets, r]) => `<div class="gp-it"><span>${esc(n)}</span><b>${sets} × ${r}</b></div>`).join('')}
    <div class="small muted" style="margin-top:4px">Pare cada série com 1 a 3 repetições sobrando. Quando passar do topo da faixa, aumente a carga.</div></details>`;
}
const gymMuscles = x => x && x.gym === true ? (x.gymM || ((S.settings.tplan || {}).mus || {})[x.gymT] || TYPE_MUSCLES[x.gymT] || {}) : {};
// para cada músculo: estímulos nos últimos 7 dias (sessões em dias seguidos contam uma vez), dias desde o último, % recuperado
function muscleState(t) {
  const out = {};
  for (const m of MUSCLES) {
    let cnt = 0, lastCounted = null, last = null, lastW = 0;
    for (let i = 6; i >= 0; i--) {
      const d = addDays(t, -i), w = gymMuscles(S.days[d])[m.id] || 0;
      if (!w) continue;
      if (lastCounted == null || i <= lastCounted - 2) { cnt += w; lastCounted = i; } else if (w > lastW) cnt += w - lastW;
      last = i; lastW = w;
    }
    if (last == null) for (let i = 7; i <= 14; i++) if (gymMuscles(S.days[addDays(t, -i)])[m.id]) { last = i; break; }
    const rec = last == null ? 1 : Math.min(1, last / m.rec);
    out[m.id] = {cnt: Math.min(cnt, 9), last, rec};
  }
  return out;
}
// sugestão: o treino que mais cobre o que falta na semana entre os músculos já recuperados
function trainSuggest(t, ms = muscleState(t)) {
  const tw = {1: 3, 2: 2, 3: 1};
  let best = null;
  for (const [type, mm] of Object.entries(TYPE_MUSCLES)) {
    let sc = 0; const need = [];
    for (const m of MUSCLES) {
      const w = mm[m.id]; if (!w) continue; const st = ms[m.id], miss = Math.max(0, muscleGoal() - st.cnt);
      sc += w * tw[m.t] * (st.rec >= 1 ? miss : -2 * (1 - st.rec) - 0.5);
      if (miss > 0 && st.rec >= 1 && w === 1) need.push(m);
    }
    if (!best || sc > best.sc) best = {type, sc, need};
  }
  return best && best.sc > 0 ? best : null;
}
function muscleCardHtml(t) {
  const ms = muscleState(t), x = S.days[t] || {}, trained = x.gym === true;
  // quem marcou alguma situação de saúde não recebe treino automático, nem a sugestão do dia
  const noAuto = hqState('t') === 'no' || diaryOnly();
  const sug = !trained && !noAuto && trainSuggest(t, ms), pt = plannedTraining(t);
  const tm = trained && !noAuto && t === todayISO() && trainSuggest(addDays(t, 1));
  const head = trained ? `Hoje: <b>${esc(x.gymT || 'treino')}</b> ✓${tm ? `<br><span class="muted">amanhã: ${esc(tm.type)}${tm.need.length ? ` (falta ${tm.need.map(m => esc(m.n)).join(', ')})` : ''}</span>` : ''}`
    : sug ? `Sugestão para hoje: <b>${esc(sug.type)}</b>${pt && pt.label && pt.label !== sug.type ? ` <span class="muted">(previsto: ${esc(pt.label)})</span>` : ''}${sug.need.length ? `<br><span class="muted">falta na semana: ${sug.need.map(m => esc(m.n)).join(', ')}</span>` : ''}`
    : noAuto ? 'Músculos treinados nos últimos 7 dias.' : `Tudo em dia ou ainda recuperando: <b>descanso</b> ou aeróbico`;
  const pill = m => { const st = ms[m.id], done = st.cnt >= muscleGoal(), recov = st.rec < 1;
    const cls = done ? 'ok' : recov ? 'rec' : 'need';
    return `<span class="mp ${cls}"><span class="mp-n">${esc(m.n)}</span><span class="mp-v">${cls === 'ok' ? '✓ ' : ''}${fmt1(st.cnt).replace(/,0$/, '')}/${muscleGoal()}${recov ? ` · ${Math.round(st.rec * 100)}%` : ''}</span></span>`; };
  const groups = [1, 2, 3].map(tier => `<h3>${TIER_N[tier]}</h3><div class="mps">${MUSCLES.filter(m => m.t === tier).map(pill).join('')}</div>`).join('');
  const nOk = MUSCLES.filter(m => ms[m.id].cnt >= muscleGoal()).length;
  return `<section class="card"><h2>Músculos <span class="sub">${nOk} de ${MUSCLES.length} com ${muscleGoal()}x em 7 dias</span></h2>
    <div class="small" style="line-height:1.5">${head}</div>
    <details class="more-d" data-keep="musc" ${keepOpen.has('musc') ? 'open' : ''}><summary>Ver todos os músculos</summary>${groups}
    <div class="legend" style="margin-top:8px"><span>✓ meta batida</span><span><i class="lg-mp need"></i>falta, já recuperado</span><span><i class="lg-mp rec"></i>recuperando</span></div></details></section>`;
}
// músculos do treino feito: toque alterna direto → indireto → não treinou
function gymMusclesEditHtml(day) {
  const mm = gymMuscles(day);
  const dir = MUSCLES.filter(m => mm[m.id] === 1).map(m => m.n), ind = MUSCLES.filter(m => mm[m.id] === 0.5).length;
  return `<details class="more-d" data-keep="gymm" ${keepOpen.has('gymm') ? 'open' : ''} style="margin-top:8px"><summary>${dir.length ? esc(dir.join(', ')) + (ind ? ` (+${ind} indireto${ind > 1 ? 's' : ''})` : '') : 'Músculos treinados'}</summary>
    <div class="mps" style="margin-top:6px">${MUSCLES.map(m => { const w = mm[m.id] || 0; return `<button class="mp edit ${w === 1 ? 'ok' : w ? 'half' : ''}" data-action="gym-m" data-m="${m.id}"><span class="mp-n">${esc(m.n)}</span>${w === 0.5 ? '<span class="mp-v">indireto</span>' : ''}</button>`; }).join('')}</div>
</details>`;
}
// frase do dia: o que fazer hoje considerando a semana
function trainTodayText(t) {
  const pt = plannedTraining(t), w = trainWeek(t), x = S.days[t] || {};
  const cm = cardioOf(t), cardioLeft = Math.max(0, w.need - cm);
  const lastMiss = w.missed[w.missed.length - 1];
  if (!pt) return {head: 'Treinou hoje?', sub: `Aeróbico: ${w.cardioDays}/${w.cardioGoal} dias na semana`};
  if (!pt.label) {
    if (x.gym === true) return {head: 'Descanso, mas treinou', sub: cm ? 'aeróbico feito' : ''};
    if (lastMiss) return {head: 'Hoje seria descanso', sub: `mas faltou ${esc(lastMiss.label)} (${wdShort(lastMiss.d)}). Dá para repor hoje.`, warn: true};
    return {head: 'Hoje é descanso', sub: w.cardioDays < w.cardioGoal && cm < w.need ? `aeróbico em ${w.cardioDays}/${w.cardioGoal} na semana: se quiser, ${w.need} min hoje ajudam` : 'sem musculação. Recupera, come bem e dorme.'};
  }
  const parts = [];
  if (x.gym !== true) parts.push(pt.deload ? `${esc(pt.label)} em deload (60–70% da carga, metade das séries)` : esc(pt.label));
  if (cardioLeft) parts.push(`${cardioLeft} min de aeróbico`);
  return {head: `Hoje: ${esc(pt.label)}${x.gym === true ? ' ✓' : ''}`, sub: parts.length ? `falta: ${parts.join(' + ')}` : 'tudo feito hoje ✓'};
}

/* ---------- Hoje ---------- */
// água: o mesmo desenho das refeições, um círculo que enche até a meta (Gian 29/12: a barra "não bate" com o resto)
const waterRow = (ml, goal) => `<div class="gr-w"><span class="mc-art">${mealRing(ml / goal * 100, 'agua')}${faImg('agua')}</span><div class="gw-t"><b>Água${ml >= goal ? ' ✓' : ''}</b><span><strong>${fmtL(ml)}</strong> / ${fmtL(goal)} L</span></div><button class="btn soft sm" data-action="water" data-ml="250">+250 ml</button></div>`;
// lista de tarefas do dia: bolinha → check; ao marcar pergunta o que fez
const supps = () => S.settings.supps || (S.settings.supps = []);
function todoRow(kind, done, label, detail, i) {
  return `<button class="td ${done ? 'done' : ''}" data-action="todo" data-k="${kind}" ${i != null ? `data-i="${i}"` : ''}>
    <span class="td-c">${done ? '✓' : ''}</span><span class="td-l">${label}</span>${detail ? `<span class="td-d">${detail}</span>` : ''}</button>`;
}
function gymSheet() {
  const pt = plannedTraining(cur.date);
  openSheet(`<h2>O que você treinou?</h2>
    <div class="chips">${GYM_TYPES.map(g => `<button class="chip ${pt?.label === g ? 'on' : ''}" data-action="gym-done" data-t="${g}">${g}</button>`).join('')}</div>`);
}
function cardioSheet() {
  const types = cardioTypes();
  openSheet(`<h2>Qual aeróbico?</h2>
    <div class="chips">${types.slice(0, 6).map(t => `<button class="chip ${t === lastCardioType() ? 'on' : ''}" data-action="cardio-pick" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <div class="row" style="margin-top:10px"><input class="input" id="cs-type" list="cs-types" value="${esc(lastCardioType())}" style="flex:2"><input class="input" id="cs-min" inputmode="numeric" value="${S.settings.cardioMin || 30}" style="flex:1;min-width:60px"><span class="muted">min</span></div>
    <datalist id="cs-types">${types.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="row" style="margin-top:14px"><div class="spacer"></div><button class="btn primary" data-action="cardio-done">Salvar</button></div>`);
}
// cadastro feito e nenhum plano: o app já tem as respostas, então oferece montar com elas em vez de mostrar tudo vazio
function noPlanCard() {
  if (S.demo || !mod('diet') || allPlans().some(P => Object.values(P.meals || {}).some(a => a && a.length))) return '';
  if (Object.values(S.days).filter(dayHasFood).length > 3) return ''; // só registra, sem plano: não insiste
  const g = S.settings.gen || {}, can = !diaryOnly() && aboutDone(g);
  return `<section class="card noplan"><h2>Seu plano ainda está vazio</h2>
    ${can ? '<div class="small" style="margin-bottom:10px">O app monta um com o que você já respondeu.</div><button class="btn primary wide" data-action="plan-quick">Montar com as minhas respostas</button>' : ''}
    <button class="btn soft wide" ${can ? 'style="margin-top:8px"' : ''} data-action="go" data-area="alim" data-sub="plano">Cadastrar o meu plano</button></section>`;
}
// o dia inteiro: o de hoje, ou qualquer outro (cur.date) pelas bandeirinhas, pelo calendário e pelas setas
function renderHome() {
  const t = cur.date, hj = t === todayISO(), fut = t > todayISO(), day = getDay(t), tot = dayTotal(day);
  if (hj && emOn()) emTick(t);
  const emHj = hj ? emChip() : '', emR = hj && emOn() ? emCalc(t) : {};
  const plan = dayGoal(t), carryA = carryDelta(t);
  const nowMin = nowMinutes();
  const pt = plannedTraining(t);
  const remind = [];

  // refeições atrasadas
  // (com plano, quem cuida é o "Já comeu?"; aqui ficam só as refeições sem nada no plano)
  const late = !mod('diet') || !hj ? [] : S.settings.meals.filter(m => { const mt = mealTime(m); return mt != null && nowMin > mt + 60 && !(day.meals[m.id] || []).length && !(S.plan.meals[m.id] || []).length && !notStarted(day, m, startCut(todayISO())); });
  if (late.length) remind.push(['warn', `${late.length === 1 ? esc(mealShort(late[0])) + ' ainda sem registro' : late.length + ' refeições já passaram e estão sem registro'}`]);
  if (hj && mod('gym') && pt?.label && day.gym == null && nowMin >= 17 * 60) remind.push(['warn', `Treino de ${esc(pt.label)} ainda não marcado`]);
  const y = getDay(addDays(t, -1));
  if (emR.vivo && emSt().u[addDays(t, -1)]) remind.push(['soft', `Um protetor segurou o seu embalo de ${emDias(emR.n)}`]);
  if (hj && mod('diet') && !dayHasFood(y) && Object.keys(S.days).some(d => d < t && dayHasFood(S.days[d]))) remind.push(['soft', emR.risco && emR.n >= EM_MIN ? 'Ontem ficou sem registro. Marque ontem ou hoje e o embalo continua' : 'Ontem ficou sem registro de dieta', 'goto-day', addDays(t, -1), '', 'Abrir']);
  const water = day.water || 0, wGoal = S.settings.water || 3000;


  // treino
  const cmin = cardioOf(t), w = trainWeek(t);
  const cardioGoal = pt ? (pt.label ? w.need : 0) : w.need;
  const tt = trainTodayText(t);
  const gymTxt = !pt ? (day.gym ? 'feito ✓' : 'sem divisão ainda') : !pt.label ? (day.gym ? 'descanso, mas treinou' : 'dia de descanso') : day.gym ? `${esc(pt.label)} ✓` : `${esc(pt.label)}${pt.deload ? ' (deload)' : ''} · ainda não`;

  // próxima refeição (a do horário atual, ou a primeira pendente)
  const pendingOf = m => { const its = (S.plan.meals[m.id] || []).filter(it => it.opts[0] && food(it.opts[0].f) && !skipped(day, m.id, it)); const done = day.meals[m.id] || []; return its.length ? its.some(it => !done.some(e => e.pl === it.id)) : !done.length; };
  const ask = hj && askMeal(t);
  // refeição que passou sem resposta (Gian 28/12: "Seria importante ele ainda mostrar a pendente"): fica em Hoje até
  // ele marcar o que comeu ou dizer que não vai comer, e a próxima aparece embaixo
  const open = homeMeal && S.settings.meals.find(m => m.id === homeMeal && pendingOf(m)), cut0 = startCut(t);
  const late0 = !open && S.settings.meals.find(m => { const mt = mealTime(m); return mt != null && nowMin > mt + 60 && pendingOf(m) && mealWaits(day, m, cut0); });
  const soon = S.settings.meals.find(m => m !== late0 && mealTime(m) != null && nowMin <= mealTime(m) + 60 && pendingOf(m));
  const next = open || late0 || soon || S.settings.meals.find(m => pendingOf(m));
  const after = late0 && soon;
  // Gian 28/12: o + de Hoje é o da própria refeição, no alto do cartão, e ela vem logo embaixo das calorias (sem
  // outro botão de adicionar); o "já comeu?" fica dentro dela, e as sugestões e as Metas do dia descem
  // as que já estavam na tela ficam onde estavam, mesmo terminadas; a próxima entra embaixo
  // Gian 02/01: todas as refeições do dia ficam em Hoje. A de agora vem no alto, as outras logo embaixo, na ordem do dia;
  // ninguém troca de lugar enquanto a pessoa está na tela. Nos primeiros dias só aparece a de agora (INTRO)
  const todas = !introHid('alim');
  if (hj && !(todas && stay.home.length)) for (const [i, m] of [next, after].entries()) if (m && !stay.home.some(x => x.id === m.id)) stay.home.push({id: m.id, open: !i});
  const shown = !hj ? [] : stay.home.map(x => ({m: S.settings.meals.find(m => m.id === x.id), open: x.open})).filter(x => x.m);
  const outras = todas || !hj ? S.settings.meals.filter(m => !shown.some(x => x.m.id === m.id)) : [];
  const lastM = [...S.settings.meals].reverse().find(m => mealTime(m) != null && mealTime(m) <= nowMin) || S.settings.meals[0];
  const askOut = !todas && ask && !shown.some(x => x.m.id === ask.id);
  const titleOf = m => !pendingOf(m) ? 'Refeição registrada' : m === open ? 'O que você comeu?' : m === late0 ? 'Ficou pendente' : 'Próxima refeição';

  const dd = daysBetween(todayISO(), t), semana = mod('diet') && !introHid('alim') ? dietWeekHtml(weekEnd(t), t) : '';
  const nome = dd === -1 ? 'Ontem' : dd === 1 ? 'Amanhã' : ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][parseISO(t).getDay()];
  const metas = !(introHid('goals') && introHid('todo')) && mod('diet'), micros = introHid('alim') ? '' : microCardHtml(t);

  view.innerHTML = `<div class="home-head capa">${hj ? '' : VEU}${capa('hoje')}<div class="capa-t">${hj ? `<div class="eu-l${emHj ? ' com-em' : ''}"><button class="eu" data-action="go" data-area="desafios" data-sub="meus">${avatar(meuAv())}<span>${nowMin < 300 || nowMin >= 1080 ? 'Boa noite' : nowMin < 720 ? 'Bom dia' : 'Boa tarde'}${meuNome() && !S.demo ? ', ' + esc(meuNome()) : ''}</span></button>${emHj}</div>
    <h1><button class="dia-b" data-action="open-cal" aria-label="Abrir calendário">${esc(prettyDate(t).replace(/^Hoje · /, '')).replace(/\d+ \S+$/, '<span class="nb">$&<i class="seta"></i></span>')}</button></h1>` : `<h1>${nome}</h1>`}</div></div>

  ${!metas || !plan.k ? '' : `<section class="card goals kcal">${semana}<div class="g-in">${metaAjBtn(carryA)}${ringsHtml(tot, plan, plannedTotal(t))}</div>${micros}</section>`}
  ${!metas || plan.k || !tot.k ? '' : `<section class="card goals">${semana}<div class="hero">${fmt0(tot.k)}<small>kcal</small></div>
    <div class="macros">${['p', 'c', 'g'].map(m => `<div class="macro"><div class="lab"><i class="dot ${m}"></i>${MCOL[m][1]}</div><div class="val">${fmt1(tot[m])} g</div></div>`).join('')}</div>${micros}</section>`}
  ${!plan.k && semana && !tot.k ? `<section class="card">${semana}</section>` : ''}
  ${hj ? emCard() : ''}${hj && mod('diet') ? missCard() : ''}${hj ? tipCard() + noPlanCard() : ''}
  ${remind.length ? `<section class="reminders">${remind.map(([cls, txt, act, a1, a2, lab]) => `<div class="rem ${cls}"><span>${cls === 'warn' ? '!' : '•'}</span><div>${txt}</div>${act ? `<button class="btn sm" data-action="${act}" data-d="${a1}">${lab}</button>` : ''}</div>`).join('')}</section>` : ''}
  ${!mod('diet') ? '' : `${dayShut(t) ? shutCard(t) : ''}${askOut ? `<section class="card ask-card">${askHtml(t, ask)}</section>` : ''}
  ${!hj || next ? '' : `<section class="card all-done"><b>Todas as refeições de hoje registradas ✓</b>${lastM && !shown.length && !outras.length ? `<button class="btn soft add-b" data-action="add-food" data-meal="${lastM.id}" aria-label="Adicionar alimento">+</button>` : ''}</section>`}
  ${shown.map(x => `<div class="section-title">${titleOf(x.m)}</div>${mealCardHtml(t, x.m, x.open)}`).join('')}
  ${outras.length ? `<div class="section-title">${shown.length ? 'Outras refeições' : 'Refeições'}</div>${outras.map(m => mealCardHtml(t, m)).join('')}` : ''}
  ${introHid('hub') && sugState(t) === 'on' || dayShut(t) ? '' : hubHtml(t)}`}
  ${fut || introHid('todo') || !['water', 'gym', 'cardio', 'supps'].some(mod) ? '' : `<section class="card goals metas-d">
    <h2>Metas do dia</h2>
    ${mod('water') ? `${waterRow(water, wGoal)}` : ''}
    <div class="todo">
      ${!mod('gym') ? '' : todoRow('gym', day.gym === true, 'Musculação', day.gym === true ? esc(day.gymT || 'feito') : !pt ? '' : pt.label ? esc(pt.label) + (pt.deload ? ' · deload' : '') : 'dia de descanso')}
      ${!mod('cardio') ? '' : todoRow('cardio', cmin > 0, 'Aeróbico', cmin ? (day.cardio || []).map(c => `${esc(c.t)} ${c.min} min`).join(' · ') : cardioGoal ? `meta ${cardioGoal} min` : hj ? 'livre hoje' : 'livre')}
      ${!mod('supps') ? '' : supps().map((sp, i) => todoRow('supp', !!(day.supp || {})[sp], esc(sp), '', i)).join('')}
    </div>
  </section>`}
  ${hj && introOn() && !introOnlyHub() ? '<div class="intro-foot small muted">As outras partes aparecem conforme você usa. <button class="linkish small" data-action="intro-all">Mostrar tudo agora</button></div>' : ''}`;
  bindCharts();
}


// resumo do mês (atual e anterior)
function monthStats(ym) {
  const ds = Object.keys(S.days).filter(d => d.startsWith(ym) && d <= todayISO());
  const food = ds.filter(d => dayHasFood(S.days[d]));
  const avg = f => food.length ? food.reduce((s, d) => s + dayTotal(S.days[d])[f], 0) / food.length : null;
  const hit = food.filter(d => { const pg = proteinGoal(d); return pg && dayTotal(S.days[d]).p >= pg.goal; }).length;
  const ws = ds.filter(d => dayWeight(S.days[d])).sort();
  const wOf = d => dayWeight(S.days[d]).w;
  return {food: food.length, k: avg('k'), p: avg('p'), hit, gym: ds.filter(d => S.days[d].gym).length,
    cm: ds.reduce((s, d) => s + (S.days[d].cardio || []).reduce((a, c) => a + c.min, 0), 0),
    w: ws.length ? wOf(ws[ws.length - 1]) : null};
}
function monthCard() {
  const t = todayISO(), ym = t.slice(0, 7);
  const pd = parseISO(t); pd.setDate(1); pd.setMonth(pd.getMonth() - 1);
  const pym = iso(pd).slice(0, 7);
  const a = monthStats(ym), b = monthStats(pym);
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const nm = s => MES[+s.slice(5) - 1] + '/' + s.slice(2, 4);
  const v = (x, f = fmt0, u = '') => x == null ? '—' : f(x) + u;
  const rows = [
    ['Dias com dieta registrada', v(a.food), v(b.food)],
    ['kcal média/dia', v(a.k), v(b.k)],
    ['Proteína média/dia', v(a.p, fmt0, ' g'), v(b.p, fmt0, ' g')],
    ['Dias com meta de proteína', a.food ? `${a.hit}/${a.food}` : '—', b.food ? `${b.hit}/${b.food}` : '—'],
    ['Treinos de musculação', v(a.gym), v(b.gym)],
    ['Aeróbico', a.cm ? a.cm + ' min' : '—', b.cm ? b.cm + ' min' : '—'],
    ['Peso mais recente', v(a.w, fmt1, ' kg'), v(b.w, fmt1, ' kg')],
  ];
  return `<section class="card"><h2>Resumo do mês</h2><div class="hist-wrap"><table class="hist"><thead><tr><th></th><th>${nm(ym)}</th><th>${nm(pym)}</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td><td class="muted">${r[2]}</td></tr>`).join('')}</tbody></table></div></section>`;
}

/* ---------- Evolução (tudo num lugar) ---------- */
const EVO = [
  ['tudo', 'Tudo'], ['peso', 'Peso'], ['gordura', '% gordura'], ['kcal', 'Calorias'], ['macros', 'Macros'],
  ['aerobico', 'Aeróbico'], ['musc', 'Musculação'], ['agua', 'Água'], ['medidas', 'Medidas'],
];
// sempre abre nos mini gráficos
let evoSel = 'tudo';
// série diária ou semanal (períodos longos viram média/soma por semana)
function evoSeries(start, fn, how = 'avg') {
  const t = todayISO();
  const first = start < '2000' ? (Object.keys(S.days).sort()[0] || t) : start;
  const n = daysBetween(first, t) + 1;
  const weekly = how === 'sumw' || n > 62;
  const pts = [];
  if (!weekly) {
    for (let i = 0; i < n; i++) { const d = addDays(first, i), v = fn(S.days[d], d); if (v != null) pts.push({x: d, y: v}); }
    return {pts, weekly};
  }
  let ws = addDays(first, -((parseISO(first).getDay() + 6) % 7));
  while (ws <= t) {
    const vals = [];
    for (let i = 0; i < 7; i++) { const d = addDays(ws, i); if (d < first || d > t) continue; const v = fn(S.days[d], d); if (v != null) vals.push(v); }
    if (vals.length) pts.push({x: ws, y: how === 'avg' ? vals.reduce((a, b) => a + b, 0) / vals.length : vals.reduce((a, b) => a + b, 0)});
    ws = addDays(ws, 7);
  }
  return {pts, weekly: true};
}

// "Tudo": um quadro por assunto com o número principal e a tendência; tocar abre o detalhe com gráfico e histórico
function sparkSvg(pts, o = {}) {
  if (pts.length < 2) return '';
  const W = 150, H = 32, g = o.goal > 0 ? o.goal : null, tr = o.trend ? trendOf(pts) : null;
  const ys = [...pts.map(p => p.y), ...(g ? [g] : [])], lo = Math.min(...ys), hi = Math.max(...ys), sp = hi - lo || 1;
  const t0 = parseISO(pts[0].x).getTime(), t1 = parseISO(pts[pts.length - 1].x).getTime() - t0 || 1;
  const at = p => [3 + (parseISO(p.x).getTime() - t0) / t1 * (W - 6), H - 4 - (p.y - lo) / sp * (H - 8)];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${g ? `<path class="meta" d="${handLine(3, W - 3, at({x: pts[0].x, y: g})[1], 5)}"/>` : ''}${tr ? pts.map(at).map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2" style="fill:var(--accent)" opacity=".32"/>`).join('') : ''}${brushLine((tr || pts).map(at), 'var(--accent)', pts.length > 20 && !tr ? 2.6 : 3.5, pts.length)}</svg>`;
}
function evoTiles(start) {
  const t = todayISO(), food = d => d && dayHasFood(d);
  const fmtD = (v, u, f = fmt1) => v == null || Math.abs(v) < 0.05 ? '' : `${v > 0 ? '+' : '−'}${f(Math.abs(v))}${u} em 30 dias`;
  const tiles = [];
  const TM = {peso: 'body', gordura: 'body', medidas: 'body', kcal: 'diet', macros: 'diet', agua: 'water', aerobico: 'cardio', musc: 'gym'};
  const tile = (k, title, big, sub, pts, opt) => mod(TM[k]) && tiles.push(`<button class="evo-tile" data-action="evo" data-k="${k}"><span class="et-t">${title}</span><b class="et-v">${big}</b><span class="et-s">${sub || '&nbsp;'}</span>${sparkSvg(pts || [], opt)}</button>`);
  // peso: a balança com mais pesagens no período
  const sc = scales().map(x => ({x, pts: seriesOf(x.f, start)})).sort((a, b) => b.pts.length - a.pts.length)[0];
  if (sc && sc.pts.length) { const p = sc.pts; tile('peso', 'Peso', fmt1(p[p.length - 1].y) + ' kg', fmtD(p[p.length - 1].y - p[0].y, ' kg') || esc(sc.x.n), p, {trend: true}); } else tile('peso', 'Peso', '—', 'sem pesagens');
  const bf = bfMethods().map(m => seriesOf(m.f, start)).sort((a, b) => b.length - a.length)[0] || [];
  if (bf.length) tile('gordura', '% gordura', fmt1(bf[bf.length - 1].y) + '%', fmtD(bf[bf.length - 1].y - bf[0].y, ' pt'), bf, {trend: true}); else tile('gordura', '% gordura', '—', 'sem medidas');
  const ks = evoSeries(start, (d, ds) => ds !== t && food(d) ? dayTotal(d).k : null), kv = ks.pts.map(p => p.y);
  const kAvg = kv.length ? kv.reduce((a, b) => a + b, 0) / kv.length : null, plan = planDayTotal(t).k;
  tile('kcal', 'Calorias', kAvg != null ? fmt0(kAvg) : '—', kAvg != null ? `média/dia${plan ? ` · plano ${fmt0(plan)}` : ''}` : 'sem dieta', ks.pts, {goal: plan});
  const days = Object.keys(S.days).filter(d => d >= start && d < t && food(S.days[d]));
  const mAvg = m => days.length ? fmt0(days.reduce((a, d) => a + dayTotal(S.days[d])[m], 0) / days.length) : '—';
  tile('macros', 'Macros', days.length ? `${LM.p} ${mAvg('p')}` : '—', days.length ? `${LM.c} ${mAvg('c')} · ${LM.g} ${mAvg('g')} g/dia` : 'sem dieta', evoSeries(start, (d, ds) => ds !== t && food(d) ? dayTotal(d).p : null).pts, {goal: planDayTotal(t).p});
  const ca = evoSeries(start, (d, ds) => d ? cardioOf(ds) : null, 'sumw'), cv = ca.pts.map(p => p.y);
  tile('aerobico', 'Aeróbico', cv.length ? fmt0(cv.reduce((a, b) => a + b, 0) / cv.length) + ' min' : '—', `por semana · meta ${(S.settings.cardioMin || 30) * (S.settings.cardioDays || 5)}`, ca.pts, {goal: (S.settings.cardioMin || 30) * (S.settings.cardioDays || 5)});
  const gy = evoSeries(start, d => d && d.gym === true ? 1 : d && d.gym === false ? 0 : null, 'sumw'), gv = gy.pts.map(p => p.y);
  tile('musc', 'Musculação', gv.length ? fmt1(gv.reduce((a, b) => a + b, 0) / gv.length) : '—', 'treinos por semana', gy.pts);
  const wa = evoSeries(start, d => d && d.water ? d.water / 1000 : null), wv = wa.pts.map(p => p.y);
  tile('agua', 'Água', wv.length ? fmt1(wv.reduce((a, b) => a + b, 0) / wv.length) + ' L' : '—', `por dia · meta ${fmt1((S.settings.water || 3000) / 1000)} L`, wa.pts, {goal: (S.settings.water || 3000) / 1000});
  // medidas: a cintura da fonte com mais medidas no período
  const ci = srcList().map(x => (S.assess || []).filter(a => srcOf(a) === x.id && a.data >= start && a.v.cCintura != null).sort((a, b) => a.data.localeCompare(b.data))).sort((a, b) => b.length - a.length)[0] || [];
  tile('medidas', 'Medidas', ci.length ? fmt1(ci[ci.length - 1].v.cCintura) + ' cm' : '—', ci.length ? 'cintura · ' + shortDate(ci[ci.length - 1].data) : 'sem medidas', ci.map(a => ({x: a.data, y: a.v.cCintura})));
  return `<div class="evo-tiles">${tiles.join('')}</div><div class="small muted" style="margin:-4px 4px 12px">Últimos 30 dias.</div>`;
}
/* ---------- nota geral da semana (Gian 28/12, "talvez uma nota geral? Conforme o objetivo"), de 0 a 100 ----------
   Olha a semana, não o dia: um dia fora pesa 1/7 na média e não derruba nada. Partes: tendência do peso no ritmo
   escolhido, calorias e proteína na média dos últimos 7 dias e treinos feitos. O peso de cada parte muda com o objetivo.
   Perder rápido demais ou comer muito abaixo da meta deixa a nota em 50 ou menos (as travas valem aqui também). */
// tendência do peso: a mesma do gráfico da Evolução (trendOf, ao lado do lineChart)
// o app ficou só de dieta (28/12): o treino entra pelo registro e pesa pouco
const NOTA_W = {perder: {w: 0.35, k: 0.35, p: 0.2, t: 0.1}, manter: {w: 0.25, k: 0.4, p: 0.2, t: 0.15}, ganhar: {w: 0.25, k: 0.3, p: 0.25, t: 0.2}};
const lin = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
const pctTxt = v => String(Math.round(Math.abs(v) * 100) / 100).replace('.', ',');
// começo de uma meta nova (4 semanas): a queda rápida inclui água. Volta pelos planos seguidos com calorias parecidas,
// para um ajuste de porção não contar como meta nova
function metaNova() {
  const t = todayISO(), vs = allPlans().filter(v => (v.from || '') <= t), kc = v => (v.gen && v.gen.k) || pmeals(v).reduce((a, m) => a + (v.meals[m.id] || []).reduce((b, it) => { const o = it.opts[0], f = o && food(o.f); return b + (f ? f.k * o.q / 100 : 0); }, 0), 0);
  let i = vs.length - 1; if (i < 0) return false;
  const k = kc(vs[i]); while (i > 0 && Math.abs(kc(vs[i - 1]) - k) <= k * 0.05) i--;
  return !!vs[i].from && daysBetween(vs[i].from, t) < 28;
}
function notaSemana() {
  const t = todayISO(), y = addDays(t, -1), g = S.settings.gen || {};
  const hasGoal = g.goal != null, r = hasGoal ? goalRate(g.goal) : null;
  const obj = r == null ? 'manter' : r < 0 ? 'perder' : r > 0 ? 'ganhar' : 'manter';
  const parts = {}, falta = [];
  // peso: a balança com mais medidas em 28 dias; ritmo pela reta da tendência nos últimos 21 dias
  if (mod('body')) {
    const sc = scales().map(x => seriesOf(x.f, addDays(t, -27))).sort((a, b) => b.length - a.length)[0] || [];
    const tr = trendOf(sc), last = tr && tr.filter(p => p.x >= addDays(t, -20));
    if (last && last.length >= 3 && daysBetween(last[0].x, last[last.length - 1].x) >= 10) {
      const xs = last.map(p => daysBetween(last[0].x, p.x)), mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = last.reduce((a, p) => a + p.y, 0) / last.length;
      const slope = xs.reduce((a, x, i) => a + (x - mx) * (last[i].y - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
      const o = slope * 7 / my * 100, want = r ?? 0, inner = Math.max(0.1, Math.abs(want) * 0.3), dev = Math.abs(o - want);
      let s = 1 - lin(dev, inner, inner + 0.5);
      // perder mais de 1% por semana pode custar músculo (o mesmo limite da meta). No começo sai água também: avisa,
      // mas o peso fica fora da nota
      const quickLoss = o < -1 && want <= 0, early = quickLoss && metaNova(), fast = quickLoss && !early;
      if (fast) s = Math.min(s, 0.3);
      const dir = Math.abs(o) < 0.1 ? 'estável' : `${o < 0 ? 'caindo' : 'subindo'} ${String(Math.round(Math.abs(o) * 10) / 10).replace('.', ',')}% por semana`;
      const meta = !hasGoal ? '' : want ? `a meta é ${want < 0 ? 'perder' : 'ganhar'} ${pctTxt(want)}%` : 'a meta é manter';
      parts.w = {s, o, fast, early, slow: hasGoal && want < 0 && o > want + inner, quick: hasGoal && want > 0 && o > want + inner, wrong: hasGoal && !want && dev > inner,
        n: 'Peso', v: `${dir.replace(/^./, c => c.toUpperCase())}`, m: meta, txt: `Peso ${dir}${meta ? `; ${meta}` : ''}`};
      if (!hasGoal || early) delete parts.w.s;
    } else falta.push('pese-se 3 vezes por semana ou mais para o app ver a tendência do peso');
  }
  // dieta: os 7 dias que já acabaram, com algo registrado
  if (mod('diet')) {
    const ds = []; for (let i = 7; i >= 1; i--) { const d = addDays(t, -i), x = S.days[d]; if (x && dayHasFood(x) && planDayTotal(d).k) ds.push(d); }
    if (ds.length >= 4) {
      const sum = (f, m) => ds.reduce((a, d) => a + f(d)[m], 0);
      const k = sum(d => dayTotal(S.days[d]), 'k'), kg = sum(dayGoal, 'k'), p = sum(d => dayTotal(S.days[d]), 'p'), pg = sum(dayGoal, 'p');
      const a = k / kg, ap = pg ? p / pg : 1, low = a < 0.85;
      let s = 1 - lin(Math.abs(a - 1), 0.05, 0.25); if (low) s = Math.min(s, 0.3);
      parts.k = {s, a, low, over: a > 1.05, n: 'Calorias', v: `${fmt0(a * 100)}% da meta`, m: `média de ${fmt0(k / ds.length)} kcal`, txt: `as calorias ficaram em ${fmt0(a * 100)}% da meta`, nd: ds.length};
      parts.p = {s: lin(ap, 0.6, 0.95), a: ap, n: 'Proteína', v: `${fmt0(ap * 100)}% da meta`, m: `média de ${fmt0(p / ds.length)} g`, txt: `a proteína ficou em ${fmt0(ap * 100)}% da meta`};
    } else falta.push(`registre a comida de pelo menos 4 dos últimos 7 dias (${ds.length ? `faltam ${4 - ds.length}` : 'nenhum ainda'})`);
  }
  // treino: musculação feita nos 7 dias que acabaram contra os treinos por semana da meta (ou os previstos, com o
  // programador ligado); aeróbico em dias com o mínimo
  const tw = trainWeek(y), tp = [], gWant = tw.gymPlan || Math.round(+g.train || 0);
  if (mod('gym') && gWant) tp.push({s: Math.min(1, tw.gymDone / gWant), wt: 2, v: `${tw.gymDone} de ${gWant} treinos`, miss: Math.max(0, gWant - tw.gymDone)});
  if (mod('cardio') && tw.cardioGoal && (tw.gymPlan || tw.cardioDays)) tp.push({s: Math.min(1, tw.cardioDays / tw.cardioGoal), wt: 1, v: tw.cardioDays >= tw.cardioGoal ? 'aeróbico completo' : `aeróbico em ${tw.cardioDays} de ${tw.cardioGoal} dias`, cmiss: Math.max(0, tw.cardioGoal - tw.cardioDays)});
  if (tp.length) {
    const s = tp.reduce((a, x) => a + x.s * x.wt, 0) / tp.reduce((a, x) => a + x.wt, 0);
    parts.t = {s, n: 'Treino', v: tp[0].v.replace(/^./, c => c.toUpperCase()), m: tp.slice(1).map(x => x.v).join(''), miss: (tp.find(x => x.miss != null) || {}).miss || 0, cmiss: (tp.find(x => x.cmiss != null) || {}).cmiss || 0, txt: tp.map(x => x.v).join(' e ')};
  }
  const W = NOTA_W[obj], ks = Object.keys(parts).filter(k => parts[k].s != null);
  if (!parts.k || ks.length < 2) return {ok: false, obj, falta, parts, hasGoal};
  let total = ks.reduce((a, k) => a + parts[k].s * W[k], 0) / ks.reduce((a, k) => a + W[k], 0);
  const trava = (parts.w && parts.w.fast) || parts.k.low;
  if (trava) total = Math.min(total, 0.5);
  return {ok: true, obj, total, trava, parts, ks, falta, hasGoal, nd: parts.k.nd};
}
const notaFraca = N => N.ks.filter(k => N.parts[k].s < 0.8).sort((a, b) => (1 - N.parts[b].s) * NOTA_W[N.obj][b] - (1 - N.parts[a].s) * NOTA_W[N.obj][a])[0];
// o que fazer: a parte mais fraca diz o próximo passo; as travas vêm antes de tudo
function notaPasso(N) {
  const P = N.parts, carry = S.settings.carry && !diaryOnly();
  if (P.w && P.w.fast) return 'O peso está caindo rápido. Coma mais perto da meta, para preservar o músculo.';
  if (P.k.low) return 'Comer bem abaixo da meta pode custar músculo e é difícil de manter. Tente chegar perto dela nos próximos dias.';
  if (P.w && P.w.early) return 'O peso está caindo rápido. No começo é normal, sai água também. Se continuar, coma mais perto da meta.';
  // o que mais tira da nota: (1 − parte) × peso. Peso fora do ritmo com as calorias fora da meta: a causa são as calorias
  let weak = notaFraca(N);
  if (!weak) return 'Siga assim.';
  if (weak === 'w' && P.k.s < 0.8) weak = 'k';
  if (weak === 'p') return 'Ponha uma fonte de proteína na refeição que fica mais fraca, como o lanche. As sugestões de Hoje mostram onde falta.';
  if (weak === 'k') return P.k.over ? `Fique perto da meta nos próximos dias${carry ? ': o app já está compensando aos poucos' : ''}.` : 'Tente chegar perto da meta nos próximos dias.';
  if (weak === 't') return P.t.miss ? `${P.t.miss === 1 ? 'Faltou 1 treino' : `Faltaram ${P.t.miss} treinos`}. Se a semana apertar, vale um treino mais curto.` : 'Faltou aeróbico. Uma caminhada mais longa já entra na conta.';
  if (weak === 'w') {
    if (P.w.slow) return 'O peso cai mais devagar que a meta. Se as calorias seguirem na meta por mais 2 semanas e o peso não mexer, vale recalcular a meta pelo seu registro, no Plano.';
    if (P.w.quick) return 'O peso sobe mais rápido que a meta, e o que passa disso tende a virar gordura. Fique perto da meta de calorias.';
    return 'O peso está indo para o lado contrário da meta. Se as calorias estão na meta há 3 semanas, vale recalcular a meta pelo seu registro, no Plano.';
  }
  return 'Siga assim.';
}
function notaCardHtml() {
  if (isMinor() || diaryOnly() || (planFor(todayISO()) || {}).sugOff || !(mod('diet') || mod('body'))) return '';
  const N = notaSemana(), OBJ = {perder: 'perder peso', manter: 'manter o peso', ganhar: 'ganhar massa'};
  const head = `<div class="nota-eb">A sua semana${N.hasGoal ? `<small>Objetivo: ${OBJ[N.obj]}</small>` : ''}</div>`;
  const cap = s => s.replace(/^./, c => c.toUpperCase());
  if (!N.ok) return `<section class="card nota-card">${head}<b class="nota-big nota-wait">Ainda não dá para avaliar</b>
    <p class="nota-why">${cap(N.falta.join('; ') || 'registre a comida e o peso por uma semana')}.</p></section>`;
  const P = N.parts, t = N.total;
  const lvl = t >= 0.8 ? 'ok' : t >= 0.55 ? 'mid' : 'low';
  // porquê: o melhor e, se houver, o que puxou para baixo
  const worst = N.trava ? (P.w && P.w.fast ? 'w' : 'k') : notaFraca(N), best = [...N.ks].filter(k => k !== worst).sort((a, b) => P[b].s * NOTA_W[N.obj][b] - P[a].s * NOTA_W[N.obj][a])[0];
  let why = best && P[best].s >= 0.8 ? cap(P[best].txt) + '.' : '';
  if (worst) why += `${why ? ' ' : ''}${cap(P[worst].txt)}.`;
  // peso fora do ritmo por causa das calorias: diz as duas coisas
  if (worst === 'w' && P.k.s < 0.8 && !why.includes(cap(P.k.txt))) why += ` ${cap(P.k.txt)}.`;
  if (!why) why = cap(P[best].txt) + '.';
  // Gian 28/12, depois de ver em palavras e de 0 a 10: "de 0 a 100"
  const big = `<b class="nota-big nota-num">${Math.round(t * 100)}<small> de 100</small></b>`;
  const tag = s => s == null ? '' : s >= 0.8 ? 'bom' : s >= 0.55 ? 'quase' : 'ajustar';
  const rows = ['w', 'k', 'p', 't'].filter(k => P[k]).map(k => `<div class="nota-row"><i class="nota-dot ${tag(P[k].s)}"></i><span>${P[k].n}</span><b>${P[k].v}</b>${P[k].m ? `<small>${P[k].m}</small>` : ''}</div>`).join('');
  return `<section class="card nota-card nota-${lvl}">${head}${big}
    <p class="nota-why">${why}</p><p class="nota-next">${notaPasso(N)}</p>
    <details class="nota-det"><summary>Ver detalhes</summary>${rows}
    ${N.falta.length ? `<p class="small muted">Para ficar mais certa: ${N.falta.join('; ')}.</p>` : ''}</details></section>`;
}
/* ---------- projeção do peso e do % de gordura (Gian 29/12: "na evolução poderia ter uma projeção, considerando o que a
   pessoa tá fazendo e o ritmo que ela tá indo"; depois: projetar já com poucas medidas, com a faixa mais larga, "quanto
   mais medida, menor o intervalo") ----------
   Uma reta (retaBayes) que junta duas coisas: um palpite de ritmo, com a incerteza dele, e as medidas. Com 1 medida vale
   o palpite e a faixa é larga; cada medida puxa o ritmo para o medido e estreita a faixa. Faixa de 90%.
   Peso: pesagens dos últimos 21 dias (a janela da nota) quando há 6 ou mais cobrindo 14 dias ("medido"); senão, até 56
   dias. Palpite: o que comeu contra o gasto estimado (±400 kcal por dia: a fórmula e o registro erram); sem comida
   registrada, o ritmo da meta; sem meta, estável (±0,5% do peso por semana). Com o ritmo medido, a comida dos últimos 7
   dias diferente da do período muda o ritmo na mesma conta. Só até 12 semanas: a conta é em linha reta, e com o tempo o
   corpo se adapta e o ritmo costuma diminuir (Hall 2011).
   % de gordura: medidas de até 90 dias da fonte com mais medidas. O palpite vem da projeção do peso: quanto do peso que
   muda é gordura, pela relação de Forbes, F/(F + 10,4) (Hall 2007), com margem de ±0,25, mais 0,1 ponto por semana para
   quem troca gordura por músculo sem mudar de peso.
   Erro de cada medida: começa em 0,8% do peso e 1,5 ponto de gordura (Siedler 2023: 2,1 no antes e depois) e vai para
   o da própria pessoa, visto na diferença entre medidas próximas. As margens acima são escolha do app.
   O ritmo de ninguém fica igual: soma ainda 0,15% do peso ou 0,1 ponto de gordura por semana, para a faixa não ficar
   estreita demais com muitas medidas.
   Travas, as mesmas da nota: sem projeção para menor de 18, só diário e dieta para tratar doença; perder mais de 1% por
   semana não vira projeção, vira aviso com o ritmo da meta; o peso não passa do de IMC 18,5 e a gordura não passa de 5%
   (homens) ou 12% (mulheres), os mínimos da luta universitária americana. */
let projH = 8, projM = 'w';
const kgTxt = v => `${fmt1(Math.abs(v))} kg`;
const PROJ_BF_MIN = g => g.sex === 'f' ? 12 : 5;
// y = a + b·x (x em dias até hoje, hoje = 0), variância s2 por medida e palpite b0 ± tau para o ritmo
function retaBayes(pts, s2, b0, tau) {
  const t = todayISO(), n = pts.length; let sx = 0, sxx = 0, sy = 0, sxy = 0;
  for (const p of pts) { const x = daysBetween(t, p.x); sx += x; sxx += x * x; sy += p.y; sxy += x * p.y; }
  const A = n / s2, B = sx / s2, D = sxx / s2 + 1 / tau ** 2, u = sy / s2, v = sxy / s2 + b0 / tau ** 2, det = A * D - B * B;
  return {a: (D * u - B * v) / det, b: (A * v - B * u) / det, vaa: D / det, vab: -B / det, vbb: A / det};
}
// variância de uma medida: o erro típico, corrigido pelas diferenças entre medidas próximas (até 10 dias) do último ano
function ruido(field, s0, min) {
  const P = seriesOf(field, addDays(todayISO(), -365)); let ss = 0, m = 0;
  for (let i = 1; i < P.length; i++) if (daysBetween(P[i - 1].x, P[i].x) <= 10) { ss += (P[i].y - P[i - 1].y) ** 2 / 2; m++; }
  return Math.max(min * min, (4 * s0 * s0 + ss) / (4 + m));
}
function projecao() {
  const t = todayISO(), g = S.settings.gen || {};
  if (!mod('body')) return null;
  const pick = back => scales().map(sc => ({sc, pts: seriesOf(sc.f, addDays(t, -back)).filter(p => p.x <= t)})).sort((a, b) => b.pts.length - a.pts.length)[0];
  const spanOf = pts => pts.length ? daysBetween(pts[0].x, pts[pts.length - 1].x) : 0;
  let best = pick(20);
  const med = !!best && best.pts.length >= 6 && spanOf(best.pts) >= 14;
  if (!med) best = pick(55);
  if (!best || !best.pts.length) return {ok: false, falta: hasPeso() ? 'Pese-se de novo: a última pesagem tem mais de 8 semanas.' : 'Registre o seu peso uma vez e a projeção já aparece.'};
  const pts = best.pts, n = pts.length, W = pts[n - 1].y;
  // comida: dias completos dos últimos 20 (a mesma regra do gasto medido) e dos últimos 7 dias que já acabaram
  const full = d => { const x = S.days[d]; if (!x || !dayHasFood(x)) return null; const k = dayTotal(x).k, pk = planDayTotal(d).k; return !pk || k >= pk * 0.6 ? k : null; };
  const win = [], rec = [];
  for (let i = 20; i >= 1; i--) { const d = addDays(t, -i), k = full(d); if (k == null) continue; win.push(k); if (i <= 7) rec.push(k); }
  const avg = v => v.reduce((x, y) => x + y, 0) / v.length;
  // palpite de ritmo, por dia
  const hasGoal = g.goal != null, want = hasGoal ? goalRate(g.goal) : null, lim = W * 0.01 / 7;
  const eat = mod('diet') ? (!med && rec.length >= 4 ? rec : win) : [];
  let src = hasGoal ? 'meta' : 'nada', b0 = (want || 0) / 100 * W / 7, tau = W * 0.005 / 7, eatK = null, tdee = null;
  if (eat.length >= 4 && g.h > 100 && (g.bf > 2 || ageOf(g) > 10)) {
    src = 'comida'; eatK = avg(eat); tdee = energyEst({...g, w: W}).tdee;
    b0 = Math.max(-lim, Math.min(lim, (eatK - tdee) / KCAL_KG)); tau = 400 / KCAL_KG;
  }
  const R = retaBayes(pts, ruido(best.sc.f, W * 0.008, W * 0.005), b0, tau), a = R.a, b = R.b;
  // o ritmo só das pesagens, para a trava de perda rápida
  let raw = b;
  if (med) { const xs = pts.map(p => daysBetween(t, p.x)), mx = avg(xs), my = avg(pts.map(p => p.y)); raw = xs.reduce((s, x, i) => s + (x - mx) * (pts[i].y - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0); }
  let food = null, adj = 0;
  if (med && mod('diet') && win.length >= 10 && rec.length >= 4 && win.length > rec.length) {
    const wa = avg(win), ra = avg(rec);
    adj = (ra - wa) / KCAL_KG; food = {wa, ra};
  }
  const r = b + adj, vR = R.vbb + (adj / 2) ** 2 + (W * 0.0015 / 7) ** 2;
  const pct = v => v * 7 / a * 100;
  const wMin = g.h > 100 ? 18.5 * (g.h / 100) ** 2 : 0;
  const at = h => { const d = h * 7, y = a + r * d, e = 1.645 * Math.sqrt(R.vaa + 2 * d * R.vab + d * d * vR); return {y, lo: y - e, hi: y + e}; };
  const goalAt = h => want == null ? null : a * Math.pow(1 + want / 100, h);
  return {ok: true, med, src, eatK, tdee, color: scaleColor(best.sc), pts, a, b, r, seR: Math.sqrt(vR), adj, food, fast: pct(raw) < -1 || pct(r) < -1, rPct: pct(r), bPct: pct(raw), want, hasGoal, wMin, at, goalAt, n, unit: 'kg', d0: med ? -20 : Math.min(-20, daysBetween(t, pts[0].x))};
}
const hasPeso = () => scales().length > 0;
// % de gordura: P é a projeção do peso (ou null), de onde sai o palpite de ritmo
function projGordura(P) {
  const t = todayISO(), g = S.settings.gen || {};
  const best = bfMethods().map(m => ({m, pts: seriesOf(m.f, addDays(t, -89)).filter(p => p.x <= t && p.y > 2)})).sort((a, b) => b.pts.length - a.pts.length)[0];
  if (!best || !best.pts.length) return {ok: false, falta: bfMethods().length ? 'Meça de novo: a última medida de gordura tem mais de 3 meses.' : 'Registre o % de gordura uma vez, em Medidas, e a projeção já aparece.'};
  const pts = best.pts, n = pts.length, f = pts[n - 1].y;
  let b0 = 0, tau = 0.25 / 7;
  if (P && P.ok) {
    const F = f / 100 * P.a, share = F / (F + 10.4), k = 100 / P.a;
    b0 = P.r * (share - f / 100) * k;
    tau = Math.sqrt((P.seR * (share - f / 100) * k) ** 2 + (P.r * 0.25 * k) ** 2 + (0.1 / 7) ** 2);
  }
  const R = retaBayes(pts, ruido(best.m.f, 1.5, 0.3), b0, tau);
  const at = h => { const d = h * 7, y = R.a + R.b * d, e = 1.645 * Math.sqrt(R.vaa + 2 * d * R.vab + d * d * (R.vbb + (0.1 / 7) ** 2)); return {y, lo: Math.max(2, y - e), hi: y + e}; };
  return {ok: true, med: n >= 5 && daysBetween(pts[0].x, pts[n - 1].x) >= 28, color: bfmColor(best.m), pts, n, a: R.a, r: R.b, at, goalAt: () => null, min: PROJ_BF_MIN(g), unit: '%', d0: Math.min(-20, daysBetween(t, pts[0].x)), peso: !!(P && P.ok)};
}
// gráfico: as medidas, a tendência, e a reta para a frente com a faixa
function projChart(P, H) {
  const W = 380, Hh = 190, L = 36, R = 52, T = 14, B = 24, d1 = H * 7, d0 = P.d0, color = P.color, kg = P.unit === 'kg';
  const end = P.at(H), gEnd = P.goalAt(H), tr = kg && P.med && trendOf(P.pts) || [];
  const ys = [...P.pts.map(p => p.y), end.lo, end.hi, ...(gEnd ? [gEnd] : [])];
  let y0 = Math.min(...ys), y1 = Math.max(...ys); const pad = Math.max((y1 - y0) * 0.12, 0.4); y0 -= pad; y1 += pad;
  const sx = d => L + (d - d0) / (d1 - d0) * (W - L - R), sy = v => T + (1 - (v - y0) / (y1 - y0)) * (Hh - T - B), f = v => v.toFixed(1);
  const t = todayISO(), dx = x => daysBetween(t, x);
  let g = '<g class="grid axis">';
  for (let i = 0; i <= 4; i++) { const v = y0 + (y1 - y0) * i / 4; g += `<line x1="${L}" x2="${W - R}" y1="${f(sy(v))}" y2="${f(sy(v))}"/><text x="${L - 6}" y="${f(sy(v) + 4)}" text-anchor="end">${fmt1(v)}</text>`; }
  g += `<text x="${f(sx(d0))}" y="${Hh - 6}" text-anchor="start">${shortDate(addDays(t, d0))}</text><text x="${f(sx(0))}" y="${Hh - 6}" text-anchor="middle">hoje</text><text x="${f(sx(d1))}" y="${Hh - 6}" text-anchor="end">${shortDate(addDays(t, d1))}</text></g>`;
  // faixa: em passos de uma semana, porque ela abre com o tempo
  const up = [], dn = []; for (let w = 0; w <= H; w++) { const q = P.at(w); up.push(`${f(sx(w * 7))},${f(sy(q.hi))}`); dn.unshift(`${f(sx(w * 7))},${f(sy(q.lo))}`); }
  let m = `<line x1="${f(sx(0))}" x2="${f(sx(0))}" y1="${T}" y2="${Hh - B}" class="proj-hoje"/>`;
  m += `<polygon points="${up.join(' ')} ${dn.join(' ')}" class="proj-faixa" style="fill:${color}"/>`;
  if (gEnd) m += `<path d="M${f(sx(0))} ${f(sy(P.a))}L${f(sx(d1))} ${f(sy(gEnd))}" class="proj-meta"/>`;
  m += P.pts.map(p => `<circle cx="${f(sx(dx(p.x)))}" cy="${f(sy(p.y))}" r="3" style="fill:${color}" opacity=".34"/>`).join('');
  if (tr.length > 1) m += brushLine(tr.map(p => [sx(dx(p.x)), sy(p.y)]), color, 4, 7);
  m += `<path d="M${f(sx(0))} ${f(sy(P.a))}L${f(sx(d1))} ${f(sy(end.y))}" class="proj-linha" style="stroke:${color}"/>`;
  m += `<circle cx="${f(sx(d1))}" cy="${f(sy(end.y))}" r="4" style="fill:${color}"/><text class="lbl" x="${f(sx(d1) + 7)}" y="${f(sy(end.y) + 4)}">${fmt1(end.y)}</text>`;
  return `<div class="chart proj-chart"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Projeção ${kg ? 'do peso' : 'do % de gordura'} para ${H} semanas">${g}${m}</svg></div>
    <div class="small muted">Pontos: ${kg ? 'pesagens' : 'medidas'}.${tr.length > 1 ? ' Linha cheia: média de 7 dias.' : ''} Tracejado: se seguir assim, com a faixa provável${gEnd ? '. Linha fina: no ritmo da meta' : ''}.</div>`;
}
const projChips = H => `<div class="chips proj-h">${[4, 8, 12].map(h => `<button class="chip ${h === H ? 'on' : ''}" data-action="proj-h" data-h="${h}">${h} semanas</button>`).join('')}</div>`;
function projCardHtml() {
  if (isMinor() || diaryOnly() || (planFor(todayISO()) || {}).sugOff) return '';
  const P = projecao(); if (!P) return '';
  // sem assinatura: um desenho de exemplo, sem os números dela
  if (!premium()) return `<section class="card nota-card proj-card"><div class="nota-eb">Projeção</div><p class="nota-why">Para onde vão o peso e a gordura nas próximas semanas.</p>${premWrap('proj', '<svg class="prem-g" viewBox="0 0 320 110"><path class="a" d="M10 22C90 34 180 52 310 60V104C190 82 90 44 10 22Z"/><path class="l" d="M10 22C90 38 180 66 310 82"/></svg>')}</section>`;
  const head = `<div class="proj-top"><div class="nota-eb">Projeção</div><div class="seg" role="group" aria-label="O que projetar">${[['w', 'Peso'], ['bf', '% gordura']].map(([k, l]) => `<button class="${projM === k ? 'on' : ''}" data-action="proj-m" data-m="${k}" aria-pressed="${projM === k}">${l}</button>`).join('')}</div></div>`;
  const semDado = (tit, txt) => `<section class="card nota-card proj-card">${head}<b class="nota-big nota-wait">${tit}</b><p class="nota-why">${txt}</p></section>`;
  if (projM === 'bf') return projGorduraHtml(P, head, semDado);
  if (!P.ok) return semDado('Falta uma pesagem', P.falta);
  const H = projH, chips = projChips(H);
  const ritmo = v => Math.abs(v * 7) < 0.05 ? 'estável' : `${v < 0 ? 'caindo' : 'subindo'} ${kgTxt(v * 7)} por semana`;
  const pctS = v => `${String(Math.round(Math.abs(v) * 10) / 10).replace('.', ',')}%`;
  // trava: perda rápida demais não vira projeção; mostra o ritmo da meta, se a meta for perder
  if (P.fast) {
    const gw = P.want != null && P.want < 0 ? P.goalAt(H) : null;
    return `<section class="card nota-card proj-card">${head}<b class="nota-big nota-wait">Rápido demais para projetar</b>
      <p class="nota-why">O peso está caindo ${pctS(Math.min(P.bPct, P.rPct))} por semana. ${metaNova() ? 'No começo é normal, sai água também. A projeção aparece quando o ritmo assentar.' : 'Nesse ritmo pode sair músculo junto, e é difícil de manter.'}</p>
      <p class="nota-next">${gw ? `Comendo perto da meta, a perda fica em ${pctS(P.want)} por semana: por volta de ${fmt1(gw)} kg em ${H} semanas.` : 'Coma perto da meta de calorias e pese-se de novo em uma semana.'}</p>${gw ? chips : ''}</section>`;
  }
  // IMC 18,5: perdendo, a projeção não passa dele; quem já está abaixo e perde vê só o aviso
  const e = P.at(H), dif = e.y - P.a, below = P.wMin && P.a < P.wMin, under = P.wMin && P.r < 0 && e.y < P.wMin;
  const lo = P.wMin && P.r < 0 && !below ? Math.max(e.lo, P.wMin) : e.lo;
  const big = under ? `<b class="nota-big nota-wait">${below ? 'Abaixo do peso saudável' : `Abaixo do peso saudável em ${H} semanas`}</b>`
    : projBig(P, e.y, lo, e.hi, H);
  const faixa = under ? `${below ? `O peso já está abaixo do limite de IMC 18,5 (${fmt1(P.wMin)} kg) e segue caindo.` : `Nesse ritmo, o peso passaria do limite de IMC 18,5 (${fmt1(P.wMin)} kg).`} Vale rever a meta, de preferência com um nutricionista.`
    : `${P.med ? `Provável entre ${fmt1(lo)} e ${fmt1(e.hi)} kg` : `No meio da faixa: ${fmt1(e.y)} kg`} (${Math.abs(dif) < 0.05 ? 'igual a hoje' : `${dif < 0 ? '−' : '+'}${kgTxt(dif)}`}).`;
  // porquê, curto: o ritmo e o que mudou na comida. O gasto medido fica em "Como é a conta"
  const ritmoC = v => Math.abs(v * 7) < 0.05 ? 'o peso estável' : `${v < 0 ? 'perder' : 'ganhar'} ${kgTxt(v * 7)} por semana`;
  const quantas = `${P.n} ${P.n === 1 ? 'pesagem' : 'pesagens'}`;
  let why = P.med ? `Ritmo das últimas 3 semanas: ${ritmo(P.b)}.`
    : `Com ${quantas}, a conta ainda se apoia ${P.src === 'comida' ? `no que você comeu: ${fmt0(P.eatK)} kcal por dia, para um gasto estimado de ${fmt0(P.tdee)}` : P.src === 'meta' ? `no ritmo da meta (${P.want ? `${P.want < 0 ? 'perder' : 'ganhar'} ${pctS(P.want)} por semana` : 'manter'})` : 'no peso ficar estável'}.${under ? '' : ' Quanto mais você se pesar, mais estreita fica a faixa.'}`;
  if (P.food) {
    const F = P.food;
    why += Math.abs(P.adj * 7) >= 0.05 ? ` Nesta semana você comeu ${P.adj < 0 ? 'menos' : 'mais'} (${fmt0(F.ra)} kcal por dia, contra ${fmt0(F.wa)} antes), então a projeção conta com ${ritmoC(P.r)}.` : ` Nesta semana você comeu como antes (${fmt0(F.ra)} kcal por dia), então o ritmo segue.`;
  }
  const gw = P.goalAt(H), gUnder = P.want < 0 && P.wMin && gw < P.wMin;
  const meta = P.want == null || (!P.med && P.src === 'meta') ? '' : !P.want ? `A meta é manter: ${fmt1(P.a)} kg.` : gUnder ? 'No ritmo da meta, o peso também passaria desse limite.' : `No ritmo da meta (${P.want < 0 ? 'perder' : 'ganhar'} ${pctS(P.want)} por semana): ${fmt1(gw)} kg.`;
  const notas = [P.food || P.src === 'comida' ? '' : 'Registre a comida para a projeção contar também o que você come agora.', P.hasGoal ? '' : 'Escolha um objetivo no Plano para comparar com a meta.'].filter(Boolean).join(' ');
  return `<section class="card nota-card proj-card">${head}${big}<p class="nota-why">${faixa}</p>${chips}${under ? '' : projChart(P, H)}
    <p class="nota-why">${why}</p>${meta ? `<p class="nota-next">${meta}</p>` : ''}
    ${notas ? `<p class="small muted">${notas}</p>` : ''}</section>`;
}
// poucas medidas: o destaque é a faixa, não um número que parece certo demais
function projBig(P, y, lo, hi, H) {
  const u = P.unit === 'kg' ? ' kg' : '%', f = hi - lo > 4 ? fmt0 : fmt1;
  return `<b class="nota-big nota-num">${P.med ? fmt1(y) : `${f(lo)} a ${f(hi)}`}${u}<small> em ${H} semanas</small></b>`;
}
function projGorduraHtml(P, head, semDado) {
  if (P.ok && P.fast) return semDado('Rápido demais para projetar', 'O peso está caindo rápido. A projeção da gordura volta quando o ritmo assentar.');
  const G = projGordura(P); if (!G.ok) return semDado('Falta uma medida', G.falta);
  const H = projH, chips = projChips(H), e = G.at(H), dif = e.y - G.a, baixo = G.r < 0 && e.y < G.min;
  if (baixo || (P.ok && P.r < 0 && P.wMin && P.at(H).y < P.wMin)) return `<section class="card nota-card proj-card">${head}<b class="nota-big nota-wait">Abaixo do saudável em ${H} semanas</b>
    <p class="nota-why">${baixo ? `Nesse ritmo, a gordura passaria do mínimo de ${G.min}%.` : 'Nesse ritmo, o peso passaria do limite de IMC 18,5.'} Vale rever a meta, de preferência com um nutricionista.</p>${chips}</section>`;
  const lo = G.r < 0 && G.a >= G.min ? Math.max(e.lo, G.min) : e.lo;
  const difT = Math.abs(dif) < 0.05 ? 'igual a hoje' : `${dif < 0 ? '−' : '+'}${fmt1(Math.abs(dif))} ${Math.abs(dif) < 1.95 ? 'ponto' : 'pontos'}`;
  return `<section class="card nota-card proj-card">${head}${projBig(G, e.y, lo, e.hi, H)}
    <p class="nota-why">${G.med ? `Provável entre ${fmt1(lo)} e ${fmt1(e.hi)}%` : `No meio da faixa: ${fmt1(e.y)}%`} (${difT}).</p>${chips}${projChart(G, H)}
    <p class="nota-why">A conta usa ${G.n === 1 ? 'a sua medida' : `as suas ${G.n} medidas`}${G.peso ? ' e a projeção do peso' : ''}. Meça sempre do mesmo jeito: quanto mais medidas, mais estreita fica a faixa.</p></section>`;
}
function renderEvo() {
  const start = rangeStart();
  const sel = evoSel, all = sel === 'tudo', want = k => all || sel === k;
  const evoOn = k => ({peso: 'body', gordura: 'body', medidas: 'body', kcal: 'diet', macros: 'diet', agua: 'water', aerobico: 'cardio', musc: 'gym'})[k] ? mod(({peso: 'body', gordura: 'body', medidas: 'body', kcal: 'diet', macros: 'diet', agua: 'water', aerobico: 'cardio', musc: 'gym'})[k]) : true;
  if (!evoOn(evoSel)) evoSel = 'tudo';
  const rangeBtns = [[30, '30 dias'], [90, '90 dias'], [365, '1 ano'], [0, 'Tudo']].map(([v, l]) => `<button class="${cur.range === v ? 'on' : ''}" data-action="range" data-v="${v}">${l}</button>`).join('');
  const food = d => d && dayHasFood(d);
  const card = (title, sub, body) => `<section class="card"><h2>${title} <span class="sub">${sub}</span></h2>${body}</section>`;
  const per = s => s.weekly ? 'média por semana' : 'por dia';
  const head = evoSubs().length > 1 ? '' : '<div class="home-head"><div class="eyebrow">Evolução</div><h1>Como estou indo</h1></div>';
  if (all) { view.innerHTML = head + notaCardHtml() + mediaSemHtml() + projCardHtml() + evoTiles(addDays(todayISO(), -29)) + `<details class="card cfg" data-cfg="mes" ${cfgOpen.has('mes') ? 'open' : ''}><summary>Resumo do mês</summary>${monthCard().replace(/^<section class="card"><h2>.*?<\/h2>|<\/section>$/g, '')}</details>`; bindCharts(); return; }
  let html = `<div class="evo-top"><button class="btn soft sm" data-action="evo" data-k="tudo">‹ Voltar</button></div><div class="range">${rangeBtns}</div>`;
  if (want('peso')) html += card('Peso', 'kg', weightChart('e-w', start, 'Sem pesagens no período.'));
  if (want('gordura')) html += card('Gordura corporal', '%', bfChart('e-bf', start, 'Sem medidas no período.'));
  if (want('kcal')) {
    const s = evoSeries(start, d => food(d) ? dayTotal(d).k : null);
    html += card('Calorias', `kcal ${per(s)}`, lineChart('e-k', [{name: 'kcal', color: 'var(--series-1)', pts: s.pts.map(p => ({...p, y: Math.round(p.y)}))}], {label: 'Calorias', empty: 'Sem dieta registrada no período.', minPad: 50, goals: [{y: planDayTotal().k}]}) + planNote('k'));
  }
  if (want('macros')) {
    const mk = f => evoSeries(start, d => food(d) ? dayTotal(d)[f] : null);
    const sp = mk('p'), sc = mk('c'), sg = mk('g');
    html += card('Macros', `g ${per(sp)}`, lineChart('e-m', [{name: 'Proteína', color: 'var(--prot)', pts: sp.pts}, {name: 'Carboidrato', color: 'var(--carb)', pts: sc.pts}, {name: 'Gordura', color: 'var(--fat)', pts: sg.pts}], {unit: ' g', label: 'Macros por dia', empty: 'Sem dieta registrada no período.', minPad: 5, goals: ['p', 'c', 'g'].map((m, i) => ({y: planDayTotal()[m], color: ['var(--prot)', 'var(--carb)', 'var(--fat)'][i]}))}) + planNote('m'));
  }
  if (want('aerobico')) {
    const s = evoSeries(start, (d, ds) => d ? cardioOf(ds) : null, 'sumw');
    html += card('Aeróbico', 'minutos por semana', lineChart('e-c', [{name: 'min', color: 'var(--over)', pts: s.pts}], {unit: ' min', label: 'Minutos de aeróbico por semana', empty: 'Sem aeróbico no período.', minPad: 10, goals: [{y: (S.settings.cardioMin || 30) * (S.settings.cardioDays || 5)}]}) + `<div class="small muted">Meta: ${(S.settings.cardioMin || 30) * (S.settings.cardioDays || 5)} min por semana (${S.settings.cardioMin || 30} min × ${S.settings.cardioDays || 5} dias).</div>`);
  }
  if (want('musc')) {
    const s = evoSeries(start, d => d && d.gym === true ? 1 : d && d.gym === false ? 0 : null, 'sumw');
    html += card('Musculação', 'treinos por semana', lineChart('e-g', [{name: 'treinos', color: 'var(--series-1)', pts: s.pts}], {label: 'Treinos por semana', empty: 'Sem treinos no período.', minPad: 1}) + (all ? '' : `<h3>Últimas 8 semanas</h3>${trainingCalendar()}`));
  }
  if (want('agua')) {
    const s = evoSeries(start, d => d && d.water ? d.water / 1000 : null);
    html += card('Água', `litros ${per(s)}`, lineChart('e-a', [{name: 'L', color: 'var(--series-1)', pts: s.pts}], {unit: ' L', label: 'Água', empty: 'Sem água registrada no período.', minPad: 0.3, goals: [{y: (S.settings.water || 3000) / 1000}], goalName: 'meta'}));
  }
  if (want('medidas')) {
    // um gráfico por medida, uma linha por fonte (cada uma comparada com ela mesma)
    const as = [...(S.assess || [])].filter(a => a.data >= start).sort((a, b) => a.data.localeCompare(b.data));
    const ch = (id, k, title, u) => { const ser = srcList().map(x => ({name: x.n, color: srcColor(x.id), pts: as.filter(a => srcOf(a) === x.id && a.v[k] != null).map(a => ({x: a.data, y: a.v[k]}))})).filter(z => z.pts.length);
      return ser.length ? card(title, u, lineChart(id, ser, {unit: '', label: title, empty: ''})) : ''; };
    const mh = ch('e-ci', 'cCintura', 'Cintura', 'cm') + ch('e-ab', 'cAbdomen', 'Abdômen', 'cm') + ch('e-qd', 'cQuadril', 'Quadril', 'cm') + ch('e-cx', 'cCoxa', 'Coxa', 'cm')
      + ch('e-mlg', 'mlg', 'Massa livre de gordura', 'kg') + ch('e-sd', 'somaDobras', 'Soma das dobras', 'mm');
    html += mh || card('Medidas', '', '<div class="empty">Sem medidas no período.</div>');
  }
  if (!all) {
    const area = {peso: 'corpo', gordura: 'corpo', medidas: 'corpo', kcal: 'hoje', macros: 'hoje', agua: 'hoje', aerobico: 'treino', musc: 'treino'}[sel];
    const prev = cur.area; cur.area = area;
    // sem a aba Treino não há dia de treino para abrir
    const open = areaOn(area);
    html += `<section class="card"><h2>Histórico ${open ? '<span class="sub">toque para abrir o dia</span>' : ''}</h2>${historyTable(start, !open)}</section>`;
    cur.area = prev;
  }
  view.innerHTML = html;
  bindCharts();
}
function planNote(kind) {
  const p = planDayTotal();
  if (!p.k) return '';
  return `<div class="small muted">Plano do nutricionista: ${kind === 'k' ? `${fmt0(p.k)} kcal por dia` : `${LM.p} ${fmt0(p.p)} g · ${LM.c} ${fmt0(p.c)} g · ${LM.g} ${fmt0(p.g)} g por dia`}.</div>`;
}

/* ---------- Evolução por área ---------- */
function renderProgress() {
  const start = rangeStart();
  const t = todayISO();
  const rangeBtns = [[30, '30 dias'], [90, '90 dias'], [365, '1 ano'], [0, 'Tudo']].map(([v, l]) => `<button class="${cur.range === v ? 'on' : ''}" data-action="range" data-v="${v}">${l}</button>`).join('');
  let html = `<div class="range">${rangeBtns}</div>`;
  const nDays = cur.range ? Math.min(cur.range, 60) : 60;
  if (cur.area === 'alim') {
    const ds = []; for (let i = 0; i < nDays; i++) { const d = S.days[addDays(t, -i)]; if (d && dayHasFood(d)) ds.push(addDays(t, -i)); }
    const hit = ds.filter(d => { const pg = proteinGoal(d); return pg && dayTotal(S.days[d]).p >= pg.goal; }).length;
    const avg = f => ds.length ? ds.reduce((s, d) => s + dayTotal(S.days[d])[f], 0) / ds.length : null;
    html += `<section class="card"><h2>Resumo <span class="sub">últimos ${nDays} dias</span></h2><div class="stats">
      <div class="stat"><b>${avg('k') != null ? fmt0(avg('k')) : '—'}</b><span>kcal média/dia</span></div>
      <div class="stat"><b>${avg('p') != null ? fmt0(avg('p')) + ' g' : '—'}</b><span>proteína média/dia</span></div>
      <div class="stat"><b>${ds.length ? `${hit}/${ds.length}` : '—'}</b><span>dias com a meta de proteína</span></div></div></section>
    <section class="card"><h2>Calorias por dia <span class="sub">últimos ${nDays} dias</span></h2>${kcalBars(nDays)}</section>
    <section class="card"><h2>Proteína vs. meta <span class="sub">por dia</span></h2>${proteinBars(addDays(t, -nDays + 1))}</section>`;
  } else if (cur.area === 'treino') {
    const span = n => { let gym = 0, cm = 0; for (let i = 0; i < n; i++) { const d = S.days[addDays(t, -i)]; if (d?.gym) gym++; cm += (d?.cardio || []).reduce((s, c) => s + c.min, 0); } return {gym, cm}; };
    const s7 = span(7), s28 = span(28);
    html += `<section class="card"><h2>Resumo</h2><div class="stats">
      <div class="stat"><b>${s7.gym}</b><span>musculação em 7 dias</span></div>
      <div class="stat"><b>${s28.gym}</b><span>musculação em 28 dias</span></div>
      <div class="stat"><b>${s7.cm}</b><span>min de aeróbico em 7 dias</span></div></div></section>
    <section class="card"><h2>Treinos <span class="sub">últimas 8 semanas</span></h2>${trainingCalendar()}</section>`;
  } else {
    html += `<section class="card"><h2>Peso <span class="sub">kg</span></h2>${weightChart('w', start, 'Registre o peso em Medidas.')}</section>
    <section class="card"><h2>Gordura corporal <span class="sub">%</span></h2>${bfChart('bf', start, 'Registre o % de gordura em Medidas.')}</section>`;
  }
  html += `<section class="card"><h2>Histórico <span class="sub">toque para abrir o dia</span></h2>${historyTable(start)}</section>`;
  view.innerHTML = html;
  bindCharts();
}

function historyTable(start, noOpen) {
  const A = cur.area;
  const test = A === 'hoje' ? hasDiet : A === 'treino' ? hasTraining : hasBody;
  const rows = Object.keys(S.days).filter(d => d >= start && d <= todayISO() && test(S.days[d])).sort().reverse().slice(0, 120);
  if (!rows.length) return '<div class="empty">Nada registrado nesse período.</div>';
  const head = A === 'hoje' ? '<th>kcal</th><th>Prot.</th><th>% meta</th>' : A === 'treino' ? '<th>Musc.</th><th>Aeróbico</th>' : scales().map(sc => `<th>${esc(sc.n)}</th>`).join('') + bfMethods().map(m => `<th>%G ${esc(m.n)}</th>`).join('');
  return `<div class="hist-wrap"><table class="hist"><thead><tr><th>Dia</th>${head}</tr></thead><tbody>${rows.map(d => {
    const x = S.days[d];
    let cells;
    if (A === 'hoje') { const tot = dayTotal(x), pg = proteinGoal(d); cells = `<td>${fmt0(tot.k)}</td><td>${fmt0(tot.p)}</td><td>${pg ? r0(tot.p / pg.goal * 100) + '%' : '—'}</td>`; }
    else if (A === 'treino') { const cm = (x.cardio || []).reduce((s, c) => s + c.min, 0); cells = `<td>${x.gym ? (x.gymT ? esc(x.gymT) : '✓') : x.gym === false ? '–' : ''}</td><td>${cm ? cm + ' min' : ''}</td>`; }
    else cells = [...scales().map(sc => sc.f), ...bfMethods().map(m => m.f)].map(f => `<td>${x[f] != null ? fmt1(x[f]) : ''}</td>`).join('');
    return `<tr${noOpen ? '' : ` class="click" data-action="goto-day" data-d="${d}"`}><td>${WEEKDAYS[parseISO(d).getDay()]} ${shortDate(d)}${d.slice(0, 4) !== t0y ? '/' + d.slice(2, 4) : ''}</td>${cells}</tr>`;
  }).join('')}</tbody></table></div>`;
}
const t0y = String(new Date().getFullYear());

/* ---------- Medidas: campos das circunferências, dobras e análises ---------- */
const ASSESS_FIELDS = [
  ['Análises básicas', [['peso', 'Peso', 'kg'], ['altura', 'Altura', 'cm'], ['imc', 'IMC', ''], ['rcq', 'Relação cintura/quadril', ''], ['gordura', '% gordura', '%'], ['massaGorda', 'Massa gorda', 'kg'], ['massaResidual', 'Massa residual', 'kg'], ['mlg', 'Massa livre de gordura', 'kg'], ['somaDobras', 'Soma das dobras', 'mm'], ['densidade', 'Densidade corporal', '']]],
  ['Dobras cutâneas (mm)', [['dTricipital', 'Tricipital', ''], ['dAbdominal', 'Abdominal', ''], ['dSubescapular', 'Subescapular', ''], ['dAxilar', 'Axilar média', ''], ['dCoxa', 'Coxa', ''], ['dToracica', 'Torácica', ''], ['dSupra', 'Supra-ilíaca', '']]],
  ['Circunferências (cm)', [['cCintura', 'Cintura', ''], ['cQuadril', 'Quadril', ''], ['cAbdomen', 'Abdômen', ''], ['cCoxa', 'Coxa', '']]],
];
const fmtA = (k, v) => v == null ? '—' : (k === 'densidade' || k === 'rcq') ? String(v).replace('.', ',') : fmt1(v);
const assessAt = (date, id) => (S.assess || []).find(a => a.data === date && srcOf(a) === id);
const M_CIRC = ASSESS_FIELDS[2][1], M_DOBRA = ASSESS_FIELDS[1][1], M_OUTRAS = ASSESS_FIELDS[0][1].filter(([k]) => k !== 'peso' && k !== 'gordura');
let srcSel = null;
const curSrc = () => { const L = srcList(); return L.find(x => x.id === srcSel) || L[0] || null; };
function bodyHtml(date) {
  const L = srcList(), day = getDay(date);
  if (!L.length) return `<section class="card"><h2>Medidas</h2>
    <div class="field"><label for="src-n">Quem mede</label><input class="input" id="src-n" placeholder="ex.: Eu, Nutri Ana"></div>
    <div class="row"><div class="spacer"></div><button class="btn primary" data-action="src-add">Começar</button></div></section>`;
  const s = curSrc(), a = assessAt(date, s.id), v = a ? a.v : {};
  const fld = ([k, lab, u]) => `<div class="field"><label for="mv-${k}">${lab}${u ? ` (${u})` : ''}</label><input class="input" id="mv-${k}" inputmode="decimal" data-mv="${k}" value="${v[k] != null ? dec(v[k]) : ''}" placeholder="—"></div>`;
  const grp = (key, title, fs) => { const n = fs.filter(([k]) => v[k] != null).length; return `<details class="more-d mv-g" data-keep="mv-${key}" ${keepOpen.has('mv-' + key) ? 'open' : ''}><summary>${title}${n ? ` · ${n}` : ''}</summary><div class="grid2" style="margin-top:8px">${fs.map(fld).join('')}</div></details>`; };
  return `<section class="card"><h2>Medidas</h2>
    <div class="chips src-chips">${L.map(x => `<button class="chip ${x === s ? 'on' : ''}" data-action="src-pick" data-id="${x.id}"><i class="dot" style="background:${srcColor(x.id)}"></i>${esc(x.n)}</button>`).join('')}${L.length < MAX_SRC ? '<button class="chip" data-action="src-new">+ Fonte</button>' : ''}</div>
    <div class="grid2">
      <div class="field"><label for="f-${s.w}">Peso (kg)</label><input class="input" id="f-${s.w}" inputmode="decimal" data-field="${s.w}" value="${dec(day[s.w])}" placeholder="—"></div>
      <div class="field"><label for="f-${s.bf}">% gordura</label><input class="input" id="f-${s.bf}" inputmode="decimal" data-field="${s.bf}" value="${dec(day[s.bf])}" placeholder="—"></div>
    </div>
    ${grp('c', 'Circunferências (cm)', M_CIRC)}${grp('d', 'Dobras cutâneas (mm)', M_DOBRA)}${grp('o', 'Outras análises', M_OUTRAS)}
  </section>${srcHistHtml(s)}${srcCfgHtml()}`;
}
// as últimas 4 datas com alguma medida dessa fonte; toque na data para abrir o dia
function srcHistHtml(s) {
  const dates = new Set();
  for (const [d, x] of Object.entries(S.days)) if (x[s.w] != null || x[s.bf] != null) dates.add(d);
  for (const a of S.assess || []) if (srcOf(a) === s.id && Object.keys(a.v || {}).length) dates.add(a.data);
  const cols = [...dates].sort().reverse().slice(0, 4);
  if (!cols.length) return '';
  const val = (d, k) => { const x = S.days[d] || {}, a = assessAt(d, s.id); return k === 'peso' ? x[s.w] ?? a?.v.peso : k === 'gordura' ? x[s.bf] ?? a?.v.gordura : a?.v[k]; };
  const groups = [['', [['peso', 'Peso', 'kg'], ['gordura', '% gordura', '%']]], ['Circunferências (cm)', M_CIRC], ['Dobras cutâneas (mm)', M_DOBRA], ['Outras análises', M_OUTRAS]];
  let html = `<section class="card"><h2>Histórico <span class="sub">${esc(s.n)}</span></h2><div class="hist-wrap"><table class="hist assess"><thead><tr><th></th>${cols.map(d => `<th><button class="linkish small" data-action="goto-day" data-d="${d}">${shortDateFull(d)}</button></th>`).join('')}${cols.length > 1 ? '<th>Δ</th>' : ''}</tr></thead><tbody>`;
  for (const [g, fs] of groups) {
    const rows = fs.filter(([k]) => cols.some(d => val(d, k) != null));
    if (!rows.length) continue;
    if (g) html += `<tr class="grp"><td colspan="${cols.length + 2}">${g}</td></tr>`;
    for (const [k, lab, u] of rows) {
      const a0 = val(cols[0], k), a1 = cols[1] ? val(cols[1], k) : null, dl = a0 != null && a1 != null ? a0 - a1 : null;
      html += `<tr><td>${lab}${u && g === '' ? ` <span class="muted">${u}</span>` : ''}</td>${cols.map(d => `<td>${fmtA(k, val(d, k))}</td>`).join('')}${cols.length > 1 ? `<td class="muted">${dl == null || Math.abs(dl) < 1e-9 ? '' : (dl > 0 ? '+' : '−') + fmtA(k, Math.abs(dl))}</td>` : ''}</tr>`;
    }
  }
  return html + '</tbody></table></div></section>';
}
function srcNewSheet() {
  openSheet(`<h2>Nova fonte</h2>
    <div class="field"><label for="src-n">Quem mede</label><input class="input" id="src-n" placeholder="ex.: Eu, Nutri Ana, Academia"></div>
    <div class="row" style="margin-top:14px"><div class="spacer"></div><button class="btn" data-action="close-sheet">Cancelar</button><button class="btn primary" data-action="src-add">Criar</button></div>`);
  setTimeout(() => $('#src-n')?.focus(), 50);
}

/* ---------- aba Alimentos ---------- */
let foodFilter = '', foodsDraw = null;
const isMyRec = f => String(f.id).startsWith('x:');
function renderFoods() {
  view.innerHTML = `<section class="card">
    <div class="row"><input class="input" id="foods-q" placeholder="Buscar…" value="${esc(foodFilter)}"><button class="btn primary" data-action="new-food">+ Novo</button></div>
    <ul class="search-list" id="foods-list" style="max-height:none"></ul>
    <div class="small muted" style="margin-top:10px">Valores por 100 g.</div></section>`;
  const draw = () => {
    const t = norm(foodFilter.trim());
    const all = allFoods(), w0 = t.split(/\s+/)[0];
    const list = t.length < 2 ? [...all.filter(isMyRec), ...all.filter(f => !f.base)] : busca(foodFilter, all)
      .sort((a, b) => (alHit(b, t) - alHit(a, t)) || (norm(a.n).indexOf(w0) - norm(b.n).indexOf(w0)) || a.n.localeCompare(b.n, 'pt-BR'));
    const head = t.length < 2 ? `<li class="muted small" style="cursor:default">${list.length ? 'Suas receitas, seus alimentos e os que você corrigiu. Busque para ver os outros.' : `Busque entre ${fmt0(all.length)} alimentos.`}</li>` : !list.length ? '<li class="muted small" style="cursor:default">Nada encontrado. Use “+ Novo” para cadastrar.</li>' : '';
    $('#foods-list').innerHTML = head + famFold(list, 60, (f, sub, more = '') => `<li class="sw-row${sub ? ' fam-v' : ''}" data-action="edit-food" data-id="${esc(f.id)}"${swA(isMyRec(f) ? [['rc-apaga', '−', 'Apagar', 3, {id: f.id}]] : [['avoid-quick', '✕', 'Não como', 2, {f: f.id, k: 'd'}], ...(!S.foods[f.id] ? [] : [['delete-food', BASE[f.id] ? '↺' : '−', BASE[f.id] ? 'Original' : 'Apagar', BASE[f.id] ? 1 : 3, {id: f.id}]])])}>${foodArt(f)}<span class="nm">${esc(f.n)}${isMyRec(f) ? '<span class="tag">sua receita</span>' : f.comm ? '<span class="tag">por usuário</span>' : f.base ? '' : '<span class="tag">' + (BASE[f.id] ? 'editado' : 'meu') + '</span>'}${vsHtml(f)}</span><span class="mac">${fmt0(f.k)} kcal · ${LM.p} ${fmt1(f.p)} · ${LM.c} ${fmt1(f.c)} · ${LM.g} ${fmt1(f.g)}${more}</span></li>`).join('');
  };
  foodsDraw = draw;
  $('#foods-q').addEventListener('input', e => { foodFilter = e.target.value; draw(); });
  draw();
}

/* ---------- desafios (Gian 29/12) ----------
   Primeiro os individuais, "faça o primeiro isso, o primeiro aquilo" (DZ_PRIM); depois um rodízio que o app sorteia
   sozinho: 2 do dia e 1 da semana (DZ_TIPOS), com a meta subindo quando a pessoa cumpre e descendo quando não cumpre.
   Os do dia e da semana contam para a meta do mês, e só a meta dá uma fruta para a estampa (Gian 29/12, 9h02).
   Os primeiros passos são à parte: não contam para o mês, e quem completa ganha um cacau (Gian 30/12, 5h19). Tudo sai do que já está registrado, nada é marcado à mão.
   Limites: nenhum desafio pede para comer menos, perder peso, pular refeição ou passar da meta de água ou proteína.
   S.dz = {u, ini, f: {id: dia em que cumpriu}, pul: {passo pulado}, lv: {tipo: nível}, cur: [{id, k, m, i, f, ok}],
   ult: [últimos tipos], tr (trocas), mes: {'AAAA-MM': {m: meta, n}}, es: {'AAAA-MM': letra + hora da escolha}, am: {nome, cod, u}}. */
function dzSt() { return S.dz ||= {u: 0, ini: '', f: {}, pul: {}, lv: {}, cur: [], ult: [], tr: 0, mes: {}}; }
const dzSave = () => { S.dz.u = now(); save(); };
const DZ_VEG = new Set(['fruta', 'vegetal']);
const dzDays = (a, b) => { const o = []; for (let d = a; d <= b && d <= todayISO(); d = addDays(d, 1)) if (S.days[d]) o.push(d); return o; };
const dzMeals = d => Object.values(getDay(d).meals || {}).filter(a => a && a.length).length;
// variedade: "banana prata" e "banana nanica" contam como uma
const dzVeg = ds => new Set(ds.flatMap(d => Object.values(getDay(d).meals || {}).flat()).flatMap(e => { const f = food(e.f); return f && f.ing ? partsOf(f, e.q).filter(x => x[1] >= 20).map(([x]) => ({f: x.id, n: x.n})) : [e]; }).filter(e => DZ_VEG.has(foodCat(food(e.f) || {id: e.f, n: e.n || ''}))).map(e => norm(e.n || '').split(/[\s,-]/)[0]));
const dzMoved = d => getDay(d).gym === true || cardioOf(d) > 0;
// sem os treinos trazidos do app Saúde: esses não entram no número que os amigos veem
const movMeu = d => { const x = getDay(d); return x.gym === true && !x.gymS || (x.cardio || []).some(c => c.min > 0 && !c.s); };
const dzProtOn = () => mod('diet') && !diaryOnly() && dayGoal(todayISO()).p > 0;
const wMeta = () => S.settings.water || 3000;
const dzAny = fn => Object.keys(S.days).some(d => d <= todayISO() && fn(d));
const DZ_PRIM = [
  {k: 'ref', t: 'Marque a primeira refeição', on: () => mod('diet'), ok: () => dzAny(d => dzMeals(d) > 0), go: ['hoje']},
  {k: 'agua', t: 'Registre o primeiro copo de água', on: () => mod('water'), ok: () => dzAny(d => getDay(d).water > 0), go: ['hoje']},
  {k: 'dia', t: 'Marque 3 refeições no mesmo dia', on: () => mod('diet') && S.settings.meals.length > 2, ok: () => dzAny(d => dzMeals(d) > 2), go: ['hoje']},
  {k: 'troca', t: 'Faça a primeira troca de alimento', on: () => mod('diet') && planDayTotal().k > 0, ok: () => dzAny(d => Object.values(getDay(d).meals || {}).flat().some(e => e.pl && e.oi !== 0 && !e.rcp)), go: ['hoje']},
  {k: 'veg', t: 'Coma 3 frutas, verduras ou legumes num dia', on: () => mod('diet'), ok: () => dzAny(d => dzVeg([d]).size > 2), go: ['hoje']},
  {k: 'rec', t: 'Coma a primeira receita do app', on: () => mod('diet'), ok: () => dzAny(d => Object.values(getDay(d).meals || {}).flat().some(e => (food(e.f) || {}).ing)), go: ['hoje']},
  {k: 'mov', t: 'Marque o primeiro treino ou aeróbico', on: () => mod('gym') || mod('cardio'), ok: () => dzAny(dzMoved), go: ['hoje']},
  {k: 'desp', t: 'Conte o que tem na sua despensa', on: () => mod('diet'), ok: () => Object.keys((S.pantry || {}).items || {}).length > 0, go: ['alim', 'despensa']},
  {k: 'peso', t: 'Registre o seu peso', on: () => mod('body') && !diaryOnly(), ok: () => dzAny(d => !!dayWeight(getDay(d))), go: ['corpo', 'dia']},
  {k: 'amigo', t: 'Adicione o primeiro amigo', on: () => true, ok: () => amCache().l.length > 0, go: ['desafios', 'meus']},
];
const litros = v => fmt1(v / 1000).replace(/,0$/, '') + ' L';
// lv: as metas, da mais fácil para a mais difícil; v: quanto já fez. Só do dia: de vários dias, só em dupla (Gian 29/12, 14h15)
const DZ_TIPOS = {
  dref: {on: () => mod('diet'), lv: () => [2, 3, 4, 5].filter(n => n <= Math.max(2, S.settings.meals.length)), v: ds => ds.reduce((a, d) => a + dzMeals(d), 0), t: m => `Marque ${m} refeições hoje`},
  dagua: {on: () => mod('water'), lv: () => [0.6, 0.8, 1].map(x => Math.min(wMeta(), Math.round(wMeta() * x / 250) * 250)), v: ds => ds.reduce((a, d) => a + (getDay(d).water || 0), 0), t: m => `Beba ${litros(m)} de água hoje`, q: litros},
  dveg: {on: () => mod('diet'), lv: () => [2, 3, 4, 5], v: ds => dzVeg(ds).size, t: m => `Coma ${m} frutas, verduras ou legumes diferentes hoje`},
  dprot: {on: dzProtOn, lv: () => [Math.round(dayGoal(todayISO()).p * 0.9)], v: ds => Math.round(ds.reduce((a, d) => a + dayTotal(getDay(d)).p, 0)), t: m => `Chegue a ${m} g de proteína hoje`, q: v => v + ' g'},
  dmov: {on: () => mod('gym') || mod('cardio'), lv: () => [1], v: ds => ds.filter(dzMoved).length, t: () => 'Mexa o corpo hoje: treino ou aeróbico'},
};
const dzVal = c => Math.min(c.m, DZ_TIPOS[c.k].v(dzDays(c.i, c.f)));
const dzPrim = () => { const z = dzSt(); return (z.es || {}).passos ? [] : DZ_PRIM.filter(p => z.f['p:' + p.k] == null && !z.pul[p.k] && p.on()); };
const dzPassos = () => DZ_PRIM.filter(p => dzSt().f['p:' + p.k] != null).length;
/* São 3 desafios por dia, sem troca (Gian 29/12, 14h14). Os primeiros passos entram antes, no máximo 3 por dia; o que sobra é sorteado.
   Passo parado há 2 dias devolve o lugar e fica só na lista. l: os de hoje, com os já feitos; n: quantos sorteados cabem */
function dzPassosHoje(t) {
  const z = dzSt(), pv = z.pv ||= {}, feitos = DZ_PRIM.filter(p => z.f['p:' + p.k] === t), pend = dzPrim(), velho = p => pv[p.k] && daysBetween(pv[p.k], t) >= 2;
  const nov = pend.filter(p => !velho(p)).slice(0, Math.max(0, 3 - feitos.length)), l = [...feitos, ...nov];
  if (l.length < 3) l.push(...pend.filter(velho).slice(0, 3 - l.length));
  return {l, nov, n: Math.max(0, 3 - feitos.length - nov.length)};
}
const dzNoMes = ym => { const z = dzSt(); return Math.max(Object.entries(z.f).filter(([, d]) => d && d.startsWith(ym)).length, (z.mes[ym] || {}).n || 0); };
const prevMonth = ym => { const [y, m] = ym.split('-').map(Number); return iso(new Date(y, m - 2, 1)).slice(0, 7); };
// meta do mês (Gian 29/12): 10 no primeiro. Bateu, sobe um quinto no mês seguinte. Não bateu, alivia: a média do que a pessoa
// cumpriu nos dois últimos meses, no máximo três quartos da meta que passou, nunca menos de 8. Só olha dois meses para trás
// Quem começa nos últimos dias tem uma meta que cabe neles, 3 desafios a cada 2 dias, e no mês seguinte começa do 10
const DZ_META = [8, 10, 40];
const dzMeta1 = t => Math.max(2, Math.min(DZ_META[1], Math.round(1.5 * (daysBetween(t, iso(new Date(+t.slice(0, 4), +t.slice(5, 7), 0))) + 1))));
function dzMeta(a, b) { // a = mês passado, b = o anterior, cada um {m: meta, n: cumpridos} ou nada
  const [min, ini, max] = DZ_META; if (!a && !b) return ini;
  if (a && a.n >= a.m && a.m < min) return ini;
  if (a && a.n >= a.m) return Math.min(max, a.m + Math.max(2, Math.round(a.m / 5)));
  const l = [a || {n: 0}, b].filter(Boolean), md = Math.round(l.reduce((s, x) => s + x.n, 0) / l.length);
  return Math.max(min, Math.min(Math.round((a || b).m * .75), md));
}
function dzMesMeta(t) {
  const m1 = prevMonth(t.slice(0, 7)), de = m => (dzSt().mes[m] || {}).m ? {m: dzSt().mes[m].m, n: dzNoMes(m)} : null;
  const a = de(m1), b = de(prevMonth(m1)); return a || b ? dzMeta(a, b) : dzMeta1(t);
}
// sorteio que dá igual em qualquer aparelho da mesma conta, no mesmo dia
function dzRnd(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; }
function dzNovo(t, z) {
  const usados = new Set(z.cur.filter(c => c.f >= t).map(c => c.k));
  let l = Object.keys(DZ_TIPOS).filter(k => DZ_TIPOS[k].on() && !usados.has(k));
  // o que caiu por último descansa, enquanto sobrar o que sortear
  for (const k of z.ult) if (l.length > 1 && l.includes(k)) l = l.filter(x => x !== k);
  if (!l.length) return null;
  const k = l[Math.floor(dzRnd(`${(acct() || {}).uid || ''}|${t}|${z.cur.length}`) * l.length)], lv = DZ_TIPOS[k].lv(), n = Math.min(lv.length - 1, z.lv[k] ?? (lv.length > 2 ? 1 : 0));
  const c = {id: `${k}:${t}`, k, m: lv[n], i: t, f: t};
  z.ult = [k, ...z.ult.filter(x => x !== k)].slice(0, 4);
  return c;
}
// confere tudo com o que está registrado; devolve os títulos do que acabou de ser cumprido
function dzTick() {
  if (!S.settings.owner || S.settings.wiz != null || ageGate() || acctGate()) return [];
  const t = todayISO(), z = dzSt(), feitos = []; let ch = false, passos = false;
  const antes = dzNoMes(t.slice(0, 7)), cumpriu = (id, d, txt) => { z.f[id] = d; feitos.push(txt); ch = true; };
  // quem já usava o app: o que já fez um dia fica feito, sem contar para o mês
  if (!z.ini) { z.ini = t; ch = true; for (const p of DZ_PRIM) if (p.on() && p.ok()) z.f['p:' + p.k] = ''; }
  const ym = t.slice(0, 7);
  if (!z.mes[ym]) { z.mes[ym] = {m: dzMesMeta(t)}; ch = true; }
  // a v172 deu 10 a quem começou no fim do mês
  else if (z.ini.startsWith(ym) && Object.keys(z.mes).length === 1 && z.mes[ym].m > dzMeta1(z.ini)) { z.mes[ym].m = dzMeta1(z.ini); ch = true; }
  for (const p of dzPrim()) if (p.ok()) cumpriu('p:' + p.k, t, p.t);
  // pular vale, mas o cacau pede ao menos 5 passos feitos
  if (!(z.es ||= {}).passos && !dzPrim().length && dzPassos() >= 5) { z.es.passos = 'o' + now(); passos = true; ch = true; }
  // os de ontem ainda valem hoje: dá para marcar o jantar na manhã seguinte
  for (const c of z.cur) if (!c.ok && DZ_TIPOS[c.k] && dzVal(c) >= c.m) {
    c.ok = 1; z.lv[c.k] = Math.min(DZ_TIPOS[c.k].lv().length - 1, (z.lv[c.k] ?? Math.max(0, DZ_TIPOS[c.k].lv().indexOf(c.m))) + 1);
    cumpriu(c.id, c.f < t ? c.f : t, DZ_TIPOS[c.k].t(c.m));
  }
  const fica = z.cur.filter(c => DZ_TIPOS[c.k] && c.f >= addDays(t, -1));
  if (fica.length < z.cur.length) { for (const c of z.cur) if (!c.ok && !fica.includes(c)) z.lv[c.k] = Math.max(0, (z.lv[c.k] ?? 1) - 1); z.cur = fica; ch = true; }
  { const {nov, n} = dzPassosHoje(t); for (const p of nov) if (!z.pv[p.k]) { z.pv[p.k] = t; ch = true; }
    while (z.cur.filter(c => c.f >= t).length < n) { const c = dzNovo(t, z); if (!c) break; z.cur.push(c); ch = true; } }
  // meses antigos: guarda só a conta
  const lim = prevMonth(prevMonth(ym)), velhos = Object.entries(z.f).filter(([id, d]) => d && d.slice(0, 7) < lim && !/^[pc]:/.test(id));
  for (const m of new Set(velhos.map(x => x[1].slice(0, 7)))) { (z.mes[m] ||= {m: 10}).n = dzNoMes(m); ch = true; }
  for (const [id] of velhos) delete z.f[id];
  for (const x of amCache().c) if (!z.f['c:' + x.id] && cjSoma(x) >= x.m) cumpriu('c:' + x.id, x.fim < t ? x.fim : t, `${cjTxt(x)}, com ${amNome(x)}`);
  const novos = escPend(); novos.forEach((m, i) => { z.es[m] = mesF(m) + (now() + i + 1); ch = true; });
  if (feitos.length) pfMemo = {};
  const em = emTick(t); if (em.ch) ch = true;
  emSem = 0; const pq = pqTick(t); if (pq || emSem) ch = true;
  const emb = emOn() && (em.volta || emSem) ? {em: em.volta || emSem * 7, volta: em.volta ? 1 : 0} : null;
  if (ch) dzSave();
  if (feitos.length || passos || novos.length || emb) fsPoe({i: feitos, de: antes, passos, mes: novos, pq, ...emb});
  else if (pq) toast(`Você ganhou ${pqN(pq)}`);
  return feitos;
}
let dzTimer = 0, dzVisto = '', emSem = 0;
function dzSoon() {
  const k = todayISO() + '|' + saveN + '|' + cur.area; if (k === dzVisto || S.demo) return;
  clearTimeout(dzTimer); dzTimer = setTimeout(() => {
    if (S.demo || wiped) return;
    // um aviso com "Desfazer" na tela não pode ser coberto
    if ($('#toast').classList.contains('show')) { dzVisto = ''; return dzSoon(); }
    const f = dzTick(); dzVisto = todayISO() + '|' + saveN + '|' + cur.area;
    festaSoon(); if (f.length) { amSoon(); renderIdle(); }
  }, 900);
}
const dzPonto = () => !S.demo && (!!localStorage.getItem('shape-dz-novo') || cjPode() && localStorage.getItem('shape-dz-jan') !== cjJan().ini);
/* ---------- parabéns (Gian 29/12, 14h14) ----------
   Cumpriu: o app para, mostra o que foi feito e quanto o mês andou, e volta para a tela onde a pessoa estava. Fechou o mês: mostra a
   fruta que entrou. Nunca abre por cima de uma folha, de um campo aberto, do guia ou de um aviso com Desfazer: espera na fila, que
   sobrevive a fechar o app. {uid, i: textos, de: quantos no mês antes, ym, passos: ganhou o cacau, av: aviso da dupla sem aceite, du: [[amigo, desafio]]} */
const FS_KEY = 'shape-dz-festa';
const fsFila = () => { try { const q = JSON.parse(localStorage.getItem(FS_KEY)); return q && q.uid === amEu() ? q : null; } catch { return null; } };
function fsPoe(o) {
  if (S.demo) return; const q = fsFila() || {uid: amEu(), i: [], du: []}, ym = todayISO().slice(0, 7);
  if (o.i && o.i.length) { if (q.ym !== ym || q.de == null) { q.ym = ym; q.de = o.de; } q.i.push(...o.i); }
  if (o.passos) q.passos = 1; if (o.pq) q.pq = (q.pq || 0) + o.pq; if (o.av) q.av = 1; if (o.pv) q.pv = 1; if (o.du) q.du.push(...o.du); if (o.mes && o.mes.length) (q.mes ||= []).push(...o.mes); if (o.em) { q.em = o.em; q.volta = o.volta || q.volta; }
  localStorage.setItem(FS_KEY, JSON.stringify(q));
}
let fsTimer = 0, fsPag = [], fsVolta = null;
function festaSoon(ms = 350) {
  clearTimeout(fsTimer); if (S.demo || !fsFila() || $('#festa')) return;
  fsTimer = setTimeout(() => {
    const a = document.activeElement, ocup = !$('#sheet').hidden || $('#guide') || guideI >= 0 || (a && a.matches('input, select, textarea')) || $('#toast').classList.contains('show') && $('#undo-btn') || document.body.classList.contains('welcome') || document.hidden;
    ocup ? festaSoon(900) : festaAbre();
  }, ms);
}
function festaAbre() {
  const q = fsFila(); if (!q || S.demo || acctGate()) return;
  localStorage.removeItem(FS_KEY);
  // telas de parabéns desligadas: avisa embaixo. A mudança da dupla (av) sempre aparece
  if (!exp('fest')) {
    const l = [...q.du.map(d => `${d[0]} escolheu você: ${d[1]}`), ...(q.i.length ? [q.i.length > 1 ? `${q.i.length} desafios cumpridos` : 'Cumprido: ' + q.i[0]] : []), ...(q.mes || []).filter(m => dzSt().es[m]).map(m => `${estNome(dzSt().es[m][0])} na sua estampa`), ...(q.passos ? ['Primeiros passos completos'] : []), ...(q.em ? [q.volta ? `Embalo de volta: ${emDias(q.em)}` : `${emDias(q.em)} no embalo`] : []), ...(q.pq ? [`Você ganhou ${pqN(q.pq)}`] : [])];
    if (l.length) { toast(l.join(' · ')); if (q.i.length) som('festa'); } q.du = []; q.i = []; q.mes = []; q.passos = 0; q.em = 0;
  }
  fsPag = [...(q.av && amOn() && !dzSt().am.dv ? [{k: 'av'}] : []), ...(q.pv && amOn() && !dzSt().am.pv ? [{k: 'pv'}] : []), ...q.du.map(d => ({k: 'du', d})), ...(q.i.length ? [{k: 'ok', q}] : []), ...(q.mes || []).filter(m => dzSt().es[m]).map((m, i) => ({k: 'est', pq: q.i.length || i ? 0 : q.pq, t: estNome(dzSt().es[m][0]) + ' na sua estampa', s: 'Você completou ' + MESES[+m.slice(5) - 1]})), ...(q.passos ? [{k: 'est', t: 'Primeiros passos completos', s: 'Você ganhou um cacau', x: 'o'}] : []), ...(q.em ? [{k: 'em', n: q.em, volta: q.volta, pq: q.i.length || (q.mes || []).length ? 0 : q.pq}] : [])];
  if (!fsPag.length) return;
  fsVolta = document.activeElement; $('#toast').classList.remove('show');
  const el = document.createElement('div'); el.id = 'festa'; el.innerHTML = '<div class="fs-c" role="dialog" aria-modal="true" aria-labelledby="fs-t" tabindex="-1"></div>';
  document.body.append(el); lockBody(true); festaPag();
}
const fsChuva = () => `<div class="fs-v" aria-hidden="true">${Array.from({length: 14}, (_, i) => { const a = i / 14 * 6.283 + (i % 2) * 0.2, r = 92 + i * 37 % 50, n = i % 2 ? DZ_FRUTAS[(i * 5 + +todayISO().slice(8)) % 27] : EST_FO[i % 8]; return `<span style="--x:${(Math.cos(a) * r * 1.15).toFixed()}px;--y:${(Math.sin(a) * r * 0.62).toFixed()}px;--r:${i * 67 % 90 - 45}deg;animation-delay:${i % 4 * 40}ms">${arteImg(n)}</span>`; }).join('')}<b class="fs-ok">✓</b></div>`;
const fsLin = t => `<div class="fs-l">${esc(t)}</div>`, fsBt = (t = 'Ok') => `<button class="btn primary wide" data-action="fs-ok">${t}</button>`;
function festaPag() {
  const el = $('#festa'), c = el && el.firstChild; if (!el) return;
  const p = fsPag[0]; if (!p) { el.remove(); lockBody(false); if (fsVolta && fsVolta.isConnected) fsVolta.focus({preventScroll: true}); render(); return festaSoon(); }
  if (p.k === 'pv') c.innerHTML = `<h2 id="fs-t">Amigos veem o seu Perfil</h2><div class="fs-l">A página do amigo agora é igual à sua.</div><div>Quem está na sua lista passa a ver a sua coleção, as suas conquistas e os números do Perfil, como dias registrados, dias com a água na meta e dias em movimento.</div><div class="small muted" style="margin-top:10px">O que você comeu, o seu peso e o resto do diário continuam só seus. Para sair, toque em Mudar meu nome ou sair, no fim do Perfil.</div>${fsBt('Entendi')}`;
  else if (p.k === 'av') c.innerHTML = `<h2 id="fs-t">A dupla mudou</h2><div class="fs-l">Agora um amigo pode escolher você para um desafio, sem você precisar aceitar.</div><div>Enquanto ele dura, o app manda para esse amigo a sua conta no desafio, como em quantos dias você bateu a meta de água. Os outros amigos veem só que você já está em um.</div><div class="small muted" style="margin-top:10px">Para sair, toque em Mudar meu nome ou sair, no fim do Perfil.</div>${fsBt('Entendi')}`;
  else if (p.k === 'du') c.innerHTML = `${fsChuva()}<h2 id="fs-t">${esc(p.d[0])} escolheu você</h2>${fsLin(p.d[1])}<div class="small muted">O app soma o que vocês dois registram.</div>${fsBt()}`;
  else if (p.k === 'em') c.innerHTML = `<div class="em-t">${emRede('gr')}<b>${p.n}</b><span id="fs-t">${p.volta ? 'dias: o embalo voltou' : 'dias no embalo'}</span></div>${emSemana(emCalc())}${pqG(p.pq)}${fsBt()}`;
  else if (p.k === 'ok') {
    const ym = p.q.ym, z = dzSt(), m = (z.mes[ym] || {}).m || 10, n = dzNoMes(ym), de = Math.min(n, p.q.de), pe = v => v >= m ? 0 : v ? 86 - 78 * v / m : 100, mostra = de < m;
    c.innerHTML = `${fsChuva()}<h2 id="fs-t">Parabéns!</h2>${p.q.i.map(fsLin).join('')}
      ${mostra ? prog('fs', n, m, {de, fim: mesI(mesF(ym), pe(n)), cls: 'gr'}) : ''}
      <div class="mes-t">${mostra ? `Desafio de ${MESES[+ym.slice(5) - 1]}` : `<b>${n}</b> desafios em ${MESES[+ym.slice(5) - 1]}`}</div>${pqG(p.q.pq)}${fsBt()}`;
  } else {
    const q = dzSeq(); c.innerHTML = `<h2 id="fs-t">${p.t}</h2><div class="fs-l">${p.s}</div><div class="est-a"></div>${pqG(p.pq)}${fsBt()}`;
    const e = estNova(amEu(), q, q.length, 1, true, meuNome()); c.querySelector('.est-a').append(e.cv); setTimeout(e.acorda, 350); localStorage.setItem('shape-frutas', q.length);
  }
  if (!['av', 'pv', 'est'].includes(p.k)) { som('festa'); vibra(20); }
  c.focus({preventScroll: true});
}
function festaAct(a, el) {
  const z = dzSt(), k = (fsPag.shift() || {}).k;
  if ((k === 'av' || k === 'pv') && z.am) { Object.assign(z.am, {[k === 'av' ? 'dv' : 'pv']: 1, u: now()}); dzSave(); amSoon(300); }
  festaPag();
}
/* ---------- Estampa de frutas e flores (Gian 29/12) ----------
   O banner da pessoa: fundo limpo que ganha uma fruta ou flor com folhas por meta do mês batida, espalhada, sem ordem à vista
   (referência dele: a estampa de cacau da Dengo). As folhas ficam sempre atrás de todas as frutas e flores. Com EST_N os
   lugares acabam e as novas vão coladas por cima das mais antigas (Gian 29/12, 11h40). Entra sozinha,
   sem escolha (escPend, mesF, dzTick). Desafio do dia ou da semana não põe nada. Passar o dedo mexe tudo. Especiais: na 3ª meta
   seguida (e na 6ª, na 9ª) a fruta é especial, carambola ou pitaia (mesF). O cacau é dos primeiros passos. O desenho de cada fruta é o mesmo do app todo.
   Frutas: CEAGESP, volumes de 2025 (pitanga não está na tabela). Flores: Prefeitura de SP, USP, Viva Decora.
   Recusados: bowl de vidro; uma fruta por desafio, com 30 lugares; folhagem cheia desde o começo com 12 frutas em fileiras. */
const EST_N = 36, EST_V = 72, EW = 366, EH = 252, EST_L = 'abcdefghijklmnoABCDEFGHIJKL';
const DZ_FRUTAS = ['f-manga', 'f-acerola', 'f-goiaba', 'f-caqui', 'f-maca', 'f-mexerica', 'f-maracuja', 'f-morango', 'f-banana', 'f-caju', 'f-pitanga', 'f-abacaxi', 'f-carambola', 'f-pitaia', 'f-cacau',
  'l-heliconia', 'l-alamanda', 'l-quaresmeira', 'l-paineira', 'l-flordemaio', 'l-mulungu', 'l-saojoao', 'l-ipe', 'l-primavera', 'l-paubrasil', 'l-manaca', 'l-flamboyant'];
const DZ_NOMES = ['Manga', 'Acerola', 'Goiaba', 'Caqui', 'Maçã', 'Mexerica', 'Maracujá', 'Morango', 'Banana', 'Caju', 'Pitanga', 'Abacaxi', 'Carambola', 'Pitaia', 'Cacau',
  'Helicônia', 'Alamanda', 'Quaresmeira', 'Paineira', 'Flor-de-maio', 'Mulungu', 'Flor-de-são-joão', 'Ipê-amarelo', 'Primavera', 'Pau-brasil', 'Manacá-da-serra', 'Flamboyant'];
const estNome = c => DZ_NOMES[EST_L.indexOf(c)] || '', estArq = c => DZ_FRUTAS[EST_L.indexOf(c)] || 'f-manga';
const dzSeq = () => Object.values(dzSt().es ||= {}).sort((a, b) => a.slice(1) - b.slice(1)).map(x => x[0]).join('');
const dzBateu = m => { const M = dzSt().mes[m]; return !!(M && M.m && dzNoMes(m) >= M.m); };
// meses com a meta batida e a fruta ainda por entrar (dzTick põe)
const escPend = () => Object.keys(dzSt().mes).sort().filter(m => dzBateu(m) && !(dzSt().es ||= {})[m]);
const escSeg = ym => { let k = 0; for (let m = prevMonth(ym); dzBateu(m); m = prevMonth(m)) k++; return k; }; // metas seguidas antes deste mês
// a fruta do mês, sem escolha (Gian 02/01/2027, 14h36); na 3ª meta seguida, na 6ª e na 9ª, vem uma especial no lugar dela.
// Flor não é mais prêmio; as já ganhas ficam na estampa
const mesF = ym => { const k = escSeg(ym) + 1; return k % 3 ? EST_L[+ym.slice(5) - 1] : 'mn'[(k / 3 - 1) % 2]; };
const mesI = (x, pe) => `<span class="mes-i">${arteImg(estArq(x))}<span style="clip-path:inset(${pe.toFixed(1)}% 0 0 0)">${arteImg(estArq(x))}</span></span>`;
// o desafio do mês e o do dia, cada barra com o seu prêmio no fim (Gian 02/01/2027, 14h51: "barras de progresso mais visuais")
function mesHtml(ym) {
  const t = todayISO(), z = dzSt(), m = (z.mes[ym] || {}).m || dzMesMeta(t), n = dzNoMes(ym), c = (z.es ||= {})[ym], ok = !!c, x = c ? c[0] : mesF(ym), d = daysBetween(t, iso(new Date(+ym.slice(0, 4), +ym.slice(5), 0)));
  const {l} = dzPassosHoje(t), dia = z.cur.filter(c => c.f === t), H = Math.min(3, l.length + dia.length), h = Math.min(H, l.filter(p => z.f['p:' + p.k] != null).length + dia.filter(c => c.ok).length);
  return `<section class="card dz-mes"><h2>Desafio de ${MESES[+ym.slice(5) - 1]} <span class="sub">${ok ? 'cumprido' : d > 0 ? `faltam ${d + 1} dias` : 'último dia'}</span></h2>
    ${prog('mes', n, m, {fim: mesI(x, ok ? 0 : n ? Math.max(0, 86 - 78 * n / m) : 100), cls: 'gr', nome: estNome(x)})}
    ${ok ? `<div class="mes-t">${estNome(x)} na sua estampa</div>` : 'mn'.includes(x) || !escSeg(ym) ? '' : '<div class="small muted mes-t">Na terceira meta seguida vem uma fruta especial</div>'}
    ${H ? `<h3 class="pg-h">Desafios de hoje</h3>${prog('hoje', h, H, {fim: pgMoeda(PQ_DIA), cls: 'gr', nome: pqN(PQ_DIA)})}` : ''}</section>`;
}
const EST_FO = ['folha-1', 'folha-2', 'folha-3', 'folha-1v', 'folha-2o', 'folha-1', 'folha-3', 'folha-2v'];
const estImg = {}, estCar = {}; // desenhos abertos e carimbos prontos, já com a sombra
function estCarimbo(n, k, cb) {
  let i = estImg[n]; if (!i) { i = estImg[n] = new Image(); i.src = `arte/${n}.webp`; }
  if (!i.complete) { i.addEventListener('load', cb, {once: true}); return null; } if (!i.naturalWidth) return null;
  const c = estCar[n + k]; if (c) return c;
  const x = document.createElement('canvas'), w = 124, h = w * i.naturalHeight / i.naturalWidth; x.width = (w + 12) * k; x.height = (h + 12) * k;
  const g = x.getContext('2d'); g.scale(k, k); g.shadowColor = 'rgba(35,20,10,.3)'; g.shadowBlur = 3 * k; g.shadowOffsetY = 2 * k; g.drawImage(i, 6, 6, w, h); return estCar[n + k] = x;
}
// desenha uma estampa: chave = de quem (dá o lugar de cada fruta), q = as últimas letras (até EST_V), t = quantas já entraram;
// novas = quantas nascem agora; mexe = responde ao dedo
// grande = a do Perfil: desenhos maiores e mais altura, com sobra em cima (OY) e embaixo para as folhas passarem por trás do menu e por cima da curva
const EST_OY = 64, EST_AL = 480;
function estNova(chave, q, t, novas, mexe, nome = '', grande = false) {
  const Z = grande ? 1.18 : 1, OY = grande ? EST_OY : 0, EA = grande ? EST_AL : EH, NT = grande ? 92 : 76, NW = grande ? 246 : 210; let CY = EH / 2, some = 1;
  q = q.slice(-EST_V); const N = q.length, cv = document.createElement('canvas'), g = cv.getContext('2d'), k = mexe ? Math.min(3, window.devicePixelRatio || 2) : 1;
  cv.width = EW * k; cv.height = EA * k; cv.className = grande ? 'estp est-g' : 'estp'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `Estampa${nome ? ' de ' + nome : ''} com ${t} ${estTem(t, q)}`);
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches, rn = (i, s) => dzRnd(chave + '|' + i + '|' + s), F = [];
  // o nome fica no meio (Gian 29/12, 13h36): as frutas e flores vão em volta e, quando os lugares de fora acabam, por cima dele
  const letra = n => `400 ${n}px "Square Peg", cursive`; let nt = NT, nw = 150;
  const mede = () => { nt = NT; if (!nome) return; g.font = letra(nt); const w = g.measureText(nome).width; if (w > NW) nt = Math.max(30, nt * NW / w); g.font = letra(nt); nw = Math.max(90, Math.min(NW, g.measureText(nome).width)); gira(); };
  const noNome = p => Math.abs(p.x - EW / 2) < 128 && Math.abs(p.y - CY) < 40 * Z;
  // EST_N lugares desencontrados; cada nova vai para o mais longe das que já estão, evitando a borda no começo
  const L = [], O = [];
  for (let i = 0; i < EST_N; i++) { const l = Math.floor(i / 6); L.push({x: 14 + i % 6 * 62 + (l % 2 ? 30 : 0) + (rn(i, 'x') - 0.5) * 30, y: 10 + l * 47 + (rn(i, 'y') - 0.5) * 24, i}); }
  while (L.length) {
    const nota = p => Math.min(O.length ? Math.min(...O.map(o => Math.hypot(o.x - p.x, o.y - p.y))) : 999, 45 + 1.6 * Math.min(p.x, EW - p.x, p.y, EH - p.y)) * (0.85 + 0.3 * rn(p.i, 'o')) * (noNome(p) ? 0.01 : 1);
    let b = 0; for (let j = 1; j < L.length; j++) if (nota(L[j]) > nota(L[b])) b = j;
    O.push(L.splice(b, 1)[0]);
  }
  if (nome) for (const p of O) if (!noNome(p) && Math.abs(p.x - EW / 2) < 150) p.y = p.y < EH / 2 ? Math.min(p.y, 42) : Math.max(p.y, 206);
  if (grande) { for (const p of O) { p.y = 40 + p.y * 1.15; const d = p.x - EW / 2; if (p.y > 250 && Math.abs(d) < 92) p.x = EW / 2 + (d < 0 ? -92 : 92); /* o avatar fica ali */ } CY = 185; }
  // folhinhas soltas que já estão lá antes da primeira (Gian 29/12, 13h36); as frutas e flores caem por cima delas
  const B = O.slice(0, 8).map((p, j) => ({x: p.x, y: p.y, a: rn(j, 'b') * 6.283, i: j, dx: 0, dy: 0, vx: 0, vy: 0, w: 0, vw: 0, e: 1}));
  for (let j = t - N; j < t; j++) { const p = O[j % EST_N], v = j >= EST_N ? 24 : 0; F.push({x: p.x + (rn(j, 'u') - 0.5) * v, y: p.y + (rn(j, 'v') - 0.5) * v, a: rn(j, 'a') * 6.283, r: (rn(j, 'r') - 0.5) * 2.2, t: (88 + rn(j, 't') * 12) * Z, i: j, dx: 0, dy: 0, vx: 0, vy: 0, w: 0, vw: 0, e: 1}); }
  const T = [...B, ...F], nov = calmo ? 0 : Math.min(novas, N); F.slice(N - nov).forEach((f, j) => { f.e = 0; f.d = 12 + j * Math.min(14, 150 / nov); });
  // folha cuja ponta cai no nome: as de quem está do lado de fora viram para longe, e a que ainda cruza não entra
  const cruza = (p, a, n) => { for (let d = 18; d <= n; d += 8) if (Math.abs(p.x + Math.cos(a) * d - EW / 2) < nw / 2 + 14 && Math.abs(p.y + Math.sin(a) * d - CY) < nt * 0.34 + 14) return true; return false; };
  function gira() {
    const melhor = (f, as, n) => { let b = f.a0 ??= f.a, m = 99; for (let i = 0; i < 16; i++) { const a = f.a0 + i * 0.393, c = as.filter(x => cruza(f, a + x, n)).length; if (c < m) { m = c; b = a; } } f.a = b; };
    for (const f of B) melhor(f, f.i % 2 ? [0, 1.1] : [0], 74 * Z);
    for (const f of F) { f.nao = []; if (noNome(f)) continue; melhor(f, [0, 1.571, 3.142, 4.713], 86 * Z); f.nao = [0, 1, 2, 3].filter(j => cruza(f, f.a + j * 1.571, 86 * Z)); }
  }
  let raf = 0; const tinta = getComputedStyle(document.documentElement).getPropertyValue('--e-tinta').trim() || '#333';
  const poe = (n, x, y, w, r, e) => { const c = estCarimbo(n, k, pinta); if (!c || e <= 0) return; const s = w * e / 124 / k; g.save(); g.translate(x, y); g.rotate(r); g.scale(s, s); g.drawImage(c, -c.width / 2, -c.height / 2); g.restore(); };
  const el = t => t >= 1 ? 1 : t <= 0 ? 0 : 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2); // passa um pouco do tamanho e volta
  function pinta() {
    g.setTransform(k, 0, 0, k, 0, OY * k); g.clearRect(0, -OY, EW, EA);
    for (const f of B) for (let j = 0; j < 1 + f.i % 2; j++) { const a = f.a + j * 1.1; poe(EST_FO[(f.i * 3 + j) % 8], f.x + Math.cos(a) * 26 * Z + f.dx, f.y + Math.sin(a) * 26 * Z + f.dy, 100 * Z, a + f.w, 1); }
    if (nome && some) { g.globalAlpha = some; g.font = letra(nt); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = g.strokeStyle = tinta; g.lineWidth = 0.7; g.fillText(nome, EW / 2, CY + nt * 0.24, NW + 20); g.strokeText(nome, EW / 2, CY + nt * 0.24, NW + 20); g.globalAlpha = 1; }
    for (const f of F) for (let j = 0; j < 4; j++) { if (f.nao && f.nao.includes(j)) continue; const a = f.a + j * 1.571, L = (j % 2 ? 104 : 118) * Z; poe(EST_FO[(f.i + j * 3) % 8], f.x + Math.cos(a) * 34 * Z + f.dx * 0.6, f.y + Math.sin(a) * 34 * Z + f.dy * 0.6, L, a + f.w * 0.7, el(f.e * 1.5)); }
    F.forEach((f, j) => { const c = q[j]; poe(estArq(c), f.x + f.dx, f.y + f.dy, f.t + ('mno'.includes(c) ? 10 : 0), f.r + f.w, el(f.e * 1.5 - 0.5)); });
  }
  const anda = () => {
    raf = 0; if (!cv.isConnected) return; let m = 0;
    for (const f of T) {
      if (f.d > 0) { f.d--; m = 1; continue; } if (f.e < 1) { f.e = Math.min(1, f.e + 0.035); m = 1; }
      f.vx = (f.vx - f.dx * 0.05) * 0.92; f.vy = (f.vy - f.dy * 0.05) * 0.92; f.vw = (f.vw - f.w * 0.05) * 0.93; f.dx += f.vx; f.dy += f.vy; f.w += f.vw;
      m = Math.max(m, Math.abs(f.vx) + Math.abs(f.vy) + Math.abs(f.dx) + Math.abs(f.dy) + 20 * Math.abs(f.w));
    }
    if (m < 0.15) for (const f of T) f.dx = f.dy = f.vx = f.vy = f.w = f.vw = 0;
    pinta(); if (m >= 0.15) raf = requestAnimationFrame(anda);
  };
  const acorda = () => { if (!raf) raf = requestAnimationFrame(anda); };
  if (mexe) {
    let u = null; const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * EW / r.width, (e.clientY - r.top) * EA / r.height - OY]; };
    const sopra = (x, y, f0) => { for (const f of T) { const dx = f.x + f.dx - x, dy = f.y + f.dy - y, d = Math.hypot(dx, dy) || 1, p = Math.max(0, 1 - d / 92) * f0; f.vx += dx / d * p; f.vy += dy / d * p; f.vw += (dx > 0 ? 1 : -1) * p * 0.018; } acorda(); };
    cv.addEventListener('pointerdown', e => { u = pt(e); if (!calmo) sopra(...u, 5); });
    cv.addEventListener('pointermove', e => { if (!u || calmo) return; const v = pt(e), d = Math.hypot(v[0] - u[0], v[1] - u[1]); u = v; sopra(...v, Math.min(2.4, d * 0.22)); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(ev, () => { u = null; });
  }
  if (nome) { mede(); document.fonts?.load(letra(nt), nome).then(() => { mede(); pinta(); }).catch(() => {}); }
  pinta(); return {cv, acorda, F,
    some() { // o nome também some ao chegar no menu
      const r = cv.getBoundingClientRect(), y = r.top + (OY + CY) * r.width / EW, v = Math.round(Math.max(0, Math.min(1, (y - $('.top').offsetHeight - 14) / 60)) * 20) / 20;
      if (v !== some) { some = v; if (!raf) pinta(); }
    }};
}
let estMinha = null;
const meuNome = () => { const z = dzSt(); return S.demo ? 'Você' : nomeOk((z.am || {}).nome || z.nome || nomeOk((acct() || {}).name).split(' ')[0]); };
// põe a minha estampa no alto da aba. O mesmo canvas volta a cada redesenho, senão as frutas nasceriam de novo
function estPoe() {
  const el = $('#cena .est-b'), a = amAberto(); if (!el) return;
  if (a) {
    const ch = a.uid + a.b + a.t + a.nome + getComputedStyle(document.documentElement).getPropertyValue('--e-tinta');
    if (!estMinha || estMinha.chave !== ch) { estMinha = estNova(a.uid, a.b || '', a.t || 0, 0, true, a.nome, true); estMinha.chave = ch; }
    el.append(estMinha.cv); estMinha.acorda();
    el.insertAdjacentHTML('beforeend', `<div class="avt-p">${avAmigo(a, 'gr')}</div>`); return;
  }
  const u = S.demo ? 'demo' : amEu(), q = dzSeq(), n = q.length, ant = S.demo ? n : Math.min(n, +(localStorage.getItem('shape-frutas') ?? 0)), nm = meuNome(), ch = u + q + nm + getComputedStyle(document.documentElement).getPropertyValue('--e-tinta');
  if (!estMinha || estMinha.chave !== ch) { estMinha = estNova(u, q, n, n - ant, true, nm, true); estMinha.chave = ch; }
  if (!S.demo) localStorage.setItem('shape-frutas', n);
  el.append(estMinha.cv); estMinha.acorda();
  el.insertAdjacentHTML('beforeend', `<button class="avt-p" data-action="pf-av" aria-label="Mudar o avatar">${avatar(meuAv(), 'gr')}</button>`);
  if (!nm) el.insertAdjacentHTML('beforeend', '<button class="btn soft est-q" data-action="pf-nome">Colocar o meu nome</button>');
}
const estHtml = () => `<div class="est-c"><div class="capa est-b"></div><div class="est-t"></div></div>`;

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/* Barra de progresso com o número dentro e o prêmio (ou o visto) no fim. k = chave: quando o valor muda, a barra enche de onde
   estava. o = {de: de onde parte, fim: html do prêmio, meu: parte que é minha (dupla), q: como escrever o número, cls, nome} */
const pgAnt = {};
function prog(k, v, m, o = {}) {
  const pc = x => Math.max(0, Math.min(100, x / m * 100)), q = o.q || String, a = pc(v), de = o.de != null ? pc(o.de) : pgAnt[k] ?? 0, tx = `<b>${q(v)}</b> / ${q(m)}`; pgAnt[k] = a;
  return `<div class="pg ${o.cls || ''} ${o.fim ? 'pr' : ''} ${v >= m ? 'ok' : ''}" role="img" aria-label="${q(v)} de ${q(m)}${o.nome ? ', vale ' + o.nome : ''}"><div class="pg-t"><span class="pg-x">${tx}</span><span class="pg-c ${de !== a ? 'vai' : ''}" style="--a:${(100 - a).toFixed(1)}%;--de:${(100 - de).toFixed(1)}%"><i style="width:${a.toFixed(1)}%"></i>${o.meu != null ? `<i class="meu" style="width:${pc(Math.min(o.meu, v)).toFixed(1)}%"></i>` : ''}<span class="pg-x">${tx}</span></span></div>${o.fim ? `<span class="pg-f">${o.fim}</span>` : ''}</div>`;
}
const dzBar = (v, m, o = {}) => prog(o.k || '', v, m, o.k ? o : {de: v, ...o});
const pgMoeda = n => `<span class="pg-m">${pqI}<b>${n}</b></span>`; // moedas no fim da barra
const pgVisto = ok => `<span class="td-c">${ok ? '✓' : ''}</span>`;
const dzRow = (t, v, m, o = {}) => `<div class="dz-r ${v >= m ? 'ok' : ''}"><div class="dz-m"><b>${t}</b>${prog(o.k || t, v, m, {fim: pgVisto(v >= m), ...o})}${o.sub ? `<div class="small muted">${o.sub}</div>` : ''}</div></div>`;
/* ---------- Perfil (Gian 02/01/2027, com o perfil do Duolingo de referência) ----------
   Quem a pessoa é no app: estampa, números, amigos, coleção de frutas e flores e conquistas. Os desafios ficam na seção ao lado.
   Os números só somam: nada de conquista por peso ou por comer menos. Os dias seguidos têm lugar próprio, o embalo (Gian 02/01). */
// Conquistas com nome próprio e níveis (Gian 02/01/2027, 11h03: "níveis" e "não usa os mesmos nomes do duolingo").
// n = nome, s = o que conta, L = quanto pede cada nível. Cada nível põe mais uma folha em volta da medalha.
const CQ = [
  {k: 'dias', n: 'Prato do dia', s: 'dias registrados', a: () => faImg('prato'), L: [3, 7, 14, 30, 60, 100, 150, 200, 300, 365]},
  {k: 'desaf', n: 'Topa tudo', s: 'desafios cumpridos', a: () => arteImg('f-carambola'), L: [5, 10, 25, 50, 100, 150, 250, 350, 500, 750]},
  {k: 'veg', n: 'Feira livre', s: 'frutas e verduras diferentes', on: () => mod('diet'), a: () => faImg('brocolis'), L: [5, 10, 15, 20, 25, 30, 35, 40, 50, 60]},
  {k: 'agua', n: 'Filtro de barro', s: 'dias com a água na meta', on: () => mod('water'), a: () => faImg('agua'), L: [3, 7, 14, 30, 60, 100, 150, 200, 300, 365]},
  {k: 'rec', n: 'Caderno de receitas', s: 'receitas provadas', on: () => mod('diet'), a: () => faImg('panqueca'), L: [1, 3, 5, 8, 12, 16, 20, 25, 30, 40]},
  {k: 'dupla', n: 'Arroz e feijão', s: 'desafios em dupla', a: () => faImg('feijao'), L: [1, 3, 5, 10, 15, 20, 30, 40, 50, 60]},
  {k: 'mov', n: 'Sebo nas canelas', s: 'dias em movimento', on: () => mod('gym') || mod('cardio'), a: () => arteImg('f-banana'), L: [3, 7, 14, 30, 50, 75, 100, 150, 200, 300]},
];
/* ---------- moedas de pão de queijo (Gian 02/01/2027) ----------
   Poucas, "sem exagero": vêm dos 3 desafios do dia, da dupla, de nível novo de medalha e da meta do mês. Nunca de comer menos nem de peso.
   No Light abrem por um tempo o que é do premium; os desenhos especiais e os efeitos do avatar são para todos.
   As telas explicam sem tabela de valores (Gian 02/01, 14h54); o preço aparece só no que se compra. Não se compram com dinheiro.
   S.dz.pq = {ini: dia em que começou, nv: {medalha: nível que já tinha}, g: {motivo: ganho}, s: {'uso:o quê:hora': gasto}}.
   Ganhos e gastos são listas, não um saldo: dois aparelhos da mesma conta juntam as duas sem perder nem repetir. */
const PQ_DIA = 50, PQ_NIVEL = 50, PQ_DUPLA = 100, PQ_MES = 200; // Gian 02/01, 14h38: "na casa do 50-200"; os custos subiram junto
// dias: por quanto tempo fica aberto (0 = para sempre)
const PQ_USO = {
  card: {q: 500, dias: 0},
  outras: {q: 250, dias: 7, p: x => `Ver outras variações${(m => m ? ' de ' + m.name.toLowerCase() : '')(S.settings.meals.find(m => m.id === x))} por 7 dias`, ok: 'Outras variações liberadas por 7 dias'},
  troca: {q: 250, dias: 7, p: x => `Ver todas as trocas${food(x) ? ' de ' + food(x).n.split(',')[0].toLowerCase() : ''} por 7 dias`, ok: 'Trocas liberadas por 7 dias'},
  dia: {q: 250, dias: 0, p: x => `Abrir ${shortDate(x)} para editar`, ok: 'Dia aberto para editar'},
  lista: {q: 750, dias: 7, p: () => 'Fazer listas de até 7 dias, por uma semana', ok: 'Lista da semana liberada'},
  av: {q: 500, dias: 0},
  ef: {dias: 0}, // cada efeito tem o seu preço, em AV_EF
  emb: {q: 500, dias: 0}, // recuperar o embalo que parou
  prot: {q: 250, dias: 0}, // protetor de embalo
};
const pqI = '<img class="pq-i" src="arte/moeda.webp" alt="" aria-hidden="true" draggable="false">';
const pqG = n => n ? `<div class="pq-g">${pqI}<b>Você ganhou ${pqN(n)}</b></div>` : '';
const pqQ = n => n.toLocaleString('pt-BR'), pqN = n => `${pqQ(n)} ${n === 1 ? 'moeda' : 'moedas'}`;
const pqSt = () => (S.dz || {}).pq || {g: {}, s: {}};
const pqSaldo = () => { const {g = {}, s = {}} = pqSt(), t = o => Object.values(o).reduce((a, b) => a + b, 0); return Math.max(0, t(g) - t(s)); };
// k: o uso; x: o dia, o alimento ou o avatar
const pqTem = (k, x = '') => Object.entries(pqSt().s || {}).some(([i, n]) => { if (!n) return false; const [a, b, h] = i.split('|'), d = PQ_USO[k].dias; return a === k && (!x || b === String(x)) && (!d || now() - h < d * 864e5); });
// desconta e devolve se deu; o que foi usado fica na lista
function pqGasta(n, k, x = '') {
  if (S.demo || pqSaldo() < n) return false;
  const q = dzSt().pq; (q.s ||= {})[`${k}|${x}|${now()}`] = n; dzSave(); return true;
}
// devolve o último gasto (o "Desfazer" do cardápio): fica na lista valendo 0, para o outro aparelho não trazer de volta
const pqVolta = () => { const s = dzSt().pq.s, i = Object.keys(s).pop(); return () => { const q = pqSt().s; if (q && i in q) { q[i] = 0; dzSt().u = now(); } }; };
function pqJunta(a, b) {
  if (!a || !b) return a || b;
  const s = {...b.s}; for (const [i, n] of Object.entries(a.s || {})) s[i] = i in s ? Math.min(s[i], n) : n;
  const v = a.ini <= b.ini ? a : b; return {ini: v.ini, nv: v.nv, g: {...b.g, ...a.g}, s};
}
// confere o que rendeu moeda desde que elas existem; cada motivo paga uma vez só. Devolve quantas entraram agora
function pqTick(t) {
  const z = dzSt(), L = cqL();
  const q = z.pq ||= {ini: t, nv: Object.fromEntries(L.map(c => [c.k, c.g])), g: {}, s: {}};
  let n = 0; const ganha = (id, v) => { if (q.g[id] == null) { q.g[id] = v; n += v; } };
  const conta = d => Object.entries(z.f).filter(([id, x]) => x === d && !id.startsWith('c:')).length;
  const hoje = Math.min(3, dzPassosHoje(t).l.length + z.cur.filter(c => c.f === t).length), ontem = addDays(t, -1);
  if (hoje && conta(t) >= hoje) ganha('d:' + t, PQ_DIA);
  if (ontem >= q.ini && conta(ontem) >= 3) ganha('d:' + ontem, PQ_DIA);
  for (const ym of [prevMonth(t.slice(0, 7)), t.slice(0, 7)]) if (ym >= q.ini.slice(0, 7) && dzBateu(ym)) ganha('m:' + ym, PQ_MES);
  for (const [id, d] of Object.entries(z.f)) if (id.startsWith('c:') && d >= q.ini) ganha(id, PQ_DUPLA);
  for (const c of L) { q.nv[c.k] ??= 0; for (let i = q.nv[c.k] + 1; i <= c.g; i++) ganha(`n:${c.k}:${i}`, PQ_NIVEL); }
  if (emOn()) emSem = emPaga(ganha, q.g);
  return n;
}
// o que a pessoa tocou pode sair por moedas: aparece no alto da folha do premium
function pqOferta(k, x) {
  const u = {dias: 'dia', cardapio: 'outras'}[k] || k, U = PQ_USO[u]; if (S.demo || !U || !U.p || (u !== 'lista' && !x) || pqTem(u, x)) return '';
  return `<div class="pq-o"><h2>Usar moedas</h2><div>${esc(U.p(x))}</div>${pqBt(u, x)}</div>`;
}
const pqPreco = (k, x) => k === 'ef' ? AV_EF[x].q : PQ_USO[k].q;
function pqBt(k, x, act = `data-action="pq-usa" data-k="${k}" data-x="${esc(x)}"`) {
  const q = pqPreco(k, x), tem = pqSaldo();
  return `<button class="btn primary wide pq-c" ${act} ${tem < q ? 'disabled' : ''}>${pqI}Usar ${pqN(q)}</button>
    <div class="small muted pq-s">${tem < q ? 'Você ainda não tem moedas suficientes' : `Você tem ${pqN(tem)}`}</div>`;
}
function pqUsa(k, x) {
  const U = PQ_USO[k], foi = k === 'emb' ? emCalc().foi : null; if (!U || k === 'emb' && (!foi || foi.f !== x) || k === 'prot' && emProt() >= EM_PROT || !['emb', 'prot'].includes(k) && pqTem(k, x) || !pqGasta(pqPreco(k, x), k, x)) return;
  compMemo = {};
  if (k === 'emb') { emVolta(x, todayISO()); dzSave(); closeSheet(true); fsPoe({em: emCalc().n, volta: 1}); render(); festaSoon(); return; }
  if (k === 'prot') { const v = pqVolta(); render(); emSheet(); toast('Protetor guardado', () => { v(); dzSave(); if (!$('#sheet').hidden) emSheet(); render(); }); return; }
  if (k === 'av' || k === 'ef') { const v = {...meuAv(), ...(k === 'av' ? {f: x} : {e: x})}; avGuarda(v); render(); avSheet(pqVolY); return; }
  closeSheet(true); render(); toast(U.ok);
}
// experimentar antes de comprar: o desenho com o efeito ligado, ou o efeito no desenho de agora
let pqVolY = 0;
function pqVe(k, x) {
  const v = {...meuAv(), ...(k === 'av' ? {f: x} : {e: x})}; if (!avOk(v)) return;
  pqVolY = $('#sheet').scrollTop;
  openSheet(`<h2>${k === 'av' ? avNome(x) : AV_EF[x].n}</h2><div class="avt-v">${avatar(v, 'gr')}</div>${pqBt(k, x)}<button class="btn wide" style="margin:12px 0 0" data-action="pf-av" data-y="1">Voltar</button>`);
  $('#sheet').scrollTop = 0;
}
function pqSheet() {
  openSheet(`<div class="pq-t">${pqI}<b>${pqQ(pqSaldo())}</b><span>${pqSaldo() === 1 ? 'moeda' : 'moedas'} de pão de queijo</span></div>
    <h3>Como ganhar</h3><p>Cumpra os desafios do dia e do mês, faça duplas com amigos${emOn() ? ', suba o nível das suas medalhas e mantenha o embalo' : ' e suba o nível das suas medalhas'}.</p>
    <h3>Onde usar</h3><p>${premium() ? 'Em desenhos especiais e efeitos para o seu avatar' : 'Em desenhos especiais e efeitos para o seu avatar, ou para ir além do Light: mais variações, trocas, dias e listas de compras'}${emOn() ? '. Também protegem e recuperam o seu embalo' : ''}.</p>
    <button class="btn primary wide" data-action="pf-av">Ver avatares</button>${emOn() ? '<button class="btn soft wide" style="margin:10px 0 0" data-action="em-abre">Ver o meu embalo</button>' : ''}<button class="btn wide" style="margin:10px 0 0" data-action="close-sheet">Fechar</button>`);
}
/* ---------- embalo: dias seguidos (Gian 02/01/2027) ----------
   Conta o dia em que a pessoa registrou qualquer coisa: refeição, água ou treino. Nunca por comer menos nem por peso.
   Um dia vazio não quebra; dois seguidos, sim. O que segura ou traz de volta: registrar ontem ainda hoje, pausa de viagem,
   moedas, ou um desafio difícil de 4 dias. Protetor (Gian, 14h54: "comprar bloqueadores"): comprado antes, se gasta sozinho no dia que pararia o embalo; guarda até 2.
   O desenho é uma rede, com o avatar da pessoa dentro.
   S.dz.em = {d: {dia que conta: 1}, r: {início: fim} dias cobertos por um resgate, p: {início: fim} pausas,
   u: {dia que um protetor segurou: 1}, v: {último dia de um embalo que parou: dia em que a pessoa soube}, x: {aviso dispensado}, ds: {k, a, i, f, m, u} desafio de resgate, pg}. */
const EM_JANELA = 7, EM_MIN = 3, PQ_EMB = 50; // dias para recuperar; tamanho que vale recuperar; moedas a cada 7 dias
const emOn = () => !S.demo && exp('emb');
const emSt = () => { const e = dzSt().em ||= {}; for (const k of ['d', 'r', 'p', 'u', 'v', 'x']) e[k] ||= {}; return e; };
const emReg = d => dzMeals(d) > 0 || getDay(d).water > 0 || movMeu(d);
const emDias = n => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const EM_PROT = 2;
const emProt = () => Math.max(0, Object.entries(pqSt().s || {}).filter(([i, n]) => n && i.startsWith('prot|')).length - Object.keys(emSt().u).length);
const emCob = (e, d) => !!e.u[d] || [e.p, e.r].some(o => Object.entries(o).some(([a, b]) => a <= d && d <= b));
function emVazios(e, a, b) { let n = 0; for (let d = addDays(a, 1); d < b && n < 2; d = addDays(d, 1)) if (!emCob(e, d)) n++; return n; }
// os embalos, do mais antigo ao de agora: i e f = primeiro e último dia, n = quantos dias com registro
function emCalc(t = todayISO()) {
  const e = emSt(), L = [];
  for (const d of Object.keys(e.d).filter(d => d <= t).sort()) { const u = L[L.length - 1]; if (u && emVazios(e, u.f, d) < 2) { u.f = d; u.n++; } else L.push({i: d, f: d, n: 1}); }
  const u = L[L.length - 1], vivo = u && emVazios(e, u.f, t) < 2 ? u : null, hoje = !!e.d[t];
  // o que dá para recuperar: o maior que parou e que a pessoa soube há menos de 7 dias (o desafio em andamento segura o dele)
  const ds = e.ds && e.ds.k ? e.ds : null, ok = s => s !== vivo && s.n >= EM_MIN && (ds ? s.f === ds.a : e.v[s.f] && daysBetween(e.v[s.f], t) < EM_JANELA);
  const foi = L.filter(ok).sort((a, b) => b.n - a.n)[0] || null;
  return {L, vivo, n: vivo ? vivo.n : 0, hoje, foi, ds: foi && ds, ate: foi && e.v[foi.f] ? addDays(e.v[foi.f], EM_JANELA - 1) : '', ontem: !vivo && !!u && !ds && emVazios(e, u.f, addDays(t, -1)) < 2, risco: !!vivo && !hoje && emVazios(e, vivo.f, t) === 1, rec: Math.max(0, ...L.map(s => s.n))};
}
// os desafios difíceis: 4 dias de prazo, e um pode falhar. Nenhum passa da meta da pessoa
const EM_DS = {
  veg: {on: () => mod('diet'), m: 12, v: ds => dzVeg(ds).size, t: 'Coma 12 frutas, verduras ou legumes diferentes em 4 dias', a: () => faImg('brocolis')},
  agua: {on: () => mod('water'), m: 3, v: ds => ds.filter(d => getDay(d).water >= wMeta()).length, t: 'Bata a meta de água em 3 de 4 dias', a: () => faImg('agua')},
  prot: {on: dzProtOn, m: 3, v: ds => ds.filter(d => dayTotal(getDay(d)).p >= dayGoal(d).p * .9).length, t: 'Chegue à meta de proteína em 3 de 4 dias', a: () => faImg('ovo')},
  ref: {on: () => mod('diet') && S.settings.meals.length > 2, m: 3, v: ds => ds.filter(d => dzMeals(d) >= S.settings.meals.length).length, t: 'Registre todas as refeições em 3 de 4 dias', a: () => faImg('prato')},
};
const emVal = x => Math.min(x.m, EM_DS[x.k].v(dzDays(x.i, x.f)));
const emVolta = (a, t) => { const e = emSt(); e.r[addDays(a, 1)] = t; delete e.x[a]; if (e.ds) e.ds = {u: now()}; };
// confere os dias; devolve {ch: mudou, volta: dias do embalo que o desafio trouxe de volta}
function emTick(t) {
  const novo = !dzSt().em, e = emSt(), h = JSON.stringify(e), on = addDays(t, -1); let volta = 0;
  for (const d of Object.keys(S.days)) {
    if (d > t) continue; const r = emReg(d);
    if (d >= on) r ? e.d[d] = 1 : delete e.d[d];
    // dia antigo só conta se foi registrado até o dia seguinte; antes de o embalo existir, todos contam
    else if (r && !e.d[d] && (novo || S.days[d].u && iso(new Date(S.days[d].u)) <= addDays(d, 1))) e.d[d] = 1;
  }
  if (e.ds && e.ds.k) {
    if (EM_DS[e.ds.k] && emVal(e.ds) >= e.ds.m) { emVolta(e.ds.a, t); volta = emCalc(t).n; }
    // não deu: ainda sobram 2 dias para usar moedas ou tentar outro
    else if (t > addDays(e.ds.f, 1)) { const m = addDays(t, 2 - EM_JANELA); if (!(e.v[e.ds.a] > m)) e.v[e.ds.a] = m; e.ds = {u: now()}; }
  }
  // protetor: cobre os dias vazios além do primeiro, se houver o bastante e se a pessoa ainda não soube que o embalo parou
  if (!novo) {
    const {L, vivo} = emCalc(t), s = L[L.length - (vivo ? 2 : 1)], ate = vivo ? vivo.i : t, vz = [];
    if (s && e.v[s.f] == null) for (let d = addDays(s.f, 1); d < ate && vz.length < EM_PROT + 2; d = addDays(d, 1)) if (!emCob(e, d)) vz.push(d);
    if (vz.length > 1 && vz.length - 1 <= emProt()) for (const d of vz.slice(1)) e.u[d] = 1;
  }
  const {L, vivo} = emCalc(t); for (const s of L) if (s !== vivo && e.v[s.f] == null) e.v[s.f] = novo && vivo ? '0' : t;
  return {ch: JSON.stringify(e) !== h, volta};
}
function emJunta(a, b) {
  if (!a || !b) return a || b;
  const une = (k, f) => { const o = {...b[k]}; for (const [i, x] of Object.entries(a[k] || {})) o[i] = i in o ? f(o[i], x) : x; return o; }, max = (x, y) => x > y ? x : y, min = (x, y) => x < y ? x : y;
  return {d: une('d', max), r: une('r', max), p: une('p', max), u: une('u', max), v: une('v', min), x: une('x', max), ds: [a.ds, b.ds].filter(Boolean).sort((x, y) => (y.u || 0) - (x.u || 0))[0] || null, pg: a.pg || b.pg ? 1 : 0};
}
// a cada 7 dias rende moedas; o que já existia quando o embalo chegou entra valendo 0. Devolve as semanas completas agora
function emPaga(ganha, g) {
  const e = emSt(), {vivo} = emCalc(), k = vivo ? Math.floor(vivo.n / 7) : 0; let s = 0;
  for (let i = 1; i <= k; i++) { const id = `e:${vivo.i}:${i}`; if (g[id] != null) continue; if (e.pg) { ganha(id, PQ_EMB); s = i; } else g[id] = 0; }
  e.pg = 1; return s;
}
const emI = '<img class="em-i" src="arte/rede.webp" alt="" aria-hidden="true" draggable="false">';
const emRede = (gr = '') => `<div class="em-r ${gr}" aria-hidden="true"><span>${avArte(meuAv().f)}</span><img src="arte/rede.webp" alt="" draggable="false"></div>`;
// a última semana: dia com registro, dia que passou sem quebrar (traço), pausa ou resgate (bolinha), e hoje
function emSemana(c) {
  const e = emSt(), t = todayISO();
  return `<div class="em-s">${Array.from({length: 7}, (_, i) => { const d = addDays(t, i - 6), r = !!e.d[d], den = c.vivo && d >= c.vivo.i, k = r ? 'ok' : d === t ? 'hj' : emCob(e, d) ? 'pa' : den ? 'fo' : '';
    return `<span class="${k}${r && den ? ' den' : ''}"><small>${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'][parseISO(d).getDay()]}</small><i role="img" aria-label="${shortDate(d)}: ${r ? 'com registro' : k === 'hj' ? 'hoje, ainda sem registro' : k === 'pa' ? 'pausa' : 'sem registro'}">${r ? '✓' : k === 'fo' ? '−' : ''}</i></span>`; }).join('')}</div>`;
}
const emPremio = n => { const v = n % 7, f = 7 - v; return `${dzBar(v, 7, {k: 'em', fim: pgMoeda(PQ_EMB), cls: 'gr', nome: pqN(PQ_EMB)})}<div class="small muted em-c">${f === 1 ? 'Falta 1 dia' : `Faltam ${f} dias`} para ganhar moedas</div>`; };
// a bolsinha ao lado do nome, em Hoje
let emVisto = -1;
const emProtHtml = () => { const n = emProt(); return `<h3>Protetores</h3><div class="em-g"><div class="em-gi" role="img" aria-label="${n} de ${EM_PROT} guardados">${Array.from({length: EM_PROT}, (_, i) => `<span class="${i < n ? 'on' : ''}">${emI}</span>`).join('')}</div><div class="small">Cada um segura o embalo por mais um dia sem registro. Ele se gasta sozinho.</div></div>${n >= EM_PROT ? `<div class="small muted">Você já tem ${EM_PROT}, o máximo.</div>` : pqBt('prot', '')}`; };
function emChip() {
  if (!emOn()) return ''; const c = emCalc(); if (!c.n && !c.foi) return '';
  const pula = c.hoje && emVisto >= 0 && c.n > emVisto; emVisto = c.n;
  return `<button class="em-b${pula ? ' pula' : ''}${c.hoje ? '' : ' off'}" data-action="em-abre" aria-label="${c.n ? emDias(c.n) + ' no embalo' : 'Recuperar o embalo'}">${emI}<b>${c.n ? emDias(c.n) : 'Recuperar'}</b></button>`;
}
const emDsRow = x => dzRow(`${EM_DS[x.k].t}`, emVal(x), x.m, {sub: `até ${shortDate(x.f)}`});
// em Hoje: o embalo parou, ou o desafio para trazê-lo de volta
function emCard() {
  if (!emOn()) return ''; const c = emCalc(); if (!c.foi) return '';
  if (c.ds) return `<section class="card em-k"><h2>Recuperando ${emDias(c.foi.n)}</h2>${emDsRow(c.ds)}</section>`;
  return emSt().x[c.foi.f] ? '' : `<section class="card em-k"><div class="em-kt">${emI}<div><h2>Seu embalo de ${emDias(c.foi.n)} parou</h2><div class="small">Dá para recuperar até ${shortDate(c.ate)}.</div></div></div>
    <div class="row"><button class="btn soft" data-action="em-nao" data-d="${c.foi.f}">Agora não</button><div class="spacer"></div><button class="btn primary" data-action="em-abre">Recuperar</button></div></section>`;
}
const emPausou = t => Object.entries(emSt().p).find(([a]) => daysBetween(a, t) < 30);
function emSheet() {
  const t = todayISO(), c = emCalc(), f = c.foi, pa = emPausou(t), agora = pa && pa[1] >= t;
  const rec = !f ? '' : c.ds ? `<h3>Para recuperar ${emDias(f.n)}</h3>${emDsRow(c.ds)}<div class="em-ou">ou</div>${pqBt('emb', f.f)}`
    : `<h3>${c.n ? `Recuperar ${emDias(f.n)}` : 'Recuperar'} até ${shortDate(c.ate)}</h3>${c.ontem ? `<button class="btn soft wide" style="margin:0 0 10px" data-action="goto-day" data-d="${addDays(t, -1)}">Esqueci de registrar ontem</button>` : ''}${pqBt('emb', f.f)}
      <div class="em-ou">ou cumpra um desafio</div><div class="em-d">${Object.entries(EM_DS).filter(([, x]) => x.on()).map(([k, x]) => `<button data-action="em-ds" data-k="${k}" data-d="${f.f}">${x.a()}<span><b>${x.t}</b></span><i class="seta cd-s"></i></button>`).join('')}</div>`;
  const perdeu = f && !c.n;
  openSheet(`<div class="em-t${perdeu ? ' off' : ''}">${emRede('gr')}<b>${perdeu ? f.n : c.n}</b><span>${perdeu ? 'dias esperando você' : `${c.n === 1 ? 'dia' : 'dias'} no embalo`}</span>${!perdeu && c.rec > c.n ? `<small class="muted">Seu maior: ${emDias(c.rec)}</small>` : ''}</div>
    ${emSemana(c)}${c.n ? emPremio(c.n) : ''}${rec}
    ${c.n ? emProtHtml() : ''}
    ${!c.n ? '' : `<h3>Vai viajar?</h3>${agora ? `<div class="small">Embalo pausado até ${shortDate(pa[1])}. Se registrar algo, o dia conta.</div>` : pa ? `<div class="small muted">A próxima pausa abre em ${shortDate(addDays(pa[0], 30))}.</div>` : `<div class="small" style="margin-bottom:10px">Pause o embalo a partir de hoje, uma vez por mês.</div><div class="em-v">${[3, 5, 7].map(n => `<button class="btn soft" data-action="em-pausa" data-n="${n}">${n} dias</button>`).join('')}</div>`}`}
    <h3>Como funciona</h3><ul class="em-l"><li>Conta o dia em que você registra uma refeição, a água ou um treino.</li><li>Um dia sem registro não para o embalo. Dois seguidos, sim.</li></ul>
    <button class="btn wide" data-action="close-sheet">Fechar</button>`);
}
function emAct(a, el) {
  const e = emSt(), t = todayISO(), d = el.dataset.d;
  if (a === 'em-abre') return emSheet();
  if (a === 'em-nao') { e.x[d] = 1; dzSave(); render(); return; }
  if (a === 'em-pausa') {
    if (emPausou(t)) return; const f = addDays(t, +el.dataset.n - 1); e.p[t] = f; dzSave(); closeSheet(true); render();
    toast(`Embalo pausado até ${shortDate(f)}`, () => { delete emSt().p[t]; dzSave(); render(); }); return;
  }
  if (a === 'em-ds') {
    const k = el.dataset.k, c = emCalc(); if (!EM_DS[k] || !c.foi || c.foi.f !== d || c.ds) return;
    e.ds = {k, a: d, i: t, f: addDays(t, 3), m: EM_DS[k].m, u: now()}; dzSave(); closeSheet(true); render(); toast(`Desafio aceito, até ${shortDate(e.ds.f)}`);
  }
}
let pfMemo = {};
function pfNum() {
  const k = todayISO() + '|' + saveN + '|' + !!S.demo; if (pfMemo.k === k) return pfMemo.v;
  const z = dzSt(), ds = Object.keys(S.days).filter(d => d <= todayISO()).sort(), reg = ds.filter(d => dzMeals(d) > 0 || getDay(d).water > 0 || dzMoved(d)), rec = new Set();
  for (const d of ds) for (const e of Object.values(getDay(d).meals || {}).flat()) { const f = e && food(e.f); if (f && f.ing) rec.add(unId(f)); }
  const ms = new Set([...Object.keys(z.mes), ...Object.values(z.f).filter(Boolean).map(d => d.slice(0, 7))]);
  const v = {desde: reg[0] || z.ini || todayISO(), dias: reg.length, desaf: [...ms].reduce((a, m) => a + dzNoMes(m), 0), veg: dzVeg(ds).size, rec: rec.size,
    agua: ds.filter(d => (getDay(d).water || 0) >= wMeta() * 0.9).length, dupla: Object.keys(z.f).filter(x => x.startsWith('c:')).length, mov: ds.filter(dzMoved).length};
  pfMemo = {k, v}; return v;
}
// degrau ganho e o próximo
// N: os números de um amigo; sem ele, os meus
const cqL = N => { const on = N ? c => c.k in N : c => !c.on || c.on(); N ||= pfNum(); return CQ.filter(on).map(c => { const v = N[c.k], g = c.L.filter(x => v >= x), p = c.L[g.length]; return {...c, v, g: g.length, tem: g[g.length - 1], p: p ?? null}; }); };
// a medalha: as folhas abrem em volta, uma por nível; no último, o fundo fica dourado
const cqMed = c => `<span class="cq-i${c.p ? '' : ' fim'}">${Array.from({length: c.g}, (_, i) => `<img class="cq-f" src="arte/${EST_FO[i * 3 % 8]}.webp" alt="" style="--a:${i * 36 - 90}deg">`).join('')}<span class="cq-a">${c.a()}</span><b class="cq-n">${(c.tem || c.p).toLocaleString('pt-BR')}</b></span>`;
const cqNiv = c => c.g ? `Nível ${c.g} de ${c.L.length}` : 'Ainda sem nível';
const cqHtml = c => `<div class="cq ${c.g ? '' : 'nao'}">${cqMed(c)}<b>${c.n}</b><span class="small muted">${c.g ? 'Nível ' + c.g : 'Sem nível'}</span></div>`;
function cqSheet(a) {
  openSheet(`<h2>Conquistas${a ? ` de ${esc(a.nome)}` : ''}</h2><div class="cq-g">${cqL(a && a.v).map(c => `<div class="cq ${c.g ? '' : 'nao'}">${cqMed(c)}<b>${c.n}</b><span class="cq-s">${c.s}</span>${c.p ? prog('cq' + (a ? a.uid : '') + c.k, c.v, c.p) : `<span class="cq-v"><b>${c.v.toLocaleString('pt-BR')}</b></span>`}<span class="small muted">${cqNiv(c)}</span></div>`).join('')}</div>`);
}
// Avatar (Gian 02/01/2027, 8h42): em vez de personagem, a pessoa escolhe um desenho e a cor do fundo. Fica na beirada da estampa,
// no alto de Hoje e na lista dos amigos. Quem não escolheu tem um sorteado pela conta, igual em todo aparelho
const AVC = [['#F6C445', 'Amarelo'], ['#F08A4B', 'Laranja'], ['#E5604D', 'Vermelho'], ['#F2A7B5', 'Rosa'], ['#B79AD6', 'Lilás'], ['#8FC1E3', 'Azul'], ['#9CCB6B', 'Verde'], ['#FBF3DF', 'Creme']];
const AV_COM = {paodequeijo: 'Pão de queijo', cafe: 'Café', cuscuz: 'Cuscuz', tapioca: 'Tapioca', brigadeiro: 'Brigadeiro', acai: 'Açaí', cocoverde: 'Coco verde', feijao: 'Feijão', milho: 'Milho', ovo: 'Ovo', abacate: 'Abacate', melancia: 'Melancia', brocolis: 'Brócolis', cenoura: 'Cenoura', berinjela: 'Berinjela', pudim: 'Pudim', pamonha: 'Pamonha', acaraje: 'Acarajé', sushi: 'Sushi', pizza: 'Pizza'};
// especiais: só com moedas, e ficam para sempre, com ou sem assinatura (Gian 02/01, 14h54: "que não estão disponíveis para todos"; às 14h57, verduras e legumes no lugar das flores)
const AV_ESP = {guarana: 'Guaraná', cupuacu: 'Cupuaçu', 'f-jabuticaba': 'Jabuticaba', jaca: 'Jaca', cereja: 'Cereja', framboesa: 'Framboesa', kiwi: 'Kiwi', figo: 'Figo', roma: 'Romã', lichia: 'Lichia',
  beterraba: 'Beterraba', rabanete: 'Rabanete', pimentao: 'Pimentão', abobora: 'Abóbora', cogumelo: 'Cogumelo', tomate: 'Tomate', quiabo: 'Quiabo', aspargo: 'Aspargo', couveflor: 'Couve-flor', pepino: 'Pepino',
  'd-quindim': 'Quindim', 'd-picole': 'Picolé', 'd-rosquinha': 'Rosquinha', pacoca: 'Paçoca', cocada: 'Cocada', sorvete: 'Sorvete', bolo: 'Bolo', chocolate: 'Chocolate', doce: 'Bolinho', biscoito: 'Biscoito'};
const AVE = [['Frutas especiais', Object.keys(AV_ESP).slice(0, 10)], ['Verduras e legumes especiais', Object.keys(AV_ESP).slice(10, 20)], ['Doces especiais', Object.keys(AV_ESP).slice(20)]];
// efeitos: valem em qualquer desenho, um por vez, liga e desliga. "Esses efeitos são caros." A ordem é o número que vai para os amigos: novo entra no fim
const AV_EF = {choc: {n: 'Chocolate', q: 2000}, sol: {n: 'Raios de sol', q: 2000}, folha: {n: 'Chuva de folhas', q: 3000}, brilho: {n: 'Brilho', q: 3000}, arco: {n: 'Arco-íris', q: 4000}, ouro: {n: 'Dourado', q: 5000}}, AV_EK = Object.keys(AV_EF);
const AVG = [['Frutas', DZ_FRUTAS.slice(0, 15)], ['Flores', DZ_FRUTAS.slice(15)], ['Comidas', Object.keys(AV_COM)]];
const avOk = v => !!v && (DZ_FRUTAS.includes(v.f) || Object.hasOwn(AV_ESP, v.f) || Object.hasOwn(AV_COM, v.f)) && !!AVC[v.c] && (!v.e || Object.hasOwn(AV_EF, v.e));
const avDe = (uid, v) => avOk(v) ? v : {f: DZ_FRUTAS[Math.floor(dzRnd(uid + '|av') * 15)], c: Math.floor(dzRnd(uid + '|cor') * AVC.length)};
// "desenho:cor" para os amigos; com efeito, "x2-desenho:cor" (cabe na regra que já existe no Firestore)
const avTxt = v => (v.e ? `x${AV_EK.indexOf(v.e)}-` : '') + v.f + ':' + v.c, avLe = t => { const [f, c] = String(t || '').split(':'), m = f.match(/^x(\d)-(.+)/); return {f: m ? m[2] : f, c: +c, e: m ? AV_EK[+m[1]] || '' : ''}; };
const meuAv = () => avDe(S.demo ? 'demo' : amEu(), dzSt().av);
const avArte = f => /^[fld]-/.test(f) ? arteImg(f) : faImg(f), avNome = f => AV_COM[f] || AV_ESP[f] || DZ_NOMES[DZ_FRUTAS.indexOf(f)];
/* Dourado: repinta o desenho com uma escala de ouro, do mais escuro ao mais claro dele, para a fruta escura também virar ouro.
   Pinta uma vez por desenho e troca na tela quando fica pronto; até lá, ou se o aparelho não deixar ler a imagem, vale o filtro do CSS */
const OURO = {}, OURO_R = [[112, 62, 8], [186, 114, 18], [232, 164, 38], [251, 206, 74], [255, 234, 140]];
function ouroArte(f) {
  if (OURO[f] && OURO[f] !== 1) return `<img class="au" src="${OURO[f]}" alt="" aria-hidden="true" draggable="false">`;
  if (!OURO[f]) { OURO[f] = 1; ouroPinta(f); }
  return `<span class="ou" data-ou="${f}">${avArte(f)}</span>`;
}
async function ouroPinta(f) {
  try {
    const arq = /^[fld]-/.test(f), i = new Image(); i.src = `arte/${arq ? f : 'comidas'}.webp`; await i.decode();
    const k = FA_L.indexOf(f), w = arq ? i.naturalWidth : 108, h = arq ? i.naturalHeight : 108, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(i, arq ? 0 : k % 12 * 108, arq ? 0 : Math.floor(k / 12) * 108, w, h, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h), D = d.data, lum = j => .5 * D[j] + .4 * D[j + 1] + .1 * D[j + 2], l = [];
    for (let j = 0; j < D.length; j += 4) if (D[j + 3] > 128) l.push(lum(j));
    l.sort((a, b) => a - b); const a = l[Math.floor(l.length * .03)], b = Math.max(a + 1, l[Math.floor(l.length * .97)]);
    for (let j = 0; j < D.length; j += 4) { const t = Math.max(0, Math.min(.9999, (lum(j) - a) / (b - a))) * 4, n = Math.floor(t); for (let m = 0; m < 3; m++) D[j + m] = OURO_R[n][m] + (OURO_R[n + 1][m] - OURO_R[n][m]) * (t - n); }
    g.putImageData(d, 0, 0); OURO[f] = c.toDataURL();
    for (const e of document.querySelectorAll(`[data-ou="${f}"]`)) e.outerHTML = ouroArte(f);
  } catch {}
}
const AV_EH = {
  sol: '<s class="ef-sol"></s>', arco: '<s class="ef-arco"></s>',
  brilho: `<s class="ef-b">${[[20, 24, 20], [78, 18, 15], [84, 62, 22], [16, 70, 14], [55, 86, 16]].map(([x, y, w], i) => `<i style="left:${x}%;top:${y}%;width:${w}%;--d:${i * -.55}s"></i>`).join('')}</s>`,
  folha: `<s class="ef-f">${[[14, 20, 0], [38, 8, 1], [66, 14, 2], [86, 34, 0], [10, 58, 2], [88, 70, 1], [30, 86, 0], [64, 90, 2]].map(([x, y, n], i) => `<img src="arte/${['folha-1', 'folha-2o', 'folha-3'][n]}.webp" alt="" style="left:${x}%;top:${y}%;--d:${i * -.7}s">`).join('')}</s>`,
};
const avatar = (v, cls = '') => `<span class="avt ${cls}${v.e ? ' ef ef-' + v.e : ''}" style="--c:${AVC[v.c][0]}">${/^(sol|arco)$/.test(v.e) ? AV_EH[v.e] : ''}${v.e === 'ouro' ? ouroArte(v.f) : avArte(v.f)}${/^(brilho|folha)$/.test(v.e) ? AV_EH[v.e] : ''}</span>`;
const avAmigo = (a, cls) => avatar(avDe(a.uid, avLe(a.av)), cls);
const avBt = (f, v) => { const t = !Object.hasOwn(AV_ESP, f) || pqTem('av', f); return `<button class="${f === v.f ? 'on' : ''}${t ? '' : ' fe'}" aria-pressed="${f === v.f}" aria-label="${avNome(f)}${t ? '' : `, ${pqN(PQ_USO.av.q)}`}" data-action="${t ? 'pf-des' : 'pq-ve'}" data-k="av" data-f="${f}">${avArte(f)}${t ? '' : pqTag(PQ_USO.av.q)}</button>`; };
const pqTag = q => `<span class="pq-p">${pqI}${pqQ(q)}</span>`;
const avEfs = v => AV_EK.map(e => { const t = pqTem('ef', e), on = v.e === e; return `<button class="${on ? 'on' : ''}" aria-pressed="${on}" data-action="${t ? 'pf-ef' : 'pq-ve'}" data-k="ef" data-f="${e}">${avatar({...v, e}, 'md')}<b>${AV_EF[e].n}</b>${t ? `<span class="small muted">${on ? 'Ligado' : 'Desligado'}</span>` : pqTag(AV_EF[e].q)}</button>`; }).join('');
// primeiro tudo o que é de graça; o que se compra fica embaixo (Gian 02/01, 14h54)
function avSheet(y = 0) {
  const v = meuAv(), g = ([n, l]) => `<h3>${n}</h3><div class="avt-g">${l.map(f => avBt(f, v)).join('')}</div>`;
  openSheet(`<h2>Seu avatar</h2><div class="avt-v fixo">${avatar(v, 'gr')}</div>
    <div class="avt-c" role="group" aria-label="Cor do fundo">${AVC.map(([c, n], i) => `<button style="--c:${c}" class="${i === v.c ? 'on' : ''}" aria-pressed="${i === v.c}" aria-label="${n}" data-action="pf-cor" data-c="${i}"></button>`).join('')}</div>
    ${AVG.map(g).join('')}
    ${S.demo ? '' : `${AVE.map(g).join('')}<h3>Efeitos</h3><div class="avt-e">${avEfs(v)}</div>`}
    <button class="btn primary wide" data-action="close-sheet">Pronto</button>`);
  $('#sheet').scrollTop = y;
}
const avGuarda = v => { dzSt().av = {...v, u: now()}; dzSave(); amSoon(); };
// troca só as marcas, sem refazer a folha (ela não sai do lugar)
function avPoe(x) {
  const v = {...meuAv(), ...x}; avGuarda(v);
  $('.avt-v').innerHTML = avatar(v, 'gr');
  if ($('.avt-e')) $('.avt-e').innerHTML = avEfs(v);
  for (const b of document.querySelectorAll('.avt-c button, .avt-g button')) { const on = b.dataset.f ? b.dataset.f === v.f : +b.dataset.c === v.c; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  render();
}
const mesN = k => k === 'passos' ? 'começo' : MESES[+k.slice(5) - 1];
const pfDesde = (d, un) => `<div class="pf-d">${un ? `<b>@${esc(un)}</b><br>` : ''}No Shape Up desde ${MESES[+d.slice(5, 7) - 1]} de ${d.slice(0, 4)}</div>`;
// l = as letras da coleção: quem ganhou flor antes continua vendo "frutas e flores"
const estTem = (n, l) => /[A-L]/.test(l) ? (n === 1 ? 'flor' : 'frutas e flores') : n === 1 ? 'fruta' : 'frutas';
const pfQ = (q, l) => { const x = estTem(q, l); return `<div><b>${q}</b><span>${x[0].toUpperCase() + x.slice(1)}</span></div>`; };
const pfAm = n => `<div><b>${n}</b><span>${n === 1 ? 'Amigo' : 'Amigos'}</span></div>`;
const pfVis = N => `<h2>Até aqui</h2><div class="pf-v">${[['dias', faImg('prato'), N.dias === 1 ? 'dia registrado' : 'dias registrados'], ['desaf', arteImg('f-carambola'), N.desaf === 1 ? 'desafio cumprido' : 'desafios cumpridos'], ['veg', faImg('brocolis'), 'frutas e verduras diferentes'], ['rec', faImg('panqueca'), N.rec === 1 ? 'receita provada' : 'receitas provadas']]
  .filter(([k]) => N[k] != null).map(([k, a, l]) => `<div>${a}<span><b>${N[k].toLocaleString('pt-BR')}</b><span>${l}</span></span></div>`).join('')}</div>`;
const pfCo = (k, x) => `<div class="co">${mesI(x, 0)}<b>${estNome(x)}</b><span class="small muted">${mesN(k)}</span></div>`;
const pfCq = (L, u = '') => `<h2>Conquistas <button class="linkish small" data-action="pf-cq"${u ? ` data-u="${esc(u)}"` : ''}>Ver todas</button></h2><div class="pf-c">${L.sort((a, b) => b.g - a.g).slice(0, 4).map(cqHtml).join('')}</div>`;
// os números que existem para mim: o que eu não acompanho fica de fora
const pfMeus = () => { const N = pfNum(); return Object.fromEntries(CQ.filter(c => !c.on || c.on()).map(c => [c.k, N[c.k]])); };
const pfVai = () => { const N = pfMeus(); if (N.mov != null) N.mov = Object.keys(S.days).filter(d => d <= todayISO() && movMeu(d)).length; return N; };
function renderPerfil() {
  dzTick(); festaSoon();
  const aberto = amAberto(); if (aberto) return renderAmigo(aberto);
  const C = amCache(), z = dzSt(), t = todayISO(), ym = t.slice(0, 7), N = pfNum(), sq = dzSeq(), q = sq.length, {l: pr} = dzPassosHoje(t), cj = C.c.filter(x => x.fim >= t);
  if (amOn() && !S.demo && Date.now() - C.last > 60e3) amSoon(50);
  const hoje = Math.min(3, pr.filter(p => z.f['p:' + p.k] != null).length + z.cur.filter(c => c.f >= t && c.ok).length);
  const es = Object.entries(z.es ||= {}).sort((a, b) => b[1].slice(1) - a[1].slice(1)), m = (z.mes[ym] || {}).m || dzMesMeta(t), n = dzNoMes(ym);
  const col = es.map(([k, v]) => pfCo(k, v[0]));
  // na frente, o mês de agora e os que esperam a escolha
  const vai = (k, c, p, tx) => `<button class="co" data-action="go" data-area="desafios" data-sub="desafios">${mesI(c, p)}${tx}<span class="small muted">${mesN(k)}</span></button>`;
  col.unshift(...(z.es[ym] || n >= m ? [] : [vai(ym, mesF(ym), n ? 86 - 78 * n / m : 100, prog('col', n, m, {cls: 'pq'}))]));
  const am = C.l.slice().sort((a, b) => b.n - a.n);
  localStorage.removeItem('shape-dz-novo'); if (cjJan()) localStorage.setItem('shape-dz-jan', cjJan().ini);
  estPoe();
  view.innerHTML = `<section class="card pf">${pfDesde(N.desde, unMeu())}
    <div class="pf-3">${pfQ(q, sq)}${pfAm(am.length)}<button data-action="go" data-area="desafios" data-sub="desafios"><b>${hoje} de 3</b><span>Desafios hoje</span></button></div>
    ${S.demo ? '' : `<div class="pq-d">${emOn() ? `<button class="pq-b em-pf" data-action="em-abre">${emI}<b>${emDias(emCalc().n)}</b><i class="seta cd-s"></i></button>` : ''}<button class="pq-b" data-action="pq-abre">${pqI}<b>${emOn() ? pqQ(pqSaldo()) : pqN(pqSaldo())}</b><i class="seta cd-s"></i></button></div><button class="btn primary wide" data-action="am-mais">Adicionar amigos</button>`}
    ${pfVis(pfMeus())}</section>
  ${S.demo ? '' : `<section class="card pf">${pedLista()}<h2>Amigos${am.length ? ` <span class="sub">desafios em ${MESES[+ym.slice(5) - 1]}</span>` : ''}</h2><div class="pf-r">${am.map(a => `<button class="am-b" data-action="am-abre" data-u="${esc(a.uid)}">${avAmigo(a, 'md')}<b>${esc(a.nome)}</b><span class="small muted">${a.n}</span></button>`).join('')}${Array.from({length: Math.max(1, 4 - am.length)}, () => '<button class="am-b" data-action="am-mais" aria-label="Adicionar amigo"><span class="av mais">+</span></button>').join('')}</div>${cj.map(cjRow).join('')}${cjPode() ? `<button class="btn soft wide" style="margin:16px 0 0" data-action="go" data-area="desafios" data-sub="desafios">Escolher a dupla até ${shortDate(cjJan().fim)}</button>` : ''}</section>`}
  <section class="card pf"><h2>Minha coleção</h2><div class="pf-r">${col.join('')}</div>
    ${pfCq(cqL())}</section>
  ${S.demo ? '' : `<button class="linkish small" style="margin:0 6px 24px" data-action="${amOn() ? 'am-perfil' : 'pf-nome'}">${amOn() ? 'Mudar meu nome ou sair' : 'Mudar o meu nome'}</button>`}`;
}
/* A página do amigo é igual à minha (Gian 02/01/2027, 11h02). Mostra só o que ele manda em perfis/{uid}; quem ainda não abriu
   a versão nova manda menos, e a página diz isso. */
const amAberto = () => cur.amigo && cur.area === 'desafios' && cur.tab === 'meus' && amCache().l.find(a => a.uid === cur.amigo) || null;
function renderAmigo(a) {
  const C = amCache(), t = todayISO(), ym = t.slice(0, 7), x = C.c.find(c => c.uids.includes(a.uid) && c.fim >= t), J = cjJan(t, a), nm = esc(a.nome), col = amCol(a.c), L = a.v ? cqL(a.v) : [];
  if (amOn() && Date.now() - C.last > 60e3) amSoon(50);
  estPoe();
  const mes = a.m && !col.some(c => c[0] === ym) ? `<div class="co">${mesI(EST_L[+ym.slice(5) - 1], a.n ? Math.max(0, 86 - 78 * a.n / a.m) : 100)}${prog('col' + a.uid, a.n, a.m, {cls: 'pq'})}<span class="small muted">${mesN(ym)}</span></div>` : '';
  view.innerHTML = `<section class="card pf">${a.d ? pfDesde(a.d, a.un) : ''}
    <div class="pf-3">${pfQ(a.t, col.map(c => c[1]).join(''))}${a.am == null ? '' : pfAm(a.am)}<div><b>${a.n}</b><span>${a.n === 1 ? 'Desafio' : 'Desafios'} em ${MESES[+ym.slice(5) - 1]}</span></div></div>
    ${a.v ? pfVis(a.v) : `<div class="small muted" style="text-align:center">O resto aparece quando ${nm} abrir a versão nova do app.</div>`}</section>
  ${x || cjPode() && cjLivre(a) ? `<section class="card pf"><h2>Em dupla</h2>${x ? cjRow(x) : `<div style="margin-bottom:12px">${esc(cjTxt(J))}, até ${shortDate(J.fim)}.</div><button class="btn primary wide" style="margin:0" data-action="cj-novo" data-u="${esc(a.uid)}">Fazer com ${nm}</button>`}</section>` : ''}
  ${mes || col.length || L.length ? `<section class="card pf">${mes || col.length ? `<h2>Coleção</h2><div class="pf-r">${mes}${col.map(c => pfCo(...c)).join('')}</div>` : ''}${L.length ? pfCq(L, a.uid) : ''}</section>` : ''}
  <button class="linkish small" style="margin:0 6px 24px" data-action="am-tira" data-u="${esc(a.uid)}">Tirar da minha lista</button>`;
}
function renderDesafios() {
  if (cur.tab !== 'desafios') return renderPerfil();
  dzTick(); festaSoon();
  localStorage.removeItem('shape-dz-novo');
  const z = dzSt(), t = todayISO(), ym = t.slice(0, 7), {l: pr} = dzPassosHoje(t), falta = dzPrim().length, nF = dzPassos();
  const dia = z.cur.filter(c => c.f >= t && DZ_TIPOS[c.k]), row = c => { const T = DZ_TIPOS[c.k]; return dzRow(T.t(c.m), c.ok ? c.m : dzVal(c), c.m, {q: T.q, k: c.id}); };
  view.innerHTML = `${mesHtml(ym)}
  ${falta ? `<section class="card"><h2>Primeiros passos</h2>
    ${prog('passos', nF, nF + falta, {fim: mesI('o', nF ? 86 - 78 * nF / (nF + falta) : 100), cls: 'gr', nome: 'um cacau'})}
    ${pr.map(p => z.f['p:' + p.k] != null ? `<div class="dz-r ok">${pgVisto(1)}<span class="dz-m"><b>${p.t}</b></span></div>` : `<div class="dz-r"><button class="dz-go" data-action="dz-go" data-k="${p.k}"><span class="td-c"></span><span class="dz-m"><b>${p.t}</b></span><span class="dz-s">›</span></button><button class="linkish small dz-x" data-action="dz-pula" data-k="${p.k}">Pular</button></div>`).join('')}</section>` : ''}
  ${dia.length ? `<section class="card"><h2>Hoje</h2>${dia.map(row).join('')}</section>` : ''}
  ${cjCard()}`;
}

/* ---------- username (Gian 02/01/2027, 11h04: "a pessoa DEVE colocar e escolher um username (todos, mesmo quem não for usar)") ----------
   Guardado em S.settings.un = {n, uid}. No Firestore: usuarios/{username} {uid, nome, av} (nome e avatar só de quem usa os amigos)
   e nomes/{uid} {un}, que dá um username só para cada conta. Procurar é pelo username inteiro ou pelo
   começo do nome (Gian, 11h32: "Busca por nome também"). busca/{uid} {un, nome, av, b: nome sem acento} só existe para quem deixou ligado "Aparecer na busca por nome" (un.b).
   Sem internet o app não trava: dá para escolher depois. */
const UN_RE = /^[a-z][a-z0-9._]{2,19}$/, UN_NAO = ['shapeup', 'shape.up', 'shape_up', 'admin', 'administrador', 'suporte', 'ajuda', 'contato', 'oficial', 'equipe', 'moderador', 'sistema'];
const unMeu = () => { const u = S.settings.un; return u && u.uid === amEu() ? u.n : ''; };
const unLimpa = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\s*@/, '').replace(/\s+/g, '').replace(/[^a-z0-9._]/g, '').slice(0, 20);
let unFora = false, unTx = '', unLido = '', unT = null, unVez = 0;
const unGate = () => !S.demo && !unFora && !!acct() && !acctGate() && !ageGate() && !unMeu() && navigator.onLine !== false;
const unDoc = async n => { try { return fsO((await fsReq('/usuarios/' + n)).fields); } catch (e) { if (e.status === 404) return null; throw e; } };
const unNome = () => amOn() ? dzSt().am.nome : nomeOk(meuNome());
const unBusca = () => !!unMeu() && !!S.settings.un.b && !!unNome();
const unPub = b => ({uid: amEu(), ...(amOn() || b ? {nome: unNome(), av: avTxt(meuAv())} : {})});
const semAc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// o que os outros acham de mim: pelo username e, se eu deixei, pelo nome
const unEnvia = (n, b) => [fsUp('usuarios/' + n, unPub(b)), b ? fsUp('busca/' + amEu(), {un: n, nome: unNome(), av: avTxt(meuAv()), b: semAc(unNome())}) : fsDel('busca/' + amEu())];
function unPoe(n, b) { S.settings.un = {n, uid: amEu(), b: b ? 1 : 0}; S.settings.u = now(); save(); }
const unErro = n => n.length < 3 ? 'Use pelo menos 3 letras' : !UN_RE.test(n) ? 'Comece com uma letra' : UN_NAO.includes(n) ? 'Esse não dá para usar' : '';
const unCampo = (v = '', b = true) => `<div class="field un-f"><label for="un-n">Username</label><div class="un-i"><span aria-hidden="true">@</span><input class="input" id="un-n" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(v)}"></div></div><div class="small un-m" id="un-m" role="status">Letras sem acento, números, ponto e _.</div><label class="un-b"><input type="checkbox" id="un-b" ${b ? 'checked' : ''}><span>Aparecer na busca por nome<small>Qualquer pessoa com conta pode achar você pelo nome e ver o seu avatar. Desligado, só quem sabe o seu username.</small></span></label>`;
let unBx = true;
function renderUser() {
  document.body.classList.add('welcome');
  const novo = S.settings.wiz != null;
  view.innerHTML = `<div class="home-head"><div class="eyebrow">${novo ? 'Antes de começar' : 'Falta uma coisa'}</div><h1>Escolha o seu username</h1><div class="muted">É por ele que seus amigos acham você no Shape Up.</div></div>
  <section class="card">${unCampo(unTx, unBx)}
    <button class="btn primary wide" style="margin-top:14px" data-action="un-ok">Continuar</button>
    <button class="btn soft wide" id="un-dp" style="margin:8px 0 0" data-action="un-depois" hidden>Escolher depois</button>
    <div class="small muted" style="margin-top:12px">O seu perfil só aparece para quem você aceitar. Dá para trocar tudo depois.</div></section>`;
  unIni(); if (unTx) unVe();
}
// quem já escolheu em outro aparelho não escolhe de novo; para os outros, sugere um livre a partir do nome
async function unIni() {
  const me = amEu(); if (unLido === me) return; unLido = me;
  try {
    const d = await fsReq('/nomes/' + me).then(x => fsO(x.fields), e => { if (e.status === 404) return null; throw e; });
    if (amEu() !== me) return;
    if (d && UN_RE.test(d.un)) { const b = await fsReq('/busca/' + me).then(() => 1, e => { if (e.status === 404) return 0; throw e; }); unPoe(d.un, b); render(); return; }
    const b = unLimpa(meuNome()).replace(/^[^a-z]+/, '').slice(0, 15);
    if (b.length > 2) for (const n of [b, ...[0, 1, 2].map(() => b + (10 + Math.floor(Math.random() * 90)))]) {
      if (unErro(n) || await unDoc(n)) continue;
      const i = $('#un-n'); if (!unTx) { unTx = n; if (i) { i.value = n; unVe(); } } break;
    }
  } catch (e) { unLido = ''; unFalha(e); }
}
function unFalha(e) { const b = $('#un-dp'); if (b) b.hidden = false; unDiz('Não deu para consultar agora: ' + errTxt(e), 1); }
function unDiz(t, ruim, ok) { const m = $('#un-m'); if (m) { m.textContent = t; m.classList.toggle('ruim', !!ruim); m.classList.toggle('bom', !!ok); } }
// confere enquanto a pessoa digita
function unVe() {
  const i = $('#un-n'); if (!i) return; const n = unLimpa(i.value); if (n !== i.value) i.value = n; unTx = n;
  clearTimeout(unT); const v = ++unVez; if (!n) return unDiz('Letras sem acento, números, ponto e _.');
  const er = unErro(n); if (er) return unDiz(er, n.length > 2); if (n === unMeu()) return unDiz('Esse já é o seu', 0, 1);
  unDiz('Conferindo…');
  unT = setTimeout(async () => { try { const d = await unDoc(n); if (v === unVez) d && d.uid !== amEu() ? unDiz('@' + n + ' já tem dono', 1) : unDiz('@' + n + ' está livre', 0, 1); } catch (e) { if (v === unVez) unFalha(e); } }, 450);
}
document.addEventListener('input', ev => { if (ev.target.id === 'un-n') unVe(); if (ev.target.id === 'un-b') unBx = ev.target.checked; });
document.addEventListener('keydown', ev => { if (ev.target.id === 'am-u' && ev.key === 'Enter') { ev.preventDefault(); pedBusca(); } });
async function unSalva(n, b) {
  const me = amEu(), old = unMeu(); if (n === old && b === !!S.settings.un.b) return; b = b && !!unNome();
  const d = await unDoc(n); if (d && d.uid !== me) throw new Error('@' + n + ' já tem dono');
  const w = [...unEnvia(n, b), fsUp('nomes/' + me, {un: n}), ...(old && old !== n ? [fsDel('usuarios/' + old)] : [])];
  try { await fsCommit(w); } catch (e) {
    // alguém pegou o mesmo username no meio do caminho
    const x = await unDoc(n).catch(() => null); if (x && x.uid !== me) throw new Error('@' + n + ' já tem dono'); throw e;
  }
  unTx = ''; if (amEu() === me) unPoe(n, b);
}
function unSheet() {
  if (S.demo || !acct()) return toast('Entre na sua conta para escolher um username');
  openSheet(`<h2>${unMeu() ? 'Seu username' : 'Escolha o seu username'}</h2>${unCampo(unMeu(), unMeu() ? !!S.settings.un.b : true)}<button class="btn primary wide" style="margin:14px 0 0" data-action="un-ok">Salvar</button><div class="small muted" style="margin-top:12px">Se você trocar, o antigo fica livre para outra pessoa.</div>`);
}
/* Pedidos de amizade: pedidos/{de_para} {de, para, un, nome, av, alvo}. Só vira amizade, e só mostra o perfil, quando a outra pessoa aceita.
   Recusar apaga os dados do pedido e deixa só a marca r, para a mesma pessoa não insistir; quem pediu não é avisado. */
const pedMeus = () => amCache().p || [], pedFeitos = () => amCache().e || [];
async function pedLe() {
  const me = amEu(), q = (campo, v) => fsReq(':runQuery', {method: 'POST', body: {structuredQuery: {from: [{collectionId: 'pedidos'}], where: {fieldFilter: {field: {fieldPath: campo}, op: 'EQUAL', value: {stringValue: v}}}, limit: 100}}}).then(r => r.filter(x => x.document).map(x => x.document.fields).map(f => ({...fsO(f), r: !!f.r})));
  const [p, e] = await Promise.all([q('para', me), q('de', me)]);
  return {p: p.filter(x => !x.r && UN_RE.test(x.un)).map(x => ({uid: x.de, un: x.un, nome: nomeOk(x.nome) || '@' + x.un, av: String(x.av || '')})), e: e.map(x => ({uid: x.para, un: x.r ? '' : String(x.alvo || '')}))};
}
const pedRow = x => `<div class="am-r">${avAmigo(x, 'pq')}<span class="dz-m"><b>${esc(x.nome)}</b><span class="small muted">@${esc(x.un)}</span></span><button class="btn soft sm" style="margin:0" data-action="ped-nao" data-u="${esc(x.uid)}">Recusar</button><button class="btn primary sm" style="margin:0" data-action="ped-sim" data-u="${esc(x.uid)}">Aceitar</button></div>`;
const pedLista = () => pedMeus().length ? `<div class="ped"><div class="small muted">Querem ser seus amigos</div>${pedMeus().map(pedRow).join('')}</div>` : '';
let bsU = [];
// pelo começo do nome: no máximo 10, só quem deixou ligado
const buscaNome = t => fsReq(':runQuery', {method: 'POST', body: {structuredQuery: {from: [{collectionId: 'busca'}], where: {compositeFilter: {op: 'AND', filters: [['GREATER_THAN_OR_EQUAL', t], ['LESS_THAN', t + '\uf8ff']].map(([op, v]) => ({fieldFilter: {field: {fieldPath: 'b'}, op, value: {stringValue: v}}}))}}, orderBy: [{field: {fieldPath: 'b'}}], limit: 10}}})
  .then(r => r.filter(x => x.document).map(x => ({uid: x.document.name.split('/').pop(), ...fsO(x.document.fields)})).filter(x => UN_RE.test(x.un)));
function bsRow(x) {
  const ja = amCache().l.some(a => a.uid === x.uid), ped = pedMeus().some(p => p.uid === x.uid), foi = pedFeitos().some(p => p.uid === x.uid);
  return `<div class="am-r">${x.av ? avAmigo(x, 'pq') : ''}<span class="dz-m"><b>${esc(x.nome || '@' + x.un)}</b>${x.nome ? `<span class="small muted">@${esc(x.un)}</span>` : ''}</span>${ja ? '<span class="small muted">já é seu amigo</span>' : foi ? '<span class="small muted">pedido enviado</span>' : `<button class="btn primary sm" style="margin:0" data-action="${ped ? 'ped-sim' : 'ped-vai'}" data-u="${esc(x.uid)}">${ped ? 'Aceitar' : 'Pedir amizade'}</button>`}</div>`;
}
async function pedBusca() {
  const i = $('#am-u'), o = $('#am-o'), tx = i.value.trim(), n = unLimpa(tx), so = tx.startsWith('@'), t = semAc(tx).replace(/\s+/g, ' ').slice(0, 30); if (n.length < 2) { o.innerHTML = '<div class="small">Escreva pelo menos 2 letras.</div>'; return; }
  o.innerHTML = '<div class="small muted">Procurando…</div>';
  try {
    const [d, l] = await Promise.all([unErro(n) ? null : unDoc(n), so ? [] : buscaNome(t)]), me = amEu();
    bsU = [...(d ? [{uid: d.uid, un: n, nome: nomeOk(d.nome), av: d.av}] : []), ...l.filter(x => !d || x.uid !== d.uid).map(x => ({uid: x.uid, un: x.un, nome: nomeOk(x.nome), av: x.av}))].filter(x => x.uid !== me);
    o.innerHTML = bsU.length ? bsU.map(bsRow).join('') : d && d.uid === me ? '<div class="small">Esse é você.</div>' : `<div class="small">Não achei ${so ? '@' + esc(n) : esc(tx)}. A pessoa pode ter escolhido não aparecer pelo nome: peça o username dela.</div>`;
  } catch (e) { o.innerHTML = `<div class="small">Não deu: ${esc(errTxt(e))}</div>`; }
}
async function pedVai(x) {
  const me = amEu(), am = dzSt().am; if (!unMeu()) throw new Error('escolha o seu username primeiro');
  await fsCommit([fsUp(`pedidos/${me}_${x.uid}`, {de: me, para: x.uid, un: unMeu(), nome: am.nome, av: avTxt(meuAv()), alvo: x.un}, {currentDocument: {exists: false}})]);
  await amSync();
}
async function pedSim(uid) {
  const me = amEu(), uids = amPar(uid);
  await fsCommit([fsUp('amizades/' + uids.join('_'), {uids}, {currentDocument: {exists: false}}), fsDel(`pedidos/${uid}_${me}`)]);
  await amSync();
}
async function pedNao(uid) { const me = amEu(); await fsCommit([fsUp(`pedidos/${uid}_${me}`, {de: uid, para: me, r: 1})]); await amSync(); }

/* ---------- amigos (Gian 29/12) ----------
   O amigo vê só: o nome que a pessoa escolheu, quantos desafios cumpriu no mês, o avatar, a estampa de frutas e a contagem do desafio em dupla.
   Comida, peso, calorias, e-mail e o resto do diário continuam em users/{uid}, que só a própria pessoa lê.
   Firestore (regras em firestore.rules): convites/{código} {uid, nome}; perfis/{uid} {nome, ym, n, t: total de frutas, b: as da estampa de agora, av: avatar "desenho:cor"};
     d, m, am, c, v: começo, meta do mês, quantos amigos, coleção e os números do Perfil (amMeu);
   amizades/{a_b} {uids, cod}: só cria quem tem o código do outro; conjuntos/{a_b_início}: o desafio em dupla,
   cada um escreve só a própria contagem; vagas/{uid_início}: a pessoa já está num desafio em dupla (só isso, sem dizer com quem). O navegador não lê os contatos do iPhone: o convite vai pelo compartilhar. */
var amBusy = null, amTimer = null;
function amEu() { return (acct() || {}).uid || ''; }
// cópia no aparelho, da conta que está aberta: {uid, l: amigos, c: desafios em dupla, last}
function amCache() { let c = null; if (!S.demo) try { c = JSON.parse(localStorage.getItem('shape-amigos')); } catch {} return c && c.uid === amEu() ? c : {uid: amEu(), l: [], c: [], last: 0}; }
const amSet = c => localStorage.setItem('shape-amigos', JSON.stringify(c));
const amOn = () => !!(dzSt().am || {}).cod;
const amPar = u => [amEu(), u].sort();
const amOutro = x => x.uids.find(u => u !== amEu());
const amNome = x => (amCache().l.find(a => a.uid === amOutro(x)) || {}).nome || 'seu amigo';
const amCod = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const codTxt = c => c.slice(0, 4) + '-' + c.slice(4);
// aceita o código, o link ou a mensagem inteira
const codOf = s => { const x = String(s || '').toUpperCase(), m = x.match(/AMIGO=([A-HJ-NP-Z2-9]{8})/) || x.match(/\b([A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4})\b/) || x.trim().match(/^([A-HJ-NP-Z2-9]{8})$/); return m ? m[1].replace('-', '') : ''; };
const AM_LINK = c => (NAT ? 'https://gianmariaparadisi.github.io/shape/' : SHAPE_HTTPS) + '?amigo=' + c;
const nomeOk = s => String(s || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
const fsF = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? {integerValue: String(v)} : Array.isArray(v) ? {arrayValue: {values: v.map(x => ({stringValue: x}))}} : v && typeof v === 'object' ? {mapValue: {fields: fsF(v)}} : {stringValue: String(v)}]));
const fsO = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, v.arrayValue ? (v.arrayValue.values || []).map(x => x.stringValue) : v.mapValue ? fsO(v.mapValue.fields) : fsVal(v)]));
const fsUp = (path, o, extra = {}) => ({update: {name: `${FS_DOCS}/${path}`, fields: fsF(o)}, updateTransforms: [{fieldPath: 'at', setToServerValue: 'REQUEST_TIME'}], ...extra});
const fsDel = path => ({delete: `${FS_DOCS}/${path}`});
const fsCommit = writes => fsReq(':commit', {method: 'POST', body: {writes}});
async function fsMeus(col) {
  const r = await fsReq(':runQuery', {method: 'POST', body: {structuredQuery: {from: [{collectionId: col}], where: {fieldFilter: {field: {fieldPath: 'uids'}, op: 'ARRAY_CONTAINS', value: {stringValue: amEu()}}}, limit: 300}}});
  return r.filter(x => x.document).map(x => ({id: x.document.name.split('/').pop(), ...fsO(x.document.fields)}));
}
/* Desafios em dupla (Gian 29/12, 14h20): quem marca é o app, igual para todo mundo: 5 por mês, de 3 ou 4 dias, com descanso entre um
   e outro. Enquanto ele dura, a pessoa escolhe um amigo livre ou é escolhida, sem aceitar; um por vez. r: dias (ou alimentos) por dia de desafio, somando os dois */
const CJ_INI = [1, 7, 13, 19, 25], CJ_DUR = [4, 3, 4, 3, 4];
const dzTem = f => ds => ds.filter(f).length;
const CJ_TIPOS = {
  dias: {n: 'Registrar a comida', r: 1.5, t: m => `Registrem a comida: ${m} dias, somando os dois`, on: () => mod('diet'), v: dzTem(d => dzMeals(d) >= Math.min(2, S.settings.meals.length))},
  agua: {n: 'Água na meta', r: 1.15, t: m => `Água na meta: ${m} dias, somando os dois`, on: () => mod('water'), v: dzTem(d => (getDay(d).water || 0) >= wMeta() * 0.9)},
  veg: {n: 'Frutas e verduras', r: 2.5, t: m => `${m} frutas, verduras e legumes diferentes, somando os dois`, on: () => mod('diet'), v: ds => dzVeg(ds).size},
  mov: {n: 'Mexer o corpo', r: 0.9, t: m => `Mexam o corpo: ${m} dias, somando os dois`, on: () => mod('gym') || mod('cardio'), v: dzTem(dzMoved)},
};
/* O desafio pede só o que os dois acompanham (Gian 02/01/2027, 12h09: "Eu faço tracking de água, mas o Thiago não").
   Acompanhar é registrar, não só ter a seção ligada: 3 dias nas últimas duas semanas (1 para movimento). Quem começou há menos de uma
   semana ainda não tem histórico, e vale a seção ligada. Cada um manda os seus em perfis.q; amigo na versão antiga: só o registro da comida. */
const CJ_USA = {dias: d => dzMeals(d) > 0, agua: d => getDay(d).water > 0, veg: d => dzMeals(d) > 0, mov: dzMoved};
function cjUsa() {
  const t = todayISO(), ds = Object.keys(S.days).filter(d => d > addDays(t, -14) && d <= t), novo = pfNum().desde > addDays(t, -7);
  const on = Object.keys(CJ_TIPOS).filter(k => CJ_TIPOS[k].on()), u = on.filter(k => novo || ds.filter(CJ_USA[k]).length >= (k === 'mov' ? 1 : 3));
  return u.length ? u : on.includes('dias') ? ['dias'] : on; // parou de registrar: recomeça pela comida
}
const cjDele = a => a.q || ['dias'];
// o desafio aberto hoje, ou null no descanso; com um amigo, k é um tipo que os dois acompanham, ou '' se não há
function cjJan(t = todayISO(), a) {
  const i = CJ_INI.findIndex((d, j) => +t.slice(8) >= d && +t.slice(8) < d + CJ_DUR[j]); if (i < 0) return null;
  const ini = t.slice(0, 8) + String(CJ_INI[i]).padStart(2, '0'), K = Object.keys(CJ_TIPOS), v = (+t.slice(0, 4) * 12 + +t.slice(5, 7)) * 5 + i;
  const eu = a && cjUsa(), k = K.map((_, j) => K[(v + j) % 4]).find(x => a ? eu.includes(x) && cjDele(a).includes(x) : CJ_TIPOS[x].on()) || (a ? '' : 'dias');
  return {ini, fim: addDays(ini, CJ_DUR[i] - 1), k, m: k ? Math.round(CJ_DUR[i] * CJ_TIPOS[k].r) : 0};
}
const cjProx = t => { for (let d = addDays(t, 1); ; d = addDays(d, 1)) if (CJ_INI.includes(+d.slice(8))) return d; };
const cjMeus = () => amCache().c.filter(x => x.fim >= todayISO());
const cjLivre = a => { const J = cjJan(todayISO(), a); return !!J && !!J.k && a.oc !== J.ini; };
// dá para escolher alguém agora: desafio aberto, com mais de um dia pela frente, e eu fora de outro
const cjPode = () => { const J = cjJan(); return !!J && !(dzSt().am || {}).nd && todayISO() < J.fim && !cjMeus().length && !amCache().c.some(x => x.ini === J.ini) && amCache().l.some(cjLivre); };
function cjCard() {
  const t = todayISO(), J = cjJan(t), C = amCache(), meus = cjMeus(); if (S.demo || (dzSt().am || {}).nd && !meus.length) return ''; if (J) localStorage.setItem('shape-dz-jan', J.ini);
  const prox = daysBetween(t, cjProx(t)), ja = J && C.c.some(x => x.ini === J.ini), aberto = J && t < J.fim && !ja;
  const cham = `<button class="btn soft wide" style="margin:0" data-action="am-mais">Chamar um amigo</button>`;
  return `<section class="card"><h2>Em dupla${!meus.length && aberto ? ` <span class="sub">até ${shortDate(J.fim)}</span>` : ''}</h2>${meus.length ? meus.map(cjRow).join('')
    : !C.l.length ? `<div class="small" style="margin-bottom:10px">Com um amigo aqui, vocês ganham desafios para fazer juntos.</div>${cham}`
    : aberto ? `<div class="small muted">Escolha com quem, antes que alguém escolha você.</div>${C.l.map(a => [a, cjJan(t, a)]).map(([a, A]) => `<div class="am-r">${avAmigo(a, 'pq')}<span class="dz-m"><b>${esc(a.nome)}</b><span class="small muted">${A.k ? esc(cjTxt(A)) : 'Vocês ainda não acompanham nada em comum'}</span></span>${!A.k ? '' : cjLivre(a) ? `<button class="btn soft sm" style="margin:0" data-action="cj-novo" data-u="${esc(a.uid)}">Escolher</button>` : '<span class="small muted">em outro desafio</span>'}</div>`).join('')}`
    : `<div class="small">O próximo começa ${prox === 1 ? 'amanhã' : `em ${prox} dias`}.</div>`}</section>`;
}
/* Sem desafios em dupla (Ajustes › Acompanhar): a pessoa ocupa as próprias vagas dos próximos 40 dias, e a regra do banco, que não deixa
   ninguém entrar em dois, impede que a escolham. Os amigos veem "em outro desafio". Ligar de novo apaga as vagas sem dupla. */
const cjInis = () => [...new Set(Array.from({length: 40}, (_, i) => (cjJan(addDays(todayISO(), i)) || {}).ini).filter(Boolean))];
async function cjFora(fora) {
  const me = amEu(), meus = (await fsMeus('conjuntos')).map(x => x.ini), l = cjInis().filter(i => !meus.includes(i)), id = i => `vagas/${me}_${i}`;
  if (!fora) return l.length && fsCommit(l.map(i => fsDel(id(i))));
  const r = await fsReq(':batchGet', {method: 'POST', body: {documents: l.map(i => `${FS_DOCS}/${id(i)}`)}}), tem = r.filter(x => x.found).map(x => x.found.name.split('_').pop());
  const w = l.filter(i => !tem.includes(i)).map(i => fsUp(id(i), {}, {currentDocument: {exists: false}})); if (w.length) await fsCommit(w);
  localStorage.setItem('shape-dupla-fora', me + todayISO());
}
async function duplaSet(t) {
  const on = t.checked; t.disabled = true;
  try { await cjFora(!on); Object.assign(dzSt().am, {nd: on ? 0 : 1, u: now()}); dzSave(); render(); toast(on ? 'Ligado' : cjMeus().length ? 'Desligado. O de agora vai até o fim' : 'Desligado'); }
  catch (e) { t.disabled = false; t.checked = !on; toast('Não deu: ' + errTxt(e)); }
}
const cjTxt = x => CJ_TIPOS[x.k] ? CJ_TIPOS[x.k].t(x.m) : 'Desafio em dupla';
const cjMeu = x => CJ_TIPOS[x.k] ? Math.min(99, CJ_TIPOS[x.k].v(dzDays(x.ini, x.fim))) : 0;
// o meu número sai do registro; o do outro, do que ele mandou por último
const cjSoma = x => cjMeu(x) + (x.p[amOutro(x)] || 0);
function cjRow(x) {
  const t = todayISO(), d = daysBetween(t, x.fim), nm = esc(amNome(x)), o = x.p[amOutro(x)];
  return dzRow(esc(cjTxt(x)), Math.min(x.m, cjSoma(x)), x.m, {meu: cjMeu(x), k: 'c' + x.id, fim: pgMoeda(PQ_DUPLA), cls: 'gr', nome: pqN(PQ_DUPLA), sub: `Você ${cjMeu(x)} · ${nm} ${o || 0}${d >= 0 ? ` · ${d ? `faltam ${d + 1} dias` : 'último dia'}` : ''}`});
}
// o que os amigos veem de mim: d = mês em que comecei; m = meta do mês; am = quantos amigos; c = coleção "mês:letra"; v = os números do Perfil
// tudo = a pessoa já viu o aviso de que os amigos veem a página inteira (am.pv); antes dele, vai só o de antes
function amMeu(nAm, tudo) {
  const z = dzSt(), t = todayISO(), ym = t.slice(0, 7), q = dzSeq(), es = Object.entries(z.es ||= {}).sort((a, b) => b[1].slice(1) - a[1].slice(1)).slice(0, 36);
  return {ym, n: dzNoMes(ym), t: q.length, b: q.slice(-EST_V), av: avTxt(meuAv()), ...(tudo ? {d: pfNum().desde.slice(0, 7), m: (z.mes[ym] || {}).m || dzMesMeta(t), am: nAm, c: es.map(([k, v]) => k + ':' + v[0]).join(','), v: pfVai(), q: cjUsa().join(',')} : {})};
}
const amCol = c => String(c || '').split(',').map(x => x.split(':')).filter(([k, x]) => /^(passos|\d{4}-(0[1-9]|1[0-2]))$/.test(k) && estNome(x));
const amInt = x => Math.max(0, Math.floor(+x) || 0);
// só entra o que tem a forma certa
function amLe(p, ym) {
  const o = {n: p.ym === ym ? amInt(p.n) : 0, t: amInt(p.t), b: String(p.b || '').slice(-EST_V), av: String(p.av || '')};
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(p.d)) o.d = p.d;
  if (p.ym === ym && p.m > 0) o.m = amInt(p.m);
  if (p.am != null) o.am = amInt(p.am);
  if (UN_RE.test(p.un)) o.un = p.un;
  if (typeof p.q === 'string') o.q = p.q.split(',').filter(k => CJ_TIPOS[k]);
  if (p.c) o.c = String(p.c).slice(0, 400);
  if (p.v && typeof p.v === 'object') o.v = Object.fromEntries(CQ.filter(c => p.v[c.k] != null).map(c => [c.k, amInt(p.v[c.k])]));
  return o;
}
// manda o meu número e busca o dos amigos
function amSync() {
  if (S.demo || !(amOn() || unMeu()) || acctGate()) return Promise.resolve();
  if (amBusy) return amBusy;
  amBusy = (async () => {
    const me = amEu(), z = dzSt(), ym = todayISO().slice(0, 7), old = amCache(), am = z.am, un = unMeu();
    // pedidos de amizade: quem não usa os amigos também recebe
    const ped = un ? await pedLe() : {p: [], e: []}, pn = ped.p.filter(x => !(old.p || []).some(o => o.uid === x.uid));
    if (amEu() !== me) return;
    const avisa = () => { if (pn.length) { toast(pn.length === 1 ? `${pn[0].nome} quer ser seu amigo` : `${pn.length} pedidos de amizade`); if (cur.area !== 'desafios') localStorage.setItem('shape-dz-novo', '1'); } };
    const pub = un && JSON.stringify([un, unPub(unBusca()), unBusca()]);
    if (un && old.pub !== pub) await fsCommit(unEnvia(un, unBusca())).catch(e => { if (e.status !== 403) throw e; }); // o username não confere com o do banco: o resto vai mesmo assim
    if (!amOn()) { const mudou = JSON.stringify(ped) !== JSON.stringify({p: old.p || [], e: old.e || []}); amSet({...old, ...ped, pub}); avisa(); if (mudou) renderIdle(); return; }
    const eu = amMeu(old.l.length, am.pv), mine = JSON.stringify([am.nome, am.cod, eu, un]);
    if (old.mine !== mine) {
      const w = u => [fsUp('perfis/' + me, {nome: am.nome, ...(u ? {un: u} : {}), ...eu}), fsUp('convites/' + am.cod, {uid: me, nome: am.nome})];
      await fsCommit(w(un)).catch(e => { if (!un || e.status !== 403) throw e; return fsCommit(w('')); });
    }
    const [az, cj] = await Promise.all([fsMeus('amizades'), fsMeus('conjuntos')]);
    const uids = az.map(a => a.uids.find(u => u !== me)), J = cjJan();
    const pf = uids.length ? await fsReq(':batchGet', {method: 'POST', body: {documents: uids.flatMap(u => [`${FS_DOCS}/perfis/${u}`, ...(J ? [`${FS_DOCS}/vagas/${u}_${J.ini}`] : [])])}}) : [];
    const V = new Set(pf.filter(x => x.found && x.found.name.includes('/vagas/')).map(x => x.found.name.split('/').pop())), P = Object.fromEntries(pf.filter(x => x.found && x.found.name.includes('/perfis/')).map(x => [x.found.name.split('/').pop(), fsO(x.found.fields)]));
    const l = uids.map(u => ({uid: u, nome: nomeOk((P[u] || {}).nome) || 'Amigo', ...amLe(P[u] || {}, ym), ...(J && V.has(`${u}_${J.ini}`) ? {oc: J.ini} : {})}));
    const vivos = [], lixo = [];
    for (const x of cj) (uids.includes(amOutro(x)) && x.fim >= addDays(todayISO(), -10) ? vivos : lixo).push(x);
    // dupla já aberta com o que um dos dois não acompanha: troca pelo que os dois acompanham, e a conta recomeça.
    // Quem já somou alguma coisa nela acompanha, mesmo que tenha registrado pouco antes
    for (const x of vivos) {
      const a = l.find(y => y.uid === amOutro(x)), J = x.ini === (cjJan() || {}).ini && a && a.q && cjJan(todayISO(), a);
      if (!J || !J.k || !((!cjUsa().includes(x.k) && !cjMeu(x)) || (!a.q.includes(x.k) && !x.p[a.uid]))) continue;
      const p = {[me]: cjMeu(J)};
      try { await fsCommit([{update: {name: `${FS_DOCS}/conjuntos/${x.id}`, fields: fsF({k: J.k, m: J.m, p})}, updateMask: {fieldPaths: ['k', 'm', 'p']}, currentDocument: {exists: true}}]); Object.assign(x, {k: J.k, m: J.m, p}); toast(`O desafio com ${a.nome} mudou para um que vocês dois acompanham`); } catch (e) { if (e.status !== 403) throw e; }
    }
    for (const x of vivos) { const v = cjMeu(x); if (x.p[me] !== v && (am.dv || x.p[me] != null) && x.fim >= addDays(todayISO(), -1)) { x.p[me] = v; await amProg(x, v); } }
    if (lixo.length) await fsCommit(lixo.flatMap(cjDel)).catch(() => {});
    if (amEu() !== me) return; // saiu da conta no meio
    if (am.nd && localStorage.getItem('shape-dupla-fora') !== me + todayISO()) await cjFora(true).catch(() => {});
    const novos = old.last ? l.filter(a => !old.l.some(b => b.uid === a.uid)) : [];
    // quem entrou quando era preciso aceitar vê o aviso antes de mandar a conta de uma dupla em que foi escolhido (am.dv)
    if (!am.dv) { fsPoe({av: 1}); festaSoon(); }
    if (!am.pv) { fsPoe({pv: 1}); festaSoon(); }
    // quem me escolheu desde a última vez
    const du = vivos.filter(x => x.fim >= todayISO() && x.p[amOutro(x)] != null && x.por !== me && !old.c.some(o => o.id === x.id));
    amSet({uid: me, l, c: vivos, last: Date.now(), mine, pub, ...ped}); avisa();
    if (du.length) { fsPoe({du: du.map(x => [amNome(x), `${cjTxt(x)}, até\u00a0${shortDate(x.fim)}`])}); festaSoon(); }
    if (novos.length) { toast(novos.length === 1 ? `${novos[0].nome} entrou nos seus amigos` : `${novos.length} amigos novos`); if (cur.area !== 'desafios') localStorage.setItem('shape-dz-novo', '1'); }
    dzVisto = ''; const k = JSON.stringify([l, vivos, ped.p, ped.e]); if (k !== JSON.stringify([old.l, old.c, old.p || [], old.e || []])) renderIdle(); else dzSoon();
  })().finally(() => { amBusy = null; });
  return amBusy;
}
const amProg = (x, v) => fsCommit([{update: {name: `${FS_DOCS}/conjuntos/${x.id}`, fields: fsF({p: {[amEu()]: v}})}, updateMask: {fieldPaths: ['p.`' + amEu() + '`']}, currentDocument: {exists: true}}]);
function amSoon(ms = 5000) { if (!(amOn() || unMeu()) || S.demo) return; clearTimeout(amTimer); amTimer = setTimeout(() => amSync().catch(() => {}), ms); }
const amErr = e => e && e.status === 403 ? 'não deu para confirmar o convite' : errTxt(e);
async function amStart(nome) {
  const z = dzSt(), cod = amCod();
  await fsCommit([fsUp('convites/' + cod, {uid: amEu(), nome}, {currentDocument: {exists: false}}), fsUp('perfis/' + amEu(), {nome, ...amMeu(0, true)})]);
  z.nome = nome; z.am = {nome, cod, dv: 1, pv: 1, u: now()}; dzSave(); await amSync();
}
async function amBusca(cod) {
  try { return fsO((await fsReq('/convites/' + cod)).fields); }
  catch (e) { throw e.status === 404 ? new Error('esse convite não vale mais. Peça outro') : e; }
}
const cjDel = x => [fsDel('conjuntos/' + x.id), ...x.uids.map(u => fsDel(`vagas/${u}_${x.ini}`))];
async function amAdd(cod, uid) {
  const uids = amPar(uid);
  try { await fsCommit([fsUp('amizades/' + uids.join('_'), {uids, cod}, {currentDocument: {exists: false}})]); }
  catch (e) { if (!(e.fs === 'ALREADY_EXISTS' || e.fs === 'FAILED_PRECONDITION' || e.status === 409)) throw e; }
  await amSync();
}
// tirar da lista: some dos dois lados, e o convite antigo deixa de valer
async function amTira(uid) {
  const am = dzSt().am, cod = amCod(), cj = amCache().c.filter(x => x.uids.includes(uid));
  await fsCommit([fsDel('amizades/' + amPar(uid).join('_')), ...cj.flatMap(cjDel), fsDel('convites/' + am.cod), fsUp('convites/' + cod, {uid: amEu(), nome: am.nome}, {currentDocument: {exists: false}})]);
  am.cod = cod; am.u = now(); dzSave(); await amSync();
}
// sai de tudo: some da lista de todo mundo. Também roda ao apagar a conta
async function amSai() {
  const me = amEu(), am = dzSt().am || {}, [az, cj] = await Promise.all([fsMeus('amizades'), fsMeus('conjuntos')]);
  const pe = unMeu() ? await pedLe() : {p: [], e: []};
  const w = [...(unMeu() ? [fsUp('usuarios/' + unMeu(), {uid: me}), fsDel('busca/' + me)] : []), ...pe.p.map(x => fsDel(`pedidos/${x.uid}_${me}`)), ...pe.e.filter(x => x.un).map(x => fsDel(`pedidos/${me}_${x.uid}`)), ...az.map(x => fsDel('amizades/' + x.id)), ...cj.flatMap(cjDel), fsDel('perfis/' + me), ...(am.nd ? cjInis().filter(i => !cj.some(x => x.ini === i)).map(i => fsDel(`vagas/${me}_${i}`)) : []), ...(am.cod ? [fsDel('convites/' + am.cod)] : [])];
  for (let i = 0; i < w.length; i += 400) await fsCommit(w.slice(i, i + 400));
  if (unMeu()) { S.settings.un.b = 0; S.settings.u = now(); }
  dzSt().am = {u: now()}; localStorage.removeItem('shape-amigos'); dzSave();
}
// apagar a conta solta o username e os pedidos que sobraram
async function unApaga() {
  const un = unMeu(), me = amEu(); if (!un) return; const pe = await pedLe();
  await fsCommit([fsDel('nomes/' + me), fsDel('usuarios/' + un), fsDel('busca/' + me), ...pe.p.map(x => fsDel(`pedidos/${x.uid}_${me}`)), ...pe.e.map(x => fsDel(`pedidos/${me}_${x.uid}`))]);
  delete S.settings.un; unLido = '';
}
const AM_VE = 'Seus amigos veem a sua página do Perfil: nome, avatar, estampa, coleção, conquistas e números, como dias registrados e dias com a água na meta. Veem também o desafio em dupla que fazem com você e se você acompanha comida, água e movimento, para o desafio servir aos dois. O que você comeu, o seu peso e o resto do diário continuam só seus.';
function amMais() {
  openSheet(!amOn() ? `<h2>Amigos no Shape Up</h2><div style="margin-bottom:10px">O app marca desafios em dupla de 3 ou 4 dias: você escolhe um amigo ou é escolhido, sem precisar aceitar.</div>
      <div class="small muted" style="margin-bottom:14px">${AM_VE}</div>
      <div class="field"><label for="am-nome">Como seus amigos vão ver você</label><input class="input" id="am-nome" maxlength="30" autocomplete="nickname" value="${esc(meuNome())}"></div>
      <button class="btn primary wide" style="margin:12px 0 0" data-action="am-start">Começar</button>`
    : `<h2>Adicionar amigos</h2>${pedLista()}<div class="field"><label for="am-u">Nome ou username</label><div class="un-i"><input class="input" id="am-u" maxlength="31" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search"><button class="btn primary" data-action="am-busca">Procurar</button></div></div><div id="am-o"></div>
      <div class="small" style="margin:20px 0 10px">Ou chame quem ainda não usa o app:</div>
      <button class="btn soft wide" style="margin:0 0 8px" data-action="am-envia">Mandar convite</button>
      <button class="btn soft wide" style="margin:0" data-action="am-cod">Tenho um convite</button>${unMeu() ? `<div class="small" style="margin-top:14px">O seu username é <b>@${unMeu()}</b>. <button class="linkish small" data-action="un-abre">Trocar</button></div>` : ''}<div class="small muted" style="margin-top:14px">${AM_VE}</div>`);
}
async function amEnvia() {
  const c = dzSt().am.cod, text = `Bora fazer os desafios do Shape Up comigo? Abra ${AM_LINK(c)} ou, no app, vá em Perfil › Adicionar amigos › Tenho um convite e cole o código ${codTxt(c)}`;
  if (navigator.share) return navigator.share({text}).catch(() => {});
  try { await navigator.clipboard.writeText(text); toast('Convite copiado. Cole na conversa'); } catch { openSheet(`<h2>Seu convite</h2><textarea class="input" rows="5" readonly>${esc(text)}</textarea>`); }
}
function amCodSheet(v = '') {
  openSheet(`<h2>Tenho um convite</h2><div class="field"><label for="am-c">Cole o código ou a mensagem</label><input class="input" id="am-c" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-2345" value="${esc(v)}"></div>
    <div class="row" style="margin-top:14px"><button class="btn" data-action="close-sheet">Cancelar</button><div class="spacer"></div><button class="btn primary" data-action="am-ve">Continuar</button></div>`);
}
// convite que veio pelo link: espera a pessoa ter conta e cadastro prontos
const CONV_KEY = 'shape-convite';
{ const m = /[?&]amigo=([^&#]+)/i.exec(location.search), c = m && codOf('AMIGO=' + m[1]); if (c) localStorage.setItem(CONV_KEY, c); if (m) history.replaceState(null, '', location.pathname + location.hash); }
let convFora = false;
// o app da tela de início do iPhone não divide nada com o Safari, onde o link abre: mostra o código para levar para lá
const convGate = () => !S.demo && !convFora && !isStandalone() && deviceInfo().ios && !!localStorage.getItem(CONV_KEY) && acctGate() === 'login';
function renderConvite() {
  document.body.classList.add('welcome');
  view.innerHTML = `<div class="home-head"><div class="eyebrow">Shape Up</div><h1>Você recebeu um convite</h1></div>
  <section class="card"><div class="hero dz-cod">${codTxt(localStorage.getItem(CONV_KEY))}</div>
    <div style="margin:10px 0 14px">Já tem o Shape Up na tela de início? Copie o código, abra o app e vá em <b>Perfil › Adicionar amigos › Tenho um convite</b>.</div>
    <button class="btn primary wide" data-action="conv-copia">Copiar o código</button>
    <button class="btn soft wide" data-action="conv-segue" style="margin:0">Ainda não tenho o app</button></section>`;
}
function convSoon() {
  const c = localStorage.getItem(CONV_KEY);
  if (!c || S.demo || !S.settings.owner || S.settings.wiz != null || ageGate() || acctGate() || !$('#sheet').hidden || document.body.classList.contains('welcome')) return;
  localStorage.removeItem(CONV_KEY); cur.area = 'desafios'; cur.tab = 'meus'; render(); amVe(c);
}
async function amVe(txt) {
  const cod = codOf(txt); if (!cod) return toast('Esse código não parece certo. Ele tem 8 letras e números');
  if (cod === (dzSt().am || {}).cod) return toast('Esse é o seu próprio convite');
  try {
    const c = await amBusca(cod); if (c.uid === amEu()) return toast('Esse é o seu próprio convite');
    if (amCache().l.some(a => a.uid === c.uid)) { closeSheet(); return toast('Vocês já são amigos aqui'); }
    openSheet(`<h2>Adicionar ${esc(nomeOk(c.nome) || 'amigo')}?</h2><div class="small" style="margin-bottom:12px">${AM_VE}</div>
      ${amOn() ? '' : `<div class="field" style="margin-bottom:12px"><label for="am-nome2">Como seus amigos vão ver você</label><input class="input" id="am-nome2" maxlength="30" value="${esc(meuNome())}"></div>`}
      <div class="row"><button class="btn" data-action="close-sheet">Agora não</button><div class="spacer"></div><button class="btn primary" data-action="am-add" data-c="${cod}" data-u="${esc(c.uid)}">Adicionar</button></div>`);
  } catch (e) { toast('Não deu: ' + amErr(e)); }
}
async function cjNovo(uid) {
  const uids = amPar(uid), a = amCache().l.find(x => x.uid === uid), J = a && cjJan(todayISO(), a); if (!J || !J.k || !cjPode()) throw new Error('esse desafio já passou ou você já está em um');
  const x = {id: `${uids.join('_')}_${J.ini}`, uids, k: J.k, m: J.m, ini: J.ini, fim: J.fim}, p = {[amEu()]: cjMeu(x)}, novo = {currentDocument: {exists: false}};
  try { await fsCommit([fsUp('conjuntos/' + x.id, {uids, k: J.k, m: J.m, ini: J.ini, fim: J.fim, por: amEu(), p}, novo), ...uids.map(u => fsUp(`vagas/${u}_${J.ini}`, {}, novo))]); }
  catch (e) { if (!['ALREADY_EXISTS', 'FAILED_PRECONDITION'].includes(e.fs) && e.status !== 409 && e.status !== 403) throw e; await amSync().catch(() => {}); render(); throw new Error('um de vocês acabou de entrar em outro desafio'); }
  await amSync();
}
function dzAct(a, el) {
  if (a.startsWith('fs-')) return festaAct(a, el);
  if (a.startsWith('em-')) return emAct(a, el);
  const id = el.dataset.id, u = el.dataset.u;
  // botão que fala com a nuvem: trava enquanto espera, e avisa se não deu
  const vai = async (fn, ok) => { el.disabled = true; try { await fn(); closeSheet(); render(); if (ok) toast(ok); } catch (e) { el.disabled = false; toast('Não deu: ' + amErr(e)); } };
  switch (a) {
    case 'dz-go': { const p = DZ_PRIM.find(x => x.k === el.dataset.k); cur.area = p.go[0]; if (p.go[1]) cur.tab = p.go[1]; cur.date = todayISO(); localStorage.setItem('diario-area', cur.area); scrollTo(0, 0); render(); break; }
    case 'dz-pula': { const z = dzSt(), k = el.dataset.k; z.pul[k] = 1; dzTick(); dzSave(); render(); toast('Pulado', () => { delete z.pul[k]; dzSave(); render(); }); break; }
    case 'pf-nome': openSheet(`<h2>Como você quer ser chamado?</h2><div class="field"><label for="pf-n">Nome na sua estampa${amOn() ? ' e para os seus amigos' : ''}</label><input class="input" id="pf-n" maxlength="30" autocomplete="nickname" value="${esc(meuNome())}"></div>
      <button class="btn primary wide" style="margin:12px 0 0" data-action="pf-salva">Salvar</button>`); break;
    case 'pf-salva': { const n = nomeOk($('#pf-n').value), z = dzSt(); if (!n) { toast('Escreva um nome'); break; } z.nome = n; if (amOn()) Object.assign(z.am, {nome: n, u: now()}); dzSave(); closeSheet(true); render(); scrollTo(0, 0); amSoon(500); break; }
    case 'am-start': { const n = nomeOk($('#am-nome').value); if (!n) { toast('Escreva um nome'); break; } vai(() => amStart(n)).then(() => { if (amOn()) amMais(); }); break; }
    case 'am-mais': amMais(); break;
    case 'pf-cq': cqSheet(u && amCache().l.find(x => x.uid === u)); break;
    case 'am-busca': pedBusca(); break;
    case 'un-abre': unSheet(); break;
    case 'un-depois': unFora = true; render(); break;
    case 'un-ok': { const n = unLimpa($('#un-n').value), er = unErro(n); if (er) { unDiz(er, 1); break; } const g = unGate() && $('#sheet').hidden;
      el.disabled = true; unSalva(n, $('#un-b').checked).then(() => { closeSheet(true); render(); if (g) scrollTo(0, 0); else toast('Pronto: você é @' + n); amSoon(300); }, e => { el.disabled = false; if (/já tem dono/.test(e.message)) unDiz(e.message, 1); else unFalha(e); }); break; }
    case 'ped-vai': if (bsU.some(x => x.uid === u)) vai(() => pedVai(bsU.find(x => x.uid === u)), 'Pedido enviado. Quando a pessoa aceitar, ela aparece na sua lista'); break;
    case 'ped-nao': vai(() => pedNao(u), 'Recusado. A pessoa não é avisada'); break;
    case 'ped-sim': { if (amOn()) { vai(() => pedSim(u), 'Pronto: agora vocês veem os desafios um do outro'); break; }
      const x = pedMeus().find(y => y.uid === u); openSheet(`<h2>Aceitar ${esc(x ? x.nome : 'o pedido')}?</h2><div class="small" style="margin-bottom:12px">${AM_VE}</div><div class="field" style="margin-bottom:12px"><label for="am-nome2">Como seus amigos vão ver você</label><input class="input" id="am-nome2" maxlength="30" value="${esc(meuNome())}"></div><div class="row"><button class="btn" data-action="close-sheet">Agora não</button><div class="spacer"></div><button class="btn primary" data-action="ped-sim2" data-u="${esc(u)}">Aceitar</button></div>`); break; }
    case 'ped-sim2': { const n = nomeOk($('#am-nome2').value); if (!n) { toast('Escreva um nome'); break; } vai(async () => { if (!amOn()) await amStart(n); await pedSim(u); }, 'Pronto: agora vocês veem os desafios um do outro'); break; }
    case 'am-envia': amEnvia(); break;
    case 'am-cod': amCodSheet(); break;
    case 'am-ve': amVe($('#am-c').value); break;
    case 'am-add': { const n = amOn() ? '' : nomeOk($('#am-nome2').value); if (!amOn() && !n) { toast('Escreva um nome'); break; } vai(async () => { if (n) await amStart(n); await amAdd(el.dataset.c, u); }, 'Pronto: agora vocês veem os desafios um do outro'); break; }
    case 'am-abre': cur.amigo = u; window.scrollTo(0, 0); render(); break;
    case 'am-tira': openSheet(`<h2>Tirar da lista?</h2><div style="margin-bottom:12px">Vocês deixam de se ver nos desafios. O seu convite antigo para de valer.</div><div class="row"><button class="btn" data-action="close-sheet">Cancelar</button><div class="spacer"></div><button class="btn primary" data-action="am-tira2" data-u="${esc(u)}">Tirar</button></div>`); break;
    case 'am-tira2': vai(() => amTira(u), 'Pronto'); break;
    case 'pf-av': avSheet(el.dataset.y ? pqVolY : 0); break;
    case 'pf-ef': avPoe({e: meuAv().e === el.dataset.f ? '' : el.dataset.f}); break;
    case 'pq-abre': pqSheet(); break;
    case 'pq-ve': pqVe(el.dataset.k, el.dataset.f); break;
    case 'pq-usa': pqUsa(el.dataset.k, el.dataset.x); break;
    case 'pf-cor': avPoe({c: +el.dataset.c}); break;
    case 'pf-des': avPoe({f: el.dataset.f}); break;
    case 'am-perfil': openSheet(`<h2>Seu nome nos desafios</h2><div class="field"><label for="am-nome">Como seus amigos vão ver você</label><input class="input" id="am-nome" maxlength="30" value="${esc(dzSt().am.nome)}"></div>
      <button class="btn primary wide" style="margin:12px 0 8px" data-action="am-salva">Salvar</button><button class="btn wide" style="margin:0" data-action="am-sai">Sair dos desafios com amigos</button>
      <div class="small muted" style="margin-top:8px">Sair tira você da lista de todos e acaba com os desafios em dupla. Os seus continuam.</div>`); break;
    case 'am-salva': { const n = nomeOk($('#am-nome').value); if (!n) { toast('Escreva um nome'); break; } vai(async () => { dzSt().nome = n; Object.assign(dzSt().am, {nome: n, u: now()}); dzSave(); await amSync(); }, 'Salvo'); break; }
    case 'am-sai': vai(amSai, 'Você saiu'); break;
    case 'cj-novo': vai(() => cjNovo(u), 'Desafio começado'); break;
    case 'conv-copia': navigator.clipboard?.writeText(codTxt(localStorage.getItem(CONV_KEY))).then(() => toast('Código copiado'), () => toast('Segure o código para copiar')); break;
    case 'conv-segue': convFora = true; render(); break;
  }
}

/* ---------- preferências de uso e a conta (Gian 02/01/2027, prints das configurações do Duolingo) ----------
   Ficam em S.settings.exp: {som, vib, fest, dica}. Som começa desligado; o resto, ligado. O desafio em dupla fica em S.dz.am.nd.
   Vibração: o Safari do iPhone não deixa página vibrar (e desde o iOS 26.5 nem com o truque da chavinha), então a linha só aparece
   onde funciona: Android e o aplicativo, que põe o navigator.vibrate no lugar. */
const exp = k => (S.settings.exp || {})[k] ?? (k === 'emb' ? !diaryOnly() : k !== 'som'); // embalo: desligado de início para quem só registra por saúde
const podeVibrar = () => !!navigator.vibrate && (!!NAT || matchMedia('(pointer: coarse)').matches);
const vibra = ms => { if (exp('vib')) navigator.vibrate?.(ms); };
let audio = null;
// notas curtas feitas na hora, sem arquivo. 'ambient': respeita a chave de silêncio do iPhone e não para a música de outro app
function som(k) {
  if (!exp('som')) return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume();
    const t0 = audio.currentTime + .02;
    (k === 'festa' ? [523, 659, 784, 1047] : [587, 880]).forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = t0 + i * (k === 'festa' ? .11 : .07);
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.13, t + .012); g.gain.exponentialRampToValueAtTime(.0005, t + .32);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .34);
    });
  } catch { /* sem áudio neste aparelho */ }
}
const feito = () => { vibra(10); som('ok'); };
const swRow = (at, on, t, d) => `<label class="row mod-row"><input type="checkbox" ${at} ${on ? 'checked' : ''}><span><b>${t}</b>${d ? `<br><span class="small muted">${d}</span>` : ''}</span></label>`;
function expCard() {
  return `<section class="card"><h2>Experiência</h2>
    ${swRow('data-exp="som"', exp('som'), 'Efeitos sonoros', 'Ao marcar o que comeu e cumprir um desafio')}
    ${podeVibrar() ? swRow('data-exp="vib"', exp('vib'), 'Vibração', 'Um toque curto ao marcar') : ''}
    ${swRow('data-exp="fest"', exp('fest'), 'Telas de parabéns', 'Sem elas, o app só avisa embaixo')}
    ${swRow('data-exp="dica"', exp('dica'), 'Dicas', 'No máximo uma por dia, em Hoje')}
    ${swRow('data-exp="emb"', exp('emb'), 'Embalo', 'Quantos dias seguidos você registra')}
    ${amOn() && !S.demo ? swRow('id="s-dupla"', !dzSt().am.nd, 'Desafios em dupla', 'Desligado, nenhum amigo escolhe você') : ''}</section>`;
}
function expSet(k, on) {
  (S.settings.exp ||= {})[k] = on; S.settings.u = now(); save();
  if (on && k === 'som') som('festa'); if (on && k === 'vib') vibra(40);
  toast(on ? 'Ligado' : 'Desligado');
}
// uma linha que abre algo: nome, o que está valendo e a seta
const cfgRow = (act, t, v = '') => `<button class="cfg-r" data-action="${act}"><b>${t}</b><span>${v}</span><i class="seta" aria-hidden="true"></i></button>`;
const cfgLink = (href, t) => `<a class="cfg-r" href="${href}" ${/^http/.test(href) ? 'target="_blank" rel="noopener"' : ''}><b>${t}</b><span></span><i class="seta" aria-hidden="true"></i></a>`;
const CONTATO = 'contato@appshapeup.com';
function passSheet() {
  openSheet(`<h2>Mudar a senha</h2><div class="field"><label for="pw-a">Senha de agora</label><input class="input" id="pw-a" type="password" autocomplete="current-password"></div>
    <div class="field" style="margin-top:10px"><label for="pw-n">Senha nova</label><input class="input" id="pw-n" type="password" autocomplete="new-password"></div>
    <div class="small muted" style="margin-top:10px">Nos outros aparelhos, você entra de novo com a senha nova.</div>
    <button class="btn primary wide" style="margin:14px 0 8px" data-action="pass-go">Salvar</button><button class="linkish small" data-action="pass-esq">Esqueci a senha de agora</button>`);
}
function mailSheet() {
  openSheet(`<h2>Mudar o e-mail</h2><div class="field"><label for="em-n">E-mail novo</label><input class="input" id="em-n" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false"></div>
    <div class="field" style="margin-top:10px"><label for="em-p">Sua senha</label><input class="input" id="em-p" type="password" autocomplete="current-password"></div>
    <div class="small muted" style="margin-top:10px">O endereço novo recebe um link. O e-mail só muda depois de você tocar nele, e aí o app pede para entrar de novo.</div>
    <button class="btn primary wide" style="margin:14px 0 0" data-action="mail-go">Mandar o link</button>`);
}
// confirma a senha: o Firebase só muda senha e e-mail com login recente
async function acctConfirma(pass) {
  const a = acct();
  let j; try { j = await fbAuth('signInWithPassword', {email: a.email, password: pass}); } catch (e) { throw ['INVALID_LOGIN_CREDENTIALS', 'INVALID_PASSWORD'].includes(e.code) ? new Error('a senha de agora não confere') : e; }
  if (j.localId !== a.uid) throw new Error('conta diferente'); return j;
}
// guarda o passe novo sem perder o resto do que se sabe da conta
const acctPasse = j => setAcct({...acct(), id: j.idToken, rt: j.refreshToken, exp: Date.now() + ((+j.expiresIn || 3600) - 120) * 1000});
async function ctaVai(btn, lab, fn, ok) {
  const t = btn.textContent; btn.disabled = true; btn.textContent = lab;
  try { await fn(); closeSheet(); render(); toast(ok); } catch (e) { btn.disabled = false; btn.textContent = t; toast('Não deu: ' + errTxt(e)); }
}
function passGo(btn) {
  const a = $('#pw-a').value, n = $('#pw-n').value; if (!a) return toast('Escreva a senha de agora'); if (n.length < 6) return toast('Senha nova com 6 caracteres ou mais');
  return ctaVai(btn, 'Salvando…', async () => { const j = await acctConfirma(a), k = await fbAuth('update', {idToken: j.idToken, password: n}); acctPasse(k.idToken && k.refreshToken ? k : await fbAuth('signInWithPassword', {email: acct().email, password: n})); }, 'Senha mudada');
}
function mailGo(btn) {
  const n = $('#em-n').value.trim(), p = $('#em-p').value; if (!/^\S+@\S+\.\S+$/.test(n)) return toast('Escreva o e-mail novo'); if (n.toLowerCase() === (acct().email || '').toLowerCase()) return toast('Esse já é o seu e-mail'); if (!p) return toast('Escreva a sua senha');
  return ctaVai(btn, 'Mandando…', async () => {
    const j = await acctConfirma(p); acctPasse(j);
    try { await fbPost(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FB.key}`, {requestType: 'VERIFY_AND_CHANGE_EMAIL', idToken: j.idToken, newEmail: n}); } catch (e) { throw e.code === 'EMAIL_EXISTS' ? new Error('esse e-mail já tem outra conta') : e; }
  }, 'Link enviado. Veja também o spam.');
}
function passEsq(btn) { return ctaVai(btn, 'Mandando…', () => fbPost(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FB.key}`, {requestType: 'PASSWORD_RESET', email: acct().email}), 'Mandei um e-mail para criar uma senha nova. Veja também o spam.'); }

// baixar os dados: a planilha é para ler; a cópia completa tem tudo o que fica na conta
function expSheet() {
  openSheet(`<h2>Baixar meus dados</h2>
    <button class="btn primary wide" style="margin:0 0 6px" data-action="exp-csv">Planilha do diário</button><div class="small muted" style="margin-bottom:16px">Comida, água, peso e treinos, dia a dia. Abre no Excel e no Google Planilhas.</div>
    <button class="btn soft wide" style="margin:0 0 6px" data-action="exp-json">Cópia completa</button><div class="small muted">Também o plano, as receitas e as configurações, num arquivo JSON.</div>`);
}
function diarioCsv() {
  const nm = x => typeof x === 'number' ? String(Math.round(x * 10) / 10).replace('.', ',') : x ?? '';
  // texto que começa com sinal de conta viraria fórmula na planilha
  const c = x => { let t = String(nm(x)); if (typeof x === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const L = [['Data', 'Tipo', 'Item', 'Quantidade', 'Unidade', 'kcal', 'Proteína (g)', 'Carboidrato (g)', 'Gordura (g)']], ms = S.settings.meals, src = srcList();
  for (const d of Object.keys(S.days).sort()) {
    const D = S.days[d], dt = shortDateFull(d), ids = [...new Set([...ms.map(m => m.id), ...Object.keys(D.meals || {})])];
    for (const id of ids) for (const e of (D.meals || {})[id] || []) { const m = entryMacros(e), M = ms.find(x => x.id === id); L.push([dt, M ? mealShort(M) : 'Refeição', e.n || (food(e.f) || {}).n || '', e.q, 'g', m.k, m.p, m.c, m.g]); }
    if (D.water > 0) L.push([dt, 'Água', '', D.water, 'ml']);
    for (const x of src) { if (D[x.w] != null) L.push([dt, 'Peso', x.n, D[x.w], 'kg']); if (D[x.bf] != null) L.push([dt, 'Gordura corporal', x.n, D[x.bf], '%']); }
    if (D.gym) L.push([dt, 'Treino', D.gymT || '', '', '']);
    for (const x of D.cardio || []) L.push([dt, 'Aeróbico', x.t || '', x.min, 'min']);
  }
  return '\ufeff' + L.map(l => Array.from({length: 9}, (_, i) => c(l[i])).join(';')).join('\r\n');
}
async function baixa(nome, tipo, texto) {
  const f = new File([texto], nome, {type: tipo});
  // no iPhone e no Android, o compartilhar deixa escolher onde salvar; no computador, baixa direto
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({files: [f]})) {
    try { await navigator.share({files: [f]}); closeSheet(); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
  closeSheet(); toast('Arquivo baixado');
}
// quem o app usa e agradece: dados com licença que pede crédito, letras e leitores
const CREDITOS = [
  ['Tabelas de alimentos', [['TACO, 4ª edição', 'NEPA, Unicamp'], ['Tabelas de composição e de medidas', 'IBGE, POF 2008-2009'], ['FoodData Central', 'USDA'], ['Open Food Facts', 'e quem colabora com ele, licença ODbL', 'https://openfoodfacts.org']]],
  ['Letras', [['Hanken Grotesk', 'The Hanken Grotesk Project Authors, licença OFL'], ['Square Peg', 'The Square Peg Project Authors, licença OFL']]],
  ['Leitura de rótulo e código de barras', [['Tesseract.js', 'licença Apache 2.0'], ['ZXing', 'licença Apache 2.0']]]];
function credSheet() {
  openSheet(`<h2>Agradecimentos</h2><div style="margin-bottom:6px">O Shape Up usa o trabalho de todos estes. Obrigado.</div>
    ${CREDITOS.map(([t, l]) => `<h3>${t}</h3>${l.map(([n, d, u]) => `<div class="cred"><b>${u ? `<a href="${u}" target="_blank" rel="noopener">${n}</a>` : n}</b><span class="small muted">${d}</span></div>`).join('')}`).join('')}
    <button class="btn wide" data-action="close-sheet" style="margin-top:16px">Fechar</button>`);
}

/* ---------- aba Ajustes ---------- */
// configurações de cada assunto, no fim da própria aba (fechadas até tocar)
const cfgOpen = new Set();
const cfgBox = (id, inner) => `<details class="card cfg" data-cfg="${id}" ${cfgOpen.has(id) ? 'open' : ''}><summary>Configurações</summary>${inner}</details>`;
document.addEventListener('toggle', ev => {
  const d = ev.target; if (!d.dataset) return;
  if (d.dataset.cfg) d.open ? cfgOpen.add(d.dataset.cfg) : cfgOpen.delete(d.dataset.cfg);
  if (d.dataset.keep) d.open ? keepOpen.add(d.dataset.keep) : keepOpen.delete(d.dataset.keep);
  if (d.dataset.keepc) d.open ? keepOpen.delete('c:' + d.dataset.keepc) : keepOpen.add('c:' + d.dataset.keepc);
  if (d.open && d.dataset.user) { d.classList.add('anim'); delete d.dataset.user; }
}, true);
// o peso digitado já mostra o objetivo em kg por semana
document.addEventListener('input', ev => { if (ev.target.id !== 'pg-w') return; const w = num(ev.target.value); document.querySelectorAll('#pg-goal option').forEach(o => { o.textContent = goalLabel(o.value, w); }); });
document.addEventListener('click', ev => { const sm = ev.target.closest('summary'); if (sm && sm.parentElement) { sm.parentElement.classList.remove('anim'); sm.parentElement.dataset.user = '1'; } }, true);
function cfgDiet() { return `<button class="btn primary wide prefs-btn" data-action="prefs">Revisar preferências</button>
  <section class="card"><h2>Suplementos</h2>
    ${microOn() ? '<div class="small muted" style="margin-bottom:8px">Com a dose no nome (ex.: Vitamina D 2000 UI), conta nos micronutrientes.</div>' : ''}
    ${supps().map((sp, i) => `<div class="row" style="margin-bottom:6px"><input class="input" data-supp="${i}" value="${esc(sp)}">${pricesOn() ? `<input class="input supp-r" data-supp-r="${i}" inputmode="decimal" value="${suppR()[sp] ? dec(suppR()[sp]) : ''}" placeholder="R$/mês" aria-label="Quanto gasta por mês com ${esc(sp)}">` : ''}<button class="x-btn" data-action="del-supp" data-i="${i}" aria-label="Remover">×</button></div>`).join('')}
    ${pricesOn() && supps().length ? '<div class="small muted" style="margin-bottom:6px">R$/mês: quanto você gasta por mês com cada um. Entra no custo do mês do plano.</div>' : ''}
    <button class="linkish" data-action="add-supp">+ Suplemento</button></section>`; }
// fontes: renomear e tirar (só a que ainda não tem nenhuma medida)
function srcHasData(x) { return hasField(x.w) || hasField(x.bf) || (S.assess || []).some(a => srcOf(a) === x.id); }
function srcCfgHtml() {
  const L = srcList(); if (!L.length) return '';
  return `<details class="card cfg" data-cfg="body" ${cfgOpen.has('body') ? 'open' : ''}><summary>Fontes</summary><div class="cfg-sec">
    ${L.map(x => `<div class="row" style="margin-bottom:6px"><i class="dot" style="background:${srcColor(x.id)}"></i><input class="input" data-src-name="${x.id}" value="${esc(x.n)}" aria-label="Nome da fonte">${srcHasData(x) ? '<span style="width:32px"></span>' : `<button class="x-btn" data-action="src-del" data-id="${x.id}" aria-label="Remover">×</button>`}</div>`).join('')}</div></details>`;
}
function renderTrainPlan() {
  view.innerHTML = `<section class="card tp">${cfgTrainInner()}</section>`;
}
function cfgTrainInner() { const st = S.settings; return `
  <div class="cfg-sec"><h3>Aeróbico</h3><div class="grid2">
    <div class="field"><label for="s-cmin">Minutos por dia</label><input class="input" id="s-cmin" inputmode="numeric" value="${st.cardioMin || 30}"></div>
    <div class="field"><label for="s-cdays">Dias por semana</label><input class="input" id="s-cdays" inputmode="numeric" value="${st.cardioDays || 5}"></div></div></div>
  <div class="cfg-sec"><h3>Divisão de treino</h3>
    <button class="btn soft sm" data-action="tgen" style="margin-bottom:8px">${st.tplan ? 'Gerar de novo por perguntas' : 'Gerar por perguntas'}</button>

    <div class="grid2">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="field"><label>${WEEKDAYS[d]}</label><input class="input" data-split="${d}" value="${esc(st.split[d] || '')}" placeholder="descanso"></div>`).join('')}</div>
    <div class="grid2" style="margin-top:10px"><div class="field"><label for="s-start">Vale a partir de</label><input class="input" type="date" id="s-start" value="${st.splitStart || ''}"></div></div>
    <div class="field" style="margin-top:10px"><label for="s-del">Início das semanas de deload (datas separadas por vírgula)</label><textarea class="input" id="s-del" rows="2">${esc((st.deloads || []).map(shortDateFull).join(', '))}</textarea></div>
  </div>
`; }
// Ajustes em 4 seções, como a Evolução (Gian 23/12), e sem textos de explicação demais
function renderSettings() {
  const st = S.settings, t = cur.tab;
  let html = '';
  if (t === 'aparencia') html = themeCard();
  else if (t === 'acomp') html = `<section class="card"><h2>O que acompanhar</h2>
    ${MODS.map(([k, l, d]) => `<label class="row mod-row"><input type="checkbox" data-mod="${k}" ${mod(k) ? 'checked' : ''} ${k === 'micro' && !mod('diet') ? 'disabled' : ''}><span><b>${l}</b><br><span class="small muted">${d}</span></span></label>`).join('')}
    <button class="linkish small" data-action="wiz-start" style="margin-top:8px">Refazer o passo a passo</button></section>${expCard()}${NAT ? natCard() : ''}${!TREINO_PROG && mod('cardio') ? `<section class="card"><h2>Meta de aeróbico</h2><div class="grid2">
    <div class="field"><label for="s-cmin">Minutos por dia</label><input class="input" id="s-cmin" inputmode="numeric" value="${st.cardioMin || 30}"></div>
    <div class="field"><label for="s-cdays">Dias por semana</label><input class="input" id="s-cdays" inputmode="numeric" value="${st.cardioDays || 5}"></div></div>
    <div class="small muted" style="margin-top:6px">A OMS recomenda 150 a 300 min por semana de aeróbico moderado.</div></section>` : ''}`;
  else if (t === 'ajuda') html = `<section class="card"><h2>Ajuda</h2><div class="row wrap" style="gap:8px"><button class="btn soft sm" data-action="demo">Treinar com dados de mentira</button><button class="btn soft sm" data-action="guide">Ver o guia da tela</button><button class="btn soft sm" data-action="tour">Ver funcionalidades</button></div></section>
  <section class="card"><h2>Suporte</h2>${cfgLink(HELP_URL, 'Central de ajuda')}${cfgLink(`mailto:${CONTATO}?subject=${encodeURIComponent(`Comentário sobre o Shape Up (versão ${APP_V})`)}`, 'Mandar um comentário')}${cfgLink(PRIV_URL, 'Política de privacidade')}${cfgRow('creditos', 'Agradecimentos')}</section>
  <section class="card"><h2>Onde fica</h2><div class="small where">
    <div><span>Plano, metas e preços</span><b>Plano › Meu plano › Revisar preferências</b></div>
    <div><span>Suplementos</span><b>Plano › Meu plano</b></div>
    <div><span>De onde vêm os números</span><b>Plano › Meu plano, no fim</b></div>
    ${TREINO_PROG ? '<div><span>Divisão de treino e aeróbico</span><b>Treino › Plano</b></div>' : '<div><span>Marcar treino e aeróbico</span><b>Hoje › Metas do dia</b></div><div><span>Meta de aeróbico</span><b>Ajustes › Acompanhar</b></div>'}
    <div><span>Balanças e métodos de % de gordura</span><b>Evolução › Medidas</b></div></div></section>`;
  else html = `<section class="card"><h2>Sua conta</h2>
    ${acctCard()}
    ${cloud() ? cloudCard() : ''}
    <button class="linkish small" data-action="wipe" style="margin-top:12px">Apagar os dados deste aparelho</button>
  </section>
  <section class="card"><h2>Assinatura</h2>
    ${cfgRow('premium', 'Shape Up Premium', premium() ? 'Ligado' : 'Light')}
    <label class="row mod-row"><input type="checkbox" id="s-premium" ${st.premium !== false ? 'checked' : ''}><span><b>Testar com a assinatura</b><br><span class="small muted">Desligue para ver o app como ele fica sem assinatura. É só um teste, sem cobrança, e nada se perde.</span></span></label></section>
  <div class="small muted" style="margin:0 6px 20px">Versão ${APP_V}</div>`;
  view.innerHTML = html;
}
// Gian 23/12: fonte curta. O Open Food Facts fica porque a licença dele (ODbL) pede o crédito.
const shortDateFull = s => { const d = parseISO(s); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };
function parseBrDate(s) {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (m) { let y = m[3] ? +m[3] : new Date().getFullYear(); if (y < 100) y += 2000; return iso(new Date(y, +m[2] - 1, +m[1])); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s.trim())) return s.trim();
  return null;
}

// aparelho quase sem registro (acabou de começar): ao entrar, plano e configurações da conta valem
const isFresh = () => Object.values(S.days).filter(d => dayHasFood(d) || d.gym || (d.cardio || []).length).length < 3;
// junta uma cópia (da conta ou da nuvem antiga) com o que está no aparelho: vale o mais recente de cada dia, alimento, plano e configuração
function mergeData(inc, preferIncoming) {
  if (preferIncoming) { S.plan.u = 0; S.settings.u = 0; }
  let n = 0;
  for (const [d, day] of Object.entries(inc.days)) {
    if (!S.days[d] || (day.u || 0) > (S.days[d].u || 0)) { S.days[d] = day; freeToEntries(day, d); n++; }
  }
  for (const [id, f] of Object.entries(inc.foods || {})) {
    if (!S.foods[id] || (f.u_ || 0) > (S.foods[id].u_ || 0)) S.foods[id] = f;
  }
  if (inc.plan && (inc.plan.u || 0) > (S.plan.u || 0)) { S.plan = inc.plan; S.planVers = inc.planVers || []; S.plan.id = S.plan.id || 'p0'; rotatePlans(); }
  for (const x of inc.assess || []) if (!(S.assess ||= []).some(y => y.data === x.data && srcOf(y) === srcOf(x))) S.assess.push(x);
  const cs = S.settings.consent, uso = [S.settings.cardUso, (inc.settings || {}).cardUso];
  if (inc.settings && (inc.settings.u || 0) >= (S.settings.u || 0)) S.settings = Object.assign(defaultState().settings, inc.settings);
  if (cs && ((S.settings.consent || {}).at || '') < (cs.at || '')) S.settings.consent = cs;
  if (uso[0] || uso[1]) { const u = {...uso[0]}; for (const [t, v] of Object.entries(uso[1] || {})) u[t] = t in u ? Math.min(u[t], v) : v; S.settings.cardUso = u; } // usos do cardápio no Light
  // despensa: o mais novo de cada alimento; lista de compras: a mais nova inteira
  for (const [k, v] of Object.entries((inc.pantry || {}).items || {})) { const P = pantry(); if (!P.items[k] || (v.u || 0) > (P.items[k].u || 0)) { P.items[k] = v; P.u = Math.max(P.u || 0, inc.pantry.u || 0); } }
  if (inc.shop && (inc.shop.u || 0) > ((S.shop || {}).u || 0)) S.shop = inc.shop;
  // desafios: o que foi cumprido em qualquer aparelho fica; o resto vale o do aparelho mais novo
  if (inc.dz) {
    const a = S.dz, b = inc.dz, [N, V] = a && (a.u || 0) >= (b.u || 0) ? [a, b] : [b, a || {}], ok = new Set((V.cur || []).filter(c => c.ok).map(c => c.id));
    S.dz = {...N, f: {...V.f, ...N.f}, es: {...V.es, ...N.es}, pul: {...V.pul, ...N.pul}, mes: {...V.mes, ...N.mes}, cur: (N.cur || []).map(c => ok.has(c.id) ? {...c, ok: 1} : c), am: [N.am, V.am].filter(Boolean).sort((x, y) => (y.u || 0) - (x.u || 0))[0] || null, pq: pqJunta(N.pq, V.pq), em: emJunta(N.em, V.em), av: [N.av, V.av].filter(avOk).sort((x, y) => (y.u || 0) - (x.u || 0))[0]};
  }
  if (inc.planNorm) S.planNorm = 1;
  fixasFora();
  S.settings.owner = S.settings.owner || 'eu';
  return n;
}

/* ---------- nuvem: repositório privado no GitHub, um arquivo por pessoa, trancado com a senha dela ----------
   Quem cria a nuvem manda um convite (código com o repositório e a chave de acesso). Cada pessoa escolhe nome e senha:
   o arquivo dela (pessoas/<nome>.json) vai cifrado (AES-GCM, chave tirada da senha com PBKDF2), então quem tem o
   convite vê que o arquivo existe mas não lê o conteúdo. A chave fica só neste aparelho, fora do backup. Cada envio
   vira um commit: o histórico guarda todas as versões. Ao abrir o app e ao voltar para ele, junta o que veio de outro aparelho. */
const CLOUD_KEY = 'shape-nuvem', INV_PRE = 'SHAPE1.';
// declarações que sobem (function/var): save() roda antes desta parte do arquivo
function cloud() { try { return JSON.parse(localStorage.getItem('shape-nuvem')) || null; } catch { return null; } }
const setCloud = c => c ? localStorage.setItem(CLOUD_KEY, JSON.stringify(c)) : localStorage.removeItem(CLOUD_KEY);
const u8b64 = b => { let r = ''; for (let i = 0; i < b.length; i += 0x8000) r += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(r); };
const b64u8 = x => Uint8Array.from(atob(x.replace(/\s/g, '')), ch => ch.charCodeAt(0));
const b64e = str => u8b64(new TextEncoder().encode(str));
const b64d = x => new TextDecoder().decode(b64u8(x));
async function passKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256'}, base, {name: 'AES-GCM', length: 256}, true, ['encrypt', 'decrypt']);
  return u8b64(new Uint8Array(await crypto.subtle.exportKey('raw', k)));
}
const aesKey = kb64 => crypto.subtle.importKey('raw', b64u8(kb64), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function seal(c, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await aesKey(c.k), new TextEncoder().encode(text)));
  return JSON.stringify({shape: 1, salt: c.salt, iv: u8b64(iv), data: u8b64(ct)});
}
async function unseal(kb64, box) {
  const pt = await crypto.subtle.decrypt({name: 'AES-GCM', iv: b64u8(box.iv)}, await aesKey(kb64), b64u8(box.data));
  return new TextDecoder().decode(pt);
}
function ghApi(c, path, opt = {}) {
  return fetch('https://api.github.com' + path, {method: opt.method || 'GET', cache: 'no-store',
    headers: {Authorization: 'Bearer ' + c.token, Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? {'Content-Type': 'application/json'} : {})},
    body: opt.body ? JSON.stringify(opt.body) : undefined});
}
const ghErr = st => st === 401 ? 'chave de acesso inválida ou vencida' : st === 403 ? 'a chave não pode gravar nesse repositório' : st === 404 ? 'repositório não encontrado (ou a chave não tem acesso a ele)' : 'erro ' + st;
const errTxt = e => e && e.message === 'Failed to fetch' ? 'sem internet' : (e && e.message) || 'erro';
// lê o arquivo da pessoa: {sha, box} (box = conteúdo cifrado) ou {sha: null} se ainda não existe
async function cloudGet(c) {
  const path = `/repos/${c.repo}/contents/${c.path}`, r = await ghApi(c, path);
  if (r.status === 404) return {sha: null, box: null};
  if (!r.ok) throw new Error(ghErr(r.status));
  const j = await r.json();
  let text = j.content && j.encoding === 'base64' ? b64d(j.content) : null;
  if (text == null) { const r2 = await ghApi(c, path, {raw: true}); if (!r2.ok) throw new Error(ghErr(r2.status)); text = await r2.text(); }
  return {sha: j.sha, box: JSON.parse(text)};
}
var cloudBusy = null, cloudTimer = null;
// busca, abre, junta e, se o aparelho tiver algo novo, envia. Tenta de novo uma vez se outro aparelho enviou no meio.
function cloudSync(opt = {}) {
  if (S.demo) return Promise.resolve();
  const c = cloud(); if (!c) return Promise.resolve();
  if (cloudBusy) return cloudBusy.then(() => opt.again ? null : cloudSync({...opt, again: true}));
  clearTimeout(cloudTimer); cloudTimer = null;
  cloudBusy = (async () => {
    for (let tries = 0; tries < 2; tries++) {
      const {sha, box} = await cloudGet(c);
      let data = null;
      if (box) { try { data = JSON.parse(await unseal(c.k, box)); } catch { throw new Error('a senha não abre os dados da nuvem'); } }
      const before = JSON.stringify(S);
      if (data && data.days) mergeData(data, !!opt.prefer);
      const changed = JSON.stringify(S) !== before;
      if (changed) { save(); if (!document.getElementById('guide')) render(); }
      const out = JSON.stringify(S);
      if (data && JSON.stringify(data) === out) return {changed, pushed: false};
      const r = await ghApi(c, `/repos/${c.repo}/contents/${c.path}`, {method: 'PUT', body: {message: `${c.name}: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, content: b64e(await seal(c, out)), ...(sha ? {sha} : {})}});
      if (r.status === 409 || r.status === 422) continue;
      if (!r.ok) throw new Error(ghErr(r.status));
      return {changed, pushed: true};
    }
    throw new Error('outro aparelho está salvando, tente de novo');
  })().then(res => { const c2 = cloud(); if (c2) { c2.last = Date.now(); c2.err = ''; setCloud(c2); } return res; },
    e => { const c2 = cloud(); if (c2) { c2.err = errTxt(e); setCloud(c2); } throw e; })
    .finally(() => { cloudBusy = null; });
  return cloudBusy;
}
// depois de mexer em algo, envia em alguns segundos (junta várias mudanças num envio só)
function cloudSoon() { if (!cloud()) return; clearTimeout(cloudTimer); cloudTimer = setTimeout(() => { cloudTimer = null; cloudSync().catch(() => {}); }, 8000); }
const agoTxt = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'agora há pouco' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} dias`; };
const inviteCode = c => INV_PRE + b64e(JSON.stringify({r: c.repo, t: c.token})).replace(/=+$/, '');
function cloudCard() {
  const c = cloud();
  return `<h3>Nuvem do GitHub</h3>${c ? `<div class="small">Salvando sozinho como <b>${esc(c.name)}</b>, trancado com a sua senha.${c.last ? ' Última vez ' + agoTxt(c.last) + '.' : ''}</div>
    ${c.err ? `<div class="small" style="color:var(--bad)">Não consegui sincronizar: ${esc(c.err)}.</div>` : ''}
    <div class="row wrap" style="gap:8px;margin-top:8px"><button class="btn soft sm" data-action="cloud-invite">Convidar alguém</button><button class="btn sm" data-action="cloud-off">Desconectar</button></div>`
  : `<div class="small muted">Guarde uma cópia na nuvem: sincroniza sozinho entre os seus aparelhos e guarda todas as versões. Cada pessoa tem o próprio espaço, com senha.</div>
    <button class="btn soft sm" data-action="cloud-setup" style="margin-top:8px">Salvar na nuvem</button>`}`;
}
function cloudSetupSheet(mode) {
  mode = mode || (sheetCtx && sheetCtx.clMode) || 'inv';
  const keep = id => esc(($('#' + id) || {}).value || '');
  const desc = encodeURIComponent('Backup do app Shape Up');
  const nm = keep('cl-name'), pw = keep('cl-pass');
  sheetCtx = {clMode: mode};
  openSheet(`<h2>Salvar na nuvem</h2>
    <div class="seg" role="group" style="margin-bottom:12px"><button class="${mode === 'inv' ? 'on' : ''}" data-action="cl-mode" data-v="inv">Tenho um convite</button><button class="${mode === 'new' ? 'on' : ''}" data-action="cl-mode" data-v="new">Criar a nuvem</button></div>
    ${mode === 'inv' ? `<div class="field"><label for="cl-inv">Código do convite</label><input class="input" id="cl-inv" placeholder="SHAPE1.…" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="small muted" style="margin-top:4px">Quem já usa a nuvem gera o código em Ajustes › Dados › Convidar alguém.</div>`
    : `<div class="small muted" style="margin-bottom:8px">Feito uma vez só, por uma pessoa, no GitHub. Depois os outros entram com um convite.</div>
      <ol class="cloud-steps">
        <li><a href="https://github.com/new?name=shape-dados&visibility=private&description=${desc}" target="_blank" rel="noopener">Crie um repositório privado</a>. Já abre com o nome <b>shape-dados</b> e marcado como privado: é só tocar em <b>Create repository</b>.</li>
        <li><a href="https://github.com/settings/personal-access-tokens/new?name=Shape%20Up&description=${desc}&expires_in=none&contents=write" target="_blank" rel="noopener">Crie uma chave de acesso</a>. Em <b>Repository access</b>, escolha <b>Only select repositories</b> e marque <b>shape-dados</b>. A permissão <b>Contents</b> já vem em Read and write. Toque em <b>Generate token</b> e copie.</li>
      </ol>
      <div class="field"><label for="cl-token">Chave de acesso</label><input class="input" id="cl-token" type="password" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="field" style="margin-top:8px"><label for="cl-repo">Repositório</label><input class="input" id="cl-repo" value="shape-dados" autocapitalize="off" spellcheck="false"></div>`}
    <div class="grid2" style="margin-top:10px">
      <div class="field"><label for="cl-name">Seu nome</label><input class="input" id="cl-name" value="${nm}" autocomplete="given-name"></div>
      <div class="field"><label for="cl-pass">Senha da nuvem</label><input class="input" id="cl-pass" type="password" value="${pw}" autocomplete="new-password"></div>
    </div>
    <div class="small muted" style="margin-top:6px">Use o mesmo nome e a mesma senha em todos os seus aparelhos. Sem a senha ninguém abre os seus dados, nem quem criou a nuvem. Se esquecer, não tem como recuperar.</div>
    <button class="btn primary wide" data-action="cloud-connect" style="margin-top:12px">Conectar</button>`);
}
async function cloudConnect() {
  const v = id => (($('#' + id) || {}).value || '').trim();
  const name = v('cl-name'), pass = ($('#cl-pass') || {}).value || '';
  let token, repo;
  if (sheetCtx && sheetCtx.clMode === 'new') { token = v('cl-token'); repo = v('cl-repo').replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/$/g, '') || 'shape-dados'; if (!token) return toast('Cole a chave de acesso'); }
  else { const code = v('cl-inv').replace(/\s/g, ''); try { const j = JSON.parse(b64d(code.replace(INV_PRE, ''))); token = j.t; repo = j.r; } catch { return toast('Código de convite inválido'); } if (!code.startsWith(INV_PRE) || !token || !repo) return toast('Código de convite inválido'); }
  if (!name) return toast('Escreva seu nome');
  if (pass.length < 6) return toast('Senha com 6 caracteres ou mais');
  const btn = $('[data-action=cloud-connect]'); btn.disabled = true; btn.textContent = 'Conectando…';
  try {
    const c = {token, repo, name, path: `pessoas/${slug(name) || 'pessoa'}.json`};
    if (!repo.includes('/')) { const u = await ghApi(c, '/user'); if (!u.ok) throw new Error(ghErr(u.status)); c.repo = (await u.json()).login + '/' + repo; }
    const r = await ghApi(c, '/repos/' + c.repo); if (!r.ok) throw new Error(ghErr(r.status));
    if (!(await r.json()).private) throw new Error('esse repositório é público. Use um privado');
    const {box} = await cloudGet(c);
    if (box) {
      c.salt = box.salt; c.k = await passKey(pass, b64u8(box.salt));
      try { await unseal(c.k, box); } catch { throw new Error('senha errada, ou esse nome já é de outra pessoa'); }
    } else { c.salt = u8b64(crypto.getRandomValues(new Uint8Array(16))); c.k = await passKey(pass, b64u8(c.salt)); }
    setCloud(c);
    const res = await cloudSync({prefer: !!box && isFresh()});
    closeSheet(); render();
    toast(res && res.changed ? 'Conectado: trouxe os seus dados da nuvem' : 'Conectado: seus dados estão na nuvem');
  } catch (e) {
    setCloud(null); btn.disabled = false; btn.textContent = 'Conectar';
    toast('Não deu: ' + errTxt(e));
  }
}

/* ---------- conta (Firebase): entrar com Google ou com e-mail e senha ----------
   Gian 28/12: todo mundo entra; sem conta o app não abre (acctGate).
   Sem SDK: login pela API REST do Firebase Auth e dados no Firestore (REST). Cada pessoa só lê e grava
   users/<uid>/parts/<parte> (regra no console do Firebase). Partes: 'base' (tudo menos os dias) e 'd-AAAA-MM'
   (os dias de um mês). Junta por dia: vale o mais novo. O login fica só neste aparelho, fora do backup.
   Quem já usava sem conta não perde nada: ao entrar, o que está no aparelho sobe para a conta.
   'shape-dono' diz de que conta são os dados do aparelho e se falta subir algo: outra pessoa que entra aqui não os leva. */
const FB = {key: 'AIzaSyDdpP1GSOsFTFbnJ-mKTtVCpWaN5VnSemM', project: 'shape-app-60c03', google: '842161832326-kvd1h8o5503g0bpf1532iche1sp45djf.apps.googleusercontent.com',
  // login do Google dentro do aplicativo de iPhone: cliente OAuth do tipo iOS, do mesmo projeto. Vazio = o botão não aparece lá
  googleIos: ''};
const FB_REDIR = location.hostname === 'gianmariaparadisi.github.io' ? 'https://gianmariaparadisi.github.io/shape/' : location.origin + location.pathname;
function acct() { try { return JSON.parse(localStorage.getItem('shape-conta')) || null; } catch { return null; } }
function setAcct(a) { a ? localStorage.setItem('shape-conta', JSON.stringify(a)) : localStorage.removeItem('shape-conta'); }
// o que falta para usar o app: 'consent' (concordar), 'first' (a primeira ida para a conta não terminou) ou 'login'
function acctGate() {
  if (S.demo) return '';
  const a = acct(); if (!a || a.out) return 'login';
  return !consentOk() ? 'consent' : a.first && !a.later ? 'first' : '';
}
const DONO_KEY = 'shape-dono';
function dono() { try { return JSON.parse(localStorage.getItem(DONO_KEY)) || null; } catch { return null; } }
function setDono(d) { d ? localStorage.setItem(DONO_KEY, JSON.stringify(d)) : localStorage.removeItem(DONO_KEY); }
function donoDirty() { const d = dono(); if (d && !d.dirty) { d.dirty = 1; setDono(d); } }
const FB_ERR = {EMAIL_EXISTS: 'esse e-mail já tem conta. Toque em Entrar', EMAIL_NOT_FOUND: 'e-mail ou senha errados', INVALID_PASSWORD: 'e-mail ou senha errados',
  INVALID_LOGIN_CREDENTIALS: 'e-mail ou senha errados', INVALID_EMAIL: 'e-mail inválido', MISSING_PASSWORD: 'escreva a senha', WEAK_PASSWORD: 'senha com 6 caracteres ou mais',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'muitas tentativas. Espere alguns minutos', USER_DISABLED: 'essa conta foi desativada', TOKEN_EXPIRED: 'entre de novo na sua conta',
  INVALID_REFRESH_TOKEN: 'entre de novo na sua conta', USER_NOT_FOUND: 'entre de novo na sua conta', INVALID_ID_TOKEN: 'entre de novo na sua conta',
  CREDENTIAL_TOO_OLD_LOGIN_AGAIN: 'entre de novo na sua conta e repita',
  OPERATION_NOT_ALLOWED: 'esse jeito de entrar não está ligado', INVALID_IDP_RESPONSE: 'o login não foi confirmado. Tente de novo'};
async function fbPost(url, body, form) {
  const r = await fetch(url, {method: 'POST', headers: {'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', 'X-Firebase-Locale': 'pt-BR'}, body: form ? body : JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const code = ((j.error && j.error.message) || '').split(/[ :]/)[0]; const e = new Error(FB_ERR[code] || 'algo falhou. Tente de novo'); e.code = code; throw e; }
  return j;
}
const fbAuth = (op, body) => fbPost(`https://identitytoolkit.googleapis.com/v1/accounts:${op}?key=${FB.key}`, {...body, returnSecureToken: true});
function acctIn(j, how) {
  if (j.needConfirmation || !j.idToken) throw new Error('esse e-mail já tem conta no Shape Up. Entre do jeito que você entrou da primeira vez');
  const a = {uid: j.localId, email: j.email || '', name: j.displayName || j.fullName || '', how, id: j.idToken, rt: j.refreshToken, exp: Date.now() + ((+j.expiresIn || 3600) - 120) * 1000};
  setAcct(a); return a;
}
// entrou: se os dados daqui são de outra conta, saem do aparelho antes (estão guardados na conta deles)
let pendIn = null;
async function acctEnter(j, how) {
  const d = dono();
  if (j.idToken && !j.needConfirmation && d && d.uid !== j.localId) {
    if (d.dirty) { pendIn = {j, how}; switchSheet(d, j); const e = new Error('outra conta'); e.cancelou = true; throw e; }
    return acctSwitch(j, how);
  }
  const a = acctIn(j, how); a.first = 1; setAcct(a);
  await acctFirst();
}
function acctSwitch(j, how) { const a = acctIn(j, how); a.first = 1; return wipeLocal(a); }
function switchSheet(d, j) {
  openSheet(`<h2>Este aparelho tem dados de outra conta</h2>
    <div style="margin-bottom:12px">As últimas mudanças de <b>${esc(d.label || 'outra conta')}</b> ainda não foram salvas na conta dela. Entre com ela para não perder.</div>
    <button class="btn primary wide" data-action="close-sheet">Entrar com ${esc(d.label || 'a outra conta')}</button>
    <button class="btn soft wide" style="margin-top:8px" data-action="acct-switch">Apagar essas mudanças e entrar com ${esc(j.email || 'esta conta')}</button>`);
}
// o passe do login vale 1 h: renova sozinho com o refresh token
async function fbToken(force) {
  const a = acct(); if (!a) throw new Error('sem conta');
  if (!force && a.id && a.exp > Date.now()) return a.id;
  try {
    const j = await fbPost(`https://securetoken.googleapis.com/v1/token?key=${FB.key}`, 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(a.rt), true);
    const b = acct() || a; Object.assign(b, {id: j.id_token, rt: j.refresh_token, exp: Date.now() + ((+j.expires_in || 3600) - 120) * 1000, out: 0}); setAcct(b); return b.id;
  } catch (e) { if (/TOKEN|REFRESH|USER_/.test(e.code || '')) { const b = acct(); if (b) { b.out = 1; setAcct(b); } } throw e; }
}
const FS_DOCS = `projects/${FB.project}/databases/(default)/documents`;
async function fsReq(path, opt = {}, retry) {
  const tok = await fbToken();
  const r = await fetch(`https://firestore.googleapis.com/v1/${FS_DOCS}${path}`, {method: opt.method || 'GET', cache: 'no-store',
    headers: {Authorization: 'Bearer ' + tok, ...(opt.body ? {'Content-Type': 'application/json'} : {})}, body: opt.body ? JSON.stringify(opt.body) : undefined});
  if (r.status === 401 && !retry) { await fbToken(true); return fsReq(path, opt, true); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(r.status === 403 ? 'a conta não tem permissão' : r.status === 429 ? 'muitos acessos hoje, tento mais tarde' : 'erro ' + r.status); e.status = r.status; e.fs = j.error && j.error.status; throw e; }
  return j;
}
// lê todas as partes da conta: {parte: {json, t (hora da última gravação)}}
async function acctGet(a) {
  const out = {}; let pg = '';
  do {
    const j = await fsReq(`/users/${a.uid}/parts?pageSize=300${pg ? '&pageToken=' + encodeURIComponent(pg) : ''}`);
    for (const d of j.documents || []) out[d.name.split('/').pop()] = {json: (d.fields && d.fields.json && d.fields.json.stringValue) || '', t: d.updateTime};
    pg = j.nextPageToken || '';
  } while (pg);
  return out;
}
// apaga da conta os registros e as cópias
async function acctClear(a) {
  const del = Object.keys(await acctGet(a)).map(k => `parts/${k}`); let pg = '';
  do {
    const j = await fsReq(`/users/${a.uid}/copias?pageSize=300&mask.fieldPaths=u${pg ? '&pageToken=' + encodeURIComponent(pg) : ''}`);
    for (const d of j.documents || []) del.push('copias/' + d.name.split('/').pop());
    pg = j.nextPageToken || '';
  } while (pg);
  for (let i = 0; i < del.length; i += 400) await fsReq(':commit', {method: 'POST', body: {writes: del.slice(i, i + 400).map(k => ({delete: `${FS_DOCS}/users/${a.uid}/${k}`}))}});
}
// divide os dados do aparelho: base (tudo menos os dias) e um pedaço por mês
function acctParts() {
  const {days, ...rest} = S, parts = {base: JSON.stringify(rest)}, by = {};
  for (const d of Object.keys(days || {}).sort()) (by['d-' + d.slice(0, 7)] ||= {})[d] = days[d];
  for (const [k, v] of Object.entries(by)) parts[k] = JSON.stringify(v);
  return parts;
}
var acctBusy = null, acctTimer = null;
// busca a conta, junta com o aparelho e grava só as partes que mudaram. Se outro aparelho gravou no meio, tenta de novo.
function acctSync(opt = {}) {
  if (S.demo) return Promise.resolve();
  if (!consentOk()) return Promise.resolve(null);
  const a = acct(); if (!a || a.out) return Promise.resolve(null);
  if (acctBusy) return acctBusy.then(() => opt.again ? null : acctSync({...opt, again: true}));
  clearTimeout(acctTimer); acctTimer = null;
  const prefer = opt.prefer || (a.first && isFresh());
  acctBusy = (async () => {
    let n = 0; const mine = () => setDono({uid: a.uid, label: a.email || a.name || '', dirty: saveN === n ? 0 : 1});
    for (let tries = 0; tries < 3; tries++) {
      const rem = await acctGet(a);
      let inc = null; const days = {};
      if (rem.base) { try { inc = JSON.parse(rem.base.json); } catch {} }
      for (const [k, p] of Object.entries(rem)) if (k.startsWith('d-')) { try { Object.assign(days, JSON.parse(p.json)); } catch {} }
      const had = !!inc || Object.keys(days).length > 0, before = JSON.stringify(S);
      // conta com dados e aparelho com outros, de quem usava sem conta: guarda na conta uma cópia do aparelho antes de juntar
      if (tries === 0 && had && a.first && !dono() && S.settings.owner && S.settings.wiz == null) {
        const t = Date.now();
        await fsReq(':commit', {method: 'POST', body: {writes: Object.entries(acctParts()).map(([k, json]) => ({update: {name: `${FS_DOCS}/users/${a.uid}/copias/${t}-${k}`, fields: {json: {stringValue: json}, u: {integerValue: String(t)}}}}))}});
      }
      if (had) mergeData({...(inc || {}), days}, !!prefer);
      const changed = JSON.stringify(S) !== before;
      if (changed) { save(); clearTimeout(acctTimer); acctTimer = null; if (!document.getElementById('guide')) render(); }
      // aparelho ainda na tela de boas-vindas: só traz da conta, não grava nada
      if (!S.settings.owner) return {changed, had, pushed: 0};
      if (tries === 0) await commPush(a).catch(() => {});
      n = saveN; const loc = acctParts(), writes = [];
      if (loc.base.length > 1000000) throw new Error('dados grandes demais para a conta');
      for (const [k, json] of Object.entries(loc)) {
        if (rem[k] && rem[k].json === json) continue;
        writes.push({update: {name: `${FS_DOCS}/users/${a.uid}/parts/${k}`, fields: {json: {stringValue: json}, u: {integerValue: String(Date.now())}}},
          currentDocument: rem[k] ? {updateTime: rem[k].t} : {exists: false}});
      }
      if (!writes.length) { mine(); return {changed, had, pushed: 0}; }
      try { await fsReq(':commit', {method: 'POST', body: {writes}}); }
      catch (e) { if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(e.fs) || e.status === 409) continue; throw e; }
      mine(); return {changed, had, pushed: writes.length};
    }
    throw new Error('outro aparelho está salvando, tente de novo');
  })().then(res => { const b = acct(); if (b) { const f = b.first; delete b.first; delete b.later; b.last = Date.now(); b.err = ''; setAcct(b); if (f) render(); } return res; },
    e => { const b = acct(); if (b) { b.err = errTxt(e); setAcct(b); } throw e; })
    .finally(() => { acctBusy = null; });
  return acctBusy;
}
// depois de mexer em algo, grava em alguns segundos (junta várias mudanças numa gravação só)
function acctSoon() { const a = acct(); if (!a || a.out || !consentOk()) return; clearTimeout(acctTimer); acctTimer = setTimeout(() => { acctTimer = null; acctSync().catch(() => {}); }, 6000); }
// logo depois de entrar: aparelho quase vazio recebe plano e configurações da conta; o resto junta por dia.
// O app só abre quando isso termina (tela renderFirst), para nada novo passar por cima do que está na conta.
let firstErr = '';
async function acctFirst() {
  firstErr = ''; closeSheet(true); render(); scrollTo(0, 0);
  if (!consentOk()) return;
  let res;
  try { res = await acctSync(); } catch (e) { firstErr = errTxt(e); render(); return; }
  render();
  if (acct() && !acct().out) toast(res && res.changed ? 'Pronto: trouxe os seus dados da conta' : !S.settings.owner ? 'Conta nova: toque em Começar para montar o app' : 'Pronto: seus dados estão guardados na sua conta');
}
function renderFirst() {
  document.body.classList.add('welcome');
  const a = acct() || {}, loc = hasLocalData();
  view.innerHTML = `<div class="home-head"><div class="eyebrow">Sua conta</div><h1>${firstErr ? 'Ainda não deu' : loc ? 'Salvando seus dados' : 'Buscando seus dados'}</h1><div class="muted">${esc(a.email || a.name || '')}</div></div>
  <section class="card">${firstErr ? `<div style="margin-bottom:12px">Não consegui falar com a sua conta: ${esc(firstErr)}.${loc ? ' Seus dados continuam neste aparelho.' : ''}</div>
    <button class="btn primary wide" data-action="first-retry">Tentar de novo</button>
    ${loc ? '<button class="btn soft wide" style="margin-top:8px" data-action="first-later">Usar agora e salvar depois</button>' : ''}
    <button class="linkish small" style="margin-top:10px" data-action="acct-out">Sair da conta</button>`
    : `<div>${loc ? 'O que está neste aparelho está indo para a sua conta. Nada é apagado.' : 'Só um instante.'}</div>`}</section>`;
}
// sair: salva o que falta antes. Os dados ficam no aparelho, fechados até alguém entrar
async function acctLeave() {
  toast('Saindo…');
  try { await acctSync(); } catch { /* sem internet: fica marcado que falta subir */ }
  const d = dono(), ok = d && !d.dirty, loc = hasLocalData();
  clearTimeout(acctTimer); acctTimer = null;
  setAcct(null); firstErr = ''; cur.area = 'hoje'; closeSheet(true); render(); scrollTo(0, 0); if (NAT) natRemind().catch(() => {});
  toast(ok || !loc ? 'Saiu da conta. Seus dados estão guardados nela.' : 'Saiu da conta. As últimas mudanças estão neste aparelho e sobem quando você entrar de novo.');
}
// Google: vai para a tela de login do Google e volta para cá com o id_token no endereço (#id_token=…)
function googleLogin() {
  if (NAT) return natLogin('google');
  const st = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('shape-conta-g', st);
  const q = new URLSearchParams({client_id: FB.google, redirect_uri: FB_REDIR, response_type: 'id_token', scope: 'openid email profile', nonce: st, state: st, prompt: 'select_account'});
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}
async function googleBack(g) {
  const st = localStorage.getItem('shape-conta-g'); localStorage.removeItem('shape-conta-g');
  if (g.err) { localStorage.removeItem('shape-conta-del'); if (g.err !== 'access_denied') toast('Não deu para entrar com o Google: ' + g.err); return; }
  if (!g.tok || (st && g.st !== st)) { toast('O login do Google não conferiu. Tente de novo.'); return; }
  toast('Entrando…');
  try {
    const j = await fbAuth('signInWithIdp', {postBody: 'id_token=' + encodeURIComponent(g.tok) + '&providerId=google.com', requestUri: FB_REDIR, returnIdpCredential: true});
    if (localStorage.getItem('shape-conta-del')) { localStorage.removeItem('shape-conta-del'); if (acct() && acct().uid !== j.localId) throw new Error('essa é outra conta. Use a mesma com que você entrou'); acctIn(j, 'google'); render(); acctDelSheet(); return; }
    await acctEnter(j, 'google');
  } catch (e) { if (e && e.cancelou) return; render(); toast('Não deu para entrar: ' + errTxt(e)); }
}
// ---------- apagar a conta (a Apple exige dentro do app; vale também no site) ----------
// O Firebase só apaga com login recente (5 min). A hora do login está no próprio passe (auth_time).
function loginAge() { try { return Date.now() / 1000 - JSON.parse(atob(acct().id.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).auth_time; } catch { return 1e9; } }
function acctDelSheet() {
  const a = acct(); if (!a) return;
  openSheet(`<h2>Apagar a conta</h2>
    <div style="margin-bottom:10px">Isso apaga da nuvem a conta <b>${esc(a.email || a.name || '')}</b> e tudo o que está guardado nela. Não dá para desfazer.</div>
    <div class="small muted" style="margin-bottom:10px">Os alimentos que você compartilhou continuam na busca, sem o seu nome.</div>
    <label class="row mod-row"><input type="checkbox" id="del-local"><span>Apagar também os dados deste aparelho</span></label>
    ${a.how === 'email' ? '<div class="field" style="margin-top:10px"><label for="del-pass">Senha, para confirmar</label><input class="input" id="del-pass" type="password" autocomplete="current-password"></div>' : ''}
    <div class="row" style="margin-top:14px"><button class="btn" data-action="close-sheet">Cancelar</button><div class="spacer"></div><button class="btn primary" data-action="acct-del-go">Apagar a conta</button></div>`);
}
async function acctDelete() {
  const a = acct(); if (!a) return;
  const local = !!($('#del-local') || {}).checked, btn = $('[data-action=acct-del-go]');
  const busy = on => { if (btn) { btn.disabled = on; btn.textContent = on ? 'Apagando…' : 'Apagar a conta'; } };
  try {
    let code = null;
    if (a.how === 'email') {
      const pass = ($('#del-pass') || {}).value || ''; if (!pass) return toast('Escreva a senha para confirmar');
      busy(true);
      const j = await fbAuth('signInWithPassword', {email: a.email, password: pass});
      if (j.localId !== a.uid) throw new Error('conta diferente');
      acctIn(j, 'email');
    } else if (NAT) {
      busy(true);
      // o login de novo confirma quem é e, na Apple, dá o código que desfaz a autorização do app
      const r = await NAT.entrar(a.how, a.how === 'google' ? FB.googleIos : ''), j = await natIdp(a.how, r);
      if (j.localId !== a.uid) throw new Error('essa é outra conta. Use a mesma com que você entrou');
      acctIn(j, a.how); code = r.codigo;
    } else if (loginAge() > 240) {
      localStorage.setItem('shape-conta-del', '1'); googleLogin(); return; // volta do Google e abre esta folha de novo
    }
    busy(true);
    clearTimeout(acctTimer); acctTimer = null; if (acctBusy) await acctBusy.catch(() => {});
    if (amOn()) await amSai();
    await unApaga();
    await acctClear(a);
    const idToken = await fbToken();
    if (a.how === 'apple' && code) await fbPost(`https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${FB.key}`, {providerId: 'apple.com', tokenType: 'CODE', token: code, idToken}).catch(() => {});
    await fbAuth('delete', {idToken});
    setAcct(null); setDono(null);
    delete S.settings.consent; S.settings.u = now(); save(); // apagar a conta retira o consentimento: entrar de novo pede outra vez
    if (local) return wipeLocal();
    cur.area = 'hoje'; closeSheet(true); render(); toast('Conta apagada. Os dados deste aparelho continuam aqui e vão para a próxima conta em que você entrar.');
  } catch (e) { busy(false); if (!(e && e.cancelou)) toast('Não deu: ' + errTxt(e)); }
}
function wipeSheet() {
  const a = acct();
  openSheet(`<h2>Apagar os dados deste aparelho</h2>
    <div style="margin-bottom:12px">Some daqui tudo o que você registrou e montou${a ? ', e você sai da conta. O que está na sua conta continua lá' : ''}. Não dá para desfazer.${!a && !dono() ? ' Estes dados não estão em nenhuma conta.' : ''}</div>
    <div class="row"><button class="btn" data-action="close-sheet">Cancelar</button><div class="spacer"></div><button class="btn primary" data-action="wipe-go">Apagar</button></div>`);
}
// antes de apagar, salva na conta o que falta; se não der, avisa e só apaga se a pessoa confirmar
async function wipeGo(force) {
  if (!force && (acct() || (dono() || {}).dirty)) {
    if (acct()) toast('Salvando na conta…');
    try { await acctSync(); } catch { /* confere abaixo */ }
    if ((dono() || {dirty: 1}).dirty) {
      openSheet(`<h2>Falta salvar na conta</h2><div style="margin-bottom:12px">Não consegui salvar as últimas mudanças na sua conta. Se apagar agora, elas se perdem.</div>
        <button class="btn primary wide" data-action="close-sheet">Não apagar</button>
        <button class="btn soft wide" style="margin-top:8px" data-action="wipe-force">Apagar mesmo assim</button>`);
      return;
    }
  }
  return wipeLocal();
}
// keep: conta que fica (troca de conta neste aparelho)
async function wipeLocal(keep) {
  clearTimeout(acctTimer); clearTimeout(cloudTimer); clearTimeout(natTimer); acctTimer = cloudTimer = natTimer = null;
  wiped = true; S = defaultState(); S.demo = true; // nada volta a ser gravado até recarregar
  for (const k of [STORE_KEY, CLOUD_KEY, COMM_KEY, NAT_KEY, DONO_KEY, 'shape-conta', 'shape-conta-g', 'shape-conta-ask', 'shape-conta-del', 'diario-area', 'diario-evo-last', 'shape-amigos', 'shape-dz-novo', 'shape-frutas', 'shape-dupla-fora']) localStorage.removeItem(k);
  if (keep) setAcct(keep);
  if (NAT) { await NAT.apagar().catch(() => {}); await NAT.lembretes([]).catch(() => {}); }
  location.reload();
}

/* ---------- aplicativo de iPhone: lembretes, app Saúde e login (o código do aparelho fica em iphone/) ----------
   As escolhas ficam só neste aparelho (NAT_KEY), fora do backup: {lemb, le, esc, env: {data: {id: valor}}, imp: {}, vis: {}}. */
var natTimer = null, natBusy = null;
const NAT_KEY = 'shape-celular';
function natCfg() { try { return JSON.parse(localStorage.getItem(NAT_KEY)) || {}; } catch { return {}; } }
function setNat(fn) { const c = natCfg(); fn(c); localStorage.setItem(NAT_KEY, JSON.stringify(c)); return c; }
// depois de salvar: copia os dados para um arquivo do app (o iPhone pode limpar o armazenamento da tela) e refaz lembretes e Saúde
function natSoon() { if (!NAT || S.demo) return; clearTimeout(natTimer); natTimer = setTimeout(natFlush, 1500); }
function natFlush() {
  clearTimeout(natTimer); natTimer = null;
  if (!NAT || S.demo || !S.settings.owner) return;
  NAT.guardar(JSON.stringify(S)).catch(() => {});
  natRemind().catch(() => {});
  natHealth().catch(() => {});
}
// lembretes: 15 min depois de cada refeição ainda por marcar, de hoje e dos próximos 4 dias (abrir o app refaz a lista;
// quem para de usar deixa de receber). O texto não diz o que a pessoa come: aparece na tela bloqueada.
function natReminders(at = new Date()) {
  if (!mod('diet')) return [];
  const out = [], t0 = iso(at);
  for (let i = 0; i < 5; i++) {
    const date = addDays(t0, i), day = getDay(date), cut = i ? -1 : startCut(date);
    for (const m of S.settings.meals) {
      const mt = mealTime(m); if (mt == null) continue;
      const planned = ((S.plan.meals || {})[m.id] || []).length > 0;
      if (planned ? !mealWaits(day, m, cut) : (day.meals[m.id] || []).length) continue;
      const a = (day.ask || {})[m.id]; if (a && a.s === 'ate') continue;
      const d = parseISO(date); d.setHours(0, Math.max(mt + ASK_AFTER, a ? a.t : 0), 0, 0);
      if (d > at) out.push({id: +(date.slice(5).replace('-', '') + String(S.settings.meals.indexOf(m)).padStart(2, '0')), quando: d.getTime(), titulo: `${mealShort(m)}, ${hm(mt)}`, texto: 'Já comeu? Toque para marcar.'});
    }
  }
  return out.slice(0, 60); // o iPhone guarda no máximo 64
}
async function natRemind() { await NAT.lembretes(natCfg().lemb && !ageGate() && !acctGate() ? natReminders() : []); }

// o que vai para o app Saúde num dia: {id: [tipo, valor, minuto do dia]}. A fonte 'saude' veio de lá e não volta
function natDayOut(date) {
  const x = S.days[date], out = {}; if (!x) return out;
  const put = (k, tipo, v, min) => { if (v > 0) out[`shape.${date}.${k}`] = [tipo, Math.round(v * 10) / 10, min]; };
  // pelas refeições do dia, não pelas de agora: quem mudou de plano hoje tem registro numa refeição que já saiu da lista
  for (const id of Object.keys(x.meals || {})) {
    const m = S.settings.meals.find(y => y.id === id), t = mealTotal({...x, meals: x.meals || {}}, id), at = (m && mealTime(m)) ?? 720;
    put(id + '.k', 'energia', t.k, at); put(id + '.p', 'proteina', t.p, at); put(id + '.c', 'carbo', t.c, at); put(id + '.g', 'gordura', t.g, at);
  }
  put('agua', 'agua', x.water, 720);
  const own = srcList().filter(s => s.id !== 'saude'), w = own.find(s => x[s.w] != null), bf = own.find(s => x[s.bf] != null);
  if (w) put('peso', 'peso', x[w.w], 420);
  if (bf) put('bf', 'percentual', x[bf.bf], 420);
  return out;
}
async function natSend() {
  const env = natCfg().env || {}, t = todayISO(), itens = [], remover = [], vals = {};
  for (let i = 0; i < 7; i++) {
    const date = addDays(t, -i), cur = natDayOut(date), old = env[date] || {};
    for (const [id, [tipo, valor, min]] of Object.entries(cur)) {
      if (old[id] === valor) continue;
      const d = parseISO(date); d.setHours(0, min, 0, 0);
      itens.push({id, tipo, valor, quando: Math.min(d.getTime(), Date.now())}); vals[id] = [date, valor];
    }
    for (const id of Object.keys(old)) if (!cur[id]) { remover.push(id); vals[id] = [date, null]; }
  }
  if (!itens.length && !remover.length) return;
  const {feitos = []} = await NAT.saudeGravar(itens, remover);
  setNat(c => {
    const e = c.env ||= {};
    for (const id of feitos) if (vals[id]) { const [date, v] = vals[id]; if (v == null) delete (e[date] || {})[id]; else (e[date] ||= {})[id] = v; }
    for (const d of Object.keys(e)) if (d < addDays(t, -7)) delete e[d];
  });
}
// traz peso, % de gordura e treinos de outros apps (balança, relógio). Entram na fonte "App Saúde" e nunca por cima do que a pessoa digitou
async function natPull() {
  const c0 = natCfg(), since = parseISO(addDays(todayISO(), c0.lido ? -7 : -30)), r = await NAT.saudeLer(since.getTime());
  if (S.demo) return;
  const imp = {...(c0.imp || {})}, vis = {...(c0.vis || {})}; let n = 0;
  const last = {}; for (const [k, f] of [['peso', 'w'], ['percentual', 'bf']]) for (const x of [...(r[k] || [])].sort((a, b) => a.quando - b.quando)) last[iso(new Date(x.quando)) + '|' + f] = Math.round(x.valor * 10) / 10;
  if (Object.keys(last).length && !srcList().some(s => s.id === 'saude') && srcList().length < MAX_SRC && mod('body')) srcEdit(l => l.push({id: 'saude', n: 'App Saúde', w: 'w_saude', bf: 'bf_saude'}));
  if (srcList().some(s => s.id === 'saude')) for (const [k, v] of Object.entries(last)) {
    const [date, f] = k.split('|'), fld = f + '_saude', now0 = (S.days[date] || {})[fld];
    if (now0 === v || (k in imp ? now0 !== imp[k] : now0 != null)) continue; // igual, corrigido ou apagado pela pessoa
    editDay(date, d => { d[fld] = v; }); imp[k] = v; n++;
  }
  for (const x of r.treinos || []) {
    if (vis[x.id]) continue;
    const date = iso(new Date(x.quando)), day = getDay(date), min = Math.round(x.min);
    if (x.forca) {
      if (!mod('gym')) continue;
      if (day.gym == null) { const pt = plannedTraining(date); editDay(date, d => { d.gym = true; d.gymS = 1; d.gymT ||= pt && GYM_TYPES.includes(pt.label) ? pt.label : 'Outro'; }); n++; }
    } else {
      if (!mod('cardio')) continue;
      // já anotou à mão um aeróbico de duração parecida: é o mesmo
      if (min >= 5 && !(day.cardio || []).some(c => Math.abs(c.min - min) <= Math.max(5, min * .2))) { editDay(date, d => (d.cardio ||= []).push({id: uid(), t: x.nome, min, s: 1})); n++; }
    }
    vis[x.id] = Date.now();
  }
  for (const [k, t] of Object.entries(vis)) if (Date.now() - t > 60 * 864e5) delete vis[k];
  for (const k of Object.keys(imp)) if (k.slice(0, 10) < addDays(todayISO(), -60)) delete imp[k];
  setNat(c => { c.lido = 1; c.imp = imp; c.vis = vis; });
  if (n) renderIdle();
}
function natHealth() {
  if (natBusy) return natBusy;
  const c = natCfg(); if (!NAT || S.demo || ageGate() || acctGate() || !(c.le || c.esc)) return Promise.resolve();
  natBusy = (async () => { if (c.le) await natPull(); if (natCfg().esc) await natSend(); })().finally(() => { natBusy = null; });
  return natBusy;
}
function natCard() {
  const c = natCfg(), row = (k, t, d) => `<label class="row mod-row"><input type="checkbox" data-nat="${k}" ${c[k] ? 'checked' : ''}><span><b>${t}</b><br><span class="small muted">${d}</span></span></label>`;
  return `<section class="card"><h2>Lembretes</h2>${row('lemb', 'Refeições', '15 minutos depois do horário, se ainda não marcou')}</section>
  <section class="card"><h2>App Saúde</h2>${row('le', 'Trazer peso e treinos', 'da balança, do relógio e de outros apps')}${row('esc', 'Enviar para o Saúde', 'refeições, água, peso e % de gordura')}
    <div class="small muted" style="margin-top:8px">O que vem do Saúde só é usado aqui para o seu acompanhamento${acct() ? ' e fica guardado na sua conta' : ''}.</div></section>`;
}
async function natToggle(k, on) {
  try {
    if (on && k === 'lemb' && !await NAT.permitirLembretes()) { render(); return toast('Ligue as notificações do Shape Up nos Ajustes do iPhone'); }
    if (on && k !== 'lemb') await NAT.saudePermitir(k === 'le', k === 'esc');
    setNat(c => { c[k] = on ? 1 : 0; if (!on && k === 'le') delete c.lido; });
    if (k === 'lemb') await natRemind(); else await natHealth();
    render(); toast(on ? 'Ligado' : 'Desligado');
  } catch (e) { render(); toast('Não deu: ' + errTxt(e)); }
}
const natIdp = (how, r) => fbAuth('signInWithIdp', {postBody: `id_token=${encodeURIComponent(r.token)}&providerId=${how}.com` + (r.nonce ? '&nonce=' + encodeURIComponent(r.nonce) : ''), requestUri: 'https://' + FB.project + '.firebaseapp.com', returnIdpCredential: true});
async function natLogin(how) {
  try {
    const r = await NAT.entrar(how, how === 'google' ? FB.googleIos : '');
    toast('Entrando…');
    const j = await natIdp(how, r); if (r.nome && !j.displayName) j.displayName = r.nome;
    await acctEnter(j, how);
  } catch (e) { if (!(e && e.cancelou)) toast('Não deu para entrar: ' + errTxt(e)); }
}
const A_LOGO = '<span aria-hidden="true">\uF8FF</span>'; // a maçã da fonte do sistema: só existe em aparelho da Apple
const acctVal = id => (($('#' + id) || {}).value || '').trim();
async function acctEmail(mode) {
  const email = acctVal('ac-email'), pass = ($('#ac-pass') || {}).value || '';
  if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Escreva o seu e-mail');
  if (pass.length < 6) return toast('Senha com 6 caracteres ou mais');
  const btn = $(`[data-action=acct-email][data-v=${mode}]`), lab = btn ? btn.textContent : '';
  document.querySelectorAll('.login button').forEach(b => { b.disabled = true; });
  if (btn) btn.textContent = mode === 'new' ? 'Criando…' : 'Entrando…';
  try {
    await acctEnter(await fbAuth(mode === 'new' ? 'signUp' : 'signInWithPassword', {email, password: pass}), 'email');
  } catch (e) {
    document.querySelectorAll('.login button').forEach(b => { b.disabled = false; }); if (btn) btn.textContent = lab;
    if (!(e && e.cancelou)) toast('Não deu: ' + errTxt(e));
  }
}
async function acctReset() {
  const email = acctVal('ac-email');
  if (!/^\S+@\S+\.\S+$/.test(email)) { $('#ac-email')?.focus(); return toast('Escreva o seu e-mail e toque de novo em Esqueci a senha'); }
  try { await fbPost(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FB.key}`, {requestType: 'PASSWORD_RESET', email}); toast('Mandei um e-mail para criar uma senha nova. Veja também o spam.'); }
  catch (e) { toast('Não deu: ' + errTxt(e)); }
}
const G_LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
/* ---------- consentimento para dados de saúde (texto da aba "Textos para o app") ----------
   Pedido antes de entrar ou criar conta, e uma vez para quem já tem conta. Sem ele nada vai para a conta (acctSync
   para) e o app não abre. Guarda {at, v, app}. Mudou o uso dos dados de saúde: suba CONSENT_V e o app
   pede de novo. Retirar = apagar a conta (Ajustes › Dados), como diz a política. */
const PRIV_URL = 'https://appshapeup.com/privacidade', HELP_URL = 'https://appshapeup.com/suporte'; // página no ar desde 24/12; abrem fora do app
const NATIVE = !!window.ShapeNativo; // dentro do aplicativo de iPhone
const CONSENT_NO = 'Sem esse acordo não dá para usar o Shape Up, porque ele guarda esses dados na sua conta.';
function consentHtml() {
  return `<div class="consent">
    <p>Para montar e guardar o seu plano, o Shape Up usa dados de saúde: peso, altura, medidas, alergias, restrições e o que você come.</p>
    ${NATIVE ? '<p>Se você ligar em Ajustes › Acompanhar, o app lê do app Saúde o peso, o % de gordura e os treinos, e grava lá as refeições, a água, o peso e o % de gordura.</p>' : ''}
    <p>Eles ficam na sua conta, no Firebase, serviço do Google, em São Paulo. O e-mail e os dados de login são tratados nos Estados Unidos. O responsável pelo app consegue acessar os dados e só faz isso para dar suporte ou corrigir erro.</p>
    <p>Você pode apagar tudo quando quiser, em Ajustes › Dados, e pedir uma cópia pelo <a href="${HELP_URL}" target="_blank" rel="noopener">suporte</a>.</p>
    ${PRIV_URL ? `<p><a href="${PRIV_URL}" target="_blank" rel="noopener">Política de privacidade</a></p>` : ''}
    <label class="consent-ck"><input type="checkbox" id="cs-ok"><span>Concordo com o uso dos meus dados de saúde para essas finalidades.</span></label>
  </div>`;
}
// marcou a caixa: guarda a data e as versões do texto e do app. Sem marcar, avisa e não segue
function consentTake() {
  if (consentOk()) return true;
  const ck = $('#cs-ok');
  if (!ck || !ck.checked) {
    const l = ck && ck.closest('.consent-ck'); if (l) { l.classList.remove('shake'); void l.offsetWidth; l.classList.add('shake'); }
    toast('Para usar a conta, marque que concorda com o uso dos dados de saúde.'); return false;
  }
  S.settings.consent = {at: new Date().toISOString(), v: CONSENT_V, app: APP_V}; S.settings.u = now(); save();
  return true;
}
// quem já tem conta e ainda não concordou (ou o texto mudou) vê só esta tela, uma vez
function renderConsent() {
  document.body.classList.add('welcome');
  const a = acct() || {};
  view.innerHTML = `<div class="home-head"><div class="eyebrow">Sua conta</div><h1>Seus dados de saúde</h1><div class="muted">Antes de continuar salvando na conta${a.email || a.name ? ' <b>' + esc(a.email || a.name) + '</b>' : ''}, leia e confirme.</div></div>
  <section class="card">${consentHtml()}
    <button class="btn primary wide" style="margin-top:12px" data-action="consent-ok">Continuar</button>
    <button class="linkish small" style="margin-top:10px" data-action="consent-no">Não concordo</button>
  </section>`;
}
function consentNoSheet() {
  openSheet(`<h2>Não concordo</h2>
    <div style="margin-bottom:10px">${CONSENT_NO}</div>
    <div class="small muted" style="margin-bottom:14px">O que já está na conta fica lá até você apagar a conta.</div>
    <button class="btn primary wide" data-action="acct-out">Sair da conta</button>
    <button class="btn soft wide" style="margin-top:8px" data-action="acct-del">Apagar a conta</button>
    <button class="btn wide" style="margin-top:8px" data-action="close-sheet">Voltar</button>`);
}
const consentLine = () => { const c = S.settings.consent; return c && c.at ? `<div class="small muted" style="margin-top:8px">Você concordou com o uso dos dados de saúde em ${shortDateFull(c.at.slice(0, 10))}. Para retirar, apague a conta.</div>` : ''; };
const hasLocalData = () => !!S.settings.owner && Object.keys(S.days).length > 0;
function loginHtml(nova) {
  const b = (v, t, main) => `<button class="btn ${main ? 'primary' : 'soft'}" data-action="acct-email" data-v="${v}">${t}</button>`;
  return `<div class="login">
    ${consentOk() ? '' : consentHtml()}
    ${NAT ? `<button class="btn wide g-btn a-btn" data-action="acct-apple">${A_LOGO}Continuar com a Apple</button>` : ''}
    ${NAT && !FB.googleIos ? '' : `<button class="btn wide g-btn" data-action="acct-google">${G_LOGO}Continuar com o Google</button>`}
    <div class="or"><span>ou com e-mail</span></div>
    <div class="field"><label for="ac-email">E-mail</label><input class="input" id="ac-email" type="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false"></div>
    <div class="field" style="margin-top:8px"><label for="ac-pass">Senha</label><input class="input" id="ac-pass" type="password" autocomplete="current-password" enterkeyhint="go"></div>
    <div class="grid2" style="margin-top:12px">${nova ? b('new', 'Criar conta', 1) + b('in', 'Já tenho conta') : b('in', 'Entrar', 1) + b('new', 'Criar conta')}</div>
    <button class="linkish small" data-action="acct-reset" style="margin-top:6px">Esqueci a senha</button></div>`;
}
// das boas-vindas: quem já usa em outro aparelho
function acctSheet() {
  openSheet(`<h2>Entrar</h2><div class="acct-safe">Se já usa em outro aparelho, seus dados aparecem aqui.</div>${loginHtml()}`);
}
// sem conta o app não abre (Gian 28/12). Com dados no aparelho, eles sobem ao entrar
function renderLogin() {
  document.body.classList.add('welcome');
  // já está na tela: não redesenha, para não apagar o e-mail que a pessoa está escrevendo
  if (view.querySelector('.login') && !!view.querySelector('.consent') === !consentOk()) return;
  const d = dono(), loc = hasLocalData(), out = acct();
  const msg = d || out ? `Entre de novo${(d && d.label) || (out && out.email) ? ' como <b>' + esc((d && d.label) || out.email) + '</b>' : ''} para continuar. Seus dados continuam guardados.`
    : loc ? '<b>Seus dados estão salvos neste aparelho.</b> Entre ou crie uma conta para continuar: eles vão para a sua conta e nada se perde.'
    : 'Seu plano e seus registros ficam guardados na conta, mesmo se você trocar de celular.';
  view.innerHTML = `<div class="home-head"><div class="eyebrow">Shape Up</div><h1>${d || out || loc ? 'Entre na sua conta' : 'Crie a sua conta'}</h1></div>
  <section class="card"><div class="acct-safe">${msg}</div>${loginHtml(!(d || out || loc))}</section>
  <div class="small doc-links"><a href="${PRIV_URL}" target="_blank" rel="noopener">Política de privacidade</a><a href="${HELP_URL}" target="_blank" rel="noopener">Suporte</a></div>
  ${loc || d ? '<button class="linkish small" data-action="wipe" style="margin:0 6px 24px">Apagar os dados deste aparelho</button>' : ''}`;
}
function acctCard() {
  const a = acct() || {}, mail = a.how === 'email';
  return `<div class="eu-c"><button data-action="pf-av" aria-label="Mudar o avatar">${avatar(meuAv(), 'md')}<span class="linkish small">Mudar avatar</span></button></div>
    ${cfgRow('pf-nome', 'Nome', esc(meuNome()) || 'Escolher')}
    ${cfgRow('un-abre', 'Username', unMeu() ? '@' + unMeu() : 'Escolher')}
    ${mail ? cfgRow('mail', 'E-mail', esc(a.email)) + cfgRow('pass', 'Senha', 'Mudar') : `<div class="cfg-r"><b>E-mail</b><span>${esc(a.email || a.name || '')}</span></div><div class="cfg-r"><b>Entra com</b><span>${a.how === 'apple' ? 'Apple' : 'Google'}</span></div>`}
    ${cfgRow('exp-sheet', 'Baixar meus dados')}
    <div class="small muted" style="margin-top:12px">Tudo salvo sozinho na conta.${a.last ? ' Última vez ' + agoTxt(a.last) + '.' : ''}</div>
    ${a.err ? `<div class="small" style="color:var(--bad)">Não consegui salvar na conta: ${esc(a.err)}. Tento de novo sozinho.</div>` : ''}
    ${consentLine()}${fotoLine()}
    <button class="btn soft wide" style="margin:16px 0 8px" data-action="acct-out">Sair da conta</button><button class="btn wide" style="margin:0" data-action="acct-del">Apagar a conta</button>`;
}

/* ---------- alimentos da comunidade: quem tem conta compartilha os alimentos que cria, e todos veem ----------
   Firestore alimentos/<id>: {n, p, c, g, k, u, un, by (uid de quem criou), at (hora do servidor), del}. Qualquer
   pessoa lê; só quem está logado cria; só o autor (ou quem está em config/admins) muda ou tira (regras no console).
   Aqui fica uma cópia (localStorage 'shape-comunidade') e só vem o que mudou desde a última vez. Na busca entram
   como alimentos da base (id 'm:<id>'): quem corrige um deles fica com a própria versão, como nos da TACO. */
const COMM_KEY = 'shape-comunidade';
function commCache() { try { return JSON.parse(localStorage.getItem(COMM_KEY)) || {t: '', f: {}}; } catch { return {t: '', f: {}}; } }
// põe na base os da comunidade; os que eu mesmo publiquei já aparecem como meus
function commApply(cc = commCache()) {
  const mine = new Set(Object.values(S.foods).map(f => f.pub).filter(Boolean));
  for (const [id, d] of Object.entries(cc.f || {})) {
    if (!d || !d.n) continue;
    BASE['m:' + id] = {id: 'm:' + id, n: d.n, k: +d.k || 0, p: +d.p || 0, c: +d.c || 0, g: +d.g || 0, u: +d.u || null, un: d.un || '', base: true, comm: true, by: d.by, hide: !!d.del || mine.has(id), ...(/^e\d{8,14}$/.test(id) ? {ean: id.slice(1)} : {})};
  }
  parMemo = null; miMemo = {};
}
// as contas batem o bastante para mostrar para todo mundo?
// bebida alcoólica: o álcool tem calorias (7 kcal por grama) fora da proteína, do carbo e da gordura
const kcalOk = d => { const m = 4 * d.p + 4 * d.c + 9 * d.g, gap = d.k - m; return Math.abs(gap) <= Math.max(18, d.k * 0.15) || ((d.alc || ALC_RX.test(d.n)) && gap > 0 && gap <= 340); };
const commOk = d => d.n.length >= 2 && d.p >= 0 && d.c >= 0 && d.g >= 0 && d.p + d.c + d.g <= 101 && d.k > 0 && d.k <= 905 && kcalOk(d);
const fsVal = x => !x ? null : 'stringValue' in x ? x.stringValue : 'integerValue' in x ? +x.integerValue : 'doubleValue' in x ? x.doubleValue : 'booleanValue' in x ? x.booleanValue : 'timestampValue' in x ? x.timestampValue : null;
var commBusy = null;
// busca o que mudou desde a última vez (não precisa de conta)
function commPull() {
  if (commBusy) return commBusy;
  commBusy = (async () => {
    const cc = commCache();
    const q = {structuredQuery: {from: [{collectionId: 'alimentos'}], orderBy: [{field: {fieldPath: 'at'}, direction: 'ASCENDING'}], limit: 1000,
      ...(cc.t ? {where: {fieldFilter: {field: {fieldPath: 'at'}, op: 'GREATER_THAN_OR_EQUAL', value: {timestampValue: cc.t}}}} : {})}};
    const r = await fetch(`https://firestore.googleapis.com/v1/${FS_DOCS}:runQuery?key=${FB.key}`, {method: 'POST', cache: 'no-store', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(q)});
    if (!r.ok) throw new Error('erro ' + r.status);
    let n = 0, t = cc.t ? Date.parse(cc.t) : 0;
    for (const x of await r.json()) {
      const d = x.document; if (!d) continue;
      const o = {}; for (const [k, v] of Object.entries(d.fields || {})) o[k] = fsVal(v);
      cc.f[d.name.split('/').pop()] = o; n++;
      const at = Date.parse(o.at); if (at > t) t = at;
    }
    if (t) cc.t = new Date(t).toISOString();
    cc.last = Date.now();
    localStorage.setItem(COMM_KEY, JSON.stringify(cc));
    commApply(cc);
    return n;
  })().finally(() => { commBusy = null; });
  return commBusy;
}
const commStale = () => Date.now() - (commCache().last || 0) > 3600e3;
const commId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]).join('');
// publica (ou atualiza, ou tira) os meus alimentos marcados para compartilhar. Roda dentro da sincronização da conta.
async function commPush(a) {
  let changed = false;
  for (const f of Object.values(S.foods)) {
    if (!f.pub && (!f.share || f.del)) continue;
    if (f.pub && (f.pubU || 0) >= (f.u_ || 0)) continue;
    const on = !!f.share && !f.del, d = {n: String(f.n || '').trim().slice(0, 80), p: +f.p || 0, c: +f.c || 0, g: +f.g || 0, k: +f.k || 0, u: +f.u || 0, un: String(f.un || '').slice(0, 30)};
    const ok = commOk({...d, alc: f.alc});
    if (on && !ok) { if (!f.pub) { f.share = 0; changed = true; continue; } }
    // com código de barras, o id é o próprio código: quem ler o mesmo produto acha direto, e não duplica
    const id = f.pub || (f.ean ? 'e' + f.ean : commId()), fields = {by: {stringValue: a.uid}, del: {booleanValue: !on || !ok}};
    if (on && ok) for (const [k, v] of Object.entries(d)) fields[k] = typeof v === 'string' ? {stringValue: v} : {doubleValue: v};
    const w = {update: {name: `${FS_DOCS}/alimentos/${id}`, fields}, updateTransforms: [{fieldPath: 'at', setToServerValue: 'REQUEST_TIME'}],
      ...(f.pub ? {updateMask: {fieldPaths: Object.keys(fields)}, currentDocument: {exists: true}} : {currentDocument: {exists: false}})};
    try { await fsReq(':commit', {method: 'POST', body: {writes: [w]}}); }
    catch (e) { if (e.status === 403 || e.status === 400 || e.status === 409) { f.share = 0; changed = true; } continue; }
    f.pub = id; f.u_ = now(); f.pubU = f.u_; changed = true;
  }
  if (changed) { carryMemo = {}; fieldMemo = {}; try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch {} commApply(); }
}

/* ---------- toast ---------- */
let toastTimer;
function renderIdle() { setTimeout(() => { const a = document.activeElement; if (!a || !a.matches('input, select, textarea')) render(); }, 250); }
function toast(msg, undo, lab = 'Desfazer') {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (undo ? `<button id="undo-btn">${lab}</button>` : '');
  t.classList.add('show');
  if (undo) $('#undo-btn').onclick = () => { undo(); t.classList.remove('show'); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undo ? 5000 : 2200);
}

/* ---------- eventos ---------- */
document.addEventListener('click', ev => {
  const aBtn = ev.target.closest('#tabs button');
  if (aBtn) {
    // Gian 23/12: tocar numa aba de baixo sempre abre a primeira seção dela (Evolução abre nos gráficos)
    const a = aBtn.dataset.area; cur.amigo = null;
    cur.area = a; secHome();
    localStorage.setItem('diario-area', cur.area); localStorage.setItem('diario-evo-last', 'evo'); window.scrollTo(0, 0); render(); return;
  }
  const sBtn = ev.target.closest('#subtabs button');
  if (sBtn) {
    if (sBtn.dataset.area) { cur.area = sBtn.dataset.area; localStorage.setItem('diario-area', cur.area); localStorage.setItem('diario-evo-last', cur.area); }
    cur.amigo = null; if (cur.area !== 'evo') cur.tab = sBtn.dataset.sub;
    dpView = 'casa'; evoSel = 'tudo';
    window.scrollTo(0, 0); render(); return;
  }
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  const date = cur.date;
  if (wizGen && wizOn() && $('#sheet').hidden && a.startsWith('plan-gen-')) sheetCtx = wizGen;
  if (demo && !a.startsWith('demo')) setTimeout(() => demoAfter(a), 0);
  if (a.startsWith('dp-')) return despAct(a, el);
  if (a.startsWith('md-')) return mealAct(a, el);
  if (a.startsWith('ft-')) return fotoAct(a, el);
  recTap = !!el.dataset.rc;
  if (a.startsWith('rc-')) return recAct(a, el);
  if (/^(dz|am|cj|conv|fs|pf|pq|un|ped|em)-/.test(a)) return dzAct(a, el);
  switch (a) {
    case 'prev-day': setDate(addDays(date, -1)); break;
    case 'next-day': setDate(addDays(date, 1)); break;
    case 'today': if (cur.area === 'hoje') scrollTo(0, 0); setDate(todayISO()); break; // em Hoje a ordem das refeições é outra: volta ao alto
    case 'open-cal': cur.calMonth = cur.date.slice(0, 7); openCalendar(); break;
    case 'cal-nav': { const [y, m] = cur.calMonth.split('-').map(Number); const d = new Date(y, m - 1 + +el.dataset.n, 1); cur.calMonth = iso(d).slice(0, 7); drawCalendar(); break; }
    case 'cal-pick': closeSheet(); if (!['treino', 'corpo'].includes(cur.area)) cur.area = 'hoje'; cur.tab = 'dia'; setDate(el.dataset.d); break;
    case 'goto-day': { const s0 = screenKey(); if (el.dataset.area) cur.area = el.dataset.area; else if (!['treino', 'corpo'].includes(cur.area)) cur.area = 'hoje'; localStorage.setItem('diario-area', cur.area); cur.tab = 'dia'; if (screenKey() !== s0) window.scrollTo(0, 0); setDate(el.dataset.d); break; }
    case 'go': cur.area = el.dataset.area; cur.date = todayISO(); localStorage.setItem('diario-area', cur.area); if (el.dataset.sub) cur.tab = el.dataset.sub; window.scrollTo(0, 0); render(); break;
    case 'src-new': srcNewSheet(); break;
    case 'src-pick': srcSel = el.dataset.id; render(); break;
    case 'src-add': {
      const n = ($('#src-n')?.value || '').trim();
      if (!n) { toast('Escreva quem mede'); break; }
      if (srcList().some(x => normW(x.n) === normW(n))) { toast('Já existe uma fonte com esse nome'); break; }
      if (srcList().length >= MAX_SRC) { toast(`Dá para ter até ${MAX_SRC} fontes`); break; }
      srcSel = srcNew(n).id; if (!$('#sheet').hidden) closeSheet(); render(); toast('Criada');
      break;
    }
    case 'src-del': {
      const x = srcList().find(y => y.id === el.dataset.id); if (!x) break;
      if (srcHasData(x)) { toast('Essa fonte já tem medidas. Renomeie em vez de tirar.'); break; }
      srcEdit(l => l.splice(l.findIndex(y => y.id === x.id), 1)); if (srcSel === x.id) srcSel = null; render(); break;
    }
    case 'comp-add': {
      const o = (compCache.day || [])[+el.dataset.i], cs0 = compState(date);
      if (!o || !cs0) break;
      const before = JSON.stringify(getDay(date));
      undoComp = () => { S.days[date] = JSON.parse(before); save(); render(); };
      editDay(date, d => {

        for (const it of o.items) {
          if (it.c.kind === 'add') ((d.extra ||= {})[(it.c.meal || cs0.next).id] ||= []).push({id: uid(), f: it.c.f.id, q: it.x});
          else { (d.adj ||= {})[it.c.it.id] = it.c.q + it.x; (d.adjO ||= {})[it.c.it.id] = it.c.oi; if (d.adj[it.c.it.id] === 0) (d.adjS ||= {})[it.c.it.id] = 1; }
        }
      });
      render(); toast('Sugestão aplicada', undoComp);
      break;
    }
    case 'owner': S.settings.owner = el.dataset.v; S.settings.wiz = 0; S.settings.since ||= now(); S.settings.intro = {}; S.settings.u = now(); save(); render(); break;
    case 'wiz-start': S.settings.wiz = 0; save(); render(); scrollTo(0, 0); break;
    case 'wiz-about': {
      const g = planGenRead();
      if (!aboutDone(g)) { toast('Preencha peso, altura e idade'); break; }
      // o peso digitado vira a primeira pesagem de hoje
      // o peso digitado vira a primeira medida de hoje, na fonte "Eu" (criada aqui se ainda não tem nenhuma)
      const sc = srcList()[0] || (g.w || g.bf ? srcNew('Eu') : null), d0 = getDay(todayISO());
      if (sc && ((g.w && d0[sc.w] == null) || (g.bf && d0[sc.bf] == null))) editDay(todayISO(), d => { if (g.w && d[sc.w] == null) d[sc.w] = g.w; if (g.bf && d[sc.bf] == null) d[sc.bf] = g.bf; });
      if (!S.settings.waterSet) S.settings.water = Math.round(g.w * 35 / 250) * 250;
      S.settings.wiz++; S.settings.u = now(); save(); render(); scrollTo(0, 0); break;
    }
    case 'wiz-man': wizManual[el.dataset.k] = !!el.dataset.v; render(); break;
    case 'wiz-back': S.settings.wiz = Math.max(0, S.settings.wiz - 1); save(); render(); scrollTo(0, 0); break;
    case 'wiz-hq': {
      (S.settings.hq ||= {}).d = {a: el.dataset.v, at: todayISO(), v: HQ_V}; compMemo = {}; carryMemo = {};
      S.settings.wiz++; S.settings.u = now(); save(); render(); scrollTo(0, 0);
      if (el.dataset.v === 'sim') blockSheet(HQ.d.t, HQ.d.no);
      break;
    }
    case 'wiz-next': {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const n = wizSteps().length;
      const fin = S.settings.wiz >= n - 1;
      if (fin) { delete S.settings.wiz; if (!S.settings.splitStart && Object.values(S.settings.split).some(Boolean)) S.settings.splitStart = todayISO(); cur.area = 'hoje'; cur.date = todayISO(); wizGen = null; introStart(); }
      else S.settings.wiz++;
      S.settings.u = now(); save(); render(); scrollTo(0, 0);
      break;
    }
    case 'theme': { const th = S.settings.theme = {...themeOf()}; th[el.dataset.k] = el.dataset.v; S.settings.u = now(); save(); applyTheme(); render(); break; }
    case 'theme-pre': S.settings.theme = {...themeOf(), p: el.dataset.p, s: el.dataset.s, b: el.dataset.b}; S.settings.u = now(); save(); applyTheme(); render(); toast('Tema aplicado'); break;
    case 'browser-ok': localStorage.setItem('diario-browser-ok', '1'); if (forceInstall()) history.replaceState(null, '', location.pathname); render(); break;
    case 'install-now': if (installEvt) { installEvt.prompt(); installEvt.userChoice.then(c => { if (c.outcome === 'accepted') installDone = true; }).finally(() => { installEvt = null; render(); }); } break;
    case 'tour': tourSheet(); break;
    case 'demo': demoStart(); break;
    case 'demo-next': demoNext(); break;
    case 'demo-exit': demoEnd(false); break;
    case 'cloud-setup': cloudSetupSheet(); break;
    case 'cl-mode': cloudSetupSheet(el.dataset.v); break;
    case 'cloud-invite': { const c = cloud(); if (!c) break; const code = inviteCode(c); navigator.clipboard?.writeText(code).then(() => toast('Convite copiado. Mande para a pessoa: ela cola em Ajustes › Dados › Salvar na nuvem.'), () => openSheet(`<h2>Convite</h2><div class="small muted">Copie e mande para a pessoa:</div><textarea class="input" rows="4" readonly>${esc(code)}</textarea>`)) ?? openSheet(`<h2>Convite</h2><textarea class="input" rows="4" readonly>${esc(code)}</textarea>`); break; }
    case 'cloud-connect': cloudConnect(); break;
    case 'acct-open': acctSheet(); break;
    case 'fontes': fontesSheet(); break;
    case 'price-import': S.settings.priceOn = true; S.settings.priceSP = true; S.settings.u = now(); save(); render(); if (sheetCtx && sheetCtx.prefs) prefsSheet(); toast('Preços de São Paulo importados. Os seus continuam valendo por cima.'); break;
    case 'price-edit': priceSheet(el.dataset.id); break;
    case 'price-save': {
      const x = priceRead(), id = sheetCtx && sheetCtx.priceId;
      if (!id) break;
      if (!x) { toast('Digite o preço e o tamanho da embalagem'); break; }
      myPrices()[id] = {...x, u: now()};
      S.settings.u = now(); save(); closeSheet(); render(); toast('Preço salvo'); break;
    }
    case 'price-del': { const id = sheetCtx && sheetCtx.priceId; if (id) { delete myPrices()[id]; S.settings.u = now(); save(); } closeSheet(); render(); toast('Preço apagado'); break; }
    case 'acct-google': if (consentTake()) googleLogin(); break;
    case 'acct-apple': if (consentTake()) natLogin('apple'); break;
    case 'acct-email': if (consentTake()) acctEmail(el.dataset.v); break;
    case 'consent-ok': if (consentTake()) { if (acct().first) acctFirst(); else { render(); acctSync().catch(() => {}); toast('Pronto. Seus dados seguem salvos na conta.'); } } break;
    case 'consent-no': consentNoSheet(); break;
    case 'acct-del': acctDelSheet(); break;
    case 'mail': mailSheet(); break;
    case 'mail-go': mailGo(el); break;
    case 'pass': passSheet(); break;
    case 'pass-go': passGo(el); break;
    case 'pass-esq': passEsq(el); break;
    case 'exp-sheet': expSheet(); break;
    case 'exp-csv': baixa(`shape-up-diario-${todayISO()}.csv`, 'text/csv', diarioCsv()); break;
    case 'exp-json': baixa(`shape-up-copia-${todayISO()}.json`, 'application/json', JSON.stringify(S, null, 1)); break;
    case 'creditos': credSheet(); break;
    case 'acct-del-go': acctDelete(); break;
    case 'wipe': wipeSheet(); break;
    case 'wipe-go': wipeGo(); break;
    case 'wipe-force': wipeGo(true); break;
    case 'acct-reset': acctReset(); break;
    case 'first-retry': acctFirst(); break;
    case 'first-later': { const a = acct(); if (a) { a.later = 1; setAcct(a); } render(); break; }
    case 'acct-switch': if (pendIn) acctSwitch(pendIn.j, pendIn.how); break;
    case 'acct-sync': acctSync().then(res => { toast(res && res.changed ? 'Atualizado com a conta' : 'Tudo salvo na conta'); render(); }, e => { toast('Não deu: ' + errTxt(e)); render(); }); break;
    case 'acct-out': acctLeave(); break;
    case 'cloud-sync': cloudSync().then(res => { toast(res && res.changed ? 'Atualizado com a nuvem' : 'Tudo salvo na nuvem'); render(); }, e => { toast('Não deu: ' + errTxt(e)); render(); }); break;
    case 'cloud-off': setCloud(null); render(); toast('Desconectado. Os dados continuam no aparelho e na nuvem.'); break;
    case 'tour-next': { const tr = $('#tour'); if (!tr) break; const i = Math.round(tr.scrollLeft / tr.clientWidth); if (i >= TOUR.length - 1) closeSheet(); else tr.scrollTo({left: (i + 1) * tr.clientWidth, behavior: 'smooth'}); break; }
    case 'guide': guideStart(); break;
    case 'guide-next': guideI++; guideShow(); break;
    case 'guide-end': guideEnd(); break;
    case 'copy-link': navigator.clipboard?.writeText(location.href.split('#')[0]).then(() => toast('Link copiado'), () => toast(location.href)); break;
    case 'more': moreOpen[el.dataset.k] = !moreOpen[el.dataset.k]; render(); break;
    case 'todo': {
      const k = el.dataset.k, d0 = getDay(date);
      if (k === 'gym') { if (d0.gym === true) { const b4 = {gym: d0.gym, gymT: d0.gymT}; editDay(date, d => { delete d.gym; delete d.gymT; }); render(); toast('Desmarcado', () => { editDay(date, d => Object.assign(d, b4)); render(); }); } else gymSheet(); }
      else if (k === 'cardio') { if ((d0.cardio || []).length) { const b4 = d0.cardio; editDay(date, d => { d.cardio = []; }); render(); toast('Aeróbico desmarcado', () => { editDay(date, d => { d.cardio = b4; }); render(); }); } else cardioSheet(); }
      else if (k === 'supp') { const n = supps()[+el.dataset.i]; editDay(date, d => { d.supp ||= {}; if (d.supp[n]) delete d.supp[n]; else d.supp[n] = true; }); render(); }
      break;
    }
    case 'gym-m': { const id = el.dataset.m; editDay(date, d => { const mm = {...gymMuscles(d)}; const w = mm[id] || 0; if (w === 1) mm[id] = 0.5; else if (w) delete mm[id]; else mm[id] = 1; d.gymM = mm; }); render(); break; }
    case 'gym-done': editDay(date, d => { d.gym = true; d.gymT = el.dataset.t; delete d.gymM; delete d.gymS; }); closeSheet(); render(); break;
    case 'cardio-pick': $('#cs-type').value = el.dataset.t; document.querySelectorAll('#sheet .chip').forEach(c => c.classList.toggle('on', c === el)); break;
    case 'cardio-done': {
      const t = $('#cs-type').value.trim() || lastCardioType(), m = num($('#cs-min').value);
      if (!m || m <= 0) { toast('Informe os minutos'); break; }
      editDay(date, d => (d.cardio ||= []).push({id: uid(), t, min: r0(m)})); closeSheet(); render(); break;
    }
    case 'add-supp': supps().push('Novo suplemento'); S.settings.u = now(); save(); render(); break;
    case 'del-supp': supps().splice(+el.dataset.i, 1); S.settings.u = now(); save(); render(); break;
    case 'comp-more': compMore.day = !compMore.day; render(); break;
    case 'premium': premSheet(el.dataset.k, el.dataset.x); break;
    case 'premium-on': closeSheet(); premSet(true); break;
    case 'hub-tab': hubTab = el.dataset.v; render(); break;
    case 'comp-split': compSplit = el.dataset.v === '1'; render(); break;
    case 'plan-auto': {
      const {meal, item, entry, f: fid} = el.dataset;
      if (food(fid)) swapAny(date, meal, {item, entry}, fid, +el.dataset.q);
      break;
    }
    case 'auto-swap': {
      const {meal, id, kind, f: fid} = el.dataset;
      if (food(fid)) swapFree(date, meal, id, kind, fid, +el.dataset.q);
      break;
    }
    case 'swap-sheet': { const {meal, item, entry, x} = el.dataset; swapSheet({meal, item, entry, x}); break; }
    case 'swap-find': if (sheetCtx && sheetCtx.swapW) swapFind(sheetCtx.swapW); break;
    case 'swap-back': { const w = sheetCtx && sheetCtx.swapW; if (!w) break; if (w.item) pendingSheet(w.meal, w.item); else if (w.entry) editEntrySheet(w.meal, w.entry); else extraSheet(w.meal, w.x); break; }
    case 'extra-out': {
      if (!$('#sheet').hidden) closeSheet();
      // × de qualquer item cinza que entrou no dia (sugestão, planejado ou troca): sai de hoje.
      // Numa troca, o original continua fora e aparece em "Tirado de hoje" (Gian 23/12: "por que a cenoura tá sem X?")
      const {meal, id} = el.dataset, list0 = ((getDay(date).extra || {})[meal] || []), i0 = list0.findIndex(x => x.id === id);
      if (i0 < 0) break;
      const x0 = list0[i0];
      editDay(date, d => { d.extra[meal].splice(i0, 1); });
      render();
      toast(`${(food(x0.f) || {}).n || 'Alimento'} tirado de hoje`, () => { editDay(date, d => { (((d.extra ||= {})[meal]) ||= []).splice(i0, 0, x0); }); render(); });
      break;
    }
    case 'extra-eat': case 'extra-del': {
      const {meal, id} = el.dataset;
      editDay(date, d => {
        const list = (d.extra || {})[meal] || [], i = list.findIndex(x => x.id === id);
        if (i < 0) return;
        const [x] = list.splice(i, 1);
        if (a === 'extra-del' && x.rep && d.adj && d.adj[x.rep] === 0) delete d.adj[x.rep];
        if (a === 'extra-del' && x.reps) recSplit(d, meal, x);
        if (a === 'extra-eat' && food(x.f)) { const en = makeEntry(x.f, x.q, x.own ? {sug: x} : {comp: true, sug: x}); (d.meals[meal] ||= []).push(en); animKey = 'e:' + en.id; }
      });
      render(); break;
    }
    case 'unadj': {
      const id = el.dataset.item;
      if (!$('#sheet').hidden) closeSheet();
      editDay(date, d => { if (d.adj) delete d.adj[id]; if (d.adjO) delete d.adjO[id]; if (d.adjU) delete d.adjU[id]; for (const arr of Object.values(d.meals)) { const i = arr.findIndex(e => e.pl === id && e.q === 0); if (i >= 0) arr.splice(i, 1); } });
      render(); toast('Ajuste desfeito');
      break;
    }
    case 'unadj-all': {
      const lv = liveAdj(date), before = JSON.stringify(getDay(date));
      editDay(date, d => {
        for (const id of lv.adj) { delete d.adj[id]; if (d.adjO) delete d.adjO[id]; if (d.adjS) delete d.adjS[id]; }
        for (const [mid, xid] of lv.extra) d.extra[mid] = d.extra[mid].filter(x => { if (x.id !== xid) return true; if (x.rep && d.adj && d.adj[x.rep] === 0) delete d.adj[x.rep]; return false; });
      });
      render(); toast('Sugestões desfeitas', () => { S.days[date] = JSON.parse(before); save(); render(); });
      break;
    }
    case 'quick-cardio': { const m = S.settings.cardioMin || 30; editDay(date, d => (d.cardio ||= []).push({id: uid(), t: lastCardioType(), min: m})); render(); toast(`+${m} min de aeróbico`); break; }
    case 'evo': evoSel = el.dataset.k; if (evoSel !== 'tudo') cur.range = 30; render(); window.scrollTo(0, 0); break;
    case 'opts-more': el.parentElement.classList.add('all'); el.remove(); break;
    case 'toggle-meal': { const k = date + ':' + el.dataset.meal; const cur0 = el.getAttribute('aria-expanded') === 'true'; openMeals[k] = !cur0; if (!cur0) animKey = 'meal:' + el.dataset.meal; render(); break; }
    case 'toggle-subs': openSubs[el.dataset.k] = !openSubs[el.dataset.k]; if (openSubs[el.dataset.k]) animKey = 'subs:' + el.dataset.k; render(); break;
    case 'water': { const ml = +el.dataset.ml; editDay(date, d => { d.water = Math.max(0, (d.water || 0) + ml); }); render(); if (ml > 0) toast(`+${ml} ml de água`, () => { editDay(date, d => { d.water = Math.max(0, (d.water || 0) - ml); }); render(); }); break; }

    case 'add-food': {
      const mealId = el.dataset.meal;
      const mname = S.settings.meals.find(m => m.id === mealId)?.name || '';
      pickFood(`Adicionar em ${mname}`, (fid, q) => {
        editDay(date, d => { (d.meals[mealId] ||= []).push(makeEntry(fid, q)); });
        closeSheet(); render();
        toast(`${food(fid).n} ${fmt0(q)} g adicionado`);
      }, {gap: mealGap(date, mealId), meal: mealId, say: mealId, multi: c => mdPick(c, mealId, date)});
      sheetCtx.confirmLabel = 'Adicionar';
      break;
    }
    case 'sel-toggle': selToggle(el.dataset.id); break;
    case 'sel-go': { const c = sheetCtx; if (c.sel.length === 1 && !(c.opts.prev || []).length) quantityStep(c.sel[0]); else c.multi(c); break; }
    case 'pick-food': if (sheetCtx.sel && sheetCtx.sel.length) selToggle(el.dataset.id); else if (sheetCtx.ing) sheetCtx.onPick(el.dataset.id); else quantityStep(el.dataset.id); break;
    case 'sub-toggle': { // troca: um toque adiciona já com os gramas, outro tira; a folha fica aberta
      const c = sheetCtx, it = c && c.sub, fid = el.dataset.id; if (!it) break;
      const i = it.opts.findIndex((o, k) => k && o.f === fid);
      if (i > 0) it.opts.splice(i, 1); else { const q = swapQ(food(fid), c.ref); it.opts.push(q ? {f: fid, q} : {f: fid, q: bestQ(food(fid), c.ref) || 100, own: 1}); }
      el.classList.toggle('on', i < 0); c.dirty = true; S.plan.u = now(); save();
      break;
    }
    case 'fam-toggle': famOpen[el.dataset.fam] = !famOpen[el.dataset.fam]; if (el.closest('#foods-list')) foodsDraw(); else if (famDraw) famDraw(); break;
    case 'gap-add': sheetCtx.onPick(el.dataset.id, +el.dataset.q); break;
    case 'back-to-search': { const c = sheetCtx; if (c.mdBack) { mdDraft = c.mdBack; mdCheckSheet(); } else pickAgain(c); break; }
    case 'confirm-qty': {
      const q = qtyG();
      if (!q || q <= 0) { toast('Informe a quantidade em gramas'); return; }
      sheetCtx.onPick(sheetCtx.foodId, q);
      break;
    }
    case 'new-food-inline': {
      const c = sheetCtx;
      newFoodForm({n: $('#food-q')?.value || ''}, id => pickNew(c, id));
      break;
    }
    case 'new-food': sheetCtx = {}; newFoodForm({}, null); break;
    case 'edit-food': { const f = food(el.dataset.id); if (f.ing) { recOpen({mode: 'view', open: true}, f, f.u); break; } sheetCtx = {}; newFoodForm({...f}, null); break; }
    case 'save-food': saveFoodFromForm(); break;
    case 'scan-label': { const pre = foodFormVals(), cb = sheetCtx && sheetCtx.onFoodSaved; for (const k of ['p', 'c', 'g', 'k']) if (pre[k] === '') delete pre[k]; scanLabel(pre, cb); break; }
    case 'scan-code': { const pre = foodFormVals(), cb = sheetCtx && sheetCtx.onFoodSaved; for (const k of ['p', 'c', 'g', 'k']) if (pre[k] === '') delete pre[k]; scanCode(code => codeFlow(code, pre, cb), () => newFoodForm(pre, cb)); break; }
    case 'code-inline': {
      const c = sheetCtx, pick = id => pickNew(c, id);
      scanCode(code => codeFlow(code, {n: ''}, pick), () => { sheetCtx = c; closeSheet(); });
      break;
    }
    case 'code-go': { const v = ($('#code-in')?.value || '').replace(/\D/g, ''); if (v.length < 8) { toast('Digite os números do código'); break; } const s = scan; if (s && s.onCode) { stopScan(); s.onCode(v); } break; }
    case 'nf-par': {
      const pre = foodFormVals(), cb = sheetCtx && sheetCtx.onFoodSaved, P = food(el.dataset.id); if (!P) break;
      // o que foi digitado e já está no nome do comum sai (digitou "cottage orgos", escolheu "Queijo cottage" → "orgos")
      const pw = normW(P.n).split(' '), rest = String(pre.n).trim().split(/\s+/).filter(w => w && !pw.some(x => x.startsWith(normW(w)))).join(' ');
      const empty = ['p', 'c', 'g'].every(k => pre[k] === '');
      newFoodForm({...pre, n: parName(P.id, rest), pai: P.id, ...(empty ? {p: P.p, c: P.c, g: P.g, k: P.k, u: pre.u || P.u || '', un: pre.un || P.un || '', note: `Valores do ${P.n.toLowerCase()} comum. Se tiver a embalagem, leia a tabela ou o código de barras para pôr os da marca.`} : {})}, cb);
      setTimeout(() => $('#nf-n')?.focus(), 60);
      break;
    }
    case 'nf-basic': {
      const f = drinkFood(el.dataset.n); if (!f) break;
      for (const k of ['p', 'c', 'g', 'k']) { const i = $('#nf-' + k); if (i) i.value = f[k]; }
      const nn = $('#nf-n'); if (nn && !nn.value.trim()) nn.value = el.dataset.l.split(' ')[0];
      document.querySelectorAll('.nf-drinks .chip').forEach(c => c.classList.toggle('on', c === el)); if (sheetCtx) sheetCtx.nfAlc = 1;
      toast(`Valores de ${el.dataset.l.toLowerCase()} comum: é uma estimativa`);
      break;
    }
    case 'nf-par-x': { const pre = foodFormVals(), cb = sheetCtx && sheetCtx.onFoodSaved; delete pre.pai; newFoodForm(pre, cb); break; }
    case 'scan-back': { const s = scan; if (s && s.onBack) { stopScan(); s.onBack(); break; } const pre = s ? s.prefill : {}, cb = s && s.onSaved; stopScan(); newFoodForm(pre || {}, cb); break; }
    case 'delete-food': {
      const id = el.dataset.id;
      const was = S.foods[id];
      if (BASE[id]) delete S.foods[id]; else S.foods[id] = {id, del: true, u_: now(), ...(S.foods[id]?.pub ? {pub: S.foods[id].pub, pubU: S.foods[id].pubU} : {})};
      if (S.foods[id]?.pub && (acct() || {}).uid) acctSync().catch(() => {});
      save(); closeSheet(); render(); toast(BASE[id] ? 'Valores originais restaurados' : 'Alimento excluído', () => { if (was) S.foods[id] = {...was, u_: now()}; save(); render(); if (was?.pub && (acct() || {}).uid) acctSync().catch(() => {}); });
      break;
    }
    case 'close-sheet': closeSheet(); break;

    case 'edit-entry': editEntrySheet(el.dataset.meal, el.dataset.id); break;
    case 'save-entry': {
      const q = qtyG();
      if (!q || q <= 0) { toast('Informe a quantidade'); return; }
      const {mealId, entryId} = sheetCtx;
      editDay(date, d => { const e = d.meals[mealId].find(x => x.id === entryId); if (e) e.q = q; });
      closeSheet(); render();
      break;
    }
    case 'del-entry': {
      const {mealId, entryId} = sheetCtx;
      const day = getDay(date);
      const idx = day.meals[mealId].findIndex(x => x.id === entryId);
      const removed = day.meals[mealId][idx];
      editDay(date, d => d.meals[mealId].splice(idx, 1));
      closeSheet(); render();
      toast(`${removed.n} removido`, () => { editDay(date, d => (d.meals[mealId] ||= []).splice(idx, 0, removed)); render(); });
      break;
    }
    case 'swap-to': {
      const {mealId, entryId} = el.dataset.meal ? {mealId: el.dataset.meal, entryId: el.dataset.entry} : sheetCtx;
      const oi = +el.dataset.oi;
      editDay(date, d => {
        const arr = d.meals[mealId];
        const i = arr.findIndex(x => x.id === entryId);
        const pi = findPlanItem(mealId, arr[i].pl);
        const o = pi.opts[oi];
        if (!food(o.f)) return;
        arr[i] = makeEntry(o.f, o.q, {pl: pi.id, oi});
      });
      closeSheet(); render();
      toast('Trocado');
      break;
    }
    // "Já comeu?" (Gian 23/12)
    case 'ask-ate': case 'ask-later': {
      const mid = el.dataset.meal, ate = el.dataset.action === 'ask-ate', nm = nowMinutes();
      editDay(date, d => { (d.ask ||= {})[mid] = {t: nm + ASK_AGAIN, s: ate ? 'ate' : 'later'}; });
      if (ate) {
        openMeals[date + ':' + mid] = true; animKey = 'meal:' + mid;
        if (cur.area === 'hoje') homeMeal = mid;
      }
      render();
      if (ate) { const h = document.querySelector(`.mc-head[data-meal="${mid}"]`); if (h) h.closest('.meal').scrollIntoView({block: 'start', behavior: 'smooth'}); }
      else toast(`Pergunto de novo às ${hm(nm + ASK_AGAIN)}`);
      break;
    }
    case 'ask-no': {
      const mid = el.dataset.meal, m = S.settings.meals.find(x => x.id === mid), day0 = getDay(date);
      const done = day0.meals[mid] || [];
      const ids = (S.plan.meals[mid] || []).filter(it => !done.some(e => e.pl === it.id) && (day0.adj || {})[it.id] !== 0).map(it => it.id);
      const before = {adj: Object.fromEntries(ids.map(id => [id, (day0.adj || {})[id]])), extra: (day0.extra || {})[mid], ask: (day0.ask || {})[mid]};
      editDay(date, d => {
        for (const id of ids) (d.adj ||= {})[id] = 0;
        if (d.extra) delete d.extra[mid];
        if (d.ask) delete d.ask[mid];
      });
      if (homeMeal === mid) homeMeal = null;
      render();
      toast(`${mealShort(m)}${done.length ? ': o resto' : ''} tirado de hoje`, () => {
        editDay(date, d => {
          for (const id of ids) { if (before.adj[id] == null) delete d.adj[id]; else d.adj[id] = before.adj[id]; }
          if (before.extra) (d.extra ||= {})[mid] = before.extra;
          if (before.ask) (d.ask ||= {})[mid] = before.ask;
        });
        render();
      });
      break;
    }
    case 'entry-skip': {
      // alimento já marcado: do plano vira "Tirado de hoje"; avulso ou sugestão aceita sai do dia
      const mealId = el.dataset.meal, day = getDay(date), arr = day.meals[mealId] || [], idx = arr.findIndex(x => x.id === el.dataset.id);
      if (idx < 0) break;
      const removed = arr[idx], pl = removed.pl, was = pl ? (day.adj || {})[pl] : undefined;
      editDay(date, d => { d.meals[mealId].splice(idx, 1); if (pl) (d.adj ||= {})[pl] = 0; });
      render();
      toast(pl ? 'Tirado de hoje' : `${removed.n} removido`, () => {
        editDay(date, d => { (d.meals[mealId] ||= []).splice(idx, 0, removed); if (pl) { if (was === undefined) delete d.adj[pl]; else d.adj[pl] = was; } });
        render();
      });
      break;
    }
    case 'food-out': {
      const f = food(el.dataset.f); if (!f) break;
      const {meal, item, x} = el.dataset, b = buyOf(f), snap = outSnap();
      pantrySet(b.k, {s: 'fim'}, {n: b.n, f: f.id});
      const it = item && findPlanItem(meal, item);
      editDay(date, d => {
        if (it) outMark(d, it, b.k, 0, 0);
        else if (x) d.extra[meal] = d.extra[meal].filter(y => y.id !== x);
      });
      render();
      if (!outSheet(b.k, b.n, snap)) { if (!$('#sheet').hidden) closeSheet(); toast(`${b.n} acabou. Está na lista de compras.`, () => outUndo(snap)); }
      break;
    }
    case 'out-swap': case 'out-skip': {
      const c = sheetCtx; if (!c || !c.outK) break;
      const snap = c.outSnap || outSnap(), f = a === 'out-swap' ? food(el.dataset.f) : null;
      outApply(c.outK, f && f.id); closeSheet(); render();
      toast(f ? `Trocado por ${f.n.toLowerCase()}` : 'Tirado até você comprar', () => outUndo(snap));
      break;
    }
    case 'out-undo': { const c = sheetCtx; closeSheet(); if (c && c.outSnap) outUndo(c.outSnap); break; }
    case 'skip-item': {
      const id = el.dataset.item;
      editDay(date, d => { (d.adj ||= {})[id] = 0; if (d.adjS) delete d.adjS[id]; });
      render();
      toast('Tirado de hoje', () => { editDay(date, d => { delete d.adj[id]; }); render(); });
      break;
    }
    case 'eat-all': {
      const mealId = el.dataset.meal;
      const items = (S.plan.meals[mealId] || []).filter(it => it.opts[0] && food(it.opts[0].f));
      editDay(date, d => {
        const arr = (d.meals[mealId] ||= []);
        for (const it of items) if (!arr.some(e => e.pl === it.id) && planQ(date, it) > 0) { const oi = planOi(date, it); arr.push(makeEntry(it.opts[oi].f, planQ(date, it), {pl: it.id, oi})); }
        for (const x of ((d.extra || {})[mealId] || [])) if (food(x.f)) arr.push(makeEntry(x.f, x.q, x.own ? {sug: x} : {comp: true, sug: x}));
        if (d.extra) delete d.extra[mealId];
      });
      render(); feito();
      toast('Refeição marcada. Toque num alimento para trocar ou ajustar.');
      break;
    }
    case 'eat-item': {
      const it = findPlanItem(el.dataset.meal, el.dataset.item);
      const oi = planOi(date, it);
      editDay(date, d => (d.meals[el.dataset.meal] ||= []).push(makeEntry(it.opts[oi].f, planQ(date, it), {pl: it.id, oi})));
      animKey = 'it:' + it.id; render(); feito();
      break;
    }
    case 'uneat': {
      const mealId = el.dataset.meal;
      // sugestão aceita volta a ser sugestão ao desmarcar; só sai pelo ×
      editDay(date, d => {
        const e = (d.meals[mealId] || []).find(x => x.id === el.dataset.id);
        d.meals[mealId] = (d.meals[mealId] || []).filter(x => x.id !== el.dataset.id);
        // alimento avulso ou sugestão: desmarcar volta para o planejado (cinza escuro); só sai pelo ×
        if (e && !e.pl) ((d.extra ||= {})[mealId] ||= []).push(e.sug || {id: uid(), f: e.f, q: e.q, own: !e.comp});
      });
      render();
      break;
    }
    case 'extra-sheet': extraSheet(el.dataset.meal, el.dataset.id); break;
    case 'pending-sheet': pendingSheet(el.dataset.meal, el.dataset.item); break;
    case 'eat-opt': {
      const {mealId, itemId} = el.dataset.meal ? {mealId: el.dataset.meal, itemId: el.dataset.item} : sheetCtx;
      delete openSubs[`${date}:${mealId}:${itemId}`];
      // escolher a troca num item cinza só planeja: continua cinza (não conta como comido),
      // mas o dia já passa a contar com ela e o sugestor ajusta a diferença
      const it = findPlanItem(mealId, itemId), oi = +el.dataset.oi, o = it.opts[oi];
      const prev = {a: ((S.days[date] || {}).adj || {})[it.id], o: ((S.days[date] || {}).adjO || {})[it.id]};
      editDay(date, d => {
        if (oi === 0) { delete (d.adj || {})[it.id]; delete (d.adjO || {})[it.id]; }
        else { (d.adj ||= {})[it.id] = o.q; (d.adjO ||= {})[it.id] = oi; }
      });
      closeSheet(); render();
      toast(oi === 0 ? 'Voltou ao principal' : 'Troca planejada. Marque quando comer', () => { editDay(date, d => { if (prev.a == null) delete (d.adj || {})[it.id]; else (d.adj ||= {})[it.id] = prev.a; if (prev.o == null) delete (d.adjO || {})[it.id]; else (d.adjO ||= {})[it.id] = prev.o; }); render(); });
      break;
    }
    case 'eat-other': { const {meal, item, entry} = el.dataset; swapFind(entry ? {meal, entry} : {meal, item}); break; }

    case 'gym': {
      const v = el.dataset.v === '1';
      editDay(date, d => {
        if (d.gym === v) { delete d.gym; delete d.gymT; return; }
        d.gym = v;
        if (v && !d.gymT) { const pt = plannedTraining(date); if (pt?.label) d.gymT = GYM_TYPES.includes(pt.label) ? pt.label : 'Outro'; }
        if (!v) delete d.gymT;
      });
      render();
      break;
    }
    case 'add-cardio': {
      const t = $('#c-type').value.trim(), m = num($('#c-min').value);
      if (!t) { toast('Diga qual exercício'); $('#c-type').focus(); return; }
      if (!m || m <= 0) { toast('Informe os minutos'); $('#c-min').focus(); return; }
      editDay(date, d => (d.cardio ||= []).push({id: uid(), t, min: r0(m)}));
      render();
      break;
    }
    case 'del-cardio': editDay(date, d => { d.cardio = d.cardio.filter(c => c.id !== el.dataset.id); }); render(); break;

    case 'plan-ver': cur.planV = el.dataset.id; render(); window.scrollTo({top: 0, behavior: 'smooth'}); break;
    case 'plan-new': planNewSheet(); break;
    case 'pn-sq': el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); break;
    case 'sq': {
      const v = el.dataset.v, P = el.dataset.wiz ? S.plan : planFor(cur.area === 'hoje' ? todayISO() : date) || S.plan, g = (S.settings.gen ||= {});
      const bEl = $('#sq-born'), sEl = $('#sq-sex');
      if (bEl) { const b = bEl.value; if (b) g.born = b; if (sEl) g.sex = sEl.value; if (v === 'nao' && !bornOk(g)) { toast('Preencha a data de nascimento'); bEl.focus(); break; } if (g.born) g.age = ageOf(g); }
      if (v === 'sim') { P.sugOff = 1; delete P.sugAsk; } else { P.sugAsk = 1; delete P.sugOff; }
      P.u = now(); S.plan.u = now(); S.settings.u = now(); carryMemo = {}; compMemo = {}; save(); render();
      if (v === 'sim') blockSheet('Sugestões desligadas', SQ_MSG); else toast(isMinor() ? 'Anotado' : 'Anotado. As sugestões seguem a sua dieta.');
      break;
    }
    case 'plan-new-ok': {
      const from = $('#pn-from').value, name = $('#pn-name').value.trim(), copy = $('#pn-copy').checked;
      if (!from) { toast('Escolha a data de início'); break; }
      const sq = $('#pn-sq button.on')?.dataset.v; if (!sq) { toast('Responda se a dieta foi feita para tratar alguma doença'); break; }
      const v = {id: 'p' + uid(), from, name, u: now(), meals: copy ? JSON.parse(JSON.stringify(editPlan().meals)) : {}, mealsCfg: JSON.parse(JSON.stringify(pmeals(editPlan())))};
      if (sq === 'sim') v.sugOff = 1; else v.sugAsk = 1;
      (S.planVers ||= []).push(v); S.plan.u = now(); rotatePlans(); cur.planV = v.id; save(); closeSheet(); render();
      toast(from > todayISO() ? `Começa a valer em ${shortDate(from)}` : 'Versão criada'); break;
    }
    case 'plan-del-ver': {
      const all = allPlans(), P = all.find(v => v.id === el.dataset.id) || editPlan(), now0 = P === S.plan, t0 = todayISO();
      const snap = JSON.stringify({plan: S.plan, vers: S.planVers || [], meals: S.settings.meals});
      if (now0 && (P.from || '') < t0) {
        // cancelar o plano que vale hoje: a partir de hoje fica sem plano, e os dias que passaram continuam com o deles
        S.planVers = [...(S.planVers || []), {id: 'p' + uid(), from: t0, name: 'Sem plano', u: now(), meals: {}, mealsCfg: JSON.parse(JSON.stringify(S.settings.meals))}]; rotatePlans();
      } else if (all.length < 2) { S.plan = {id: 'p' + uid(), from: P.from || '', name: '', meals: {}}; }
      else if (now0) {
        const rest = all.filter(v => v !== P); S.plan = rest.filter(v => (v.from || '') <= t0).pop() || rest[0]; S.planVers = rest.filter(v => v !== S.plan);
        if (S.plan.mealsCfg) { S.settings.meals = S.plan.mealsCfg; delete S.plan.mealsCfg; }
      } else S.planVers = (S.planVers || []).filter(v => v !== P);
      S.plan.u = now(); S.settings.u = now(); cur.planV = null; compMemo = {}; save(); render();
      toast(now0 ? 'Plano cancelado' : 'Plano apagado', () => { const x = JSON.parse(snap); S.plan = x.plan; S.planVers = x.vers; S.settings.meals = x.meals; S.plan.u = now(); S.settings.u = now(); compMemo = {}; save(); render(); }); break;
    }
    case 'card-day': cur.cardD = el.dataset.d; render(); break;
    case 'card-open': { const id = 'cd' + el.dataset.meal; planOpen[id] = !planOpen[id]; if (planOpen[id]) animKey = 'cd:' + el.dataset.meal; render(); break; }
    case 'card-see': cardSee(el.dataset.d, el.dataset.meal, el.dataset.v); break;
    case 'card-list': cardSheet(el.dataset.d, el.dataset.meal); break;
    case 'card-more': cardMore(el.dataset.meal, el.dataset.d, !!el.closest('#sheet')); break;
    case 'card-pq': cardUse(el.dataset.d, el.dataset.meal, el.dataset.v, true, true); break;
    case 'card-use': cardUse(el.dataset.d, el.dataset.meal, el.dataset.v, el.dataset.ok === '1'); break;
    case 'plan-open': { const id = el.dataset.meal; planOpen[id] = !planOpen[id]; if (planOpen[id]) animKey = 'pv:' + id; render(); break; }
    case 'plan-del-item': {
      const P = editPlan(), arr = P.meals[el.dataset.meal] || [], i = arr.findIndex(x => x.id === el.dataset.item); if (i < 0) break;
      const [it] = arr.splice(i, 1); S.plan.u = now(); compMemo = {}; save(); render();
      toast(`${(food(it.opts[0]?.f) || {n: 'Alimento'}).n} saiu do plano`, () => { arr.splice(i, 0, it); S.plan.u = now(); compMemo = {}; save(); render(); }); break;
    }
    case 'plan-gen': planGenSheet(); break;
    case 'plan-quick': planQuick(); break;
    case 'intro-all': introAll(); break;
    case 'tip': tipAnswer(el.dataset.k, !!el.dataset.v); break;
    case 'tip-supp': { const v = $('#tip-supp').value.trim(); if (!v) { toast('Escreva o nome'); break; } supps().push(v); introSave(); closeSheet(); render(); toast('Adicionado às tarefas do dia'); break; }
    case 'tgen': tgenGo(); break;
    case 'tg-set': { const k = el.dataset.k, v = el.dataset.v; sheetCtx.tq[k] = ['min', 'cdays'].includes(k) ? +v : v; el.parentElement.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === el)); break; }
    case 'tg-day': { const d = +el.dataset.d, ds = sheetCtx.tq.days, i = ds.indexOf(d); if (i >= 0) ds.splice(i, 1); else ds.push(d); el.classList.toggle('on', i < 0); break; }
    case 'tg-next': { const q = sheetCtx.tq; if (!q.days.length) { toast('Escolha pelo menos 1 dia'); break; } sheetCtx.tdraft = buildTrain(q); tgenPreview(); break; }
    case 'tg-back': { const q = sheetCtx.tq; S.settings.tgen = q; tgenSheet(); break; }
    case 'tg-use': tgenUse(); break;
    case 'avoid-add': avoidPicker(null); break;
    case 'restr-tog': {
      fixMark();
      const k = el.dataset.k, r = new Set(restrOn());
      if (r.has(k)) r.delete(k); else { r.add(k); if (k === 'vegano') r.delete('vegetariano'); if (k === 'vegetariano') r.delete('vegano'); if (k === 'vegano' || k === 'vegetariano') r.delete('pescetariano'); if (k === 'pescetariano') { r.delete('vegano'); r.delete('vegetariano'); } }
      S.settings.restr = [...r]; S.settings.u = now(); compMemo = {}; save();
      el.classList.toggle('on', r.has(k));
      if (k === 'vegano' || k === 'vegetariano' || k === 'pescetariano') document.querySelectorAll('[data-action="restr-tog"]').forEach(b => b.classList.toggle('on', r.has(b.dataset.k)));
      if ($('#sheet').hidden) { render(); fixSoon(); }
      break;
    }
    case 'avoid-gen': planGenRead(); sheetCtx = null; avoidPicker('gen'); break;
    case 'avoid-pick': { const fid = el.dataset.f; setAvoid(fid, avoidMap()[fid] ? '' : 'd'); el.querySelector('.nm').textContent = (avoidMap()[fid] ? '✓ ' : '') + food(fid).n; noBoxDraw(); break; }
    case 'avoid-del': setAvoid(el.dataset.f, ''); noBoxDraw(); if ($('#sheet').hidden) fixSoon(); break;
    case 'avoid-done': { const back = sheetCtx && sheetCtx.back; if (back === 'prefs') prefsSheet(); else if (back === 'gen') planGenSheet(); else if (back === 'prev') { sheetCtx = sheetCtx.keep; planGenBuild(); planGenPreview(); } else { closeSheet(); render(); fixSoon(500); } break; }
    case 'avoid-quick': case 'avoid-set': {
      const fid = el.dataset.f || (sheetCtx && sheetCtx.menuF), k = el.dataset.k; if (!fid) break;
      const was = avoidMap()[fid] || ''; setAvoid(fid, k); if (el.dataset.action === 'avoid-set') closeSheet(); render(); fixSoon(2500);
      toast(`${food(fid)?.n || 'Alimento'}: ${k ? 'anotado que você não come' : 'volta a ser sugerido'}`, () => { setAvoid(fid, was); render(); }); break; }
    case 'plan-edit': planEdit[el.dataset.meal] = !planEdit[el.dataset.meal]; if (planEdit[el.dataset.meal]) animKey = 'pm:' + el.dataset.meal; else { planOpen[el.dataset.meal] = true; toast('Plano salvo'); } render(); break;
    case 'plan-subs': openSubs[el.dataset.k] = !openSubs[el.dataset.k]; if (openSubs[el.dataset.k]) animKey = 'ps:' + el.dataset.k; render(); break;
    case 'plan-gen-ok': planGenerate(); break;
    case 'plan-gen-next': planGenNext(); break;
    case 'plan-gen-times': planGenNext(true); break;
    case 'plan-gen-again': sheetCtx.seed = (sheetCtx.seed || 0) + 1; planGenBuild(); planGenPreview(); break;
    // escolher o principal (Gian 28/12): abre as opções do item; escolher refaz o plano com ela e as quantidades certas
    case 'plan-gen-pick': { const v = sheetCtx.draft; v.openIt = v.openIt === el.dataset.it ? null : el.dataset.it; planGenPreview(); break; }
    case 'plan-gen-alt': (sheetCtx.pick ||= {})[el.dataset.pk] = el.dataset.n; planGenBuild(); planGenPreview(); break;
    case 'plan-gen-no': setAvoid(el.dataset.f, 'd'); planGenBuild(); planGenPreview(); toast(`${food(el.dataset.f)?.n}: anotado que você não come`); break;
    case 'plan-gen-avoid': { const keep = {...sheetCtx}; avoidPicker('prev'); sheetCtx.keep = keep; break; }
    case 'plan-gen-use': planGenUse(); break;
    case 'fix-ok': delete S.settings.fodGone; if (sheetCtx && sheetCtx.fix) { sheetCtx.onClose = sheetCtx.after || null; planFixApply(sheetCtx.fix); } break;
    case 'meta-ok': if (sheetCtx && sheetCtx.meta) { const sc = sheetCtx.meta, T = sheetCtx.T; sheetCtx.onClose = sheetCtx.after || null;
      planVersionEdit(`Ajustado em ${shortDate(todayISO())} (meta ${fmt0(T.k)} kcal)`, P => { const ids = new Set(); for (const x of sc.items) { const it = (P.meals[x.m.id] || []).find(y => y.id === x.it.id); if (!it) continue; const r = x.q / it.opts[0].q; it.opts = it.opts.map((o, j) => ({...o, q: j ? (o.q * r >= 20 ? Math.round(o.q * r / 5) * 5 : Math.round(o.q * r)) : x.q})); ids.add(it.id); } if (P.gen) Object.assign(P.gen, {k: T.k, p: T.P, c: T.C, g: T.G, tdee: Math.round(T.tdee)}); return ids; }); }
      break;
    case 'meta-gen': case 'fix-gen': prefQ = []; if (sheetCtx) sheetCtx.onClose = null; closeSheet(true); planGenSheet(); break;
    case 'meta-no': closeSheet(); break;
    case 'prefs': prefsSheet(); break;
    case 'carry-info': {
      const a = carryDelta(date), base = planDayTotal(date), g = dayGoal(date), left = carryLeft(date), row = (lab, m, u) => `<tr><td>${lab}</td><td>${fmt0(base[m])}${u}</td><td><b>${fmt0(g[m])}${u}</b></td><td class="muted">${a[m] ? (a[m] > 0 ? '+' : '−') + fmt0(Math.abs(a[m])) : '='}</td></tr>`;
      openSheet(`<h2>Meta ajustada</h2>
        <div class="small muted" style="margin-bottom:10px">Com “Equilibrar entre dias” ligado, o que sobrou ou faltou nos dias anteriores entra na meta ${date === todayISO() ? 'de hoje' : 'deste dia'}, até 20% por dia, sem descer de ${fmt0(kFloor())} kcal. A proteína não muda. O que não cabe vai para os próximos dias, até zerar.</div>
        <table class="carry-t"><tr><th></th><th>Plano</th><th>${date === todayISO() ? 'Hoje' : 'Neste dia'}</th><th></th></tr>${row('Calorias', 'k', '')}${row('Proteína', 'p', ' g')}${row('Carbo', 'c', ' g')}${row('Gordura', 'g', ' g')}</table>
        ${Math.abs(left.k) >= 30 ? `<div class="small" style="margin-top:10px">Seguindo esta meta, ainda ficam <b>${fmt0(Math.abs(left.k))} kcal</b> para ${left.k > 0 ? 'tirar dos' : 'somar aos'} próximos dias.</div>` : ''}
        <div class="small muted" style="margin-top:10px">Para desligar: Plano › Revisar preferências › Equilibrar entre dias.</div>
        <button class="btn primary wide" style="margin-top:14px" data-action="close-sheet">Entendi</button>`);
      break;
    }
    case 'micro-swap': {
      const x = (compCache.micro || [])[+el.dataset.i], o = x && x.sw && x.sw.opts[+el.dataset.j || 0]; if (!o) break;
      const {m, p} = x.sw, c = o.c, before = JSON.stringify(getDay(date));
      editDay(date, d => {
        if (c.oi >= 0) { (d.adj ||= {})[p.it.id] = c.q; (d.adjO ||= {})[p.it.id] = c.oi; }
        else { (d.adj ||= {})[p.it.id] = 0; ((d.extra ||= {})[m.id] ||= []).push({id: uid(), f: c.f.id, q: c.q, rep: p.it.id, was: p.f.id}); }
      });
      render(); toast(`Trocado: ${c.f.n}`, () => { S.days[date] = JSON.parse(before); save(); render(); });
      break;
    }
    case 'micro-add': {
      const x = (compCache.micro || [])[+el.dataset.i], o = x && x.add && x.add.opts[+el.dataset.j || 0]; if (!o) break;
      const mid = x.add.m.id, xid = uid();
      editDay(date, d => { ((d.extra ||= {})[mid] ||= []).push({id: xid, f: o.f.id, q: o.q}); });
      render(); toast(`${o.f.n} no ${x.add.m.name.replace(/^.*·\s*/, '')}`, () => { editDay(date, d => { d.extra[mid] = (d.extra[mid] || []).filter(y => y.id !== xid); if (!d.extra[mid].length) delete d.extra[mid]; }); render(); });
      break;
    }
    case 'micro-no': {
      const x = (compCache.micro || [])[+el.dataset.i]; if (!x || !(x.sw || x.add)) break;
      const ids = x.sw ? x.sw.opts.map(o => o.c.f.id) : x.add.opts.map(o => o.f.id);
      editDay(date, d => { d.miNo = [...new Set([...(d.miNo || []), ...ids])]; });
      render(); toast('Ok, mostro outras opções', () => { editDay(date, d => { d.miNo = (d.miNo || []).filter(id => !ids.includes(id)); }); render(); });
      break;
    }
    case 'pf-prio': { (S.settings.gen ||= {}).prio = el.dataset.v; S.settings.u = now(); save(); el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); break; }
    case 'avoid-add-pf': avoidPicker('prefs'); break;
    case 'pf-apply': sheetCtx = {onClose: prefsDone}; closeSheet(); break;
    case 'hq-ans': {
      const c = sheetCtx || {}, k = c.hq; if (!k) break;
      (S.settings.hq ||= {})[k] = {a: el.dataset.v, at: todayISO(), v: HQ_V}; S.settings.u = now(); save();
      if (el.dataset.v === 'nao') { const f = c.hqOk; sheetCtx = c.back ? {back: c.back} : null; if (f) f(); else closeSheet(); }
      else { if (c.hqNo) c.hqNo(); blockSheet(HQ[k].t, HQ[k].no, {back: c.back, onClose: c.after, redoOk: c.redoOk}, k, 'perguntas'); render(); }
      break;
    }
    case 'hq-done': { const c = sheetCtx || {}; if (c.back === 'prefs' && prefsState) prefsSheet(); else closeSheet(); render(); break; }
    case 'hq-redo': { const k = el.dataset.k, c = sheetCtx || {}; c.onClose = null; delete (S.settings.hq || {})[k]; S.settings.u = now(); save(); hqSheet(k, c.redoOk || (k === 'd' ? (c.back === 'prefs' ? () => prefsSheet() : planGenSheet0) : () => tgenGo()), {back: c.back, redoOk: c.redoOk}); break; }
    case 'hq-card': {
      (S.settings.hq ||= {}).d = {a: el.dataset.v, at: todayISO(), v: HQ_V}; S.settings.u = now(); compMemo = {}; carryMemo = {}; save(); render();
      if (el.dataset.v === 'sim') blockSheet(HQ.d.t, HQ.d.no, {redoOk: () => { closeSheet(); render(); }}, 'd', 'perguntas');
      break;
    }
    case 'age-ok': {
      const v = ($('#ag-born') || {}).value || '', g = (S.settings.gen ||= {});
      if (!bornOk({born: v})) { toast('Preencha a data de nascimento'); break; }
      g.born = v; g.age = ageOf(g); ageFix = false; S.settings.u = now(); save(); render(); scrollTo(0, 0); break;
    }
    case 'age-fix': ageFix = true; render(); break;
    case 'age-del': openSheet(`<h2>Apagar seus dados?</h2>
      <div style="margin-bottom:14px">Apaga tudo o que o Shape Up guardou neste aparelho${acct() ? ' e na sua conta' : ''}. Não dá para desfazer.</div>
      <button class="btn danger wide" data-action="age-del-ok">Apagar tudo</button>
      <button class="btn soft wide" style="margin-top:8px" data-action="close-sheet">Cancelar</button>`); break;
    case 'age-del-ok': wipeAll(); break;
    case 'hq-ask-pf': hqSheet('d', () => prefsSheet(), {back: 'prefs'}); break;
    case 'pf-discard': {
      const s0 = JSON.parse(prefsState ? prefsState.set0 : setSig()); s0.u = now(); if (S.settings.hq) s0.hq = S.settings.hq; else delete s0.hq;
      for (const k of Object.keys(S.settings)) delete S.settings[k];
      Object.assign(S.settings, s0);
      prefsState = null; fixPrev = null; compMemo = {}; carryMemo = {}; save();
      sheetCtx = null; closeSheet(); render(); toast('Suas preferências continuam como antes');
      break;
    }
    case 'fix-no': delete S.settings.fodGone; if (sheetCtx && sheetCtx.prio) { closeSheet(); break; } if (sheetCtx && sheetCtx.fix) { S.settings.fixNo = fixSig(sheetCtx.fix); S.settings.u = now(); save(); } closeSheet(); render(); break;
    case 'prio-set': {
      const g = (S.settings.gen ||= {}), old = g.prio || 'meio', v = el.dataset.v; if (v === old) break;
      g.prio = v; S.settings.u = now(); save(); render();
      const fx = prioFixes(v);
      if (fx.length) planFixSheet(fx, null, {prio: v, old}); else toast(`Prioridade: ${prioLabel(v)}. Nada muda no plano de agora; vale para o próximo gerado.`);
      break;
    }
    case 'fix-undo': { const pv = sheetCtx && sheetCtx.prev; if (!pv) break; S.settings.restr = pv.restr; S.settings.avoid = pv.avoid; S.settings.u = now(); compMemo = {}; save(); closeSheet(); render(); toast('Desmarcado'); break; }
    case 'fix-open': planFixSheet(); break;
    case 'ppk-set': { const pp = $('#pg-ppk'); if (pp) { pp.value = dec(+el.dataset.v); pp.dispatchEvent(new Event('change', {bubbles: true})); } break; }
    case 'gen-src': { const g = planGenRead(); g.kSrc = el.dataset.v; save(); $('#pg-est').innerHTML = genEstHtml(g); break; }
    case 'plan-gen-addmeal': {
      const i = sheetCtx.n++, row = document.createElement('div');
      row.className = 'row pg-meal'; row.style.cssText = 'margin-bottom:6px;gap:8px';
      row.innerHTML = `<input type="checkbox" id="pgm-on-${i}" checked><input class="input" type="time" id="pgm-t-${i}" value="15:00" style="width:128px;flex:none"><input class="input" id="pgm-n-${i}" value="Lanche">`;
      el.before(row); break;
    }
    case 'plan-add-item': {
      const mealId = el.dataset.meal;
      pickFood('Adicionar ao plano', (fid, q) => {
        (editPlan().meals[mealId] ||= []).push({id: uid(), opts: [{f: fid, q}]});
        planEdit[mealId] = true; S.plan.u = now(); save(); closeSheet(); render(); toast('Adicionado ao plano');
      }, {multi: c => mdPick(c, mealId, date, L => {
        for (const x of L) (editPlan().meals[mealId] ||= []).push({id: uid(), opts: [{f: x.f, q: x.q}]});
        planEdit[mealId] = true; S.plan.u = now(); save(); closeSheet(); render(); toast(L.length === 1 ? 'Adicionado ao plano' : `${L.length} alimentos adicionados ao plano`);
      })});
      sheetCtx.confirmLabel = 'Adicionar ao plano';
      break;
    }
    case 'plan-swap': {
      const {meal, item} = el.dataset, it = findPlanItem(meal, item, editPlan()); if (!it) break;
      const o = it.opts[0], f0 = food(o.f);
      pickFood(`Trocar ${f0 ? f0.n.toLowerCase() : 'alimento'}`, (fid, q) => planSet(meal, item, fid, q), f0 && !sugOff() ? {ref: {m: macrosOf(f0, o.q), q: o.q, f: f0.id, key: subKey(it), label: `${f0.n} ${fmt0(o.q)} g`}} : {});
      sheetCtx.confirmLabel = 'Trocar no plano';
      break;
    }
    case 'plan-set': {
      const {meal, item, oi, f: fid, q} = el.dataset, it = findPlanItem(meal, item, editPlan()); if (!it) break;
      if (fid) planSet(meal, item, fid, +q); else if (+oi && it.opts[+oi]) planSet(meal, item, it.opts[+oi].f, it.opts[+oi].q);
      break;
    }
    case 'plan-main': { // a troca tocada vira a principal (as gramas de cada uma ficam como estão: já são equivalentes)
      const it = (editPlan().meals[el.dataset.meal] || []).find(i => i.id === el.dataset.item), oi = +el.dataset.oi;
      if (!it || !oi || !it.opts[oi]) break;
      const [o] = it.opts.splice(oi, 1); it.opts.unshift(o); remapOi(it.id, j => j === oi ? 0 : j < oi ? j + 1 : j);
      S.plan.u = now(); save(); render(); toast(`${food(o.f) ? food(o.f).n : 'Troca'} agora é a principal`);
      break;
    }
    case 'plan-del-opt': {
      const arr = editPlan().meals[el.dataset.meal];
      const it = arr.find(i => i.id === el.dataset.item);
      it.opts.splice(+el.dataset.oi, 1); remapOi(it.id, j => j === +el.dataset.oi ? null : j > +el.dataset.oi ? j - 1 : j);
      if (!it.opts.length) arr.splice(arr.indexOf(it), 1);
      S.plan.u = now(); save(); render();
      break;
    }

    case 'range': cur.range = +el.dataset.v; render(); break;
    // projeção: troca só o cartão, para a tela não sair do lugar
    case 'proj-m': { projM = el.dataset.m; const c = el.closest('.proj-card'); if (c) c.outerHTML = projCardHtml(); break; }
    case 'proj-h': { projH = +el.dataset.h; const c = el.closest('.proj-card'); if (c) c.outerHTML = projCardHtml(); break; }
    case 'add-meal': { const id = 'm' + uid(); pmeals(editPlan()).push({id, name: '15:00 · Nova refeição'}); planEdit[id] = true; S.settings.u = now(); S.plan.u = now(); save(); render(); toast('Refeição criada: ajuste o horário e o nome'); break; }
    case 'del-meal': {
      const i = +el.dataset.i, arr = pmeals(editPlan());
      const removed = arr.splice(i, 1)[0];
      S.settings.u = now(); S.plan.u = now(); save(); render();
      toast(`${removed.name} removida`, () => { arr.splice(i, 0, removed); save(); render(); });
      break;
    }
  }
});

$('#sheet-backdrop').addEventListener('click', () => sheetDismiss());
$('#sheet-backdrop').addEventListener('touchmove', e => e.preventDefault(), {passive: false});
// teclado do iPhone: ele cobre a parte de baixo da tela sem mudar o tamanho da página. A folha fica presa
// acima do teclado (--kb) e nunca é mais alta que a área visível (--vvh)
if (window.visualViewport) {
  const vv = window.visualViewport, rs = document.documentElement.style;
  const fit = () => { const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); rs.setProperty('--kb', kb + 'px'); rs.setProperty('--vvh', Math.round(vv.height) + 'px'); document.documentElement.classList.toggle('kb', window.innerHeight - vv.height > 80); };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit();
}
{
  const sh = $('#sheet'); let sd = null;
  // dentro de uma lista que rola (busca de alimentos, restrições), o dedo rola a lista e não arrasta a folha
  const inScroller = el => { for (; el && el !== sh; el = el.parentElement) { if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true; } return false; };
  sh.addEventListener('touchstart', e => { sd = sh.scrollTop > 0 || e.touches.length > 1 || inScroller(e.target) ? null : {y0: e.touches[0].clientY, t0: Date.now(), dy: 0, on: false}; }, {passive: true});
  sh.addEventListener('touchmove', e => {
    // rolar a lista da busca baixa o teclado (aí aparece a lista inteira)
    const a = document.activeElement;
    if (sh.classList.contains('find') && a && a.matches('input:not([type=checkbox]), textarea') && sh.contains(a) && !e.target.closest('input, textarea')) a.blur();
    if (!sd) return;
    const dy = e.touches[0].clientY - sd.y0;
    if (!sd.on) { if (dy < -4) { sd = null; return; } if (dy > 10) { sd.on = true; sh.style.transition = 'none'; } else return; }
    e.preventDefault(); sd.dy = Math.max(0, dy - 10); sh.style.transform = `translateY(${sd.dy}px)`;
  }, {passive: false});
  sh.addEventListener('touchend', () => {
    if (!sd) return; const s0 = sd; sd = null; if (!s0.on) return;
    const v = s0.dy / Math.max(1, Date.now() - s0.t0);
    sh.style.transition = 'transform .2s ease-out';
    if ((s0.dy > 110 || v > 0.6) && ((sheetCtx && (sheetCtx.lock || (sheetCtx.back === 'prefs' && prefsState))) || prefsDirty())) { sh.style.transform = ''; setTimeout(() => { sh.style.transition = ''; sheetDismiss(); }, 200); }
    else if (s0.dy > 110 || v > 0.6) { sh.style.transform = 'translateY(100%)'; setTimeout(() => { sh.style.transition = ''; sh.style.transform = ''; closeSheet(true); }, 200); }
    else { sh.style.transform = ''; setTimeout(() => { sh.style.transition = ''; }, 220); }
  });
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').hidden) sheetDismiss();
  if (e.key === 'Enter' && (e.target.id === 'food-q' || e.target.id === 'av-q')) e.target.blur();
  if (e.key === 'Enter' && e.target.id === 'ac-pass') $('[data-action=acct-email][data-v=in]')?.click();
  if (e.key === 'Enter' && e.target.id === 'qty') $('[data-action="confirm-qty"], [data-action="save-entry"]')?.click();
  if (e.key === 'Enter' && (e.target.id === 'c-min' || e.target.id === 'c-type')) $('[data-action="add-cardio"]')?.click();
});

// campos que salvam ao sair (peso, gordura, tipo de treino, ajustes)
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.dataset.nat) { natToggle(t.dataset.nat, t.checked); return; }
  if (t.id === 'scan-file') { scanFile(t.files && t.files[0]); t.value = ''; return; }
  if (t.dataset.field) {
    const f = t.dataset.field;
    if (f === 'gymT') { editDay(cur.date, d => { d.gymT = t.value; delete d.gymM; }); render(); return; }
    const v = num(t.value);
    editDay(cur.date, d => { if (v == null) delete d[f]; else d[f] = v; });
    if (srcList().some(x => x.w === f || x.bf === f)) renderIdle();
    toast(v == null ? 'Removido' : 'Salvo');
    return;
  }
  if (t.dataset.supp != null) { const v = t.value.trim(), old = supps()[+t.dataset.supp]; if (v) { supps()[+t.dataset.supp] = v; if (old !== v && suppR()[old] != null) { suppR()[v] = suppR()[old]; delete suppR()[old]; } S.settings.u = now(); save(); toast('Salvo'); } return; }
  if (t.dataset.suppR != null) { const n = supps()[+t.dataset.suppR], v = num(t.value); if (n) { if (v) suppR()[n] = v; else delete suppR()[n]; S.settings.u = now(); save(); render(); toast('Salvo'); } return; }
  if (t.dataset.srcName) { const v = t.value.trim(), x = srcList().find(y => y.id === t.dataset.srcName); if (x && v && x.n !== v) { srcEdit(l => { l.find(y => y.id === x.id).n = v; }); renderIdle(); toast('Salvo'); } return; }
  if (t.dataset.mv) {
    const k = t.dataset.mv, v = num(t.value), sx = curSrc(); if (!sx) return;
    let a = assessAt(cur.date, sx.id);
    if (!a && v == null) return;
    if (!a) (S.assess ||= []).push(a = {data: cur.date, src: sx.id, v: {}});
    a.src = sx.id;
    if (v == null) delete a.v[k]; else a.v[k] = v;
    if (!Object.keys(a.v).length) S.assess = S.assess.filter(x => x !== a);
    save(); renderIdle(); toast(v == null ? 'Removido' : 'Salvo');
    return;
  }
  if (t.id === 's-cmin' || t.id === 's-cdays') { const v = num(t.value); if (v) { S.settings[t.id === 's-cmin' ? 'cardioMin' : 'cardioDays'] = r0(v); if (S.settings.gen) S.settings.gen.cMin = cardioWeek(); S.settings.u = now(); save(); toast('Salvo'); } return; }
  if (t.dataset.exp) { expSet(t.dataset.exp, t.checked); return; }
  if (t.id === 's-dupla') { duplaSet(t); return; }
  if (t.id === 's-premium') { premSet(t.checked); return; }
  if (t.id === 's-price') { S.settings.priceOn = t.checked; if (t.checked && S.settings.priceSP == null) S.settings.priceSP = priceMode() === 'both' || S.settings.priceMode == null; S.settings.u = now(); save(); render(); toast(t.checked ? 'Preços ligados' : 'Preços desligados'); return; }
  if (t.id === 's-carry') { S.settings.carry = t.checked; if (t.checked) S.settings.carryFrom = addDays(todayISO(), -1); S.settings.u = now(); carryMemo = {}; save(); toast(t.checked ? 'Ligado: vale a partir do saldo de ontem' : 'Desligado'); return; }
  if (t.id === 's-water') { const v = num(t.value); if (v) { S.settings.water = r0(v); S.settings.waterSet = true; S.settings.u = now(); save(); toast('Salvo'); } return; }
  if (t.id === 's-ppk') { const v = num(t.value); if (v) { S.settings.ppk = v; S.settings.u = now(); save(); toast('Meta atualizada'); } return; }
  if (t.id === 'pv-from' || t.id === 'pv-name') {
    const P = editPlan(); if (t.id === 'pv-from') { P.from = t.value || ''; P.at = now(); } else P.name = t.value.trim();
    S.plan.u = now(); rotatePlans(); cur.planV = P.id; save(); render(); toast('Salvo'); return;
  }
  if (t.dataset.mod) { (S.settings.mods ||= {})[t.dataset.mod] = t.checked; S.settings.u = now(); save(); render(); if (S.settings.wiz == null) toast(t.checked ? 'Ligado' : 'Desligado: some das telas'); return; }
  if (t.dataset.unF) { const f = food(t.dataset.unF); if (t.value === '+') { t.value = (unOf(f) || {one: 'g'}).one; medSheet(f, () => { closeSheet(); render(); }); } else { unSet(f, t.value); render(); } return; }
  if (t.dataset.planQ != null) {
    const [mid, iid, oi] = t.dataset.planQ.split('|'), it = (editPlan().meals[mid] || []).find(x => x.id === iid), pu = it && it.opts[+oi] && unOf(food(it.opts[+oi].f)), q = r1(parseFloat(t.value.replace(',', '.')) * (pu ? pu.g : 1));
    if (it && it.opts[+oi] && q > 0) {
      // mudou a principal: cada troca volta a bater com ela no macro do grupo (carbo do arroz, proteína da tilápia…)
      const q0 = it.opts[+oi].q, scale = +oi === 0 && q0 > 0 && q !== q0 && it.opts.length > 1 ? q / q0 : 0;
      it.opts[+oi].q = q;
      // o que ainda está guardado como troca acompanha a proporção
      if (scale) for (const o of it.opts.slice(1)) { const v = o.q * scale; o.q = v >= 20 ? Math.round(v / 5) * 5 : Math.max(1, Math.round(v)); }
      S.plan.u = now(); save(); render(); toast('Salvo no plano');
    }
    return;
  }
  if (t.dataset.mealName != null) { pmeals(editPlan())[+t.dataset.mealName].name = t.value.trim() || 'Refeição'; S.settings.u = now(); S.plan.u = now(); save(); render(); return; }
  if (t.dataset.split != null) { S.settings.split[t.dataset.split] = t.value.trim(); S.settings.u = now(); save(); toast('Salvo'); return; }
  if (t.id === 's-start') { S.settings.splitStart = t.value; S.settings.u = now(); save(); toast('Salvo'); return; }
  if (t.id === 's-del') {
    const ds = t.value.split(/[,;\n]+/).map(parseBrDate).filter(Boolean).sort();
    S.settings.deloads = ds; S.settings.u = now(); save(); toast(`${ds.length} semanas de deload salvas`); return;
  }
});

document.addEventListener('visibilitychange', () => { if (!cloud()) return; if (document.visibilityState === 'visible' || cloudTimer) cloudSync().catch(() => {}); });
document.addEventListener('visibilitychange', () => { if (!acct()) return; if (document.visibilityState === 'visible' && acctGate() === 'first') acctFirst(); else if (document.visibilityState === 'visible' || acctTimer) acctSync().catch(() => {}); });
// volta para hoje quando o app reabre num outro dia
let lastToday = todayISO();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && todayISO() !== lastToday) {
    if (cur.date === lastToday) cur.date = todayISO();
    lastToday = todayISO(); carryMemo = {}; compMemo = {};
    render();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { localStorage.setItem('diario-visto', Date.now()); return; }
  // com uma folha aberta a pessoa estava no meio de algo: fica onde estava
  if (!idleBack() || !$('#sheet').hidden) return;
  localStorage.setItem('diario-visto', Date.now());
  cur.area = 'hoje'; secHome(); localStorage.setItem('diario-area', 'hoje'); window.scrollTo(0, 0); render();
});
addEventListener('pagehide', () => localStorage.setItem('diario-visto', Date.now()));

if (NAT) {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (natTimer) natFlush(); } else natFlush(); });
  NAT.aoTocarLembrete(() => { closeSheet(true); cur.area = 'hoje'; cur.date = todayISO(); scrollTo(0, 0); render(); });
  natSoon();
}

// sem zoom por pinça no iPhone (o Safari ignora user-scalable=no)
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), {passive: false});
if (!NAT && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(r => {
    r.update();
  // o iPhone deixa o app aberto em segundo plano: ao voltar para ele, procura versão nova
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
  }).catch(() => {});
  // versão nova assumiu: recarrega na hora só se ninguém tocou em nada ainda. No meio do uso, espera o app sair da tela
  // (recarregar ali piscava, voltava para o topo e perdia o dia aberto)
  let reloaded = false; const hadSW = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadSW) return; pend = true; if (!used) go(); });
  let pend = false, used = false;
  const go = () => {
    if (!pend || reloaded || !$('#sheet').hidden || S.settings.wiz != null || demo || document.activeElement?.matches('input, select, textarea')) return;
    reloaded = true;
    sessionStorage.setItem('shape-volta', JSON.stringify({area: cur.area, sub: cur.sub, date: cur.date, hoje: todayISO(), y: scrollY}));
    location.reload();
  };
  for (const ev of ['pointerdown', 'keydown', 'scroll']) addEventListener(ev, () => { used = true; }, {capture: true, passive: true});
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') go(); });
}

S.plan.id = S.plan.id || 'p0';
commApply();
rotatePlans();
if (fixasFora()) save();
applyTheme();
// quem já tinha conta antes da v125: os dados daqui são dela, e a próxima sincronização confere se falta algo
{ const a = acct(); if (a && a.last && !a.first && !dono()) setDono({uid: a.uid, label: a.email || a.name || '', dirty: 1}); }
render(); if (volta) scrollTo(0, volta.y);
fixSoon(1200, true);
if (cloud()) cloudSync().catch(() => {});
if (gBack) googleBack(gBack); else if (acctGate() === 'first') acctFirst(); else if (acct()) acctSync().catch(() => {});
if (commStale()) commPull().catch(() => {});
amSoon(8000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') amSoon(3000); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && commStale()) commPull().catch(() => {}); });
})();
