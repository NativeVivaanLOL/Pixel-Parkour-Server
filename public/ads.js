// Pixel Parkour - ads glue (Poki-ready, static-hosting friendly)
// Real Poki rewarded ads are used only when running on Poki with a working SDK.
// On normal/static hosting (Cloudflare/GitHub Pages/direct), we show a simulated
// rewarded ad so the reward/skip button works during review/testing.

(() => {
  const CONFIG = { REWARDED_ENABLED: true, SIMULATED_MS: 1500 };
  const qs = new URLSearchParams(location.search);
  const forceSim = qs.get('simad') === '1';
  const isPokiHost = /(^|\.)poki\./i.test(location.hostname) || /poki/i.test(document.referrer || '') || /poki/i.test(String(location.ancestorOrigins && location.ancestorOrigins[0] || ''));
  const sdk = () => (window.PokiSDK && typeof window.PokiSDK === 'object' ? window.PokiSDK : null);
  function hasRealSdk() { const s = sdk(); return !!(s && typeof s.rewardedBreak === 'function'); }
  function canUseReal() { return !forceSim && isPokiHost && hasRealSdk(); }

  let sdkReady = false;
  async function ensureSdk() {
    const s = sdk();
    if (!s || sdkReady) return sdkReady;
    if (typeof s.init === 'function') {
      try { await Promise.race([s.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('init-timeout')), 2500))]); sdkReady = true; }
      catch (e) { sdkReady = false; }
    } else {
      sdkReady = true;
    }
    return sdkReady;
  }

  function toGame(msg) {
    const f = document.getElementById('gameFrame');
    if (f && f.contentWindow) f.contentWindow.postMessage(msg, '*');
  }

  function rewardedAvailable() { return CONFIG.REWARDED_ENABLED; }

  async function commercialBreak() {
    const s = sdk();
    if (canUseReal() && s && typeof s.commercialBreak === 'function') {
      try { await ensureSdk(); await s.commercialBreak(() => toGame({ t: 'adstate', on: true })); } catch (e) {}
      toGame({ t: 'adstate', on: false });
      return true;
    }
    return false;
  }

  let busy = false;
  async function simulatedRewarded() {
    toGame({ t: 'adstate', on: true });
    await new Promise(r => setTimeout(r, CONFIG.SIMULATED_MS));
    toGame({ t: 'adstate', on: false });
    return true;
  }

  async function rewardedBreak() {
    if (!CONFIG.REWARDED_ENABLED || busy) return false;
    busy = true;
    let ok = false;
    try {
      if (canUseReal()) {
        await ensureSdk();
        const s = sdk();
        // timeout so we never hang outside real Poki
        ok = await Promise.race([
          Promise.resolve().then(async () => {
            try { return (await s.rewardedBreak(() => toGame({ t: 'adstate', on: true }))) === true; }
            catch (e) { return false; }
          }),
          new Promise(resolve => setTimeout(() => resolve(null), 4000))
        ]);
        if (ok === null) {
          // SDK didn't respond in a usable way; fall back to simulated
          ok = await simulatedRewarded();
        } else {
          ok = !!ok;
        }
        toGame({ t: 'adstate', on: false });
      } else {
        ok = await simulatedRewarded();
      }
    } catch (e) {
      try { ok = await simulatedRewarded(); } catch (_) { ok = false; toGame({ t: 'adstate', on: false }); }
    }
    busy = false;
    return !!ok;
  }

  async function rewardGame() {
    let ok = false;
    try { ok = await rewardedBreak(); } catch (e) { ok = false; }
    toGame({ t: 'rewardedResult', ok: !!ok, reason: ok ? 'ok' : 'unavailable' });
  }

  window.addEventListener('message', (e) => {
    const f = document.getElementById('gameFrame');
    if (!f || e.source !== f.contentWindow) return;
    const m = e.data || {};
    if (m.t === 'gp') {
      const s = sdk();
      if (canUseReal() && s) {
        ensureSdk().then(() => {
          try {
            if (m.on && typeof s.gameplayStart === 'function') s.gameplayStart();
            else if (!m.on && typeof s.gameplayStop === 'function') s.gameplayStop();
          } catch (e) {}
        });
      }
    }
    if (m.t === 'rewarded') rewardGame();
    if (m.t === 'ad') commercialBreak();
  });

  window.pixelParkourAds = { CONFIG, rewardedAvailable, commercialBreak, rewardedBreak, gameplay: () => {} };
})();
