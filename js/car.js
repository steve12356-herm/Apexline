/* APEXLINE — procedural open-wheel car (original design). Forward = +X, right = +Z, up = +Y. Needs THREE. */
(function (root) {
  'use strict';
  const T3 = root.THREE, TAU = Math.PI * 2;
  const AXc = () => root.AX;

  // ---------------------------------------------------------------- geometry helpers
  // stations ordered tail -> nose (increasing x). Each: {x, y, z, hw, hh, n}
  function loft(st, seg) {
    seg = seg || 28;
    const rings = st.length, pos = [], uv = [], idx = [];
    for (let i = 0; i < rings; i++) {
      const s = st[i], n = s.n || 2.5;
      for (let j = 0; j <= seg; j++) {
        const th = j / seg * TAU, c = Math.cos(th), sn = Math.sin(th);
        const cx = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), cy = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n);
        pos.push(s.x, s.y + cy * s.hh, (s.z || 0) + cx * s.hw); uv.push(i / (rings - 1), j / seg);
      }
    }
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, c, b, b, c, d);
    }
    const addCap = (i, nose) => {
      const s = st[i], base = pos.length / 3; pos.push(s.x, s.y, s.z || 0); uv.push(i / (rings - 1), 0.5);
      for (let j = 0; j < seg; j++) { const p0 = i * (seg + 1) + j, p1 = p0 + 1; if (nose) idx.push(base, p1, p0); else idx.push(base, p0, p1); }
    };
    addCap(0, false); addCap(rings - 1, true);
    const g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    const nr = g.attributes.normal;
    for (let i = 0; i < rings; i++) { // close the seam
      const a = i * (seg + 1), b = a + seg;
      const x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b), l = Math.hypot(x, y, z) || 1;
      nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l);
    }
    return g;
  }
  function airfoil(chord, span, thick, camber, inv) {
    const pts = [], N = 14, up = [], lo = [];
    for (let i = 0; i <= N; i++) {
      const x = (1 - Math.cos(i / N * Math.PI)) / 2;
      const yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.1260 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x);
      const yc = camber * Math.sin(Math.PI * x) * (1 - 0.3 * x);
      up.push([x, yc + yt]); lo.push([x, yc - yt]);
    }
    const poly = up.concat(lo.reverse().slice(1));
    const sh = new T3.Shape();
    poly.forEach((p, i) => { const X = -(p[0] - 0.5) * chord, Y = p[1] * chord * (inv ? -1 : 1); i ? sh.lineTo(X, Y) : sh.moveTo(X, Y); });
    const g = new T3.ExtrudeGeometry(sh, { depth: span, bevelEnabled: false, steps: 1 });
    g.translate(0, 0, -span / 2); return g;
  }
  function plate(ptsXZ, thick) { // horizontal plate in XZ, spanning y 0..thick
    const sh = new T3.Shape(); ptsXZ.forEach((p, i) => i ? sh.lineTo(p[0], -p[1]) : sh.moveTo(p[0], -p[1]));
    const g = new T3.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }); g.rotateX(-Math.PI / 2); return g;
  }
  function sidePlate(ptsXY, thick) { // vertical plate in XY, centred on z=0
    const sh = new T3.Shape(); ptsXY.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
    const g = new T3.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }); g.translate(0, 0, -thick / 2); return g;
  }
  function between(a, b, r, mat, seg) {
    const d = new T3.Vector3().subVectors(b, a), len = d.length();
    const m = new T3.Mesh(new T3.CylinderGeometry(r, r, len, seg || 6), mat);
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), d.normalize()); return m;
  }
  function tube(pts, r, mat, segs) {
    const curve = new T3.CatmullRomCurve3(pts.map(p => new T3.Vector3(p[0], p[1], p[2])));
    return new T3.Mesh(new T3.TubeGeometry(curve, segs || 40, r, 8, false), mat);
  }

  // ---------------------------------------------------------------- textures
  function makeLivery(p, s, style, num) {
    const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = p; g.fillRect(0, 0, W, H);
    if (style === 0) { // centre stripe + pinstripes
      g.fillStyle = s; g.fillRect(0, H * 0.17, W, H * 0.16);
      g.fillStyle = '#ffffff'; g.fillRect(0, H * 0.145, W, 4); g.fillRect(0, H * 0.335, W, 4);
      g.fillRect(0, H * 0.5 - 2, W, 4);
    } else if (style === 1) { // split waist
      g.fillStyle = s; g.fillRect(0, H * 0.5, W, H * 0.5);
      g.fillStyle = '#fff'; g.fillRect(0, H * 0.5 - 3, W, 6);
      g.fillRect(0, 0, W, 0);
    } else if (style === 2) { // chevrons
      g.fillStyle = s;
      for (let i = -2; i < 10; i++) {
        g.beginPath(); const x = i * 150;
        g.moveTo(x, H * 0.5); g.lineTo(x + 70, H * 0.0); g.lineTo(x + 100, H * 0.0); g.lineTo(x + 30, H * 0.5);
        g.lineTo(x + 100, H); g.lineTo(x + 70, H); g.closePath(); g.fill();
      }
    } else { // solid + nose tip
      g.fillStyle = s; g.fillRect(W * 0.9, 0, W * 0.1, H); g.fillRect(0, 0, W * 0.06, H);
    }
    // panel lines and soft shading so the bodywork reads as separate pieces
    g.strokeStyle = 'rgba(0,0,0,.32)'; g.lineWidth = 2; for (const u of [0.07, 0.19, 0.33, 0.47, 0.62, 0.78, 0.9]) { g.beginPath(); g.moveTo(W * u, 0); g.lineTo(W * u, H); g.stroke(); }
    for (const v of [0.25, 0.75]) { g.beginPath(); g.moveTo(0, H * v); g.lineTo(W, H * v); g.stroke(); }
    const sh = g.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(255,255,255,.10)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.22)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
    // carbon-ish fine grain
    const img = g.getImageData(0, 0, W, H), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 7; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    // roundel number
    if (num) {
      g.fillStyle = 'rgba(255,255,255,.95)'; g.font = '700 86px Rajdhani, Arial Narrow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.save(); g.translate(W * 0.55, H * 0.25); g.scale(1, 1.0); g.fillText(String(num), 0, 0); g.restore();
    }
    const t = new T3.CanvasTexture(cv); t.encoding = T3.sRGBEncoding; t.anisotropy = 4; return t;
  }
  function makeTyreTex(color) {
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 256; const g = cv.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 256); grd.addColorStop(0, '#1b1b1d'); grd.addColorStop(0.5, '#141416'); grd.addColorStop(1, '#1b1b1d');
    g.fillStyle = grd; g.fillRect(0, 0, 16, 256);
    g.fillStyle = color; g.fillRect(0, 256 * 0.065, 16, 9); g.fillRect(0, 256 * 0.935 - 9, 16, 9);
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, 256 * 0.2, 16, 2); g.fillRect(0, 256 * 0.8, 16, 2);
    const t = new T3.CanvasTexture(cv); t.encoding = T3.sRGBEncoding; return t;
  }
  const COMPOUND = { soft: '#e8212b', medium: '#f6c51b', hard: '#f2f2f2', slick: '#f6c51b', inter: '#2fbf4f', wet: '#2d7dff' };
  function makeCarbonTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
    g.fillStyle = '#0d0e10'; g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8) { const t = ((x + y) / 8) % 2; g.fillStyle = t ? '#1d1f24' : '#121317'; g.fillRect(x, y, 8, 8); g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; for (let k = 0; k < 8; k += 2) { g.beginPath(); if (t) { g.moveTo(x, y + k); g.lineTo(x + 8, y + k + 1); } else { g.moveTo(x + k, y); g.lineTo(x + k + 1, y + 8); } g.stroke(); } }
    const t = new T3.CanvasTexture(cv); t.wrapS = t.wrapT = T3.RepeatWrapping; t.encoding = T3.sRGBEncoding; t.anisotropy = 4; t.repeat.set(10, 10); return t;
  }

  // ---------------------------------------------------------------- merge static meshes (AI / ghost cars): few draw calls
  function bakeStatic(rootObj, skip) {
    rootObj.updateMatrixWorld(true);
    const inv = new T3.Matrix4().copy(rootObj.matrixWorld).invert(), groups = new Map(), kill = [];
    rootObj.traverse(o => {
      if (!o.isMesh || skip.has(o)) return; let p = o, bad = false; while (p && p !== rootObj) { if (skip.has(p)) { bad = true; break; } p = p.parent; } if (bad) return;
      const m4 = new T3.Matrix4().multiplyMatrices(inv, o.matrixWorld), g = o.geometry.clone(); g.applyMatrix4(m4);
      let e = groups.get(o.material); if (!e) { e = { mat: o.material, geos: [], cast: o.castShadow }; groups.set(o.material, e); } e.geos.push(g); kill.push(o);
    });
    for (const o of kill) { o.parent.remove(o); }
    for (const e of groups.values()) {
      let vc = 0, ic = 0; for (const g of e.geos) { vc += g.attributes.position.count; ic += g.index ? g.index.count : g.attributes.position.count; }
      const P = new Float32Array(vc * 3), N = new Float32Array(vc * 3), U = new Float32Array(vc * 2), I = new Uint32Array(ic); let vo = 0, io = 0;
      for (const g of e.geos) {
        const cnt = g.attributes.position.count; P.set(g.attributes.position.array, vo * 3);
        if (g.attributes.normal) N.set(g.attributes.normal.array, vo * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, vo * 2);
        if (g.index) for (let i = 0; i < g.index.count; i++) I[io++] = g.index.array[i] + vo; else for (let i = 0; i < cnt; i++) I[io++] = i + vo;
        vo += cnt; g.dispose();
      }
      const out = new T3.BufferGeometry(); out.setAttribute('position', new T3.BufferAttribute(P, 3)); out.setAttribute('normal', new T3.BufferAttribute(N, 3)); out.setAttribute('uv', new T3.BufferAttribute(U, 2)); out.setIndex(new T3.BufferAttribute(I, 1));
      const m = new T3.Mesh(out, e.mat); m.castShadow = e.cast; rootObj.add(m);
    }
  }

  // ---------------------------------------------------------------- the car
  // Aero layout inspired by a 2019 high-rake grand-prix car: low drooping nose on twin pylons, slim sidepods with deep undercut,
  // tall narrow engine cover with shark fin and T-wing, wide four-element front wing, big louvred rear endplates and a DRS flap.
  function buildCar(opts) {
    opts = opts || {};
    const lite = !!opts.lite;
    const col = AXc().col, M = {};
    const car = new T3.Group(), chassis = new T3.Group(); car.rotation.order = "YXZ"; car.add(chassis);
    const livTex = makeLivery(opts.primary || '#d8261f', opts.secondary || '#f4f4f4', opts.style || 0, opts.number);
    M.body = new T3.MeshPhysicalMaterial({ map: livTex, roughness: 0.3, metalness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.15 });
    M.accent = new T3.MeshPhysicalMaterial({ color: col(opts.secondary || '#f4f4f4'), roughness: 0.3, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 });
    M.carbon = new T3.MeshPhysicalMaterial({ color: col('#0d0e10'), roughness: 0.42, metalness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.9 });
    M.carbonW = new T3.MeshPhysicalMaterial({ map: makeCarbonTex(), color: 0xffffff, roughness: 0.34, metalness: 0.45, clearcoat: 0.85, clearcoatRoughness: 0.12, envMapIntensity: 1.0 });
    M.dark = new T3.MeshStandardMaterial({ color: col('#050506'), roughness: 0.8, metalness: 0.1 });
    M.metal = new T3.MeshStandardMaterial({ color: col('#9a9ea6'), roughness: 0.3, metalness: 1.0 });
    M.arm = new T3.MeshStandardMaterial({ color: col('#1a1b1e'), roughness: 0.5, metalness: 0.8 });
    M.visor = new T3.MeshPhysicalMaterial({ color: col('#10151c'), roughness: 0.05, metalness: 0.9, clearcoat: 1, envMapIntensity: 2 });
    M.helmet = new T3.MeshPhysicalMaterial({ color: col(opts.secondary || '#f4f4f4'), roughness: 0.25, metalness: 0.1, clearcoat: 1 });
    M.rain = new T3.MeshStandardMaterial({ color: 0x330202, emissive: 0xff1010, emissiveIntensity: 0.2, roughness: 0.4 }); if (AX.FX) AX.FX.lamp(M.rain);
    M.tyreTex = makeTyreTex(COMPOUND.medium);
    M.rubber = new T3.MeshStandardMaterial({ color: 0xffffff, map: M.tyreTex, roughness: 0.92, metalness: 0 });
    const add = (mesh, parent, cast) => { mesh.castShadow = cast !== false; (parent || chassis).add(mesh); return mesh; };
    const skip = new Set(); // objects that must stay separate (animated / damageable) when baking
    const mk = (geo, mat, parent, cast) => add(new T3.Mesh(geo, mat), parent, cast);

    // ---- centre body: engine cover -> cockpit -> drooping nose (tail -> nose)
    const fuse = [
      { x: -2.52, y: 0.50, z: 0, hw: 0.040, hh: 0.050, n: 2.4 }, { x: -2.30, y: 0.50, z: 0, hw: 0.085, hh: 0.100, n: 2.5 }, { x: -1.80, y: 0.50, z: 0, hw: 0.135, hh: 0.165, n: 2.6 },
      { x: -1.20, y: 0.50, z: 0, hw: 0.190, hh: 0.225, n: 2.7 }, { x: -0.60, y: 0.48, z: 0, hw: 0.250, hh: 0.265, n: 2.8 }, { x: -0.10, y: 0.46, z: 0, hw: 0.290, hh: 0.275, n: 2.9 },
      { x: 0.40, y: 0.43, z: 0, hw: 0.300, hh: 0.250, n: 2.9 }, { x: 0.90, y: 0.37, z: 0, hw: 0.270, hh: 0.210, n: 2.8 }, { x: 1.40, y: 0.29, z: 0, hw: 0.220, hh: 0.160, n: 2.7 },
      { x: 1.90, y: 0.225, z: 0, hw: 0.150, hh: 0.115, n: 2.5 }, { x: 2.35, y: 0.185, z: 0, hw: 0.095, hh: 0.085, n: 2.3 }, { x: 2.65, y: 0.155, z: 0, hw: 0.062, hh: 0.060, n: 2.2 },
      { x: 2.90, y: 0.120, z: 0, hw: 0.034, hh: 0.040, n: 2.0 }
    ];
    mk(loft(fuse, 32), M.body);
    // ---- sidepods: small inlet, steep downwash ramp, deep undercut (coke-bottle waist)
    const podMeshes = [];
    for (const sgn of [-1, 1]) {
      const z = v => v * sgn;
      const sp = [
        { x: -1.95, y: 0.19, z: z(0.17), hw: 0.030, hh: 0.040, n: 2.4 }, { x: -1.50, y: 0.20, z: z(0.28), hw: 0.070, hh: 0.060, n: 2.5 }, { x: -0.90, y: 0.23, z: z(0.43), hw: 0.120, hh: 0.090, n: 2.6 },
        { x: -0.30, y: 0.27, z: z(0.55), hw: 0.160, hh: 0.130, n: 2.8 }, { x: 0.30, y: 0.29, z: z(0.56), hw: 0.165, hh: 0.150, n: 2.8 }, { x: 0.85, y: 0.28, z: z(0.52), hw: 0.120, hh: 0.130, n: 2.6 },
        { x: 1.10, y: 0.27, z: z(0.46), hw: 0.075, hh: 0.095, n: 2.3 }
      ];
      podMeshes.push(mk(loft(sp, 26), M.body));
      const inlet = mk(new T3.BoxGeometry(0.03, 0.13, 0.12), M.dark, null, false); inlet.position.set(1.095, 0.27, z(0.46));
      const lip = mk(new T3.TorusGeometry(0.062, 0.010, 6, 16), M.carbonW, null, false); lip.position.set(1.10, 0.27, z(0.46)); lip.rotation.y = Math.PI / 2; lip.scale.set(1.2, 1.0, 1);
      // mirror on a stalk with a small winglet
      add(between(new T3.Vector3(0.82, 0.50, 0.28 * sgn), new T3.Vector3(0.86, 0.60, 0.50 * sgn), 0.009, M.carbon, 5));
      const mir = mk(new T3.BoxGeometry(0.11, 0.065, 0.15), M.accent); mir.position.set(0.86, 0.62, 0.58 * sgn); mir.rotation.y = -0.22 * sgn;
      if (!lite) {
        const mw = mk(sidePlate([[0, 0], [0.12, 0], [0.09, 0.03], [0.01, 0.025]], 0.006), M.carbonW); mw.position.set(0.9, 0.665, 0.58 * sgn);
        // vertical vane array between front wheel and sidepod (bargeboards)
        for (let k = 0; k < 5; k++) {
          const v = mk(sidePlate([[0, 0], [0.36 - k * 0.02, 0], [0.30 - k * 0.03, 0.19 - k * 0.012], [0.04, 0.215 - k * 0.012]], 0.010), M.carbonW);
          v.position.set(1.12 + k * 0.075, 0.075 + k * 0.004, (0.60 + k * 0.042) * sgn); v.rotation.y = (0.62 - k * 0.1) * sgn * -1;
        }
        // floor-edge fences + cut-outs
        for (let k = 0; k < 5; k++) {
          const f = mk(sidePlate([[0, 0], [0.34, 0], [0.30, 0.075], [0.05, 0.07]], 0.008), M.carbonW); f.position.set(0.55 - k * 0.36, 0.062, (0.80 + (k % 2) * 0.03) * sgn); f.rotation.y = 0.07 * sgn;
        }
        // cooling louvres on the engine cover shoulders
        for (let k = 0; k < 4; k++) { const l = mk(new T3.BoxGeometry(0.16, 0.006, 0.07), M.dark, null, false); l.position.set(-1.1 - k * 0.14, 0.66 - k * 0.025, 0.115 * sgn); l.rotation.z = -0.15; }
      }
    }
    // ---- airbox, intake, shark fin, T-wing
    const air = [
      { x: -1.50, y: 0.64, z: 0, hw: 0.060, hh: 0.100, n: 2.5 }, { x: -0.95, y: 0.78, z: 0, hw: 0.125, hh: 0.200, n: 2.6 }, { x: -0.45, y: 0.82, z: 0, hw: 0.155, hh: 0.215, n: 2.7 },
      { x: 0.00, y: 0.76, z: 0, hw: 0.140, hh: 0.175, n: 2.7 }, { x: 0.22, y: 0.725, z: 0, hw: 0.115, hh: 0.125, n: 2.6 }
    ];
    mk(loft(air, 22), M.body);
    const intake = mk(new T3.CylinderGeometry(0.095, 0.095, 0.02, 20), M.dark, null, false); intake.rotation.z = Math.PI / 2; intake.scale.set(1, 1, 1.15); intake.position.set(0.215, 0.725, 0);
    const fin = mk(sidePlate([[-2.42, 0.52], [-1.15, 0.95], [-0.65, 0.97], [-1.2, 0.52]], 0.014), M.body); fin.position.y = 0;
    if (!lite) {
      const tw = mk(airfoil(0.17, 0.40, 0.04, 0.05, true), M.carbonW); tw.position.set(-1.28, 0.95, 0); tw.rotation.z = -0.10;
      for (const s of [-1, 1]) mk(sidePlate([[-1.22, 0.93], [-1.34, 0.93], [-1.34, 0.99], [-1.22, 0.99]], 0.010), M.carbon).position.z = 0.19 * s;
    }
    // ---- cockpit, driver, halo
    const cp = mk(new T3.SphereGeometry(1, 24, 12), M.dark, null, false); cp.scale.set(0.5, 0.045, 0.2); cp.position.set(0.52, 0.595, 0);
    const driver = new T3.Group(); chassis.add(driver);
    const hel = new T3.Mesh(new T3.SphereGeometry(0.115, 24, 16), M.helmet); hel.position.set(0.2, 0.66, 0); hel.scale.set(1.12, 1, 0.96); hel.castShadow = true; driver.add(hel);
    const vis = new T3.Mesh(new T3.SphereGeometry(0.118, 20, 10, Math.PI - 0.95, 1.9, 0.95, 0.75), M.visor); vis.position.copy(hel.position); vis.scale.copy(hel.scale); driver.add(vis);
    const hrest = new T3.Mesh(new T3.BoxGeometry(0.12, 0.2, 0.3), M.dark); hrest.position.set(0.08, 0.64, 0); driver.add(hrest);
    const sw = new T3.Mesh(new T3.BoxGeometry(0.03, 0.12, 0.22), M.carbon); sw.position.set(0.72, 0.52, 0); sw.rotation.z = -0.9; sw.castShadow = false; chassis.add(sw);
    // halo: the arch peaks at the centre and curves DOWN at the sides, so the driver's central view is clear
    add(tube([[0.18, 0.55, 0.3], [0.36, 0.69, 0.31], [0.62, 0.73, 0.25], [0.86, 0.79, 0.12], [0.99, 0.835, 0.0], [0.86, 0.79, -0.12], [0.62, 0.73, -0.25], [0.36, 0.69, -0.31], [0.18, 0.55, -0.3]], 0.021, M.carbon, 60));
    const haloStrut = add(between(new T3.Vector3(0.99, 0.835, 0), new T3.Vector3(1.06, 0.46, 0), 0.02, M.carbon, 6)); // hidden in the cockpit view

    // ---- floor, diffuser
    mk(plate([[1.55, -0.2], [1.35, -0.74], [0.5, -0.88], [-1.2, -0.82], [-1.95, -0.58], [-2.1, -0.40], [-2.1, 0.40], [-1.95, 0.58], [-1.2, 0.82], [0.5, 0.88], [1.35, 0.74], [1.55, 0.2]], 0.03), M.carbonW).position.y = 0.055;
    const diff = mk(new T3.BoxGeometry(0.95, 0.02, 1.0), M.carbon); diff.position.set(-2.0, 0.17, 0); diff.rotation.z = -0.30;
    for (let k = -3; k <= 3; k++) { const f = mk(new T3.BoxGeometry(0.9, 0.12, 0.010), M.carbon, null, false); f.position.set(-2.0, 0.125, k * 0.15); f.rotation.z = -0.30; }
    for (const s of [-1, 1]) { const e = mk(sidePlate([[-1.55, 0.06], [-2.5, 0.1], [-2.5, 0.27], [-1.7, 0.2]], 0.012), M.carbon); e.position.z = 0.5 * s; }

    // ---- front wing: 2 m wide, four elements, tall endplates with footplate and cascade winglets. Built per side (inner/outer) so it can break.
    const fwHalves = {}, fwEls = [];
    const flapDefs = [ // x, y, chord, camber, pitch
      [2.98, 0.075, 0.28, 0.05, -0.04], [2.83, 0.125, 0.20, 0.07, -0.11], [2.71, 0.175, 0.18, 0.09, -0.19], [2.60, 0.230, 0.16, 0.10, -0.30]
    ];
    for (const sgn of [-1, 1]) {
      const half = new T3.Group(), inner = new T3.Group(), outer = new T3.Group(); half.add(inner, outer); chassis.add(half); skip.add(half);
      const innerSpan = 0.70, outerSpan = 0.30;
      flapDefs.forEach((e, i) => {
        const m = new T3.Mesh(airfoil(e[2], innerSpan - 0.01 + (i === 0 ? 0.02 : 0), 0.04, e[3], true), i === 3 ? M.body : M.carbonW); m.position.set(e[0], e[1], sgn * (innerSpan / 2)); m.rotation.z = e[4]; m.castShadow = true; inner.add(m); fwEls.push({ m, base: e[4], i, out: false });
        const m2 = new T3.Mesh(airfoil(e[2], outerSpan, 0.04, e[3], true), i === 3 ? M.body : M.carbonW); m2.position.set(e[0], e[1] + 0.01 * i, sgn * (innerSpan + outerSpan / 2)); m2.rotation.z = e[4] - 0.03 * i; m2.castShadow = true; outer.add(m2); fwEls.push({ m: m2, base: e[4] - 0.03 * i, i, out: true });
      });
      const ep = new T3.Mesh(sidePlate([[3.08, 0.03], [3.10, 0.17], [2.94, 0.32], [2.42, 0.38], [2.38, 0.12], [2.62, 0.04]], 0.020), M.accent); ep.position.z = sgn * 0.995; ep.castShadow = true; outer.add(ep);
      const foot = new T3.Mesh(plate([[3.04, 0], [2.50, 0], [2.52, 0.11 * sgn], [3.0, 0.11 * sgn]], 0.010), M.carbonW); foot.position.set(0, 0.025, sgn * 0.93); outer.add(foot);
      for (let k = 0; k < 3; k++) { const cw = new T3.Mesh(airfoil(0.13, 0.20, 0.03, 0.06, true), M.carbonW); cw.position.set(2.74 - k * 0.04, 0.2 + k * 0.05, sgn * 0.86); cw.rotation.z = -0.2 - k * 0.06; outer.add(cw); }
      const py = new T3.Mesh(sidePlate([[2.66, 0.12], [2.18, 0.20], [2.16, 0.27], [2.66, 0.30]], 0.024), M.carbon); py.position.z = sgn * 0.13; inner.add(py);
      const strake = new T3.Mesh(sidePlate([[2.2, 0.06], [2.5, 0.05], [2.45, 0.24], [2.25, 0.3]], 0.010), M.carbonW); strake.position.z = sgn * 0.42; strake.rotation.x = 0.35 * sgn; inner.add(strake);
      fwHalves[sgn] = { half, inner, outer, ep };
    }
    mk(new T3.BoxGeometry(0.30, 0.05, 0.16), M.body).position.set(2.62, 0.17, 0); // nose / wing junction

    // ---- rear wing: main plane + DRS flap hinged at its leading edge, louvred endplates, beam wing, actuator pod
    const rw = new T3.Group(); chassis.add(rw); skip.add(rw);
    const rwMain = new T3.Mesh(airfoil(0.36, 0.95, 0.07, 0.11, true), M.carbonW); rwMain.position.set(-2.42, 0.86, 0); rwMain.rotation.z = -0.15; rwMain.castShadow = true; rw.add(rwMain);
    const flap = new T3.Group(); flap.position.set(-2.30, 1.02, 0); rw.add(flap); // hinge at the flap's leading edge
    const flapMesh = new T3.Mesh(airfoil(0.27, 0.95, 0.05, 0.12, true), M.body); flapMesh.position.set(-0.135, 0, 0); flapMesh.castShadow = true; flap.add(flapMesh);
    let FLAP_CLOSED = -0.26, FLAP_OPEN = -0.64, RW_BASE = -0.15; flap.rotation.z = FLAP_CLOSED;
    const rwEnds = {};
    for (const sgn of [-1, 1]) {
      const ep = new T3.Mesh(sidePlate([[-2.0, 0.36], [-2.74, 0.42], [-2.78, 1.30], [-2.34, 1.24], [-2.06, 0.98]], 0.018), M.accent); ep.position.z = sgn * 0.482; ep.castShadow = true; rw.add(ep);
      const tab = new T3.Mesh(sidePlate([[-2.1, 0.36], [-2.6, 0.36], [-2.62, 0.52], [-2.2, 0.5]], 0.030), M.carbon); tab.position.z = sgn * 0.482; rw.add(tab);
      if (!lite) for (let k = 0; k < 3; k++) { const l = new T3.Mesh(new T3.BoxGeometry(0.30, 0.012, 0.022), M.dark); l.position.set(-2.4, 0.62 + k * 0.045, sgn * 0.488); ep.userData.l = 1; rw.add(l); }
      rwEnds[sgn] = ep;
    }
    // optional shapes: a lowered centre section (spoon / macarena) and cut-outs (macarena)
    const spoonM = new T3.Mesh(airfoil(0.30, 0.42, 0.05, 0.12, true), M.carbonW); spoonM.position.set(-2.40, 0.93, 0); spoonM.rotation.z = -0.22; spoonM.visible = false; rw.add(spoonM);
    const cutOuts = [-1, 1].map(s => { const m = new T3.Mesh(new T3.BoxGeometry(0.34, 0.05, 0.11), M.dark); m.position.set(-2.43, 1.02, s * 0.255); m.visible = false; rw.add(m); return m; });
    const pyl = new T3.Mesh(sidePlate([[-2.1, 0.42], [-2.42, 0.52], [-2.42, 0.90], [-2.28, 0.9]], 0.05), M.carbon); rw.add(pyl);
    const pod = new T3.Mesh(new T3.BoxGeometry(0.10, 0.09, 0.07), M.carbon); pod.position.set(-2.30, 1.06, 0); rw.add(pod);
    const bw = new T3.Mesh(airfoil(0.20, 0.82, 0.04, 0.07, true), M.carbonW); bw.position.set(-2.34, 0.55, 0); bw.rotation.z = -0.10; rw.add(bw);
    const bw2 = new T3.Mesh(airfoil(0.14, 0.82, 0.03, 0.06, true), M.carbonW); bw2.position.set(-2.40, 0.61, 0); bw2.rotation.z = -0.28; rw.add(bw2);
    const rainLight = new T3.Mesh(new T3.BoxGeometry(0.03, 0.09, 0.13), M.rain); rainLight.position.set(-2.62, 0.50, 0); rw.add(rainLight);
    const exh = new T3.Mesh(new T3.CylinderGeometry(0.045, 0.05, 0.25, 12), M.metal); exh.rotation.z = Math.PI / 2; exh.position.set(-2.45, 0.46, 0); rw.add(exh);

    // ---- wheels + suspension
    const wheels = {};
    function makeWheel(front, sgn) {
      const R = front ? 0.33 : 0.36, Wd = front ? 0.305 : 0.405, Rr = front ? 0.165 : 0.18;
      const pivot = new T3.Group(), spin = new T3.Group(); pivot.add(spin);
      const prof = [], s = Wd / 2, sh = R * 0.07;
      prof.push(new T3.Vector2(Rr, -s)); prof.push(new T3.Vector2(R - sh * 2.2, -s * 0.97)); prof.push(new T3.Vector2(R - sh * 0.6, -s * 0.86)); prof.push(new T3.Vector2(R - sh * 0.1, -s * 0.62));
      prof.push(new T3.Vector2(R, -s * 0.32)); prof.push(new T3.Vector2(R, s * 0.32)); prof.push(new T3.Vector2(R - sh * 0.1, s * 0.62)); prof.push(new T3.Vector2(R - sh * 0.6, s * 0.86));
      prof.push(new T3.Vector2(R - sh * 2.2, s * 0.97)); prof.push(new T3.Vector2(Rr, s));
      const lg = new T3.LatheGeometry(prof, lite ? 28 : 40); lg.rotateX(Math.PI / 2);
      const tyre = new T3.Mesh(lg, M.rubber); tyre.castShadow = true; spin.add(tyre);
      const cover = new T3.Mesh(new T3.CylinderGeometry(Rr + 0.005, Rr + 0.005, Wd * 0.7, 28), M.carbon); cover.rotation.x = Math.PI / 2; spin.add(cover);
      const outer = new T3.Mesh(new T3.CylinderGeometry(Rr * 0.98, Rr * 1.0, 0.012, 32), M.carbonW); outer.rotation.x = Math.PI / 2; outer.position.z = s * 0.98 * sgn; spin.add(outer);
      const ring = new T3.Mesh(new T3.TorusGeometry(Rr * 0.9, 0.008, 6, 40), M.metal); ring.position.z = (s * 0.98 + 0.008) * sgn; spin.add(ring);
      const nut = new T3.Mesh(new T3.CylinderGeometry(0.035, 0.035, 0.02, 12), M.metal); nut.rotation.x = Math.PI / 2; nut.position.z = (s * 0.98 + 0.012) * sgn; spin.add(nut);
      if (!lite) for (let k = 0; k < 6; k++) { const sp = new T3.Mesh(new T3.BoxGeometry(0.01, Rr * 0.8, 0.008), M.metal); sp.rotation.z = k / 6 * Math.PI; sp.position.z = (s * 0.98 + 0.006) * sgn; spin.add(sp); }
      const disc = new T3.Mesh(new T3.CylinderGeometry(Rr * 0.85, Rr * 0.85, 0.02, 24), new T3.MeshStandardMaterial({ color: 0x777777, roughness: 0.5, metalness: 0.9, emissive: 0xff4400, emissiveIntensity: 0 }));
      disc.rotation.x = Math.PI / 2; disc.position.z = -s * 0.2 * sgn; spin.add(disc);
      const duct = new T3.Mesh(new T3.BoxGeometry(0.2, 0.16, 0.12), M.carbon); duct.position.set(front ? 0.0 : -0.04, 0.02, (-s - 0.05) * sgn); pivot.add(duct);
      if (front && !lite) { const wl = new T3.Mesh(sidePlate([[0, 0], [0.22, 0], [0.18, 0.05], [0.02, 0.04]], 0.006), M.carbonW); wl.position.set(0.06, 0.09, (-s - 0.12) * sgn); pivot.add(wl); }
      const dm = disc.material; bakeStatic(spin, new Set()); return { pivot, spin, R, Wd, disc: dm, Rr };
    }
    const hubs = { fl: [2.0, 0.33, -0.92], fr: [2.0, 0.33, 0.92], rl: [-1.6, 0.36, -0.86], rr: [-1.6, 0.36, 0.86] };
    for (const key of Object.keys(hubs)) {
      const front = key[0] === 'f', sgn = key[1] === 'r' ? 1 : -1, h = hubs[key];
      const w = makeWheel(front, sgn); w.pivot.position.set(h[0], h[1], h[2]); car.add(w.pivot); wheels[key] = w; skip.add(w.pivot);
      const hub = new T3.Vector3(h[0], h[1], h[2] - 0.12 * sgn), inX = front ? 1.78 : -1.25;
      const body = (dx, y, z) => new T3.Vector3(inX + dx, y, z * sgn);
      const arm = (a, b, r, m) => { const mesh = between(a, b, r, m); mesh.castShadow = true; chassis.add(mesh); };
      arm(hub.clone().add(new T3.Vector3(0, 0.1, 0)), body(0.28, 0.3, 0.22), 0.012, M.arm);
      arm(hub.clone().add(new T3.Vector3(0, 0.1, 0)), body(-0.2, 0.31, 0.22), 0.012, M.arm);
      arm(hub.clone().add(new T3.Vector3(0, -0.12, 0)), body(0.3, 0.11, 0.3), 0.013, M.arm);
      arm(hub.clone().add(new T3.Vector3(0, -0.12, 0)), body(-0.25, 0.12, 0.3), 0.013, M.arm);
      arm(hub.clone().add(new T3.Vector3(0.03, 0.14, 0)), body(front ? 0.05 : -0.05, front ? 0.50 : 0.5, front ? 0.12 : 0.1), 0.01, M.carbon);
      if (!lite) arm(hub.clone().add(new T3.Vector3(-0.03, 0.0, 0)), body(-0.12, 0.22, 0.28), 0.009, M.carbon);
    }
    // contact shadow blob
    const cvs = document.createElement('canvas'); cvs.width = cvs.height = 128; const cg = cvs.getContext('2d');
    const gr = cg.createRadialGradient(64, 64, 6, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.65)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); cg.fillStyle = gr; cg.fillRect(0, 0, 128, 128);
    const blob = new T3.Mesh(new T3.PlaneGeometry(6.8, 3.1), new T3.MeshBasicMaterial({ map: new T3.CanvasTexture(cvs), transparent: true, depthWrite: false, opacity: 0.8 }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.025; blob.renderOrder = 2; car.add(blob); skip.add(blob);
    skip.add(driver);

    skip.add(haloStrut); if (opts.baked !== false) { chassis.updateMatrixWorld(true); bakeStatic(chassis, skip); } // one mesh per material for everything that never moves on its own

    // small parts are not drawn on distant cars (layers, so the damage system's own visible flags stay untouched)
    const lodParts = []; if (opts.baked) car.traverse(o => { if (!o.isMesh || o === blob) return; o.geometry.computeBoundingSphere(); const r = o.geometry.boundingSphere.radius; if (r < 0.31) lodParts.push([o, r < 0.16 ? 1 : 2]); });
    let lodNow = 0; const setLod = d => { const l = d > 60 ? 2 : d > 26 ? 1 : 0; if (l === lodNow) return; lodNow = l; for (const [o, k] of lodParts) o.layers.set(k <= l ? 9 : 0); };

    // ---- state
    const RAKE = -0.017;
    const dmgState = { fwL: 0, fwR: 0, rw: 0, rwSide: 1, fl: 0, fr: 0, rl: 0, rr: 0, body: 0, eng: 0 };
    let drsCur = -1;
    // ---- parts that can be torn off in a crash. shed(key) hides the part and returns a copy (in world pose) to throw around as debris.
    const goneObjs = {}, partObjs = {
      fwL: () => [fwHalves[-1].half], fwR: () => [fwHalves[1].half],
      rw: () => [rwMain, flap, rwEnds[-1], rwEnds[1], bw, bw2, pyl, pod, spoonM, cutOuts[0], cutOuts[1]],
      fl: () => [wheels.fl.pivot], fr: () => [wheels.fr.pivot], rl: () => [wheels.rl.pivot], rr: () => [wheels.rr.pivot]
    };
    const restoreParts = (key) => { const g = goneObjs[key]; if (!g) return; for (const [o, v] of g) o.visible = v; delete goneObjs[key]; };
    const snapParts = (objs) => {
      car.updateWorldMatrix(true, true); const inv = new T3.Matrix4().copy(car.matrixWorld).invert(), g = new T3.Group();
      for (const o of objs) { const c = o.clone(); c.traverse(q => q.layers.set(0)); c.matrixAutoUpdate = false; c.matrix.copy(inv).multiply(o.matrixWorld); g.add(c); }
      car.matrixWorld.decompose(g.position, g.quaternion, g.scale); return g;
    };
    const api = {
      group: car, setLod, chassis, wheels, driver, haloStrut, rainLight, M, blob, livTex, brakeDiscs: [wheels.fl.disc, wheels.fr.disc, wheels.rl.disc, wheels.rr.disc],
      setLivery(p, s, style, num) {
        if (M.body.map) M.body.map.dispose();
        M.body.map = makeLivery(p, s, style, num); M.body.needsUpdate = true;
        M.accent.color.copy(col(s)); M.helmet.color.copy(col(s));
      },
      setTyre(c) {
        const cv = M.tyreTex.image, g = cv.getContext('2d');
        const grd = g.createLinearGradient(0, 0, 0, 256); grd.addColorStop(0, '#1b1b1d'); grd.addColorStop(0.5, '#141416'); grd.addColorStop(1, '#1b1b1d');
        g.fillStyle = grd; g.fillRect(0, 0, 16, 256); g.fillStyle = COMPOUND[c] || COMPOUND.medium; g.fillRect(0, 256 * 0.065, 16, 9); g.fillRect(0, 256 * 0.935 - 9, 16, 9);
        g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, 256 * 0.2, 16, 2); g.fillRect(0, 256 * 0.8, 16, 2); M.tyreTex.needsUpdate = true;
      },
      // wing set-up: levels 0..1, front-wing philosophy (loaded / outwash / inwash), rear shape (conv / spoon / barn / macarena) and DRS actuation (trail / center / drop)
      setWings(s) {
        s = s || {}; const fl = s.fw == null ? 0.5 : s.fw, rl = s.rw == null ? 0.5 : s.rw, ft = s.fwType || 'loaded', rt = s.rwType || 'conv', da = s.drsAct || 'trail';
        for (const e of fwEls) {
          let r = e.base - (fl - 0.5) * 0.36 * (1 + 0.22 * e.i);
          if (e.out) r += ft === 'outwash' ? 0.10 + 0.055 * e.i : ft === 'loaded' ? -0.035 * e.i : 0.03 * e.i;
          e.m.rotation.z = r;
        }
        for (const sg of [-1, 1]) { const h = fwHalves[sg]; if (h && h.ep) { h.ep.rotation.y = ft === 'inwash' ? -0.13 * sg : 0; h.ep.scale.y = ft === 'outwash' ? 1.12 : 1; } }
        RW_BASE = -0.15 - (rl - 0.5) * 0.34; rwMain.rotation.z = RW_BASE + (dmgState.rw > 0.6 ? 0.2 : 0);
        FLAP_CLOSED = -0.26 - (rl - 0.5) * 0.62;
        const barn = rt === 'barn', spoon = rt === 'spoon' || rt === 'macarena';
        rwMain.scale.set(barn ? 1.28 : spoon ? 0.88 : 1, barn ? 1.12 : 1, 1); flapMesh.scale.set(barn ? 1.25 : spoon ? 0.9 : 1, 1, 1);
        rwMain.position.y = barn ? 0.90 : spoon ? 0.83 : 0.86; spoonM.visible = spoon; cutOuts.forEach(m => m.visible = rt === 'macarena');
        // flap hinge: trailing edge, centre or leading edge
        if (da === 'trail') { flap.position.x = -2.57; flapMesh.position.x = 0.135; FLAP_OPEN = FLAP_CLOSED + 0.55; }
        else if (da === 'center') { flap.position.x = -2.435; flapMesh.position.x = 0; FLAP_OPEN = FLAP_CLOSED + 1.9; }
        else { flap.position.x = -2.30; flapMesh.position.x = -0.135; FLAP_OPEN = FLAP_CLOSED + 0.36; }
        const keep = drsCur; drsCur = -1; api.setDrs(keep < 0 ? 0 : keep);
      },
      // DRS: 0 closed .. 1 fully open (the flap rotates about its hinge)
      setDrs(v) { if (Math.abs(v - drsCur) < 0.002) return; drsCur = v; flap.rotation.z = FLAP_CLOSED + (FLAP_OPEN - FLAP_CLOSED) * v; },
      // damage: values 0..1 per part
      setDamage(d) {
        Object.assign(dmgState, d);
        for (const k of Object.keys(goneObjs)) if (dmgState[k] < 0.05) restoreParts(k); // repaired in the pits
        const keepGone = Object.keys(goneObjs);
        for (const sgn of [-1, 1]) {
          const lv = sgn < 0 ? dmgState.fwL : dmgState.fwR, h = fwHalves[sgn];
          h.outer.visible = lv < 0.35; h.inner.rotation.x = lv > 0.7 ? 0.22 * sgn : 0; h.half.position.y = lv > 0.7 ? -0.02 : 0;
          rwEnds[sgn].visible = !(dmgState.rw > 0.45 && ((sgn < 0) === (dmgState.rwSide < 0)));
        }
        flap.visible = dmgState.rw < 0.92; rwMain.rotation.z = RW_BASE + (dmgState.rw > 0.6 ? 0.2 : 0);
        const dark = 1 - 0.42 * dmgState.body; M.body.color.setRGB(dark, dark, dark); M.body.roughness = 0.3 + 0.3 * dmgState.body; M.body.clearcoat = 1 - 0.7 * dmgState.body;
        for (const k of ['fl', 'fr', 'rl', 'rr']) {
          const w = wheels[k], v = dmgState[k], sgn = k[1] === 'r' ? 1 : -1; w.pivot.rotation.x = v > 0.5 ? 0.09 * sgn * Math.min(1, (v - 0.5) * 3) : 0; w.spin.scale.set(1, v > 0.8 ? 0.86 : 1, v > 0.8 ? 0.86 : 1);
        }
        for (const k of keepGone) for (const [o] of goneObjs[k]) o.visible = false; // torn-off parts stay off whatever the damage code toggles
      },
      isGone(key) { return !!goneObjs[key]; },
      shed(key) {
        if (goneObjs[key] || !partObjs[key]) return null;
        const objs = partObjs[key]().filter(Boolean), g = snapParts(objs);
        goneObjs[key] = objs.map(o => [o, o.visible]); for (const o of objs) o.visible = false;
        return { obj: g, kind: (key === 'fl' || key === 'fr' || key === 'rl' || key === 'rr') ? 'wheel' : 'wing', part: key };
      },
      repairParts() { for (const k of Object.keys(goneObjs)) restoreParts(k); },
      // st: physics state. pose uses sim coords (x, y) and heading psi
      pose(st, extra) {
        car.position.set(st.x, st.h || 0, -st.y); car.rotation.set(Math.atan(st.sL || 0), st.psi, Math.atan(st.sF || 0));
        const roll = AXc().clamp(st.ays * 0.0065, -0.11, 0.11), pitch = RAKE + AXc().clamp(st.axs * 0.0042, -0.06, 0.05);
        chassis.rotation.set(roll, 0, pitch);
        chassis.position.y = 0.0 + (extra ? extra.heave || 0 : 0);
        wheels.fl.pivot.rotation.y = wheels.fr.pivot.rotation.y = st.steer;
        wheels.fl.spin.rotation.z = wheels.fr.spin.rotation.z = -st.wF;
        wheels.rl.spin.rotation.z = wheels.rr.spin.rotation.z = -st.wR;
        const b = Math.min(1, st.brk);
        M.rain.emissiveIntensity = (extra && extra.rainOn) ? (0.5 + 0.5 * (Math.sin(performance.now() / 110) > 0 ? 1 : 0.2)) * 4 : 0.2 + b * 4;
        for (const d of api.brakeDiscs) d.emissiveIntensity = b * Math.min(1, st.u / 60) * (extra && extra.night ? 1.5 : 0.35);
        if (st.drs != null) api.setDrs(st.drs);
      },
      setGhost(on, tint) {
        car.traverse(o => {
          if (o.isMesh && o !== blob) {
            if (!o.userData.orig) o.userData.orig = o.material;
            if (on) { const m = o.userData.orig.clone(); m.transparent = true; m.opacity = 0.42; m.depthWrite = false; if (tint) { if (m.emissive) { m.emissive = new T3.Color(tint); m.emissiveIntensity = 0.5; } } o.material = m; o.castShadow = false; }
            else o.material = o.userData.orig;
          }
        });
        blob.visible = !on;
      }
    };
    return api;
  }

  (root.AX = root.AX || {}).buildCar = buildCar;
  root.AX.makeLivery = makeLivery;
})(typeof window !== 'undefined' ? window : globalThis);
