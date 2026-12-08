// Pixel Parkour - ads glue (Poki-ready, static-hosting friendly)
// Real Poki rewarded ads are used only when running on Poki with a working SDK.
// On normal/static hosting (Cloudflare/GitHub Pages/direct), we show a simulated
// rewarded ad overlay so the reward/skip button works during review/testing.

(() => {
  const CONFIG = { REWARDED_ENABLED: true, SIMULATED_MS: 1800 };
  const qs = new URLSearchParams(location.search);
  const forceSim = qs.get('simad') === '1';
  const isPokiHost = /(^|\.)poki\./i.test(location.hostname) || /poki/i.test(document.referrer || '');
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
    } else { sdkReady = true; }
    return sdkReady;
  }

  function toGame(msg) {
    const f = document.getElementById('gameFrame');
    if (f && f.contentWindow) f.contentWindow.postMessage(msg, '*');
  }

  function showSimOverlay(ms, text) {
    let el = document.getElementById('ppAdOverlay');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ppAdOverlay';
      el.style.cssText = 'display:none;position:fixed;inset:0;z-index:99999;background:rgba(10,10,20,.92);color:#fff;font-family:monospace;align-items:center;justify-content:center;flex-direction:column;gap:14px;text-align:center;padding:24px;';
      el.innerHTML = '<div style="font-size:28px;font-weight:700;letter-spacing:2px">AD</div><div id="ppAdText" style="font-size:14px;opacity:.9">Rewarded ad playing...</div><div style="width:min(320px,80vw);height:10px;background:#333;border-radius:999px;overflow:hidden"><div id="ppAdBar" style="height:100%;width:0%;background:#ffd23f"></div></div><div id="ppAdCount" style="font-size:12px;opacity:.8"></div>';
      document.body.appendChild(el);
    }
    const txt = el.querySelector('#ppAdText');
    const bar = el.querySelector('#ppAdBar');
    const count = el.querySelector('#ppAdCount');
    if (txt) txt.textContent = text || 'Rewarded ad playing...';
    el.style.display = 'flex';
    const start = Date.now();
    return new Promise(resolve => {
      const t = setInterval(() => {
        const p = Math.min(1, (Date.now() - start) / ms);
        if (bar) bar.style.width = (p * 100) + '%';
        const left = Math.max(0, Math.ceil((ms - (Date.now() - start)) / 1000));
        if (count) count.textContent = left > 0 ? ('Reward in ' + left + 's') : 'Reward granted';
        if (p >= 1) { clearInterval(t); setTimeout(() => { el.style.display = 'none'; resolve(); }, 200); }
      }, 60);
    });
  }

  function rewardedAvailable() { return CONFIG.REWARDED_ENABLED; }

  async function commercialBreak() {
    const s = sdk();
    if (canUseReal() && s && typeof s.commercialBreak === 'function') {
      try { await ensureSdk(); await s.commercialBreak(() => toGame({ t: 'adstate', on: true })); } catch (e) {}
      toGame({ t: 'adstate', on: false });
      return true;
    }
    // no real commercial ad outside Poki; just no-op
    return false;
  }

  let busy = false;
  async function simulatedRewarded() {
    toGame({ t: 'adstate', on: true });
    await showSimOverlay(CONFIG.SIMULATED_MS, 'Rewarded ad playing...');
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
        ok = await Promise.race([
          Promise.resolve().then(async () => {
            try { return (await s.rewardedBreak(() => toGame({ t: 'adstate', on: true }))) === true; }
            catch (e) { return false; }
          }),
          new Promise(resolve => setTimeout(() => resolve(null), 5000))
        ]);
        if (ok === null) ok = await simulatedRewarded();
        else ok = !!ok;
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
