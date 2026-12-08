const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function newChatCode() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(36));
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join("");
}

async function deriveKey(code, salt) {
  if (!/^[A-Z0-9]{36}$/.test(code)) throw new Error("Chat code must contain exactly 36 uppercase letters or digits.");
  const material = await crypto.subtle.importKey("raw", encoder.encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function toB64(bytes) {
  let binary = "";
  bytes.forEach(b => binary += String.fromCharCode(b));
  return btoa(binary);
}
function fromB64(value) {
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}

export async function encryptMessage(plaintext, code, roomId) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(code, salt);
  const aad = encoder.encode(`secretchat:v1:${roomId}`);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
    key,
    encoder.encode(plaintext)
  );
  return { version: 1, salt: toB64(salt), nonce: toB64(nonce), ciphertext: toB64(new Uint8Array(ciphertext)) };
}

export async function decryptMessage(envelope, code, roomId) {
  if (envelope.version !== 1) throw new Error("Unsupported encrypted message version.");
  const key = await deriveKey(code, fromB64(envelope.salt));
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(envelope.nonce), additionalData: encoder.encode(`secretchat:v1:${roomId}`), tagLength: 128 },
    key,
    fromB64(envelope.ciphertext)
  );
  return decoder.decode(plaintext);
}
