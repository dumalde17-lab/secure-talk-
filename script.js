const ws = new WebSocket("ws://localhost:3000");

const usernameInput = document.getElementById("usernameInput");
const targetInput = document.getElementById("targetInput");
const registerBtn = document.getElementById("registerBtn");
const loginBtn = document.getElementById("loginBtn");
const getPubKeyBtn = document.getElementById("getPubKeyBtn");
const handshakeBtn = document.getElementById("handshakeBtn");
const chatBox = document.getElementById("chatBox");
const messageInput = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");

let myKeyPair = null;
let sharedSecret = null;
let targetPubKey = null;
let myUsername = null;

function appendMessage(text) {
  chatBox.value += text + "\n";
  chatBox.scrollTop = chatBox.scrollHeight;
}

ws.onopen = () => {
  appendMessage("[system] Connected to WebSocket server");
  console.log("✅ Connected to WebSocket server");
};

ws.onmessage = async (event) => {
  const data = JSON.parse(event.data);
  console.log("📨 Received from server:", data);

  switch (data.type) {
    case "register_response":
      if (data.ok) appendMessage(`[register] registered as ${data.username}`);
      else appendMessage(`[register failed] ${data.reason}`);
      break;

    case "login_response":
      if (data.ok) appendMessage(`[login] ${data.username} logged in`);
      else appendMessage(`[login failed] ${data.reason}`);
      break;

    case "pubkey_response":
      if (data.ok) {
        targetPubKey = await importPublicKey(data.publicKey);
        appendMessage(`[system] Got public key for ${data.target}`);
      } else {
        appendMessage(`[error] Target ${data.target} not found`);
      }
      break;

    case "handshake":
      appendMessage(`[handshake] Received shared key offer from ${data.from}`);
      sharedSecret = await deriveSharedKey(myKeyPair.privateKey, await importPublicKey(data.publicKey));
      appendMessage(`[handshake] Shared key established with ${data.from}`);
      break;

    case "message":
      const decrypted = await decryptMessage(sharedSecret, data.message);
      appendMessage(`[${data.from}] ${decrypted}`);
      break;

    case "error":
      appendMessage(`[error] ${data.reason}`);
      break;
  }
};

// ======================= KEY GENERATION ==========================
async function generateKeyPair() {
  return crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveKey", "deriveBits"]
  );
}

async function exportPublicKey(key) {
  const spki = await crypto.subtle.exportKey("spki", key);
  return btoa(String.fromCharCode(...new Uint8Array(spki)));
}

async function importPublicKey(spkiBase64) {
  const buffer = Uint8Array.from(atob(spkiBase64), c => c.charCodeAt(0));
  return crypto.subtle.importKey("spki", buffer, { name: "ECDH", namedCurve: "P-256" }, true, []);
}

async function deriveSharedKey(privateKey, publicKey) {
  return crypto.subtle.deriveKey(
    { name: "ECDH", public: publicKey },
    privateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

// ======================= ENCRYPT / DECRYPT ==========================
async function encryptMessage(key, text) {
  const enc = new TextEncoder().encode(text);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc);
  return btoa(String.fromCharCode(...iv) + String.fromCharCode(...new Uint8Array(ciphertext)));
}

async function decryptMessage(key, base64) {
  const data = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const iv = data.slice(0, 12);
  const ciphertext = data.slice(12);
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(decrypted);
}

// ======================= BUTTON ACTIONS ==========================
registerBtn.onclick = async () => {
  myUsername = usernameInput.value.trim();
  if (!myUsername) return alert("Enter a username first");

  myKeyPair = await generateKeyPair();
  const publicKey = await exportPublicKey(myKeyPair.publicKey);

  ws.send(JSON.stringify({ type: "register", username: myUsername, publicKey }));
  appendMessage(`[system] Registering ${myUsername}...`);
};

loginBtn.onclick = () => {
  if (!usernameInput.value.trim()) return alert("Enter your username first");
  ws.send(JSON.stringify({ type: "login", username: usernameInput.value.trim() }));
};

getPubKeyBtn.onclick = () => {
  if (!targetInput.value.trim()) return alert("Enter target username first");
  ws.send(JSON.stringify({ type: "get_pubkey", target: targetInput.value.trim() }));
};

handshakeBtn.onclick = async () => {
  if (!targetPubKey) return alert("Get target’s public key first");
  sharedSecret = await deriveSharedKey(myKeyPair.privateKey, targetPubKey);

  const myPubKey = await exportPublicKey(myKeyPair.publicKey);
  ws.send(JSON.stringify({
    type: "handshake",
    from: myUsername,
    to: targetInput.value.trim(),
    publicKey: myPubKey
  }));

  appendMessage(`[handshake] Shared key established with ${targetInput.value.trim()}`);
};

sendBtn.onclick = async () => {
  const msg = messageInput.value.trim();
  if (!msg || !sharedSecret) return;

  const encrypted = await encryptMessage(sharedSecret, msg);
  ws.send(JSON.stringify({
    type: "message",
    from: myUsername,
    to: targetInput.value.trim(),
    message: encrypted
  }));

  appendMessage(`[me] ${msg}`);
  messageInput.value = "";
};
