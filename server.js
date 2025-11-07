// server.js
const WebSocket = require("ws");
const wss = new WebSocket.Server({ port: 3000 });

console.log("✅ Server running at http://localhost:3000");

const users = new Map(); // username -> { socket, publicKey }

wss.on("connection", (ws) => {
  console.log("🟢 New client connected");

  ws.on("message", (msg) => {
    let data;
    try {
      data = JSON.parse(msg);
    } catch (e) {
      console.error("❌ Invalid JSON:", msg);
      return;
    }

    console.log("📩 Received:", data);

    switch (data.type) {
      case "register":
        if (!data.username || !data.publicKey) {
          ws.send(JSON.stringify({ type: "register_response", ok: false, reason: "missing data" }));
          return;
        }
        if (users.has(data.username)) {
          ws.send(JSON.stringify({ type: "register_response", ok: false, reason: "Username already exists" }));
          return;
        }
        users.set(data.username, { socket: ws, publicKey: data.publicKey });
        ws.send(JSON.stringify({ type: "register_response", ok: true, username: data.username }));
        console.log(`✅ Registered: ${data.username}`);
        break;

      case "login":
        if (!data.username) {
          ws.send(JSON.stringify({ type: "login_response", ok: false, reason: "missing username" }));
          return;
        }
        if (!users.has(data.username)) {
          ws.send(JSON.stringify({ type: "login_response", ok: false, reason: "user not registered" }));
          return;
        }
        ws.send(JSON.stringify({ type: "login_response", ok: true, username: data.username }));
        console.log(`🔐 ${data.username} logged in`);
        break;

      case "get_pubkey":
        const target = users.get(data.target);
        if (!target) {
          ws.send(JSON.stringify({ type: "pubkey_response", ok: false, target: data.target }));
          console.log(`⚠️ Target ${data.target} not found`);
        } else {
          ws.send(JSON.stringify({
            type: "pubkey_response",
            ok: true,
            target: data.target,
            publicKey: target.publicKey
          }));
          console.log(`📤 Sent public key of ${data.target} to requester`);
        }
        break;

      case "handshake":
        const receiver = users.get(data.to);
        if (receiver) {
          receiver.socket.send(JSON.stringify({
            type: "handshake",
            from: data.from,
            publicKey: data.publicKey
          }));
          console.log(`🤝 Handshake from ${data.from} → ${data.to}`);
        } else {
          ws.send(JSON.stringify({ type: "error", reason: "target not online" }));
        }
        break;

      case "message":
        const recipient = users.get(data.to);
        if (recipient) {
          recipient.socket.send(JSON.stringify({
            type: "message",
            from: data.from,
            message: data.message
          }));
          console.log(`💬 ${data.from} → ${data.to}: message relayed`);
        } else {
          ws.send(JSON.stringify({ type: "error", reason: "target not online or invalid" }));
        }
        break;

      default:
        ws.send(JSON.stringify({ type: "error", reason: "unknown request type" }));
        console.log("⚠️ Unknown message type:", data.type);
        break;
    }
  });

  ws.on("close", () => {
    console.log("🔴 Client disconnected");
  });
});
