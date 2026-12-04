/* EuroRoute: guarda a app no aparelho para abrir sem rede.
   Guarda só o código (a página e as bibliotecas). Não guarda mosaicos do mapa nem respostas da HERE:
   as regras da HERE não deixam pré-carregar nem guardar esses dados fora do que a cache normal do navegador permite. */
const V='er-v3';
const SHELL=['./','./index.html','./manifest.json','./icon-192.png','./icon-512.png'];
const LIBS=/^https:\/\/(js\.api\.here\.com\/v3\/3\.1\/|www\.gstatic\.com\/firebasejs\/|cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/|fonts\.(googleapis|gstatic)\.com\/)/;
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
 const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 if(u.origin===location.origin){ // a app: primeiro a rede (para receber atualizações), sem rede usa a cópia guardada
  const ac=new AbortController(),t=setTimeout(()=>ac.abort(),5000);
  e.respondWith(fetch(r,{signal:ac.signal}).then(res=>{clearTimeout(t);return res}).then(res=>{if(res.ok){const c=res.clone();caches.open(V).then(k=>k.put(r.mode==='navigate'?'./index.html':r,c))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match('./index.html'))));return}
 if(LIBS.test(r.url)){ // bibliotecas: usa a cópia guardada e atualiza por trás
  e.respondWith(caches.open(V).then(async k=>{const m=await k.match(r);const n=fetch(r).then(res=>{if(res.ok||res.type==='opaque')k.put(r,res.clone());return res}).catch(()=>m);return m||n}));return}
 // tudo o resto (mapa, rotas, trânsito da HERE, Firebase): passa direto, sem guardar
});
