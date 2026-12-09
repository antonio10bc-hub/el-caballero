// Exporta la propuesta 10 como iconos de la app (raiz del repo).
const {chromium}=require('playwright');const R=__dirname+'/../../';
(async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto('file://'+__dirname+'/icons.html');
const out=[['icon-512.png',512,{sq:1,id:'a'}],['icon-maskable-512.png',512,{sq:1,mask:1,id:'b'}],['apple-touch-icon.png',180,{sq:1,id:'c'}],['favicon.png',64,{id:'d'}]];
for(const[f,n,m]of out){await p.evaluate(([n,m])=>{document.body.innerHTML=`<div id="x" style="width:${n}px;height:${n}px">${icon10(m)}</div>`;const s=document.querySelector('#x svg');s.style.cssText=`width:${n}px;height:${n}px;filter:none`},[n,m]);
await (await p.$('#x')).screenshot({path:R+f,omitBackground:true})}await b.close()})();
