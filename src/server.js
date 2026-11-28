import 'dotenv/config';
import app, { isAllowedOrigin } from './app.js';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { runMonthlyFeeCheck, scheduleMonthlyFees } from './jobs/monthly-fees.job.js';
import { attachNoticeSockets } from './services/notice-socket.service.js';

let server;
let task;
let closeNoticeSockets;
let stopping = false;

async function start() {
  const config = loadConfig();
  await connectDatabase(config.mongodbUri);
  if (stopping) return;

  await runMonthlyFeeCheck();
  if (stopping) return;

  task = scheduleMonthlyFees(config.timezone);
  await new Promise((resolve, reject) => {
    server = app.listen(config.port);
    closeNoticeSockets = attachNoticeSockets(server, isAllowedOrigin);
    server.once('error', reject);
    server.once('listening', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  if (stopping) return;
  server.on('error', (error) => {
    console.error('HTTP server failed:', error);
    void shutdown(1);
  });
  console.log(`Server running on port ${config.port}`);
}

async function shutdown(code = 0) {
  process.exitCode = Math.max(process.exitCode || 0, code);
  if (stopping) return;
  stopping = true;

  const timeout = setTimeout(() => process.exit(1), 10000);
  timeout.unref();
  try {
    await task?.destroy();
    // Settle startup before closing a listener or connection still being opened.
    await startup.catch(() => {});
    closeNoticeSockets?.();
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeIdleConnections();
      });
    }
    await disconnectDatabase();
    clearTimeout(timeout);
  } catch (error) {
    console.error('Shutdown failed:', error);
    process.exitCode = 1;
    // Keep the deadline active if a resource could not be released.
  }
}

process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });

const startup = start();
startup.catch((error) => {
  console.error('Startup failed:', error);
  void shutdown(1);
});
