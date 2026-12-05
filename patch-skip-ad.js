const fs = require("fs");
function patch(file, pairs) {
  let s = fs.readFileSync(file, "utf8");
  for (const [a, b, label] of pairs) {
    if (s.includes(b)) { console.log("already: " + label); continue; }
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(file + " / " + label + ": expected 1 match, found " + n);
    s = s.replace(a, b);
  }
  fs.writeFileSync(file, s);
  console.log("patched " + file);
}

patch("public/parkour.html", [
  [
`let adBusy=false,adTimer=0;
function adResult(ok,why){
  adBusy=false;clearTimeout(adTimer);
  if(ok){sv.w=(sv.w|0)+AD_GEMS;save();beep(1320,.12);shop('THANKS FOR WATCHING! +'+AD_GEMS+' GEMS')}
  else shop(why==='unavailable'?'ADS ARE NOT AVAILABLE RIGHT NOW':'NO AD WAS SHOWN, SO NO GEMS THIS TIME');
}`,
`let adBusy=false,adTimer=0,adOnDone=null;
function adResult(ok,why){
  adBusy=false;clearTimeout(adTimer);
  const fn=adOnDone; adOnDone=null;
  if(fn){ fn(ok,why); return; }
  if(ok){sv.w=(sv.w|0)+AD_GEMS;save();beep(1320,.12);shop('THANKS FOR WATCHING! +'+AD_GEMS+' GEMS')}
  else shop(why==='unavailable'?'ADS ARE NOT AVAILABLE RIGHT NOW':'NO AD WAS SHOWN, SO NO GEMS THIS TIME');
}`,
  "ad callback"
  ],
  [
`function askAdGems(){
  if(adBusy)return;
  if(parent===window){try{toast('OPEN THE GAME FROM THE LOBBY TO WATCH ADS',2200)}catch(e){}return}
  adBusy=true;shop();
  addEventListener('message',adMsg);
  adTimer=setTimeout(function(){removeEventListener('message',adMsg);adResult(false,'timeout')},120000);
  try{parent.postMessage({t:'rewarded'},'*')}catch(e){removeEventListener('message',adMsg);adResult(false)}
}`,
`function askRewarded(onDone,onStart){
  if(adBusy)return;
  if(parent===window){try{toast('OPEN THE GAME FROM THE LOBBY TO WATCH ADS',2200)}catch(e){}return}
  adBusy=true;adOnDone=onDone||null;
  if(onStart) onStart(); else shop();
  addEventListener('message',adMsg);
  adTimer=setTimeout(function(){removeEventListener('message',adMsg);adResult(false,'timeout')},120000);
  try{parent.postMessage({t:'rewarded'},'*')}catch(e){removeEventListener('message',adMsg);adResult(false)}
}
function askAdGems(){ askRewarded(null, ()=>shop()); }`,
  "askRewarded"
  ],
  [
`pz.innerHTML='<h1>PAUSED</h1><div id="pzn"></div><button data-z="r">RESUME</button><button data-z="s">RESTART</button><button data-z="m">SOUND: ON</button><button data-z="q">QUIT</button>';`,
`pz.innerHTML='<h1>PAUSED</h1><div id="pzn"></div><button data-z="r">RESUME</button><button data-z="s">RESTART</button><button data-z="k">SKIP LEVEL (AD)</button><button data-z="m">SOUND: ON</button><button data-z="q">QUIT</button>';`,
  "pause skip button"
  ],
  [
` pz.querySelector('[data-z="s"]').style.display=MP?'none':'';`,
` pz.querySelector('[data-z="s"]').style.display=MP?'none':'';
 pz.querySelector('[data-z="k"]').style.display=MP?'none':'';
 const sk=pz.querySelector('[data-z="k"]'); sk.disabled=false; sk.textContent='SKIP LEVEL (AD)';`,
  "pause skip visibility"
  ],
  [
`  else if(z=='q'){resumeGame();menu()}});`,
`  else if(z=='q'){resumeGame();menu()}
  else if(z=='k'){
   if(adBusy)return;
   const btn=b;
   askRewarded((ok,why)=>{
     if(ok){
       resumeGame(); beep(900,.12);
       if(lvl < LV.length-1) start(lvl+1);
       else menu();
       toast('LEVEL SKIPPED',1400);
     } else {
       toast(why==='unavailable'?'ADS ARE NOT AVAILABLE RIGHT NOW':'AD NOT COMPLETED - LEVEL NOT SKIPPED',2200);
       btn.disabled=false; btn.textContent='SKIP LEVEL (AD)';
     }
   }, ()=>{ btn.disabled=true; btn.textContent='LOADING AD...'; });
  }});`,
  "pause skip handler"
  ]
]);
console.log("SKIP AD OK");
