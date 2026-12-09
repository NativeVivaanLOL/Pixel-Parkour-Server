const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const { checkText, cleanName } = require("./filter");

const app = express();
app.use(express.static("public"));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const rooms = new Map();
const MODES = ["team", "race", "monster", "coop", "practice", "tournament"];
const LAST_LEVEL = 47; // 48 levels: 0..47 (6 worlds of 8)
const POINTS = [10, 7, 5, 3, 2, 1]; // tournament points by finishing place

// ---------- profiles + friends (saved in players.json - keep it OUT of git) ----------
const DATA_FILE = process.env.PP_DATA || "players.json";
let profiles = {};          // private secret -> profile
const byCode = {};          // public friend code -> profile
const online = new Map();   // friend code -> Set of sockets
const socketsById = new Map();
const inviteCooldown = new Map();

try {
  profiles = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
} catch (e) {
  profiles = {};
}
for (const sec of Object.keys(profiles)) {
  byCode[profiles[sec].code] = profiles[sec];
}

// Atomic save (write temp → rename)
let saveTimer = null, writing = false, dirty = false;
function flushData() {
  if (writing) {
    dirty = true;
    return;
  }
  writing = true;
  const tmp = DATA_FILE + ".tmp";
  fs.writeFile(tmp, JSON.stringify(profiles), (err) => {
    if (err) {
      writing = false;
      return;
    }
    fs.rename(tmp, DATA_FILE, () => {
      writing = false;
      if (dirty) {
        dirty = false;
        flushData();
      }
    });
  });
}
function saveData() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushData, 1000);
}

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alike letters
function newCode() {
  let c;
  do {
    c = Array.from({ length: 8 }, () =>
      CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]
    ).join("");
  } while (byCode[c]);
  return c;
}
const normCode = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

function statusOf(code) {
  const set = online.get(code);
  if (!set || set.size === 0) return "OFFLINE";
  for (const s of set) {
    const room = rooms.get(s.data.roomCode);
    if (room) return room.state === "playing" ? "PLAYING" : "IN LOBBY";
  }
  return "ONLINE";
}

function friendView(p) {
  const pick = (c) => ({
    code: c,
    name: byCode[c] ? byCode[c].name : "?",
  });
  return {
    me: { code: p.code, name: p.name, invitesOff: !!p.invitesOff },
    friends: p.friends
      .filter((c) => byCode[c])
      .map((c) =>
        Object.assign(pick(c), {
          status: statusOf(c),
          online: statusOf(c) !== "OFFLINE",
        })
      ),
    incoming: p.incoming.filter((c) => byCode[c]).map(pick),
    outgoing: p.outgoing.filter((c) => byCode[c]).map(pick),
  };
}

function sendFriends(code) {
  const p = byCode[code];
  const set = online.get(code);
  if (!p || !set) return;
  const view = friendView(p);
  set.forEach((s) => s.emit("friendsUpdate", view));
}

function notifyFriendsOf(p) {
  p.friends.forEach(sendFriends);
}

function touch(socketId) {
  const s = socketsById.get(socketId);
  const p = s && s.data.code && byCode[s.data.code];
  if (p) {
    notifyFriendsOf(p);
    sendFriends(p.code);
  }
}

function makeRoomCode() {
  let code;
  do {
    code = "PK" + Math.floor(1000 + Math.random() * 9000);
  } while (rooms.has(code));
  return code;
}

function lobbyData(room) {
  return {
    host: room.host,
    mode: MODES.includes(room.mode) ? room.mode : "team",
    players: Array.from(room.players.values()),
  };
}

function activePlayers(room) {
  return Array.from(room.players.values()).filter((p) => !p.spectator);
}
function activeIds(room) {
  return activePlayers(room).map((p) => p.id);
}
// Level currently being played in a room (tournament rounds use their own list).
function currentLevel(room) {
  if (room.mode === "tournament" && room.tour && room.tour.levels) {
    const i = Math.max(0, Math.min(room.tour.round, room.tour.levels.length - 1));
    return Number.isFinite(room.tour.levels[i]) ? room.tour.levels[i] : 0;
  }
  return Number.isFinite(room.level) ? room.level : 0;
}

function clearTour(room) {
  if (room.tour) {
    clearTimeout(room.tour.capTimer);
    clearTimeout(room.tour.firstTimer);
    clearTimeout(room.tour.nextTimer);
  }
  room.tour = null;
}

function backToLobby(code, room) {
  clearTour(room);
  room.state = "lobby";
  room.inGame = new Set();
  room.players.forEach((p) => {
    p.ready = false;
    p.spectator = false;
  });
  io.to(code).emit("lobbyUpdate", lobbyData(room));
  room.players.forEach((p, id) => touch(id));
}

// ---------- tournament ----------
function startRound(code, room) {
  const t = room.tour;
  room.state = "playing";
  room.finished = new Set();
  room.order = [];
  room.roundOpen = true;
  const act = activeIds(room);
  room.inGame = new Set(act);
  clearTimeout(t.capTimer);
  clearTimeout(t.firstTimer);
  t.capTimer = setTimeout(() => endRound(code, room), 240000);
  room.players.forEach((p, id) => {
    const s = socketsById.get(id);
    if (s) s.emit("gameStart", { level: t.levels[t.round], mode: "tournament", monster: null, spectate: !!p.spectator });
  });
  io.to(code).emit("tourney", {
    phase: "round",
    round: t.round + 1,
    total: t.total,
  });
  room.players.forEach((p, id) => touch(id));
}

function endRound(code, room) {
  const t = room.tour;
  if (!t || !room.roundOpen) return;
  room.roundOpen = false;
  clearTimeout(t.capTimer);
  clearTimeout(t.firstTimer);

  const standings = activePlayers(room)
    .map((p) => ({
      id: p.id,
      name: p.username,
      pts: t.scores.get(p.id) || 0,
      delta: t.delta.get(p.id) || 0,
    }))
    .sort((a, b) => b.pts - a.pts);

  let place = 0,
    last = null;
  standings.forEach((r, i) => {
    if (r.pts !== last) {
      place = i + 1;
      last = r.pts;
    }
    r.place = place;
  });
  t.delta = new Map();

  const final = t.round + 1 >= t.total;
  io.to(code).emit("tourney", {
    phase: final ? "final" : "board",
    round: t.round + 1,
    total: t.total,
    standings,
  });

  if (final) {
    backToLobby(code, room);
    return;
  }
  // Do NOT auto-start the next round. The host presses NEXT ROUND when ready.
  t.round++;
}

// Monster round end
function endMonster(code, room, winner, text) {
  room.players.forEach((p, id) => {
    const isMonster = id === room.monster;
    const youWin = winner === "monster" ? isMonster : !isMonster;
    io.to(id).emit("roundEnd", {
      title: youWin ? "YOU WIN!" : "YOU LOSE",
      text,
    });
  });
  backToLobby(code, room);
}

// Coop: everyone must finish
function checkCoop(code, room) {
  if (room.state !== "playing" || room.mode !== "coop" || !room.finished) return;
  const active = activePlayers(room);
  if (active.length === 0) return;
  if (room.finished.size < active.length) return;
  io.to(code).emit("roundEnd", {
    title: "TEAMWORK WINS!",
    text: "EVERYONE MADE IT TO THE GOAL",
  });
  backToLobby(code, room);
}

function removePlayer(socket) {
  const code = socket.data.roomCode;
  const wasId = socket.id;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  if (!room) return;

  socket.leave(code);
  room.players.delete(socket.id);

  if (room.players.size === 0) {
    clearTour(room);
    rooms.delete(code);
    touch(wasId);
    return;
  }
  if (room.host === socket.id) {
    room.host = room.players.keys().next().value;
  }

  if (room.state === "playing") {
    if (room.mode === "monster") {
      if (socket.id === room.monster) {
        endMonster(code, room, "runners", "THE MONSTER LEFT THE GAME");
      } else if (room.runners) {
        room.runners.delete(socket.id);
        if (room.runners.size === 0) {
          endMonster(code, room, "monster", "THE MONSTER CAUGHT EVERYONE");
        }
      }
    } else if (room.mode === "tournament" && room.tour) {
      room.tour.scores.delete(socket.id);
      if (room.players.size < 2) {
        io.to(code).emit("tourney", { phase: "aborted" });
        backToLobby(code, room);
      } else if (
        room.roundOpen &&
        Array.from(room.players.keys()).every((id) => room.order.includes(id))
      ) {
        endRound(code, room);
      }
    } else if (
      room.players.size < 2 &&
      room.mode !== "team" &&
      room.mode !== "practice"
    ) {
      io.to(code).emit("roundEnd", {
        title: "ROUND OVER",
        text: "NOT ENOUGH PLAYERS LEFT",
      });
      backToLobby(code, room);
    } else if (room.mode === "coop") {
      room.finished && room.finished.delete(socket.id);
      checkCoop(code, room);
    }
  }
  if (room.inGame) room.inGame.delete(socket.id);
  io.to(code).emit("lobbyUpdate", lobbyData(room));
  touch(socket.id);
}

// ====================== SOCKET HANDLERS ======================
io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);
  socketsById.set(socket.id, socket);
  let lastChat = 0;
  let frTries = [];

  // ---------- Room creation / joining ----------
  socket.on("createRoom", async (data, callback) => {
    data = data || {};
    if (socket.data.roomCode) removePlayer(socket);
    const safeName = await cleanName(data.username);
    if (!socket.connected) return;

    const code = makeRoomCode();
    const room = {
      host: socket.id,
      mode: MODES.includes(data.mode) ? data.mode : "team",
      state: "lobby",
      players: new Map(),
    };
    room.players.set(socket.id, {
      id: socket.id,
      username: safeName,
      ready: false,
    });

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    callback?.({
      success: true,
      code,
      players: Array.from(room.players.values()),
    });
    touch(socket.id);
    console.log("Room created:", code);
  });

  socket.on("joinRoom", async (data, callback) => {
    data = data || {};
    const code = String(data.code || "").toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return callback?.({ success: false, error: "Room not found" });
    if (room.players.size >= 10) {
      return callback?.({ success: false, error: "Room is full" });
    }
    const wantSpectate = !!data.spectate;
    if (socket.data.roomCode && socket.data.roomCode !== code) {
      removePlayer(socket);
    }

    const safeName = await cleanName(data.username);
    if (!socket.connected || rooms.get(code) !== room || room.players.size >= 10)
      return;

    const spectateNow = !!(wantSpectate || (room.state === "playing" && room.mode !== "practice"));
    room.players.set(socket.id, {
      id: socket.id,
      username: safeName,
      ready: false,
      spectator: spectateNow,
    });
    socket.join(code);
    socket.data.roomCode = code;
    io.to(code).emit("lobbyUpdate", lobbyData(room));
    callback?.({ success: true, code, spectating: spectateNow });

    // Practice rooms can be joined mid-game
    if (room.state === "playing" && room.mode === "practice" && !spectateNow) {
      room.inGame && room.inGame.add(socket.id);
      socket.emit("gameStart", {
        level: room.level,
        mode: "practice",
        monster: null,
        spectate: false,
      });
    } else if (room.state === "playing" && spectateNow) {
      socket.emit("gameStart", {
        level: room.level,
        mode: room.mode,
        monster: room.monster || null,
        spectate: true,
      });
    }
    touch(socket.id);
    console.log("Player joined:", code, spectateNow ? "(spectator)" : "");
  });

  socket.on("setReady", (ready) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room && room.players.get(socket.id);
    if (!player || room.state !== "lobby" || player.spectator) return;
    player.ready = Boolean(ready);
    io.to(socket.data.roomCode).emit("lobbyUpdate", lobbyData(room));
  });

  socket.on("setSpectate", (on) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    const player = room && room.players.get(socket.id);
    if (!player) return;
    const want = Boolean(on);

    // Between rounds / in the lobby: just flip the flag (reflected in the next gameStart).
    if (room.state !== "playing") {
      player.spectator = want;
      if (want) player.ready = false;
      io.to(code).emit("lobbyUpdate", lobbyData(room));
      return;
    }
    if (!!player.spectator === want) return;

    if (want) {
      // Leave the round and watch everyone else.
      player.spectator = true;
      player.ready = false;
      if (room.inGame) room.inGame.delete(socket.id);
      if (room.finished) room.finished.delete(socket.id);
      if (room.runners) room.runners.delete(socket.id);
      if (room.order) room.order = room.order.filter((id) => id !== socket.id);
      io.to(code).emit("lobbyUpdate", lobbyData(room));
      socket.emit("gameStart", {
        level: currentLevel(room),
        mode: room.mode,
        monster: room.monster || null,
        spectate: true,
      });
      const active = activePlayers(room);
      if (room.mode === "monster" && room.monster === socket.id) {
        endMonster(code, room, "runners", "THE MONSTER LEFT THE GAME");
      } else if (room.mode === "monster" && room.runners && room.runners.size === 0) {
        endMonster(code, room, "monster", "THE MONSTER CAUGHT EVERYONE");
      } else if (room.mode === "tournament" && room.tour && room.roundOpen && active.length > 0 && active.every((p) => room.order.includes(p.id))) {
        endRound(code, room);
      } else if (room.mode === "coop") {
        checkCoop(code, room);
      } else if ((room.mode === "race" || room.mode === "team") && active.length === 0) {
        socket.emit("roundEnd", {
          title: "ROUND OVER",
          text: "NOBODY IS PLAYING RIGHT NOW",
        });
        backToLobby(code, room);
      }
      return;
    }

    // Back to playing: rejoin the round that is already running.
    player.spectator = false;
    player.ready = false;
    if (room.inGame) room.inGame.add(socket.id);
    if (room.mode === "tournament" && room.tour) {
      if (!room.tour.scores.has(socket.id)) room.tour.scores.set(socket.id, 0);
      if (room.order) room.order = room.order.filter((id) => id !== socket.id);
    }
    if (room.mode === "coop" && room.finished) room.finished.delete(socket.id);
    if (room.mode === "monster") {
      if (!room.monster || !room.players.has(room.monster) || room.players.get(room.monster).spectator) {
        room.monster = socket.id;
      }
      if (room.runners) {
        if (socket.id === room.monster) room.runners.delete(socket.id);
        else room.runners.add(socket.id);
      }
    }
    io.to(code).emit("lobbyUpdate", lobbyData(room));
    io.to(code).emit("toast", { text: (player.username || "A PLAYER").toUpperCase() + " JOINED THE GAME" });
    socket.emit("gameStart", {
      level: currentLevel(room),
      mode: room.mode,
      monster: room.monster || null,
      spectate: false,
    });
  });

  socket.on("setMode", (mode) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.host !== socket.id || room.state !== "lobby") return;
    if (!MODES.includes(mode)) return;
    room.mode = mode;
    io.to(code).emit("lobbyUpdate", lobbyData(room));
  });

  socket.on("startGame", (data, callback) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room)
      return callback?.({ success: false, error: "You are not in a room" });
    if (room.host !== socket.id)
      return callback?.({ success: false, error: "Only the host can start" });
    if (room.state !== "lobby")
      return callback?.({
        success: false,
        error: "A round is already running",
      });

    const mode = MODES.includes(room.mode) ? room.mode : "team";

    const active = activePlayers(room);
    if (mode !== "practice") {
      if (active.length < 2) {
        return callback?.({
          success: false,
          error: "You need at least 2 active players (spectators don't count)",
        });
      }
      if (!active.every((p) => p.ready)) {
        return callback?.({
          success: false,
          error: "Everyone playing must be ready first",
        });
      }
    }

    const lv = Math.max(
      0,
      Math.min(LAST_LEVEL, parseInt(data && data.level, 10) || 0)
    );
    room.state = "playing";
    room.level = lv;
    room.finished = new Set();
    room.inGame = new Set((mode === "practice" ? Array.from(room.players.keys()) : activeIds(room)));

    if (mode === "tournament") {
      const total = Math.max(
        2,
        Math.min(8, parseInt(data && data.rounds, 10) || 5)
      );
      room.tour = {
        round: 0,
        total,
        levels: Array.from({ length: total }, (_, k) =>
          Math.min(LAST_LEVEL, lv + k * 3)
        ),
        scores: new Map(activeIds(room).map((id) => [id, 0])),
        delta: new Map(),
      };
      startRound(code, room);
      callback?.({ success: true });
      console.log("Tournament started in", code, total, "rounds");
      return;
    }

    let monster = null;
    if (mode === "monster") {
      const ids = activeIds(room);
      monster = ids[Math.floor(Math.random() * ids.length)];
      room.monster = monster;
      room.runners = new Set(ids.filter((id) => id !== monster));
    }

    room.players.forEach((p, id) => {
      const s = socketsById.get(id);
      if (s) s.emit("gameStart", { level: lv, mode, monster, spectate: !!p.spectator });
    });
    room.players.forEach((p, id) => touch(id));
    callback?.({ success: true });
    console.log("Game started in", code, mode, "level", lv + 1);
  });

  // Host picks the next team level from the finish screen (no ready-check needed)
  socket.on("nextLevel", (data, callback) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room)
      return callback?.({ success: false, error: "You are not in a room" });
    if (room.host !== socket.id)
      return callback?.({ success: false, error: "Only the host can pick the next level" });
    if (room.state !== "lobby")
      return callback?.({ success: false, error: "A round is already running" });
    if (room.mode !== "team")
      return callback?.({ success: false, error: "This mode has no next level" });
    if (activePlayers(room).length < 2)
      return callback?.({ success: false, error: "You need at least 2 active players" });

    const lv = Math.max(0, Math.min(LAST_LEVEL, parseInt(data && data.level, 10) || 0));
    room.state = "playing";
    room.level = lv;
    room.finished = new Set();
    room.inGame = new Set(activeIds(room));
    room.players.forEach((p, id) => {
      const s = socketsById.get(id);
      if (s) s.emit("gameStart", { level: lv, mode: "team", monster: null, spectate: !!p.spectator });
    });
    room.players.forEach((p, id) => touch(id));
    callback?.({ success: true });
    console.log("Host picked next team level", lv + 1, "in", code);
  });

  // Host starts the next tournament round from the standings screen
  socket.on("nextRound", (callback) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room)
      return callback?.({ success: false, error: "You are not in a room" });
    if (room.host !== socket.id)
      return callback?.({ success: false, error: "Only the host can start the next round" });
    if (room.mode !== "tournament" || !room.tour)
      return callback?.({ success: false, error: "Not a tournament" });
    if (room.state !== "playing" || room.roundOpen)
      return callback?.({ success: false, error: "No round waiting" });
    if (activePlayers(room).length < 2)
      return callback?.({ success: false, error: "You need at least 2 active players" });

    clearTimeout(room.tour.nextTimer);
    startRound(code, room);
    callback?.({ success: true });
  });

  // ---------- Gameplay events ----------
  socket.on("pos", (d) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing" || !d) return;
    const num = (v) => (Number.isFinite(v) ? v : 0);
    socket.to(code).volatile.emit("pos", {
      id: socket.id,
      x: num(d.x),
      y: num(d.y),
      f: d.f < 0 ? -1 : 1,
      on: d.on ? 1 : 0,
      m: d.m ? 1 : 0,
      av: Math.max(0, Math.min(8, parseInt(d.av, 10) || 0)),
      dd: d.dd ? 1 : 0,
      pl: Math.max(0, Math.min(20, parseInt(d.pl, 10) || 0)),
      lv: Number.isInteger(d.lv)
        ? Math.max(0, Math.min(LAST_LEVEL, d.lv))
        : undefined,
    });
  });

  socket.on("finish", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing") return;
    if (room.mode === "monster" && socket.id === room.monster) return;

    const me = room.players.get(socket.id);
    const name = me ? me.username : "A player";

    if (room.mode === "practice") return;

    // Tournament
    if (room.mode === "tournament" && room.tour && room.roundOpen) {
      if (room.order.includes(socket.id)) return;
      const t = room.tour;
      room.order.push(socket.id);
      const place = room.order.length;
      const pts =
        POINTS[place - 1] !== undefined ? POINTS[place - 1] : 1;
      t.scores.set(socket.id, (t.scores.get(socket.id) || 0) + pts);
      t.delta.set(socket.id, pts);
      io.to(code).emit("toast", {
        text: name.toUpperCase() + " FINISHED #" + place + " (+" + pts + ")",
      });
      if (room.order.length >= activePlayers(room).length) {
        endRound(code, room);
      } else if (room.order.length === 1) {
        t.firstTimer = setTimeout(() => endRound(code, room), 40000);
        io.to(code).emit("toast", { text: "40 SECONDS LEFT!" });
      }
      return;
    }

    // Race
    if (room.mode === "race") {
      room.players.forEach((p, id) => {
        io.to(id).emit(
          "roundEnd",
          id === socket.id
            ? { title: "YOU WON THE RACE!", text: "FIRST TO THE GOAL" }
            : {
                title: "RACE OVER",
                text: name.toUpperCase() + " REACHED THE GOAL FIRST",
              }
        );
      });
      backToLobby(code, room);
      return;
    }

    // Monster
    if (room.mode === "monster") {
      endMonster(
        code,
        room,
        "runners",
        name.toUpperCase() + " ESCAPED TO THE GOAL"
      );
      return;
    }

    // Coop
    if (room.mode === "coop") {
      room.finished.add(socket.id);
      io.to(code).emit("toast", {
        text:
          name.toUpperCase() +
          " MADE IT (" +
          room.finished.size +
          "/" +
          room.players.size +
          ")",
      });
      checkCoop(code, room);
      return;
    }

    // Team mode – one player reached the goal, so the round is over.
    // Do NOT auto-load the next level: everyone stays on the finish screen and
    // the host chooses NEXT / RETRY / MENU from there.
    io.to(code).emit("teamDone", { by: name });
    backToLobby(code, room);
  });

  socket.on("caught", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing" || room.mode !== "monster") return;
    const meP = room.players.get(socket.id);
    if (!meP || meP.spectator) return;
    if (!room.runners || !room.runners.has(socket.id)) return;

    room.runners.delete(socket.id);
    const me = room.players.get(socket.id);
    io.to(code).emit("toast", {
      text:
        String(me ? me.username : "A player").toUpperCase() + " WAS CAUGHT!",
    });
    if (room.runners.size === 0) {
      endMonster(code, room, "monster", "THE MONSTER CAUGHT EVERYONE");
    }
  });

  // Avatar
  socket.on("setAvatar", (a) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    const me = room && room.players.get(socket.id);
    if (!me || !a) return;
    if (typeof a.d === "string" && /^[0-9a-f]{96}$/.test(a.d)) {
      me.avatar = { d: a.d };
    } else if (Number.isInteger(a.p) && a.p >= 0 && a.p <= 23) {
      me.avatar = { p: a.p };
    } else return;
    io.to(code).emit("lobbyUpdate", lobbyData(room));
  });

  // Chat
  socket.on("chat", async (text) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    const me = room && room.players.get(socket.id);
    if (!me || typeof text !== "string") return;

    const now = Date.now();
    if (now - lastChat < 700) return;
    lastChat = now;

    const clean = text
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    if (!clean) return;

    // Chat may contain up to 5 digits in a single message; names stay at 2.
    const verdict = await checkText(clean, null, null, "", 5);
    if (!verdict.ok) {
      socket.emit("chat", {
        name: "SYSTEM",
        text: "MESSAGE BLOCKED: " + verdict.reason,
      });
      return;
    }
    if (rooms.get(code) === room) {
      io.to(code).emit("chat", {
        name: String(me.username).slice(0, 15),
        text: clean,
      });
    }
  });

  socket.on("leaveGame", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing" || !room.inGame) return;
    room.inGame.delete(socket.id);
    if (room.inGame.size === 0) backToLobby(code, room);
  });

  // ---------- Friends system ----------
  const me = () => (socket.data.code ? byCode[socket.data.code] : null);

  socket.on("hello", async (d, cb) => {
    d = d || {};
    const sec = String(d.secret || "");
    if (!/^[0-9a-f]{32}$/.test(sec)) return cb?.({ ok: false });

    let p = profiles[sec];
    if (!p) {
      p = {
        code: newCode(),
        name: "Player",
        friends: [],
        incoming: [],
        outgoing: [],
        invitesOff: false,
      };
      profiles[sec] = p;
      byCode[p.code] = p;
    }

    if (typeof d.name === "string" && d.name.trim()) {
      p.name = await cleanName(d.name);
    }

    if (socket.data.code && socket.data.code !== p.code) {
      const old = online.get(socket.data.code);
      if (old) old.delete(socket);
    }

    socket.data.code = p.code;
    if (!online.has(p.code)) online.set(p.code, new Set());
    online.get(p.code).add(socket);

    saveData();
    cb?.(Object.assign({ ok: true }, friendView(p)));
    notifyFriendsOf(p);
  });

  socket.on("setName", async (name) => {
    const p = me();
    if (!p || typeof name !== "string" || !name.trim()) return;
    p.name = await cleanName(name);
    saveData();
    sendFriends(p.code);
    notifyFriendsOf(p);
  });

  socket.on("setInvites", (off) => {
    const p = me();
    if (!p) return;
    p.invitesOff = Boolean(off);
    saveData();
    sendFriends(p.code);
  });

  socket.on("invite", (d, cb) => {
    const p = me();
    if (!p)
      return cb?.({ ok: false, error: "Not connected yet. Try again." });
    const t = byCode[normCode(d && d.code)];
    if (!t) return cb?.({ ok: false, error: "No player has that code." });
    if (!p.friends.includes(t.code))
      return cb?.({ ok: false, error: "You can only invite friends." });
    if (t.invitesOff)
      return cb?.({ ok: false, error: "They have invites turned off." });

    const code = socket.data.roomCode;
    const room = code && rooms.get(code);
    if (!room || room.state !== "lobby")
      return cb?.({ ok: false, error: "Create or join a room first." });

    const now = Date.now();
    const key = p.code + ">" + t.code;
    if (now - (inviteCooldown.get(key) || 0) < 15000)
      return cb?.({
        ok: false,
        error: "Already invited. Give them a moment.",
      });
    inviteCooldown.set(key, now);

    const set = online.get(t.code);
    if (!set || set.size === 0)
      return cb?.({ ok: false, error: "They are not online." });
    set.forEach((s) => s.emit("invite", { from: p.name, room: code }));
    cb?.({ ok: true });
  });

  socket.on("friendRequest", (d, cb) => {
    const p = me();
    if (!p)
      return cb?.({ ok: false, error: "Not connected yet. Try again." });

    const now = Date.now();
    frTries = frTries.filter((t) => now - t < 60000);
    if (frTries.length >= 10) {
      return cb?.({
        ok: false,
        error: "Slow down. Try again in a minute.",
      });
    }
    frTries.push(now);

    const t = byCode[normCode(d && d.code)];
    if (!t) return cb?.({ ok: false, error: "No player has that code." });
    if (t.code === p.code)
      return cb?.({ ok: false, error: "That is your own code." });
    if (p.friends.includes(t.code))
      return cb?.({ ok: false, error: "You are already friends." });
    if (p.outgoing.includes(t.code))
      return cb?.({ ok: false, error: "Request already sent." });
    if (
      p.friends.length >= 50 ||
      p.outgoing.length >= 20 ||
      t.incoming.length >= 30
    ) {
      return cb?.({ ok: false, error: "Friend list is full." });
    }

    // Add to outgoing / incoming
    p.outgoing.push(t.code);
    t.incoming.push(p.code);
    saveData();
    sendFriends(p.code);
    sendFriends(t.code);
    cb?.({ ok: true });
  });

  socket.on("acceptFriend", (d, cb) => {
    const p = me();
    if (!p) return cb?.({ ok: false });
    const code = normCode(d && d.code);
    const t = byCode[code];
    if (!t || !p.incoming.includes(code))
      return cb?.({ ok: false, error: "No pending request." });

    // Mutual friendship
    p.incoming = p.incoming.filter((c) => c !== code);
    t.outgoing = t.outgoing.filter((c) => c !== p.code);
    if (!p.friends.includes(code)) p.friends.push(code);
    if (!t.friends.includes(p.code)) t.friends.push(p.code);

    saveData();
    sendFriends(p.code);
    sendFriends(t.code);
    cb?.({ ok: true });
  });

  socket.on("declineFriend", (d, cb) => {
    const p = me();
    if (!p) return cb?.({ ok: false });
    const code = normCode(d && d.code);
    const t = byCode[code];
    if (!t) return cb?.({ ok: false });

    p.incoming = p.incoming.filter((c) => c !== code);
    t.outgoing = t.outgoing.filter((c) => c !== p.code);
    saveData();
    sendFriends(p.code);
    sendFriends(t.code);
    cb?.({ ok: true });
  });

  socket.on("removeFriend", (d, cb) => {
    const p = me();
    if (!p) return cb?.({ ok: false });
    const code = normCode(d && d.code);
    const t = byCode[code];
    if (!t) return cb?.({ ok: false });

    p.friends = p.friends.filter((c) => c !== code);
    t.friends = t.friends.filter((c) => c !== p.code);
    saveData();
    sendFriends(p.code);
    sendFriends(t.code);
    cb?.({ ok: true });
  });

  socket.on("cancelRequest", (d, cb) => {
    const p = me();
    if (!p) return cb?.({ ok: false });
    const code = normCode(d && d.code);
    const t = byCode[code];
    if (!t) return cb?.({ ok: false });

    p.outgoing = p.outgoing.filter((c) => c !== code);
    t.incoming = t.incoming.filter((c) => c !== p.code);
    saveData();
    sendFriends(p.code);
    sendFriends(t.code);
    cb?.({ ok: true });
  });

  // Older cached lobby builds used these event names; keep them working.
  socket.on("friendRespond", (d, cb) => {
    d = d || {};
    const p = me();
    if (!p) return cb?.({ ok: false });
    const code = normCode(d.code);
    const t = byCode[code];
    if (!t || !p.incoming.includes(code))
      return cb?.({ ok: false, error: "No pending request." });

    p.incoming = p.incoming.filter((c) => c !== code);
    t.outgoing = t.outgoing.filter((c) => c !== p.code);
    if (d.accept) {
      if (!p.friends.includes(code)) p.friends.push(code);
      if (!t.friends.includes(p.code)) t.friends.push(p.code);
    }
    saveData();
    sendFriends(p.code);
    sendFriends(t.code);
    cb?.({ ok: true });
  });

  socket.on("friendRemove", (d, cb) => {
    const p = me();
    if (!p) return cb?.({ ok: false });
    const code = normCode(d && d.code);
    const t = byCode[code];
    if (!t) return cb?.({ ok: false });

    p.friends = p.friends.filter((c) => c !== code);
    t.friends = t.friends.filter((c) => c !== p.code);
    saveData();
    sendFriends(p.code);
    sendFriends(t.code);
    cb?.({ ok: true });
  });

  // ---------- Disconnect ----------
  socket.on("disconnect", () => {
    console.log("Player disconnected:", socket.id);
    socketsById.delete(socket.id);

    // Remove from online set
    if (socket.data.code) {
      const set = online.get(socket.data.code);
      if (set) {
        set.delete(socket);
        if (set.size === 0) online.delete(socket.data.code);
      }
      touch(socket.id); // refresh friends
    }

    removePlayer(socket);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
