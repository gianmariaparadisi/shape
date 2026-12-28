'use strict';
// Confere a função publicada. Sem argumento: só o que não precisa de conta (recusa sem login, liberação para o app).
// Com "conta": cria uma conta de teste, manda uma foto de prato e apaga a conta no fim.
const URL_FN = 'https://southamerica-east1-shape-app-60c03.cloudfunctions.net/lerFoto', APP = 'https://gianmariaparadisi.github.io';
const KEY = 'AIzaSyDdpP1GSOsFTFbnJ-mKTtVCpWaN5VnSemM'; // chave web do Firebase, a mesma do app.js: é pública
const FOTO = 'https://open-images-dataset.s3.amazonaws.com/validation/0e88bb0edb41c82c.jpg';
const pede = (foto, tok) => fetch(URL_FN, {method: 'POST', headers: {'Content-Type': 'application/json', Origin: APP, ...(tok ? {Authorization: `Bearer ${tok}`} : {})}, body: JSON.stringify({data: {foto, onde: 'prato'}})});
const auth = async (op, body) => {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${op}?key=${KEY}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const j = await r.json(); if (!r.ok) throw new Error(`${op}: ${j.error && j.error.message}`); return j;
};
(async () => {
  const pre = await fetch(URL_FN, {method: 'OPTIONS', headers: {Origin: APP, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type'}});
  console.log('liberação para o app:', pre.status, pre.headers.get('access-control-allow-origin'), pre.headers.get('access-control-allow-headers'));
  const sem = await pede('x'); console.log('sem login:', sem.status, await sem.text());
  if (process.argv[2] !== 'conta') return;
  const c = await auth('signUp', {email: `teste-foto-${Date.now()}@example.com`, password: require('crypto').randomBytes(18).toString('base64url'), returnSecureToken: true});
  try {
    const foto = Buffer.from(await (await fetch(FOTO)).arrayBuffer()).toString('base64');
    for (const [nome, f] of [['foto de prato', foto], ['arquivo que não é foto', 'eHh4']]) {
      const t = Date.now(), r = await pede(f, c.idToken); console.log(`${nome}:`, r.status, `${((Date.now() - t) / 1000).toFixed(1)} s`, await r.text());
    }
  } finally { await auth('delete', {idToken: c.idToken}); console.log('conta de teste apagada'); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
