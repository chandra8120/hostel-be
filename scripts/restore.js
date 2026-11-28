import 'dotenv/config';
import mongoose from 'mongoose';
import { readFile } from 'node:fs/promises';
import { backupKey, decryptBackup } from '../src/utils/backup.js';
try {
  if (!process.env.RESTORE_URI || !process.env.RESTORE_FILE) throw new Error('Set RESTORE_URI and RESTORE_FILE. Restore never uses MONGODB_URI.');
  const bytes = await readFile(process.env.RESTORE_FILE);
  const snapshot = mongoose.mongo.BSON.EJSON.parse(decryptBackup(bytes, backupKey(process.env.BACKUP_KEY)).toString(), { relaxed: true });
  if (snapshot.format !== 1 || !snapshot.collections) throw new Error('Unknown backup format');
  await mongoose.connect(process.env.RESTORE_URI, { autoIndex: false });
  const db = mongoose.connection.db;
  if (!/^hostel_restore_[a-zA-Z0-9_]+$/.test(db.databaseName)) throw new Error('Restore database must be named hostel_restore_<unique-name>');
  if ((await db.listCollections().toArray()).length) throw new Error('Restore target must be completely empty. No records were overwritten.');
  for (const [name, docs] of Object.entries(snapshot.collections)) {
    if (name.startsWith('system.') || !Array.isArray(docs)) throw new Error('Invalid collection in backup');
    if (docs.length) await db.collection(name).insertMany(docs);
    else await db.createCollection(name);
  }
  console.log('Restored into an empty recovery database. Recreate indexes and verify records before switching the application connection.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
