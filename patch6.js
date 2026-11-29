// Run once from your project folder:  node patch6.js   (edits public/parkour.html, backup: parkour.html.bak6)
// Adds: PAUSE button (+Esc/P), worlds menu (no more wall of level buttons), 16 new levels (48 total),
//       DAILY CHALLENGE, star ratings, PRACTICE mode, higher shop prices, "watch an ad" placeholder, Poki hooks.
const fs = require("fs"), vm = require("vm");
const file = "public/parkour.html";
if (!fs.existsSync(file)) { console.log("! Missing " + file + " - run this from the project folder"); process.exit(1); }
let s = fs.readFileSync(file, "utf8");
if (s.includes("PATCH 6")) { console.log("Already patched. Nothing to do."); process.exit(0); }
if (!s.includes("function buildOld(") || !s.includes("PIXEL HELL")) {
  console.log("! Run patch.js and patch3.js first (they add the 32 levels and the new level generator). Nothing was changed.");
  process.exit(1);
}

const NEWLV = `,
{n:'ORBIT',s:['#05051a','#1a2a6a'],t:'#9ad8ff',b:'#101a4a',h:'#ff6bd6',m:'#1a2670'},
{n:'COMET TAIL',s:['#0a0a2a','#5a2a8a'],t:'#ffe94a',b:'#1a1250',h:'#ffffff',m:'#40207a'},
{n:'ASTEROID FIELD',s:['#0a0a12','#2a2a3a'],t:'#c9c9d9',b:'#2a2a3a',h:'#ff7a3d',m:'#1a1a26'},
{n:'MOON BASE',s:['#101020','#4a4a6a'],t:'#e8e8ff',b:'#5a5a7a',h:'#ff3d3d',m:'#34344e'},
{n:'SOLAR FLARE',s:['#3a0a00','#ff9a00'],t:'#fff3a0',b:'#5a1a00',h:'#00e5ff',m:'#8a2a00'},
{n:'NEBULA',s:['#1a0033','#aa33cc'],t:'#ff9de2',b:'#3a0a5a',h:'#9ad8ff',m:'#5a1a88'},
{n:'BLACK HOLE',s:['#000000','#12001f'],t:'#ffffff',b:'#0a0a0a',h:'#b44aff',m:'#1a0a2a'},
{n:'STAR GATE',s:['#001a2a','#00a0c0'],t:'#00ffd5',b:'#003a4a',h:'#ff2e63',m:'#006a80'},
{n:'CLOCKWORK',s:['#2a1a0a','#a07a3a'],t:'#ffcf6b',b:'#5a3a1a',h:'#ff3d3d',m:'#7a5a2a'},
{n:'MIRROR MAZE',s:['#c0e0ff','#ffffff'],t:'#7ac4ff',b:'#4a7aaa',h:'#ff3d8a',m:'#9ac4e8'},
{n:'HAUNTED HALL',s:['#150a20','#4a2a5a'],t:'#9aff9a',b:'#2a1a3a',h:'#ff7a00',m:'#3a1a4a'},
{n:'VOLCANO TOP',s:['#2a0000','#c02a00'],t:'#ffb347',b:'#3a0e08',h:'#ffffff',m:'#7a1a0a'},
{n:'SKYSCRAPER',s:['#4a7aff','#cfe4ff'],t:'#e0e8f0',b:'#5a6a8a',h:'#ff3d3d',m:'#8aa4d4'},
{n:'DRAGON NEST',s:['#1a0a00','#7a3a00'],t:'#ff7a3d',b:'#3a1a08',h:'#00ffd5',m:'#5a2a08'},
{n:'THE ABYSS',s:['#00050f','#00305a'],t:'#4affd5',b:'#001a33',h:'#ff6b6b',m:'#002a4a'},
{n:'PIXEL KING',s:['#10002b','#ffd23f'],t:'#ffd23f',b:'#2a0a4a',h:'#ff2e63',m:'#5a2a8a'}];`;

const BLOCK = `/* ===== PATCH 6: pause, worlds menu, daily challenge, stars, practice, prices ===== */
const PRICE={speed:80,jump:80,grav:160,mag:60,shades:40,crown:60};
IT.forEach(x=>{if(PRICE[x[0]])x[3]=PRICE[x[0]]});
const PQ=new URLSearchParams(location.search);
const PRACTICE=(MP&&PQ.get('mode')=='practice')||(!MP&&PQ.get('practice')=='1');
const EMBED=parent!==window;
let daily=false,paused=false,pzOpen=false,world=0,adMute=0,gpOn=false;
const NW=6,WN=['FIRST STEPS','WILD WORLDS','DANGER ZONE','HARD MODE','SKY AND SPACE','NIGHTMARE'];
const dayNo=()=>Math.floor(Date.now()/864e5);
const starsOf=i=>((sv.stars||{})[i])|0;
const parOf=()=>Math.round(L.goal.x/102*1.3+6);
function gp(on){if(gpOn===on)return;gpOn=on;if(EMBED)try{parent.postMessage({t:'gp',on:on},'*')}catch(e){}}

/* ---- pause ---- */
const pz=document.createElement('div');pz.id='pz';
pz.innerHTML='<h1>PAUSED</h1><div id="pzn"></div><button data-z="r">RESUME</button><button data-z="s">RESTART</button><button data-z="m">SOUND: ON</button><button data-z="q">QUIT</button>';
const pst=document.createElement('style');
pst.textContent='#pz{position:absolute;inset:0;z-index:6;display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(10,6,24,.86);color:#fff;text-align:center;font-size:clamp(7px,1.5vw,11px);line-height:1.7}#pz h1{margin:0;color:#ffd23f;font-size:clamp(14px,4vw,28px)}#pz button,#pauseBtn{font:inherit;background:#ffd23f;color:#1a1630;border:0;padding:.8em 1.1em;box-shadow:0 4px 0 #b8860b;cursor:pointer}#pauseBtn{position:absolute;top:6px;right:6px;z-index:4;padding:.5em .8em;display:none;font-size:clamp(8px,1.6vw,12px)}';
document.head.appendChild(pst);$('wrap').appendChild(pz);
const pb=document.createElement('button');pb.id='pauseBtn';pb.textContent='II';pb.title='Pause (Esc or P)';pb.setAttribute('aria-label','Pause');$('wrap').appendChild(pb);
function pauseGame(){if(scene!='play'||pzOpen)return;pzOpen=true;paused=!MP||PRACTICE;
 $('pzn').textContent=paused?'':'ONLINE: THE GAME KEEPS RUNNING';
 pz.querySelector('[data-z="s"]').style.display=MP?'none':'';
 pz.querySelector('[data-z="m"]').textContent='SOUND: '+(mute?'OFF':'ON');pz.style.display='flex';gp(false)}
function resumeGame(){if(!pzOpen)return;pzOpen=false;paused=false;pz.style.display='none';unlock();last=performance.now();acc=0}
pz.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const z=b.dataset.z;
 if(z=='r')resumeGame();
 else if(z=='s'){resumeGame();if(daily)startDaily();else start(lvl)}
 else if(z=='m'){mute^=1;b.textContent='SOUND: '+(mute?'OFF':'ON')}
 else if(z=='q'){resumeGame();menu()}});
pb.addEventListener('click',()=>{unlock();pzOpen?resumeGame():pauseGame()});
addEventListener('keydown',e=>{
 if(e.code=='Escape'||e.code=='KeyP'){if(pzOpen)resumeGame();else pauseGame();e.preventDefault()}
 else if(scene=='play'&&!pzOpen&&MAPPED.includes(e.code))gp(true)});
addEventListener('pointerdown',()=>{if(scene=='play'&&!pzOpen)gp(true)});
addEventListener('blur',()=>{if(!MP||PRACTICE)pauseGame()});
addEventListener('message',e=>{if(e.source!==parent)return;const m=e.data||{};
 if(m.t=='adstate'){if(m.on){adMute=mute;mute=1;if(!MP||PRACTICE)pauseGame()}else mute=adMute}});
setInterval(()=>{pb.style.display=scene=='play'?'block':'none';
 if(gpOn&&(scene!='play'||paused))gp(false);
 if(pzOpen&&scene!='play'){pzOpen=false;paused=false;pz.style.display='none'}},200);

/* ---- levels menu: 6 worlds of 8, daily challenge, practice ---- */
const _menu=menu;
menu=function(){
 if(MP)return _menu();
 scene='menu';mon=null;daily=false;gp(false);if(rm){rm.leave().catch(()=>{});rm=null;others=[]}
 const a=world*8,btns=[];
 for(let i=a;i<Math.min(a+8,LV.length);i++){const st=starsOf(i);btns.push('<button data-i="'+i+'">'+(i+1)+'<br>'+'\\u2605'.repeat(st)+'\\u2606'.repeat(3-st)+'</button>')}
 let dc={};try{dc=JSON.parse(ls.g('pp-dchal')||'{}')}catch(e){}
 const dDone=dc.day===dayNo();
 show('<h1>PIXEL PARKOUR'+(PRACTICE?' - PRACTICE':'')+'</h1><div>GEMS '+(sv.w|0)+'</div>'+
  (PRACTICE?'':'<button data-d="1" data-p="1">DAILY CHALLENGE'+(dDone?' (DONE)':' (+30 GEMS)')+'</button>')+
  '<div><button data-w="-1">&lt;</button> WORLD '+(world+1)+'/'+NW+': '+WN[world]+' <button data-w="1">&gt;</button></div>'+
  '<div id="lv">'+btns.join('')+'</div>'+
  '<div><button data-a="1">AVATAR</button> <button data-s="1">SHOP</button> <button data-pr="1">PRACTICE: '+(PRACTICE?'ON':'OFF')+'</button>'+(EMBED?' <button data-x="1">LOBBY</button>':'')+'</div>')};
ov.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset;
 if(d.w||d.d||d.pr||d.x){e.stopPropagation();unlock();
  if(d.w){world=(world+(+d.w)+NW)%NW;menu()}
  else if(d.d)startDaily();
  else if(d.pr)location.search=PRACTICE?'':'?practice=1';
  else if(d.x)parent.postMessage({t:'exit'},'*')}
 else if(d.i!==undefined&&scene=='clear'&&!MP&&EMBED)parent.postMessage({t:'ad'},'*')},true);

/* ---- daily challenge: same level for everybody, new every day ---- */
function startDaily(){const d=dayNo();daily=true;lvl=-1;
 L=build(0,{seed:7919*d+13,dd:4+(d%7)*1.6,PR:d%7,TH:(d*5)%9});pal=LV[d%32];
 spawn={x:20,y:116};deaths=0;gems=0;T=0;t=0;parts=[];caughtSent=false;mon=null;respawn();
 scene='play';ov.style.display='none';toast('DAILY CHALLENGE: SAME LEVEL FOR EVERYONE TODAY',2600);beep(520,.1)}
const _start=start;start=function(i){daily=false;_start(i)};

/* ---- finishing a level: stars, daily bonus, practice ---- */
const _clear=clear;
clear=function(){
 if(PRACTICE){toast('GOAL! BACK TO THE START',1600);spawn={x:20,y:116};for(const c of L.C)c.a=0;T=0;respawn();return}
 if(daily){scene='clear';const day=dayNo();let dc={};try{dc=JSON.parse(ls.g('pp-dchal')||'{}')}catch(e){}
  const first=dc.day!==day,sec=T/60;sv.w+=gems+3+(first?30:0);save();
  const bt=(first||!dc.best||sec<dc.best)?+sec.toFixed(1):dc.best;ls.s('pp-dchal',JSON.stringify({day:day,best:bt}));
  beep(880,.2);beep(1175,.3);
  show('<h1>DAILY COMPLETE!</h1><div>'+sec.toFixed(1)+'s &middot; '+deaths+' DEATHS &middot; '+gems+'/'+L.Gm.length+' GEMS<br>'+(first?'+30 BONUS GEMS! COME BACK TOMORROW FOR A NEW ONE':'BONUS ALREADY CLAIMED TODAY')+'<br>BEST TODAY '+bt+'s</div><button data-d="1" data-p="1">TRY AGAIN</button><button data-m="1">MENU</button>');return}
 _clear();
 if(!MP&&lvl>=0&&scene=='clear'){const sec=T/60,par=parOf(),st=sec<=par?3:sec<=par*1.4?2:1;
  sv.stars=sv.stars||{};if((sv.stars[lvl]|0)<st)sv.stars[lvl]=st;save();
  const d=ov.querySelector('div');if(d)d.insertAdjacentHTML('beforeend','<br>'+'\\u2605'.repeat(st)+'\\u2606'.repeat(3-st)+' PAR '+par+'s')}};

/* ---- shop: placeholder ad button (works only once Poki ads are switched on in the lobby) ---- */
const _shop=shop;
shop=function(m){_shop(m);ov.insertAdjacentHTML('beforeend','<button disabled>WATCH AN AD FOR GEMS: COMING SOON</button>')};

/* ---- practice mode ---- */
let god=false;
if(PRACTICE){
 const _die=die;die=function(w){if(god&&w!='R'&&w!='fall')return;const r=_die(w);deaths=0;return r};
 const _drawO=drawO;drawO=function(){const all=others;others=all.filter(q=>q.presence.lv==null||q.presence.lv<0||q.presence.lv===lvl);try{_drawO()}finally{others=all}};
 const _jr=joinRoom;joinRoom=async function(i){await _jr(i);if(rm&&!rm.__lv){rm.__lv=1;const pp=rm.presence.bind(rm);rm.presence=o=>pp(Object.assign({},o,{lv:lvl}))}};
 addEventListener('keydown',e=>{if(scene!='play'||pzOpen)return;
  if(e.code=='KeyC'&&p.on){spawn={x:p.x+3,y:p.y+8};toast('CHECKPOINT SET HERE',900)}
  if(e.code=='KeyX'){spawn={x:20,y:116};toast('BACK TO THE START',900);respawn()}
  if(e.code=='KeyG'){god=!god;toast(god?'GOD MODE ON':'GOD MODE OFF',900)}
  if(e.code=='BracketRight'||e.code=='BracketLeft'){start(Math.max(0,Math.min(LV.length-1,lvl+(e.code=='BracketRight'?1:-1))))}});
 setTimeout(()=>{if(scene=='play')toast('PRACTICE: C CHECKPOINT  X START  G GOD  [ ] LEVEL',4500)},3500);
}
if(!MP&&PQ.get('daily')=='1')setTimeout(startDaily,0);
`;

const edits = [
  // 16 more levels (33-48)
  ["{n:'PIXEL HELL',s:['#1a0000','#ff2a00'],t:'#ffe94a',b:'#2a0000',h:'#ffffff',m:'#7a0a00'}];",
   "{n:'PIXEL HELL',s:['#1a0000','#ff2a00'],t:'#ffe94a',b:'#2a0000',h:'#ffffff',m:'#7a0a00'}" + NEWLV],
  // the level generator can be told a seed/difficulty (used by the daily challenge)
  ["function build(i){", "function build(i,o){o=o||{};"],
  ["const r=rng(913+i*131),dd=i*.5,PR=i%7,TH=i%9,",
   "const r=rng(o.seed||913+i*131),dd=o.dd!=null?o.dd:i*.5,PR=o.PR!=null?o.PR:i%7,TH=o.TH!=null?o.TH:i%9,"],
  // pause freezes the game
  ["if(scene=='play')step();", "if(scene=='play'&&!paused)step();"],
  // game bar shows DAILY on the daily challenge
  ["LV ${lvl+1}/${LV.length}", "${daily?'DAILY':'LV '+(lvl+1)+'/'+LV.length}"],
  // all the new features
  ["const MAPPED=[...FW,...BK,...JP];", BLOCK + "const MAPPED=[...FW,...BK,...JP];"]
];
for (const [from, to] of edits) {
  const c = s.split(from).length - 1;
  if (c !== 1) { console.log("! Expected 1 match but found " + c + " for: " + from.slice(0, 70) + "\n  Nothing was changed. Paste this to Claude."); process.exit(1); }
  s = s.replace(from, () => to);
}
const re = /<script>([\s\S]*?)<\/script>/g; let m;
while ((m = re.exec(s))) { try { new vm.Script(m[1]); } catch (e) { console.log("! Patched code would not compile: " + e.message + "\n  Nothing was changed. Paste this to Claude."); process.exit(1); } }
if (!fs.existsSync(file + ".bak6")) fs.copyFileSync(file, file + ".bak6");
fs.writeFileSync(file, s);
console.log("Done. Hard refresh (Ctrl+Shift+R). The game now has 48 levels, a pause button, daily challenge and practice mode.");
