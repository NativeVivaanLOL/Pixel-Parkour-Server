const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
app.use(express.static("public"));
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*"
  }
});

const rooms = new Map();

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
    mode: room.mode,
    players: Array.from(room.players.values())
  };
}

io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);

  socket.on("createRoom", ({ username, mode }, callback) => {
    const code = makeRoomCode();

    const room = {
      host: socket.id,
      mode: mode || "solo",
      state: "lobby",
      players: new Map()
    };

    room.players.set(socket.id, {
      id: socket.id,
      username: username || "Player",
      ready: false
    });

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;

    callback?.({
      success: true,
      code,
      players: Array.from(room.players.values())
    });

    console.log("Room created:", code);
  });

  socket.on("joinRoom", ({ code, username }, callback) => {
    const room = rooms.get(code);

    if (!room) {
      return callback?.({ success: false, error: "Room not found" });
    }

    if (room.players.size >= 10) {
      return callback?.({ success: false, error: "Room is full" });
    }

    room.players.set(socket.id, {
      id: socket.id,
      username: username || "Player",
      ready: false
    });

    socket.join(code);
    socket.data.roomCode = code;

    io.to(code).emit("lobbyUpdate", lobbyData(room));

    callback?.({ success: true, code });

    console.log("Player joined:", code);
  });

  socket.on("setReady", (ready) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return;

    const player = room.players.get(socket.id);
    if (!player) return;

    player.ready = Boolean(ready);

    io.to(code).emit("lobbyUpdate", lobbyData(room));
  });

  // ---------- NEW: team round ----------

  // The host starts the round. Needs 2+ players and everyone ready.
  socket.on("startGame", ({ level }, callback) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return callback?.({ success: false, error: "You are not in a room" });
    if (room.host !== socket.id) return callback?.({ success: false, error: "Only the host can start" });
    if (room.players.size < 2) return callback?.({ success: false, error: "You need at least 2 players" });

    const everyoneReady = Array.from(room.players.values()).every(p => p.ready);
    if (!everyoneReady) return callback?.({ success: false, error: "Everyone must be ready first" });

    const lv = Math.max(0, Math.min(21, parseInt(level, 10) || 0));
    room.state = "playing";
    io.to(code).emit("gameStart", { level: lv, mode: "team" });
    callback?.({ success: true });

    console.log("Game started in", code, "level", lv + 1);
  });

  // Each player sends their position. The server passes it to everyone else.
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
      av: Math.max(0, Math.min(7, parseInt(d.av, 10) || 0)),
      dd: d.dd ? 1 : 0
    });
  });

  // The first player to reach the goal finishes the level for the whole team.
  socket.on("finish", ({ time }) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.state !== "playing") return;

    room.state = "lobby";
    room.players.forEach(p => { p.ready = false; });

    const me = room.players.get(socket.id);
    io.to(code).emit("teamDone", {
      by: me ? me.username : "A player",
      time: Number(time) || 0
    });
    io.to(code).emit("lobbyUpdate", lobbyData(room));

    console.log("Team finished in", code);
  });

  // ---------- end of NEW ----------

  socket.on("disconnect", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return;

    room.players.delete(socket.id);

    if (room.players.size === 0) {
      rooms.delete(code);
    } else {
      if (room.host === socket.id) {
        room.host = room.players.keys().next().value;
      }

      io.to(code).emit("lobbyUpdate", lobbyData(room));
    }

    console.log("Player disconnected:", socket.id);
  });
});

app.get("/", (req, res) => {
  res.send("Pixel Parkour Online server is running!");
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Pixel Parkour server running on port ${PORT}`);
});