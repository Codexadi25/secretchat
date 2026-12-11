import { gcm } from '@noble/ciphers/aes';
import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha2';
import { utf8ToBytes, bytesToUtf8 } from '@noble/hashes/utils';
import { getRandomBytes } from 'expo-crypto';
import { fromByteArray, toByteArray } from 'base64-js';

const aadFor = roomId => utf8ToBytes(`secretchat:v1:${roomId}`);
const keyCache = new Map();
const roomSaltCache = new Map();

async function deriveKey(code, salt, saltKey) {
  if (!/^[A-Z0-9]{36}$/.test(code)) throw new Error('Chat code must contain exactly 36 uppercase letters or digits.');
  const cacheKey = `${code}:${saltKey}`;
  if (keyCache.has(cacheKey)) return keyCache.get(cacheKey);
  const key = await pbkdf2Async(sha256, utf8ToBytes(code), salt, { c: 310000, dkLen: 32, asyncTick: 4 });
  keyCache.set(cacheKey, key);
  return key;
}

export async function encryptMessage(plaintext, code, roomId) {
  let cached = roomSaltCache.get(roomId);
  if (!cached) {
    const salt = getRandomBytes(16);
    cached = { salt, saltB64: fromByteArray(salt) };
    roomSaltCache.set(roomId, cached);
  }
  const nonce = getRandomBytes(12);
  const key = await deriveKey(code, cached.salt, cached.saltB64);
  const ciphertext = gcm(key, nonce, aadFor(roomId)).encrypt(utf8ToBytes(plaintext));
  return { version: 1, salt: cached.saltB64, nonce: fromByteArray(nonce), ciphertext: fromByteArray(ciphertext) };
}

export async function decryptMessage(envelope, code, roomId) {
  if (envelope?.version !== 1) throw new Error('Unsupported encrypted message version.');
  const salt = toByteArray(envelope.salt);
  const nonce = toByteArray(envelope.nonce);
  const ciphertext = toByteArray(envelope.ciphertext);
  const key = await deriveKey(code, salt, envelope.salt);
  return bytesToUtf8(gcm(key, nonce, aadFor(roomId)).decrypt(ciphertext));
}
