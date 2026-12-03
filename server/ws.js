// Minimal RFC 6455 WebSocket server endpoint (no dependencies).
// Supports what the game server needs: text messages, fragmentation, ping/pong,
// close handshake and a hard payload cap. Clients must mask frames (browsers do).

import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const CONNECTING = 0;
export const OPEN = 1;
export const CLOSING = 2;
export const CLOSED = 3;

export class WsConnection extends EventEmitter {
  constructor(socket, { maxPayload = 64 * 1024 } = {}) {
    super();
    this.socket = socket;
    this.maxPayload = maxPayload;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragType = 0;
    this.fragBytes = 0;
    this.readyState = OPEN;
    this.closeSent = false;
    socket.setNoDelay?.(true);
    socket.on('data', (d) => this.onData(d));
    socket.on('end', () => this.finish());
    socket.on('close', () => this.finish());
    socket.on('error', () => this.finish());
  }

  onData(chunk) {
    if (this.readyState === CLOSED) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    for (;;) {
      const frame = this.parseFrame();
      if (!frame || frame === 'error') return;
      this.handleFrame(frame);
      if (this.readyState !== OPEN) return;
    }
  }

  parseFrame() {
    const b = this.buffer;
    if (b.length < 2) return null;
    const fin = (b[0] & 0x80) !== 0;
    const rsv = b[0] & 0x70;
    const opcode = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let off = 2;
    if (rsv || !masked) return this.fail(1002, 'protocol error');
    if (len === 126) {
      if (b.length < 4) return null;
      len = b.readUInt16BE(2);
      off = 4;
    } else if (len === 127) {
      if (b.length < 10) return null;
      if (b.readUInt32BE(2) !== 0) return this.fail(1009, 'message too big');
      len = b.readUInt32BE(6);
      off = 10;
    }
    if (len > this.maxPayload) return this.fail(1009, 'message too big');
    if (b.length < off + 4 + len) return null;
    const mask = b.subarray(off, off + 4);
    off += 4;
    const payload = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) payload[i] = b[off + i] ^ mask[i & 3];
    this.buffer = b.subarray(off + len);
    return { fin, opcode, payload };
  }

  handleFrame({ fin, opcode, payload }) {
    if (opcode >= 0x8) {
      if (!fin || payload.length > 125) { this.fail(1002, 'bad control frame'); return; }
      if (opcode === 0x8) {
        if (!this.closeSent) this.sendFrame(0x8, payload.subarray(0, 2));
        this.closeSent = true;
        this.readyState = CLOSING;
        this.socket.end();
      } else if (opcode === 0x9) this.sendFrame(0xa, payload);
      else if (opcode === 0xa) this.emit('pong');
      else this.fail(1002, 'unknown opcode');
      return;
    }
    if (opcode === 0x0) {
      if (!this.fragType) { this.fail(1002, 'unexpected continuation'); return; }
    } else if (opcode === 0x1 || opcode === 0x2) {
      if (this.fragType) { this.fail(1002, 'expected continuation'); return; }
      this.fragType = opcode;
      this.fragments = [];
      this.fragBytes = 0;
    } else { this.fail(1002, 'unknown opcode'); return; }
    this.fragments.push(payload);
    this.fragBytes += payload.length;
    if (this.fragBytes > this.maxPayload) { this.fail(1009, 'message too big'); return; }
    if (!fin) return;
    const data = this.fragments.length === 1 ? this.fragments[0] : Buffer.concat(this.fragments);
    const isBinary = this.fragType === 0x2;
    this.fragType = 0;
    this.fragments = [];
    this.emit('message', data, isBinary);
  }

  sendFrame(opcode, payload) {
    if (this.socket.destroyed) return;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeUInt32BE(0, 2);
      header.writeUInt32BE(len, 6);
    }
    this.socket.write(Buffer.concat([header, payload]));
  }

  send(text) {
    if (this.readyState !== OPEN) return;
    this.sendFrame(0x1, Buffer.from(text, 'utf8'));
  }

  ping() {
    if (this.readyState === OPEN) this.sendFrame(0x9, Buffer.alloc(0));
  }

  close(code = 1000, reason = '') {
    if (this.closeSent || this.readyState === CLOSED) return;
    const r = Buffer.from(String(reason).slice(0, 100), 'utf8');
    const payload = Buffer.alloc(2 + r.length);
    payload.writeUInt16BE(code, 0);
    r.copy(payload, 2);
    this.sendFrame(0x8, payload);
    this.closeSent = true;
    this.readyState = CLOSING;
    // If the peer never answers the close handshake, drop the socket.
    setTimeout(() => this.socket.destroy(), 2000).unref();
  }

  terminate() {
    this.socket.destroy();
    this.finish();
  }

  fail(code, reason) {
    this.close(code, reason);
    this.socket.end();
    return 'error';
  }

  finish() {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.emit('close');
  }
}

/** Complete the HTTP upgrade handshake. Returns the connection, or null after rejecting the request. */
export function acceptUpgrade(req, socket, head, opts) {
  const key = req.headers['sec-websocket-key'];
  const okKey = typeof key === 'string' && Buffer.from(key, 'base64').length === 16;
  if (req.method !== 'GET' || String(req.headers.upgrade).toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13' || !okKey) {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return null;
  }
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const conn = new WsConnection(socket, opts);
  if (head?.length) setImmediate(() => conn.onData(head)); // after the caller attaches listeners
  return conn;
}
