// Pixel Parkour - game modes (the host picks Team, Race, Monster or Coop, and the level)
(function () {
  const LEVELS = 32; // 22 normal + 10 hard
  const style = document.createElement("style");
  style.textContent = `
    #modes { display: none; gap: 8px; justify-content: center; flex-wrap: wrap; margin: 16px 0 6px; }
    #modes button { padding: 12px 14px; border: 0; cursor: pointer; font-family: inherit; font-size: 11px;
      color: #1a1630; background: #9a9ab0; box-shadow: 0 4px 0 rgba(0,0,0,.35); }
    #modes button.on { background: #3dff7a; }
    #modeInfo { font-size: 10px; line-height: 1.8; color: #b9b9d6; max-width: 520px; margin: 6px auto 10px; }
    #lvPick { display: none; margin: 8px auto; font-size: 10px; }
    #lvSel { width: auto; margin: 0 0 0 8px; padding: 8px; font-size: 10px; border-width: 3px; }
  `;
  document.head.appendChild(style);

  document.getElementById("startBtn").insertAdjacentHTML("beforebegin",
    `<div id="modes">
       <button data-mode="team">TEAM</button>
       <button data-mode="race">RACE</button>
       <button data-mode="monster">MONSTER</button>
       <button data-mode="coop">COOP</button>
     </div>
     <p id="modeInfo"></p>
     <div id="lvPick">START LEVEL <select id="lvSel"></select></div>`);

  const sel = document.getElementById("lvSel");
  for (let i = 0; i < LEVELS; i++) {
    const o = document.createElement("option");
    o.value = i;
    o.textContent = (i + 1) + (i >= 22 ? " - HARD" : "");
    sel.appendChild(o);
  }

  const INFO = {
    team: "TEAM: YOU WIN TOGETHER. WHEN ONE PLAYER REACHES THE GOAL, EVERYONE FINISHES AND MOVES ON. NEEDS 2 OR MORE PLAYERS.",
    race: "RACE: EVERYONE RUNS THE SAME LEVEL. THE FIRST ONE TO THE GOAL WINS.",
    monster: "MONSTER: ONE RANDOM PLAYER IS THE MONSTER AND CHASES THE REST. RUNNERS WIN BY REACHING THE GOAL. THE MONSTER WINS BY CATCHING EVERYONE.",
    coop: "COOP: GATES BLOCK THE WAY. ONE PLAYER STANDS ON A PAD TO OPEN IT SO THE OTHER CAN PASS, THEN THE OTHER HOLDS THE PAD ON THE FAR SIDE. EVERYONE MUST REACH THE GOAL."
  };

  const box = document.getElementById("modes");
  const infoEl = document.getElementById("modeInfo");
  const pick = document.getElementById("lvPick");
  let mode = "team";
  let isHost = false;

  function refresh() {
    box.style.display = isHost ? "flex" : "none";
    pick.style.display = isHost ? "block" : "none";
    box.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.mode === mode));
    infoEl.textContent = document.getElementById("room").textContent.startsWith("Room code")
      ? "MODE - " + INFO[mode] : "";
  }

  box.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (b) socket.emit("setMode", b.dataset.mode);
  });

  const before = updatePlayers;
  updatePlayers = function (players, hostId) {
    before(players, hostId);
    isHost = hostId === socket.id;
    refresh();
  };

  socket.on("lobbyUpdate", data => {
    if (INFO[data.mode]) mode = data.mode;
    refresh();
  });

  // The start button now uses the level the host picked
  window.startTeam = function () {
    socket.emit("startGame", { level: +sel.value || 0 }, result => {
      if (!result.success) alert(result.error);
    });
  };

  function toGame(msg) { frame.contentWindow.postMessage(msg, location.origin); }
  socket.on("roundEnd", d => toGame({ t: "roundEnd", title: d.title, text: d.text }));
  socket.on("toast", d => toGame({ t: "toast", text: d.text }));

  window.addEventListener("message", e => {
    if (e.source === frame.contentWindow && e.data && e.data.t === "caught") socket.emit("caught");
  });
})();
