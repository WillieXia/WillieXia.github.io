// Entry point: `npm start` (or `node index.js`). Works the same on Windows, macOS and Linux.
//   PORT            listen port (default 8787)
//   HOST            listen address (default 0.0.0.0; use 127.0.0.1 when only a local tunnel connects)
//   ALLOWED_ORIGINS comma-separated extra browser origins allowed to connect (e.g. a custom domain)

import { createGameServer, DEFAULTS } from './app.js';

const extra = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const app = createGameServer({ allowedOrigins: [...DEFAULTS.allowedOrigins, ...extra] });
const port = Number(process.env.PORT) || DEFAULTS.port;
const host = process.env.HOST || DEFAULTS.host;

const addr = await app.listen(port, host);
console.log(`games server listening on ${addr.address}:${addr.port} (health: /healthz, websocket: /ws)`);

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, shutting down`);
  await app.close();
  process.exit(0);
}
// SIGINT = Ctrl+C on every OS; SIGBREAK = Ctrl+Break on Windows; SIGTERM = service managers.
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => shutdown(sig));
