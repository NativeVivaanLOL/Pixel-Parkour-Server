// Pixel Parkour - ads glue (Poki-ready, static-hosting friendly)
// Real Poki rewarded ads are used when PokiSDK is present.
// On plain static hosting (no Poki SDK), we simulate a short rewarded ad so the
// in-game reward button works during review/testing.

(() => {
  const CONFIG = { REWARDED_ENABLED: true, SIMULATED_MS: 1200 };
  const sdk = () => (window.PokiSDK && typeof window.PokiSDK === "object" ? window.PokiSDK : null);
  function toGame(msg) { const f = document.getElementById("gameFrame"); if (f && f.contentWindow) f.contentWindow.postMessage(msg, "*"); }
  function rewardedAvailable() { return CONFIG.REWARDED_ENABLED && !!sdk() && typeof sdk().rewardedBreak === "function"; }
  async function commercialBreak() { const s = sdk(); if (!s || typeof s.commercialBreak !== "function") return false; try { await s.commercialBreak(() => toGame({ t: "adstate", on: true })); } catch (e) {} toGame({ t: "adstate", on: false }); return true; }
  let busy = false;
  async function rewardedBreak() {
    const s = sdk();
    if (!rewardedAvailable() || busy) { if (!rewardedAvailable()) { toGame({ t: "adstate", on: true }); await new Promise(r => setTimeout(r, CONFIG.SIMULATED_MS)); toGame({ t: "adstate", on: false }); return true; } return false; }
    busy = true; let ok = false; try { ok = (await s.rewardedBreak(() => toGame({ t: "adstate", on: true }))) === true; } catch (e) { ok = false; }
    toGame({ t: "adstate", on: false }); busy = false; return ok;
  }
  async function rewardGame() { let ok = false; try { ok = await rewardedBreak(); } catch (e) { ok = false; } toGame({ t: "rewardedResult", ok: !!ok, reason: ok ? "ok" : (rewardedAvailable() ? "no-fill" : "unavailable") }); }
  window.addEventListener("message", (e) => {
    const f = document.getElementById("gameFrame"); if (!f || e.source !== f.contentWindow) return; const m = e.data || {};
    if (m.t === "gp" && sdk() && typeof sdk().gameplayStart === "function") { if (m.on) sdk().gameplayStart(); else if (typeof sdk().gameplayStop === "function") sdk().gameplayStop(); }
    if (m.t === "rewarded") rewardGame();
    if (m.t === "ad") commercialBreak();
  });
  window.pixelParkourAds = { CONFIG, rewardedAvailable, commercialBreak, rewardedBreak, gameplay: () => {} };
})();
