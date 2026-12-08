import { gcm } from '@noble/ciphers/aes';
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha2';
import { utf8ToBytes, bytesToUtf8 } from '@noble/hashes/utils';
import { getRandomBytes } from 'expo-crypto';
import { fromByteArray, toByteArray } from 'base64-js';

const aadFor = roomId => utf8ToBytes(`secretchat:v1:${roomId}`);

function deriveKey(code, salt) {
  if (!/^[A-Z0-9]{36}$/.test(code)) throw new Error('Chat code must contain exactly 36 uppercase letters or digits.');
  return pbkdf2(sha256, utf8ToBytes(code), salt, { c: 310000, dkLen: 32 });
}

export function encryptMessage(plaintext, code, roomId) {
  const salt = getRandomBytes(16);
  const nonce = getRandomBytes(12);
  const key = deriveKey(code, salt);
  const ciphertext = gcm(key, nonce, aadFor(roomId)).encrypt(utf8ToBytes(plaintext));
  return { version: 1, salt: fromByteArray(salt), nonce: fromByteArray(nonce), ciphertext: fromByteArray(ciphertext) };
}

export function decryptMessage(envelope, code, roomId) {
  if (envelope?.version !== 1) throw new Error('Unsupported encrypted message version.');
  const salt = toByteArray(envelope.salt);
  const nonce = toByteArray(envelope.nonce);
  const ciphertext = toByteArray(envelope.ciphertext);
  const key = deriveKey(code, salt);
  return bytesToUtf8(gcm(key, nonce, aadFor(roomId)).decrypt(ciphertext));
}
