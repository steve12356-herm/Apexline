/* Apexline - crash debris: torn-off wheels, wings and body bits that tumble, bounce, scrape and stay where they stop.
   Pieces are copies of the car's own parts (see car.js shed). Sim coords are (x, y); world z = -y. */
(function (root) {
  'use strict';
  const T3 = root.THREE;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  class Debris {
    constructor(scene, T, ground, max) { this.scene = scene; this.T = T; this.ground = ground || (() => 0); this.max = max || 48; this.items = []; this.fx = null; this.bitGeo = null; }
    // obj: a Group already placed in world space (from car.shed). vel: world m/s {x,y,z}; kind: 'wheel' | 'wing' | 'bit'
    add(obj, kind, vel, spin) {
      while (this.items.length >= this.max) this.drop(this.items[0]);
      const o = obj; this.scene.add(o);
      const it = { o, kind, vx: vel.x, vy: vel.y, vz: vel.z, wx: spin.x, wy: spin.y, wz: spin.z, rest: false, still: 0, hint: 0, onTrack: false, t: 0, fall: 0, spinObj: null, R: kind === 'wheel' ? 0.34 : 0.06 };
      if (kind === 'wheel') { it.spinObj = o.children[0] && o.children[0].children[0] || null; it.fall = Math.random() < 0.5 ? 1 : -1; }
      o.rotation.setFromQuaternion(o.quaternion, 'YXZ'); const q = this.T.nearestGlobal(o.position.x, -o.position.z); it.hint = q.i;
      this.items.push(it); return it;
    }
    // a small jagged shard of body work / carbon
    bit(x, y, z, vel, col) {
      if (!this.bitGeo) this.bitGeo = new T3.BoxGeometry(1, 1, 1);
      const m = new T3.Mesh(this.bitGeo, new T3.MeshStandardMaterial({ color: col || 0x15161a, roughness: 0.6, metalness: 0.2 }));
      const s = 0.06 + Math.random() * 0.22; m.scale.set(s * (1 + Math.random() * 2), s * 0.25, s * (0.6 + Math.random() * 1.4)); m.position.set(x, y, z); m.castShadow = true;
      const g = new T3.Group(); g.add(m); g.position.set(x, y, z); m.position.set(0, 0, 0);
      return this.add(g, 'bit', vel, { x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 14, z: (Math.random() - 0.5) * 14 });
    }
    drop(it) { const i = this.items.indexOf(it); if (i >= 0) this.items.splice(i, 1); this.scene.remove(it.o); }
    clear() { for (const it of this.items.slice()) this.drop(it); }
    // marshals clear the racing surface
    sweep() { let n = 0; for (const it of this.items.slice()) if (it.onTrack) { this.drop(it); n++; } return n; }
    onTrackCount(big) { let n = 0; for (const it of this.items) if (it.rest && it.onTrack && !(big && it.kind === 'bit')) n++; return n; }
    // nearest low piece within r of a car at sim (x, y)
    hit(x, y, r) {
      let best = null, bd = r * r;
      for (const it of this.items) { if (it.kind === 'bit') continue; const dx = it.o.position.x - x, dy = -it.o.position.z - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = it; } }
      return best;
    }
    kick(it, vx, vy, vz) { it.vx = vx; it.vy = vy; it.vz = vz; it.rest = false; it.still = 0; it.wx = (Math.random() - 0.5) * 10; it.wz = (Math.random() - 0.5) * 10; }
    update(dt) {
      const T = this.T; dt = Math.min(dt, 1 / 20);
      for (const it of this.items) {
        if (it.rest) continue;
        const o = it.o; it.t += dt;
        it.vy -= 9.81 * dt; o.position.x += it.vx * dt; o.position.y += it.vy * dt; o.position.z += it.vz * dt;
        const gy = this.ground(o.position.x, o.position.z), fl = gy + (it.kind === 'wheel' && Math.abs(it.fall) < 1.5 ? it.R : it.kind === 'wheel' ? 0.2 : 0.05);
        let grounded = false;
        if (o.position.y <= fl) {
          o.position.y = fl; grounded = true;
          if (it.vy < -1.4) { it.vy *= -0.34; it.vx *= 0.8; it.vz *= 0.8; it.wx *= 0.7; it.wz *= 0.7; if (this.fx) this.fx('bounce', it); } else it.vy = 0;
        }
        const hs = Math.hypot(it.vx, it.vz);
        if (grounded) {
          const fr = it.kind === 'wheel' ? 1.5 : 6.5; // wheels roll on, wings and shards scrape
          const dv = Math.min(hs, fr * dt); if (hs > 1e-4) { it.vx -= it.vx / hs * dv; it.vz -= it.vz / hs * dv; }
          if (it.kind !== 'wheel' && hs > 6 && this.fx && Math.random() < dt * 14) this.fx('scrape', it);
        }
        // walls
        const q = T.nearestLocal(o.position.x, -o.position.z, it.hint, 60); it.hint = q.i; const ad = Math.abs(q.d), lim = (T.barAt ? T.barAt(q.i, q.d) : T.barrierOff) - 0.7;
        if (ad > lim) { const sg = q.d > 0 ? 1 : -1, nx = -q.ty * sg, ny = q.tx * sg, vn = it.vx * nx + (-it.vz) * ny; // outward normal in sim coords
          o.position.x -= nx * (ad - lim); o.position.z += ny * (ad - lim);
          if (vn > 0) { it.vx -= 1.4 * vn * nx; it.vz += 1.4 * vn * ny; it.vy += Math.min(3, vn * 0.25); if (this.fx && vn > 3) this.fx('hit', it); } }
        it.onTrack = ad < T.halfW + T.kerbW;
        // orientation
        if (it.kind === 'wheel' && grounded && Math.abs(it.fall) < 1.5) {
          if (hs > 2.2) { o.rotation.x = 0; o.rotation.z = 0; o.rotation.y = Math.atan2(-it.vz, it.vx); if (it.spinObj) it.spinObj.rotation.z -= hs / it.R * dt; }
          else { it.fall += Math.sign(it.fall || 1) * dt * 2.6; o.rotation.x = clamp(it.fall, -1.57, 1.57) * 0.999; if (Math.abs(it.fall) >= 1.5) { it.fall = Math.sign(it.fall) * 2; it.R = 0.2; } }
        } else { o.rotation.x += it.wx * dt; o.rotation.y += it.wy * dt; o.rotation.z += it.wz * dt; const k = grounded ? Math.exp(-3 * dt) : 1; it.wx *= k; it.wy *= k; it.wz *= k; }
        // come to rest
        if (grounded && hs < 0.15 && Math.abs(it.vy) < 0.1 && (it.kind !== 'wheel' || Math.abs(it.fall) >= 1.5)) { it.still += dt; if (it.still > 0.5) { it.rest = true; it.vx = it.vy = it.vz = 0; } } else it.still = 0;
        if (it.t > 25 && grounded && hs < 0.6) { it.rest = true; it.vx = it.vz = 0; }
      }
    }
  }
  Object.assign(root.AX = root.AX || {}, { Debris });
})(typeof window !== 'undefined' ? window : globalThis);
