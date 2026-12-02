// WebSocket connection to the game server with bounded, event-driven reconnects.
// Nothing runs while connected and idle; the only timer is a reconnect backoff
// after an unexpected close.

const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 15000];

export class GameConnection {
  constructor(url, { onOpen, onMessage, onStatus } = {}) {
    this.url = url;
    this.onOpen = onOpen ?? (() => {});
    this.onMessage = onMessage ?? (() => {});
    this.onStatus = onStatus ?? (() => {});
    this.ws = null;
    this.attempt = 0;
    this.timer = null;
    this.stopped = false;
  }

  connect() {
    if (this.stopped) return;
    this.onStatus(this.attempt ? 'reconnecting' : 'connecting');
    let ws;
    try { ws = new WebSocket(this.url); } catch { this.retry(); return; }
    this.ws = ws;
    ws.onopen = () => { this.attempt = 0; this.onStatus('online'); this.onOpen(); };
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      this.onMessage(msg);
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.retry(); } };
  }

  retry() {
    if (this.stopped) return;
    if (this.attempt >= BACKOFF_MS.length) { this.onStatus('offline'); return; }
    this.onStatus('reconnecting');
    this.timer = setTimeout(() => { this.timer = null; this.connect(); }, BACKOFF_MS[this.attempt++]);
  }

  /** Manual retry after giving up. */
  reconnectNow() {
    clearTimeout(this.timer);
    this.attempt = 0;
    this.stopped = false;
    if (!this.ws) this.connect();
  }

  send(msg) {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  close() {
    this.stopped = true;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    if (ws) { ws.onclose = null; ws.close(); }
  }
}
