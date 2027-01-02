/* Cardápio (Gian 02/01/2027): modelos de refeição para as variações. Nada aqui tem grama certa: o app acerta as
   quantidades para bater kcal e macros da refeição do plano da pessoa (cardGen em app.js).
   m: onde cabe (c = café, l = lanche, n = lanche da noite, p = almoço e jantar). i: [alimento ou lista, mín, máx] é o
   que varia; [alimento ou lista, g] é fixo. Com lista, entra o que a pessoa come e mais aproxima os micronutrientes.
   # no nome = o primeiro item. Mínimo 0 = pode
   ficar de fora; o que está no nome tem mínimo. */
(() => {
  const FR = ['Mamão formosa', 'Morango', 'Kiwi', 'Laranja pera', 'Banana prata', 'Manga', 'Maçã', 'Goiaba vermelha', 'Abacaxi', 'Pera'];
  const NUT = ['Castanha de caju', 'Amêndoas', 'Nozes', 'Semente de abóbora', 'Chia'];
  const CL = ['Clara de ovo cozida', 0, 200], AZ = ['Azeite de oliva', 0, 18], NT = [NUT, 0, 30], F = [FR, 60, 200], F0 = [FR, 0, 200];
  const FJ = [['Feijão carioca cozido', 'Feijão preto cozido'], 0, 140];
  const FJM = [['Feijão carioca cozido', 'Feijão preto cozido'], 40, 160];
  const ARR = ['Arroz integral cozido', 'Arroz branco cozido'];
  window.CARDAPIO = [
    // café da manhã e lanches
    {m: 'cn', n: 'Pão com ovos mexidos', i: [['Ovo mexido', 50, 150], [['Pão francês', 'Pão de forma integral'], 25, 120], CL, F0, NT]},
    {m: 'cln', n: 'Crepioca com queijo', i: [['Ovo inteiro cozido', 50, 120], ['Goma de tapioca', 20, 90], [['Queijo minas frescal', 'Queijo cottage'], 15, 100], CL, F0, NT]},
    {m: 'cln', n: 'Mingau de aveia com fruta', i: [['Aveia em flocos', 20, 90], [['Leite desnatado', 'Leite integral'], 150, 300], ['Whey protein concentrado', 0, 45], [['Banana prata', 'Maçã', 'Manga'], 40, 150], [['Pasta de amendoim integral', 'Chia', 'Nozes'], 0, 30]]},
    {m: 'cln', n: 'Iogurte com fruta e granola', i: [[['Iogurte natural desnatado', 'Iogurte natural integral'], 120, 300], [['Morango', 'Mamão formosa', 'Kiwi', 'Manga'], 60, 200], ['Granola', 12, 70], ['Whey protein concentrado', 0, 45], [['Chia', 'Amêndoas', 'Castanha de caju'], 0, 30]]},
    {m: 'cn', n: 'Cuscuz com ovos e queijo', i: [['Cuscuz de milho cozido', 60, 250], ['Ovo inteiro cozido', 50, 150], [['Queijo coalho', 'Queijo minas frescal'], 12, 40], CL, F0]},
    {m: 'cln', n: 'Sanduíche de frango desfiado', i: [['Peito de frango desfiado', 30, 150], [['Pão de forma integral', 'Pão francês'], 30, 120], [['Requeijão cremoso', 'Queijo minas frescal'], 0, 30], ['Tomate', 40], F0, NT]},
    {m: 'cl', n: 'Vitamina de fruta com aveia', i: [[['Leite desnatado', 'Leite integral'], 200, 350], [['Banana prata', 'Mamão formosa', 'Morango', 'Manga'], 60, 200], ['Aveia em flocos', 10, 60], ['Whey protein concentrado', 0, 45], [['Pasta de amendoim integral', 'Castanha de caju'], 0, 30]]},
    {m: 'cn', n: 'Batata doce com ovos', i: [['Batata doce cozida', 60, 300], ['Ovo inteiro cozido', 50, 150], CL, F0, NT]},
    {m: 'cln', n: 'Pão sírio com atum', i: [['Atum em conserva (água)', 30, 150], [['Pão sírio', 'Pão de forma integral'], 30, 110], [['Requeijão cremoso', 'Azeite de oliva'], 0, 30], ['Tomate', 40], F0, NT]},
    {m: 'cln', n: 'Tapioca com queijo e frango', i: [['Goma de tapioca', 20, 100], [['Queijo minas frescal', 'Queijo coalho', 'Ricota'], 15, 80], ['Peito de frango desfiado', 15, 120], F0, NT]},
    {m: 'ln', n: '# com fruta e castanhas', i: [[['Queijo cottage', 'Ricota'], 50, 250], F, [['Castanha de caju', 'Amêndoas', 'Nozes'], 5, 35], ['Aveia em flocos', 0, 50], ['Whey protein concentrado', 0, 40]]},
    {m: 'l', n: 'Shake de whey com banana', i: [['Whey protein concentrado', 15, 50], [['Banana prata', 'Morango', 'Mamão formosa'], 60, 200], [['Leite desnatado', 'Leite integral'], 150, 300], ['Aveia em flocos', 0, 60], [['Pasta de amendoim integral', 'Castanha de caju'], 0, 35]]},
    {m: 'ln', n: 'Ovos cozidos com fruta', i: [['Ovo inteiro cozido', 50, 120], F, CL, NT, ['Bolacha de arroz', 0, 50]]},
    {m: 'l', n: 'Batata doce com frango', i: [['Peito de frango desfiado', 30, 150], ['Batata doce cozida', 60, 250], AZ, F0, NT]},
    {m: 'ln', n: 'Bolacha de arroz com queijo', i: [['Bolacha de arroz', 15, 60], [['Queijo cottage', 'Ricota'], 15, 180], [['Peito de peru fatiado', 'Peito de frango desfiado'], 0, 80], F0, NT]},
    {m: 'cln', n: 'Iogurte com aveia e chia', i: [[['Iogurte natural integral', 'Iogurte natural desnatado'], 100, 300], ['Aveia em flocos', 10, 70], ['Chia', 4, 15], F0, ['Whey protein concentrado', 0, 40]]},
    {m: 'l', n: 'Fruta com pasta de amendoim', i: [[['Maçã', 'Banana prata', 'Pera'], 60, 200], ['Pasta de amendoim integral', 10, 40], [['Whey protein concentrado', 'Iogurte natural desnatado'], 0, 50], ['Aveia em flocos', 0, 40]]},
    {m: 'n', n: 'Omelete com queijo', i: [['Ovo mexido', 50, 130], ['Queijo minas frescal', 12, 40], CL, [['Pão francês', 'Goma de tapioca'], 0, 80], F0]},
    {m: 'n', n: 'Leite com aveia e banana', i: [[['Leite integral', 'Leite desnatado'], 150, 300], ['Aveia em flocos', 10, 60], ['Banana prata', 40, 120], ['Queijo cottage', 0, 100], NT]},
    {m: 'ln', n: 'Rolinhos de peito de peru com queijo', i: [['Peito de peru fatiado', 30, 130], [['Queijo minas frescal', 'Queijo muçarela'], 10, 50], F0, [['Castanha de caju', 'Amêndoas', 'Nozes'], 0, 30]]},
    {m: 'ln', n: 'Leite batido com whey e castanhas', i: [['Whey protein concentrado', 10, 45], [['Leite integral', 'Leite desnatado'], 100, 300], [['Castanha de caju', 'Amêndoas', 'Nozes'], 5, 35], F0]},
    {m: 'cln', n: 'Frango desfiado com cottage e tomate', i: [['Peito de frango desfiado', 30, 130], ['Queijo cottage', 30, 150], ['Tomate', 60], F0, NT]},
    // sem carne, leite ou ovo (v: para quem come de tudo, só aparece quando falta opção)
    {v: 1, m: 'cln', n: 'Tofu mexido com tapioca', i: [['Tofu', 60, 300], ['Goma de tapioca', 15, 90], ['Proteína isolada de soja (pó)', 0, 35], F0, NT]},
    {v: 1, m: 'cln', n: 'Pão com pasta de grão-de-bico', i: [['Grão-de-bico cozido', 50, 180], [['Pão sírio', 'Pão francês', 'Bolacha de arroz'], 20, 100], ['Tofu', 0, 200], ['Proteína isolada de ervilha (pó)', 0, 35], AZ, F0]},
    {v: 1, m: 'cl', n: 'Shake vegetal com fruta', i: [[['Proteína de ervilha e arroz (pó)', 'Proteína isolada de ervilha (pó)', 'Proteína isolada de soja (pó)'], 10, 45], [['Banana prata', 'Morango', 'Manga', 'Mamão formosa'], 80, 250], [['Aveia em flocos', 'Quinoa cozida'], 0, 80], [['Pasta de amendoim integral', 'Castanha de caju', 'Semente de abóbora'], 0, 35]]},
    {m: 'cln', n: 'Salada de frutas com sementes', i: [[['Mamão formosa', 'Manga', 'Abacaxi'], 80, 250], ['Banana prata', 40, 120], [['Semente de abóbora', 'Chia'], 5, 35], [['Iogurte natural desnatado', 'Proteína isolada de ervilha (pó)'], 0, 200]]},
    // almoço e jantar: os legumes, as folhas e a fruta vêm da refeição do plano
    {m: 'p', n: 'Frango com arroz e feijão', i: [['Peito de frango grelhado', 60, 260], [ARR, 30, 300], FJM, AZ]},
    {m: 'p', n: 'Tilápia com batata doce', i: [['Filé de tilápia cozido', 60, 280], ['Batata doce cozida', 50, 400], FJ, AZ]},
    {m: 'p', n: 'Carne moída com mandioca', i: [['Patinho moído refogado', 60, 240], ['Mandioca cozida', 30, 300], FJ, AZ]},
    {m: 'p', n: 'Macarrão com carne moída', i: [[['Patinho moído refogado', 'Acém moído cozido'], 60, 240], [['Macarrão integral cozido', 'Macarrão cozido', 'Macarrão de arroz cozido'], 40, 300], ['Tomate', 60], AZ]},
    {m: 'p', n: 'Salmão com mandioquinha', i: [['Salmão grelhado', 60, 220], [['Mandioquinha cozida', 'Batata inglesa cozida'], 50, 400], FJ, AZ]},
    {m: 'p', n: 'Atum com salada de grão-de-bico', i: [['Atum em conserva (água)', 60, 220], ['Grão-de-bico cozido', 40, 200], [ARR, 0, 250], AZ]},
    {m: 'p', n: 'Bife com purê de batata', i: [[['Alcatra grelhada', 'Patinho grelhado'], 60, 230], ['Batata inglesa cozida', 60, 450], FJ, AZ]},
    {m: 'p', n: 'Lombo com arroz e feijão preto', i: [['Lombo suíno assado', 60, 230], [ARR, 30, 300], ['Feijão preto cozido', 50, 160], AZ]},
    {m: 'p', n: 'Merluza com arroz e lentilha', i: [['Merluza assada', 60, 280], [ARR, 30, 300], ['Lentilha cozida', 40, 160], AZ]},
    {m: 'p', n: 'Camarão com arroz', i: [['Camarão cozido', 80, 300], [ARR, 40, 350], FJ, AZ]},
    {m: 'p', n: 'Omelete com arroz e feijão', i: [['Ovo inteiro cozido', 50, 200], CL, [ARR, 30, 300], FJM, AZ]},
    {m: 'p', n: 'Frango desfiado com cuscuz', i: [['Peito de frango desfiado', 60, 260], ['Cuscuz de milho cozido', 50, 350], FJ, AZ]},
    {m: 'p', n: 'Quinoa com frango', i: [['Peito de frango grelhado', 60, 260], ['Quinoa cozida', 50, 350], FJ, AZ]},
    {v: 1, m: 'p', n: 'Tofu com arroz e feijão', i: [['Tofu', 80, 400], [ARR, 30, 300], FJM, ['Proteína texturizada de soja (seca)', 0, 60], AZ]},
    {v: 1, m: 'p', n: 'Arroz com lentilha e soja', i: [['Lentilha cozida', 80, 250], [ARR, 30, 300], ['Proteína texturizada de soja (seca)', 10, 80], AZ]},
    {m: 'p', n: 'Ovos mexidos com batata doce', i: [['Ovo mexido', 50, 180], ['Batata doce cozida', 50, 400], CL, FJ, AZ]},
    {m: 'p', n: 'Queijo coalho com arroz e feijão', i: [['Queijo coalho', 30, 90], [ARR, 30, 300], FJM, ['Clara de ovo cozida', 0, 250]]},
    {v: 1, m: 'p', n: 'Soja refogada com arroz e feijão', i: [['Proteína texturizada de soja (seca)', 20, 90], [ARR, 20, 300], FJM, AZ]},
    {v: 1, m: 'p', n: 'Soja refogada com molho de tomate', i: [['Proteína texturizada de soja (seca)', 20, 100], ['Tomate', 120], [['Abóbora cabotiá cozida', 'Batata doce cozida'], 0, 250], AZ]},
    {v: 1, m: 'p', n: 'Tofu grelhado com abóbora', i: [['Tofu', 80, 400], ['Abóbora cabotiá cozida', 60, 300], ['Proteína texturizada de soja (seca)', 0, 60], AZ]},
    {v: 1, m: 'p', n: 'Soja refogada com batata doce', i: [['Proteína texturizada de soja (seca)', 20, 90], ['Batata doce cozida', 50, 400], AZ]},
    {v: 1, m: 'p', n: 'Escondidinho de mandioca com soja', i: [['Proteína texturizada de soja (seca)', 20, 90], ['Mandioca cozida', 40, 300], ['Tomate', 60], AZ]},
    {v: 1, m: 'p', n: 'Macarrão à bolonhesa de soja', i: [['Proteína texturizada de soja (seca)', 20, 90], [['Macarrão integral cozido', 'Macarrão de arroz cozido'], 40, 300], ['Tomate', 80], AZ]},
    {v: 1, m: 'p', n: 'Grão-de-bico com quinoa', i: [['Grão-de-bico cozido', 60, 220], ['Quinoa cozida', 40, 300], [['Tofu', 'Ovo inteiro cozido'], 0, 300], ['Proteína texturizada de soja (seca)', 0, 60], AZ]},
    // r: reserva. Entra quando a pessoa pede "Ver outras", ou antes se faltar opção
    {r: 1, m: 'cln', n: 'Panqueca de banana com aveia', i: [['Banana prata', 40, 130], ['Ovo inteiro cozido', 50, 130], ['Aveia em flocos', 10, 70], CL, ['Whey protein concentrado', 0, 30], NT]},
    {r: 1, m: 'cln', n: 'Iogurte com abacate e aveia', i: [[['Iogurte natural desnatado', 'Iogurte natural integral'], 100, 300], ['Abacate', 30, 120], ['Aveia em flocos', 0, 60], ['Whey protein concentrado', 0, 45], F0]},
    {r: 1, m: 'cn', n: 'Tapioca com ovos mexidos', i: [['Goma de tapioca', 20, 100], ['Ovo mexido', 50, 150], CL, F0, NT]},
    {r: 1, m: 'cln', n: 'Pão com queijo e fruta', i: [[['Pão francês', 'Pão de forma integral'], 25, 110], [['Queijo minas frescal', 'Ricota', 'Queijo cottage'], 20, 150], F, CL]},
    {r: 1, m: 'cln', n: 'Tapioca com atum', i: [['Goma de tapioca', 15, 100], ['Atum em conserva (água)', 30, 150], [['Requeijão cremoso', 'Azeite de oliva'], 0, 30], F0, NT]},
    {r: 1, m: 'cln', n: 'Cottage com mamão e chia', i: [['Queijo cottage', 50, 250], ['Mamão formosa', 60, 250], ['Chia', 4, 15], ['Granola', 0, 50]]},
    {r: 1, m: 'cln', n: 'Crepioca com frango', i: [['Ovo inteiro cozido', 50, 120], ['Goma de tapioca', 15, 80], ['Peito de frango desfiado', 20, 130], F0, NT]},
    {r: 1, m: 'cl', n: 'Vitamina de abacate', i: [[['Leite desnatado', 'Leite integral'], 150, 350], ['Abacate', 30, 120], ['Banana prata', 0, 120], ['Whey protein concentrado', 0, 45], ['Aveia em flocos', 0, 50]]},
    {r: 1, m: 'cln', n: 'Banana com iogurte e castanhas', i: [['Banana prata', 40, 150], [['Iogurte natural desnatado', 'Iogurte natural integral'], 100, 300], [['Castanha de caju', 'Amêndoas', 'Nozes'], 5, 35], ['Whey protein concentrado', 0, 45]]},
    {r: 1, m: 'cn', n: 'Ovos mexidos com tomate e pão', i: [['Ovo mexido', 50, 150], ['Tomate', 80], [['Pão francês', 'Pão de forma integral', 'Goma de tapioca'], 15, 100], CL, F0]},
    {r: 1, m: 'cln', n: 'Cuscuz com frango', i: [['Cuscuz de milho cozido', 50, 250], ['Peito de frango desfiado', 30, 150], [['Requeijão cremoso', 'Queijo minas frescal'], 0, 30], F0, NT]},
    {r: 1, m: 'cln', n: 'Sanduíche de ricota com tomate', i: [[['Pão de forma integral', 'Pão francês'], 25, 110], ['Ricota', 30, 150], ['Tomate', 50], CL, F0]},
    {r: 1, m: 'p', n: 'Carne moída com arroz e feijão', i: [['Patinho moído refogado', 60, 240], [ARR, 30, 300], FJM, AZ]},
    {r: 1, m: 'p', n: 'Bife com arroz e feijão', i: [[['Alcatra grelhada', 'Patinho grelhado'], 60, 230], [ARR, 30, 300], FJM, AZ]},
    {r: 1, m: 'p', n: 'Tilápia com arroz e feijão', i: [['Filé de tilápia cozido', 60, 280], [ARR, 30, 300], FJM, AZ]},
    {r: 1, m: 'p', n: 'Frango com batata doce', i: [['Peito de frango grelhado', 60, 260], ['Batata doce cozida', 50, 400], FJ, AZ]},
    {r: 1, m: 'p', n: 'Frango com macarrão e tomate', i: [['Peito de frango desfiado', 60, 260], [['Macarrão integral cozido', 'Macarrão cozido', 'Macarrão de arroz cozido'], 40, 300], ['Tomate', 80], AZ]},
    {r: 1, m: 'p', n: 'Camarão com macarrão', i: [['Camarão cozido', 80, 300], [['Macarrão integral cozido', 'Macarrão cozido', 'Macarrão de arroz cozido'], 40, 300], ['Tomate', 60], AZ]},
    {r: 1, m: 'p', n: 'Salmão com arroz e lentilha', i: [['Salmão grelhado', 50, 220], [ARR, 30, 300], ['Lentilha cozida', 40, 160], AZ]},
    {r: 1, m: 'p', n: 'Merluza com batata', i: [['Merluza assada', 60, 280], ['Batata inglesa cozida', 60, 450], FJ, AZ]},
    {r: 1, m: 'p', n: 'Lombo com mandioca', i: [['Lombo suíno assado', 60, 230], ['Mandioca cozida', 30, 300], FJ, AZ]},
    {r: 1, m: 'p', n: 'Omelete com batata', i: [['Ovo inteiro cozido', 50, 200], ['Batata inglesa cozida', 60, 450], CL, FJ, AZ]},
    {r: 1, m: 'p', n: 'Ovos com arroz e lentilha', i: [['Ovo inteiro cozido', 50, 200], [ARR, 30, 300], ['Lentilha cozida', 40, 180], CL, AZ]},
    {r: 1, m: 'p', n: 'Queijo coalho com cuscuz', i: [['Queijo coalho', 30, 90], ['Cuscuz de milho cozido', 50, 350], FJ, ['Clara de ovo cozida', 0, 250]]},
  ];
  // o que pode entrar no lugar do legume, da folha e da fruta do plano
  window.CARDAPIO_LADO = {
    // e o que completa uma receita de receitas.js até bater os macros
    arroz: ARR, feijao: FJ[0], azeite: 'Azeite de oliva', iogurte: ['Iogurte natural desnatado', 'Iogurte natural integral'], whey: 'Whey protein concentrado', clara: 'Clara de ovo cozida', castanha: NUT,
    fruta: FR,
    folha: ['Alface', 'Rúcula', 'Agrião', 'Espinafre cru', 'Couve manteiga crua', 'Acelga', 'Salada de folhas'],
    legume: ['Brócolis cozido', 'Cenoura cozida', 'Abobrinha cozida', 'Couve-flor cozida', 'Vagem cozida', 'Abóbora cabotiá cozida', 'Beterraba cozida', 'Chuchu cozido', 'Berinjela cozida', 'Espinafre refogado'],
  };
})();
