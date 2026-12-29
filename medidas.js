// Medidas para quem não sabe quanto pesa uma batata (Gian 28/12). Todos os pesos são aproximados.
// Fontes: UFN = Disciplinarum Scientia (Santa Maria), pesagem de alimentos inteiros, com casca, em pequeno/médio/grande;
//   UFSC = manual de pesos e medidas caseiras (TCC, repositório da UFSC); MC = tabela de hortifruti Menu Control (peso
//   limpo, passado para inteiro com o fator de precos.js); USDA = SR28. O que não tem fonte fica sem medida.
// Campos de cada alimento (id sem o "b:"):
//   u: ['a' ou 'o', singular, plural], s: [pequena, média, grande] em g como se compra (com casca, cru); 0 = sem dado
//   i: 1 = come a unidade inteira (conta por dia: 13 dias, 13 peras); x: 1 = coisa miúda, sem tamanho no texto
//   p: [singular, plural, g] medida no prato, quando não é a unidade
//   b: [singular, plural, g] embalagem mais comum (tamanho que mais aparece no catálogo do Oba, dez/2026)
//   c: 1 = na compra também conta por essa medida do prato (filés, fatias)
//   k, n: nome de compra, quando muda (ovo frito e ovo cozido são o mesmo "Ovo"); l: 1 = líquido
(() => {
const A = 'a', O = 'o';
const ovo = {k: 'ovo', n: 'Ovo', u: [O, 'ovo', 'ovos'], x: 1, ov: 50};
const til = {k: 'file-de-tilapia', n: 'Filé de tilápia', p: ['filé médio', 'filés médios', 109], c: 1}; // UFSC
const sopa = g => ['colher de sopa', 'colheres de sopa', g], conc = ['concha', 'conchas', 86], serv = g => ['colher de servir', 'colheres de servir', g];
const bife = ['bife médio', 'bifes médios', 65], frango = ['filé médio', 'filés médios', 78], moida = serv(32), pega = g => ['pegador', 'pegadores', g]; // UFSC
const pct = (g, t = 'pacote') => [`${t} de ${g >= 1000 ? g / 1000 + ' kg' : g + ' g'}`, `${t}s de ${g >= 1000 ? g / 1000 + ' kg' : g + ' g'}`, g];
const frut = (g, a, b, s, m = {}) => ({u: [g, a, b], s, i: 1, ...m}), leg = (g, a, b, s, m = {}) => ({u: [g, a, b], s, ...m});
const batata = [80, 123, 155], abobr = {u: [A, 'abobrinha', 'abobrinhas'], s: [0, 0, 323], p: serv(48)};
window.MEDIDAS = {
  // cereais, feijões, pães
  'arroz-branco-cozido': {p: sopa(25), b: pct(1000)}, 'arroz-integral-cozido': {p: sopa(25), b: pct(1000)}, 'arroz-7-graos-cozido': {p: sopa(25), b: pct(1000)},
  'feijao-carioca-cozido': {p: conc, b: pct(1000)}, 'feijao-preto-cozido': {p: conc, b: pct(1000)}, 'lentilha-cozida': {p: conc, b: pct(350)},
  'grao-de-bico-cozido': {p: ['xícara', 'xícaras', 164], b: pct(350)}, 'quinoa-cozida': {p: ['xícara', 'xícaras', 185], b: pct(200)},
  'macarrao-cozido': {p: pega(51), b: pct(500)}, 'macarrao-integral-cozido': {p: pega(51), b: pct(500)}, 'macarrao-de-arroz-cozido': {p: pega(51), b: pct(500)},
  'cuscuz-de-milho-cozido': {b: pct(400)}, 'pao-frances': {u: [O, 'pão', 'pães'], s: [0, 50, 0], x: 1, i: 1}, 'pao-de-forma-integral': {b: pct(400)}, 'pao-de-forma-de-milho': {b: pct(400)},
  'farelo-de-aveia': {b: pct(200)}, 'aveia-em-flocos': {b: pct(200)}, 'goma-de-tapioca': {p: sopa(10), b: pct(500)}, 'granola': {b: pct(200)},
  // tubérculos (UFN; mandioca e mandioquinha UFSC)
  'batata-inglesa-cozida': leg(A, 'batata', 'batatas', batata), 'batata-doce-cozida': leg(A, 'batata-doce', 'batatas-doces', [140, 165, 194]),
  'mandioquinha-cozida': leg(A, 'mandioquinha', 'mandioquinhas', [0, 155, 0]), 'mandioca-cozida': leg(O, 'pedaço', 'pedaços', [0, 197, 0]), 'inhame-cozido': leg(O, 'inhame', 'inhames', [46, 82, 102]),
  // carnes, peixes, ovos (UFSC)
  'peito-de-frango-grelhado': {k: 'peito-de-frango', n: 'Peito de frango', p: frango, c: 1}, 'peito-de-frango-cru': {k: 'peito-de-frango', n: 'Peito de frango'}, 'peito-de-frango-desfiado': {k: 'peito-de-frango', n: 'Peito de frango'},
  'patinho-grelhado': {p: bife, c: 1}, 'alcatra-grelhada': {p: bife, c: 1}, 'contrafile-grelhado-sem-gordura': {n: 'Contrafilé', k: 'contrafile', p: bife, c: 1}, 'maminha-grelhada': {p: bife, c: 1},
  'patinho-moido-refogado': {p: moida}, 'acem-moido-cozido': {p: moida}, 'tilapia-grelhada': til, 'file-de-tilapia-cozido': til, 'camarao-cozido': {p: ['camarão', 'camarões', 5.9], k: 'camarao', n: 'Camarão'},
  'ovo-inteiro-cozido': ovo, 'ovo-frito': ovo, 'ovo-mexido': ovo, 'clara-de-ovo-cozida': {k: 'clara-de-ovo', n: 'Clara de ovo', p: ['clara', 'claras', 33], c: 1}, 'ovo-de-codorna-cozido': {k: 'ovo-de-codorna', n: 'Ovo de codorna', u: [O, 'ovo de codorna', 'ovos de codorna'], x: 1, ov: 10},
  'atum-em-conserva-agua': {n: 'Atum em água', k: 'atum-em-agua'}, 'atum-solido-em-oleo': {n: 'Atum em óleo', k: 'atum-em-oleo'}, 'sardinha-em-conserva-oleo': {n: 'Sardinha em óleo', k: 'sardinha-em-oleo'},
  // leite e queijos
  'queijo-minas-frescal': {p: ['fatia', 'fatias', 30], c: 1}, 'queijo-mucarela': {p: ['fatia', 'fatias', 15], c: 1}, 'presunto-cozido': {p: ['fatia', 'fatias', 15], c: 1}, 'peito-de-peru-fatiado': {p: ['fatia', 'fatias', 15], c: 1},
  'whey-protein-concentrado': {b: ['pote de 450 g', 'potes de 450 g', 450]}, 'whey-protein-isolado': {b: ['pote de 450 g', 'potes de 450 g', 450]}, 'omega-3-capsula-de-oleo-de-peixe': {n: 'Ômega 3', k: 'omega-3', u: [A, 'cápsula', 'cápsulas'], x: 1, ov: 1.5},
  'leite-integral': {l: 1, b: ['caixa de 1 L', 'caixas de 1 L', 1000]}, 'leite-desnatado': {l: 1, b: ['caixa de 1 L', 'caixas de 1 L', 1000]},
  'iogurte-natural-integral': {b: ['pote de 170 g', 'potes de 170 g', 170]}, 'iogurte-natural-desnatado': {b: ['pote de 170 g', 'potes de 170 g', 170]},
  'queijo-cottage': {b: ['pote de 200 g', 'potes de 200 g', 200]}, 'ricota': {p: ['fatia média', 'fatias médias', 30]}, 'requeijao-cremoso': {b: ['pote de 200 g', 'potes de 200 g', 200]}, 'manteiga': {b: ['pote de 200 g', 'potes de 200 g', 200]},
  // gorduras, castanhas, doces
  'azeite-de-oliva': {l: 1, pp: ['colher de chá', 'colheres de chá', 4.6], b: ['garrafa de 500 ml', 'garrafas de 500 ml', 460]}, 'oleo-de-soja': {l: 1, pp: ['colher de chá', 'colheres de chá', 4.6], b: ['garrafa de 900 ml', 'garrafas de 900 ml', 828]},
  'pasta-de-amendoim-integral': {b: ['pote de 600 g', 'potes de 600 g', 600]}, 'amendoim-torrado': {p: sopa(9.4)}, 'castanha-de-caju': {p: ['castanha', 'castanhas', 2.2]}, 'amendoas': {p: ['amêndoa', 'amêndoas', 1.4]},
  'castanha-do-para': {p: ['castanha', 'castanhas', 4]}, 'chia': {b: pct(120)}, 'mel': {b: ['pote de 300 g', 'potes de 300 g', 300]}, 'cafe-coado-sem-acucar': {k: 'cafe', n: 'Café', b: pct(250)}, 'proteina-texturizada-de-soja-seca': {p: sopa(13.4)},
  // frutas (UFN; kiwi, ameixa, figo, caqui, romã e nectarina USDA; pêssego UFSC; tangerina MC)
  'banana-prata': frut(A, 'banana', 'bananas', [83, 112, 150]), 'banana-nanica': frut(A, 'banana', 'bananas', [0, 117, 0]), 'maca': frut(A, 'maçã', 'maçãs', [146, 159, 200]), 'pera': frut(A, 'pera', 'peras', [154, 215, 289]),
  'laranja-pera': frut(A, 'laranja', 'laranjas', [137, 177, 253]), 'laranja-lima': frut(A, 'laranja', 'laranjas', [137, 177, 253]), 'goiaba-vermelha': frut(A, 'goiaba', 'goiabas', [123, 163, 204]), 'kiwi': frut(O, 'kiwi', 'kiwis', [0, 81, 0], {x: 1}),
  'tangerina-ponca': frut(A, 'tangerina', 'tangerinas', [143, 193, 0]), 'pessego': frut(O, 'pêssego', 'pêssegos', [91, 141, 197]), 'ameixa-crua': frut(A, 'ameixa', 'ameixas', [0, 73, 0], {x: 1}), 'nectarina': frut(A, 'nectarina', 'nectarinas', [142, 0, 0]),
  'figo': frut(O, 'figo', 'figos', [0, 53, 67]), 'caqui': frut(O, 'caqui', 'caquis', [0, 185, 0], {x: 1}), 'maracuja': frut(O, 'maracujá', 'maracujás', [210, 227, 307]), 'morango': {p: ['morango', 'morangos', 15]}, 'uva': {p: ['uva', 'uvas', 6.2]},
  'mamao-papaia': leg(O, 'mamão', 'mamões', [311, 487, 559]), 'mamao-formosa': leg(O, 'mamão', 'mamões', [459, 749, 783], {p: ['fatia média', 'fatias médias', 153]}), 'manga': leg(A, 'manga', 'mangas', [326, 436, 545]), 'manga-tommy': leg(A, 'manga', 'mangas', [326, 436, 545]),
  'abacaxi': leg(O, 'abacaxi', 'abacaxis', [679, 805, 861], {p: ['rodela', 'rodelas', 100]}), 'abacate': leg(O, 'abacate', 'abacates', [630, 722, 940], {p: sopa(14)}), 'melao': {p: ['fatia média', 'fatias médias', 142]}, 'acerola': {p: ['acerola', 'acerolas', 4.8]},
  // verduras e legumes (UFN, UFSC; cenoura, berinjela e jiló MC; o resto USDA)
  'cenoura-cozida': leg(A, 'cenoura', 'cenouras', [60, 132, 0], {k: 'cenoura', n: 'Cenoura'}), 'cenoura-crua': leg(A, 'cenoura', 'cenouras', [60, 132, 0], {k: 'cenoura', n: 'Cenoura'}), 'cenoura-baby': {p: ['cenourinha', 'cenourinhas', 10]},
  'beterraba-cozida': leg(A, 'beterraba', 'beterrabas', [82, 120, 143]), 'beterraba-crua': leg(A, 'beterraba', 'beterrabas', [82, 120, 143]), 'chuchu-cozido': leg(O, 'chuchu', 'chuchus', [111, 232, 301]), 'abobrinha-cozida': abobr, 'abobrinha-refogada': abobr,
  'tomate': leg(O, 'tomate', 'tomates', [0, 162, 0]), 'cebola-crua': leg(A, 'cebola', 'cebolas', [87, 154, 215]), 'cebola-cozida': leg(A, 'cebola', 'cebolas', [87, 154, 215]), 'pepino': leg(O, 'pepino', 'pepinos', [0, 240, 0]),
  'pimentao-verde-cru': leg(O, 'pimentão', 'pimentões', [0, 211, 0]), 'pimentao-vermelho-cru': leg(O, 'pimentão', 'pimentões', [0, 211, 0]), 'pimentao-amarelo-cru': leg(O, 'pimentão', 'pimentões', [0, 211, 0]), 'berinjela-cozida': leg(A, 'berinjela', 'berinjelas', [0, 0, 230]),
  'brocolis-cozido': {p: ['florete médio', 'floretes médios', 28], b: ['maço', 'maços', 608]}, 'couve-flor-cozida': {p: ['florete médio', 'floretes médios', 36]}, 'jilo-cozido': leg(O, 'jiló', 'jilós', [0, 29, 0], {x: 1}), 'quiabo-cozido': leg(O, 'quiabo', 'quiabos', [0, 12, 0], {x: 1}),
  'vagem-cozida': leg(A, 'vagem', 'vagens', [0, 12, 0], {x: 1}), 'aspargo-cozido': {p: ['aspargo', 'aspargos', 15]}, 'rabanete-cru': leg(O, 'rabanete', 'rabanetes', [0, 11, 0], {x: 1}), 'milho-verde-cozido': leg(A, 'espiga', 'espigas', [0, 206, 0], {x: 1}),
  'repolho-cru': {b: ['repolho', 'repolhos', 1045]}, 'repolho-refogado': {b: ['repolho', 'repolhos', 1045]}, 'repolho-roxo-cru': {b: ['repolho', 'repolhos', 1045]},
  'alface': {p: ['folha', 'folhas', 16]}, 'alface-roxa': {p: ['folha', 'folhas', 13]}, 'couve-refogada': {p: pega(13), k: 'couve-manteiga', n: 'Couve-manteiga'}, 'couve-manteiga-crua': {k: 'couve-manteiga', n: 'Couve-manteiga'}, 'espinafre-refogado': {k: 'espinafre', n: 'Espinafre'}, 'espinafre-cru': {k: 'espinafre', n: 'Espinafre'},
};
// quantos dias dura inteiro, fora do congelador (o maior tempo da faixa; extensão da Universidade de Nebraska e cidade
// de St. Paul, nos EUA). Vale o primeiro que casar com o nome de compra
window.DURA = [
  [/^(alface|rucula|agriao|espinafre|chicoria|almeirao|salada|bertalha|broto)/, 7], [/^(couve-flor|brocolis)/, 5], [/^couve/, 5], [/^acelga/, 7], [/^(abobrinha|vagem|quiabo|jilo)/, 5], [/^(berinjela|milho verde)/, 7], [/^pepino/, 7], [/^aspargo/, 4],
  [/^tomate/, 7], [/^pimentao/, 14], [/^(cenoura|beterraba|repolho|rabanete)/, 21], [/^alho-poro/, 14],
  [/^(morango|amora|framboesa)/, 3], [/^mirtilo/, 14], [/^banana/, 7], [/^mamao/, 5], [/^(abacate|pessego|nectarina|ameixa|goiaba|figo|caqui)/, 5], [/^(pera\b|kiwi|uva\b|manga|abacaxi|acerola)/, 7], [/^(melao|melancia)/, 14], [/^(laranja|tangerina|limao|maca\b)/, 21], [/^pao/, 7],
];
})();
// ---------- medidas do IBGE ----------
// Fonte: IBGE, Tabela de Medidas Referidas para os Alimentos Consumidos no Brasil (POF 2008-2009), 2011. Colheres e
// conchas cheias, tamanho médio. Cada alimento do ibge.js traz as suas ("f15 u100": fatia 15 g, unidade 100 g).
window.MED_UN = {
  u: ['unidade', 'unidades'], up: ['unidade pequena', 'unidades pequenas'], f: ['fatia', 'fatias'], bi: ['bife', 'bifes'], fi: ['filé', 'filés'], fo: ['folha', 'folhas'], es: ['espiga', 'espigas'],
  s: ['colher de sopa', 'colheres de sopa'], a: ['colher de servir', 'colheres de servir'], b: ['colher de sobremesa', 'colheres de sobremesa'], h: ['colher de chá', 'colheres de chá'], c: ['concha', 'conchas'], e: ['escumadeira', 'escumadeiras'], pg: ['pegador', 'pegadores'],
  po: ['pote', 'potes'], x: ['xícara', 'xícaras'], xc: ['xícara de café', 'xícaras de café'], ca: ['copo americano', 'copos americanos'], cm: ['copo de 240 ml', 'copos de 240 ml'], ta: ['taça', 'taças'], d: ['dose', 'doses'], l: ['lata', 'latas'],
  cx: ['coxa', 'coxas'], sc: ['sobrecoxa', 'sobrecoxas'], as: ['asa', 'asas'], pe: ['peito', 'peitos'], ps: ['posta', 'postas'], p: ['pedaço', 'pedaços'], bo: ['bola', 'bolas'], ep: ['espetinho', 'espetinhos'], g: ['gomo', 'gomos'], r: ['rodela', 'rodelas'],
  ra: ['ramo', 'ramos'], pu: ['punhado', 'punhados'], m: ['metade', 'metades'], pc: ['pacote', 'pacotes'], ba: ['barra', 'barras'], q: ['quadradinho', 'quadradinhos'], bg: ['bago', 'bagos'], ch: ['cacho', 'cachos'],
};
// Alimentos das outras listas (principais, TACO, marca, meus): vale a medida do alimento igual ou da mesma família no IBGE.
// Vale o primeiro que casar com o nome (minúsculo, sem acento nem pontuação). 'c' = só pronto: cru pesa diferente.
// Fora do IBGE: tomate-cereja 17 g (USDA). Cottage usa a colher do queijo cremoso; castanhas sem dado, o punhado das outras.
window.MED_FAM = [
  // queijos e frios
  [/^queijo.*(ralado|parmesao em po)/, 's15 h4'], [/^(queijo )?parmesao$/, 's15 h4'], [/^(queijo )?(prato|processado prato)\b/, 'f15'], [/^(queijo )?(mussarela|mucarela|mozarela|mozzarella)\b(?!.*(palito|cerej|bolinha|soro|bola))/, 'f20'],
  [/^queijo.*cottage|^cottage/, 's30 b15'], [/^queijo minas frescal|^queijo frescal/, 'f30'], [/^queijo (minas|canastra|colonial|do reino|reino)\b/, 'f45'], [/^queijo (de )?coalho\b(?!.*goiabada)/, 'f45 ep46'], [/^(queijo )?provolone/, 'f25'],
  [/^(queijo )?gorgonzola/, 'f38'], [/^(queijo )?ricota/, 'f35 s44'], [/^tofu|queijo tofu/, 'f20'], [/^requeijao|^queijo cremoso|^cream cheese|^creme de ricota/, 's30 b15 h7.5'], [/^queijo pasteurizado/, 'u20'],
  [/^(presunto(?! cru)|apresuntado|mortadela|fiambre|bacon)\b/, 'f15'], [/^salame/, 'f20'], [/^blanquet/, 'f10'], [/^peito de peru/, 'f17'],
  // pães, massas, biscoitos, bolos
  [/^pao.*(forma)|^pao de soja/, 'f25'], [/^pao trigo (frances|sovado)/, 'u50 f25'], [/^pao de queijo/, 'u20', 1], [/^torrada/, 'u8'], [/^biscoito.*(maisena|cream cracker)/, 'u5'], [/^biscoito.*wafer/, 'u7.5'], [/^biscoito.*recheado/, 'u13'], [/^biscoito polvilho/, 'u3'],
  [/^bolo pronto (aipim)/, 'f80'], [/^bolo pronto/, 'f60'], [/^lasanha/, 'p190 s50', 1], [/^macarrao instantaneo/, 'pc320'], [/^(macarrao|espaguete)/, 'pg110 s25 a50 c110', 1], [/^nhoque/, 's30 a70 c100', 1], [/^pastel massa/, ''], [/^pastel/, 'u32 up8', 1],
  // cereais, farinhas, feijões
  [/^arroz carreteiro/, 'a60 s30 c120'], [/^bolinho de arroz/, 'u30'], [/^arroz/, 's25 a45 c100', 1], [/^aveia/, 's15 b7'], [/^canjica.*leite/, 'c120 s25 x180'], [/^cereal matinal|^cereais milho/, 'x30 s4'], [/^curau milho verde$/, 'p150 s35'], [/^creme de milho/, 's33'], [/^farinha.*lactea/, 's20 b10'],
  [/^farinha (de )?(rosca|trigo|centeio|arroz|mandioca|puba|mesocarpo)/, 's16 a33 x148'], [/^farinha (de )?milho/, 's12 a24'], [/^milho fuba/, 's35'], [/^milho.*(enlatado|conserva)/, 's24 a38'], [/^milho verde/, 'es100 s24', 1], [/^pipoca/, 'pc20 x6'], [/^polenta/, 'p150 s35 a60'], [/^pamonha/, 'u160 f40'],
  [/^cuscuz (de )?milho/, 'f135 s12 a24'], [/^cuscuz paulista/, 'f150 s35'], [/^feijao tropeiro/, 'a35 s17 c140'], [/^feijao broto/, 'pg27'], [/^(feijao|guandu)/, 'c140 s17', 1], [/^feijoada/, 'c225 s35'], [/^lentilha/, 'c160 s18', 1], [/^grao de bico/, 's22 a45 c120', 1], [/^ervilha enlatada/, 's27 a38'], [/^ervilha em vagem/, 's30'],
  [/^quinoa/, '', 1], [/^linhaca/, 's13 h1.5'], [/^goma de tapioca/, ''], [/^tapioca com manteiga/, 'u50'],
  // tubérculos e verduras
  [/^batata frita tipo chips/, ''], [/^batata frita|^batata inglesa (frita|saute)|^mandioca frita/, 's25 a50 pu45'], [/^batata (doce)/, 'p70 s42 a100', 1], [/^batata baroa|^mandioquinha/, 's35 p50 a55', 1], [/^batata inglesa/, 'u140 up70 s30 a60', 1], [/^mandioca farofa/, 's15 a45'], [/^(mandioca)/, 'p100 s30 a60', 1], [/^inhame/, 'r30 u125 s35 a62', 1], [/^cara\b/, 'p100 s30 a60', 1], [/^batata yacon/, ''],
  [/^abobrinha/, 's30 a70 r18'], [/^abobora/, 's36 p50 a72'], [/^acelga/, 'fo10 s6'], [/^agriao/, 'ra5 s7'], [/^alface/, 'fo10 s8'], [/^almeirao cru/, 'fo12 s25'], [/^almeirao/, 's25 a50'], [/^alho (poro)/, ''], [/^alho/, 'u4.4'], [/^berinjela/, 's25 f20 a75'], [/^beterraba/, 'r12 s20 a38'], [/^brocolis/, 's10 ra60 a20'], [/^cebola/, 'r6 s10 u70'], [/^cebolinha/, 's2.3'],
  [/^cenoura baby/, ''], [/^cenoura crua/, 's12 a40 r5'], [/^cenoura/, 's25 a40 r5'], [/^chicoria/, 'fo12 s45'], [/^chuchu/, 's20 a45'], [/^couve flor/, 'ra60 s25 a50'], [/^couve/, 's20 fo25 a42'], [/^espinafre/, 's25 a50'], [/^jilo/, 'u26 s60'], [/^maxixe/, 'u25 s40'], [/^mostarda folha/, 'fo10 s45'], [/^palmito/, 's15 u100'], [/^pepino/, 'r3 s18 u100'],
  [/^pimentao/, 'r6 s13 u55'], [/^quiabo/, 'u18 s40 a80'], [/^rabanete/, 'u25 s11'], [/^repolho cru|^repolho.* cru/, 's10 a25'], [/^repolho/, 's20 a45'], [/^rucula/, 'fo6 s8'], [/^salada de folhas/, 's15 a60 pg30'], [/^bertalha/, ''], [/^broto de alfafa/, 's7 a14'], [/^serralha/, 's25'], [/^taioba/, 's20 a46.6'], [/^tomate cereja/, 'u17'], [/^tomate (molho|extrato|pure)/, 's20 a45'],
  [/^tomate seco/, 's17.6'], [/^tomate/, 'r15 s30 u100'], [/^vagem/, 's20 a73'], [/^salada de legumes com maionese/, 's38 a70'], [/^salada de legumes/, 's20 a42'],
  // frutas (parte que se come)
  [/^(?!acai|goiaba|sardinha|leite).*\b(polpa|suco|calda|enlatad[ao]|doce em)\b/, ''], [/^abacate/, 's45 f90 u430'], [/^abacaxi/, 'r75 p11'], [/^abiu/, 'u50'], [/^acerola/, 'u12'], [/^ameixa/, 'u42'], [/^amora/, 'u4'], [/^atemoia/, 'u227'], [/^banana/, 'u75 up56.3'], [/^caja manga/, 'u55'], [/^caju/, 'u90'], [/^caqui/, 'u110'], [/^carambola/, 'u75'], [/^ciriguela/, 'u10'], [/^damasco/, 'u5'], [/^uva passa/, 's18 b9'],
  [/^figo/, 'u55'], [/^fruta pao/, 'f70'], [/^goiaba doce/, 'p60 s50'], [/^goiaba/, 'u170 up50'], [/^graviola/, 'u227 p56.8'], [/^jabuticaba/, 'u5 pu60'], [/^jaca/, 'bg12'], [/^jambo/, 'u40'], [/^jamelao/, 'u5'], [/^kiwi/, 'u94 up57'], [/^laranja/, 'u180 up90 g18'], [/^limao/, 'u84'], [/^maca\b/, 'u150 up90 f37.5'], [/^mamao/, 'f170 s40 p120'], [/^manga/, 'u140 f22 s22'], [/^maracuja/, 'u45'], [/^melancia/, 'f200 p150'], [/^melao/, 'f90 p22.5'],
  [/^(mexerica|tangerina)/, 'u135 up100 g16.9'], [/^morango/, 'u12'], [/^nectarina|^pessego|^pinha\b/, 'u60'], [/^nespera/, 'u27'], [/^pera\b/, 'u130 up97.5'], [/^pitanga/, 'u10'], [/^roma\b/, 'u70'], [/^umbu/, 'u33.3'], [/^uva/, 'u8 ch170'], [/^pequi/, 'u3.8'], [/^tamarindo/, 'u8.1'], [/^tucuma/, 'u11.7'], [/^pupunha/, 'u22.5'], [/^pinhao/, 'u4'],
  // gorduras, castanhas, doces, temperos
  [/^azeite|^oleo/, 's8 h2'], [/^(margarina|manteiga)(?! de)/, 'h8 b23 s32'], [/^maionese/, 's27 h6'], [/^creme de leite/, 's15 b20'], [/^chantilly/, 's25'], [/^leite de coco/, 's20 h5'], [/^leite condensado/, 's15 b10'], [/^leite.*\bpo\b/, 's16 b9'],
  [/^coco\b(?! agua)/, 'p40'], [/^amendoim/, 's17 pu30'], [/^castanha (do para|do brasil)/, 'u4 pu40'], [/^noz\b|^nozes/, 'u5 pu40'], [/^castanha de caju/, 'u2.5 pu40'], [/^amendoa/, 'u1'], [/^(avela|macadamia|castanha de baru|mix de castanhas|pistache)/, 'pu40'],
  [/^acucar/, 'h5 s24'], [/^achocolatado po/, 's16 b11'], [/^chocolate (em po|granulado|bis)/, ''], [/^(barra de )?chocolate/, 'q6.3'], [/^cocada/, 'u70'], [/^doce de (leite|abobora)/, 's40 b25'], [/^marmelada|^bananada/, 'p60'], [/^maria mole/, 'p90'], [/^mel\b|^melado|^glicose/, 's15 h3'], [/^pacoca/, 'u30'], [/^pe de moleque/, 'u17'], [/^quindim/, 'u35'], [/^rapadura/, 'p55'], [/^shoyu/, 's6'], [/^azeitona/, 'u4 s25'],
  // carnes, ovos e peixes prontos
  [/^almondegas?|^carne bovina almondegas/, 'u50 up30', 1], [/^(carne bovina )?(acem moido|patinho moido|carne moida)/, 's25 a60 c120'], [/^carne bovina (costela)|^costela/, 'p40', 1], [/^carne bovina (charque|seca)|^carne (seca|de sol)/, 'p65 s18 a28', 1], [/^carne bovina (bucho)|^dobradinha/, 's35 a70 c150', 1], [/^carne bovina picanha|^picanha/, 'bi100 f90 p35', 1], [/^carne bovina lingua/, 'p30', 1], [/^carne bovina.*milanesa/, 'bi80'],
  [/^carne bovina|^(bife|alcatra|contrafile|maminha|patinho|file mignon|fraldinha|coxao)\b(?!.*cavalo)/, 'bi100 p35 a70', 1], [/^frango asa/, 'as40', 1], [/^frango coxa|^coxa de frango/, 'cx55', 1], [/^frango sobrecoxa|^sobrecoxa/, 'sc65', 1], [/^frango coracao/, 'u5 ep46', 1], [/^frango file.*milanesa/, 'fi140'], [/^peito de frango desfiado/, 's20 a40'], [/^frango peito|^peito de frango/, 'fi100 pe180', 1], [/^frango (inteiro|caipira)/, 'p55 cx55 sc65', 1],
  [/^hamburguer bovino/, 'u56'], [/^linguica/, 'g60 p10', 1], [/^peru congelado/, 'f32', 1], [/^porco bisteca|^bisteca/, 'p70', 1], [/^porco costela/, 'p25', 1], [/^(porco )?lombo/, 'p95 f190', 1], [/^(porco )?pernil/, 'p42 f90', 1], [/^toucinho frito/, 'p10'], [/^quibe/, 'u50 up12', 1], [/^coxinha/, 'u50 up20'], [/^croquete/, 'u55 up10', 1], [/^empada/, 'u55 up12'], [/^acaraje/, 'u100'],
  [/^omelete/, 'u65'], [/^ovo de codorna/, 'u10'], [/^ovo de galinha (clara|gema)/, ''], [/^ovo/, 'u45'], [/^(atum conserva|atum em conserva|atum solido)/, 's16 a32 l135'], [/^sardinha.*conserva/, 'u41.5 s16 l125'], [/^camarao/, 's20 a35 c70', 1], [/^caranguejo/, 'u20', 1], [/^bacalhau/, 'p135 s20 a55', 1], [/^(cacao\b(?! whey)|corvina|pintado|corimbata).*|.*\bposta\b/, 'ps200', 1],
  [/^(abadejo|merluza|pescada|salmao|tilapia|file de tilapia)/, 'fi120 s20', 1],
  // pratos e bebidas
  [/^baiao de dois/, 's21 a55 c95'], [/^estrogonofe/, 'c170 s25 a40'], [/^charuto/, 'u30'], [/^manicoba/, 'c225 a70'], [/^quibebe/, 'c100 s35'], [/^salpicao/, 's25 a40'], [/^vaca atolada/, 'c130 a40'], [/^vatapa/, 's25 a77 c150'], [/^yakisoba/, 'c100 a50'], [/^frango com acafrao/, 'p55 a40'],
  [/^iogurte(?!.*liquido)/, 'po200 s15'], [/^leite fermentado/, 'u80'], [/^acai/, 'c101 po202'], [/^cerveja/, 'l350 cm240 ca150'], [/^cana aguardente/, 'd50'], [/^cha\b(?!.*(po|folha)\b)/, 'x200 xc50 cm240'], [/^cafe (infusao|coado)/, 'xc50 ca150 x200'], [/^refrigerante/, 'cm240 ca150 l350'], [/^(leite (de vaca|de cabra|integral|desnatado|semidesnatado)|bebida (lactea|isotonica)|cana caldo|coco agua|soja extrato soluvel natural)/, 'cm240 ca150 x200'],
];
// Produto de marca, da base compartilhada ou meu: só o que se come como vem. Arroz, feijão e macarrão de pacote trazem os
// valores do cru, e a colher do IBGE é do cozido
window.MED_MARCA = /^(queijo|mussarela|mucarela|mozarela|mozzarella|parmesao|provolone|gorgonzola|ricota|requeijao|cream cheese|creme de (ricota|leite)|cottage|presunto|apresuntado|mortadela|salame|blanquet|peito de peru|pao de forma|manteiga(?! de)|margarina|maionese|leite condensado|leite em po|doce de leite|mel\b|azeite|oleo|aveia|acucar|tofu)/;
// Ovo de galinha por tamanho, sem casca. Meio de cada faixa de peso com casca da Portaria SDA/MAPA 1.179/2024, Anexo I
// (médio 38 a 48 g, grande 48 a 58, extra 58 a 68, jumbo 68 ou mais; pequeno = abaixo de 38), vezes 0,88 (casca de 12%, USDA)
window.OVO_TAM = [['ovo pequeno', 'ovos pequenos', 33], ['ovo médio', 'ovos médios', 38], ['ovo grande', 'ovos grandes', 47], ['ovo extra', 'ovos extras', 55], ['ovo jumbo', 'ovos jumbo', 60]];
