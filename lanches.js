// Lanches, cheat meals e pratos prontos. Valores POR PORÇÃO (u gramas), convertidos
// para 100 g no app. Itens genéricos são estimativas médias (receitas variam muito);
// os do McDonald's vêm da tabela oficial do McDonald's Brasil citada pelo Estado de
// Minas em 07/2026 (peso do sanduíche estimado). Na dúvida, confira na loja/app.
// Campos: fam = grupo (vira drop-down na busca), n = nome, u = gramas da porção,
//         un = nome da porção, k/p/c/g = kcal e macros da porção inteira.
window.SNACK_FOODS = [
  // Pizza (1 fatia = 1/8 de pizza grande)
  {fam:"Pizza", n:"Pizza mussarela, borda fina", u:100, un:"fatia", k:260, p:11, c:28, g:11},
  {fam:"Pizza", n:"Pizza mussarela, borda grossa", u:140, un:"fatia", k:360, p:14, c:42, g:14},
  {fam:"Pizza", n:"Pizza calabresa, borda fina", u:100, un:"fatia", k:280, p:11, c:27, g:14},
  {fam:"Pizza", n:"Pizza calabresa, borda grossa", u:140, un:"fatia", k:380, p:14, c:41, g:17},
  {fam:"Pizza", n:"Pizza marguerita, borda fina", u:100, un:"fatia", k:240, p:10, c:28, g:9},
  {fam:"Pizza", n:"Pizza portuguesa, borda fina", u:110, un:"fatia", k:270, p:12, c:27, g:12},
  {fam:"Pizza", n:"Pizza frango com catupiry, borda fina", u:110, un:"fatia", k:290, p:14, c:27, g:14},
  {fam:"Pizza", n:"Pizza quatro queijos, borda fina", u:100, un:"fatia", k:300, p:13, c:26, g:16},
  {fam:"Pizza", n:"Pizza com borda recheada (catupiry/cheddar)", u:150, un:"fatia", k:420, p:15, c:42, g:21},

  // Hambúrguer de lanchonete (pão, carne, queijo e molho)
  {fam:"Hambúrguer", n:"Hambúrguer pequeno (carne 90 g, queijo)", u:170, un:"lanche", k:430, p:24, c:32, g:22},
  {fam:"Hambúrguer", n:"Hambúrguer médio (carne 150 g, queijo)", u:250, un:"lanche", k:650, p:36, c:38, g:38},
  {fam:"Hambúrguer", n:"Hambúrguer duplo / grande", u:350, un:"lanche", k:900, p:52, c:45, g:55},
  {fam:"Hambúrguer", n:"Hambúrguer artesanal 180 g com cheddar e bacon", u:320, un:"lanche", k:820, p:46, c:40, g:52},
  {fam:"Hambúrguer", n:"X-salada", u:200, un:"lanche", k:480, p:25, c:34, g:27},
  {fam:"Hambúrguer", n:"X-burger de frango empanado", u:190, un:"lanche", k:470, p:20, c:45, g:23},

  // McDonald's: kcal e macros do sanduíche inteiro (tabela oficial BR)
  {fam:"McDonald's", n:"McDonald's Big Mac", u:212, un:"sanduíche", k:524, p:26, c:43, g:27},
  {fam:"McDonald's", n:"McDonald's Quarteirão com Queijo", u:200, un:"sanduíche", k:566, p:32, c:39, g:31},
  {fam:"McDonald's", n:"McDonald's McChicken", u:160, un:"sanduíche", k:403, p:17, c:42, g:18},

  // Batata frita de lanchonete
  {fam:"Batata frita (lanchonete)", n:"Batata frita de lanchonete, pequena", u:80, un:"porção", k:250, p:2.7, c:33, g:12},
  {fam:"Batata frita (lanchonete)", n:"Batata frita de lanchonete, média", u:110, un:"porção", k:345, p:3.7, c:45, g:16.5},
  {fam:"Batata frita (lanchonete)", n:"Batata frita de lanchonete, grande", u:150, un:"porção", k:470, p:5.1, c:61, g:22.5},
  {fam:"Batata frita (lanchonete)", n:"Batata frita com cheddar e bacon", u:250, un:"porção", k:780, p:18, c:70, g:47},

  // Macarrão com molho (1 prato = 300 g)
  {fam:"Macarrão com molho", n:"Macarrão ao sugo (molho de tomate)", u:300, un:"prato", k:390, p:13.5, c:72, g:6},
  {fam:"Macarrão com molho", n:"Macarrão à bolonhesa", u:300, un:"prato", k:480, p:24, c:60, g:16.5},
  {fam:"Macarrão com molho", n:"Macarrão alho e óleo", u:300, un:"prato", k:570, p:15, c:81, g:21},
  {fam:"Macarrão com molho", n:"Macarrão ao molho branco / quatro queijos", u:300, un:"prato", k:600, p:21, c:66, g:28.5},
  {fam:"Macarrão com molho", n:"Macarrão à carbonara", u:300, un:"prato", k:630, p:27, c:66, g:30},
  {fam:"Macarrão com molho", n:"Nhoque ao sugo", u:300, un:"prato", k:420, p:9, c:84, g:5},

  // Japonês
  {fam:"Japonês", n:"Hot roll (salmão empanado)", u:30, un:"peça", k:80, p:2.5, c:9, g:4},
  {fam:"Japonês", n:"Uramaki de salmão (Philadelphia)", u:30, un:"peça", k:55, p:2.2, c:7, g:2},
  {fam:"Japonês", n:"Niguiri de salmão", u:30, un:"peça", k:45, p:3, c:6, g:1},
  {fam:"Japonês", n:"Sashimi de salmão", u:15, un:"fatia", k:31, p:3, c:0, g:2},
  {fam:"Japonês", n:"Temaki de salmão", u:130, un:"unidade", k:250, p:10, c:35, g:7},
  {fam:"Japonês", n:"Temaki de salmão com cream cheese", u:140, un:"unidade", k:310, p:11, c:35, g:13},

  // Salgados e outros
  {fam:"Salgados e lanches", n:"Cachorro-quente simples", u:150, un:"unidade", k:380, p:14, c:38, g:19},
  {fam:"Salgados e lanches", n:"Esfiha aberta de carne", u:60, un:"unidade", k:160, p:7, c:20, g:6},
  {fam:"Salgados e lanches", n:"Pão de queijo médio", u:40, un:"unidade", k:140, p:3, c:15, g:7.5},
  {fam:"Salgados e lanches", n:"Misto quente", u:120, un:"unidade", k:330, p:16, c:30, g:16},
  {fam:"Salgados e lanches", n:"Tapioca de queijo com presunto", u:150, un:"unidade", k:330, p:14, c:45, g:10},
  {fam:"Salgados e lanches", n:"Açaí com granola e banana", u:300, un:"tigela 300 ml", k:480, p:6, c:75, g:17},
  {fam:"Salgados e lanches", n:"Sorvete de massa", u:60, un:"bola", k:120, p:2, c:15, g:6},
  {fam:"Doces", n:"Nutella (creme de avelã com cacau)", u:15, un:"colher de chá cheia", k:81, p:0.9, c:8.6, g:4.6},
  {fam:"Salgados e lanches", n:"Brigadeiro", u:20, un:"unidade", k:85, p:1, c:13, g:3.5},

  // Bebidas (kcal inclui o álcool, que não entra nos macros)
  {fam:"Bebidas", n:"Cerveja comum", u:350, un:"lata", k:147, p:1.6, c:12, g:0},
  {fam:"Bebidas", n:"Chope", u:300, un:"copo", k:126, p:1.4, c:10, g:0},
  {fam:"Bebidas", n:"Vinho tinto", u:150, un:"taça", k:125, p:0.1, c:4, g:0},
  {fam:"Bebidas", n:"Refrigerante comum", u:350, un:"lata", k:150, p:0, c:37, g:0},
  {fam:"Bebidas", n:"Refrigerante zero", u:350, un:"lata", k:2, p:0, c:0, g:0},
];
