'use strict';
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue, FieldPath} = require('firebase-admin/firestore');
const Anthropic = require('@anthropic-ai/sdk').default;
const {atender, Recusa} = require('./pedido');

const CHAVE = defineSecret('ANTHROPIC_API_KEY'); // fica no Secret Manager; nunca neste repositório
initializeApp();

async function limpar(db, dia) {
  const antes = await db.collection('fotoUso').where(FieldPath.documentId(), '<', dia).get();
  for (const d of antes.docs) await db.recursiveDelete(d.ref);
}

// Contadores em fotoUso/{dia}: as regras do Firestore não deixam o app ler nem escrever aqui
const conta = {
  reservar: async (uid, dia, maxP, maxT) => {
    const db = getFirestore(), t = db.doc(`fotoUso/${dia}`), p = t.collection('contas').doc(uid);
    const r = await db.runTransaction(async tx => {
      const [T, P] = await tx.getAll(t, p), nT = (T.get('n') || 0) + 1, nP = (P.get('n') || 0) + 1;
      if (nP > maxP) return {ok: false, quem: 'pessoa'};
      if (nT > maxT) return {ok: false, quem: 'todos'};
      tx.set(t, {n: nT}); tx.set(p, {n: nP});
      return {ok: true, usadas: nP, primeira: nT === 1};
    });
    // primeira foto do dia: apaga as contagens dos dias anteriores (a política diz que elas não ficam)
    if (r.primeira) await limpar(db, dia).catch(e => logger.warn('foto', {limpeza: e.name}));
    return r;
  },
  devolver: async (uid, dia) => {
    const db = getFirestore(), t = db.doc(`fotoUso/${dia}`), b = db.batch();
    b.update(t, {n: FieldValue.increment(-1)}); b.update(t.collection('contas').doc(uid), {n: FieldValue.increment(-1)});
    await b.commit();
  },
};

exports.lerFoto = onCall({
  region: 'southamerica-east1',
  secrets: [CHAVE],
  cors: ['https://gianmariaparadisi.github.io', 'capacitor://localhost'],
  memory: '512MiB', timeoutSeconds: 60, maxInstances: 3, concurrency: 10,
}, async req => {
  try {
    return await atender({
      uid: req.auth && req.auth.uid, // o Firebase já conferiu o login
      dados: req.data, conta, log: x => logger.info('foto', x),
      client: new Anthropic({apiKey: CHAVE.value().trim(), timeout: 25_000, maxRetries: 1}),
    });
  } catch (e) {
    if (e instanceof Recusa) throw new HttpsError(e.codigo, e.message);
    logger.error('foto', {erro: e.name});
    throw new HttpsError('internal', 'Não deu para ler a foto agora.');
  }
});
