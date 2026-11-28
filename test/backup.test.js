import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { backupKey, encryptBackup, decryptBackup } from '../src/utils/backup.js';
test('encrypted backups round-trip and reject tampering or the wrong key', () => {
  const key = backupKey(randomBytes(32).toString('base64'));
  const data = Buffer.from('{"sensitive":"identity"}');
  const encrypted = encryptBackup(data, key);
  assert.equal(encrypted.includes('identity'), false);
  assert.deepEqual(decryptBackup(encrypted, key), data);
  assert.throws(() => decryptBackup(encrypted, randomBytes(32)));
  encrypted[encrypted.length - 1] ^= 1;
  assert.throws(() => decryptBackup(encrypted, key));
  assert.throws(() => backupKey('weak'));
});
