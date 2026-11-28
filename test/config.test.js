import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { loadConfig } from '../src/config/env.js';

const valid = { MONGODB_URI: 'mongodb://127.0.0.1/hostel', JWT_SECRET: 'test-secret' };

test('configuration supplies defaults and validates deployment settings', () => {
  const config = loadConfig(valid);
  assert.equal(config.port, 4000);
  assert.equal(config.timezone, 'Asia/Kolkata');
  assert.ok(Object.isFrozen(config));
  assert.equal(loadConfig({ ...valid, PORT: '8080', TZ: 'UTC' }).port, 8080);
  for (const PORT of ['', '0', '-1', '65536', 'four', '2.5']) {
    assert.throws(() => loadConfig({ ...valid, PORT }), /PORT/);
  }
  assert.throws(() => loadConfig({ ...valid, TZ: 'invalid-zone' }), /TZ/);
  assert.throws(() => loadConfig({ ...valid, JWT_SECRET: ' ' }), /required/);
  assert.throws(() => loadConfig({ JWT_SECRET: 'secret' }), /required/);
});

test('production requires a strong signing secret and exact HTTPS CORS origins', () => {
  const production = { ...valid, NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(48), CORS_ORIGINS: 'https://hostel.example.com' };
  assert.equal(loadConfig(production).port, 4000);
  assert.throws(() => loadConfig({ ...production, JWT_SECRET: 'short' }), /JWT_SECRET/);
  for (const CORS_ORIGINS of ['', '*', 'http://hostel.example.com', 'https://hostel.example.com/']) assert.throws(() => loadConfig({ ...production, CORS_ORIGINS }), /CORS_ORIGINS/);
});

test('entry point exits on invalid configuration before database startup', () => {
  const result = spawnSync(process.execPath, ['src/server.js'], {
    env: { ...process.env, MONGODB_URI: '', JWT_SECRET: '', DOTENV_CONFIG_PATH: '.env.test-does-not-exist' },
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /MONGODB_URI and JWT_SECRET are required/);
  assert.doesNotMatch(result.stdout, /MongoDB connected|Server running/);
});
