import 'dotenv/config';
import mongoose from 'mongoose';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { backupKey, encryptBackup } from '../src/utils/backup.js';
try {
  const key = backupKey(process.env.BACKUP_KEY);
  await mongoose.connect(loadConfig().mongodbUri, { autoIndex: false });
  const session = await mongoose.startSession();
  const collections = (await mongoose.connection.db.listCollections().toArray()).filter(c => !c.name.startsWith('system.'));
  let snapshot;
  try {
    await session.withTransaction(async () => {
      snapshot = { format: 1, createdAt: new Date().toISOString(), collections: {} };
      for (const { name } of collections) snapshot.collections[name] = await mongoose.connection.db.collection(name).find({}, { session }).toArray();
    }, { readConcern: { level: 'snapshot' } });
  } finally { await session.endSession(); }
  const serialized = mongoose.mongo.BSON.EJSON.stringify(snapshot, { relaxed: false });
  await mkdir(resolve('backups'), { recursive: true });
  const path = resolve('backups', `hostel-${new Date().toISOString().replaceAll(':', '-')}.enc`);
  await writeFile(path, encryptBackup(Buffer.from(serialized), key), { flag: 'wx', mode: 0o600 });
  console.log(`Encrypted backup saved: ${path}`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
