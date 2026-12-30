/* EuroRoute: rotas de camião sem rede, calculadas no tablet.
   Corre num Web Worker para não parar o mapa. Usa as redes de estradas .erg (uma por país, feitas do
   OpenStreetMap por tools/rotas/build_graph.py) que a app guarda no tablet.
   Mensagens: {id,op:'load',name,buf} · {id,op:'unload',name} · {id,op:'route',...} · {id,op:'search',q,near} · {id,op:'info'} */
'use strict';
const G=[];// redes carregadas
const F_TOLL=1,F_TUNNEL=2,F_FERRY=4,F_ROUND=8,F_LINK=16,F_DEST=32,F_NOHGV=64;
const TYP=[85,75,65,55,45,35,25,12];// velocidade típica de um camião por classe (km/h)
const LINK=[50,45,40,35,30,30,25,12];
const CELL=0.02;// quadrícula do índice (graus)
const td=new TextDecoder();
/* limite legal dos camiões por país e tipo de estrada (mesma tabela da app: tools/limites/limites-pesados.json). Linha: [limite geral, 6 do camião] */
const HGVL={"PT":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[90,80,80,80,80,80,80],"m":[100,80,80,80,80,80,80],"w":[120,90,90,90,90,90,90],"2":[90,80,80,80,80,80,80],"d":[90,80,80,80,80,80,80]},"ES":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[90,80,80,80,80,80,80],"w":[120,90,90,90,90,90,90],"2":[90,80,80,80,80,80,80],"d":[90,80,80,80,80,80,80],"m":[90,80,80,80,80,80,80]},"FR":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[80,80,80,80,80,80,60],"2":[90,90,90,90,90,80,60],"d":[110,90,90,90,90,80,80],"w":[130,90,90,90,90,90,90],"m":[110,90,90,90,90,80,80]},"GB":{"u":[48,48,48,48,48,48,48],"r":[97,80,80,80,80,80,80],"d":[113,97,97,97,97,97,97],"w":[113,113,97,97,97,97,97],"2":[97,80,80,80,80,80,80],"m":[113,97,97,97,97,97,97]},"NL":{"l":[15,15,15,15,15,15,15],"u":[50,50,50,50,50,50,50],"r":[80,80,80,80,80,80,80],"m":[100,80,80,80,80,80,80],"w":[130,80,80,80,80,80,80],"2":[80,80,80,80,80,80,80],"d":[80,80,80,80,80,80,80]},"BE":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[90,90,90,90,90,90,90],"2":[90,90,90,90,90,90,90],"d":[120,90,90,90,90,90,90],"w":[120,90,90,90,90,90,90],"m":[120,90,90,90,90,90,90]},"DE":{"l":[7,7,7,7,7,7,7],"u":[50,50,50,50,50,50,50],"r":[100,80,80,60,60,60,60],"2":[999,80,80,60,60,60,60],"d":[999,80,80,60,60,60,60],"w":[999,80,80,80,80,80,80],"m":[999,80,80,60,60,60,60]},"IT":{"u":[50,50,50,50,50,50,50],"r":[90,80,70,80,70,70,70],"d":[110,80,70,80,70,70,70],"w":[130,100,80,100,80,80,80],"2":[90,80,70,80,70,70,70],"m":[110,80,70,80,70,70,70]},"LU":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[90,90,75,75,75,75,75],"w":[130,130,90,90,90,75,75],"2":[90,90,75,75,75,75,75],"d":[90,90,75,75,75,75,75],"m":[90,90,75,75,75,75,75]},"CH":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[80,80,80,80,80,80,80],"m":[100,80,80,80,80,80,80],"w":[120,80,80,80,80,80,80],"2":[80,80,80,80,80,80,80],"d":[80,80,80,80,80,80,80]},"AT":{"l":[7,7,7,7,7,7,7],"u":[50,50,50,50,50,50,50],"r":[100,70,70,70,70,70,70],"m":[100,80,80,80,80,80,80],"w":[130,80,80,80,80,80,80],"2":[100,70,70,70,70,70,70],"d":[100,70,70,70,70,70,70]},"IE":{"u":[50,50,50,50,50,50,50],"r":[80,80,80,80,80,80,80],"w":[120,80,80,80,80,80,80],"2":[80,80,80,80,80,80,80],"d":[80,80,80,80,80,80,80],"m":[80,80,80,80,80,80,80]},"PL":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[90,70,70,70,70,70,70],"d":[100,80,80,80,80,80,80],"w":[140,80,80,80,80,80,80],"2":[90,70,70,70,70,70,70],"m":[100,80,80,80,80,80,80]},"CZ":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[90,80,80,80,80,80,80],"m":[110,80,80,80,80,80,80],"w":[130,80,80,80,80,80,80],"2":[90,80,80,80,80,80,80],"d":[90,80,80,80,80,80,80]},"DK":{"l":[15,15,15,15,15,15,15],"u":[50,50,50,50,50,50,50],"r":[80,80,80,80,80,80,80],"m":[80,80,80,80,80,80,80],"w":[130,80,80,80,80,80,80],"2":[80,80,80,80,80,80,80],"d":[80,80,80,80,80,80,80]},"SE":{"l":[7,7,7,7,7,7,7],"u":[50,50,50,50,50,50,50],"r":[70,70,70,70,70,70,70],"w":[110,90,80,90,80,90,80],"2":[70,70,70,70,70,70,70],"d":[70,70,70,70,70,70,70],"m":[70,70,70,70,70,70,70]},"RO":{"l":[20,20,20,20,20,20,20],"u":[50,50,50,50,50,50,50],"r":[90,80,70,70,60,70,60],"w":[130,110,100,90,80,90,80],"2":[90,80,70,70,60,70,60],"d":[90,80,70,70,60,70,60],"m":[90,80,70,70,60,70,60]}};
let PROF={w:40,t:1};
/* frases das manobras nas línguas da app (pt, en, es, ro, uk). Texto próprio, com a forma das frases do
   osrm-text-instructions (BSD-2) como referência. to/r: destino ou estrada, já escritos; d: 'left' ou 'right' */
let LG='pt';
const ORD_EN=['','1st','2nd','3rd','4th','5th','6th','7th','8th'],ORD_RO=['','prima','a doua','a treia','a patra','a cincea','a șasea','a șaptea','a opta'];
const PH={
 pt:{d:{left:'à esquerda',right:'à direita'},tw:' para ',mw:'a autoestrada',mw2:'autoestrada',
  exitNo:(n,to)=>`Saia na saída ${n}${to}.`,exitSide:(d,to)=>`Saia ${d}${to}.`,keep:(d,to)=>`Mantenha-se ${d}${to}.`,enter:r=>`Entre na ${r}.`,cont:r=>`Continue pela ${r}.`,
  ferry:n=>'Apanhe o ferry'+(n?' '+n:'')+'.',uturn:'Faça inversão de marcha.',turn:(v,d,to)=>`${v==='light'?'Vire ligeiramente':v==='heavy'?'Vire apertado':'Vire'} ${d}${to}.`,
  rb:(n,to)=>(n?`Na rotunda, saia na ${n}.ª saída`:'Na rotunda, siga')+to+'.',arrive:'Chegou ao destino.'},
 en:{d:{left:'left',right:'right'},tw:' towards ',mw:'the motorway',mw2:'the motorway',
  exitNo:(n,to)=>`Take exit ${n}${to}.`,exitSide:(d,to)=>`Take the exit on the ${d}${to}.`,keep:(d,to)=>`Keep ${d}${to}.`,enter:r=>`Join ${r}.`,cont:r=>`Continue on ${r}.`,
  ferry:n=>'Take the ferry'+(n?' '+n:'')+'.',uturn:'Make a U-turn.',turn:(v,d,to)=>`${v==='light'?'Turn slightly':v==='heavy'?'Turn sharply':'Turn'} ${d}${to.replace(' towards ',' onto ')}.`,
  rb:(n,to)=>(n?`At the roundabout, take the ${ORD_EN[n]} exit`:'At the roundabout, continue')+to.replace(' towards ',' onto ')+'.',arrive:'You have arrived at your destination.'},
 es:{d:{left:'a la izquierda',right:'a la derecha'},tw:' hacia ',mw:'la autopista',mw2:'la autopista',
  exitNo:(n,to)=>`Toma la salida ${n}${to}.`,exitSide:(d,to)=>`Toma la salida ${d}${to}.`,keep:(d,to)=>`Mantente ${d}${to}.`,enter:r=>`Incorpórate a ${r}.`,cont:r=>`Continúa por ${r}.`,
  ferry:n=>'Toma el ferry'+(n?' '+n:'')+'.',uturn:'Cambia de sentido.',turn:(v,d,to)=>`${v==='light'?'Gira ligeramente':v==='heavy'?'Gira bruscamente':'Gira'} ${d}${to}.`,
  rb:(n,to)=>(n?`En la rotonda, toma la ${n}.ª salida`:'En la rotonda, continúa')+to+'.',arrive:'Has llegado a tu destino.'},
 ro:{d:{left:'la stânga',right:'la dreapta'},tw:' spre ',mw:'autostradă',mw2:'autostradă',
  exitNo:(n,to)=>`Luați ieșirea ${n}${to}.`,exitSide:(d,to)=>`Ieșiți ${d}${to}.`,keep:(d,to)=>`Țineți ${d}${to}.`,enter:r=>`Intrați pe ${r}.`,cont:r=>`Continuați pe ${r}.`,
  ferry:n=>'Urcați pe feribot'+(n?' '+n:'')+'.',uturn:'Întoarceți.',turn:(v,d,to)=>`${v==='light'?'Virați ușor':v==='heavy'?'Virați strâns':'Virați'} ${d}${to}.`,
  rb:(n,to)=>(n?`La sensul giratoriu, luați ${ORD_RO[n]} ieșire`:'La sensul giratoriu, continuați')+to+'.',arrive:'Ați ajuns la destinație.'},
 uk:{d:{left:'ліворуч',right:'праворуч'},tw:' у напрямку ',mw:'автомагістраль',mw2:'автомагістраль',
  exitNo:(n,to)=>`Оберіть з'їзд ${n}${to}.`,exitSide:(d,to)=>`З'їжджайте ${d}${to}.`,keep:(d,to)=>`Тримайтеся ${d}${to}.`,enter:r=>`Виїжджайте на ${r}.`,cont:r=>`Продовжуйте рух по ${r}.`,
  ferry:n=>'Сядьте на пором'+(n?' '+n:'')+'.',uturn:'Розверніться.',turn:(v,d,to)=>`${v==='light'?'Плавно поверніть':v==='heavy'?'Різко поверніть':'Поверніть'} ${d}${to.replace(' у напрямку ',' на ')}.`,
  rb:(n,to)=>(n?`На кільці оберіть ${n}-й з'їзд`:'На кільці рухайтеся прямо')+to.replace(' у напрямку ',' на ')+'.',arrive:'Ви прибули до місця призначення.'}};
const ph=()=>PH[LG]||PH.pt,pd=d=>ph().d[d]||d,tw=x=>x?ph().tw+x:'';
// limite do camião (km/h) com o limite da estrada L (ou 0) num tipo de estrada (ou nada): só baixa, nunca sobe
function hgvLim(L,cc,ty){const w=+PROF.w||0;if(w<=3.5||!HGVL[cc])return L||0;const R=HGVL[cc],k=1+(w>12?4:w>7.5?2:0)+((+PROF.t||0)>0?1:0);let row=ty&&R[ty];
 if(!row){if(!L)return 0;let b=null;for(const r of Object.values(R))if(r[0]>=L-1&&(!b||r[0]<b[0]||(r[0]===b[0]&&r[k]>b[k])))b=r;row=b||R.w}
 if(!row)return L||0;const v=row[k];if(!L)return v<999?v:0;return v<row[0]?Math.min(L,v):L}
const tyOf=(g,e)=>g.cls[e]===0?'w':undefined;// autoestrada e os seus ramais
// limite do camião em cada troço, calculado uma vez por rede e por perfil (peso e reboque)
function truckLims(g){const key=(+PROF.w>12?2:+PROF.w>7.5?1:+PROF.w>3.5?0:-1)+'|'+((+PROF.t||0)>0?1:0);if(g.tlKey===key)return g.tl;
 const tl=g.tl&&g.tl.length===g.E?g.tl:new Uint8Array(g.E),memo=new Map();
 for(let e=0;e<g.E;e++){const L=g.spd[e],ty=tyOf(g,e),mk=L*2+(ty?1:0);let v=memo.get(mk);if(v===undefined){v=Math.min(255,hgvLim(L,g.cc,ty));memo.set(mk,v)}tl[e]=v}
 g.tl=tl;g.tlKey=key;return tl}

function parse(name,buf){
 const dv=new DataView(buf);if(String.fromCharCode(...new Uint8Array(buf,0,4))!=='ERG1')throw new Error('Ficheiro de rotas inválido');
 const hl=dv.getUint32(4,true),h=JSON.parse(td.decode(new Uint8Array(buf,8,hl)));
 const g={name,cc:h.cc,h,N:h.N,A:h.A,E:h.E,bbox:h.bbox.map(v=>v/1e7),lhd:/^(GB|IE|MT|CY)$/.test(h.cc)};
 const C={i32:Int32Array,u32:Uint32Array,u8:Uint8Array,f64:Float64Array,i16:Int16Array};if(h.v!==3)throw new Error('Mapa de rotas antigo: baixe-o outra vez');
 for(const [k,[o,n,t]] of Object.entries(h.secs))g[k]=new C[t](buf,o,n);
 // nó de partida de cada arco (para refazer o caminho)
 // proibições de viragem: chave "troço de entrada|nó" → lista
 g.rest=new Map();for(let i=0;i<g.rf.length;i++){const k=g.rf[i]*4294967296+g.rv[i];let L=g.rest.get(k);if(!L)g.rest.set(k,L=[]);L.push([g.rt[i],g.rk[i]])}
 // nós sem saída (possível ligação a outro país)
 g.junc=new Map();for(let i=0;i<g.jn.length;i++)g.junc.set(g.jn[i],g.jr[i]);
 g.portal=new Set(g.pn);g.twin=new Map();
 index(g);return g}

function txt(g,i){if(!i)return'';return td.decode(g.tdat.subarray(g.toff[i],g.toff[i+1]))}

// índice espacial: cada troço fica nas quadrículas por onde passam os seus pontos
function index(g){
 const x0=g.bbox[0],y0=g.bbox[1],nx=Math.ceil((g.bbox[2]-x0)/CELL)+1,ny=Math.ceil((g.bbox[3]-y0)/CELL)+1;g.ix={x0,y0,nx,ny};
 const cellOf=(la,lo)=>Math.min(ny-1,Math.max(0,Math.floor((la/1e7-y0)/CELL)))*nx+Math.min(nx-1,Math.max(0,Math.floor((lo/1e7-x0)/CELL)));
 const tmpC=[],tmpE=[];// pares (quadrícula, troço)
 const ea=new Uint32Array(g.E),eb=new Uint32Array(g.E);// pontas de cada troço
 for(let n=0;n<g.N;n++)for(let a=g.first[n];a<g.first[n+1];a++){const e=g.edge[a],id=e&0x7fffffff;if(e>>>31){eb[id]=n;ea[id]=g.head[a]}else{ea[id]=n;eb[id]=g.head[a]}}
 g.ea=ea;g.eb=eb;
 // duas passagens (contar, depois preencher) para não gastar memória com uma lista temporária
 const cnt=new Uint32Array(nx*ny+1);
 const walk=fn=>{for(let e=0;e<g.E;e++){let last=-1;const add=c=>{if(c!==last){fn(c,e);last=c}};const A=g.ea[e];let x=Math.round(g.lat[A]/10),y=Math.round(g.lon[A]/10);
  add(cellOf(g.lat[A],g.lon[A]));for(let k=g.g0[e];k<g.g0[e+1];k++){x+=g.glat[k];y+=g.glon[k];add(cellOf(x*10,y*10))}add(cellOf(g.lat[g.eb[e]],g.lon[g.eb[e]]))}};
 walk(c=>cnt[c+1]++);
 for(let i=1;i<cnt.length;i++)cnt[i]+=cnt[i-1];
 const pos=cnt.slice(0,nx*ny),list=new Uint32Array(cnt[nx*ny]);walk((c,e)=>{list[pos[c]++]=e});
 g.ix.start=cnt;g.ix.list=list;g.ix.cellOf=cellOf}

// pontos de um troço no sentido a→b, em graus
function geom(g,e,rev){const A=g.ea[e],out=[[g.lat[A]/1e7,g.lon[A]/1e7]];let x=Math.round(g.lat[A]/10),y=Math.round(g.lon[A]/10);for(let k=g.g0[e];k<g.g0[e+1];k++){x+=g.glat[k];y+=g.glon[k];out.push([x/1e6,y/1e6])}out.push([g.lat[g.eb[e]]/1e7,g.lon[g.eb[e]]/1e7]);if(rev)out.reverse();return out}

const R=6371008.8,rad=Math.PI/180;
function hav(a,b,c,d){const p=(c-a)*rad,q=(d-b)*rad,s=Math.sin(p/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin(q/2)**2;return 2*R*Math.asin(Math.min(1,Math.sqrt(s)))}
// projeção num segmento (aproximação plana local): devolve [distância m, t 0-1]
function proj(la,lo,a,b){const kx=Math.cos(la*rad)*111320,ky=110540,ax=(a[1]-lo)*kx,ay=(a[0]-la)*ky,bx=(b[1]-lo)*kx,by=(b[0]-la)*ky,dx=bx-ax,dy=by-ay,L=dx*dx+dy*dy;let t=L?-(ax*dx+ay*dy)/L:0;t=Math.max(0,Math.min(1,t));const x=ax+t*dx,y=ay+t*dy;return[Math.sqrt(x*x+y*y),t]}

// troço mais próximo de um ponto, que o camião possa usar
function snap(la,lo,ok,maxD=800){let best=null;
 for(let gi=0;gi<G.length;gi++){const g=G[gi],b=g.bbox;if(la<b[1]-.05||la>b[3]+.05||lo<b[0]-.05||lo>b[2]+.05)continue;
  const ix=g.ix,cx=Math.floor((lo-ix.x0)/CELL),cy=Math.floor((la-ix.y0)/CELL),seen=new Set();
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=cx+dx,Y=cy+dy;if(X<0||Y<0||X>=ix.nx||Y>=ix.ny)continue;const c=Y*ix.nx+X;
   for(let k=ix.start[c];k<ix.start[c+1];k++){const e=ix.list[k];if(seen.has(e))continue;seen.add(e);if(!ok(g,e))continue;
    const P=geom(g,e,false);let acc=0;const tot=g.len[e]/10;let segL=[];for(let i=0;i<P.length-1;i++)segL.push(hav(P[i][0],P[i][1],P[i+1][0],P[i+1][1]));const sum=segL.reduce((s,x)=>s+x,0)||1;
    for(let i=0;i<P.length-1;i++){const [d,t]=proj(la,lo,P[i],P[i+1]);if(d<maxD&&(!best||d<best.d))best={g:gi,e,d,f:(acc+t*segL[i])/sum,pt:[P[i][0]+(P[i+1][0]-P[i][0])*t,P[i][1]+(P[i+1][1]-P[i][1])*t],seg:i,brg:brgOf(P[i],P[i+1])};acc+=segL[i]}}}}
 return best}
function brgOf(a,b){const y=Math.sin((b[1]-a[1])*rad)*Math.cos(b[0]*rad),x=Math.cos(a[0]*rad)*Math.sin(b[0]*rad)-Math.sin(a[0]*rad)*Math.cos(b[0]*rad)*Math.cos((b[1]-a[1])*rad);return(Math.atan2(y,x)/rad+360)%360}

// liga nós sem saída de um país ao mesmo ponto na rede do país vizinho (mesmas coordenadas)
function linkPortals(){for(let i=0;i<G.length;i++){const g=G[i];g.twin.clear();
 for(let j=0;j<G.length;j++){if(i===j)continue;const h=G[j],b=h.bbox;
  for(const n of g.pn){const la=g.lat[n]/1e7,lo=g.lon[n]/1e7;if(la<b[1]||la>b[3]||lo<b[0]||lo>b[2])continue;
   const c=h.ix.cellOf(g.lat[n],g.lon[n]);for(let k=h.ix.start[c];k<h.ix.start[c+1];k++){const e=h.ix.list[k];
    for(const m of [h.ea[e],h.eb[e]])if(h.lat[m]===g.lat[n]&&h.lon[m]===g.lon[n]){let L=g.twin.get(n);if(!L)g.twin.set(n,L=[]);if(!L.some(x=>x[0]===j&&x[1]===m))L.push([j,m])}}}}}}

// ===== cálculo da rota =====
class Heap{constructor(){this.k=new Float64Array(1<<16);this.v=new Float64Array(1<<16);this.n=0}
 push(k,v){if(this.n===this.k.length){const a=new Float64Array(this.n*2);a.set(this.k);this.k=a;const b=new Float64Array(this.n*2);b.set(this.v);this.v=b}
  let i=this.n++;const K=this.k,V=this.v;while(i>0){const p=(i-1)>>1;if(K[p]<=k)break;K[i]=K[p];V[i]=V[p];i=p}K[i]=k;V[i]=v}
 pop(){const K=this.k,V=this.v,top=V[0];this.topK=K[0];const n=--this.n;if(n>0){const k=K[n],v=V[n];let i=0;for(;;){let c=2*i+1;if(c>=n)break;if(c+1<n&&K[c+1]<K[c])c++;if(K[c]>=k)break;K[i]=K[c];V[i]=V[c];i=c}K[i]=k;V[i]=v}return top}}

const SH=2**28;// estado = rede × 2^28 + arco
function route(o){
 const p=o.prof||{};PROF={w:+p.w||40,t:+p.t||0};LG=PH[o.lang]?o.lang:'pt';G.forEach(truckLims);const W=+p.w||40,Hh=+p.h||4,Wi=+p.wi||2.55,Ln=+p.l||16.5,heavy=W>3.5,cap=o.cap||90,av=o.avoid||{},lhd=!!o.lhd;
 const usable=(g,e)=>{const f=g.flags[e];if(heavy&&(f&F_NOHGV))return false;if(g.mw[e]&&g.mw[e]/2<W-.05)return false;if(g.mh[e]&&g.mh[e]/10<Hh-.005&&!(g.mh[e]<20&&g.cls[e]<=1))return false;// menos de 2 m numa via rápida é engano do mapa (IC2 em Oliveira de Azeméis tem "1 m")
  
  if(g.mwi[e]&&g.mwi[e]/10<Wi-.005)return false;if(g.ml[e]&&g.ml[e]/10<Ln-.05)return false;if(av.ferry&&(f&F_FERRY))return false;return true};
 const usableDest=(g,e)=>usable(g,e)||!!(g.flags[e]&(F_NOHGV));// no destino deixa entrar em ruas "só pesados com destino"
 const pts=[o.from,...(o.vias||[]),o.to];
 const legs=[];let head=o.head;
 for(let i=0;i<pts.length-1;i++){
  let a=snap(pts[i].lat,pts[i].lng,usable,i===0?1500:800),b=snap(pts[i+1].lat,pts[i+1].lng,usable,1500);
  /* ponto numa rua onde o camião não consegue entrar ou de onde não consegue sair (sentidos proibidos, centro histórico fechado a pesados):
     vê numa procura curta se liga à estrada principal mais perto; se não ligar, agarra a estrada maior mais perto */
  const reach=(X,Y)=>X.g===Y.g&&X.e===Y.e||!!search(X,Y,{usable,cap,av,lhd,head:null,prune:false,maxPops:3e5});
  const fix=(s,p,out)=>{if(!s)return s;const big=mc=>(g,e)=>g.cls[e]<=mc&&usable(g,e),hub=snap(p.lat,p.lng,big(3),3000);if(!hub)return s;
   const ok=t=>out?reach(t,hub):reach(hub,t);if(ok(s))return s;for(const mc of [5,3]){const t=snap(p.lat,p.lng,big(mc),2000);if(t&&ok(t))return t}return s};
  a=fix(a,pts[i],true);b=fix(b,pts[i+1],false);
  if(!a)throw new Error(i===0?'A partida fica fora dos mapas de rotas guardados no tablet.':'Um ponto de passagem fica fora dos mapas de rotas guardados.');
  if(!b)throw new Error(snap(pts[i+1].lat,pts[i+1].lng,()=>true,1500)?'O destino fica numa rua proibida para este camião (peso, altura, largura ou comprimento).':'O destino fica fora dos mapas de rotas guardados no tablet.');
  let r=null;for(const prune of [true,false]){r=search(a,b,{usable,cap,av,lhd,head:i===0?head:null,prune});if(r)break}
  /* o ponto caiu num bocado de rua sem ligação para o camião (ex.: centro histórico fechado a pesados): tenta a estrada maior mais perto */
  for(const mc of [5,3]){if(r)break;const big=(g,e)=>g.cls[e]<=mc&&usable(g,e);
   const a2=snap(pts[i].lat,pts[i].lng,big,i===0?2000:1200)||a,b2=snap(pts[i+1].lat,pts[i+1].lng,big,2000)||b;
   if(a2===a&&b2===b)continue;r=search(a2,b2,{usable,cap,av,lhd,head:i===0?head:null,prune:false})}
  if(!r)throw new Error('Não há rota possível sem rede para este camião entre estes pontos.');
  legs.push(r);head=null}
 return assemble(legs,o)}

function cost(g,e,cap,av){const f=g.flags[e],L=g.len[e]/10;
 if(f&F_FERRY)return L/(15/3.6)+1800;
 let v=(f&F_LINK)?LINK[g.cls[e]]:TYP[g.cls[e]];const s=g.tl?g.tl[e]:g.spd[e];if(s)v=Math.min(v,s*.95);v=Math.max(5,Math.min(v,cap));
 let t=L/(v/3.6);if(f&F_DEST)t=t*3+120;if(av.toll&&(f&F_TOLL))t*=6;if(av.tunnel&&(f&F_TUNNEL))t*=8;return t}
const ang=(bin,bout)=>((bout-bin+384)%256)-128;// -128..127 (direita > 0)
function turnCost(d,lhd){const a=Math.abs(d)*1.40625;const right=lhd?d<0:d>0;if(a<25)return 0;if(a<50)return 3;if(a<130)return right?8:16;return right?35:50}

function search(A,B,cfg){
 const {usable,cap,av,lhd,prune}=cfg,cost_=cfg.cost||cost;
 const gs=new Set([A.g,B.g]);// redes em jogo: as duas pontas + as que ficam entre elas
 const lo=Math.min(A.pt[1],B.pt[1])-.5,hi=Math.max(A.pt[1],B.pt[1])+.5,la0=Math.min(A.pt[0],B.pt[0])-.5,la1=Math.max(A.pt[0],B.pt[0])+.5;
 G.forEach((g,i)=>{const b=g.bbox;if(b[0]<hi&&b[2]>lo&&b[1]<la1&&b[3]>la0)gs.add(i)});
 const D=new Map(),PR=new Map(),PG=new Map();gs.forEach(i=>{D.set(i,new Float32Array(G[i].A).fill(Infinity));PR.set(i,new Int32Array(G[i].A).fill(-1));PG.set(i,new Uint8Array(G[i].A))});
 const setP=(gi,a,s)=>{if(s<0){PR.get(gi)[a]=s;return}const g2=Math.floor(s/SH);PR.get(gi)[a]=s-g2*SH;PG.get(gi)[a]=g2};
 const getP=(gi,a)=>{const v=PR.get(gi)[a];return v<0?v:PG.get(gi)[a]*SH+v};
 const heap=new Heap(),tla=B.pt[0],tlo=B.pt[1],VMAX=Math.min(cap,90)/3.6;
 const hx=(g,n)=>hav(g.lat[n]/1e7,g.lon[n]/1e7,tla,tlo)/VMAX;
 const near=(g,n)=>{const la=g.lat[n]/1e7,lo2=g.lon[n]/1e7;return hav(la,lo2,A.pt[0],A.pt[1])<12000||hav(la,lo2,tla,tlo)<12000};
 // partida: entra no troço onde está o camião, num sentido ou no outro
 const ga=G[A.g];
 // arcos do troço A: procurar nos dois nós
 const arcsOfEdge=(g,e)=>{const r=[];for(const n of [g.ea[e],g.eb[e]])for(let a=g.first[n];a<g.first[n+1];a++)if((g.edge[a]&0x7fffffff)===e)r.push(a);return r};
 // custo de um arco que sai do nó n do troço e no sentido rev (fração já percorrida)
 for(const a of arcsOfEdge(ga,A.e)){const rev=ga.edge[a]>>>31,frac=rev?A.f:1-A.f,c=cost_(ga,A.e,cap,av)*frac;
  let pen=0;if(cfg.head!=null&&!isNaN(cfg.head)){const eb=rev?(A.brg+180)%360:A.brg,dd=Math.abs(((eb-cfg.head)+540)%360-180);if(dd>100)pen=90}
  const k=c+pen;const d=D.get(A.g);if(k<d[a]){d[a]=k;setP(A.g,a,-2);heap.push(k+hx(ga,ga.head[a]),A.g*SH+a)}}
 const gb=G[B.g],endArcs=new Map();for(const a of arcsOfEdge(gb,B.e)){const rev=gb.edge[a]>>>31;endArcs.set(a,rev?1-B.f:B.f)}// fração do troço B até ao destino, entrando pelo início do arco
 let best=Infinity,bestS=-1,bestDirect=false;
 // mesmo troço, à frente
 if(A.g===B.g&&A.e===B.e){for(const a of arcsOfEdge(ga,A.e)){const rev=ga.edge[a]>>>31,fa=rev?1-A.f:A.f,fb=rev?1-B.f:B.f;if(fb>=fa){const c=cost_(ga,A.e,cap,av)*(fb-fa);if(c<best){best=c;bestS=A.g*SH+a;bestDirect=true}}}}
 let pops=0;
 while(heap.n){const s=heap.pop(),kk=heap.topK;const gi=Math.floor(s/SH),a=s-gi*SH,g=G[gi],d=D.get(gi),k=d[a];
  if(kk-hx(g,g.head[a])>k+1e-3+k*1e-6)continue;// entrada velha (D é Float32: em rotas longas, mais de ~9 h, o arredondamento passa de 1e-3 e deitava fora entradas boas)
  if(k+hx(g,g.head[a])>=best)break;
  if(++pops>(cfg.maxPops||6e6))break;
  const n=g.head[a],ein=g.edge[a]&0x7fffffff,rin=g.edge[a]>>>31,bin=rin?(g.b0[ein]+128)&255:g.b1[ein];
  // nós seguintes (no próprio país e, se for fronteira, no vizinho)
  const nodes=[[gi,n]];if(g.portal.has(n)){const tw=g.twin.get(n);if(tw)for(const x of tw)if(gs.has(x[0]))nodes.push(x)}
  const rl=g.rest.get(ein*4294967296+n);let only=null;if(rl){only=rl.filter(x=>x[1]===1).map(x=>x[0]);if(!only.length)only=null}
  for(const [hj,m] of nodes){const h=G[hj],dh=D.get(hj);const deg=h.first[m+1]-h.first[m];
   for(let b=h.first[m];b<h.first[m+1];b++){const e=h.edge[b]&0x7fffffff,rv=h.edge[b]>>>31;
    if(hj===gi&&e===ein&&deg>1)continue;// meia-volta só em becos
    if(hj===gi&&rl){if(only&&!only.includes(e))continue;if(rl.some(x=>x[1]===0&&x[0]===e))continue}
    const isEnd=hj===B.g&&endArcs.has(b);
    if(!usable(h,e))continue;
    if(prune&&h.cls[e]>=5&&!(h.flags[e]&F_ROUND)&&!near(h,h.head[b])&&!near(h,m))continue;
    const bout=rv?(h.b1[e]+128)&255:h.b0[e];let tc=deg>2||hj!==gi?turnCost(ang(bin,bout),h.lhd):0;if(hj===gi&&e===ein)tc=60;
    const c=cost_(h,e,cap,av);
    if(isEnd){const t=k+tc+c*endArcs.get(b);if(t<best){best=t;bestS=hj*SH+b;bestDirect=false;if(k+tc+c<dh[b]){dh[b]=k+tc+c;setP(hj,b,s)}}}
    const nk=k+tc+c;if(nk<dh[b]){dh[b]=nk;setP(hj,b,s);heap.push(nk+hx(h,h.head[b]),hj*SH+b)}}}}
 if(bestS<0)return null;
 // refazer o caminho
 const path=[];let s=bestS;
 if(!bestDirect){let guard=0;path.push(s);for(;;){const gi=Math.floor(s/SH),a=s-gi*SH,pv=getP(gi,a);if(pv<0)break;s=pv;path.push(s);if(++guard>5e6)break}path.reverse()}
 else path.push(s);
 return{path,A,B,time:best,direct:bestDirect}}

/* placas para uma rota calculada na internet (HERE ou TomTom): encontra na rede guardada as estradas por onde essa linha passa
   e tira daí as saídas, as divisões e o que diz cada placa. L: pontos [lat,lng] de um bocado da rota. Se a linha não bater certo, devolve null */
function match(o){
 const L=o.pts,n=L.length,C=.004,grid=new Map(),key=(a,b)=>a*100000+b,cum=[0];
 for(let i=1;i<n;i++){cum.push(cum[i-1]+hav(L[i-1][0],L[i-1][1],L[i][0],L[i][1]));const a0=Math.floor(Math.min(L[i-1][0],L[i][0])/C)-1,a1=Math.floor(Math.max(L[i-1][0],L[i][0])/C)+1,b0=Math.floor((Math.min(L[i-1][1],L[i][1])+200)/C)-1,b1=Math.floor((Math.max(L[i-1][1],L[i][1])+200)/C)+1;
  if((a1-a0)*(b1-b0)>4000)return null;for(let a=a0;a<=a1;a++)for(let b=b0;b<=b1;b++){const k=key(a,b);let q=grid.get(k);if(!q)grid.set(k,q=[]);q.push(i)}}
 const tot=cum[n-1];if(tot<500)return null;
 const near=p=>{let b=null;for(const i of grid.get(key(Math.floor(p[0]/C),Math.floor((p[1]+200)/C)))||[]){const [d,t]=proj(p[0],p[1],L[i-1],L[i]);if(!b||d<b.d)b={d,al:cum[i-1]+t*(cum[i]-cum[i-1])}}return b};
 // distância média do troço à linha; o que fica para lá das pontas do bocado não conta. -1: afasta-se de mais
 const memo=new Map(),dist=(g,e)=>{const k=G.indexOf(g)*SH+e;let v=memo.get(k);if(v!==undefined)return v;const P=geom(g,e,false);let sum=0,c=0,mx=0;
  let S=[];for(let i=0;i<P.length;i++)for(let u=0,m=i<P.length-1?Math.max(1,Math.ceil(hav(P[i][0],P[i][1],P[i+1][0],P[i+1][1])/40)):1;u<m;u++){const p=u?[P[i][0]+(P[i+1][0]-P[i][0])*u/m,P[i][1]+(P[i+1][1]-P[i][1])*u/m]:P[i];S.push(near(p)||{d:999,al:-1})}
  // um troço comprido passa para lá das pontas do bocado: essa parte não conta
  const ok=q=>q.d<=35&&q.al>0&&q.al<tot,tip=q=>q&&(q.al<150||q.al>tot-150);let x=S.findIndex(ok),y=S.length-1;if(x>=0){while(!ok(S[y]))y--;S=S.slice(tip(S[x])?x:0,tip(S[y])?y+1:S.length)}
  for(const q of S){if(q.al===0||q.al===tot&&q.d<999)continue;c++;sum+=Math.min(q.d,99);if(q.d>mx)mx=q.d}
  v=!c?0:mx>35?-1:sum/c;memo.set(k,v);return v};
 const usable=(g,e)=>dist(g,e)>=0,cst=(g,e)=>{const d=dist(g,e);return g.len[e]/10/20*(1+(d/6)**2)};
 const two=(g,e)=>{let r=0;for(const m of [g.ea[e],g.eb[e]])for(let a=g.first[m];a<g.first[m+1];a++)if((g.edge[a]&0x7fffffff)===e)r|=g.edge[a]>>>31?2:1;return r===3},rv=(g,e)=>{for(let a=g.first[g.ea[e]];a<g.first[g.ea[e]+1];a++)if((g.edge[a]&0x7fffffff)===e&&!(g.edge[a]>>>31))return false;return true};
 const hd=i=>brgOf(L[i],L[i+1]),end=(i,h)=>snap(L[i][0],L[i][1],(g,e)=>{if(!usable(g,e))return false;const P=geom(g,e,false);for(let k=1;k<P.length;k++){if(proj(L[i][0],L[i][1],P[k-1],P[k])[0]>30)continue;const df=Math.abs(((brgOf(P[k-1],P[k])-h)+540)%360-180);if(df<35&&!rv(g,e)||df>145&&(two(g,e)||rv(g,e)))return true}return false},30);
 const A=end(0,hd(0)),B=end(n-1,hd(n-2));if(!A||!B)return null;
 LG=PH[o.lang]?o.lang:'pt';const r=search(A,B,{usable,cost:cst,cap:90,av:{},lhd:false,head:hd(0),prune:false,maxPops:4e5});if(!r)return null;
 const m=assemble([r],{cap:90,far:o.far}),P=m.pts;let len=0;for(let i=1;i<P.length;i++)len+=hav(P[i-1][0],P[i-1][1],P[i][0],P[i][1]);if(Math.abs(len-tot)>Math.max(150,tot*.03))return null;
 const at=x=>{const q=near(P[x.idx]);return q?q.al:-1};const cl=({idx,...x},y=x)=>y;
 return{acts:m.acts.filter(a=>a.action==='exit'||a.action==='keep').map(a=>({...cl(a),al:at(a)})).filter(a=>a.al>=0),pass:m.pass.map(x=>({...cl(x),al:at(x)})).filter(x=>x.al>=0)}}

// junta os troços num percurso com pontos, instruções e atributos
function assemble(legs,o){
 const pts=[],segs=[];// segs: {i0 (índice do 1.º ponto), g, e, rev}
 const push=(p)=>{const L=pts[pts.length-1];if(L&&Math.abs(L[0]-p[0])<1e-7&&Math.abs(L[1]-p[1])<1e-7)return;pts.push(p)};
 const ends=[];
 for(const lg of legs){const {path,A,B}=lg;
  path.forEach((s,j)=>{const gi=Math.floor(s/SH),a=s-gi*SH,g=G[gi],e=g.edge[a]&0x7fffffff,rev=g.edge[a]>>>31;let P=geom(g,e,!!rev);
   // corta o primeiro troço no ponto de partida e o último no destino
   const cut=(P,snapS,fromStart)=>{const n=P.length;const i=rev?(n-2-snapS.seg):snapS.seg;return fromStart?[snapS.pt,...P.slice(i+1)]:[...P.slice(0,i+1),snapS.pt]};
   if(j===0&&gi===A.g&&e===A.e)P=cut(P,A,true);
   if(j===path.length-1&&gi===B.g&&e===B.e){if(lg.direct||(j===0&&gi===A.g&&e===A.e)){const P2=geom(g,e,!!rev),n=P2.length,ia=rev?n-2-A.seg:A.seg,ib=rev?n-2-B.seg:B.seg;P=[A.pt,...P2.slice(ia+1,ib+1),B.pt]}else P=cut(P,B,false)}
   segs.push({i0:Math.max(0,pts.length-1),g:gi,e,rev});P.forEach(push)});
  ends.push(pts.length-1)}
 // atributos por ponto e instruções
 const acts=[];const nm=sg=>{const g=G[sg.g];return{name:txt(g,g.name[sg.e]),ref:nref(txt(g,g.ref[sg.e])),cls:g.cls[sg.e],fl:g.flags[sg.e],cc:g.cc}};
 const info=segs.map(nm);
 acts.push({action:'depart',idx:0,road:info[0]?road(info[0]):''});
 const SG=signCtx(segs,info,pts,o.far),pass=[];
 for(let k=1;k<segs.length;k++){const p=segs[k-1],q=segs[k],gp=G[p.g],gq=G[q.g],ip=info[k-1],iq=info[k];
  const bin=p.rev?(gp.b0[p.e]+128)&255:gp.b1[p.e],bout=q.rev?(gq.b1[q.e]+128)&255:gq.b0[q.e],d=ang(bin,bout),deg=gq.first[(q.rev?gq.eb:gq.ea)[q.e]+1]-gq.first[(q.rev?gq.eb:gq.ea)[q.e]];
  const node=q.rev?gq.eb[q.e]:gq.ea[q.e];
  const idx=q.i0;const A=Math.abs(d)*1.40625,dir=d>0?'right':'left';
  // rotunda: avisa à entrada e conta as saídas até sair
  if((iq.fl&F_ROUND)&&!(ip.fl&F_ROUND)){let n=0,j=k,exitK=-1;for(;j<segs.length;j++){const s=segs[j],gs=G[s.g];if(!(gs.flags[s.e]&F_ROUND)){exitK=j;break}
    // saídas neste nó (fim do troço da rotunda): arcos que saem para fora da rotunda
    const nn=s.rev?gs.ea[s.e]:gs.eb[s.e];let ex=0;for(let b=gs.first[nn];b<gs.first[nn+1];b++){const e2=gs.edge[b]&0x7fffffff;if(!(gs.flags[e2]&F_ROUND)&&!(e2===s.e))ex++}if(ex)n++}
   if(exitK<0)continue;const to=info[exitK];
   acts.push({action:'roundaboutExit',direction:'right',exit:n||undefined,idx,road:road(to),next:to.ref||'',instruction:rbI(n,to)});k=exitK;continue}
  if(ip.fl&F_ROUND)continue;
  // escolha neste nó?
  let alt=0;for(let b=gq.first[node];b<gq.first[node+1];b++){const e2=gq.edge[b]&0x7fffffff;if(e2!==p.e&&e2!==q.e)alt++}
  const sameRoad=(ip.ref&&ip.ref===iq.ref)||(!ip.ref&&!iq.ref&&ip.name&&ip.name===iq.name);
  if((iq.fl&F_FERRY)&&!(ip.fl&F_FERRY)){acts.push({action:'continue',direction:'middle',idx,road:road(iq),instruction:ph().ferry(iq.name&&iq.name!=='Ferry'?iq.name:'')});continue}
  if(!alt&&A<100)continue;
  const br=alt&&p.g===q.g&&!((ip.fl|iq.fl)&F_ROUND)?SG.others(k,node,p.e,q.e,bin):[];// os outros ramos neste ponto
  const hiP=ip.cls<=1&&!(ip.fl&F_LINK),hiQ=iq.cls<=1&&!(iq.fl&F_LINK);
  if(hiP&&(iq.fl&F_LINK)&&alt){const jr=gq.junc.get(node),exitNo=jr?txt(gq,jr):(/^\d{1,3}[A-Z]?$/.test(iq.ref)?iq.ref:'');
   let dst='';for(let j=k;j<Math.min(segs.length,k+6)&&!dst;j++){const sj=segs[j],gj=G[sj.g];if(!(gj.flags[sj.e]&F_LINK))break;dst=txt(gj,gj.dst[sj.e])}
   const lab=SG.order(k,dst);const to=tw(lab.length?lab.join(' / '):towards(iq,segs,info,k));
   const thr=br.find(x=>!x.link)||br[0],eDir=thr?(thr.side==='left'?'right':'left'):dir;
   acts.push({action:'exit',direction:eDir,idx,road:road(iq),sgn:thr?SG.sgn(lab.join(' / '),'',SG.thrTxt(k,thr),thr.ref):null,next:((lab.find(x=>/^[A-Z]{1,3}[- ]?\d/.test(x))||'').match(/^[A-Z]{1,3}[- ]?\d{1,4}[A-Z]?/)||[''])[0].replace(/^([A-Z]{1,3})[- ]/,'$1'),exitNo,
    sign:lab.length?lab.map(x=>/^[A-Z]{1,3}[- ]?\d{1,4}[A-Z]?$/.test(x)?{routeNumber:{value:nref(x)}}:{name:{value:x}}):null,
    instruction:exitNo?ph().exitNo(exitNo,to):ph().exitSide(pd(eDir),to)});continue}
  // seguir em frente numa saída: placa com o lado a seguir e a saída que não é para tomar
  if(hiP&&hiQ&&alt)for(const x of br){if(!x.link)continue;x.refs=x.refs.filter(r=>!refsMeet(r,nref(iq.ref)));/* num cruzamento de nível sem número de saída nem terra escrita não há placa que valha a pena */if(!(x.names.length||x.no||ip.cls===0&&x.refs.length))continue;if(!x.no&&SVCW.test(x.dst))continue;const t=SG.through(k,null,x.all);pass.push({idx,side:x.side,ref:x.no,dest:x.names.join(';'),dref:x.refs.join(';'),tdest:t.names.join(';'),tref:t.refs.join(';'),est:t.est||0})}
  if((ip.fl&F_LINK)&&hiQ){if(alt&&A>=12)acts.push({action:'keep',direction:dir,idx,road:road(iq),next:iq.ref||'',instruction:ph().keep(pd(dir),tw(road(iq)||ph().mw))});else acts.push({action:'ramp',direction:'middle',idx,road:road(iq),next:iq.ref||'',instruction:ph().enter(road(iq)||ph().mw2),silentish:1});continue}
  if(!alt)continue;
  if(A<25){let fk,fs;if(!sameRoad&&(iq.ref||iq.name)&&(ip.ref!==iq.ref)&&!refsIn(ip.ref,iq.ref)&&iq.cls<=4&&lasts(segs,info,k,1000))acts.push({action:'continue',direction:'middle',idx,road:road(iq),next:iq.ref||'',instruction:ph().cont(road(iq))});
   // bifurcação na autoestrada em que os dois ramos ainda têm o mesmo número (ex.: A6 em Marateca → A2 Lisboa / A2 Algarve): avisa com a estrada seguinte
   else if(alt&&sameRoad&&hiP&&hiQ&&forkLike(gq,node,p.e,q.e,bin)&&ip.cls===0&&iq.cls===0&&(fk=forkNext(segs,info,k,ip))&&(fs=forkSide(gq,node,p.e,q.e,bin,ip.ref))){const lab=signLab(fk.dst),to=lab.length?lab.join(' / '):fk.road,fd=fs;
    acts.push({action:'keep',fork:1,direction:fd,idx,road:fk.road,next:fk.ref,sign:lab.length?lab.map(x=>/^[A-Z]{1,3}[- ]?\d{1,4}[A-Z]?$/.test(x)?{routeNumber:{value:nref(x)}}:{name:{value:x}}):[{routeNumber:{value:fk.ref}}],instruction:ph().keep(pd(fd),tw(to))})}
   else if(alt&&(A>=8&&!(sameRoad&&hiQ)&&!rejoin(segs,info,k,ip)||(ip.fl&F_LINK)&&SG.splits(k,br))&&forkLike(gq,node,p.e,q.e,bin)){
    const t=SG.taken(k),lab=SG.order(k,t.dst),o1=br[0],kd=o1?(o1.side==='left'?'right':'left'):dir,to=lab.length?lab.join(' / '):(iq.ref||iq.name?road(iq):t.road);
    acts.push({action:'keep',direction:kd,idx,road:road(iq)||t.road,next:iq.ref||'',sign:lab.length?lab.map(sgLab):null,sgn:o1?SG.sgn(lab.join(' / '),t.road,o1.dst,o1.ref):null,instruction:ph().keep(pd(kd),tw(to))})}continue}
  if(A>=160){acts.push({action:'uTurn',direction:dir,idx,road:road(iq),instruction:ph().uturn});continue}
  const sev=A<50?'light':A<130?'quite':'heavy';
  acts.push({action:'turn',direction:dir,severity:sev,idx,road:road(iq),next:iq.ref||'',instruction:ph().turn(sev,pd(dir),iq.ref||iq.name?(LG==='pt'&&iq.cls<=4&&iq.ref?' para a '+road(iq):tw(road(iq))):'')})}
 acts.push({action:'arrive',idx:pts.length-1,instruction:ph().arrive});
 // aviso de bifurcação a menos de 1 km da manobra seguinte: essa manobra já mostra o caminho
 for(let j=acts.length-2;j>=0;j--)if(acts[j].fork){let L=0;for(let i=acts[j].idx;i<acts[j+1].idx&&L<1000;i++)L+=hav(pts[i][0],pts[i][1],pts[i+1][0],pts[i+1][1]);if(L<1000)acts.splice(j,1);else delete acts[j].fork}
 // por ponto: limite, país, estrada, portagem, túnel
 const per=[];segs.forEach((s,k)=>{const g=G[s.g],e=s.e,i1=k+1<segs.length?segs[k+1].i0:pts.length-1;const L=g.len[e]/10;per.push({i0:s.i0,i1,t:cost(g,e,o.cap||90,{}),L,lim:g.spd[e]||(tyOf(g,e)&&HGVL[g.cc]?.w&&HGVL[g.cc].w[0]<999?HGVL[g.cc].w[0]:0),ty:tyOf(g,e),cc:g.cc,road:road(info[k]),toll:!!(g.flags[e]&F_TOLL),tun:!!(g.flags[e]&F_TUNNEL)})});
 return{pts,acts,per,ends,pass}}
const RN=/^[A-Z]{1,3}(?:-[A-Z]{1,2})?[- ]?\d{1,4}[A-Za-z]?(?:-\d{1,2})?$/,sgLab=x=>RN.test(x)?{routeNumber:{value:nref(x)}}:{name:{value:x}};
/* placas ao longo da rota: que ramos há em cada ponto, para que lado ficam e o que diz a placa de cada um */
function signCtx(segs,info,pts,far){
 const cut=d=>{const L=signLab(d);return{refs:L.filter(x=>RN.test(x)).slice(0,2),names:L.filter(x=>!RN.test(x)).slice(0,2)}};
 const outs=(g,n,not)=>{const r=[];for(let b=g.first[n];b<g.first[n+1];b++){const e=g.edge[b]&0x7fffffff;if(e!==not)r.push([e,g.edge[b]>>>31,g.head[b]])}return r};
 // segue um ramal até encontrar a placa; se o ramal se divide sem placa antes, junta as placas dos dois lados
 const look=(g,e,rev,n,dep,L)=>{const d=txt(g,g.dst[e]);if(d)return[d];if(!(g.flags[e]&F_LINK)){const r=nref(txt(g,g.ref[e]));return r?[r]:[]}
  L+=g.len[e]/10;if(L>2500||dep>10)return[];const o=outs(g,n,e).filter(x=>g.cls[x[0]]<=4);if(o.length>3)return[];const r=[];for(const x of o)for(const y of look(g,x[0],x[1],x[2],dep+1,L))if(!r.includes(y))r.push(y);return r};
 // ponto a D metros do início de um troço, seguindo pelo mais direito
 const at=(g,e,rev,n,D)=>{let P=geom(g,e,!!rev),L=0;for(let h=0;h<80;h++){for(let i=1;i<P.length;i++){const s=hav(P[i-1][0],P[i-1][1],P[i][0],P[i][1]);if(L+s>=D){const f=(D-L)/s;return[P[i-1][0]+(P[i][0]-P[i-1][0])*f,P[i-1][1]+(P[i][1]-P[i-1][1])*f]}L+=s}
   const bi=rev?(g.b0[e]+128)&255:g.b1[e];const o=outs(g,n,e).sort((x,y)=>Math.abs(ang(bi,x[1]?(g.b1[x[0]]+128)&255:g.b0[x[0]]))-Math.abs(ang(bi,y[1]?(g.b1[y[0]]+128)&255:g.b0[y[0]])));if(!o.length)break;[e,rev,n]=o[0];P=geom(g,e,!!rev)}return P[P.length-1]};
 const along=(i,D)=>{let L=0;for(;i<pts.length-1;i++){const s=hav(pts[i][0],pts[i][1],pts[i+1][0],pts[i+1][1]);if(L+s>=D){const f=(D-L)/s;return[pts[i][0]+(pts[i+1][0]-pts[i][0])*f,pts[i][1]+(pts[i+1][1]-pts[i][1])*f]}L+=s}return pts[pts.length-1]};
 const others=(k,node,ein,eout,bin)=>{const g=G[segs[k].g],r=[],i0=segs[k].i0,p0=pts[i0];
  for(const [e,rev,n] of outs(g,node,ein)){if(e===eout||g.cls[e]>4)continue;const bo=rev?(g.b1[e]+128)&255:g.b0[e];if(Math.abs(ang(bin,bo))*1.40625>70)continue;
   // o lado mede-se onde os ramos já se afastaram, não no ângulo do primeiro metro
   let side='';for(const D of [60,120,200,320]){const x=at(g,e,rev,n,D),y=along(i0,D),df=((brgOf(p0,x)-brgOf(p0,y))+540)%360-180;if(Math.abs(df)>=2.5||D===320){side=df>0?'right':'left';break}}
   const link=!!(g.flags[e]&F_LINK),jr=g.junc.get(node),D=look(g,e,rev,n,0,0),c=cut(D.join(' / '));
   r.push({arc:[e,rev,n],link,side,dst:D.join(' / '),refs:c.refs,names:c.names,all:signLab(D.join(' / '),9),no:jr?txt(g,jr):'',ref:nref(txt(g,g.ref[e]))})}return r};
 /* a placa diz para onde se vai: a da estrada, até 1,5 km à frente; senão os destinos da última placa que se seguiu para esta estrada, mas só os que ainda ficam para a frente */
 const known=segs.map((s,j)=>{const g=G[s.g];return txt(g,g.dst[s.e])});
 const refs=i=>nref(i.ref||'').split(/\s*[\/;]\s*/).filter(Boolean);
 // a estrada tal como a placa a diz a partir do ponto k (st: já não é a rota que continua nela, é o outro ramo [troço, sentido, nó])
 /* nunca diz "em frente para X" quando X está escrito na própria saída (Saragoça, saída 311B: em frente é Barcelona) */
 const through=(k,st,not)=>{const N=new Set((not||[]).map(plKey)),clean=L=>L.filter(x=>!N.has(plKey(x)));const iw=st?info[k-1]:info[k],R=refs(iw).slice(0,2),g=G[segs[k].g],here=pts[segs[k].i0];let L=0;
  if(st){const d=txt(g,g.dst[st[0]]),c=cut(d);if(c.names.length)return{refs:R.length?R:c.refs,names:c.names}}
  else for(let j=k;j<segs.length&&L<1500&&!(info[j].fl&F_LINK);j++){if(known[j]){const c=signLab(known[j],9),nm=byWay(clean(c.filter(x=>!RN.test(x))),cumS[k]).slice(0,2);if(nm.length)return{refs:R.length?R:c.filter(x=>RN.test(x)).slice(0,2),names:nm}}L+=G[segs[j].g].len[segs[j].e]/10}
  const later=st?at(g,st[0],st[1],st[2],6000):along(segs[k].i0,6000);
  for(let j=k-1,n=0;j>=0&&n<3;j--){if(info[j].ref&&!(info[j].fl&F_LINK)&&!refsMeet(nref(info[j].ref),nref(iw.ref)))break;if(!known[j])continue;n++;const nm=byWay(clean(signLab(known[j],9)).filter(x=>!RN.test(x)&&ahead(x,here,later)),st?null:cumS[k]).slice(0,2);if(nm.length)return{refs:R,names:nm}}
  if(st)return{refs:R,names:[]};
  /* nenhuma placa desta estrada o diz: a próxima cidade ou vila por onde a rota passa, e uma cidade já lida nas placas de trás que ainda fica no caminho */
  const lv=leave(k),T=onWay().filter(t=>!N.has(plKey(t.nm))&&(t.d<lv||t.said<cumS[k])),d0=cumS[k],nx=T.filter(t=>t.d>d0+4000&&t.b<(t.kd?1800:4000)),c=nx.find(t=>!t.kd&&t.d<d0+60000)||nx.find(t=>t.d<d0+60000)||T.find(t=>!t.kd&&t.d>d0+4000&&t.d<d0+150000);
  const nm=c?[c.nm]:[];const f=T.find(t=>t.d>d0+4000&&!t.kd&&t.said<d0&&t.nm!==c?.nm&&t.d<d0+200000);if(f)nm.unshift(f.nm);return{refs:R,names:nm,est:nm.length?1:0}};
 // até onde a rota segue nesta estrada: uma terra a que só se chega por outra estrada não vem nas placas desta
 const leave=k=>{const r0=nref(info[k].ref||'');if(!r0)return Infinity;let st=-1,lk=0;for(let j=k;j<segs.length;j++){const i=info[j];if(refsMeet(nref(i.ref||''),r0)){st=-1;lk=0;continue}if(st<0)st=cumS[j];if(i.fl&F_LINK)lk=1;/* sem ramo de saída é a mesma estrada que muda de número (fronteira) */if(lk&&cumS[j+1]-st>3000)return st+3000}return Infinity};
 const cumS=[0];for(let j=0;j<segs.length;j++)cumS.push(cumS[j]+G[segs[j].g].len[segs[j].e]/10);
 // cidades e vilas por onde a rota passa (uma vez por rota) e onde é que uma placa seguida já as disse
 const byWay=(L,d0)=>{if(d0==null||L.length<2)return L;const S=new Set(onWay().filter(t=>t.d>d0).map(t=>plKey(t.nm)));return[...L.filter(x=>S.has(plKey(x))),...L.filter(x=>!S.has(plKey(x)))]};
 let way=null;const onWay=()=>{if(way)return way;const M=new Map();let next=0;const big=[];for(const g of G)for(let i=0;i<g.skind.length;i++)if(g.skind[i]<=1)big.push([g.slat[i]/1e7,g.slon[i]/1e7,g.skind[i],g,g.sname[i]]);
  const grid=new Map();for(const x of big){const q=Math.floor(x[0]*10)+','+Math.floor(x[1]*10);let L=grid.get(q);if(!L)grid.set(q,L=[]);L.push(x)}
  const Q=[];for(let j=0;j<segs.length;j++)if(cumS[j]>=next){next=cumS[j]+1000;Q.push([pts[segs[j].i0],cumS[j]])}(far||[]).forEach((p,i)=>Q.push([p,cumS[segs.length]+1000*(i+1)]));
  for(const [p,dj] of Q){const a=Math.floor(p[0]*10),b=Math.floor(p[1]*10);
   for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++)for(const x of grid.get((a+u)+','+(b+v))||[]){const d=hav(x[0],x[1],p[0],p[1]);if(d>(x[2]?2500:9000))continue;const m=M.get(x);if(!m||d<m.b)M.set(x,{b:d,d:dj,kd:x[2],nm:txt(x[3],x[4]),said:Infinity})}}
  way=[...M.values()].sort((a,b)=>a.d-b.d);const by=new Map(way.map(t=>[plKey(t.nm),t]));known.forEach((d,j)=>{if(d)for(const x of signLab(d,9)){const t=by.get(plKey(x));if(t&&cumS[j]<t.said)t.said=cumS[j]}});return way};
 // o ramo que a rota segue: placa e estrada onde vai dar
 const taken=k=>{let dst='',rd='';for(let j=k,L=0;j<segs.length&&L<2500;j++){if(!dst)dst=known[j];if(!(info[j].fl&F_LINK)){rd=road(info[j]);break}L+=G[segs[j].g].len[segs[j].e]/10}return{dst,road:rd}};
 const sgn=(td,tr,od,or)=>{const t=cut(td),o=cut(od);return{dl:null,drl:null,takeDest:t.names.join(';'),takeRef:t.refs.join(';')||tr||'',otherDest:o.names.join(';'),otherRef:o.refs.join(';')||nref(or||'').replace(/\s*\/\s*/g,';')}};
 const thrTxt=(k,x)=>{if(x.link||x.dst&&x.names.length)return x.dst;const t=through(k,x.arc);return[...t.refs,...t.names].join(' / ')};
 /* placa com destinos para os dois lados ("A4 / Vila Real / Paredes / Valongo / Matosinhos"): primeiro os que ficam no caminho da rota */
 const order=(k,dst)=>{const L=signLab(dst,9),nm=L.filter(x=>!RN.test(x)),rf=L.filter(x=>RN.test(x));if(nm.length>1){const i=segs[k].i0,ok=new Set([9000,20000].flatMap(D=>nm.filter(x=>ahead(x,pts[i],along(i,D)))));if(ok.size)nm.sort((a,b)=>ok.has(b)-ok.has(a))}
  // e primeiro as estradas por onde a rota vai passar já a seguir
  if(rf.length>1){const nx=new Set();for(let j=k,D=0;j<segs.length&&D<4000;j++){refs(info[j]).forEach(x=>{if(!(info[j].fl&F_LINK))nx.add(x)});D+=G[segs[j].g].len[segs[j].e]/10}rf.sort((a,b)=>nx.has(b)-nx.has(a))}
  return[...rf.slice(0,3),...nm.slice(0,3)]};
 // o ramal divide-se e as placas dos dois lados são diferentes?
 const splits=(k,br)=>{const t=taken(k),a=signLab(t.dst).join('/');return br.some(x=>{const b=signLab(x.dst).join('/');return b&&(a||t.road)&&b!==(a||t.road)})};
 return{others,through,taken,sgn,thrTxt,order,splits}}
/* a terra fica para a frente? (daqui a 6 km estamos mais perto dela) */
const plKey=x=>String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\(.*?\)/g,'').trim();
function place(name,p){const q=plKey(name);let b=null;for(const g of G){if(!g.plc){g.plc=new Map();for(let i=0;i<g.skind.length;i++)if(g.skind[i]<=2){const k=plKey(txt(g,g.sname[i]));let L=g.plc.get(k);if(!L)g.plc.set(k,L=[]);L.push(i)}}
  for(const i of g.plc.get(q)||[]){const la=g.slat[i]/1e7,lo=g.slon[i]/1e7,d=hav(la,lo,p[0],p[1]),sc=d*[.15,.5,1][g.skind[i]];if(!b||sc<b.sc)b={sc,d,la,lo}}}return b}
const SVCW=/área de servi|area de servi|área de descanso|area de descanso|gasolinera|bomba de gasolina|^aire d/i;
function ahead(name,p,p2){if(/^(norte?|sul|sur|sud|south|north|este?|east|west|oeste|ouest|nord|ost|west|centro?|centre)$/i.test(name.trim()))return false;const b=place(name,p);return!!b&&b.d>3000&&hav(b.la,b.lo,p2[0],p2[1])<b.d-1500}
const nref=r=>r.replace(/\b([A-Z]{1,3})[ -](\d{1,4}[A-Z]?)\b/g,'$1$2');
function road(i){const ref=nref(i.ref||'');return ref&&i.name&&i.cls>=3?i.name+' ('+ref+')':ref||i.name||''}
function rejoin(segs,info,k,ip){if(!ip.ref&&!ip.name)return false;let L=0;for(let j=k;j<segs.length;j++){const i=info[j];if(j>k&&((ip.ref&&i.ref===ip.ref)||(!ip.ref&&i.name===ip.name)))return true;L+=G[segs[j].g].len[segs[j].e]/10;if(L>800)return false}return false}
function lasts(segs,info,k,m){const r=road(info[k]);let L=0;for(let j=k;j<segs.length&&road(info[j])===r;j++){const g=G[segs[j].g];L+=g.len[segs[j].e]/10;if(L>=m)return true}return false}
function rbI(n,to){return ph().rb(n&&n<=8?n:0,tw(road(to)))}
function towards(iq,segs,info,k){for(let j=k;j<Math.min(segs.length,k+12);j++){const i=info[j];if(!(i.fl&F_LINK)&&(i.ref||i.name))return road(i)}return iq.name||''}
// a estrada nova tem todos os números da anterior? ("A6" → "A6 / IP7": é a mesma estrada, não avisa)
function refsIn(a,b){if(!a||!b)return false;const B=b.split(/\s*[\/;]\s*/);return a.split(/\s*[\/;]\s*/).every(x=>B.includes(x))}
// textos de uma placa (destination:ref + destination): separa números juntos ("E90 A5" → E90, A5) e o número do texto ("M40 todas direcciones" → M40, todas direcciones), tira repetidos e põe as estradas europeias (E..) no fim
const TYPO=[[/Azen[ée]is/g,'Azeméis'],[/OLiveira/g,'Oliveira'],[/Ermedsinde/g,'Ermesinde'],[/\(freixo\)/g,'(Freixo)']];// nomes mal escritos no OpenStreetMap
function signLab(dst,mx=4){if(!dst)return[];const out=[];for(const [a,b] of TYPO)dst=dst.replace(a,b);dst=dst.replace(/\b(E-?\d{1,3}):(?=[A-Z]{1,2}-?\d)/g,'$1 / ');/* nome partido em duas linhas na placa ("Vilafranca / del Penedès"); horários ("de 0 a 24") não são destinos */dst=dst.replace(/\s*\/\s*de \d+ a \d+h?\b/g,'').replace(/([a-zà-ÿ])\s*\/\s*(?=(?:del|dels|de la|de l'|de)\s?[A-ZÀ-Ý])/g,'$1 ');for(let x of nref(dst).split(/\s*[\/|]\s*/)){x=x.replace(/[\u200b-\u200d\ufeff]/g,'').trim();if(!x)continue;
  const w=x.split(/\s+/);(w.length>1&&w.every(y=>/^[A-Z]{1,3}\d{1,4}[A-Z]?$/.test(y))?w:/^[A-Z]{1,3}\d{1,4}[A-Z]?\s+\D/.test(x)?[w[0],w.slice(1).join(' ')]:[x]).forEach(y=>{if(!out.includes(y))out.push(y)})}
 return[...out.filter(y=>!/^E\d{1,3}$/.test(y)),...out.filter(y=>/^E\d{1,3}$/.test(y))].slice(0,mx)}
// os números de estrada têm algum em comum? ("A6 / IP7" e "A6")
function refsMeet(a,b){if(!a||!b)return false;const A=a.split(/\s*[\/;]\s*/);return b.split(/\s*[\/;]\s*/).some(x=>A.includes(x))}
// depois de uma bifurcação em que a rota fica com o mesmo número: a autoestrada seguinte da rota, se mudar logo (até 1,5 km) e passando por um ramal (a autoestrada acaba ali; numa fronteira o número muda sem ramal), e o destino escrito nos ramais pelo caminho
function forkNext(segs,info,k,ip){let L=0,dst='',lk=false;for(let j=k;j<segs.length&&L<1500;j++){const i=info[j],g=G[segs[j].g];if(!dst&&g.dst)dst=txt(g,g.dst[segs[j].e]);if(i.fl&F_LINK)lk=true;
  if(!(i.fl&F_LINK)&&i.ref&&!refsMeet(i.ref,ip.ref))return lk&&i.cls<=1?{road:road(i),ref:nref(i.ref.split(/\s*[\/;]\s*/)[0]),dst}:null;L+=g.len[segs[j].e]/10}return null}
// lado da bifurcação (o outro ramo é a mesma autoestrada ou um ramal dela): compara o ramo da rota com esse ramo (em vez do ângulo com a estrada de onde vem)
function forkSide(g,node,ein,eout,bin,ref){let me=null,ot=[];for(let b=g.first[node];b<g.first[node+1];b++){const e=g.edge[b]&0x7fffffff;if(e===ein)continue;const rv=g.edge[b]>>>31,a=ang(bin,rv?(g.b1[e]+128)&255:g.b0[e]);if(Math.abs(a)*1.40625>=40)continue;if(e===eout)me=a;else if(g.cls[e]===0&&((g.flags[e]&F_LINK)||refsMeet(txt(g,g.ref[e]),ref)))ot.push(a)}
 if(me===null||!ot.length)return null;const o=ot.reduce((x,y)=>Math.abs(y-me)<Math.abs(x-me)?y:x);return me>o?'right':me<o?'left':null}
function forkLike(g,node,ein,eout,bin){let n=0;for(let b=g.first[node];b<g.first[node+1];b++){const e=g.edge[b]&0x7fffffff;if(e===ein)continue;const rv=g.edge[b]>>>31,bo=rv?(g.b1[e]+128)&255:g.b0[e];if(Math.abs(ang(bin,bo))*1.40625<40)n++}return n>=2}

// ===== pesquisa sem rede: localidades e ruas =====
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
function search2(q,near){const Q=norm(q);if(Q.length<2)return[];const words=Q.split(' ');const out=[];
 for(let gi=0;gi<G.length;gi++){const g=G[gi];if(!g.sNorm){g.sNorm=new Array(g.sname.length);}
  const places=[];// para "rua X, cidade"
  for(let i=0;i<g.sname.length;i++){let s=g.sNorm[i];if(s==null)s=g.sNorm[i]=norm(txt(g,g.sname[i]));
   let sc=0,all=true,used=0;for(const w of words){if((' '+s).includes(' '+w)){used++;sc+=w.length}else all=false}
   if(!used)continue;const k=g.skind[i];const la=g.slat[i]/1e7,lo=g.slon[i]/1e7;
   if(all&&s===Q)sc+=20;else if(all&&s.startsWith(Q))sc+=10;
   if(k!==9&&used)places.push({i,used,la,lo,k,s});
   if(!all)continue;
   sc+=[12,9,6,4,2,0,0,0,0,3][k];if(near)sc-=Math.min(15,hav(la,lo,near.lat,near.lng)/40000);
   out.push({sc,title:txt(g,g.sname[i]),kind:k,lat:la,lng:lo,cc:g.cc})}
  // "rua das flores porto": rua com parte das palavras perto de uma localidade com as restantes
  if(words.length>1&&places.length){const SW=new Set(['de','da','do','dos','das','e','la','le','el','les','del']),GEN=new Set(['rua','avenida','av','estrada','travessa','largo','praca','calle','rue','road','street','zona','industrial','de','da','do','dos','das']);
   const pl=places.filter(p=>p.k<=4&&p.s.split(' ').every(w=>w.length<2||SW.has(w)||words.includes(w))).sort((a,b)=>a.k-b.k).slice(0,20);
   for(const p of pl){const pw=new Set(p.s.split(' '));const rest=words.filter(w=>!pw.has(w));if(!rest.some(w=>w.length>=3&&!GEN.has(w)))continue;
    for(let i=0;i<g.sname.length;i++){if(g.skind[i]!==9)continue;const s=' '+g.sNorm[i];if(!rest.every(w=>s.includes(' '+w)))continue;const la=g.slat[i]/1e7,lo=g.slon[i]/1e7;const d=hav(la,lo,p.la,p.lo);if(d>(p.k<=1?12000:4000))continue;
     out.push({sc:12+rest.join('').length+p.s.length+[8,6,3,2,1][p.k]-d/2000,title:txt(g,g.sname[i])+', '+txt(g,g.sname[p.i]),kind:9,lat:la,lng:lo,cc:g.cc})}}}}
 out.sort((a,b)=>b.sc-a.sc);const seen=new Set(),res=[];for(const x of out){const k=x.title+'|'+Math.round(x.lat*20)+'|'+Math.round(x.lng*20);if(seen.has(k))continue;seen.add(k);res.push(x);if(res.length>=12)break}
 // ruas: junta o nome da localidade mais próxima
 res.forEach(x=>{if(x.kind!==9||x.title.includes(', '))return;let best=null,bd=8000;for(const g of G){for(let i=0;i<g.skind.length;i++){const k=g.skind[i];if(k>2)continue;const d=hav(x.lat,x.lng,g.slat[i]/1e7,g.slon[i]/1e7)*(k===0?.5:k===1?.8:1);if(d<bd){bd=d;best=txt(g,g.sname[i])}}}if(best)x.title+=', '+best});
 return res}

// nome da estrada num ponto (sem rede): o troço mais próximo
/* cidade, vila ou aldeia mais perto (para a caixa "Cidade" sem rede); as cidades contam mais longe que as aldeias */
function city(la,lo){let best=null,bd=Infinity;for(const g of G)for(let i=0;i<g.skind.length;i++){const k=g.skind[i];if(k>2)continue;const y=g.slat[i]/1e7,x=g.slon[i]/1e7;if(Math.abs(y-la)>.15||Math.abs(x-lo)>.2)continue;
 const d=hav(la,lo,y,x)*(k===0?.35:k===1?.7:1);if(d<bd){bd=d;best=txt(g,g.sname[i])}}return bd<6000?best:null}
function where(la,lo){const s=snap(la,lo,()=>true,60);if(!s)return null;const g=G[s.g];return{name:txt(g,g.name[s.e]),ref:txt(g,g.ref[s.e]),lim:g.spd[s.e]||0,cc:g.cc,d:s.d}}

self.onmessage=e=>{const m=e.data;let r,err;
 try{
  if(m.op==='load'){const i=G.findIndex(g=>g.name===m.name);const g=parse(m.name,m.buf);if(i>=0)G[i]=g;else G.push(g);linkPortals();r={name:m.name,cc:g.cc,N:g.N,E:g.E,built:g.h.built,bbox:g.bbox}}
  else if(m.op==='unload'){const i=G.findIndex(g=>g.name===m.name);if(i>=0)G.splice(i,1);linkPortals();r=true}
  else if(m.op==='route'){const t=Date.now();r=route(m);r.ms=Date.now()-t}
  else if(m.op==='search')r=search2(m.q,m.near);
  else if(m.op==='where')r=where(m.lat,m.lng);
  else if(m.op==='signs')r=match(m);
  else if(m.op==='ahead')r=(m.names||[]).filter(x=>ahead(x,m.p,m.p2));
  else if(m.op==='city')r=city(m.lat,m.lng);
  else if(m.op==='info')r=G.map(g=>({name:g.name,cc:g.cc,built:g.h.built,bbox:g.bbox}));
 }catch(x){err=x.message||String(x)}
 self.postMessage({id:m.id,r,err})};
