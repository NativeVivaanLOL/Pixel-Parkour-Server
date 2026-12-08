// Pixel Parkour - friends (by code), invites, and the tournament scoreboard
(function () {
  if (typeof socket === "undefined" || !socket || typeof socket.on !== "function") { console.warn('social.js: socket unavailable (static/offline build)'); return; }
  // Your private id. It never leaves your browser except to the game server, and is never shown to anyone.
  const KEY = "pp-secret";
  let secret = "";
  try { secret = localStorage.getItem(KEY) || ""; } catch (e) {}
  if (!/^[0-9a-f]{32}$/.test(secret)) {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    secret = Array.from(a, b => b.toString(16).padStart(2, "0")).join("");
    try { localStorage.setItem(KEY, secret); } catch (e) {}
  }

  const $ = id => document.getElementById(id);
  const nameEl = $("name"), roomEl = $("room");
  const inRoom = () => roomEl.textContent.startsWith("Room code");
  const fmt = c => (c ? c.slice(0, 4) + "-" + c.slice(4) : "........");

  const st = document.createElement("style");
  st.textContent = `
    .sm { font-family: inherit; font-size: 9px; padding: 8px 10px; border: 0; cursor: pointer; color: #1a1630; background: #ffd23f;
      box-shadow: 0 3px 0 rgba(0,0,0,.35); margin: 2px; }
    .sm:disabled { background: #555; color: #999; cursor: default; box-shadow: none; }
    .sm.red { background: #ff5fa2; }
    .sm.grn { background: #3dff7a; }
    #frIn { width: 58%; display: inline-block; margin: 0 6px 0 0; padding: 10px; font-size: 12px; }
    .frRow { display: flex; align-items: center; gap: 8px; justify-content: space-between; flex-wrap: wrap;
      background: #23234a; border: 3px solid #3a3a8a; padding: 8px 10px; margin: 8px 0; font-size: 10px; text-align: left; }
    .dot { display: inline-block; width: 10px; height: 10px; margin-right: 8px; background: #666; }
    .dot.on { background: #3dff7a; }
    #frMsg { min-height: 18px; font-size: 9px; color: #ffd23f; margin: 8px 0; line-height: 1.7; }
    #invBox { position: fixed; top: 64px; right: 12px; z-index: 92; width: min(320px, 92vw); }
    .inv { background: #262650; border: 4px solid #ffd23f; padding: 12px; margin-bottom: 8px; font-size: 10px; line-height: 1.8; text-align: left; }
    #tBanner { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 70; background: rgba(10,6,24,.88);
      border: 3px solid #ffd23f; padding: 10px 16px; font-size: 12px; color: #ffd23f; display: none; }
    #tBoard { display: none; position: fixed; inset: 0; z-index: 95; background: rgba(10,6,24,.93); overflow: auto; padding: 24px 12px; text-align: center; }
    #tBoard h2 { color: #ffd23f; margin: 6px 0 14px; }
    #tTable { margin: 0 auto 16px; border-collapse: collapse; font-size: 12px; min-width: min(480px, 92vw); }
    #tTable td { padding: 10px 12px; border-bottom: 2px solid #3a3a8a; }
    #tTable tr.first td { color: #ffd23f; }
  `;
  document.head.appendChild(st);

  if (document.getElementById('frCard')) return;
  document.querySelector(".card").insertAdjacentHTML("afterend",
    `<div class="card" id="frCard" style="margin-top:24px">
       <h3>FRIENDS</h3>
       <p>YOUR FRIEND CODE: <b id="frCode" style="color:#fff">${fmt("")}</b>
          <button class="sm" id="frCopy">COPY</button></p>
       <p>ONLY SHARE YOUR CODE WITH PEOPLE YOU KNOW IN REAL LIFE.</p>
       <input id="frIn" placeholder="FRIEND CODE" maxlength="9" autocomplete="off">
       <button class="sm" id="frAdd">ADD</button>
       <div id="frMsg"></div>
       <div id="frReq"></div>
       <div id="frList"></div>
       <button class="sm red" id="frInv">INVITES: ON</button>
     </div>`);
  document.body.insertAdjacentHTML("beforeend",
    `<div id="invBox"></div><div id="tBanner"></div>
     <div id="tBoard"><h2 id="tTitle"></h2><table id="tTable"></table><div id="tNote"></div><button class="sm" id="tNext" style="display:none;font-size:12px;padding:14px;margin-right:8px">NEXT ROUND</button>
       <button class="sm" id="tClose" style="display:none;font-size:12px;padding:14px">BACK TO LOBBY</button></div>`);

  let view = { me: null, friends: [], incoming: [], outgoing: [] };

  function say(t) { $("frMsg").textContent = t || ""; }

  function row(parent) {
    const d = document.createElement("div");
    d.className = "frRow";
    parent.appendChild(d);
    return d;
  }
  function btn(label, cls, fn, disabled) {
    const b = document.createElement("button");
    b.className = "sm " + (cls || "");
    b.textContent = label;
    b.disabled = !!disabled;
    b.onclick = fn;
    return b;
  }

  function render(v) {
    if (v) view = v;
    if (!view.me) return;
    $("frCode").textContent = fmt(view.me.code);
    $("frInv").textContent = "INVITES: " + (view.me.invitesOff ? "OFF" : "ON");

    const req = $("frReq");
    req.innerHTML = "";
    view.incoming.forEach(r => {
      const d = row(req);
      const s = document.createElement("span");
      s.textContent = r.name + " WANTS TO BE FRIENDS";   // textContent: names can never inject HTML
      d.appendChild(s);
      const w = document.createElement("span");
      w.appendChild(btn("ACCEPT", "grn", () => socket.emit("acceptFriend", { code: r.code }, res => say(res && res.ok ? "FRIEND ADDED!" : (res && res.error) || "COULD NOT ACCEPT"))));
      w.appendChild(btn("NO", "red", () => socket.emit("declineFriend", { code: r.code }, res => say(res && res.ok ? "REQUEST DECLINED" : (res && res.error) || "COULD NOT DECLINE"))));
      d.appendChild(w);
    });

    const list = $("frList");
    list.innerHTML = "";
    if (!view.friends.length) {
      const p = document.createElement("div");
      p.style.cssText = "font-size:9px;color:#9a9ab0;margin:10px 0;line-height:1.8";
      p.textContent = "NO FRIENDS YET. SWAP CODES WITH SOMEONE YOU KNOW, THEN ADD THEM ABOVE.";
      list.appendChild(p);
    }
    view.friends.forEach(f => {
      const d = row(list);
      const s = document.createElement("span");
      const dot = document.createElement("i");
      dot.className = "dot" + (f.online ? " on" : "");
      s.appendChild(dot);
      s.appendChild(document.createTextNode(f.name + "  " + f.status));
      d.appendChild(s);
      const w = document.createElement("span");
      w.appendChild(btn("INVITE", "", () => invite(f.code), !f.online || !inRoom()));
      w.appendChild(btn("X", "red", () => { if (confirm("Remove " + f.name + " from your friends?")) socket.emit("removeFriend", { code: f.code }, res => say(res && res.ok ? "FRIEND REMOVED" : (res && res.error) || "COULD NOT REMOVE")); }));
      d.appendChild(w);
    });
    view.outgoing.forEach(o => {
      const d = row(list);
      const s = document.createElement("span");
      s.style.color = "#9a9ab0";
      s.textContent = "WAITING FOR " + o.name;
      d.appendChild(s);
      const w = document.createElement("span");
      w.appendChild(btn("CANCEL", "red", () => socket.emit("cancelRequest", { code: o.code }, res => say(res && res.ok ? "REQUEST CANCELLED" : (res && res.error) || "COULD NOT CANCEL"))));
      d.appendChild(w);
    });
  }

  function invite(code) {
    socket.emit("invite", { code }, r => say(r && r.ok ? "INVITE SENT!" : (r && r.error) || "COULD NOT SEND"));
  }

  // ---------- connect / names ----------
  function hello() {
    socket.emit("hello", { secret, name: nameEl.value }, r => { if (r && r.ok) render(r); });
  }
  socket.on("connect", hello);
  if (socket.connected) hello();
  nameEl.addEventListener("change", () => socket.emit("setName", nameEl.value));
  socket.on("friendsUpdate", render);
  setInterval(() => render(), 1500); // keeps the INVITE buttons in step with whether you are in a room

  $("frAdd").onclick = () => {
    const code = $("frIn").value;
    if (!code.trim()) return say("TYPE YOUR FRIEND'S CODE FIRST");
    socket.emit("friendRequest", { code }, r => {
      if (r && r.ok) { say("REQUEST SENT! THEY NEED TO ACCEPT IT."); $("frIn").value = ""; }
      else say((r && r.error) || "COULD NOT ADD");
    });
  };
  $("frCopy").onclick = () => {
    const c = view.me ? view.me.code : "";
    if (!c) return;
    try { navigator.clipboard.writeText(c); say("CODE COPIED"); } catch (e) { say("YOUR CODE IS " + c); }
  };
  $("frInv").onclick = () => socket.emit("setInvites", !(view.me && view.me.invitesOff));

  // ---------- incoming invites ----------
  socket.on("invite", d => {
    if (!d || typeof d.room !== "string") return;
    const box = $("invBox");
    const card = document.createElement("div");
    card.className = "inv";
    const t = document.createElement("div");
    t.textContent = String(d.from || "A friend").slice(0, 15) + " INVITED YOU TO PLAY";
    card.appendChild(t);
    card.appendChild(btn("JOIN", "grn", () => {
      socket.emit("joinRoom", { code: d.room, username: nameEl.value }, r => {
        if (r && r.success) roomEl.textContent = "Room code: " + r.code;
        else alert((r && r.error) || "Could not join");
      });
      card.remove();
    }));
    card.appendChild(btn("NO THANKS", "red", () => card.remove()));
    box.appendChild(card);
    setTimeout(() => card.remove(), 60000);
  });

  // ---------- tournaments ----------
  const banner = $("tBanner"), board = $("tBoard");
  let bannerTimer = 0, countTimer = 0, isHost = false;
  socket.on("lobbyUpdate", d => { isHost = !!d && d.host === socket.id; });
  function flash(text, ms) {
    banner.textContent = text;
    banner.style.display = "block";
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { banner.style.display = "none"; }, ms || 4000);
  }
  function showBoard(d, final) {
    $("tTitle").textContent = final ? "TOURNAMENT OVER!" : "ROUND " + d.round + " OF " + d.total + " RESULTS";
    const tb = $("tTable");
    tb.innerHTML = "";
    (d.standings || []).forEach(r => {
      const tr = document.createElement("tr");
      if (r.place === 1) tr.className = "first";
      [("#" + r.place), String(r.name).slice(0, 15), r.pts + " PTS", r.delta ? "+" + r.delta : ""].forEach(txt => {
        const td = document.createElement("td");
        td.textContent = txt;
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    const champ = final && d.standings && d.standings[0];
    $("tNote").textContent = final ? (champ ? "CHAMPION: " + String(champ.name).slice(0, 15) + "!" : "") : "";
    $("tClose").style.display = final ? "inline-block" : "none";
    $("tNext").style.display = !final && isHost ? "inline-block" : "none";
    board.style.display = "block";
    clearInterval(countTimer);
    if (!final) {
      $("tNote").textContent = isHost
        ? "YOU ARE THE HOST - PRESS NEXT ROUND WHEN READY"
        : "WAITING FOR THE HOST TO START THE NEXT ROUND";
    }
  }
  function hideBoard() { board.style.display = "none"; clearInterval(countTimer); }
  function closeGame() { hideBoard(); frame.style.display = "none"; frame.src = "about:blank"; }

  socket.on("tourney", d => {
    if (!d) return;
    if (d.phase === "round") { hideBoard(); flash("TOURNAMENT  ROUND " + d.round + " OF " + d.total, 4500); }
    else if (d.phase === "board") showBoard(d, false);
    else if (d.phase === "final") showBoard(d, true);
    else if (d.phase === "aborted") { closeGame(); flash("TOURNAMENT ENDED: NOT ENOUGH PLAYERS", 5000); }
  });
  socket.on("gameStart", hideBoard);
  $("tClose").onclick = closeGame;
  $("tNext").onclick = () => {
    socket.emit("nextRound", r => {
      if (!r || !r.success) alert((r && r.error) || "Could not start the next round");
    });
  };

  // Tell the server when you leave the game screen, so the room can go back to the lobby
  window.addEventListener("message", e => {
    if (e.source === frame.contentWindow && e.data && e.data.t === "exit") socket.emit("leaveGame");
  });

  render();
})();
