import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { createServer } from 'node:net';
// A separate loopback-only test server. Never reads .env or connects to production.
const binary = process.env.MONGOD_BINARY || 'C:/Program Files/MongoDB/Server/7.0/bin/mongod.exe';
const probe = createServer();
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const dataPath = resolve(`.work/test-mongodb-${Date.now()}`);
await mkdir(dataPath, { recursive: true });
const child = spawn(binary, ['--dbpath', dataPath, '--port', String(port), '--bind_ip', '127.0.0.1', '--replSet', 'hostelTest', '--logpath', resolve('.work/test-mongodb.log')], { windowsHide: true, stdio: 'ignore' });
let startupError;
child.on('error', error => { startupError = error; });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let client;
try {
  for (let i = 0; i < 40; i++) {
    if (startupError) throw startupError;
    if (child.exitCode !== null) throw new Error('Private test MongoDB exited. Check .work/test-mongodb.log');
    try {
      client = new mongoose.mongo.MongoClient(`mongodb://127.0.0.1:${port}/?directConnection=true`, { serverSelectionTimeoutMS: 500 });
      await client.connect();
      const options = await client.db('admin').command({ getCmdLineOpts: 1 });
      if (resolve(options.parsed.storage.dbPath) !== dataPath || child.exitCode !== null) throw new Error('Connected process is not the owned test server');
      break;
    }
    catch { await client?.close(); client = undefined; await pause(250); }
  }
  if (!client) throw new Error('Private test database did not start');
  try { await client.db('admin').command({ replSetInitiate: { _id: 'hostelTest', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } }); }
  catch (error) { if (error.codeName !== 'AlreadyInitialized') throw error; }
  for (let i = 0; i < 60; i++) { if ((await client.db('admin').command({ hello: 1 })).isWritablePrimary) break; await pause(250); }
  const runner = spawn(process.execPath, ['--test', 'test/integration.test.js'], { windowsHide: true, stdio: 'inherit', env: { ...process.env, MONGODB_TEST_URI: `mongodb://127.0.0.1:${port}/hostel_test_${Date.now()}?replicaSet=hostelTest`, JWT_SECRET: 'test-only-secret-not-for-deployment' } });
  process.exitCode = await new Promise((resolve, reject) => { runner.on('exit', resolve); runner.on('error', reject); });
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally {
  await client?.close();
  if (child.exitCode === null) { child.kill(); await new Promise(resolve => { child.once('exit', resolve); setTimeout(resolve, 5000).unref(); }); }
}
