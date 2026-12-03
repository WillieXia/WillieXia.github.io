// HTTP + WebSocket front end for the game server.
// GET /healthz -> {"ok":true,...}; WebSocket upgrades on /ws.

import http from 'node:http';
import { acceptUpgrade, OPEN } from './ws.js';
import { parseMessage } from './protocol.js';
import { RoomManager } from './rooms.js';

export const DEFAULTS = {
  port: 8787,
  host: '0.0.0.0',
  maxConnections: 500,
  maxPayloadBytes: 8 * 1024,
  heartbeatMs: 30e3,
  sweepMs: 30e3,
  rateBurst: 30, // messages allowed in a burst
  ratePerSec: 10, // sustained messages per second
  // Browsers send an Origin header; only these may connect. Empty list = allow all.
  allowedOrigins: ['https://williexia.github.io', /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/],
};

function originAllowed(origin, allowed) {
  if (!allowed.length) return true;
  if (!origin) return true; // non-browser clients (tests, curl) send no Origin
  return allowed.some((a) => (a instanceof RegExp ? a.test(origin) : a === origin));
}

export function createGameServer(config = {}) {
  const cfg = { ...DEFAULTS, ...config };
  const log = cfg.log ?? ((...a) => console.log(new Date().toISOString(), ...a));
  const rooms = new RoomManager({ limits: cfg.limits, now: cfg.now, log });
  const startedAt = Date.now();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, uptimeSec: Math.round((Date.now() - startedAt) / 1000), connections: clients.size, ...rooms.stats() }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found\n');
  });

  const clients = new Set();

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    const reject = (code, text) => { socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    if (url.pathname !== '/ws') return reject(404, 'Not Found');
    if (!originAllowed(req.headers.origin, cfg.allowedOrigins)) return reject(403, 'Forbidden');
    if (clients.size >= cfg.maxConnections) return reject(503, 'Service Unavailable');
    const ws = acceptUpgrade(req, socket, head, { maxPayload: cfg.maxPayloadBytes });
    if (ws) onConnection(ws);
  });

  function onConnection(ws) {
    clients.add(ws);
    const client = {
      roomCode: null,
      seatId: null,
      send(obj) { if (ws.readyState === OPEN) ws.send(JSON.stringify(obj)); },
      close() { ws.close(4000, 'replaced'); },
    };
    ws.isAlive = true;
    let tokens = cfg.rateBurst;
    let last = Date.now();
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data, isBinary) => {
      // Token-bucket rate limit per socket.
      const t = Date.now();
      tokens = Math.min(cfg.rateBurst, tokens + ((t - last) / 1000) * cfg.ratePerSec);
      last = t;
      if (tokens < 1) {
        client.send({ t: 'error', code: 'rate_limited', error: 'Slow down: too many messages.' });
        if (tokens < -cfg.rateBurst) ws.close(4008, 'rate limited');
        tokens -= 1;
        return;
      }
      tokens -= 1;
      if (isBinary) return client.send({ t: 'error', code: 'bad_message', error: 'Text frames only.' });
      const parsed = parseMessage(data.toString('utf8'));
      if (!parsed.ok) return client.send({ t: 'error', code: 'bad_message', error: parsed.error });
      try {
        rooms.handle(client, parsed.msg);
      } catch (err) {
        log('handler error', err);
        client.send({ t: 'error', code: 'server_error', error: 'Something went wrong on the server.' });
      }
    });
    ws.on('close', () => { clients.delete(ws); rooms.leave(client, false); });
  }

  // One heartbeat and one sweep timer for the whole server, never per room.
  let heartbeat = null;
  let sweeper = null;

  return {
    rooms,
    server,
    clients,
    listen(port = cfg.port, host = cfg.host) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          heartbeat = setInterval(() => {
            for (const ws of clients) {
              if (!ws.isAlive) { ws.terminate(); continue; }
              ws.isAlive = false;
              ws.ping();
            }
          }, cfg.heartbeatMs);
          sweeper = setInterval(() => rooms.sweep(), cfg.sweepMs);
          heartbeat.unref?.();
          sweeper.unref?.();
          resolve(server.address());
        });
      });
    },
    close() {
      clearInterval(heartbeat);
      clearInterval(sweeper);
      for (const ws of clients) ws.close(1001, 'server shutting down');
      return new Promise((resolve) => {
        server.close(() => resolve());
        // Sockets that ignore the close handshake are cut after a moment.
        setTimeout(() => { for (const ws of clients) ws.terminate(); }, 500).unref();
      });
    },
  };
}
