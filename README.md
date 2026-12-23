# Shape Up

App web (PWA) de dieta e treino: plano alimentar com versões e substituições, registro das refeições com
assistente que sugere ajustes, água, musculação e aeróbico, peso por balança, medidas e evolução.
Tem gerador de plano alimentar e de treino por perguntas. Sem build e sem dependências.

- Link: https://gianmariaparadisi.github.io/shape/
- Os dados ficam só no aparelho (localStorage). Backup em **Ajustes › Exportar dados**.
- No iPhone: abrir no Safari › Compartilhar › Adicionar à Tela de Início. O app da tela de início
  não divide os dados com o Safari: para passar os dados, exporte de um e importe no outro.
- Bases de alimentos: `taco.js` (TACO 4ª ed., NEPA/Unicamp), `ibge.js` (IBGE POF 2008-2009),
  `foods.js` e `lanches.js` (porções de lanches e refeições prontas).
- `sw.js` deixa o app abrir sem internet (busca a versão nova sempre que há rede). A cada versão,
  subir `CACHE` em `sw.js` e o número em Ajustes.

Veio da pasta `diario/` do repositório casamento (até a versão 65).
