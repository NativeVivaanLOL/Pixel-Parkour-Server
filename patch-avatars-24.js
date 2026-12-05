const fs = require("fs");

function patch(file, pairs) {
  let s = fs.readFileSync(file, "utf8");
  for (const [a, b, label, all] of pairs) {
    if (s.includes(b)) {
      console.log("already: " + label);
      continue;
    }
    const n = s.split(a).length - 1;
    if (n === 0 || (!all && n !== 1)) {
      throw new Error(file + " / " + label + ": expected " + (all ? "1+" : "1") + " match, found " + n);
    }
    s = s.split(a).join(b);
  }
  fs.writeFileSync(file, s);
  console.log("patched " + file);
}

const OLD_AV = `const AV=[
{n:'RUNNER',sk:'#ffd9b3',hr:'#4a2c1a',t:'#2f6bff',t2:'#1f4fcc',lg:'#2b2b55',sh:'#ff4d6d',sc:'#ffd23f',hb:'#ffd23f',st:0},
{n:'LUNA',sk:'#ffd9b3',hr:'#1a1a2e',t:'#ff5fa2',t2:'#d63384',lg:'#3a2a5a',sh:'#fff',st:1,dr:1,bw:'#ffd23f'},
{n:'MAYA',sk:'#c68642',hr:'#1a0f0a',t:'#a855f7',t2:'#7e22ce',lg:'#2b1a4a',sh:'#ffd23f',st:2,dr:1,bw:'#ff5fa2'},
{n:'ZOE',sk:'#ffe0c2',hr:'#ffd23f',t:'#3dd68c',t2:'#1a9a62',lg:'#1f3b3a',sh:'#fff',st:3},
{n:'KAI',sk:'#8d5524',hr:'#111111',t:'#ff3d3d',t2:'#b01e1e',lg:'#222222',sh:'#fff',sc:'#ffffff',st:4},
{n:'ARI',sk:'#f1c27d',hr:'#d2691e',t:'#17c3b2',t2:'#0f8f82',lg:'#264653',sh:'#ffd23f',st:5,dr:1},
{n:'NINJA',sk:'#ffd9b3',hr:'#111111',t:'#222222',t2:'#000000',lg:'#111111',sh:'#ff3d3d',sc:'#ff3d3d',hb:'#ff3d3d',st:6},
{n:'ROBOT',sk:'#b8c4d0',hr:'#6b7a8a',t:'#8896a6',t2:'#5b6a7a',lg:'#44505c',sh:'#ffd23f',st:7,ey:'#ff3d3d'},
{n:'MONSTER',sk:'#8a2be2',hr:'#5b1480',t:'#5b1480',t2:'#3a0a5a',lg:'#3a0a5a',sh:'#ff3d3d',st:4,ey:'#ff3d3d'}];`;

const NEW_AV = `const AV=[
{n:'RUNNER',sk:'#ffd9b3',hr:'#4a2c1a',t:'#2f6bff',t2:'#1f4fcc',lg:'#2b2b55',sh:'#ff4d6d',sc:'#ffd23f',hb:'#ffd23f',st:0},
{n:'LUNA',sk:'#ffd9b3',hr:'#1a1a2e',t:'#ff5fa2',t2:'#d63384',lg:'#3a2a5a',sh:'#fff',st:1,dr:1,bw:'#ffd23f'},
{n:'MAYA',sk:'#c68642',hr:'#1a0f0a',t:'#a855f7',t2:'#7e22ce',lg:'#2b1a4a',sh:'#ffd23f',st:2,dr:1,bw:'#ff5fa2'},
{n:'ZOE',sk:'#ffe0c2',hr:'#ffd23f',t:'#3dd68c',t2:'#1a9a62',lg:'#1f3b3a',sh:'#fff',st:3},
{n:'KAI',sk:'#8d5524',hr:'#111111',t:'#ff3d3d',t2:'#b01e1e',lg:'#222222',sh:'#fff',sc:'#ffffff',st:4},
{n:'ARI',sk:'#f1c27d',hr:'#d2691e',t:'#17c3b2',t2:'#0f8f82',lg:'#264653',sh:'#ffd23f',st:5,dr:1},
{n:'NINJA',sk:'#ffd9b3',hr:'#111111',t:'#222222',t2:'#000000',lg:'#111111',sh:'#ff3d3d',sc:'#ff3d3d',hb:'#ff3d3d',st:6},
{n:'ROBOT',sk:'#b8c4d0',hr:'#6b7a8a',t:'#8896a6',t2:'#5b6a7a',lg:'#44505c',sh:'#ffd23f',st:7,ey:'#ff3d3d'},
{n:'BLAZE',sk:'#8d5524',hr:'#ff8a3d',t:'#ffd23f',t2:'#c99a00',lg:'#3a2a10',sh:'#111111',st:0},
{n:'COCO',sk:'#c68642',hr:'#6b3e26',t:'#ff8ad8',t2:'#c94fa8',lg:'#3a1a2f',sh:'#fff',st:2,dr:1,bw:'#ffd23f'},
{n:'DASH',sk:'#f1c27d',hr:'#ffd23f',t:'#38e1ff',t2:'#1499b8',lg:'#123a4a',sh:'#fff',st:3},
{n:'ECHO',sk:'#b8c4d0',hr:'#111111',t:'#a855f7',t2:'#7e22ce',lg:'#2b1a4a',sh:'#fff',st:1},
{n:'FROST',sk:'#ffe0c2',hr:'#dff6ff',t:'#38e1ff',t2:'#1391b5',lg:'#1a3a4a',sh:'#fff',st:5,hb:'#ffffff'},
{n:'GHOST',sk:'#d8d8e8',hr:'#e8e8f0',t:'#6b6b8a',t2:'#4a4a66',lg:'#33334a',sh:'#fff',st:0},
{n:'HONEY',sk:'#ffd9b3',hr:'#d2691e',t:'#ffb03d',t2:'#cc7f00',lg:'#3a2a10',sh:'#fff',st:1,dr:1,bw:'#ff5fa2'},
{n:'IVY',sk:'#c68642',hr:'#1a4d2e',t:'#3dd68c',t2:'#1a9a62',lg:'#1f3b3a',sh:'#ffd23f',st:2,dr:1},
{n:'JAX',sk:'#8d5524',hr:'#4a2c1a',t:'#ff3d3d',t2:'#b01e1e',lg:'#222222',sh:'#fff',st:0},
{n:'KIRA',sk:'#ffd9b3',hr:'#1a1a2e',t:'#ffd23f',t2:'#c99a00',lg:'#3a2a10',sh:'#111111',st:3},
{n:'LEO',sk:'#f1c27d',hr:'#d2691e',t:'#2f6bff',t2:'#1f4fcc',lg:'#2b2b55',sh:'#ffd23f',st:5,hb:'#ffd23f'},
{n:'MAX',sk:'#ffe0c2',hr:'#111111',t:'#17c3b2',t2:'#0f8f82',lg:'#264653',sh:'#fff',st:4},
{n:'NOVA',sk:'#ffd9b3',hr:'#a855f7',t:'#ff5fa2',t2:'#d63384',lg:'#3a2a5a',sh:'#fff',st:3,dr:1},
{n:'PIXEL',sk:'#b8c4d0',hr:'#17c3b2',t:'#2f6bff',t2:'#1f4fcc',lg:'#2b2b55',sh:'#fff',st:7,ey:'#ff3d3d'},
{n:'REX',sk:'#8d5524',hr:'#ff3d3d',t:'#222222',t2:'#000000',lg:'#111111',sh:'#ff3d3d',st:1},
{n:'SAGE',sk:'#f1c27d',hr:'#8896a6',t:'#a855f7',t2:'#7e22ce',lg:'#2b1a4a',sh:'#fff',st:2,hb:'#ffffff'},
{n:'MONSTER',sk:'#8a2be2',hr:'#5b1480',t:'#5b1480',t2:'#3a0a5a',lg:'#3a0a5a',sh:'#ff3d3d',st:4,ey:'#ff3d3d'}];
const N_AV=24,MON=24;sv.av=Math.max(0,Math.min(N_AV-1,sv.av|0));`;

patch("public/parkour.html", [
  [OLD_AV, NEW_AV, "24 avatars"],
  ["AV.slice(0,8).map", "AV.slice(0,N_AV).map", "picker slice"],
  ['<div id="sh" style="grid-template-columns:repeat(4,1fr)">', '<div id="sh" style="grid-template-columns:repeat(auto-fit,minmax(64px,1fr))">', "picker grid"],
  ["(o.av!==8&&avMap", "(o.av!==MON&&avMap", "ghost custom check"],
  ["av:ROLE=='monster'?8:sv.av|0", "av:ROLE=='monster'?MON:sv.av|0", "monster presence id"],
  ["if(o.av===8&&!o.dd", "if(o.av===MON&&!o.dd", "monster catch check"],
  ["AV[ROLE=='monster'&&!ghostDraw?8:(sv.av|0)]", "AV[ROLE=='monster'&&!ghostDraw?MON:(sv.av|0)]", "monster draw index"],
  ["const DM={fall:", "const PHONE=matchMedia('(pointer:coarse)').matches;const DM={fall:", "phone flag"],
  ["const dm=w=>{const a=", "const dm=w=>{if(PHONE)return '';const a=", "phone death messages off"],
  ["if(w!='R')deaths++;toast(w=='R'?'RESPAWNING...':dm(w),1300);", "if(w!='R')deaths++;const dmMsg=w=='R'?'RESPAWNING...':dm(w);if(dmMsg)toast(dmMsg,1300);", "death toast gate"],
  ["${nb?'<br>NEW BEST!':''}${deaths==0?'<br>FLAWLESS RUN!':deaths>15?'<br>TRUE GRIT! SO PROUD OF YOU':''}", "${nb?'<br>NEW BEST!':''}${PHONE?'':(deaths==0?'<br>FLAWLESS RUN!':deaths>15?'<br>TRUE GRIT! SO PROUD OF YOU':'')}", "phone praise off"],
  ["  #sh {\n    gap: 6px;\n  }\n", "  #sh {\n    gap: 6px;\n  }\n\n  #ov #sh canvas {\n    width: 34px !important;\n    height: 40px !important;\n  }\n", "phone avatar previews"]
]);

patch("public/server.js", [
  ["a.p >= 0 && a.p <= 7", "a.p >= 0 && a.p <= 23", "24 avatar server range"]
]);

console.log("AVATARS 24 + PHONE MESSAGES OK");
