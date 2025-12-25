import { ethers } from 'ethers';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function deriveKey(address: string) {
  const normalized = address.toLowerCase();
  const seed = ethers.getBytes(ethers.keccak256(ethers.toUtf8Bytes(normalized)));
  return crypto.subtle.importKey('raw', new Uint8Array(seed), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptWithAddressKey(address: string, message: string) {
  const key = await deriveKey(address);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(message));
  return {
    ciphertext: ethers.hexlify(new Uint8Array(cipher)),
    iv: ethers.hexlify(iv),
  };
}

export async function decryptWithAddressKey(address: string, ciphertext: string, iv: string) {
  const key = await deriveKey(address);
  const cipherBytes = ethers.getBytes(ciphertext);
  const ivBytes = ethers.getBytes(iv);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBytes }, key, cipherBytes);
  return decoder.decode(plaintext);
}
