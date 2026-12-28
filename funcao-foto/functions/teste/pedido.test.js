'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {atender, POR_PESSOA, diaBR} = require('../pedido');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const contaFalsa = (maxT = 1e9) => { const n = {}; let t = 0; return {n, reservar: async (u, d, mp) => (n[u + d] || 0) >= mp ? {ok: false, quem: 'pessoa'} : t >= maxT ? {ok: false, quem: 'todos'} : (t++, {ok: true, usadas: n[u + d] = (n[u + d] || 0) + 1}), devolver: async (u, d) => { n[u + d]--; t--; }}; };
const claude = (extra = {}) => { const c = {vistos: [], messages: {parse: async p => { c.vistos.push(p); return {stop_reason: 'end_turn', parsed_output: {itens: [{n: ' arroz ', ou: []}, {n: '', ou: []}]}, usage: {input_tokens: 10, output_tokens: 5}, ...extra}; }}}; return c; };
const cod = c => e => e.codigo === c;
const base = () => ({uid: 'a', dados: {foto: JPG, onde: 'prato'}, conta: contaFalsa(), client: claude()});

test('devolve a lista, sem peso, e quantas fotos restam', async () => {
  const b = base(); assert.deepEqual(await atender(b), {itens: [{n: 'arroz', ou: []}], restam: POR_PESSOA - 1});
  assert.equal(b.client.vistos[0].model, 'claude-haiku-5-5');
});
test('sem login não chama o Claude', async () => { const b = {...base(), uid: null}; await assert.rejects(atender(b), cod('unauthenticated')); assert.equal(b.client.vistos.length, 0); });
test('recusa o que não é foto, lugar desconhecido e foto enorme', async () => {
  for (const dados of [null, {}, {foto: Buffer.from('<html>').toString('base64'), onde: 'prato'}, {foto: JPG, onde: 'toString'}, {foto: 'A'.repeat(5e6), onde: 'casa'}]) {
    const b = {...base(), dados}; await assert.rejects(atender(b), cod('invalid-argument')); assert.deepEqual(b.conta.n, {});
  }
});
test('limite por pessoa, que volta no dia seguinte', async () => {
  const b = {...base(), agora: new Date('2026-12-28T12:00:00Z')};
  for (let i = 0; i < POR_PESSOA; i++) await atender(b);
  await assert.rejects(atender(b), cod('resource-exhausted')); assert.equal(b.client.vistos.length, POR_PESSOA);
  await atender({...b, uid: 'outra'}); await atender({...b, agora: new Date('2026-12-29T12:00:00Z')});
});
test('limite de todos', async () => { const b = {...base(), conta: contaFalsa(1)}; await atender(b); await assert.rejects(atender({...b, uid: 'z'}), cod('resource-exhausted')); });
test('falha do Claude não gasta a foto da pessoa nem mostra o erro', async () => {
  const b = {...base(), client: {messages: {parse: async () => { throw new Error('segredo'); }}}};
  await assert.rejects(atender(b), e => e.codigo === 'unavailable' && !e.message.includes('segredo')); assert.deepEqual(Object.values(b.conta.n), [0]);
  await assert.rejects(atender({...base(), client: claude({stop_reason: 'max_tokens'})}), cod('unavailable'));
});
test('o dia é o de Brasília', () => assert.equal(diaBR(new Date('2026-12-29T02:00:00Z')), '2026-12-28'));
