const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { checkText, cleanName } = require("./filter");

const app = express();
app.use(express.static("public"));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const rooms = new Map();
const MODES = ["team", "race", "monster", "coop"];
const LAST_LEVEL = 31; // 32 levels: 0..31 (22 normal + 10 hard)

function makeRoomCode() {
  let code;
  do { code = "PK" + Math.floor(1000 + Math.random() * 9000); } while (rooms.has(code));
  return code;
}

function lobbyData(room) {
  return {
    host: room.host,
    mode: MODES.includes(room.mode) ? room.mode : "team",
    players: Array.from(room.players.values())
  };
}

function backToLobby(code, room) {
  room.state = "lobby";
  room.players.forEach(p => { p.ready = false; });
  io.to(code).emit("lobbyUpdate", lobbyData(room));
}

// Ends a Monster round. winner is "monster" or "runners".
function endMonster(code, room, winner, text) {
  room.players.forEach((p, id) => {
    const isMonster = id === room.monster;
    const youWin = winner === "monster" ? isMonster : !isMonster;
    io.to(id).emit("roundEnd", { title: youWin ? "YOU WIN!" : "YOU LOSE", text });
  });
  backToLobby(code, room);
}

// Coop round is over when every player reached the goal.
function checkCoop(code, room) {
  if (room.state !== "playing" || room.mode !== "coop" || !room.finished) return;
  if (room.finished.size < room.players.size) return;
  io.to(code).emit("roundEnd", { title: "TEAMWORK WINS!", text: "EVERYONE MADE IT TO THE GOAL" });
  backToLobby(code, room);
}

function removePlayer(socket) {
  const code = socket.data.roomCode;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  if (!room) return;

  socket.leave(code);
  room.players.delete(socket.id);

  if (room.players.size === 0) { rooms.delete(code); return; }
  if (room.host === socket.id) room.host = room.players.keys().next().value;

  if (room.state === "playing") {
    if (room.mode === "monster") {
      if (socket.id === room.monster) endMonster(code, room, "runners", "THE MONSTER LEFT THE GAME");
      else if (room.runners) {
        room.runners.delete(socket.id);
        if (room.runners.size === 0) endMonster(code, room, "monster", "THE MONSTER CAUGHT EVERYONE");
      }
    } else if (room.players.size < 2 && room.mode !== "team") {
      io.to(code).emit("roundEnd", { title: "ROUND OVER", text: "NOT ENOUGH PLAYERS LEFT" });
      backToLobby(code, room);
    } else if (room.mode === "coop") {
      room.finished && room.finished.delete(socket.id);
      checkCoop(code, room);
    }
  }
  io.to(code).emit("lobbyUpdate", lobbyData(room));
}

io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);
  let lastChat = 0;

  socket.on("createRoom", (data, callback) => {
    data = data || {};
    if (socket.data.roomCode) removePlayer(socket);
    const code = makeRoomCode();
    const room = {
      host: socket.id,
      mode: MODES.includes(data.mode) ? data.mode : "team",
      state: "lobby",
      players: new Map()
    };
    room.players.set(socket.id, { id: socket.id, username: cleanName(data.username), ready: false });

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    callback?.({ success: true, code, players: Array.from(room.players.values()) });
    console.log("Room created:", code);
  });

  socket.on("joinRoom", (data, callback) => {
    data = data || {};
    const code = String(data.code || "").toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return callback?.({ success: false, error: "Room not found" });
    if (room.state === "playing") return callback?.({ success: false, error: "A round is in progress. Try again soon." });
    if (room.players.size >= 10) return callback?.({ success: false, error: "Room is full" });
    if (socket.data.roomCode && socket.data.roomCode !== code) removePlayer(socket);

    room.players.set(socket.id, { id: socket.id, username: cleanName(data.username), ready: false });
    socket.join(code);
    socket.data.roomCode = code;
    io.to(code).emit("lobbyUpdate", lobbyData(room));
    callback?.({ success: true, code });
    console.log("Player joined:", code);
  });

  socket.on("setReady", (ready) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room && room.players.get(socket.id);
    if (!player || room.state !== "lobby") return;
    player.ready = Boolean(ready);
    io.to(socket.data.roomCode).emit("lobbyUpdate", lobbyData(room));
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
    if (!room) return callback?.({ success: false, error: "You are not in a room" });
    if (room.host !== socket.id) return callback?.({ success: false, error: "Only the host can start" });
    if (room.state !== "lobby") return callback?.({ success: false, error: "A round is already running" });
    if (room.players.size < 2) return callback?.({ success: false, error: "You need at least 2 players" });
    if (!Array.from(room.players.values()).every(p => p.ready)) {
      return callback?.({ success: false, error: "Everyone must be ready first" });
    }

    const mode = MODES.includes(room.mode) ? room.mode : "team";
    const lv = Math.max(0, Math.min(LAST_LEVEL, parseInt(data && data.level, 10) || 0));
    room.state = "playing";
    room.level = lv;
    room.finished = new Set();

    let monster = null;
    if (mode === "monster") {
      const ids = Array.from(room.players.keys());
      monster = ids[Math.floor(Math.random() * ids.length)];
      room.monster = monster;
      room.runners = new Set(ids.filter(id => id !== monster));
    }

    io.to(code).emit("gameStart", { level: lv, mode, monster });
    callback?.({ success: true });
    console.log("Game started in", code, mode, "level", lv + 1);
  });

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
      pl: Math.max(0, Math.min(20, parseInt(d.pl, 10) || 0)) // coop: which pad this player stands on
    });
  });

  socket.on("finish", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing") return;
    if (room.mode === "monster" && socket.id === room.monster) return;

    const me = room.players.get(socket.id);
    const name = me ? me.username : "A player";

    if (room.mode === "race") {
      room.players.forEach((p, id) => {
        io.to(id).emit("roundEnd", id === socket.id
          ? { title: "YOU WON THE RACE!", text: "FIRST TO THE GOAL" }
          : { title: "RACE OVER", text: name.toUpperCase() + " REACHED THE GOAL FIRST" });
      });
      backToLobby(code, room);
      return;
    }

    if (room.mode === "monster") {
      endMonster(code, room, "runners", name.toUpperCase() + " ESCAPED TO THE GOAL");
      return;
    }

    // COOP: everyone has to make it. Players open gates for each other.
    if (room.mode === "coop") {
      room.finished.add(socket.id);
      io.to(code).emit("toast", { text: name.toUpperCase() + " MADE IT (" + room.finished.size + "/" + room.players.size + ")" });
      checkCoop(code, room);
      return;
    }

    // TEAM: first one to the goal finishes the level for everyone, then next level.
    io.to(code).emit("teamDone", { by: name });
    backToLobby(code, room);
    const finishedLevel = room.level;
    setTimeout(() => {
      if (rooms.get(code) !== room || room.state !== "lobby" || room.players.size === 0) return;
      if (finishedLevel >= LAST_LEVEL) return;
      room.level = finishedLevel + 1;
      room.state = "playing";
      room.finished = new Set();
      io.to(code).emit("gameStart", { level: room.level, mode: "team" });
    }, 4000);
  });

  socket.on("caught", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing" || room.mode !== "monster") return;
    if (!room.runners || !room.runners.has(socket.id)) return;

    room.runners.delete(socket.id);
    const me = room.players.get(socket.id);
    io.to(code).emit("toast", { text: String(me ? me.username : "A player").toUpperCase() + " WAS CAUGHT!" });
    if (room.runners.size === 0) endMonster(code, room, "monster", "THE MONSTER CAUGHT EVERYONE");
  });

  // Avatar: a preset (0-7) or a custom drawing (96 hex characters)
  socket.on("setAvatar", (a) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    const me = room && room.players.get(socket.id);
    if (!me || !a) return;
    if (typeof a.d === "string" && /^[0-9a-f]{96}$/.test(a.d)) me.avatar = { d: a.d };
    else if (Number.isInteger(a.p) && a.p >= 0 && a.p <= 7) me.avatar = { p: a.p };
    else return;
    io.to(code).emit("lobbyUpdate", lobbyData(room));
  });

  // Chat: filtered on the server. Blocked messages are only shown back to the sender.
  socket.on("chat", (text) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    const me = room && room.players.get(socket.id);
    if (!me || typeof text !== "string") return;

    const now = Date.now();
    if (now - lastChat < 700) return;
    lastChat = now;

    const clean = text.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!clean) return;

    const verdict = checkText(clean);
    if (!verdict.ok) {
      socket.emit("chat", { name: "SYSTEM", text: "MESSAGE BLOCKED: " + verdict.reason });
      return;
    }
    io.to(code).emit("chat", { name: String(me.username).slice(0, 15), text: clean });
  });

  socket.on("disconnect", () => {
    removePlayer(socket);
    console.log("Player disconnected:", socket.id);
  });
});

app.get("/health", (req, res) => res.send("Pixel Parkour Online server is running!"));

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => console.log(`Pixel Parkour server running on port ${PORT}`));
