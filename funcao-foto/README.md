# Função da foto

Recebe uma foto do app, confere o login e pede ao Claude Haiku 5.5 a lista de alimentos. Nunca devolve peso nem calorias. **Ainda não está no ar.** O app já sabe chamar (v141, `fotoAct` no app.js), então publique a função antes do app.

- `functions/ler.js`: o pedido ao Claude. `functions/pedido.js`: login, limites e erros. `functions/index.js`: ligação com o Firebase.
- Limites: 10 fotos por conta por dia e 200 somando todas as contas (dia de Brasília). Contadores em `fotoUso/{dia}` no Firestore, fora do alcance do app. Uma falha devolve a foto. A primeira foto do dia apaga as contagens dos dias anteriores.
- A foto não é guardada nem vai para o log. A Anthropic apaga os dados da API em até 30 dias, em regra.
- A chave fica no Secret Manager do projeto `shape-app-60c03`, com o nome `ANTHROPIC_API_KEY`. Nunca neste repositório.

## Testar

`cd functions && npm install && npm test` não usa a chave.

Com o Claude de verdade, no Cloud Shell (a chave não aparece na tela):

    ANTHROPIC_API_KEY="$(gcloud secrets versions access latest --secret=ANTHROPIC_API_KEY --project=shape-app-60c03)" node teste/fotos.js

Depois de publicar, `node teste/no-ar.js` confere o acesso e `node teste/no-ar.js conta` manda uma foto com uma conta de teste, apagada no fim.

## Publicar

Só depois do ok do Gian, da política de privacidade nova (o acordo da foto é pedido no app, na primeira vez: `FOTO_V`). Precisa do plano Blaze.

    firebase deploy --only functions:foto --project shape-app-60c03

Chamada do app: `POST https://southamerica-east1-shape-app-60c03.cloudfunctions.net/lerFoto`, com `Authorization: Bearer <token da conta>` e corpo `{"data": {"foto": "<base64>", "onde": "casa" ou "prato"}}`. Resposta: `{"result": {"itens": [{"n": "...", "ou": []}], "restam": 9}}`.
