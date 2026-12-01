// Used only by the Worker and the private provisioning command.
export function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}
export function newPin() {
  const sample = new Uint32Array(1);
  do { crypto.getRandomValues(sample); } while (sample[0] >= 4_294_967_000);
  return String(sample[0] % 1000).padStart(3, '0');
}
export async function pinVerifier(pin: string, salt = 'p3-' + crypto.randomUUID()) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: encoder.encode(salt), iterations: 100_000, hash: 'SHA-256' }, key, 256);
  return salt + ':' + hex(bits);
}
