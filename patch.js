// Run once from your project folder:  node patch.js
// It edits public/parkour.html, public/index.html and package.json (backups: *.bak)
const fs = require("fs");
const vm = require("vm");
let problems = 0;
const bad = m => { console.log("! " + m); problems++; };

// Step 0: make sure the NEW files are really in place
function need(file, marker, what) {
  if (!fs.existsSync(file)) return bad("MISSING " + file + " (" + what + ")");
  if (marker && !fs.readFileSync(file, "utf8").includes(marker)) bad(file + " is still the OLD version (" + what + ")");
}
need("server.js", "checkText", "paste the new server.js over the old one");
need("filter.js", "cleanName", "filter.js must be in the project root, next to server.js");
need("public/modes.js", "coop", "replace public/modes.js with the new one");
need("public/avatars.js", "MAX_SAVED", "replace public/avatars.js with the new one");

// Every inline <script> must still compile after patching, or nothing is written
function compiles(html) {
  const re = /<script>([\s\S]*?)<\/script>/g;
  let m, n = 0;
  while ((m = re.exec(html))) {
    n++;
    try { new vm.Script(m[1]); } catch (e) { return "script #" + n + ": " + e.message; }
  }
  return null;
}

function patch(file, edits, doneMarker) {
  if (!fs.existsSync(file)) return bad("Missing file: " + file);
  let s = fs.readFileSync(file, "utf8");
  if (doneMarker && s.includes(doneMarker)) { console.log("Already patched: " + file + " (skipped)"); return; }
  let failed = 0;
  for (const [from, to] of edits) {
    const count = s.split(from).length - 1;
    if (count !== 1) { bad(file + ": expected 1 match but found " + count + " for: " + from.slice(0, 70)); failed++; continue; }
    s = s.replace(from, () => to);
  }
  if (failed) return bad(file + " NOT changed (" + failed + " edit(s) did not match)");
  const err = compiles(s);
  if (err) return bad(file + " NOT changed: patched code would not compile (" + err + ")");
  if (!fs.existsSync(file + ".bak")) fs.copyFileSync(file, file + ".bak");
  fs.writeFileSync(file, s);
  console.log("Patched " + file);
}

// ---------- 10 new HARD levels (23-32) ----------
const HARD = `,
{n:'NEEDLE LEAP',s:['#1a0a2e','#4a1d7a'],t:'#ff6bd6',b:'#2b1050',h:'#ffffff',m:'#35106b'},
{n:'SAW MILL',s:['#2b1a0a','#8a5a2a'],t:'#ffcf6b',b:'#4a2a10',h:'#ff3d3d',m:'#5c3a18'},
{n:'LASER MAZE',s:['#000a1a','#003a5c'],t:'#00ffd5',b:'#05223a',h:'#ff2e63',m:'#08304f'},
{n:'CRUMBLE CANYON',s:['#ff9a5a','#ffe0a0'],t:'#d9a05b',b:'#8c4a22',h:'#2b1a5c',m:'#c8703a'},
{n:'GLASS BRIDGE',s:['#8fe0ff','#f0fbff'],t:'#bff4ff',b:'#4a9ac4',h:'#ff3d6e',m:'#7ac4e8'},
{n:'CHOMP ALLEY',s:['#1a0033','#5b1480'],t:'#b66bff',b:'#2a0a4a',h:'#ffd23f',m:'#3a0a66'},
{n:'THE GAUNTLET',s:['#2a0000','#6a0a0a'],t:'#ff7a3d',b:'#3a0c0c',h:'#ffffff',m:'#5a1010'},
{n:'VERTIGO',s:['#0a0a2a','#2a4a9a'],t:'#9ad8ff',b:'#141a5c',h:'#ff6bd6',m:'#1c2a7a'},
{n:'NO MERCY',s:['#000000','#2b0a2b'],t:'#ff3df2',b:'#1a0a1a',h:'#00ff66',m:'#2b0a3a'},
{n:'PIXEL HELL',s:['#1a0000','#ff2a00'],t:'#ffe94a',b:'#2a0000',h:'#ffffff',m:'#7a0a00'}];`;

// ---------- coop gates and pads ----------
const COOP = `
const MODE=MP?(new URLSearchParams(location.search).get('mode')||''):'';let plId=0;
function addGates(){const P=L.P.slice(),pc=['#ff3df2','#38e1ff','#ffd23f','#3dff7a','#ff8a3d'],ok=q=>!q.k&&q.w>=22;L.Pl=[];let n=0,last=-9;
 for(let b=4;b<P.length-2&&n<10;b++){if(!ok(P[b])||b-last<4)continue;
  let a=b-1;while(a>=b-3&&!ok(P[a]))a--;let c=b+1;while(c<=b+3&&c<P.length-1&&!ok(P[c]))c++;
  if(a<b-3||c>b+3||c>=P.length-1)continue;
  const A=P[a],B=P[b],C=P[c];n++;last=b;
  const gt=mk(B.x+B.w/2-2,B.y-56,4,4);gt.h=56;gt.gid=n;gt.col=pc[n%5];gt.far=C.x+C.w/2;L.P.push(gt);
  L.Pl.push({x:A.x+A.w/2-6,y:A.y,w:12,id:n,col:gt.col},{x:C.x+C.w/2-6,y:C.y,w:12,id:n,col:gt.col})}}`;

const GATE_STEP = `if(L.Pl){plId=0;if(!dead)for(const k of L.Pl)if(p.on&&p.x+3>k.x&&p.x+3<k.x+k.w&&Math.abs(p.y+8-k.y)<3)plId=k.id;
 for(const q of L.P)if(q.gid)q.on=!(plId==q.gid||others.some(o=>o.presence&&o.presence.pl==q.gid)||(others.length>0&&others.every(o=>o.presence&&o.presence.x>q.far+40)))}
 `;

const GATE_DRAW = `if(L.Pl){for(const q of L.P)if(q.gid&&q.on){R(q.x,q.y,q.w,q.h,q.col);R(q.x+1,q.y,1,q.h,'#fff6')}
  for(const k of L.Pl){const on=plId==k.id||others.some(o=>o.presence&&o.presence.pl==k.id);R(k.x,k.y-(on?1:3),k.w,on?1:3,on?'#fff':k.col)}}
 `;

patch("public/parkour.html", [
  // harder levels
  ["{n:'THE VOID',s:['#000000','#1a0033'],t:'#b9ff3d',b:'#2b2b2b',h:'#ff3d3d',m:'#2a0a4a'}];",
   "{n:'THE VOID',s:['#000000','#1a0033'],t:'#b9ff3d',b:'#2b2b2b',h:'#ff3d3d',m:'#2a0a4a'}" + HARD],
  [",P=[],S=[],Sw=[],C=[],Gm=[],Ls=[];", ",hd=Math.max(0,i-21),P=[],S=[],Sw=[],C=[],Gm=[],Ls=[];"],
  ["let gap=Math.min(40,(10+r()*(8+d*4))|0);w=fin?90:22+((r()*Math.max(8,36-d*3))|0);",
   "let gap=Math.min(40+Math.min(hd*.6|0,6),(10+r()*(8+d*4))|0);w=fin?90:(22-Math.min(hd,8))+((r()*Math.max(8,36-d*3))|0);"],
  // monster fixes
  ["function die(w='x'){if(dead||scene!='play')return;",
   "function die(w='x'){if(dead||scene!='play'||(ROLE=='monster'&&w!='fall'))return;"],
  ["mon=i>=9?{k:i-9,x:0,y:0}:null;", "mon=(i>=9&&!MP)?{k:i-9,x:0,y:0}:null;"],
  ["toast((i+1)+'/'+LV.length+'  '+LV[i].n+(i>=9?'  +CHOMPY':''),1600);beep(520,.1)}",
   "toast((i+1)+'/'+LV.length+'  '+LV[i].n+(i>=9&&!MP?'  +CHOMPY':'')+(ROLE=='monster'?'  YOU ARE THE MONSTER! CATCH THEM ALL':ROLE=='runner'?'  RUN! A MONSTER IS HUNTING YOU':MODE=='coop'?'  COOP: STAND ON PADS TO OPEN GATES':''),2800);beep(520,.1);if(MODE=='coop')addGates()}"],
  ["const ROLE=MP?(new URLSearchParams(location.search).get('role')||''):'';",
   "const ROLE=MP?(new URLSearchParams(location.search).get('role')||''):'';" + COOP],
  ["if(scene=='play')step();else t++}",
   "if(scene=='play')step();else{t++;if(scene=='caught'&&rm&&!(t%6))rm.presence({x:+p.x.toFixed(1),y:+p.y.toFixed(1),f:p.f,on:0,m:0,av:sv.av|0,dd:1,pl:0}).catch(()=>{})}}"],
  ["if(m.t=='roundEnd'&&(scene=='play'||scene=='caught')){", "if(m.t=='roundEnd'&&(scene=='play'||scene=='caught'||scene=='clear')){"],
  // coop pads and gates
  ["av:ROLE=='monster'?8:sv.av|0,dd:dead?1:0}", "av:ROLE=='monster'?8:sv.av|0,dd:dead?1:0,pl:plId}"],
  ["if(dead){if(--dead<=0)respawn();return}", GATE_STEP + "if(dead){if(--dead<=0)respawn();return}"],
  ["drawO();drawMon();for(const a of parts)R(a.x,a.y,2,2,a.c);", GATE_DRAW + "drawO();drawMon();for(const a of parts)R(a.x,a.y,2,2,a.c);"]
], "NEEDLE LEAP");

patch("public/index.html", [
  ['maxlength="14"', 'maxlength="15"'],
  ['<script src="/avatars.js"></script>\\', '<script src="/avatars.js"></script>']
], 'maxlength="15"');

// package.json: add a start script
try {
  const pj = JSON.parse(fs.readFileSync("package.json", "utf8"));
  pj.main = "server.js";
  pj.scripts = Object.assign({}, pj.scripts, { start: "node server.js" });
  if (!fs.existsSync("package.json.bak")) fs.copyFileSync("package.json", "package.json.bak");
  fs.writeFileSync("package.json", JSON.stringify(pj, null, 2) + "\n");
  console.log("Patched package.json");
} catch (e) { console.log("! package.json: " + e.message); problems++; }

// ---------- final checklist ----------
const has = (f, t) => fs.existsSync(f) && fs.readFileSync(f, "utf8").includes(t);
const checks = [
  ["Server uses the chat/name filter", has("server.js", "checkText") && has("filter.js", "cleanName")],
  ["Name limit is 15 in the page", has("public/index.html", 'maxlength="15"')],
  ["Hard levels 23-32 are in", has("public/parkour.html", "PIXEL HELL")],
  ["Coop gates are in", has("public/parkour.html", "addGates") && has("server.js", "checkCoop") && has("public/modes.js", "coop")],
  ["Monster fixes are in", has("public/parkour.html", "ROLE=='monster'&&w!='fall'")],
  ["Multiple saved avatars are in", has("public/avatars.js", "MAX_SAVED")],
  ["npm start works", has("package.json", '"start"')]
];
console.log("\nCHECKLIST");
for (const [name, ok] of checks) { console.log((ok ? "  [OK]   " : "  [FAIL] ") + name); if (!ok) problems++; }
console.log(problems
  ? "\n" + problems + " problem(s). Paste this whole output to me."
  : "\nEverything is in place. NOW: stop the server (Ctrl+C), run npm start, then hard refresh the page (Ctrl+Shift+R).");
