// Copia a app web (pasta de cima) para www/, que o Capacitor mete dentro da app Android.
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), www = path.join(__dirname, 'www');
const FICHEIROS = ['index.html', 'rotas-worker.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'fire.jpg', 'fire-day.jpg', 'sw.js'];
const PASTAS = ['vendor', 'dados'];
const NAO = /\.pmtiles$/; // mapas de teste grandes não vão dentro da app (baixam-se nas Configurações)
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
for (const f of FICHEIROS) fs.copyFileSync(path.join(raiz, f), path.join(www, f));
const copia = (de, para) => {
  fs.mkdirSync(para, { recursive: true });
  for (const e of fs.readdirSync(de, { withFileTypes: true })) {
    if (NAO.test(e.name)) continue;
    const a = path.join(de, e.name), b = path.join(para, e.name);
    e.isDirectory() ? copia(a, b) : fs.copyFileSync(a, b);
  }
};
for (const d of PASTAS) copia(path.join(raiz, d), path.join(www, d));
console.log('www/ pronta');
