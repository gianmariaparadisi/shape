// Monta www/: as mesmas telas do site (raiz do repositório) mais a ponte com o iPhone. Uso: npm run telas [-- --teste]
const fs = require('fs'), path = require('path');
const app = path.join(__dirname, '..'), raiz = path.join(app, '..'), www = path.join(app, 'www');
const ARQ = ['app.css', 'app.js', 'foods.js', 'taco.js', 'lanches.js', 'ibge.js', 'oba.js', 'precos.js', 'micro.js', 'icon.svg', 'icon-192.png', 'apple-touch-icon.png'];
fs.rmSync(www, {recursive: true, force: true});
fs.mkdirSync(www);
for (const f of ARQ) fs.copyFileSync(path.join(raiz, f), path.join(www, f));
for (const d of ['ocr', 'tour']) fs.cpSync(path.join(raiz, d), path.join(www, d), {recursive: true});
fs.copyFileSync(path.join(app, 'web', 'nativo.js'), path.join(www, 'nativo.js'));
fs.copyFileSync(path.join(app, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js'), path.join(www, 'capacitor.js'));
const teste = process.argv.includes('--teste');
if (teste) fs.copyFileSync(path.join(app, 'teste', 'auto.js'), path.join(www, 'auto.js'));
// o app.js entra pela ponte, depois de conferir se há dados guardados em arquivo
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), ANTES = '<script src="app.js"></script>';
if (html.split(ANTES).length !== 2) throw new Error('index.html mudou: não achei ' + ANTES);
fs.writeFileSync(path.join(www, 'index.html'), html
  .replace(/^<link rel="manifest".*\n/m, '')
  .replace(ANTES, '<script src="capacitor.js"></script>\n<script src="nativo.js"></script>' + (teste ? '\n<script src="auto.js"></script>' : '')));
console.log('www pronto' + (teste ? ' (com o teste automático)' : ''));
