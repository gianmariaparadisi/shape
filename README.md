# Shape Up

App web (PWA) de dieta e treino: plano alimentar com versões e substituições, registro das refeições com
assistente que sugere ajustes, água, musculação e aeróbico, peso por balança, medidas e evolução.
Tem gerador de plano alimentar e de treino por perguntas. Sem build e sem dependências.

- Link: https://gianmariaparadisi.github.io/shape/
- Só se usa com conta (Google ou e-mail e senha). Os dados ficam no aparelho (localStorage) e na conta (Firebase), que
  sincroniza sozinha. Quem usava sem conta entra uma vez e o que está no aparelho sobe para ela.
- No iPhone: abrir no Safari › Compartilhar › Adicionar à Tela de Início. O app da tela de início
  não divide os dados com o Safari: entre com a mesma conta nos dois.
- Bases de alimentos: `taco.js` (TACO 4ª ed., NEPA/Unicamp), `ibge.js` (IBGE POF 2008-2009),
  `foods.js` e `lanches.js` (porções de lanches e refeições prontas). `mercado.js`: alimentos de mercado sem marca
  (valor típico dos rótulos do Open Food Facts, ODbL, ou USDA). Nenhuma marca aparece nos nomes; `MERC_OLD` e `SEM_MARCA` ligam os
  ids antigos ao alimento comum, para plano, diário e receitas já salvos seguirem iguais.
- `grupos.js`: uma linha por alimento na busca, com as variações dentro; nomes do dia a dia e repetidos entre tabelas. Gerado, não editar à mão.
- `cardapio.js`: modelos de refeição do cardápio. As gramas saem na hora, para bater os macros de cada refeição do plano
  (`cardGen` em `app.js`); a 1 é a do plano, e as variações são do Premium.
- `receitas.js`: receitas nossas, em ingredientes da base e proporção de peso. kcal, macros e micros saem da soma.
  As variações (taco de carne, frango, camarão...) ficam em `fam(...)`, uma linha por receita: a busca mostra uma linha só e a folha
  tem os botões de recheio, com "Outro" para qualquer alimento. Variação nova é só mais um item na lista.
- Desafios com amigos: as regras do Firestore ficam em `firestore.rules` (cópia do que vai no console do Firebase) e o
  teste delas em `teste-regras/amigos.js`.
- `sw.js` deixa o app abrir sem internet (busca a versão nova sempre que há rede). A cada versão,
  subir `CACHE` em `sw.js` e o número em Ajustes.

Veio da pasta `diario/` do repositório casamento (até a versão 65).
