import WebSocket, { WebSocketServer } from 'ws';
import { authenticateStudentSocket } from '../middleware/access.js';
import { fail } from '../utils/domain.js';

const subscriptions = new Map();
const scopeKey = ({ organizationId, branchId }) => `${organizationId}:${branchId}`;

export function publishNoticeEvent(scope, type, id) {
  const recipients = subscriptions.get(scopeKey(scope));
  if (!recipients) return;
  const message = JSON.stringify({ type, id: String(id) });
  for (const socket of recipients) {
    if (socket.readyState !== WebSocket.OPEN) continue;
    if (socket.bufferedAmount > 65536) socket.terminate();
    else socket.send(message);
  }
}

export function attachNoticeSockets(server, isAllowedOrigin) {
  const sockets = new WebSocketServer({
    server,
    path: '/portal/notice-socket',
    maxPayload: 4096,
    verifyClient: ({ origin }) => isAllowedOrigin(origin),
  });

  sockets.on('connection', socket => {
    const authenticationTimeout = setTimeout(() => socket.terminate(), 10000);
    let expiryTimeout, key;
    socket.isAlive = true;
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('close', () => {
      clearTimeout(authenticationTimeout);
      clearTimeout(expiryTimeout);
      const recipients = subscriptions.get(key);
      recipients?.delete(socket);
      if (recipients?.size === 0) subscriptions.delete(key);
    });
    socket.once('message', async (data, binary) => {
      try {
        const { token } = JSON.parse(data.toString());
        if (binary || typeof token !== 'string') fail(401, 'Session token required');
        const { student, expiresAt } = await authenticateStudentSocket(token);
        if (socket.readyState !== WebSocket.OPEN) return;
        clearTimeout(authenticationTimeout);
        key = scopeKey(student);
        if (!subscriptions.has(key)) subscriptions.set(key, new Set());
        subscriptions.get(key).add(socket);
        expiryTimeout = setTimeout(() => socket.close(1008, 'Session expired'), expiresAt - Date.now());
        socket.send(JSON.stringify({ type: 'ready' }));
      } catch (error) {
        const invalidSession = error.status === 401 || ['JsonWebTokenError', 'TokenExpiredError', 'SyntaxError'].includes(error.name);
        socket.close(invalidSession ? 1008 : 1011, 'Unable to authenticate');
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.isAlive) socket.terminate();
      else {
        socket.isAlive = false;
        socket.ping();
      }
    }
  }, 30000);
  heartbeat.unref();
  return () => {
    clearInterval(heartbeat);
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
  };
}
