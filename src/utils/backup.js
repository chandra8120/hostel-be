import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
export function backupKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(value)) throw new Error('BACKUP_KEY must be a base64-encoded 32-byte key');
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) throw new Error('Invalid BACKUP_KEY');
  return key;
}
export function encryptBackup(data, key) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([Buffer.from('HOSTEL1'), iv, cipher.getAuthTag(), encrypted]);
}
export function decryptBackup(data, key) {
  if (data.length < 35 || data.subarray(0, 7).toString() !== 'HOSTEL1') throw new Error('Invalid backup format');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(7, 19));
  decipher.setAuthTag(data.subarray(19, 35));
  return Buffer.concat([decipher.update(data.subarray(35)), decipher.final()]);
}
