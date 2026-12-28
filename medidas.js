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
