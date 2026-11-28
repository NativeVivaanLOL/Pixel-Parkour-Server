// Pixel Parkour - pick a preset or draw and SAVE up to 12 avatars of your own
(function () {
  const NAMES = ["RUNNER", "LUNA", "MAYA", "ZOE", "KAI", "ARI", "NINJA", "ROBOT"];
  const PRESETS = [
    { hair: "#4a2c1a", skin: "#ffd9b3", hood: "#2f6bff", acc: null },
    { hair: "#1a1a2e", skin: "#ffd9b3", hood: "#ff5fa2", acc: "bow" },
    { hair: "#1a0f0a", skin: "#c68642", hood: "#a855f7", acc: "bow" },
    { hair: "#ffd23f", skin: "#ffe0c2", hood: "#3dd68c", acc: "crown" },
    { hair: "#111111", skin: "#8d5524", hood: "#ff3d3d", acc: "shades" },
    { hair: "#d2691e", skin: "#f1c27d", hood: "#17c3b2", acc: null },
    { hair: "#111111", skin: "#ffd9b3", hood: "#222222", acc: null },
    { hair: "#6b7a8a", skin: "#b8c4d0", hood: "#8896a6", acc: "shades" }
  ];
  const PAL = ["", "#111111", "#ffffff", "#ff3d3d", "#ff8a3d", "#ffd23f", "#3dff7a", "#17c3b2",
               "#38e1ff", "#2f6bff", "#a855f7", "#ff5fa2", "#8d5524", "#ffd9b3", "#4a2c1a", "#888888"];
  const W = 8, H = 12, SCALE = 24, MAX_SAVED = 12;
  const TEMPLATE =
    "00eeee00" + "0eeeeee0" + "0dddddd0" + "0d1dd1d0" + "0dddddd0" + "00999900" +
    "09999990" + "d999999d" + "d999999d" + "0ff00ff0" + "0ff00ff0" + "01100110";
  const VALID = d => typeof d === "string" && /^[0-9a-f]{96}$/.test(d);

  // ---------- saved data (the game reads the same "pp-sv" key) ----------
  function load() {
    try { return JSON.parse(localStorage.getItem("pp-sv")) || {}; } catch (e) { return {}; }
  }
  function saveSettings(patch) {
    try { localStorage.setItem("pp-sv", JSON.stringify(Object.assign(load(), patch))); } catch (e) {}
  }
  function savedList() {
    const l = load().list;
    return Array.isArray(l) ? l.filter(a => a && VALID(a.d)) : [];
  }
  function currentAvatar() {
    const s = load();
    if (s.usec && VALID(s.cu)) return { d: s.cu };
    return { p: Math.max(0, Math.min(7, s.av | 0)) };
  }

  // ---------- pictures ----------
  function presetCanvas(i, scale) {
    const q = PRESETS[i];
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
    return presetCanvas(a && Number.isInteger(a.p) ? Math.max(0, Math.min(7, a.p)) : 0, scale);
  }

  // ---------- styles + lobby panel ----------
  const style = document.createElement("style");
  style.textContent = `
    .avb { background: #11112a; border: 3px solid #3a3a8a; color: #fff; font-family: inherit;
      font-size: 9px; padding: 8px; margin: 4px; cursor: pointer; }
    .avb.on { border-color: #3dff7a; }
    .avb canvas { display: block; margin: 0 auto 6px; }
    .avw { display: inline-block; vertical-align: top; }
    .avw .mini { display: flex; gap: 4px; justify-content: center; margin-bottom: 4px; }
    .avw .mini button { font-family: inherit; font-size: 8px; padding: 6px; border: 0; cursor: pointer; color: #1a1630; background: #ffd23f; }
    .avw .mini button[data-x] { background: #ff5fa2; }
    #avEd { display: none; position: fixed; inset: 0; z-index: 80; background: rgba(10,6,24,.95);
      flex-direction: column; align-items: center; justify-content: safe center; gap: 12px;
      overflow: auto; padding: 16px; }
    #edCv { border: 4px solid #5b5bd6; touch-action: none; cursor: crosshair; max-width: 90vw; }
    #edPal { display: grid; grid-template-columns: repeat(8, 34px); gap: 6px; }
    #edPal button { width: 34px; height: 34px; border: 3px solid #3a3a8a; font-family: inherit; color: #fff; cursor: pointer; }
    #edPal button.on { border-color: #fff; }
    .edBtns { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
    .edBtns button { padding: 12px 14px; border: 0; cursor: pointer; font-family: inherit; font-size: 10px;
      color: #1a1630; background: #ffd23f; box-shadow: 0 4px 0 rgba(0,0,0,.35); }
  `;
  document.head.appendChild(style);

  document.querySelector(".card").insertAdjacentHTML("afterend",
    `<div class="card" id="avCard" style="margin-top:24px">
       <h3>YOUR AVATARS</h3>
       <div id="avRow"></div>
       <button class="btn yellow" id="drawBtn" style="max-width:320px;margin-top:16px">DRAW A NEW AVATAR</button>
     </div>`);

  const row = document.getElementById("avRow");

  function refreshPanel() {
    row.innerHTML = "";
    const cur = currentAvatar();

    PRESETS.forEach((q, i) => {
      const b = document.createElement("button");
      b.className = "avb" + (cur.p === i ? " on" : "");
      b.dataset.i = i;
      b.appendChild(presetCanvas(i, 4));
      b.appendChild(document.createTextNode(NAMES[i]));
      row.appendChild(b);
    });

    savedList().forEach((a, i) => {
      const w = document.createElement("div");
      w.className = "avw";
      const b = document.createElement("button");
      b.className = "avb" + (cur.d === a.d ? " on" : "");
      b.dataset.s = i;
      b.appendChild(customCanvas(a.d, 4));
      b.appendChild(document.createTextNode(String(a.n || "AVATAR").slice(0, 10)));
      w.appendChild(b);
      w.insertAdjacentHTML("beforeend",
        `<div class="mini"><button data-e="${i}">EDIT</button><button data-x="${i}">DELETE</button></div>`);
      row.appendChild(w);
    });
  }

  row.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    const list = savedList();
    if (b.dataset.i !== undefined) saveSettings({ av: +b.dataset.i, usec: false });
    else if (b.dataset.s !== undefined && list[+b.dataset.s]) saveSettings({ cu: list[+b.dataset.s].d, usec: true });
    else if (b.dataset.e !== undefined && list[+b.dataset.e]) { openEditor(+b.dataset.e); return; }
    else if (b.dataset.x !== undefined && list[+b.dataset.x]) {
      if (!confirm("Delete " + list[+b.dataset.x].n + "?")) return;
      const gone = list.splice(+b.dataset.x, 1)[0];
      const patch = { list };
      if (load().cu === gone.d) patch.usec = false; // deleted the one in use: back to a preset
      saveSettings(patch);
    }
    refreshPanel();
    sendAvatar();
  });

  // ---------- the drawing editor ----------
  document.body.insertAdjacentHTML("beforeend",
    `<div id="avEd">
       <h3 id="edTitle" style="color:#ffd23f;margin:0">DRAW YOUR AVATAR</h3>
       <canvas id="edCv" width="${W * SCALE}" height="${H * SCALE}"></canvas>
       <div id="edPal"></div>
       <div class="edBtns">
         <button data-a="clear">CLEAR</button>
         <button data-a="template">TEMPLATE</button>
         <button data-a="save">SAVE AND USE</button>
         <button data-a="cancel">CANCEL</button>
       </div>
     </div>`);

  const editor = document.getElementById("avEd");
  const cv = document.getElementById("edCv");
  const g = cv.getContext("2d");
  const palBox = document.getElementById("edPal");
  let cells = TEMPLATE.split("").map(ch => parseInt(ch, 16));
  let color = 5, painting = false, editing = -1;

  PAL.forEach((c, i) => {
    const b = document.createElement("button");
    b.style.background = c || "#26264f";
    b.textContent = c ? "" : "X";
    b.title = c ? "Color" : "Eraser";
    b.onclick = () => { color = i; markColor(); };
    palBox.appendChild(b);
  });
  function markColor() { [...palBox.children].forEach((b, i) => b.classList.toggle("on", i === color)); }

  function redraw() {
    g.fillStyle = "#26264f";
    g.fillRect(0, 0, cv.width, cv.height);
    cells.forEach((k, i) => {
      const x = (i % W) * SCALE, y = Math.floor(i / W) * SCALE;
      if (k) { g.fillStyle = PAL[k]; g.fillRect(x, y, SCALE, SCALE); }
      g.strokeStyle = "rgba(255,255,255,.12)";
      g.strokeRect(x + 0.5, y + 0.5, SCALE, SCALE);
    });
  }
  function paint(e) {
    const r = cv.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * W);
    const y = Math.floor((e.clientY - r.top) / r.height * H);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    cells[y * W + x] = color;
    redraw();
  }
  cv.addEventListener("pointerdown", e => { painting = true; cv.setPointerCapture(e.pointerId); paint(e); });
  cv.addEventListener("pointermove", e => { if (painting) paint(e); });
  cv.addEventListener("pointerup", () => { painting = false; });
  cv.addEventListener("pointercancel", () => { painting = false; });

  function openEditor(index) {
    editing = index;
    const list = savedList();
    cells = (index >= 0 && list[index] ? list[index].d : TEMPLATE).split("").map(ch => parseInt(ch, 16));
    document.getElementById("edTitle").textContent = index >= 0 ? "EDIT " + list[index].n : "DRAW A NEW AVATAR";
    markColor(); redraw();
    editor.style.display = "flex";
  }
  document.getElementById("drawBtn").addEventListener("click", () => {
    if (savedList().length >= MAX_SAVED) { alert("You can save up to " + MAX_SAVED + " avatars. Delete one first."); return; }
    openEditor(-1);
  });

  editor.addEventListener("click", e => {
    const b = e.target.closest("button[data-a]");
    if (!b) return;
    const a = b.dataset.a;
    if (a === "clear") cells = cells.map(() => 0);
    if (a === "template") cells = TEMPLATE.split("").map(ch => parseInt(ch, 16));
    if (a === "save") {
      const d = cells.map(k => k.toString(16)).join("");
      const list = savedList();
      if (editing >= 0 && list[editing]) list[editing].d = d;
      else {
        const def = "AVATAR " + (list.length + 1);
        const n = (prompt("Name your avatar (max 10 letters)", def) || def)
          .replace(/[^A-Za-z0-9 ]/g, "").trim().slice(0, 10).toUpperCase() || "AVATAR";
        list.push({ n, d });
      }
      saveSettings({ list, cu: d, usec: true });
      editor.style.display = "none";
      refreshPanel();
      sendAvatar();
    }
    if (a === "cancel") editor.style.display = "none";
    redraw();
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
