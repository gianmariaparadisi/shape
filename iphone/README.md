# Shape no iPhone

O aplicativo leva as telas dentro dele: `npm run preparar` copia o app da raiz do repositório para `www/` e atualiza o
projeto do Xcode. Não há telas próprias aqui; mudou o `app.js`, o aplicativo muda na próxima versão enviada à Apple.

- `web/nativo.js`: ponte entre as telas e o iPhone (`window.ShapeNativo`; no site ela não existe).
- `ios/App/App/ShapePlugin.swift`: cópia dos dados em arquivo, compartilhar, login com Apple e Google.
- `ios/App/App/Saude.swift`: app Saúde. `scripts/telas.js`: monta `www/`.
- `teste/rodar.sh`: compila, abre no simulador, permite Saúde e notificações e confere o resultado. Roda no GitHub a cada
  pull request (`.github/workflows/iphone.yml`).

## Abrir num Mac

Node 24 ou mais novo e Xcode 26 ou mais novo: `cd iphone && npm install && npm run abrir`. Em *Signing & Capabilities*,
escolher o time da conta de desenvolvedor.

## Falta para enviar à Apple

- Conta no Apple Developer Program (sem data). Nome: Shape Up (escolhido em 23/12/2026; conferir se está livre na App Store). O identificador `app.shape.dieta` pode mudar até o primeiro envio; depois, nunca mais.
- Firebase: cadastrar um app iOS com esse identificador e ligar o login com Apple (com a chave da Apple, para desfazer a
  autorização ao apagar a conta).
- Google: criar um cliente OAuth do tipo iOS no mesmo projeto e pôr em `FB.googleIos` no `app.js`. Vazio, o botão não aparece.
- Na ficha da App Store: política https://appshapeup.com/privacidade e suporte https://appshapeup.com/suporte (os dois já estão em Ajustes › Dados).
- Testar num iPhone de verdade: login com a Apple, apagar a conta e a notificação na hora.
