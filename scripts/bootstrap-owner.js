import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Admin from '../src/models/admin.model.js';
import { loadConfig } from '../src/config/env.js';
import { password, phone } from '../src/routes/session.router.js';
// Credentials are environment variables, never command-line arguments or output.
try {
  const config = loadConfig();
  password(process.env.OWNER_PASSWORD);
  phone(process.env.OWNER_PHONE);
  if (!process.env.OWNER_NAME?.trim()) throw new Error('OWNER_NAME is required');
  await mongoose.connect(config.mongodbUri, { autoIndex: false });
  if (await Admin.exists({ phone: process.env.OWNER_PHONE })) throw new Error('This phone already exists. Use migration for existing accounts.');
  const id = new mongoose.Types.ObjectId();
  await Admin.create({ _id: id, organizationId: id, role: 'owner', branchIds: [], name: process.env.OWNER_NAME.trim(), phone: process.env.OWNER_PHONE, password: await bcrypt.hash(process.env.OWNER_PASSWORD, 12) });
  console.log('Owner created. Sign in and create your first branch from Settings.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
