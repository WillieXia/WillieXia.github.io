// Test WebSocket client built on Node's global WebSocket (Node 22+).
export class TestClient {
  constructor(url, { origin } = {}) {
    this.messages = [];
    this.waiters = [];
    this.closed = false;
    this.ws = new WebSocket(url, origin ? { headers: { origin } } : undefined);
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', (e) => reject(new Error(`socket error ${e.message ?? ''}`)), { once: true });
    });
    this.ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      this.messages.push(msg);
      this.flush();
    });
    this.ws.addEventListener('close', (e) => { this.closed = true; this.closeCode = e.code; this.flush(); });
  }
  flush() {
    this.waiters = this.waiters.filter((w) => {
      const i = this.messages.findIndex((m, idx) => idx >= w.from && w.pred(m));
      if (i >= 0) { w.resolve(this.messages[i]); return false; }
      if (this.closed && w.allowClose) { w.resolve(null); return false; }
      return true;
    });
  }
  send(obj) { this.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); }
  mark() { return this.messages.length; }
  /** Resolve with the first message (at or after index `from`) matching pred. */
  next(pred, { from = this.messages.length, timeout = 3000, allowClose = false } = {}) {
    return new Promise((resolve, reject) => {
      const w = { pred, from, resolve, allowClose };
      this.waiters.push(w);
      this.flush();
      setTimeout(() => { if (this.waiters.includes(w)) { this.waiters = this.waiters.filter((x) => x !== w); reject(new Error('timed out waiting for message')); } }, timeout).unref();
    });
  }
  /** Send and wait for the reply: a room update or an error. */
  async request(obj, kinds = ['room', 'error']) {
    const from = this.mark();
    this.send(obj);
    return this.next((m) => kinds.includes(m.t), { from });
  }
  get lastRoom() { return [...this.messages].reverse().find((m) => m.t === 'room'); }
  close() { this.ws.close(); }
}
