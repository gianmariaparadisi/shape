'use strict';
// Regras do pedido, sem nada do Firebase, para dar para testar.
const {ONDE, tipoDaImagem, lerFoto} = require('./ler');

const POR_PESSOA = 10;   // fotos por dia, por conta
const POR_DIA = 200;     // fotos por dia, somando todo mundo: protege o crédito se alguém criar muitas contas
const MAX_BYTES = 3e6;   // o app reduz a foto antes de mandar

class Recusa extends Error { constructor(codigo, msg) { super(msg); this.codigo = codigo; } }
const diaBR = d => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo'}).format(d);

async function atender({uid, dados, conta, client, agora = new Date(), log = () => {}}) {
  if (!uid) throw new Recusa('unauthenticated', 'Entre na sua conta para usar a foto.');
  const {foto, onde} = dados || {};
  if (typeof foto !== 'string' || !foto || !Object.hasOwn(ONDE, onde)) throw new Recusa('invalid-argument', 'Pedido incompleto.');
  if (foto.length > MAX_BYTES * 4 / 3 + 4) throw new Recusa('invalid-argument', 'A foto é grande demais.');
  const b = Buffer.from(foto, 'base64'), tipo = tipoDaImagem(b);
  if (!tipo) throw new Recusa('invalid-argument', 'Esta foto não abriu. Tente outra.');

  // conta antes de chamar, para pedidos ao mesmo tempo não passarem do limite
  const dia = diaBR(agora), r = await conta.reservar(uid, dia, POR_PESSOA, POR_DIA);
  if (!r.ok) throw new Recusa('resource-exhausted', r.quem === 'pessoa' ? `Você já usou as ${POR_PESSOA} fotos de hoje. Dá para falar ou escrever.` : 'A leitura de fotos parou por hoje. Dá para falar ou escrever.');
  try {
    const {itens, uso} = await lerFoto(client, {data: b.toString('base64'), tipo, onde});
    log({onde, itens: itens.length, ...uso}); // nunca a foto, a lista nem quem é
    return {itens, restam: POR_PESSOA - r.usadas};
  } catch (e) {
    await conta.devolver(uid, dia).catch(() => {});
    log({erro: e.name, status: e.status || null});
    throw new Recusa('unavailable', 'Não deu para ler a foto agora. Tente de novo ou escreva.');
  }
}

module.exports = {atender, Recusa, diaBR, POR_PESSOA, POR_DIA, MAX_BYTES};
