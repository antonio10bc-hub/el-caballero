const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1500,height:700},deviceScaleFactor:1});
await p.goto('file://'+__dirname+'/icons.html');await p.waitForTimeout(500);await p.screenshot({path:__dirname+'/sheet.png',fullPage:true});
for(let i=1;i<=10;i++){await (await p.$(`#f${i} svg`)).screenshot({path:`${__dirname}/icon-${String(i).padStart(2,'0')}.png`,omitBackground:true})}await b.close()})();
