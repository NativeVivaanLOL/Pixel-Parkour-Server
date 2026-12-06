// Pixel Parkour - ads glue (Poki-ready, static-hosting friendly)
(() => {
  const CONFIG = { REWARDED_ENABLED: true, SIMULATED_MS: 1500 };
  const qs = new URLSearchParams(location.search);
  const forceSim = qs.get('simad') === '1';
  const isInspector = /inspector\.poki\.dev|staging\.poki\.dev|dev\.poki\.com/i.test(location.hostname) ||
    /inspector\.poki\.dev|staging\.poki\.dev|dev\.poki\.com/i.test(document.referrer || '') ||
    /inspector\.poki\.dev|staging\.poki\.dev|dev\.poki\.com/i.test(String((location.ancestorOrigins && location.ancestorOrigins[0]) || ''));
  const isPokiHost = /(^|\.)poki\./i.test(location.hostname) || /poki/i.test(document.referrer || '') || /poki/i.test(String((location.ancestorOrigins && location.ancestorOrigins[0]) || ''));
  const sdk = () => (window.PokiSDK && typeof window.PokiSDK === 'object' ? window.PokiSDK : null);
  function hasRealSdk() { const s = sdk(); return !!(s && typeof s.rewardedBreak === 'function'); }
  function canUseReal() { return !forceSim && isPokiHost && hasRealSdk(); }

  let sdkReady = false;
  let initPromise = null;
  function ensureSdk() {
    const s = sdk();
    if (!s) return Promise.resolve(false);
    if (sdkReady) return Promise.resolve(true);
    if (initPromise) return initPromise;
    if (typeof s.init === 'function') {
      initPromise = s.init()
        .then(() => {
          sdkReady = true;
          if (typeof s.setDebug === 'function') s.setDebug(isInspector || qs.get('poki_debug') === '1');
          if (typeof s.gameLoadingFinished === 'function') s.gameLoadingFinished();
          return true;
        })
        .catch(() => {
          sdkReady = true;
          if (typeof s.setDebug === 'function') s.setDebug(isInspector || qs.get('poki_debug') === '1');
          if (typeof s.gameLoadingFinished === 'function') s.gameLoadingFinished();
          return true;
        });
      return initPromise;
    }
    sdkReady = true;
    return Promise.resolve(true);
  }

  if (canUseReal()) ensureSdk();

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
        ok = (await s.rewardedBreak(() => toGame({ t: 'adstate', on: true }))) === true;
        toGame({ t: 'adstate', on: false });
      } else {
        ok = await simulatedRewarded();
      }
    } catch (e) {
      toGame({ t: 'adstate', on: false });
      ok = false;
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
