// Pixel Parkour - the game screen (playing alone for now)
// This file adds a PLAY SOLO button and a full-screen game to your page.

(function () {
  // ---------- 1. Add the game screen to the page ----------
  const style = document.createElement("style");
  style.textContent = `
    #gameScreen { display: none; position: fixed; inset: 0; z-index: 10; background: #17172b;
      flex-direction: column; align-items: center; justify-content: center; gap: 14px; }
    #gameBar { display: flex; justify-content: space-between; align-items: center; gap: 12px;
      width: min(96vw, calc((100vh - 120px) * 16 / 9)); font-size: 10px; }
    #game { width: min(96vw, calc((100vh - 120px) * 16 / 9)); border: 4px solid #5b5bd6;
      image-rendering: pixelated; background: #000; }
    .gbtn { padding: 10px 12px; margin-left: 6px; border: 0; cursor: pointer; font-family: inherit;
      font-size: 10px; color: #1a1630; box-shadow: 0 4px 0 rgba(0,0,0,.35); }
  `;
  document.head.appendChild(style);

  document.body.insertAdjacentHTML("beforeend", `
    <div id="gameScreen">
      <div id="gameBar">
        <span id="hudGems">GEMS 0/0</span>
        <span id="hudMsg"></span>
        <span>
          <button class="gbtn" style="background:#ff5fa2" onclick="this.blur();restartGame()">RESTART</button>
          <button class="gbtn" style="background:#ffd23f" onclick="this.blur();exitGame()">LOBBY</button>
        </span>
      </div>
      <canvas id="game"></canvas>
    </div>
  `);

    document.getElementById("room").insertAdjacentHTML("beforebegin",
    `<button class="btn yellow" style="max-width:360px;margin-top:28px" onclick="document.getElementById('gameFrame').style.display='block';document.getElementById('gameFrame').src='/parkour.html'">PLAY SOLO</button>`);
  // ---------- 2. The level (platforms, spikes, gems, flags) ----------
  const LEVEL = {
    platforms: [
      { x: -40, y: 130, w: 200, h: 60 },
      { x: 190, y: 130, w: 60, h: 60 },
      { x: 280, y: 115, w: 50, h: 80 },
      { x: 360, y: 100, w: 50, h: 90 },
      { x: 440, y: 120, w: 60, h: 70 },
      { x: 530, y: 105, w: 40, h: 90 },
      { x: 600, y: 90, w: 60, h: 100 },
      { x: 690, y: 110, w: 90, h: 80 }
    ],
    spikes: [{ x: 215, y: 130 }],
    gems: [
      { x: 100, y: 112 }, { x: 219, y: 100 }, { x: 305, y: 97 }, { x: 385, y: 82 },
      { x: 470, y: 100 }, { x: 550, y: 87 }, { x: 630, y: 72 }, { x: 735, y: 92 }
    ],
    checkpoint: { x: 470, y: 120 },
    goal: { x: 750, y: 110 }
  };

  const GW = 320, GH = 180;
  const cv = document.getElementById("game");
  cv.width = GW;
  cv.height = GH;
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  // ---------- 3. Keys ----------
  const FORWARD = ["KeyW", "ArrowRight", "KeyD"];
  const BACK = ["KeyS", "ArrowLeft", "KeyA"];
  const JUMP = ["Space", "ArrowUp"];
  const down = new Set();
  const held = list => list.some(k => down.has(k));
  let running = false;

  addEventListener("keydown", e => {
    if (!running) return;
    if ([...FORWARD, ...BACK, ...JUMP].includes(e.code)) {
      e.preventDefault();
      down.add(e.code);
    }
    if (e.code === "KeyR") restart();
  });
  addEventListener("keyup", e => down.delete(e.code));
  addEventListener("blur", () => down.clear());

  // ---------- 4. The player and game state ----------
  const p = { x: 20, y: 100, w: 6, h: 8, vx: 0, vy: 0, on: false, f: 1 };
  let spawn, gems, got, time, done, cam, coyote, buffer, jumpWas, frame, cpOn, me;

  const hit = (a, b) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function hud(msg) {
    document.getElementById("hudGems").textContent = "GEMS " + gems + "/" + LEVEL.gems.length;
    document.getElementById("hudMsg").textContent = msg || "W/S MOVE  SPACE JUMP  R RESTART";
  }

  function respawn() {
    p.x = spawn.x; p.y = spawn.y; p.vx = 0; p.vy = 0; p.on = false;
  }

  function restart() {
    spawn = { x: 20, y: 100 };
    got = LEVEL.gems.map(() => false);
    gems = 0; time = 0; done = false; cam = 0; frame = 0; cpOn = false;
    coyote = 0; buffer = 0; jumpWas = false;
    respawn();
    hud();
  }

  // ---------- 5. Movement and rules (runs 60 times a second) ----------
  function update() {
    frame++;
    if (done) return;
    time++;

    // Left and right
    const dir = (held(FORWARD) ? 1 : 0) - (held(BACK) ? 1 : 0);
    p.vx += (dir * 1.7 - p.vx) * (p.on ? 0.4 : 0.25);
    if (dir) p.f = dir;

    // Jumping: a press is remembered for a moment, and you can still jump
    // for a moment after leaving a ledge. This makes jumps feel forgiving.
    const jumpHeld = held(JUMP);
    if (jumpHeld && !jumpWas) buffer = 6;
    jumpWas = jumpHeld;
    if (!jumpHeld && p.vy < -1.6) p.vy = -1.6; // let go early = shorter jump

    p.vy = Math.min(p.vy + 0.26, 5.5); // gravity
    coyote = p.on ? 6 : coyote - 1;
    if (buffer > 0) {
      buffer--;
      if (coyote > 0) { p.vy = -4.5; coyote = 0; buffer = 0; p.on = false; }
    }

    // Move sideways, then up/down, and stop at platforms
    p.x += p.vx;
    for (const q of LEVEL.platforms) {
      if (hit(p, q)) {
        if (p.vx > 0) p.x = q.x - p.w;
        else if (p.vx < 0) p.x = q.x + q.w;
        p.vx = 0;
      }
    }
    p.y += p.vy;
    p.on = false;
    for (const q of LEVEL.platforms) {
      if (hit(p, q)) {
        if (p.vy >= 0) { p.y = q.y - p.h; p.on = true; }
        else p.y = q.y + q.h;
        p.vy = 0;
      }
    }

    // Falling or touching spikes sends you back to the last checkpoint
    if (p.y > 220) { respawn(); return; }
    for (const s of LEVEL.spikes) {
      if (hit(p, { x: s.x + 1, y: s.y - 7, w: 6, h: 7 })) { respawn(); return; }
    }

    // Gems
    LEVEL.gems.forEach((g, i) => {
      if (!got[i] && Math.hypot(p.x + 3 - g.x, p.y + 4 - g.y) < 9) {
        got[i] = true; gems++; hud();
      }
    });

    // Checkpoint
    const c = LEVEL.checkpoint;
    if (!cpOn && Math.abs(p.x + 3 - c.x) < 9 && Math.abs(p.y + 8 - c.y) < 20) {
      cpOn = true;
      spawn = { x: c.x - 3, y: c.y - 9 };
      hud("CHECKPOINT!");
      setTimeout(() => { if (!done) hud(); }, 1500);
    }

    // Goal
    const gl = LEVEL.goal;
    if (Math.abs(p.x + 3 - gl.x) < 9 && Math.abs(p.y + 8 - gl.y) < 24) {
      done = true;
      hud("LEVEL COMPLETE! " + ((Number.isFinite(time)?time:0) / 60).toFixed(1) + "s");
    }

    cam += (p.x - 100 - cam) * 0.1; // camera follows you smoothly
  }

  // ---------- 6. Drawing ----------
  function draw() {
    ctx.fillStyle = "#6ec6ff"; ctx.fillRect(0, 0, GW, GH);
    ctx.fillStyle = "#a8e2ff"; ctx.fillRect(0, 90, GW, 90);

    ctx.fillStyle = "#5fb98a"; // far hills
    for (let x = 0; x < GW; x += 4) {
      const h = Math.floor((50 + Math.sin((x + cam * 0.3) * 0.03) * 16) / 4) * 4;
      ctx.fillRect(x, GH - h, 4, h);
    }

    ctx.save();
    ctx.translate(-Math.round(cam), 0);

    for (const q of LEVEL.platforms) {
      ctx.fillStyle = "#8a5a34"; ctx.fillRect(q.x, q.y, q.w, q.h);
      ctx.fillStyle = "#47d16c"; ctx.fillRect(q.x, q.y, q.w, 3);
    }

    ctx.fillStyle = "#ff4d6d";
    for (const s of LEVEL.spikes) {
      for (let r = 0; r < 8; r++) {
        const w = 2 * ((r >> 1) + 1);
        ctx.fillRect(s.x + 4 - w / 2, s.y - 8 + r, w, 1);
      }
    }

    LEVEL.gems.forEach((g, i) => {
      if (got[i]) return;
      const b = Math.round(Math.sin(frame * 0.1 + i) * 2);
      ctx.fillStyle = "#38e1ff";
      ctx.fillRect(g.x - 3, g.y - 1 + b, 6, 2);
      ctx.fillRect(g.x - 1, g.y - 3 + b, 2, 6);
      ctx.fillStyle = "#fff";
      ctx.fillRect(g.x - 1, g.y - 1 + b, 2, 2);
    });

    const c = LEVEL.checkpoint;
    ctx.fillStyle = "#ddd"; ctx.fillRect(c.x, c.y - 14, 1, 14);
    ctx.fillStyle = cpOn ? "#3dff7a" : "#999"; ctx.fillRect(c.x + 1, c.y - 14, 7, 5);

    const gl = LEVEL.goal;
    ctx.fillStyle = "#fff"; ctx.fillRect(gl.x - 1, gl.y - 26, 2, 26);
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 4; b++) {
        ctx.fillStyle = (a + b) % 2 ? "#000" : "#fff";
        ctx.fillRect(gl.x + 1 + b * 3, gl.y - 26 + a * 3, 3, 3);
      }
    }

    // The player
    const hop = p.on && Math.abs(p.vx) > 0.4 && ((frame >> 3) & 1) ? -1 : 0;
    const sx = Math.round(p.x) - 1;
    const sy = Math.round(p.y) + 8 - me.height + hop;
    if (p.f < 0) {
      ctx.save();
      ctx.translate(sx + me.width, sy);
      ctx.scale(-1, 1);
      ctx.drawImage(me, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(me, sx, sy);
    }

    ctx.restore();
  }

  // ---------- 7. Start, stop, and the game loop ----------
  let last = 0, acc = 0;

  function loop(now) {
    if (!running) return;
    acc += Math.min(50, now - last);
    last = now;
    while (acc >= 16.667) { acc -= 16.667; update(); }
    draw();
    requestAnimationFrame(loop);
  }

  function startSolo() {
    if (running) return;
    me = spriteFor(socket.id || "me", 1); // your little character from the lobby
    down.clear();
    document.getElementById("gameScreen").style.display = "flex";
    running = true;
    restart();
    last = performance.now();
    acc = 0;
    requestAnimationFrame(loop);
  }

  function exitGame() {
    running = false;
    document.getElementById("gameScreen").style.display = "none";
  }

  window.startSolo = startSolo;
  window.restartGame = restart;
  window.exitGame = exitGame;
})();
