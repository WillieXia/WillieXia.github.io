// Where the game server lives (see server/README.md).
// Set SERVER_URL to the public wss:// address of the tunnel in front of the
// always-on server, e.g. 'wss://games.example.com/ws'. Leave it empty until then.
export const SERVER_URL = '';

/** Resolve the server URL: ?server= override, then SERVER_URL, then a local server when developing. */
export function serverUrl(loc = globalThis.location) {
  const override = new URLSearchParams(loc.search).get('server');
  if (override && /^wss?:\/\//.test(override)) return override;
  if (SERVER_URL) return SERVER_URL;
  if (['localhost', '127.0.0.1'].includes(loc.hostname)) return `ws://${loc.hostname}:8787/ws`;
  return null;
}

export const STORE = 'wx-games';

/** localStorage key for a saved seat: per game and per server, so a token only goes back to the server that issued it. */
export const sessionKey = (game, url) => `${STORE}:session:${game}:${url}`;
