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
const POINTS = [10, 7, 5, 4, 3, 2, 1, 1, 1, 1]; // tournament points by finishing place

// ---------- profiles + friends (saved in players.json - keep it OUT of git, it holds private ids) ----------
const DATA_FILE = process.env.PP_DATA || "players.json";
let profiles = {};          // private secret -> profile
const byCode = {};          // public friend code -> profile
const online = new Map();   // friend code -> Set of sockets
const socketsById = new Map();
const inviteCooldown = new Map();

try { profiles = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch (e) { profiles = {}; }
for (const sec of Object.keys(profiles)) byCode[profiles[sec].code] = profiles[sec];

// Saved safely: write a temp file, then rename it over the real one (so a crash can never leave a half-written file)
let saveTimer = null, writing = false, dirty = false;
function flushData() {
  if (writing) { dirty = true; return; }
  writing = true;
  const tmp = DATA_FILE + ".tmp";
  fs.writeFile(tmp, JSON.stringify(profiles), (err) => {
    if (err) { writing = false; return; }
    fs.rename(tmp, DATA_FILE, () => { writing = false; if (dirty) { dirty = false; flushData(); } });
  });
}
function saveData() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushData, 1000);
}

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alike letters
function newCode() {
  let c;
  do { c = Array.from({ length: 8 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join(""); } while (byCode[c]);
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
  const pick = (c) => ({ code: c, name: byCode[c] ? byCode[c].name : "?" });
  return {
    me: { code: p.code, name: p.name, invitesOff: !!p.invitesOff },
    friends: p.friends.filter(c => byCode[c]).map(c => Object.assign(pick(c), { status: statusOf(c), online: statusOf(c) !== "OFFLINE" })),
    incoming: p.incoming.filter(c => byCode[c]).map(pick),
    outgoing: p.outgoing.filter(c => byCode[c]).map(pick)
  };
}
function sendFriends(code) {
  const p = byCode[code], set = online.get(code);
  if (!p || !set) return;
  const view = friendView(p);
  set.forEach(s => s.emit("friendsUpdate", view));
}
function notifyFriendsOf(p) { p.friends.forEach(sendFriends); }
function touch(socketId) {            // somebody's status changed: refresh their friends' lists
  const s = socketsById.get(socketId);
  const p = s && s.data.code && byCode[s.data.code];
  if (p) { notifyFriendsOf(p); sendFriends(p.code); }
}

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

function clearTour(room) {
  if (room.tour) { clearTimeout(room.tour.capTimer); clearTimeout(room.tour.firstTimer); clearTimeout(room.tour.nextTimer); }
  room.tour = null;
}

function backToLobby(code, room) {
  clearTour(room);
  room.state = "lobby";
  room.inGame = new Set();
  room.players.forEach(p => { p.ready = false; });
  io.to(code).emit("lobbyUpdate", lobbyData(room));
  room.players.forEach((p, id) => touch(id));
}

// ---------- tournament: several races, points for finishing place ----------
function startRound(code, room) {
  const t = room.tour;
  room.state = "playing";
  room.finished = new Set();
  room.order = [];
  room.roundOpen = true;
  room.inGame = new Set(room.players.keys());
  clearTimeout(t.capTimer);
  clearTimeout(t.firstTimer);
  t.capTimer = setTimeout(() => endRound(code, room), 240000);
  io.to(code).emit("gameStart", { level: t.levels[t.round], mode: "tournament", monster: null });
  io.to(code).emit("tourney", { phase: "round", round: t.round + 1, total: t.total });
  room.players.forEach((p, id) => touch(id));
}

function endRound(code, room) {
  const t = room.tour;
  if (!t || !room.roundOpen) return;
  room.roundOpen = false;
  clearTimeout(t.capTimer);
  clearTimeout(t.firstTimer);

  const standings = Array.from(room.players.values()).map(p => ({
    id: p.id, name: p.username, pts: t.scores.get(p.id) || 0, delta: t.delta.get(p.id) || 0
  })).sort((a, b) => b.pts - a.pts);
  let place = 0, last = null;
  standings.forEach((r, i) => { if (r.pts !== last) { place = i + 1; last = r.pts; } r.place = place; });
  t.delta = new Map();

  const final = t.round + 1 >= t.total;
  io.to(code).emit("tourney", { phase: final ? "final" : "board", round: t.round + 1, total: t.total, standings });
  if (final) { backToLobby(code, room); return; }
  t.round++;
  t.nextTimer = setTimeout(() => {
    if (rooms.get(code) === room && room.tour === t && room.state === "playing" && room.players.size >= 2) startRound(code, room);
  }, 8000);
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
  const wasId = socket.id;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  if (!room) return;

  socket.leave(code);
  room.players.delete(socket.id);

  if (room.players.size === 0) { clearTour(room); rooms.delete(code); touch(wasId); return; }
  if (room.host === socket.id) room.host = room.players.keys().next().value;

  if (room.state === "playing") {
    if (room.mode === "monster") {
      if (socket.id === room.monster) endMonster(code, room, "runners", "THE MONSTER LEFT THE GAME");
      else if (room.runners) {
        room.runners.delete(socket.id);
        if (room.runners.size === 0) endMonster(code, room, "monster", "THE MONSTER CAUGHT EVERYONE");
      }
    } else if (room.mode === "tournament" && room.tour) {
      room.tour.scores.delete(socket.id);
      if (room.players.size < 2) {
        io.to(code).emit("tourney", { phase: "aborted" });
        backToLobby(code, room);
      } else if (room.roundOpen && Array.from(room.players.keys()).every(id => room.order.includes(id))) {
        endRound(code, room);
      }
    } else if (room.players.size < 2 && room.mode !== "team" && room.mode !== "practice") {
      io.to(code).emit("roundEnd", { title: "ROUND OVER", text: "NOT ENOUGH PLAYERS LEFT" });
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

io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);
  socketsById.set(socket.id, socket);
  let lastChat = 0;
  let frTries = [];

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
    touch(socket.id);
    console.log("Room created:", code);
  });

  socket.on("joinRoom", (data, callback) => {
    data = data || {};
    const code = String(data.code || "").toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return callback?.({ success: false, error: "Room not found" });
    if (room.state === "playing" && room.mode !== "practice") return callback?.({ success: false, error: "A round is in progress. Try again soon." });
    if (room.players.size >= 10) return callback?.({ success: false, error: "Room is full" });
    if (socket.data.roomCode && socket.data.roomCode !== code) removePlayer(socket);

    room.players.set(socket.id, { id: socket.id, username: cleanName(data.username), ready: false });
    socket.join(code);
    socket.data.roomCode = code;
    io.to(code).emit("lobbyUpdate", lobbyData(room));
    callback?.({ success: true, code });
    if (room.state === "playing" && room.mode === "practice") {   // practice rooms can be joined any time
      room.inGame && room.inGame.add(socket.id);
      socket.emit("gameStart", { level: room.level, mode: "practice", monster: null });
    }
    touch(socket.id);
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
    const mode = MODES.includes(room.mode) ? room.mode : "team";
    if (mode !== "practice") {
      if (room.players.size < 2) return callback?.({ success: false, error: "You need at least 2 players" });
      if (!Array.from(room.players.values()).every(p => p.ready)) {
        return callback?.({ success: false, error: "Everyone must be ready first" });
      }
    }
    const lv = Math.max(0, Math.min(LAST_LEVEL, parseInt(data && data.level, 10) || 0));
    room.state = "playing";
    room.level = lv;
    room.finished = new Set();
    room.inGame = new Set(room.players.keys());

    if (mode === "tournament") {
      const total = Math.max(2, Math.min(8, parseInt(data && data.rounds, 10) || 5));
      room.tour = {
        round: 0, total,
        levels: Array.from({ length: total }, (_, k) => Math.min(LAST_LEVEL, lv + k * 3)),
        scores: new Map(Array.from(room.players.keys()).map(id => [id, 0])),
        delta: new Map()
      };
      startRound(code, room);
      callback?.({ success: true });
      console.log("Tournament started in", code, total, "rounds");
      return;
    }

    let monster = null;
    if (mode === "monster") {
      const ids = Array.from(room.players.keys());
      monster = ids[Math.floor(Math.random() * ids.length)];
      room.monster = monster;
      room.runners = new Set(ids.filter(id => id !== monster));
    }

    io.to(code).emit("gameStart", { level: lv, mode, monster });
    room.players.forEach((p, id) => touch(id));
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
      pl: Math.max(0, Math.min(20, parseInt(d.pl, 10) || 0)), // coop: which pad this player stands on
      lv: Number.isInteger(d.lv) ? Math.max(0, Math.min(LAST_LEVEL, d.lv)) : undefined // practice: which level they are on
    });
  });

  socket.on("finish", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing") return;
    if (room.mode === "monster" && socket.id === room.monster) return;

    const me = room.players.get(socket.id);
    const name = me ? me.username : "A player";

    if (room.mode === "practice") return; // practice has no winners

    if (room.mode === "tournament" && room.tour && room.roundOpen) {
      if (room.order.includes(socket.id)) return;
      const t = room.tour;
      room.order.push(socket.id);
      const place = room.order.length;
      const pts = POINTS[place - 1] !== undefined ? POINTS[place - 1] : 1;
      t.scores.set(socket.id, (t.scores.get(socket.id) || 0) + pts);
      t.delta.set(socket.id, pts);
      io.to(code).emit("toast", { text: name.toUpperCase() + " FINISHED #" + place + " (+" + pts + ")" });
      if (room.order.length >= room.players.size) endRound(code, room);
      else if (room.order.length === 1) {
        t.firstTimer = setTimeout(() => endRound(code, room), 40000);
        io.to(code).emit("toast", { text: "40 SECONDS LEFT!" });
      }
      return;
    }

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

  // A player left the game screen (MENU). When nobody is left in the game, the room goes back to the lobby.
  socket.on("leaveGame", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing" || !room.inGame) return;
    room.inGame.delete(socket.id);
    if (room.inGame.size === 0) backToLobby(code, room);
  });

  // ---------- friends ----------
  const me = () => (socket.data.code ? byCode[socket.data.code] : null);

  socket.on("hello", (d, cb) => {
    d = d || {};
    const sec = String(d.secret || "");
    if (!/^[0-9a-f]{32}$/.test(sec)) return cb?.({ ok: false });
    let p = profiles[sec];
    if (!p) {
      p = { code: newCode(), name: "Player", friends: [], incoming: [], outgoing: [], invitesOff: false };
      profiles[sec] = p;
      byCode[p.code] = p;
    }
    if (typeof d.name === "string" && d.name.trim()) p.name = cleanName(d.name);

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

  socket.on("setName", (name) => {
    const p = me();
    if (!p || typeof name !== "string" || !name.trim()) return;
    p.name = cleanName(name);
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

  socket.on("friendRequest", (d, cb) => {
    const p = me();
    if (!p) return cb?.({ ok: false, error: "Not connected yet. Try again." });
    const now = Date.now();
    frTries = frTries.filter(t => now - t < 60000);
    if (frTries.length >= 10) return cb?.({ ok: false, error: "Slow down. Try again in a minute." });
    frTries.push(now);

    const t = byCode[normCode(d && d.code)];
    if (!t) return cb?.({ ok: false, error: "No player has that code." });
    if (t.code === p.code) return cb?.({ ok: false, error: "That is your own code." });
    if (p.friends.includes(t.code)) return cb?.({ ok: false, error: "You are already friends." });
    if (p.outgoing.includes(t.code)) return cb?.({ ok: false, error: "Request already sent." });
    if (p.friends.length >= 50 || p.outgoing.length >= 20 || t.incoming.length >= 30) return cb?.({ ok: false, error: "Friend list is full." });

    if (p.incoming.includes(t.code)) {            // they already asked you: become friends right away
      p.incoming = p.incoming.filter(c => c !== t.code);
      t.outgoing = t.outgoing.filter(c => c !== p.code);
      p.friends.push(t.code); t.friends.push(p.code);
    } else {
      p.outgoing.push(t.code); t.incoming.push(p.code);
    }
    saveData(); sendFriends(p.code); sendFriends(t.code);
    cb?.({ ok: true });
  });

  socket.on("friendRespond", (d, cb) => {
    const p = me();
    const t = p && byCode[normCode(d && d.code)];
    if (!p || !t || !p.incoming.includes(t.code)) return cb?.({ ok: false });
    p.incoming = p.incoming.filter(c => c !== t.code);
    t.outgoing = t.outgoing.filter(c => c !== p.code);
    if (d.accept && p.friends.length < 50 && t.friends.length < 50) { p.friends.push(t.code); t.friends.push(p.code); }
    saveData(); sendFriends(p.code); sendFriends(t.code);
    cb?.({ ok: true });
  });

  socket.on("friendRemove", (d) => {
    const p = me();
    const t = p && byCode[normCode(d && d.code)];
    if (!p || !t) return;
    for (const [a, b] of [[p, t], [t, p]]) {
      a.friends = a.friends.filter(c => c !== b.code);
      a.incoming = a.incoming.filter(c => c !== b.code);
      a.outgoing = a.outgoing.filter(c => c !== b.code);
    }
    saveData(); sendFriends(p.code); sendFriends(t.code);
  });

  // Invite an online friend to the room you are in
  socket.on("invite", (d, cb) => {
    const p = me();
    const t = p && byCode[normCode(d && d.code)];
    const room = rooms.get(socket.data.roomCode);
    if (!p || !t || !p.friends.includes(t.code) || !t.friends.includes(p.code)) return cb?.({ ok: false, error: "You can only invite friends." });
    if (!room) return cb?.({ ok: false, error: "Join or create a room first." });
    if (room.state === "playing" && room.mode !== "practice") return cb?.({ ok: false, error: "A round is in progress." });
    if (room.players.size >= 10) return cb?.({ ok: false, error: "Room is full." });
    const set = online.get(t.code);
    if (!set || set.size === 0) return cb?.({ ok: false, error: "They are offline." });
    if (t.invitesOff) return cb?.({ ok: false, error: "They are not taking invites right now." });
    for (const s of set) if (s.data.roomCode === socket.data.roomCode) return cb?.({ ok: false, error: "They are already in your room." });

    const key = p.code + ">" + t.code, now = Date.now();
    if (now - (inviteCooldown.get(key) || 0) < 8000) return cb?.({ ok: false, error: "Wait a few seconds before inviting again." });
    inviteCooldown.set(key, now);

    set.forEach(s => s.emit("invite", { from: p.name, room: socket.data.roomCode }));
    cb?.({ ok: true });
  });

  socket.on("disconnect", () => {
    const code = socket.data.code;
    if (code && online.get(code)) {
      online.get(code).delete(socket);
      if (online.get(code).size === 0) online.delete(code);
    }
    socketsById.delete(socket.id);
    removePlayer(socket);
    if (code && byCode[code]) notifyFriendsOf(byCode[code]);
    console.log("Player disconnected:", socket.id);
  });
});

app.get("/health", (req, res) => res.send("Pixel Parkour Online server is running!"));

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => console.log(`Pixel Parkour server running on port ${PORT}`));
