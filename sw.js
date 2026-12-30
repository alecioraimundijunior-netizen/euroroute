/* EuroRoute: guarda a app no aparelho para abrir sem rede.
   Guarda só o código (a página e as bibliotecas). Não guarda mosaicos do mapa nem respostas da HERE:
   as regras da HERE não deixam pré-carregar nem guardar esses dados fora do que a cache normal do navegador permite. */
const V='er-v12';
const SHELL=['./','./index.html','./manifest.json','./icon-192.png','./icon-512.png','./fire.jpg','./fire-day.jpg','./rotas-worker.js','./dados/parques-ue.json',
 // mapa sem rede: bibliotecas e desenhos do mapa guardados logo à primeira, para o mapa abrir sem internet mesmo que nunca tenha sido aberto com rede
 './vendor/maplibre-gl.js','./vendor/maplibre-gl.css','./vendor/pmtiles.js','./vendor/basemaps.js','./vendor/sprites/light.json','./vendor/sprites/light.png','./vendor/sprites/dark.json','./vendor/sprites/dark.png','./vendor/sprites/light@2x.json','./vendor/sprites/light@2x.png','./vendor/sprites/dark@2x.json','./vendor/sprites/dark@2x.png'];
const LIBS=/^https:\/\/(js\.api\.here\.com\/v3\/3\.1\/|www\.gstatic\.com\/firebasejs\/|cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/|fonts\.(googleapis|gstatic)\.com\/)/;
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
 const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 if(u.origin===location.origin){
  if(/\.pdf$/i.test(u.pathname))return; // manual em PDF: grande, vai sempre à rede e não fica guardado
  if(u.searchParams.has('chk')){e.respondWith(fetch(r,{cache:'no-store'}));return} // verificação de versão: sempre da rede, nunca da cópia guardada // a app: primeiro a rede (para receber atualizações), sem rede usa a cópia guardada
  // rede lenta: ao fim de 5 s mostra a cópia guardada, mas continua a descarregar a nova por trás para a próxima vez
  const net=fetch(r,{cache:'no-store'}).then(res=>{if(res.ok){const c=res.clone();caches.open(V).then(k=>k.put(r.mode==='navigate'&&/(\/|index\.html)$/.test(u.pathname)?'./index.html':r,c))}return res});
  // só a página principal cai na cópia do index.html; um ficheiro que falte (ex.: letras do mapa) não pode vir como página, senão o mapa falha ao lê-lo
  const old=()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==='navigate'?caches.match('./index.html'):undefined));
  e.waitUntil(net.catch(()=>{}));
  e.respondWith(new Promise(ok=>{let done=false;const t=setTimeout(()=>old().then(m=>{if(!done&&m){done=true;ok(m)}}),5000);
   net.then(res=>{clearTimeout(t);if(!done){done=true;ok(res)}}).catch(()=>{clearTimeout(t);old().then(m=>{if(!done){done=true;ok(m||Response.error())}})})}));return}
 if(LIBS.test(r.url)){ // bibliotecas: usa a cópia guardada e atualiza por trás
  e.respondWith(caches.open(V).then(async k=>{const m=await k.match(r);const n=fetch(r).then(res=>{if(res.ok||res.type==='opaque')k.put(r,res.clone());return res}).catch(()=>m);return m||n}));return}
 // tudo o resto (mapa, rotas, trânsito da HERE, Firebase): passa direto, sem guardar
});
