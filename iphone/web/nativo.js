// Ponte entre as telas e o iPhone. O app.js usa window.ShapeNativo; no site ela não existe e nada disto roda.
(() => {
  const P = Capacitor.registerPlugin('Shape'), L = Capacitor.registerPlugin('LocalNotifications');
  const CHAVE = 'diario-dieta-v1';
  // pessoa que fecha a janela de login não é erro para mostrar
  const login = p => p.catch(e => { if (e && e.code === 'CANCELADO') e.cancelou = true; throw e; });
  let tocar = null, tocou = false;
  L.addListener('localNotificationActionPerformed', () => { if (tocar) tocar(); else tocou = true; });
  // uma troca de lembretes de cada vez, e só quando a lista muda
  let fila = Promise.resolve(), ultima = null;
  async function trocar(lista) {
    const chave = JSON.stringify(lista); if (chave === ultima) return;
    const {notifications} = await L.getPending();
    if (notifications.length) await L.cancel({notifications: notifications.map(n => ({id: n.id}))});
    if (lista.length && (await L.checkPermissions()).display === 'granted') {
      await L.schedule({notifications: lista.map(x => ({id: x.id, title: x.titulo, body: x.texto, schedule: {at: new Date(x.quando)}}))});
    }
    ultima = chave;
  }
  window.ShapeNativo = {
    guardar: texto => P.guardar({texto}),
    apagar: () => P.apagar(),
    compartilhar: (nome, texto) => P.compartilhar({nome, texto}),
    barra: escura => { P.barra({escura}).catch(() => {}); },
    // {token, nonce?, codigo?, nome?}
    entrar: (com, cliente) => login(com === 'apple' ? P.entrarApple() : P.entrarGoogle({cliente})),
    permitirLembretes: async () => (await L.requestPermissions()).display === 'granted',
    lembretes: lista => (fila = fila.catch(() => {}).then(() => trocar(lista))),
    lembretesMarcados: async () => (await L.getPending()).notifications,
    aoTocarLembrete: fn => { tocar = fn; if (tocou) { tocou = false; fn(); } },
    saudePermitir: (ler, gravar) => P.saudePermitir({ler, gravar}),
    saudeLer: desde => P.saudeLer({desde}),
    saudeGravar: (itens, remover) => P.saudeGravar({itens, remover}),
  };
  // o iPhone não tem navigator.vibrate: o toque curto vem do aparelho
  if (!navigator.vibrate) navigator.vibrate = () => { P.toque().catch(() => {}); return true; };
  // o armazenamento da tela pode ser limpo pelo iPhone; se sumiu, volta da cópia em arquivo antes de o app abrir
  const abrir = () => { const el = document.createElement('script'); el.src = 'app.js'; document.body.appendChild(el); };
  if (localStorage.getItem(CHAVE)) abrir();
  else P.ler().then(r => { if (r.texto) { JSON.parse(r.texto); localStorage.setItem(CHAVE, r.texto); } }).catch(() => {}).then(abrir);
})();
