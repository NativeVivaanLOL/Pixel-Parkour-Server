// Pixel Parkour - ad + Poki hooks (lobby page).
// Does NOTHING until the Poki SDK is on the page. Rewarded ads stay OFF until you flip the switch below.
window.PPAds = (function () {
  // Set REWARDED_ENABLED to true ONLY after the Poki SDK <script> is added to index.html (see POKI-CHECKLIST.md).
  const CONFIG = { REWARDED_ENABLED: true }; // rewarded ads enabled
  const AD_GEMS = 25;
  const sdk = () => window.PokiSDK;
  let playing = false;
  let busy = false;

  function toGame(msg) {
    try {
      const f = document.getElementById("gameFrame");
      if (f && f.contentWindow) f.contentWindow.postMessage(msg, location.origin);
    } catch (e) {}
  }

  // Poki wants exactly one start per stop, fired when the player is actually playing
  function gameplay(on) {
    on = !!on;
    if (on === playing) return;
    playing = on;
    try { const s = sdk(); if (s) (on ? s.gameplayStart() : s.gameplayStop()); } catch (e) {}
  }

  function rewardedAvailable() {
    return CONFIG.REWARDED_ENABLED && !!sdk() && typeof sdk().rewardedBreak === "function";
  }

  // A video ad at a natural break (Poki decides whether one is actually shown)
  async function commercialBreak() {
    const s = sdk();
    if (!s || busy) return;
    busy = true;
    gameplay(false);
    toGame({ t: "adstate", on: true });
    try { await s.commercialBreak(() => toGame({ t: "adstate", on: true })); } catch (e) {}
    toGame({ t: "adstate", on: false });
    busy = false;
  }

  // Returns true only if the player really watched the ad (then give the reward)
  async function rewardedBreak() {
    const s = sdk();
    if (!rewardedAvailable() || busy) return false;
    busy = true;
    gameplay(false);
    toGame({ t: "adstate", on: true });
    let ok = false;
    try { ok = (await s.rewardedBreak(() => toGame({ t: "adstate", on: true }))) === true; } catch (e) {}
    toGame({ t: "adstate", on: false });
    busy = false;
    return ok;
  }

  // The in-game shop asks for a rewarded ad. Pay +25 gems only when a real Poki ad completes.
  async function rewardGame() {
    const f = document.getElementById("gameFrame");
    let ok = false;
    try { ok = await rewardedBreak(); } catch (e) { ok = false; }
    if (f && f.contentWindow) {
      f.contentWindow.postMessage({
        t: "rewardedResult",
        ok: !!ok,
        gems: AD_GEMS,
        reason: ok ? "ok" : (rewardedAvailable() ? "no-fill" : "unavailable")
      }, location.origin);
    }
  }

  // The game window reports when gameplay starts/stops and when a level ends
  window.addEventListener("message", (e) => {
    const f = document.getElementById("gameFrame");
    if (!f || e.source !== f.contentWindow) return;
    const m = e.data || {};
    if (m.t === "gp") gameplay(!!m.on);
    if (m.t === "rewarded") rewardGame();
    if (m.t === "exit") gameplay(false);
  });

  // Outside poki.com (local dev / Codespaces) real ad networks usually do not fill.
  // Poki's debug mode serves the SDK's own Poki test ad, so the exact same
  // rewardedBreak() -> reward flow can be tested before shipping.
  const DEV_HOST = !/(^|\.)poki\.com$/i.test(location.hostname);
  try {
    const s = sdk();
    if (s && DEV_HOST && typeof s.setDebug === "function") s.setDebug(true);
  } catch (e) {}

  // If the SDK is there, start it
  try {
    const s = sdk();
    if (s && typeof s.init === "function") {
      Promise.resolve(s.init()).then(() => { try { s.gameLoadingFinished(); } catch (e) {} }).catch(() => {});
    }
  } catch (e) {}

  return { CONFIG, rewardedAvailable, commercialBreak, rewardedBreak, gameplay };
})();
