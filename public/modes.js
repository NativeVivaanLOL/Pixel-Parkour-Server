// Pixel Parkour - game modes (host picks the mode, the starting level, and for tournaments the number of rounds)
(function () {
  if (typeof socket === "undefined" || !socket || typeof socket.on !== "function") { console.warn('modes.js: socket unavailable (static/offline build)'); return; }
  const LEVELS = 48; // 6 worlds x 8 levels
  const WORLDS = ["FIRST STEPS", "WILD WORLDS", "DANGER ZONE", "HARD MODE", "SKY AND SPACE", "NIGHTMARE"];

  const style = document.createElement("style");
  style.textContent = `
    #modes { display: none; gap: 8px; justify-content: center; flex-wrap: wrap; margin: 16px 0 6px; }
    #modes button { padding: 12px 14px; border: 0; cursor: pointer; font-family: inherit; font-size: 11px;
      color: #1a1630; background: #9a9ab0; box-shadow: 0 4px 0 rgba(0,0,0,.35); }
    #modes button.on { background: #3dff7a; }
    #specBar { display: none; justify-content: center; margin: 10px 0 4px; }
    #specBar button { padding: 10px 16px; border: 0; cursor: pointer; font-family: inherit; font-size: 11px;
      color: #1a1630; background: #7ad7ff; box-shadow: 0 4px 0 rgba(0,0,0,.35); }
    #specBar button.on { background: #3dff7a; }
    #modeInfo { font-size: 10px; line-height: 1.8; color: #b9b9d6; max-width: 520px; margin: 6px auto 10px; }
    .pick { display: none; margin: 8px auto; font-size: 10px; }
    .pick select { width: auto; margin: 0 0 0 8px; padding: 8px; font-size: 10px; border-width: 3px; font-family: inherit;
      background: #11112a; color: #fff; border-style: solid; border-color: #3a3a8a; }
  `;
  document.head.appendChild(style);

  document.getElementById("startBtn").textContent = "START ROUND";
  document.getElementById("startBtn").insertAdjacentHTML("beforebegin",
    `<div id="modes">
       <button data-mode="team">TEAM</button>
       <button data-mode="race">RACE</button>
       <button data-mode="monster">MONSTER</button>
       <button data-mode="coop">COOP</button>
       <button data-mode="tournament">TOURNAMENT</button>
       <button data-mode="practice">PRACTICE</button>
     </div>
     <div id="specBar"><button id="specModeBtn" type="button">SPECTATE</button></div>
     <p id="modeInfo"></p>
     <div class="pick" id="lvPick">START LEVEL <select id="lvSel"></select></div>
     <div class="pick" id="rdPick">ROUNDS <select id="rdSel"><option>3</option><option selected>5</option><option>7</option></select></div>`);

  const sel = document.getElementById("lvSel");
  for (let i = 0; i < LEVELS; i++) {
    const o = document.createElement("option");
    o.value = i;
    o.textContent = (i + 1) + " - " + WORLDS[i >> 3];
    sel.appendChild(o);
  }

  const INFO = {
    team: "TEAM: YOU WIN TOGETHER. WHEN ONE PLAYER REACHES THE GOAL EVERYONE FINISHES, THEN THE HOST PICKS THE NEXT LEVEL OR A RETRY. NEEDS 2 OR MORE PLAYERS.",
    race: "RACE: EVERYONE RUNS THE SAME LEVEL. THE FIRST ONE TO THE GOAL WINS.",
    monster: "MONSTER: ONE RANDOM PLAYER IS THE MONSTER AND CHASES THE REST. RUNNERS WIN BY REACHING THE GOAL. THE MONSTER WINS BY CATCHING EVERYONE.",
    coop: "COOP: GATES BLOCK THE WAY. ONE PLAYER STANDS ON A PAD TO OPEN IT SO THE OTHER CAN PASS, THEN THE OTHER HOLDS THE PAD ON THE FAR SIDE. EVERYONE MUST REACH THE GOAL.",
    tournament: "TOURNAMENT: SEVERAL RACES IN A ROW, EACH ON A HARDER LEVEL. 10 POINTS FOR 1ST, 7 FOR 2ND, 5 FOR 3RD... MOST POINTS WINS. NEEDS 2 OR MORE PLAYERS.",
    practice: "PRACTICE: NO WINNERS, NO PRESSURE. PLAYERS CAN BE ANY LEVEL. C SETS A CHECKPOINT ANYWHERE, X GOES BACK TO THE START, G IS GOD MODE, [ AND ] CHANGE LEVEL. FRIENDS CAN JOIN ANY TIME."
  };

  const box = document.getElementById("modes");
  const infoEl = document.getElementById("modeInfo");
  const lvPick = document.getElementById("lvPick");
  const rdPick = document.getElementById("rdPick");
  const specBar = document.getElementById("specBar");
  const specModeBtn = document.getElementById("specModeBtn");
  let mode = "team";
  let isHost = false;
  let isSpectating = false;

  function inRoom() {
    const room = document.getElementById("room");
    return !!(room && room.textContent.startsWith("Room code"));
  }

  function refresh() {
    box.style.display = isHost ? "flex" : "none";
    lvPick.style.display = isHost ? "block" : "none";
    rdPick.style.display = isHost && mode === "tournament" ? "block" : "none";
    const here = inRoom();
    specBar.style.display = here ? "flex" : "none";
    specModeBtn.textContent = isSpectating ? "SPECTATING" : "SPECTATE (WATCH)";
    specModeBtn.classList.toggle("on", isSpectating);
    box.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.mode === mode));
    infoEl.textContent = here ? "MODE - " + INFO[mode] : "";
  }

  specModeBtn.addEventListener("click", () => {
    if (!inRoom()) return;
    socket.emit("setSpectate", !isSpectating);
  });

  box.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (b) socket.emit("setMode", b.dataset.mode);
  });

  const before = updatePlayers;
  updatePlayers = function (players, hostId) {
    before(players, hostId);
    isHost = hostId === socket.id;
    const me = players.find(p => p.id === socket.id);
    if (me) {
      isReady = !!me.ready;   // keep the READY button in sync with the server
      isSpectating = !!me.spectator;
    }
    refresh();
  };

  socket.on("lobbyUpdate", data => {
    if (INFO[data.mode]) mode = data.mode;
    refresh();
  });

  window.startTeam = function () {
    const lv = Number.isFinite(+sel.value) ? +sel.value : 0;
    socket.emit("startGame", { level: lv, rounds: +document.getElementById("rdSel").value || 5 }, result => {
      if (!result.success) alert(result.error);
    });
  };

  function toGame(msg) { frame.contentWindow.postMessage(msg, location.origin); }

  // When someone leaves, tell the game so their frozen ghost disappears
  socket.on("lobbyUpdate", () => {
    if (frame.style.display !== "none") toGame({ t: "peers", list: Object.values(peers) });
  });
  socket.on("gameStart", d => {
    peers = {};
    const frame = document.getElementById("gameFrame");
    frame.style.display = "block";
    const lv = Number.isFinite(+d.level) ? +d.level : 0;
    const role = d.spectate ? "spectator" : ((d.monster && d.monster === socket.id) ? "monster" : "runner");
    frame.src = "parkour.html?mp=1&lv=" + lv + "&mode=" + (d.mode || "team") + "&role=" + role + (d.spectate ? "&spec=1" : "");
    toGame({ t: "mode", mode: d.mode || "team", role, monster: d.monster || null, spectate: !!d.spectate });
  });
  socket.on("pos", d => {
    if (frame.style.display === "none") return;
    peers[d.id] = d;
    toGame({ t: "peers", list: Object.values(peers) });
  });  socket.on("disconnect", () => {
    frame.style.display = "none"; frame.src = "about:blank";
    document.getElementById("room").textContent = "Disconnected. Refresh the page to reconnect.";
  });
  socket.on("roundEnd", d => toGame({ t: "roundEnd", title: d.title, text: d.text }));
  socket.on("toast", d => toGame({ t: "toast", text: d.text }));

  window.addEventListener("message", e => {
    if (e.source === frame.contentWindow && e.data && e.data.t === "caught") socket.emit("caught");
  });

  // Load the extra lobby features in order: ads hooks, shop/daily, friends/tournaments
  ["/ads.js", "/shop.js", "/social.js"].forEach(src => {
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    document.body.appendChild(s);
  });
})();
