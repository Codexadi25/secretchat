export const ENVELOPE_VERSION = 1;

export function buildAad(roomId) {
  return `secretchat:v1:${roomId}`;
}

export function isValidRoomCode(code) {
  return typeof code === "string" && /^[A-Z0-9]{36}$/.test(code);
}

export function validateEnvelope(envelope) {
  if (!envelope || envelope.version !== ENVELOPE_VERSION) {
    throw new Error("Unsupported encrypted message version.");
  }
  if (!envelope.salt || !envelope.nonce || !envelope.ciphertext) {
    throw new Error("Incomplete encrypted message envelope.");
  }
  return true;
}
