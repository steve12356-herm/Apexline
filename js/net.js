/* Apexline - online rooms. A thin wrapper over PeerJS (WebRTC data channels, free public signalling, no account or key).
   The host is the hub: every other player connects to the host with a short room code. */
(function (root) {
  'use strict';
  const PREFIX = 'apexline-room-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  class Room {
    constructor(role, code, h) {
      this.role = role; this.code = code; this.h = h || {}; this.conns = new Map(); this.hostConn = null; this.id = role === 'host' ? 'H' : null; this.closed = false;
      const Peer = root.Peer, fire = (k, a, b) => { try { this.h[k] && this.h[k](a, b); } catch (e) { console.error(e); } };
      this.fire = fire;
      let peer;
      try { peer = role === 'host' ? new Peer(PREFIX + code) : new Peer(); } catch (e) { setTimeout(() => fire('onError', { type: 'browser-incompatible' }), 0); return; }
      this.peer = peer;
      peer.on('error', err => { if (!this.closed) fire('onError', err); });
      peer.on('disconnected', () => { /* signalling dropped: existing data channels keep working */ });
      if (role === 'host') {
        peer.on('open', () => fire('onReady'));
        peer.on('connection', conn => {
          conn.on('open', () => { this.conns.set(conn.peer, conn); fire('onJoin', conn.peer); });
          conn.on('data', d => fire('onMsg', conn.peer, d));
          conn.on('close', () => { if (this.conns.get(conn.peer) === conn) { this.conns.delete(conn.peer); fire('onLeave', conn.peer); } });
          conn.on('error', () => { });
        });
      } else {
        peer.on('open', id => {
          this.id = id;
          const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' }); this.hostConn = conn;
          this.timer = setTimeout(() => { if (!this.ready && !this.closed) fire('onError', { type: 'timeout' }); }, 14000);
          conn.on('open', () => { this.ready = true; clearTimeout(this.timer); fire('onReady'); });
          conn.on('data', d => fire('onMsg', 'H', d));
          conn.on('close', () => { if (!this.closed) fire('onClosed'); });
          conn.on('error', () => { });
        });
      }
    }
    send(pid, msg) { const c = pid === 'H' ? this.hostConn : this.conns.get(pid); if (c && c.open !== false) { try { c.send(msg); } catch (e) { } } }
    broadcast(msg, except) { for (const [pid, c] of this.conns) if (pid !== except && c.open !== false) { try { c.send(msg); } catch (e) { } } }
    toHost(msg) { this.send('H', msg); }
    kick(pid) { const c = this.conns.get(pid); if (c) { this.conns.delete(pid); try { c.close(); } catch (e) { } this.fire('onLeave', pid); } }
    close() { this.closed = true; clearTimeout(this.timer); for (const c of this.conns.values()) { try { c.close(); } catch (e) { } } if (this.hostConn) { try { this.hostConn.close(); } catch (e) { } } if (this.peer) { try { this.peer.destroy(); } catch (e) { } } this.conns.clear(); }
  }
  const Net = {
    available: () => typeof root.Peer === 'function',
    makeCode: () => { let s = ''; for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return s; },
    cleanCode: c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5),
    host: (code, h) => new Room('host', code, h),
    join: (code, h) => new Room('client', code, h)
  };
  Object.assign(root.AX = root.AX || {}, { Net });
})(typeof window !== 'undefined' ? window : globalThis);
