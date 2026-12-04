// Pixel Parkour - 24 built-in avatars (no drawing editor)
(function () {
  const NAMES = [
    "RUNNER", "LUNA", "MAYA", "ZOE", "KAI", "ARI", "NINJA", "ROBOT",
    "BLAZE", "COCO", "DASH", "ECHO", "FROST", "GHOST", "HONEY", "IVY",
    "JAX", "KIRA", "LEO", "MAX", "NOVA", "PIXEL", "REX", "SAGE"
  ];
  const PRESETS = [
    { hair: "#4a2c1a", skin: "#ffd9b3", hood: "#2f6bff", acc: null },
    { hair: "#1a1a2e", skin: "#ffd9b3", hood: "#ff5fa2", acc: "bow" },
    { hair: "#1a0f0a", skin: "#c68642", hood: "#a855f7", acc: "bow" },
    { hair: "#ffd23f", skin: "#ffe0c2", hood: "#3dd68c", acc: "crown" },
    { hair: "#111111", skin: "#8d5524", hood: "#ff3d3d", acc: "shades" },
    { hair: "#d2691e", skin: "#f1c27d", hood: "#17c3b2", acc: null },
    { hair: "#111111", skin: "#ffd9b3", hood: "#222222", acc: null },
    { hair: "#6b7a8a", skin: "#b8c4d0", hood: "#8896a6", acc: "shades" },
    { hair: "#ff8a3d", skin: "#8d5524", hood: "#ffd23f", acc: "shades" },
    { hair: "#6b3e26", skin: "#c68642", hood: "#ff8ad8", acc: "bow" },
    { hair: "#ffd23f", skin: "#f1c27d", hood: "#38e1ff", acc: null },
    { hair: "#111111", skin: "#b8c4d0", hood: "#a855f7", acc: "shades" },
    { hair: "#dff6ff", skin: "#ffe0c2", hood: "#38e1ff", acc: "crown" },
    { hair: "#e8e8f0", skin: "#d8d8e8", hood: "#6b6b8a", acc: null },
    { hair: "#d2691e", skin: "#ffd9b3", hood: "#ffb03d", acc: "bow" },
    { hair: "#1a4d2e", skin: "#c68642", hood: "#3dd68c", acc: null },
    { hair: "#4a2c1a", skin: "#8d5524", hood: "#ff3d3d", acc: null },
    { hair: "#1a1a2e", skin: "#ffd9b3", hood: "#ffd23f", acc: "shades" },
    { hair: "#d2691e", skin: "#f1c27d", hood: "#2f6bff", acc: "crown" },
    { hair: "#111111", skin: "#ffe0c2", hood: "#17c3b2", acc: null },
    { hair: "#a855f7", skin: "#ffd9b3", hood: "#ff5fa2", acc: "crown" },
    { hair: "#17c3b2", skin: "#b8c4d0", hood: "#2f6bff", acc: "shades" },
    { hair: "#ff3d3d", skin: "#8d5524", hood: "#222222", acc: null },
    { hair: "#8896a6", skin: "#f1c27d", hood: "#a855f7", acc: null }
  ];
  const PAL = ["", "#111111", "#ffffff", "#ff3d3d", "#ff8a3d", "#ffd23f", "#3dff7a", "#17c3b2",
               "#38e1ff", "#2f6bff", "#a855f7", "#ff5fa2", "#8d5524", "#ffd9b3", "#4a2c1a", "#888888"];
  const W = 8, H = 12;
  const VALID = d => typeof d === "string" && /^[0-9a-f]{96}$/.test(d);

  // ---------- saved data (the game reads the same "pp-sv" key) ----------
  function load() {
    try { return JSON.parse(localStorage.getItem("pp-sv")) || {}; } catch (e) { return {}; }
  }
  function saveSettings(patch) {
    try { localStorage.setItem("pp-sv", JSON.stringify(Object.assign(load(), patch))); } catch (e) {}
  }
  function currentAvatar() {
    const s = load();
    return { p: Math.max(0, Math.min(PRESETS.length - 1, s.av | 0)) };
  }

  // ---------- pictures ----------
  function presetCanvas(i, scale) {
    const q = PRESETS[i] || PRESETS[0];
    let rows = SPRITE.slice();
    if (q.acc === "bow") rows[0] = "..hhpqp.";
    if (q.acc === "shades") rows[3] = ".kwkkwk.";
    if (q.acc === "crown") rows = ["..y.y.y.", "..yyyyy.", ...rows];
    return drawPixels(rows, {
      h: q.hair, s: q.skin, k: "#111111", b: q.hood, d: "#2b2b55",
      y: "#ffd23f", p: "#ff5fa2", q: "#d63384", w: "#aeeaff"
    }, scale);
  }
  function customCanvas(data, scale) {
    const c = document.createElement("canvas");
    c.width = W * scale; c.height = H * scale;
    const g = c.getContext("2d");
    for (let i = 0; i < W * H; i++) {
      const k = parseInt(data[i], 16);
      if (k) { g.fillStyle = PAL[k]; g.fillRect((i % W) * scale, Math.floor(i / W) * scale, scale, scale); }
    }
    return c;
  }
  function avatarCanvas(a, scale) {
    if (a && VALID(a.d)) return customCanvas(a.d, scale);
    const p = a && Number.isInteger(a.p) ? a.p : 0;
    return presetCanvas(Math.max(0, Math.min(PRESETS.length - 1, p)), scale);
  }

  // ---------- styles + lobby panel ----------
  const style = document.createElement("style");
  style.textContent = `
    #avRow { display: grid; grid-template-columns: repeat(auto-fill, minmax(66px, 1fr)); gap: 6px; margin-top: 4px; }
    .avb { display: flex; flex-direction: column; align-items: center; gap: 4px; background: #11112a;
      border: 3px solid #3a3a8a; color: #fff; font-family: inherit; font-size: 9px; padding: 8px 4px;
      margin: 0; cursor: pointer; }
    .avb.on { border-color: #3dff7a; }
    .avb canvas { display: block; margin: 0 auto; }
    @media (pointer:coarse) {
      #avCard { margin-top: 14px !important; }
      #avRow { grid-template-columns: repeat(auto-fill, minmax(54px, 1fr)); gap: 4px; }
      .avb { font-size: 7px; padding: 5px 2px; border-width: 2px; }
      .avb canvas { width: 24px; height: 36px; }
    }
  `;
  document.head.appendChild(style);

  document.querySelector(".card").insertAdjacentHTML("afterend",
    `<div class="card" id="avCard" style="margin-top:24px">
       <h3>PICK YOUR AVATAR</h3>
       <div id="avRow"></div>
       <button class="btn yellow" id="avMore" style="max-width:320px;margin-top:10px">MORE AVATARS</button>
     </div>`);

  const row = document.getElementById("avRow");
  const more = document.getElementById("avMore");
  let showAll = false;

  function refreshPanel() {
    row.innerHTML = "";
    const cur = currentAvatar();
    let shown = PRESETS.map((q, i) => i);
    if (!showAll) {
      shown = shown.slice(0, 8);
      // Keep the chosen avatar visible even when it is one of the extra ones.
      if (cur.p >= 8 && !shown.includes(cur.p)) shown[7] = cur.p;
    }
    shown.forEach(i => {
      const b = document.createElement("button");
      b.className = "avb" + (cur.p === i ? " on" : "");
      b.dataset.i = i;
      b.appendChild(presetCanvas(i, 4));
      b.appendChild(document.createTextNode(NAMES[i]));
      row.appendChild(b);
    });
    more.textContent = showAll ? "SHOW LESS" : "MORE AVATARS";
  }

  more.addEventListener("click", () => {
    showAll = !showAll;
    refreshPanel();
  });

  row.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || b.dataset.i === undefined) return;
    saveSettings({ av: +b.dataset.i, usec: false });
    refreshPanel();
    sendAvatar();
  });

  // ---------- tell the server, and show everyone's avatar ----------
  function sendAvatar() { socket.emit("setAvatar", currentAvatar()); }

  let sentFor = "";
  setInterval(() => {
    const t = document.getElementById("room").textContent;
    if (t.startsWith("Room code") && sentFor !== t) { sentFor = t; sendAvatar(); }
    if (!t.startsWith("Room code")) sentFor = "";
  }, 500);

  let avatarMap = {};
  function pushToGame() {
    if (frame.style.display !== "none") {
      frame.contentWindow.postMessage({ t: "avatars", map: avatarMap }, location.origin);
    }
  }

  const before = updatePlayers;
  updatePlayers = function (players, hostId) {
    before(players, hostId);
    const rows = document.querySelectorAll("#players .row");
    avatarMap = {};
    players.forEach((p, i) => {
      avatarMap[p.id] = p.avatar || null;
      if (rows[i] && p.avatar) rows[i].firstChild.replaceWith(avatarCanvas(p.avatar, 3));
    });
    pushToGame();
  };
  frame.addEventListener("load", pushToGame);

  refreshPanel();
})();
