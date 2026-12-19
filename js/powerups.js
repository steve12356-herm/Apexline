/* Apexline - power-up mode: mystery boxes on the track, oil slicks, pulse rings and the shield bubble. Game rules live in game.js. */
(function (root) {
  'use strict';
  const T3 = root.THREE, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function qTex() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(3, 3, 58, 58);
    g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 32, 35);
    return new T3.CanvasTexture(c);
  }
  class PowerUps {
    constructor(scene, T) {
      this.scene = scene; this.T = T; this.boxes = []; this.oils = []; this.rings = []; this.t = 0; this.on = false;
      this.group = new T3.Group(); this.group.visible = false; scene.add(this.group);
      this.boxGeo = new T3.BoxGeometry(1.15, 1.15, 1.15); this.beamGeo = new T3.CylinderGeometry(0.5, 0.5, 5, 10, 1, true);
      this.oilGeo = new T3.CircleGeometry(1, 28); this.ringGeo = new T3.RingGeometry(0.82, 1, 40); this.tex = qTex();
    }
    // three boxes across the road at points around the lap, none on the start / pit straight
    build() {
      const T = this.T, n = clamp(Math.round(T.L / 620), 4, 9), P = T.pit;
      for (let k = 0; k < n; k++) {
        const s = ((k + 0.5) / n * T.L + (k % 2 ? 40 : -40) + T.L) % T.L, rel = T.relOf(s);
        if (rel > -160 && rel < 260) continue; if (P && rel > P.sE0 - 80 && rel < P.sX1 + 80) continue;
        const q = T.at(s), idx = Math.round(s / T.ds) % T.N, span = Math.min(3.3, T.halfW * 0.5);
        for (const lat of [-span, 0, span]) this.addBox(q.x + q.nx * lat, q.y + q.ny * lat, T.surfH(idx, lat), (k * 0.9 + lat) % 6.28);
      }
    }
    addBox(x, y, h, ph) {
      const mat = new T3.MeshBasicMaterial({ map: this.tex, color: 0x38e0ff, transparent: true, opacity: 0.95 });
      const bmat = new T3.MeshBasicMaterial({ color: 0x38e0ff, transparent: true, opacity: 0.14, depthWrite: false, side: T3.DoubleSide });
      const g = new T3.Group(), cube = new T3.Mesh(this.boxGeo, mat), beam = new T3.Mesh(this.beamGeo, bmat); beam.position.y = 0.2; g.add(cube, beam);
      g.position.set(x, h + 1.0, -y); this.group.add(g);
      this.boxes.push({ x, y, h, ph, on: true, rt: 0, g, cube, mat, bmat });
    }
    setOn(v) { this.on = !!v; this.group.visible = this.on; for (const b of this.boxes) { b.on = true; b.rt = 0; b.g.visible = true; } this.clearOils(); }
    near(x, y, r) { for (const b of this.boxes) if (b.on && Math.abs(b.x - x) < r && Math.abs(b.y - y) < r && Math.hypot(b.x - x, b.y - y) < r) return b; return null; }
    take(b) { b.on = false; b.rt = 9; b.g.visible = false; }
    addOil(x, y, h, owner) {
      while (this.oils.length >= 8) this.dropOil(this.oils[0]);
      const m = new T3.Mesh(this.oilGeo, new T3.MeshBasicMaterial({ color: 0x050403, transparent: true, opacity: 0.82, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.scale.set(3.1, 3.1, 1); m.position.set(x, h + 0.035, -y); m.renderOrder = 3; this.group.add(m);
      const o = { x, y, owner, t: 0, m }; this.oils.push(o); return o;
    }
    dropOil(o) { const i = this.oils.indexOf(o); if (i >= 0) this.oils.splice(i, 1); this.group.remove(o.m); o.m.material.dispose(); }
    clearOils() { for (const o of this.oils.slice()) this.dropOil(o); for (const r of this.rings.slice()) this.dropRing(r); }
    oilAt(x, y, r, except) { for (const o of this.oils) if (o.owner !== except && o.t > 0.4 && Math.hypot(o.x - x, o.y - y) < r) return o; return null; }
    ring(x, y, h, color) {
      const m = new T3.Mesh(this.ringGeo, new T3.MeshBasicMaterial({ color: color || 0xff6a9a, transparent: true, opacity: 0.9, depthWrite: false, side: T3.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, h + 0.3, -y); m.renderOrder = 4; this.group.add(m); this.rings.push({ m, t: 0 });
    }
    dropRing(r) { const i = this.rings.indexOf(r); if (i >= 0) this.rings.splice(i, 1); this.group.remove(r.m); r.m.material.dispose(); }
    static makeShield() {
      const m = new T3.Mesh(new T3.SphereGeometry(1, 18, 10), new T3.MeshBasicMaterial({ color: 0x7dffd0, transparent: true, opacity: 0.17, depthWrite: false, side: T3.DoubleSide }));
      m.scale.set(3.3, 1.15, 1.5); m.position.set(0.1, 0.5, 0); m.visible = false; m.renderOrder = 5; return m;
    }
    update(dt) {
      this.t += dt; if (!this.on) return;
      for (const b of this.boxes) {
        if (!b.on) { b.rt -= dt; if (b.rt <= 0) { b.on = true; b.g.visible = true; } continue; }
        b.g.rotation.y = this.t * 1.5 + b.ph; b.g.position.y = b.h + 1.0 + Math.sin(this.t * 2.2 + b.ph) * 0.16;
        const hue = (this.t * 0.1 + b.ph * 0.15) % 1; b.mat.color.setHSL(hue, 0.85, 0.6); b.bmat.color.setHSL(hue, 0.85, 0.55);
      }
      for (const o of this.oils.slice()) { o.t += dt; if (o.t > 22) o.m.material.opacity = Math.max(0, 0.82 * (1 - (o.t - 22) / 4)); if (o.t > 26) this.dropOil(o); }
      for (const r of this.rings.slice()) { r.t += dt; const k = r.t / 0.8; if (k >= 1) { this.dropRing(r); continue; } r.m.scale.set(1 + k * 9, 1 + k * 9, 1); r.m.material.opacity = 0.9 * (1 - k); }
    }
    dispose() {
      this.clearOils(); for (const b of this.boxes) { b.mat.dispose(); b.bmat.dispose(); } this.scene.remove(this.group);
      this.boxGeo.dispose(); this.beamGeo.dispose(); this.oilGeo.dispose(); this.ringGeo.dispose(); this.tex.dispose();
    }
  }
  Object.assign(root.AX = root.AX || {}, { PowerUps });
})(typeof window !== 'undefined' ? window : globalThis);
