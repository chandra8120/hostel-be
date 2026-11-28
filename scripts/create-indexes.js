import 'dotenv/config';
import mongoose from 'mongoose';
import '../src/models/admin.model.js';
import Room from '../src/models/room.model.js';
import '../src/models/students.model.js';
import '../src/models/fee.model.js';
import '../src/models/operations.model.js';
import { loadConfig } from '../src/config/env.js';
import { reconcileRoomIndexes } from '../src/services/room-index.service.js';
try {
  await mongoose.connect(loadConfig().mongodbUri, { autoIndex: false });
  for (const model of Object.values(mongoose.models)) {
    if (model !== Room) await model.createIndexes();
  }
  if (await reconcileRoomIndexes()) console.log('Replaced legacy global room-number uniqueness with branch-local uniqueness');
  console.log('Declared indexes created');
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
