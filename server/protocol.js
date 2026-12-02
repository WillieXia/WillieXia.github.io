// Message validation for the game server. Every inbound frame passes through
// parseMessage() before it reaches room logic; anything unexpected is refused.

export const GAMES = ['avalon', 'codenames', 'chess', 'unicorns'];
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L, O (look like 1, 1, 0)
export const CODE_LENGTH = 5;
export const NAME_MAX = 20;

const TYPES = {
  create: { game: 'game', name: 'name' },
  join: { code: 'code', name: 'name' },
  resume: { code: 'code', token: 'token' },
  leave: {},
  options: { options: 'options' },
  start: {},
  action: { action: 'action' },
  restart: {},
  lobby: {},
  kick: { seat: 'seat' },
};

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  // Collapse whitespace, drop control characters, cap length.
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!name || [...name].length > NAME_MAX) return null;
  return name;
}

export function cleanCode(raw) {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (code.length !== CODE_LENGTH || [...code].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return code;
}

/** Bounded JSON value check for game actions: small, shallow, primitives only. */
export function boundedValue(v, depth = 0) {
  if (depth > 4) return false;
  if (v === null || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string') return v.length <= 64;
  if (Array.isArray(v)) return v.length <= 32 && v.every((x) => boundedValue(x, depth + 1));
  if (isPlainObject(v)) {
    const keys = Object.keys(v);
    return keys.length <= 16 && keys.every((k) => k.length <= 32 && boundedValue(v[k], depth + 1));
  }
  return false;
}

const FIELD = {
  game: (v) => (GAMES.includes(v) ? v : undefined),
  name: (v) => cleanName(v) ?? undefined,
  code: (v) => cleanCode(v) ?? undefined,
  token: (v) => (typeof v === 'string' && /^[a-f0-9]{32}$/.test(v) ? v : undefined),
  seat: (v) => (typeof v === 'string' && /^s\d{1,4}$/.test(v) ? v : undefined),
  options: (v) => (isPlainObject(v) && boundedValue(v) ? v : undefined),
  action: (v) => (isPlainObject(v) && typeof v.type === 'string' && boundedValue(v) ? v : undefined),
};

/** Parse and validate a raw frame. Returns { ok, msg } or { ok: false, error }. */
export function parseMessage(raw) {
  let data;
  try { data = JSON.parse(raw); } catch { return { ok: false, error: 'Messages must be JSON.' }; }
  if (!isPlainObject(data) || typeof data.t !== 'string' || !Object.hasOwn(TYPES, data.t)) return { ok: false, error: 'Unknown message type.' };
  const spec = TYPES[data.t];
  const extra = Object.keys(data).filter((k) => k !== 't' && !Object.hasOwn(spec, k));
  if (extra.length) return { ok: false, error: `Unexpected field "${extra[0]}".` };
  const msg = { t: data.t };
  for (const [field, kind] of Object.entries(spec)) {
    const value = FIELD[kind](data[field]);
    if (value === undefined) return { ok: false, error: `Invalid or missing "${field}".` };
    msg[field] = value;
  }
  return { ok: true, msg };
}
