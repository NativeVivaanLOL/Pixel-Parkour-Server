// Pixel Parkour - room chat (works in the lobby and during the game)
(function () {
  const style = document.createElement("style");
  style.textContent = `
    #chat { position: fixed; left: 12px; bottom: 12px; width: min(340px, 92vw); z-index: 60;
      font-size: 10px; line-height: 1.7; text-align: left; pointer-events: none; display: none; }
    #chatLog { display: flex; flex-direction: column; gap: 3px; }
    .cmsg { background: rgba(10,6,24,.8); padding: 5px 8px; border-left: 3px solid #ffd23f;
      word-break: break-word; }
    .cmsg b { color: #ffd23f; }
    #chatIn { pointer-events: auto; width: 100%; margin: 6px 0 0; padding: 8px; font-size: 10px;
      text-align: left; background: #11112a; color: #fff; border: 3px solid #5b5bd6; }
    #chatIn:focus { border-color: #ffd23f; }
    @media (pointer:coarse) {
      #chat { left: 8px; bottom: 8px; width: min(230px, 64vw); font-size: 8px; line-height: 1.6; }
      .cmsg { padding: 3px 6px; border-left-width: 2px; }
      #chatIn { margin-top: 4px; padding: 6px; font-size: 8px; border-width: 2px; }
    }
    @media (pointer:coarse) and (orientation:landscape) {
      #chat { bottom: calc(72px + env(safe-area-inset-bottom)); }
    }
  `;
  document.head.appendChild(style);

  document.body.insertAdjacentHTML("beforeend",
    `<div id="chat"><div id="chatLog"></div>
       <input id="chatIn" maxlength="120" placeholder="Press Enter to chat" autocomplete="off"></div>`);

  const box = document.getElementById("chat");
  const log = document.getElementById("chatLog");
  const input = document.getElementById("chatIn");
  const roomLabel = document.getElementById("room");

  // The chat only appears once you are in a room
  setInterval(() => {
    const f = document.getElementById("gameFrame");
    const inSolo = f && f.style.display !== "none" && !(f.src || "").includes("mp=1");
    if (inSolo && roomLabel.textContent.startsWith("Room code")) { roomLabel.textContent = ""; log.innerHTML = ""; }
    box.style.display = (!inSolo && roomLabel.textContent.startsWith("Room code")) ? "block" : "none";
  }, 500);

  function addMessage(name, text) {
    const line = document.createElement("div");
    line.className = "cmsg";
    const who = document.createElement("b");
    who.textContent = name + ": ";
    line.appendChild(who);
    line.appendChild(document.createTextNode(text));
    log.appendChild(line);
    while (log.children.length > 6) log.removeChild(log.firstChild);
    setTimeout(() => line.remove(), 15000);
  }

  socket.on("chat", m => addMessage(String(m.name), String(m.text)));

  // After sending, hand the keyboard back to the game
  function backToGame() {
    input.blur();
    if (frame.style.display !== "none") frame.contentWindow.focus();
  }

  input.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      const text = input.value.trim();
      if (text) socket.emit("chat", text);
      input.value = "";
      backToGame();
    }
    if (e.key === "Escape") backToGame();
    e.stopPropagation();
  });

  // The game tells us when Enter is pressed inside it, so we open the chat box
  window.addEventListener("message", e => {
    if (e.source === frame.contentWindow && e.data && e.data.t === "chat") input.focus();
  });
})();