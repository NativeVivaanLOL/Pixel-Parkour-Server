// Pixel Parkour - enable "watch an ad for gems" and pay +25 gems per completed rewarded ad.
//
// Usage, from the project folder that contains public/parkour.html and public/ads.js:
//   node patch-ad-reward.js
// Optional: node patch-ad-reward.js path/to/project
//
// What it does:
//   1. parkour.html  - replaces the disabled "COMING SOON" button with a real
//                      "WATCH A VIDEO AD: +25 GEMS" button. Gems are credited only
//                      when the lobby reports a completed ad.
//   2. ads.js        - turns REWARDED_ENABLED on, runs Poki's rewardedBreak(), and
//                      replies to the game with success/failure.
//                      On Codespaces/localhost it shows a clearly-labelled simulated
//                      ad so the reward can be tested without Poki.
//   3. index.html    - adds the Poki SDK <script> (skipped if already there).
//
// Backups: *.bak-adreward (written once, never overwritten)
// Safe: every replacement is validated and all edited scripts parse before anything
// is written.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = process.argv[2] || ".";
const pub = fs.existsSync(path.join(root, "public")) ? path.join(root, "public") : root;
const parkourFile = path.join(pub, "parkour.html");
const adsFile = path.join(pub, "ads.js");
const indexFile = path.join(pub, "index.html");
const AD_GEMS = 25;

function fail(msg) { console.log("! " + msg); process.exit(1); }
function read(f) { if (!fs.existsSync(f)) fail("Missing " + f); return fs.readFileSync(f, "utf8"); }

function one(s, from, to, label) {
  let count = s.split(from).length - 1;
  if (count === 0 && from.includes("\n")) {
    from = from.replace(/\n/g, "\r\n");
    to = to.replace(/\n/g, "\r\n");
    count = s.split(from).length - 1;
  }
  if (count !== 1) fail("Expected 1 match, found " + count + " for: " + label + "\n  Nothing was changed.");
  return s.replace(from, () => to);
}

// ---------- 1. parkour.html: real rewarded-ad button in the in-game shop ----------
const OLD_SHOP = `/* ---- shop: placeholder ad button (works only once Poki ads are switched on in the lobby) ---- */
const _shop=shop;
shop=function(m){_shop(m);ov.insertAdjacentHTML('beforeend','<button disabled>WATCH AN AD FOR GEMS: COMING SOON</button>')};`;

const NEW_SHOP = `/* ---- shop: rewarded video ads (+${AD_GEMS} gems per completed ad) ---- */
const AD_GEMS=${AD_GEMS};
const _shop=shop;
let adBusy=false,adTimer=0;
function adResult(ok,why){
  adBusy=false;clearTimeout(adTimer);
  if(ok){sv.w=(sv.w|0)+AD_GEMS;save();beep(1320,.12);shop('THANKS FOR WATCHING! +'+AD_GEMS+' GEMS')}
  else shop(why==='unavailable'?'ADS ARE NOT AVAILABLE RIGHT NOW':'NO AD WAS SHOWN, SO NO GEMS THIS TIME');
}
function adMsg(e){
  if(e.source!==parent)return;
  const d=e.data||{};
  if(d.t!=='rewardedResult')return;
  removeEventListener('message',adMsg);
  adResult(!!d.ok,d.reason);
}
function askAdGems(){
  if(adBusy)return;
  if(parent===window){try{toast('OPEN THE GAME FROM THE LOBBY TO WATCH ADS',2200)}catch(e){}return}
  adBusy=true;shop();
  addEventListener('message',adMsg);
  adTimer=setTimeout(function(){removeEventListener('message',adMsg);adResult(false,'timeout')},120000);
  try{parent.postMessage({t:'rewarded'},'*')}catch(e){removeEventListener('message',adMsg);adResult(false)}
}
shop=function(m){
  _shop(m);
  const b=document.createElement('button');
  b.id='adGemBtn';
  b.textContent=adBusy?'LOADING AD...':'WATCH A VIDEO AD: +'+AD_GEMS+' GEMS';
  b.disabled=adBusy;
  b.onclick=askAdGems;
  ov.appendChild(b);
};`;

let parkour = read(parkourFile);
if (parkour.includes("askAdGems")) {
  console.log("- parkour.html already patched");
} else {
  parkour = one(parkour, OLD_SHOP, NEW_SHOP, "shop ad placeholder");
  console.log("+ parkour.html: button pays +" + AD_GEMS + " gems");
}

// ---------- 2. ads.js: rewarded ads on + reply to the game ----------
let ads = read(adsFile);
if (ads.includes("rewardedResult")) {
  console.log("- ads.js already patched");
} else {
  ads = one(ads,
    "const CONFIG = { REWARDED_ENABLED: false };",
    "const CONFIG = { REWARDED_ENABLED: true }; // rewarded ads enabled\n  const AD_GEMS = " + AD_GEMS + ";",
    "REWARDED_ENABLED");

  const REWARD_BLOCK = `  // Dev hosts: Poki cannot serve ads here, so show a labelled simulation.
  // On poki.com (and any other host) this is off and only real rewarded ads pay.
  const DEV_SIM = /(^|\\.)app\\.github\\.dev$|(^|\\.)githubpreview\\.dev$|^localhost$|^127\\.0\\.0\\.1$/.test(location.hostname);
  let simOpen = false;
  function simRewardedAd() {
    return new Promise(function (resolve) {
      if (simOpen) { resolve(false); return; }
      simOpen = true;
      const old = document.getElementById("ppDevAd");
      if (old) old.remove();
      const box = document.createElement("div");
      box.id = "ppDevAd";
      box.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;" +
        "background:rgba(6,4,16,.94);padding:20px;text-align:center;color:#fff;font-family:ui-monospace,monospace";
      box.innerHTML =
        '<div style="max-width:440px;border:4px solid #ffd23f;background:#1a1630;padding:24px;box-shadow:8px 8px 0 #000">' +
        '<div style="color:#38e1ff;font-size:11px;letter-spacing:2px;margin-bottom:14px">DEV AD SIMULATION (NOT A REAL AD)</div>' +
        '<div style="color:#ffd23f;font-size:20px;margin-bottom:14px">REWARDED VIDEO</div>' +
        '<div style="font-size:13px;line-height:1.6;margin-bottom:20px">On Poki a real ad plays here. ' +
        'Claim it to test the +${AD_GEMS} gem reward.</div>' +
        '<button id="ppDevAdClaim" style="font:inherit;font-size:12px;padding:12px 16px;margin:4px;border:0;' +
        'background:#38e1ff;color:#06121a;cursor:pointer">WATCH TO CLAIM</button>' +
        '<button id="ppDevAdSkip" style="font:inherit;font-size:12px;padding:12px 16px;margin:4px;border:0;' +
        'background:#3a3355;color:#fff;cursor:pointer">SKIP</button>' +
        '</div>';
      document.body.appendChild(box);
      function done(ok) { simOpen = false; box.remove(); resolve(!!ok); }
      box.querySelector("#ppDevAdClaim").onclick = function () { done(true); };
      box.querySelector("#ppDevAdSkip").onclick = function () { done(false); };
    });
  }

  // The in-game shop asks for a rewarded ad; reply so it can pay out gems
  async function rewardGame() {
    const f = document.getElementById("gameFrame");
    const realAvailable = rewardedAvailable();
    let ok = false;
    if (DEV_SIM) {
      const was = playing;
      gameplay(false);
      ok = await simRewardedAd();
      gameplay(was);
    } else if (realAvailable) {
      try { ok = await rewardedBreak(); } catch (e) { ok = false; }
    }
    if (f && f.contentWindow) {
      f.contentWindow.postMessage({
        t: "rewardedResult",
        ok: !!ok,
        gems: AD_GEMS,
        reason: ok ? "ok" : ((DEV_SIM || realAvailable) ? "no-fill" : "unavailable")
      }, location.origin);
    }
  }
    `;

  ads = one(ads,
    `    if (m.t === "ad") commercialBreak();`,
    `    if (m.t === "ad") commercialBreak();\n    if (m.t === "rewarded") rewardGame();`,
    "message handler");

  ads = one(ads,
    `  // The game window reports when gameplay starts/stops and when a level ends`,
    REWARD_BLOCK + `\n\n  // The game window reports when gameplay starts/stops and when a level ends`,
    "rewardGame block");

  console.log("+ ads.js: rewarded ads on (+" + AD_GEMS + " gems, dev simulation on Codespaces/localhost)");
}

// ---------- 3. index.html: load the Poki SDK (needed for real ads) ----------
let index = read(indexFile);
if (/poki-sdk/i.test(index)) {
  console.log("- index.html already loads the Poki SDK");
} else {
  index = one(index,
    "</head>",
    '  <script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>\n</head>',
    "index.html </head>");
  console.log("+ index.html: Poki SDK script added");
}

// ---------- 4. validate before writing ----------
try {
  new vm.Script(ads, { filename: adsFile });
  const re = /<script>([\s\S]*?)<\/script>/g;
  let m, n = 0;
  while ((m = re.exec(parkour))) {
    n++;
    new vm.Script(m[1], { filename: parkourFile + " (inline #" + n + ")" });
  }
} catch (e) {
  fail("Patched files do not compile: " + e.message + "\n  Nothing was changed.");
}

// ---------- 5. write (backups once) ----------
for (const [f, s] of [[parkourFile, parkour], [adsFile, ads], [indexFile, index]]) {
  const bak = f + ".bak-adreward";
  if (!fs.existsSync(bak)) fs.copyFileSync(f, bak);
  fs.writeFileSync(f, s);
}

console.log("");
console.log("Done. Next:");
console.log("1) Restart the dev server if it does not auto-reload, then hard-refresh the lobby (Ctrl+Shift+R).");
console.log("2) Open the game, SHOP -> WATCH A VIDEO AD.");
console.log("   - On the Codespace/localhost URL you get a labelled simulated ad: WATCH TO CLAIM -> +" + AD_GEMS + " gems.");
console.log("   - On Poki the real rewarded video plays; gems are paid only when it completes.");
console.log("3) Revert any time with the .bak-adreward files.");