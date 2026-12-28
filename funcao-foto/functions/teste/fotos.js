'use strict';
// Manda 15 fotos públicas (Open Images) ao Claude de verdade e mostra as listas e o custo. Gasta crédito: uns centavos.
// Uso: ANTHROPIC_API_KEY na variável de ambiente e `node teste/fotos.js`. Com nomes de arquivo, lê esses: `node teste/fotos.js casa geladeira.jpg`
const fs = require('node:fs');
const Anthropic = require('@anthropic-ai/sdk').default;
const {lerFoto, tipoDaImagem, MODELO} = require('../ler');
const FOTOS = [
  ['test/049a2a3be2638bdd', 'casa'],
  ['test/094280157e036eb0', 'casa'],
  ['test/78387993904abdee', 'casa'],
  ['test/aafe49635fed3283', 'casa'],
  ['test/b97486b4cc0ceee4', 'casa'],
  ['test/a6e7bab3bd55558e', 'casa'],
  ['validation/1459f98b6a04c90e', 'casa'],
  ['validation/8558b8939a61623a', 'casa'],
  ['validation/fa04ae54a6903d5c', 'casa'],
  ['validation/00361cb81ebf27c3', 'prato'],
  ['validation/00e0a53e14bf2447', 'prato'],
  ['validation/0e88bb0edb41c82c', 'prato'],
  ['validation/3f2fee7cf68ec3ff', 'prato'],
  ['validation/516a089e0750d8d5', 'prato'],
  ['test/1210953330654fdb', 'casa'],
];
const PRECO = {entrada: 0.10 / 1e6, saida: 0.50 / 1e6}; // US$, Haiku 5.5, 28/12/2026

(async () => {
  const client = new Anthropic(), [onde, ...arqs] = process.argv.slice(2);
  const lista = arqs.length ? arqs.map(a => [a, onde]) : FOTOS;
  let custo = 0;
  console.log(MODELO);
  for (const [nome, lugar] of lista) {
    try {
      let b;
      if (arqs.length) b = fs.readFileSync(nome);
      else { const r = await fetch(`https://open-images-dataset.s3.amazonaws.com/${nome}.jpg`); if (!r.ok) throw new Error(`foto ${r.status}`); b = Buffer.from(await r.arrayBuffer()); }
      const t = Date.now(), {itens, uso} = await lerFoto(client, {data: b.toString('base64'), tipo: tipoDaImagem(b), onde: lugar});
      custo += uso.entrada * PRECO.entrada + uso.saida * PRECO.saida;
      console.log(`\n${nome} (${lugar}) ${((Date.now() - t) / 1000).toFixed(1)} s, ${uso.entrada}+${uso.saida} tokens\n  ${itens.map(x => x.n + (x.ou.length ? ` (ou ${x.ou.join(', ')})` : '')).join('; ') || 'nada'}`);
    } catch (e) { console.log(`\n${nome}: ${e.name} ${e.status || ''} ${e.message.slice(0, 200)}`); if (e.status === 401) break; }
  }
  console.log(`\nTotal: US$ ${custo.toFixed(4)} em ${lista.length} fotos`);
})();
