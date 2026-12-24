/* APEXLINE — circuit scenery: textures, track ribbons, terrain, props, wet-surface shader. Needs THREE + AX.tracks. */
(function (root) {
  'use strict';
  const T3 = root.THREE, AX = root.AX = root.AX || {};
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const col = hex => new T3.Color(hex).convertSRGBToLinear();

  // shared uniforms (updated every frame by the game)
  const FX = AX.FX, wetU = FX.U.uWet, timeU = { value: 0 }, windU = { value: 2 };
  AX.wetU = wetU; AX.timeU = timeU; AX.windU = windU;

  // ------------------------------------------------------------------ deterministic noise
  function hash2(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967295;
  }
  function vnoise(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  }
  function fbm(x, y, seed, oct) {
    let s = 0, a = 0.5, f = 1; for (let i = 0; i < (oct || 4); i++) { s += a * vnoise(x * f, y * f, seed + i * 17); f *= 2.03; a *= 0.5; } return s;
  }
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

  // surface shader (grain, relief, wetness, puddles): see fx.js
  const applyWet = (m, tag, o) => FX.surf(m, tag, o);
  AX.applyWet = applyWet;

  // ------------------------------------------------------------------ textures (generated once)
  const TEX = {};
  function canvasTex(w, h, draw, repeat, srgb) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
    const t = new T3.CanvasTexture(cv); if (repeat) { t.wrapS = t.wrapT = T3.RepeatWrapping; } t.anisotropy = 8; if (srgb !== false) t.encoding = T3.sRGBEncoding; return t;
  }
  function noiseFill(g, w, h, base, amp, blotch) {
    const img = g.createImageData(w, h), d = img.data, r = rng(7);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, bl = blotch ? (fbm(x / w * 6, y / h * 6, 3, 3) - 0.5) * blotch : 0, n = (r() - 0.5) * amp + bl;
      d[i] = base[0] + n; d[i + 1] = base[1] + n; d[i + 2] = base[2] + n; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  function textures() {
    if (TEX.ready) return TEX;
    TEX.asphalt = canvasTex(512, 512, (g, w, h) => {
      noiseFill(g, w, h, [62, 64, 69], 22, 26);
      // two rubbered lanes and a darker racing groove
      for (const [c, wd, a] of [[0.30, 0.09, 0.22], [0.70, 0.09, 0.22], [0.5, 0.05, 0.10]]) {
        const gr = g.createLinearGradient((c - wd) * w, 0, (c + wd) * w, 0);
        gr.addColorStop(0, 'rgba(8,8,10,0)'); gr.addColorStop(0.5, `rgba(8,8,10,${a})`); gr.addColorStop(1, 'rgba(8,8,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
      g.fillStyle = 'rgba(245,245,245,.92)'; g.fillRect(w * 0.012, 0, w * 0.011, h); g.fillRect(w * 0.977, 0, w * 0.011, h);
    }, true);
    TEX.runoff = canvasTex(256, 256, (g, w, h) => noiseFill(g, w, h, [96, 98, 102], 18, 20), true);
    TEX.kerb = canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = '#d31f26'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#f2f2f2'; g.fillRect(0, h / 2, w, h / 2);
      const img = g.getImageData(0, 0, w, h), d = img.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 20; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(img, 0, 0);
    }, true);
    TEX.grass = canvasTex(512, 512, (g, w, h) => {
      noiseFill(g, w, h, [118, 120, 112], 40, 60);
      g.globalAlpha = 0.18; for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#000000'; g.fillRect(Math.random() * w, Math.random() * h, 1.4, 3 + Math.random() * 5); } g.globalAlpha = 1;
    }, true);
    TEX.barrier = canvasTex(1024, 128, (g, w, h) => {
      // four advertising boards per 16 m tile (all fictional sponsors) above a concrete plinth
      const ads = [['NOVA', '#0f4fa8', '#ffffff'], ['TERRAFLUX', '#e8e8ea', '#c8221d'], ['AEROLINE', '#14161b', '#f4c20d'], ['VANTA', '#d52b2b', '#ffffff'], ['KITE', '#1c8a5a', '#ffffff'], ['ORBITAL', '#f4f4f6', '#101a33'], ['SOLARIS', '#f28a1a', '#14161b'], ['PULSE', '#6b3fd0', '#ffffff']];
      g.fillStyle = '#b9bcc4'; g.fillRect(0, 0, w, h);
      const pw = w / 4, k0 = Math.floor(Math.random() * 4);
      for (let i = 0; i < 4; i++) {
        const ad = ads[(k0 + i * 2 + (i > 1 ? 1 : 0)) % ads.length]; g.fillStyle = ad[1]; g.fillRect(i * pw + 6, h * 0.08, pw - 12, h * 0.62);
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.strokeRect(i * pw + 9, h * 0.08 + 3, pw - 18, h * 0.62 - 6);
        g.fillStyle = ad[2]; g.font = '700 ' + Math.floor(h * 0.38) + 'px Rajdhani, Arial Narrow, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ad[0], i * pw + pw / 2, h * 0.39);
      }
      g.fillStyle = '#2a3140'; g.fillRect(0, h * 0.76, w, h * 0.24);
      g.fillStyle = '#8a8f99'; g.fillRect(0, h * 0.72, w, 4); g.fillRect(0, 0, w, 4);
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#e8e8ea' : '#d52b2b'; g.fillRect(i * w / 8, h * 0.84, w / 8, h * 0.07); }
    }, true);
    TEX.tyres = canvasTex(256, 64, (g, w, h) => {
      g.fillStyle = '#15161a'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) for (let y = 0; y < h; y += 21) { g.fillStyle = (x / 32 + y / 21) % 2 ? '#0a0a0c' : '#1d1e23'; g.beginPath(); g.ellipse(x + 16, y + 10, 15, 9, 0, 0, 6.3); g.fill(); g.fillStyle = '#c8c8cc'; g.fillRect(x + 4, y + 8, 24, 2); }
    }, true);
    // spectators: one tile = 8 m x 4 m of seating (4 benches), with people ~0.5 m wide, so it must be repeated, never stretched
    TEX.crowd = canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = '#343a4a'; g.fillRect(0, 0, w, h); const r = rng(5);
      const cl = ['#b8433c', '#3f67b5', '#dcdcdc', '#d9a21f', '#3f8a5d', '#5a5f70', '#8e5ab8', '#cf6a2a'], sk = ['#d8b08c', '#b98160', '#8d5b3c', '#f0cfae', '#6e4630'];
      for (let row = 0; row < 4; row++) {
        const y0 = row * 32; g.fillStyle = row % 2 ? '#2b2f3d' : '#373d4f'; g.fillRect(0, y0, w, 32);
        for (let x = 3; x < w; x += 17 + r() * 5) {
          if (r() < 0.1) continue;
          g.fillStyle = cl[Math.floor(r() * cl.length)]; g.fillRect(x, y0 + 14, 13, 14);
          g.fillStyle = sk[Math.floor(r() * sk.length)]; g.beginPath(); g.arc(x + 6.5, y0 + 9, 4.6, 0, 6.3); g.fill();
          if (r() < 0.25) { g.fillStyle = cl[Math.floor(r() * cl.length)]; g.fillRect(x + 2, y0 + 3, 9, 3); }
        }
        g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, y0 + 29, w, 3);
      }
    }, true);
    TEX.windows = canvasTex(256, 64, (g, w, h) => {
      g.fillStyle = '#d7dbe2'; g.fillRect(0, 0, w, h); g.fillStyle = '#233a55';
      for (let x = 6; x < w; x += 20) g.fillRect(x, 10, 14, 34);
      g.fillStyle = '#a3a9b5'; g.fillRect(0, h - 10, w, 10);
    }, true);
    TEX.checker = canvasTex(128, 32, (g, w, h) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#101010' : '#f4f4f4'; g.fillRect(x * 8, y * 8, 8, 8); } });
    TEX.grid = canvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(245,245,245,.95)'; g.lineWidth = 6;
      for (let c = 0; c < 2; c++) { const x = w * (c ? 0.58 : 0.14); g.strokeRect(x, h * 0.1, w * 0.28, h * 0.6); }
    });
    TEX.fence = canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(210,214,222,.75)'; g.lineWidth = 2; for (let i = -64; i < 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } }, true);
    TEX.drs = canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(34,230,120,0.30)'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(210,255,225,.85)'; g.lineWidth = 10; g.lineJoin = 'miter';
      for (const y of [30, 90]) { g.beginPath(); g.moveTo(w * 0.18, y + 22); g.lineTo(w * 0.5, y - 8); g.lineTo(w * 0.82, y + 22); g.stroke(); }
    }, true);
    TEX.sign = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#0c7a43'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#fff'; g.font = '700 84px Rajdhani, Arial Narrow, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DRS', w / 2, h / 2 + 4); });
    TEX.signEnd = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#1b1f27'; g.fillRect(0, 0, w, h); g.strokeStyle = '#38e08a'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#fff'; g.font = '700 54px Rajdhani, Arial Narrow, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DRS END', w / 2, h / 2 + 4); g.strokeStyle = '#38e08a'; g.lineWidth = 7; g.beginPath(); g.moveTo(40, 22); g.lineTo(216, 106); g.moveTo(216, 22); g.lineTo(40, 106); g.stroke(); });
    TEX.mow = null;
    TEX.ready = true; return TEX;
  }

  // ------------------------------------------------------------------ geometry helpers
  function mergeGeos(list) {
    let vc = 0, ic = 0; for (const g of list) { vc += g.attributes.position.count; ic += g.index ? g.index.count : g.attributes.position.count; }
    const P = new Float32Array(vc * 3), N = new Float32Array(vc * 3), C = new Float32Array(vc * 3), I = new Uint32Array(ic);
    let vo = 0, io = 0;
    for (const g of list) {
      const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, cnt = p.count;
      P.set(p.array, vo * 3); N.set(n.array, vo * 3); C.set(c.array, vo * 3);
      if (g.index) for (let i = 0; i < g.index.count; i++) I[io++] = g.index.array[i] + vo; else for (let i = 0; i < cnt; i++) I[io++] = i + vo;
      vo += cnt;
    }
    const out = new T3.BufferGeometry();
    out.setAttribute('position', new T3.BufferAttribute(P, 3)); out.setAttribute('normal', new T3.BufferAttribute(N, 3)); out.setAttribute('color', new T3.BufferAttribute(C, 3)); out.setIndex(new T3.BufferAttribute(I, 1));
    return out;
  }
  function colored(geo, hex, jitter) {
    const c = col(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3), r = rng(Math.floor(Math.random() * 1e6));
    for (let i = 0; i < n; i++) { const j = 1 + (jitter ? (r() - 0.5) * jitter : 0); a[i * 3] = c.r * j; a[i * 3 + 1] = c.g * j; a[i * 3 + 2] = c.b * j; }
    geo.setAttribute('color', new T3.BufferAttribute(a, 3)); return geo;
  }
  function placed(geo, x, y, z, sx, sy, sz) { const m = new T3.Matrix4().compose(new T3.Vector3(x, y, z), new T3.Quaternion(), new T3.Vector3(sx || 1, sy || sx || 1, sz || sx || 1)); geo.applyMatrix4(m); return geo; }

  // ------------------------------------------------------------------ themes
  const THEMES = {
    temperate: { grass: '#5b8a3c', hill: 55, trees: 1500, mix: 0.45, mount: '#6f8199', snow: 0, rocks: 0, sand: 0 },
    desert:    { grass: '#c9a46c', hill: 70, trees: 220, mix: 0.0, mount: '#b9774d', snow: 0, rocks: 260, sand: 1, shrub: true },
    forest:    { grass: '#3f6b2c', hill: 85, trees: 3000, mix: 0.1, mount: '#4d6277', snow: 0, rocks: 40, sand: 0 },
    harbour:   { grass: '#8d9094', hill: 6, trees: 80, mix: 0.7, mount: '#7d8fa5', snow: 0, rocks: 0, sand: 0, harbour: true },
    alpine:    { grass: '#7e977a', hill: 150, trees: 1500, mix: 0.05, mount: '#9aa8bd', snow: 1, rocks: 140, sand: 0 }
  };

  // ------------------------------------------------------------------ build the whole circuit
  function buildWorld(T, scene, quality, seed, line) {
    const tex = textures(), th = THEMES[T.theme] || THEMES.temperate, N = T.N, ds = T.ds;
    const group = new T3.Group(); scene.add(group);
    const disposables = [];
    const hq = quality === 'high', mq = quality !== 'low';
    const world = { group, theme: th }, gKind = th.sand ? 'sand' : th.harbour ? 'asphalt' : 'grass';
    const veg = [], stands = []; // scattered trees, rocks and boxes; footprints of the stands and pit buildings they must keep out of
    const ground = []; // spots where something stands on the ground: they get a soft dark patch
    const R = rng(T.seed * 7919 + (seed || 0));

    // ---- helpers
    const Wp = (i, off, y) => [T.x[i] + T.nx[i] * off, y + T.hAt(i, off), -(T.y[i] + T.ny[i] * off)]; // sample, lateral offset, height above the road surface
    function ribbon(i0, i1, offA, offB, y, vScale, cols) {
      // offA/offB: numbers or functions(i), offB > offA. cols: strips across the width, so a road that twists into a banked corner stays smooth
      const fa = typeof offA === 'function' ? offA : () => offA, fb = typeof offB === 'function' ? offB : () => offB, C = (cols || 1) + 1, E = FX.edge(T);
      const cnt = i1 - i0 + 1, pos = new Float32Array(cnt * C * 3), uv = new Float32Array(cnt * C * 2), trk = new Float32Array(cnt * C * 2), nrm = new Float32Array(cnt * C * 3), idx = [];
      for (let k = 0; k < cnt; k++) {
        const i = (i0 + k) % N, a = fa(i), b = fb(i), v = (k * ds) / vScale;
        for (let c = 0; c < C; c++) { const u = c / (C - 1), o = a + (b - a) * u, n = k * C + c; pos.set(Wp(i, o, y), n * 3); uv[n * 2] = u; uv[n * 2 + 1] = v; trk[n * 2] = (o + E) / (2 * E); trk[n * 2 + 1] = (i0 + k) / N; nrm[n * 3 + 1] = 1; if (k < cnt - 1 && c < C - 1) idx.push(n, n + C, n + 1, n + 1, n + C, n + C + 1); }
      }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.BufferAttribute(uv, 2)); g.setAttribute('aTrk', new T3.BufferAttribute(trk, 2)); g.setAttribute('normal', new T3.BufferAttribute(nrm, 3)); g.setIndex(idx);
      disposables.push(g); return g;
    }
    const mat = (m) => { disposables.push(m); return m; };
    // flat marking across the whole road at track position `a` (a = T.at(s)): follows banking and slope
    function crossQuad(a, halfW, halfL, up, uRep) {
      const pos = new Float32Array(12), uv = new Float32Array(8), nrm = new Float32Array(12); let n = 0;
      for (const [sx, st] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const off = sx * halfW, fi = a.i + ((a.x - T.x[a.i]) * a.tx + (a.y - T.y[a.i]) * a.ty + st * halfL) / ds; pos.set([a.x + a.nx * off + a.tx * st * halfL, T.surfH(fi, off) + up, -(a.y + a.ny * off + a.ty * st * halfL)], n * 3);
        uv.set([sx < 0 ? 0 : uRep, st < 0 ? 0 : 1], n * 2); nrm.set([0, 1, 0], n * 3); n++;
      }
      const e1 = [pos[3] - pos[0], pos[4] - pos[1], pos[5] - pos[2]], e2 = [pos[6] - pos[0], pos[7] - pos[1], pos[8] - pos[2]], ny = e1[2] * e2[0] - e1[0] * e2[2];
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.BufferAttribute(uv, 2)); g.setAttribute('normal', new T3.BufferAttribute(nrm, 3));
      g.setIndex(ny > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]); disposables.push(g); return g;
    }

    // flat soft discs lying on the ground: [x, z, radius, height (optional)]
    function discs(list, m) {
      const g = new T3.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); const im = new T3.InstancedMesh(g, m, Math.max(1, list.length)), m4 = new T3.Matrix4(), q = new T3.Quaternion(), up = new T3.Vector3(0, 1, 0), nn = new T3.Vector3();
      list.forEach(([x, z, r, y], k) => { const e = Math.min(4, r), hx = world.terrainH(x + e, z) - world.terrainH(x - e, z), hz = world.terrainH(x, z + e) - world.terrainH(x, z - e); if (y == null) { nn.set(-hx, 2 * e, -hz).normalize(); q.setFromUnitVectors(up, nn); } else q.set(0, 0, 0, 1);
        m4.compose(new T3.Vector3(x, (y == null ? world.terrainH(x, z) : y) + 0.07, z), q, new T3.Vector3(r, 1, r)); im.setMatrixAt(k, m4); });
      im.count = list.length; im.frustumCulled = false; im.userData.noAO = true; group.add(im); disposables.push(g, m, im); return im;
    }

    // ---- asphalt, runoff, kerbs, grid, finish line
    const mAsph = applyWet(mat(new T3.MeshStandardMaterial({ map: tex.asphalt, roughness: 0.92, metalness: 0, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -2 })), 'asph', { kind: 'asphalt', ground: true, track: true, dark: 0.45, puddle: 1.0, wetRough: 0.3 });
    const road = new T3.Mesh(ribbon(0, N, -T.halfW, T.halfW, 0.012, T.w, 12), mAsph); road.receiveShadow = true; group.add(road);
    const mRun = applyWet(mat(new T3.MeshStandardMaterial({ map: tex.runoff, roughness: 0.92, color: 0xcfd2d8, polygonOffset: true, polygonOffsetFactor: -0.25, polygonOffsetUnits: -1 })), 'run', { kind: 'asphalt', ground: true, track: true, dark: 0.5, puddle: 0.9, wetRough: 0.4 });
    tex.runoff.repeat.set(1, 1);
    const runExtra = T.kerbW + T.runoff;
    for (const sgn of [1, -1]) {
      const lim = i => Math.min(T.halfW + runExtra, T.barAt(i, sgn));
      const g = ribbon(0, N, sgn > 0 ? T.halfW - 0.2 : i => -lim(i), sgn > 0 ? lim : -T.halfW + 0.2, 0.006, 8, 5);
      const m = new T3.Mesh(g, mRun); m.receiveShadow = true; group.add(m);
    }
    const mKerb = applyWet(mat(new T3.MeshStandardMaterial({ map: tex.kerb, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })), 'kerb', { relief: [tex.kerb, 'kerb', 2.2], n: 0.9, grain: 0.2, ground: true, track: true, dark: 0.6, puddle: 0.0, wetRough: 0.3 });
    {
      const kl = ribbon(0, N, T.halfW, i => T.halfW + T.kerbL[i], 0.03, 2.0), kr = ribbon(0, N, i => -T.halfW - T.kerbR[i], -T.halfW, 0.03, 2.0);
      for (const g of [kl, kr]) { const m = new T3.Mesh(g, mKerb); m.receiveShadow = true; group.add(m); }
    }
    // start/finish line + grid boxes
    const mCheck = mat(new T3.MeshStandardMaterial({ map: tex.checker, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -6 }));
    tex.checker.repeat.set(T.w / 5.6, 1); tex.checker.wrapS = T3.RepeatWrapping;
    const lineI = 0, a0 = T.at(0);
    {
      const m = new T3.Mesh(crossQuad(a0, T.halfW, 0.7, 0.02, 1), mCheck); group.add(m);
    }
    {
      const mGrid = mat(new T3.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.7, side: T3.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1.25, polygonOffsetUnits: -5 }));
      // painted exactly where the cars line up: slot k is 10 m + k * 8.5 m before the line, alternating sides (same numbers as gridSlot in game.js)
      const quads = []; for (let k = 0; k < 22; k++) { const s = T.L - 10 - k * 8.5 + 3.1, lat = k % 2 === 0 ? -3 : 3; quads.push([s, lat, 1.35, 0.09], [s - 0.6, lat - 1.26, 0.09, 0.6], [s - 0.6, lat + 1.26, 0.09, 0.6]); }
      const pos = new Float32Array(quads.length * 12), nrm = new Float32Array(quads.length * 12), idx = [];
      quads.forEach(([s, lat, hw, hl], n) => { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], v) => { const p = T.at(s + b * hl), o = lat + a * hw; pos.set([p.x + p.nx * o, T.hAt(p.i, o) + 0.025, -(p.y + p.ny * o)], (n * 4 + v) * 3); nrm[(n * 4 + v) * 3 + 1] = 1; }); const q = n * 4; idx.push(q, q + 2, q + 1, q, q + 3, q + 2); });
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('normal', new T3.BufferAttribute(nrm, 3)); g.setIndex(idx); disposables.push(g);
      const m = new T3.Mesh(g, mGrid); group.add(m);
    }

    // ---- racing line overlay, coloured by pedal use (green = throttle, red = brake, white = coast)
    let lineMesh = null;
    if (line) {
      const cnt = N + 1, pos = new Float32Array(cnt * 6), colr = new Float32Array(cnt * 6), idx = [];
      const sm = new Float32Array(N); for (let i = 0; i < N; i++) { let s = 0; for (let q = -6; q <= 6; q++) s += line.act[(i + q + N) % N]; sm[i] = s / 13; }
      for (let k = 0; k < cnt; k++) {
        const i = k % N, nx = -line.ty[i], ny = line.tx[i], a = sm[i];
        pos.set([line.x[i] + nx * 0.5, T.hAt(i, line.off[i] + 0.5) + 0.06, -(line.y[i] + ny * 0.5), line.x[i] - nx * 0.5, T.hAt(i, line.off[i] - 0.5) + 0.06, -(line.y[i] - ny * 0.5)], k * 6);
        let r, g, b; if (a > 0) { r = lerp(0.9, 0.1, Math.min(1, a * 2.2)); g = lerp(0.9, 0.95, Math.min(1, a * 2.2)); b = lerp(0.9, 0.3, Math.min(1, a * 2.2)); } else { r = lerp(0.9, 1.0, Math.min(1, -a * 2.2)); g = lerp(0.9, 0.12, Math.min(1, -a * 2.2)); b = lerp(0.9, 0.1, Math.min(1, -a * 2.2)); }
        const c = col(new T3.Color(r, g, b).getHex()); // already linear-ish; keep bright
        colr.set([r * r, g * g, b * b, r * r, g * g, b * b], k * 6);
        if (k < cnt - 1) { const a0 = k * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
      }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('color', new T3.BufferAttribute(colr, 3)); g.setIndex(idx); disposables.push(g);
      // make sure the face points up
      const nrm = new Float32Array(cnt * 6); for (let i = 0; i < cnt * 2; i++) nrm[i * 3 + 1] = 1; g.setAttribute('normal', new T3.BufferAttribute(nrm, 3));
      lineMesh = new T3.Mesh(g, mat(new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false, side: T3.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1.75, polygonOffsetUnits: -7 })));
      lineMesh.renderOrder = 3; lineMesh.visible = AX.S ? AX.S.line !== false : true; group.add(lineMesh);
    }
    world.setLine = on => { if (lineMesh) lineMesh.visible = !!on; };
    // live racing line: forward-simulates the player's speed along the line.
    // green = accelerate, red = brake, white = lift / hold, faint grey = beyond the look-ahead window
    const LW = 190, lineTgt = new Float32Array(N * 3), lineCur = new Float32Array(N * 3), simV = new Float32Array(LW + 2), limV = new Float32Array(LW + 2);
    for (let i = 0; i < N; i++) { lineTgt[i * 3] = lineTgt[i * 3 + 1] = lineTgt[i * 3 + 2] = 0.62; }
    lineCur.set(lineTgt);
    const GREEN = [0.05, 0.9, 0.22], RED = [1, 0.06, 0.06], WHITE = [0.95, 0.95, 0.95];
    world.updateLine = (i0, v, gf, dt) => {
      if (!lineMesh || !line || !lineMesh.visible) return;
      const colA = lineMesh.geometry.attributes.color, arr = colA.array, ab = 34 * Math.max(0.6, gf), cnt = N + 1;
      // brake-limited speed envelope (backwards pass)
      for (let k = 0; k <= LW; k++) limV[k] = line.v[(i0 + k) % N] * gf * 0.985;
      for (let k = LW - 1; k >= 0; k--) { const j = (i0 + k) % N, lim = Math.sqrt(limV[k + 1] * limV[k + 1] + 2 * ab * line.dsL[j]); if (lim < limV[k]) limV[k] = lim; }
      let vs = v; const fade = 0.62;
      for (let k = 0; k < LW; k++) {
        const j = (i0 + k) % N, L = limV[k], ratio = vs / Math.max(L, 5), ramp = limV[k + 1] < L * 0.993; let c;
        if (ratio > 1.05 || (ramp && ratio > 0.965)) { c = RED; vs = Math.max(limV[k + 1], vs - ab * line.dsL[j] / Math.max(vs, 8)); }
        else if (ratio < 0.955) { c = GREEN; vs = Math.min(L, Math.sqrt(vs * vs + 2 * (11 * (1 - Math.pow(vs / 95, 1.5)) + 1.4) * line.dsL[j])); }
        else { c = WHITE; vs += (L - vs) * 0.2; }
        const o = j * 3; lineTgt[o] = c[0]; lineTgt[o + 1] = c[1]; lineTgt[o + 2] = c[2];
      }
      for (let k = LW; k < N; k++) { const o = ((i0 + k) % N) * 3; lineTgt[o] = lineTgt[o + 1] = lineTgt[o + 2] = fade; }
      for (let i = 0; i < N; i++) { // ease towards the target colour so changes do not flicker
        const o = i * 3, ke = Math.min(1, dt * 9);
        lineCur[o] += (lineTgt[o] - lineCur[o]) * ke; lineCur[o + 1] += (lineTgt[o + 1] - lineCur[o + 1]) * ke; lineCur[o + 2] += (lineTgt[o + 2] - lineCur[o + 2]) * ke;
      }
      for (let k = 0; k < cnt; k++) { const o = (k % N) * 3, r = lineCur[o] * lineCur[o], g2 = lineCur[o + 1] * lineCur[o + 1], b = lineCur[o + 2] * lineCur[o + 2]; arr[k * 6] = r; arr[k * 6 + 1] = g2; arr[k * 6 + 2] = b; arr[k * 6 + 3] = r; arr[k * 6 + 4] = g2; arr[k * 6 + 5] = b; }
      colA.needsUpdate = true;
    };
    world.wetMats = [mAsph, mRun, mKerb];

    // ---- barriers (walls facing the track) + tyre stacks on corner outsides
    const mBar = applyWet(mat(new T3.MeshStandardMaterial({ map: tex.barrier, roughness: 0.75, side: T3.DoubleSide })), 'bar', { relief: [tex.barrier, 'bar', 1.6], n: 0.5, grain: 0.14, dark: 0.7, puddle: 0, wetRough: 0.5 });
    tex.barrier.repeat.set(1, 1);
    for (const sgn of [1, -1]) {
      const cnt = N + 1, pos = new Float32Array(cnt * 9), uv = new Float32Array(cnt * 6), nrm = new Float32Array(cnt * 9), idx = [];
      const H = 1.25;
      for (let k = 0; k < cnt; k++) { // three rows: a skirt below ground level (hides any gap on slopes), the foot, the top
        const i = k % N, off = sgn * T.barAt(i, sgn), b0 = Wp(i, off, -1.2), b = Wp(i, off, 0), t = Wp(i, off, H);
        pos.set(b0, k * 9); pos.set(b, k * 9 + 3); pos.set(t, k * 9 + 6);
        const v = k * ds / 16 * sgn; uv.set([v, 0, v, 0, v, 1], k * 6);
        const nx = -sgn * T.nx[i], nz = sgn * T.ny[i]; nrm.set([nx, 0, nz, nx, 0, nz, nx, 0, nz], k * 9);
        if (k < cnt - 1) { const a = k * 3, q = (r0, r1, n0, n1) => { if (sgn > 0) idx.push(r0, n0, r1, r1, n0, n1); else idx.push(r0, r1, n0, r1, n1, n0); }; q(a, a + 1, a + 3, a + 4); q(a + 1, a + 2, a + 4, a + 5); }
      }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.BufferAttribute(uv, 2)); g.setAttribute('normal', new T3.BufferAttribute(nrm, 3)); g.setIndex(idx);
      disposables.push(g); const m = new T3.Mesh(g, mBar); m.receiveShadow = true; group.add(m);
    }
    // tyre walls: instanced stacks on the outside of heavy corners
    {
      const mTy = mat(FX.surf(new T3.MeshStandardMaterial({ map: tex.tyres, roughness: 0.95 }), 'tyw', { relief: [tex.tyres, 'tyres', 3], n: 0.9, grain: 0.2 }));
      const geo = new T3.BoxGeometry(2.2, 1.0, 1.0); disposables.push(geo);
      const spots = []; for (let i = 0; i < N; i += 5) { const kk = T.ks[i]; if (Math.abs(kk) > 0.008) spots.push([i, kk > 0 ? -1 : 1]); }
      if (spots.length) {
        const im = new T3.InstancedMesh(geo, mTy, spots.length * 2); const mtx = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler();
        spots.forEach(([i, sgn], n) => {
          for (let r = 0; r < 2; r++) {
            const p = Wp(i, sgn * (T.barAt(i, sgn) - 1.0 - r * 0.2), 0.5 + r * 1.0 - (T.barAt(i, sgn) < T.halfW + 5 ? 40 : 0)); e.set(0, Math.atan2(T.ty[i], T.tx[i]), 0); q.setFromEuler(e);
            mtx.compose(new T3.Vector3(p[0], p[1], p[2]), q, new T3.Vector3(1.1 * (ds * 5 / 2.2), 1, 1)); im.setMatrixAt(n * 2 + r, mtx);
          }
        });
        im.castShadow = false; group.add(im); disposables.push(im);
      }
    }

    // ---- terrain
    const bd = T.bounds, cx = (bd.minx + bd.maxx) / 2, cz = -(bd.miny + bd.maxy) / 2;
    const span = Math.max(bd.maxx - bd.minx, bd.maxy - bd.miny) + 2600, TSEG = hq ? 230 : mq ? 170 : 120;
    // coarse chamfer distance field (in cells) so far-away queries return instantly
    const cellS = T.cell, gx0 = Math.floor(bd.minx / cellS) - 12, gy0 = Math.floor(bd.miny / cellS) - 12, GW = Math.floor(bd.maxx / cellS) + 12 - gx0 + 1, GH = Math.floor(bd.maxy / cellS) + 12 - gy0 + 1;
    const dfield = new Float32Array(GW * GH).fill(1e3);
    for (let i = 0; i < N; i++) dfield[(Math.floor(T.y[i] / cellS) - gy0) * GW + (Math.floor(T.x[i] / cellS) - gx0)] = 0;
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const k = y * GW + x; let v = dfield[k]; if (x > 0) v = Math.min(v, dfield[k - 1] + 1); if (y > 0) { v = Math.min(v, dfield[k - GW] + 1); if (x > 0) v = Math.min(v, dfield[k - GW - 1] + 1.4); if (x < GW - 1) v = Math.min(v, dfield[k - GW + 1] + 1.4); } dfield[k] = v; }
    for (let y = GH - 1; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) { const k = y * GW + x; let v = dfield[k]; if (x < GW - 1) v = Math.min(v, dfield[k + 1] + 1); if (y < GH - 1) { v = Math.min(v, dfield[k + GW] + 1); if (x < GW - 1) v = Math.min(v, dfield[k + GW + 1] + 1.4); if (x > 0) v = Math.min(v, dfield[k + GW - 1] + 1.4); } dfield[k] = v; }
    function distToTrack(x, z) {
      const py = -z, cell = T.cell, gx = Math.floor(x / cell), gy = Math.floor(py / cell); let best = 1e9;
      { const fx = gx - gx0, fy = gy - gy0; if (fx < 0 || fy < 0 || fx >= GW || fy >= GH || dfield[fy * GW + fx] >= 8.5) return 700; }
      for (let r = 0; r <= 7; r++) {
        for (let a = gx - r; a <= gx + r; a++) for (let b = gy - r; b <= gy + r; b++) {
          if (Math.max(Math.abs(a - gx), Math.abs(b - gy)) !== r) continue;
          const arr = T.hash.get(a + ',' + b); if (!arr) continue;
          for (const i of arr) { const d = Math.hypot(x - T.x[i], py - T.y[i]); if (d < best) best = d; }
        }
        if (best < 1e9 && best < (r) * cell) break;
      }
      return best;
    }
    // hills along the lap: nearest track sample gives the road height; it fades out into the old terrain further away
    function elevInfo(x, z) {
      const py = -z, cell = T.cell, fx = Math.floor(x / cell) - gx0, fy = Math.floor(py / cell) - gy0;
      if (fx < 0 || fy < 0 || fx >= GW || fy >= GH || dfield[fy * GW + fx] >= 8.5) return [0, 0];
      const q = T.nearestGlobal(x, py), ad = Math.abs(q.d), hr = T.hAt(q.i, q.d), w = 1 - smooth(T.edgeD + 4, T.edgeD + 300, ad);
      return [hr * w, (1 - smooth(T.halfW + 0.5, T.halfW + 5, ad)) * 0.7];
    }
    world.elevAt = (x, z) => elevInfo(x, z)[0];
    function terrainH0(x, z) {
      const d = distToTrack(x, z); const mask = smooth(70, 420, d);
      const edge = 1 - smooth(span * 0.38, span * 0.5, Math.max(Math.abs(x - cx), Math.abs(z - cz)));
      const n = fbm(x * 0.0011, z * 0.0011, T.seed, 5), ridge = Math.abs(fbm(x * 0.0021 + 9, z * 0.0021, T.seed + 3, 3) - 0.5) * 2;
      const hh = (n - 0.32) * th.hill * 2.0 + (1 - ridge) * th.hill * 0.5;
      return Math.max(-3, hh) * mask * edge - 0.02;
    }
    const terrainH = (x, z) => terrainH0(x, z) + elevInfo(x, z)[0]; // surface height, used to stand trees and rocks on the ground
    let meshH = terrainH; // replaced below by the exact height of the terrain mesh
    let groundMinY = 0; // lowest point of the terrain: the far ground disc must sit below it, or it hides the road in valleys
    world.terrainH = (x, z) => meshH(x, z);
    {
      const g = new T3.PlaneGeometry(span, span, TSEG, TSEG); g.rotateX(-Math.PI / 2); g.translate(cx, 0, cz);
      const p = g.attributes.position, cols = new Float32Array(p.count * 3), c1 = col(th.grass), rock = col(th.sand ? '#a5774f' : '#7d7a74'), snow = col('#f2f5fa');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), h = terrainH0(x, z), ei = elevInfo(x, z); p.setY(i, h + ei[0] - ei[1]);
        let c = c1.clone(); const slopeish = smooth(28, 80, h) * 0.8; c.lerp(rock, slopeish);
        if (th.snow) c.lerp(snow, smooth(45, 85, h + (fbm(x * 0.01, z * 0.01, 5, 2) - 0.5) * 30));
        const v = 0.9 + 0.2 * fbm(x * 0.02, z * 0.02, 9, 2); cols[i * 3] = c.r * v; cols[i * 3 + 1] = c.g * v; cols[i * 3 + 2] = c.b * v;
      }
      { // the ground may never rise above the road, kerbs or run-off, whatever the hills and banking do
        const TW = TSEG + 1, gx0t = p.getX(0), gz0t = p.getZ(0), stX = p.getX(1) - gx0t, stZ = p.getZ(TW) - gz0t, edgeD = T.edgeD || (T.halfW + T.kerbW + T.runoff);
        const Hy = new Float32Array(p.count); for (let i = 0; i < p.count; i++) Hy[i] = p.getY(i);
        const loc = (x, z) => { const fx = (x - gx0t) / stX, fz = (z - gz0t) / stZ; if (!(fx >= 0 && fz >= 0 && fx < TSEG && fz < TSEG)) return null; const ix = Math.floor(fx), iz = Math.floor(fz); return [ix, iz, fx - ix, fz - iz]; };
        const hMesh = (l) => { const a = l[1] * TW + l[0], b = a + TW, c = b + 1, d = a + 1; return l[2] + l[3] <= 1 ? Hy[a] + l[2] * (Hy[d] - Hy[a]) + l[3] * (Hy[b] - Hy[a]) : Hy[c] + (1 - l[2]) * (Hy[b] - Hy[c]) + (1 - l[3]) * (Hy[d] - Hy[c]); };
        meshH = (x, z) => { const l = loc(x, z); return l ? hMesh(l) : terrainH(x, z); };
        let lowered = 0;
        for (let pass = 0; pass < 5; pass++) {
          let ch = 0;
          for (let i = 0; i < N; i++) for (let k = -T.barR[i] - 0.4; k <= T.barL[i] + 0.4; k += 1.0) {
            const x = T.x[i] + T.nx[i] * k, z = -(T.y[i] + T.ny[i] * k), l = loc(x, z); if (!l) continue;
            const ex = hMesh(l) - (T.hAt(i, k) - 0.12);
            if (ex > 0) { const a = l[1] * TW + l[0], b = a + TW, c = b + 1, d = a + 1, vs = l[2] + l[3] <= 1 ? [a, b, d] : [b, c, d]; for (const v of vs) Hy[v] -= ex + 0.03; ch++; }
          }
          lowered += ch; if (!ch) break;
        }
        let mn = 0; for (let i = 0; i < p.count; i++) { p.setY(i, Hy[i]); if (Hy[i] < mn) mn = Hy[i]; }
        groundMinY = mn; world.terrainLowered = lowered;
      }
      g.setAttribute('color', new T3.BufferAttribute(cols, 3));
      const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 14, p.getZ(i) / 14);
      g.computeVertexNormals();
      const mT = applyWet(mat(new T3.MeshStandardMaterial({ map: tex.grass, vertexColors: true, roughness: 0.95, metalness: 0 })), 'ground', { kind: gKind, ground: true, dark: th.sand ? 0.62 : 0.55, puddle: 0.0, wetRough: 0.55 });
      const m = new T3.Mesh(g, mT); m.receiveShadow = true; m.userData.ground = true; group.add(m); disposables.push(g);
      const far = new T3.Mesh(new T3.CircleGeometry(12000, 24), mat(new T3.MeshStandardMaterial({ color: col(th.grass).multiplyScalar(0.8), roughness: 1 })));
      far.userData.ground = true; far.rotation.x = -Math.PI / 2; far.position.set(cx, Math.min(-0.5, groundMinY - 1.5), cz); group.add(far); disposables.push(far.geometry);
    }
    // ---- distant mountains
    {
      const seg = 96, ring = [], r0 = 4300;
      const pos = new Float32Array((seg + 1) * 2 * 3), cl = new Float32Array((seg + 1) * 2 * 3), idx = [];
      const cm = col(th.mount), sn = col('#eef2f8');
      for (let k = 0; k <= seg; k++) {
        const a = k / seg * Math.PI * 2, h = 260 + (th.snow ? 700 : th.hill > 40 ? 380 : 140) * (0.35 + fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, T.seed + 11, 4) * 1.3);
        pos.set([cx + Math.cos(a) * r0, -40, cz + Math.sin(a) * r0], k * 6); pos.set([cx + Math.cos(a) * r0 * 0.96, h, cz + Math.sin(a) * r0 * 0.96], k * 6 + 3);
        const cc = cm.clone(); const dark = 0.7 + 0.3 * fbm(a * 7, 1, 2, 3); cl.set([cc.r * dark * 0.7, cc.g * dark * 0.7, cc.b * dark * 0.7], k * 6);
        const top = th.snow ? cm.clone().lerp(sn, smooth(420, 800, h)) : cm.clone(); cl.set([top.r * dark, top.g * dark, top.b * dark], k * 6 + 3);
        if (k < seg) { const a0 = k * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
      }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('color', new T3.BufferAttribute(cl, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new T3.Mesh(g, mat(new T3.MeshLambertMaterial({ vertexColors: true, side: T3.DoubleSide }))); group.add(m); disposables.push(g);
    }

    // ---- trees / shrubs / rocks / containers
    const placeable = (x, z, min) => distToTrack(x, z) > min;
    function scatter(count, minDist, maxDist, fn) {
      let tries = 0, made = 0; const out = [];
      while (made < count && tries < count * 8) {
        tries++;
        const i = Math.floor(R() * N), side = R() < 0.5 ? -1 : 1, off = side * (minDist + Math.pow(R(), 1.8) * (maxDist - minDist));
        const x = T.x[i] + T.nx[i] * off + (R() - 0.5) * 30, y = T.y[i] + T.ny[i] * off + (R() - 0.5) * 30, z = -y;
        if (!placeable(x, z, minDist - 2)) continue; out.push([x, meshH(x, z), z]); made++;
      }
      return out;
    }
    const swayMat = (m, tag) => { // wind sway + wet darkening for instanced vegetation
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = timeU; sh.uniforms.uWindS = windU;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWindS;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x*0.11 + instanceMatrix[3].z*0.13;
          float sw = max(transformed.y - 1.2, 0.0);
          transformed.x += sin(uTime*1.7 + ph) * uWindS * 0.011 * sw + sin(uTime*0.9 + ph*2.0)*uWindS*0.006*sw;
          transformed.z += cos(uTime*1.3 + ph) * uWindS * 0.008 * sw;
          #endif
          vLeaf = transformed;`).replace('uniform float uWindS;', 'uniform float uWindS; varying vec3 vLeaf;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeaf; float lh( vec3 p ) { p = fract( p * vec3( 12.9898, 7.233, 4.145 ) ); p += dot( p, p.yzx + 19.19 ); return fract( ( p.x + p.y ) * p.z ); }')
          .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 q = floor( vLeaf * 9. ); float f = 1. - smoothstep( .3, 1.4, max( fwidth( vLeaf.x ), fwidth( vLeaf.y ) ) * 9. ); diffuseColor.rgb *= 1. + ( lh( q ) - .5 ) * .5 * f; diffuseColor.rgb *= .62 + .38 * smoothstep( 0., 5., vLeaf.y ); }'); // leafy grain, darker towards the inside and the base
      };
      m.customProgramCacheKey = () => 'sway' + tag; return m;
    };
    const treeCount = Math.floor(th.trees * (hq ? 1 : mq ? 0.65 : 0.3));
    if (treeCount > 0) {
      const mkCon = () => { const l = [colored(placed(new T3.CylinderGeometry(0.22, 0.3, 2.2, 6), 0, 1.1, 0), '#4a3626', 0.2)];
        for (let k = 0; k < 4; k++) l.push(colored(placed(new T3.ConeGeometry(2.5 - k * 0.5, 3.4, 8), 0, 3 + k * 2.2, 0), k % 2 ? '#2f5a2e' : '#2a5128', 0.25)); return mergeGeos(l); };
      const mkBroad = () => { const l = [colored(placed(new T3.CylinderGeometry(0.28, 0.4, 3.2, 6), 0, 1.6, 0), '#52402f', 0.2)];
        l.push(colored(placed(new T3.IcosahedronGeometry(2.8, 1), 0, 5.2, 0, 1.0, 0.95, 1.0), '#5a8a37', 0.35)); l.push(colored(placed(new T3.IcosahedronGeometry(2.0, 1), 1.5, 4.5, 0.8), '#6a9a3f', 0.35)); l.push(colored(placed(new T3.IcosahedronGeometry(1.8, 1), -1.3, 4.3, -0.9), '#4f7e33', 0.35)); return mergeGeos(l); };
      const mkShrub = () => mergeGeos([colored(placed(new T3.IcosahedronGeometry(1.1, 1), 0, 0.8, 0, 1.3, 0.8, 1.3), th.sand ? '#7f7a46' : '#4d7a35', 0.4)]);
      const kinds = th.shrub ? [['shrub', mkShrub, 1]] : [['con', mkCon, 1 - th.mix], ['broad', mkBroad, th.mix]];
      for (const [name, mk, frac] of kinds) {
        const n = Math.floor(treeCount * frac); if (n < 1) continue;
        const geo = mk(), mtl = swayMat(new T3.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), name);
        const im = new T3.InstancedMesh(geo, mtl, n); const pts = scatter(n, T.barrierOff + 22, 650, null);
        const m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(), c = new T3.Color();
        im.count = pts.length;
        pts.forEach((p, i) => {
          const s = (name === 'shrub' ? 0.7 : 0.8) + R() * 0.9; e.set((R() - 0.5) * 0.06, R() * 6.28, (R() - 0.5) * 0.06); q.setFromEuler(e);
          m4.compose(new T3.Vector3(p[0], p[1] - 0.2, p[2]), q, new T3.Vector3(s, s * (0.85 + R() * 0.4), s)); im.setMatrixAt(i, m4); ground.push([p[0], p[2], (name === 'broad' ? 3.6 : name === 'shrub' ? 2.0 : 2.9) * s]);
          c.setScalar(0.75 + R() * 0.4); if (th.snow) c.lerp(new T3.Color(1.6, 1.7, 1.8), 0.2 * R()); im.setColorAt(i, c);
        });
        im.castShadow = false; im.frustumCulled = false; veg.push(im); group.add(im); disposables.push(geo, im);
      }
    }
    if (th.rocks) {
      const geo = colored(new T3.DodecahedronGeometry(1, 0), th.sand ? '#b07a52' : '#78767a', 0.25); geo.computeVertexNormals(); const n = Math.floor(th.rocks * (mq ? 1 : 0.4));
      const im = new T3.InstancedMesh(geo, FX.surf(new T3.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), 'rock', { kind: 'concrete', n: 0.9, grain: 0.3 }), n);
      const pts = scatter(n, T.barrierOff + 14, 900, null); im.count = pts.length; const m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler();
      pts.forEach((p, i) => { const s = 1.2 + Math.pow(R(), 3) * (th.sand ? 14 : 8); e.set(R() * 3, R() * 6, R() * 3); q.setFromEuler(e); m4.compose(new T3.Vector3(p[0], p[1] + s * 0.3, p[2]), q, new T3.Vector3(s, s * (0.6 + R() * 0.5), s * (0.8 + R() * 0.4))); im.setMatrixAt(i, m4); ground.push([p[0], p[2], s * 1.7]); });
      im.frustumCulled = false; veg.push(im); group.add(im); disposables.push(geo, im);
    }
    if (th.harbour) { // containers and cranes
      const cg = new T3.BoxGeometry(12, 2.6, 2.5); const cmat = FX.surf(new T3.MeshStandardMaterial({ roughness: 0.7, metalness: 0.2 }), 'box', { kind: 'concrete', n: 0.35, grain: 0.16 });
      const n = 160, im = new T3.InstancedMesh(cg, cmat, n), m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(), c = new T3.Color();
      const pts = scatter(n, T.barrierOff + 30, 260, null); im.count = pts.length;
      const pal = ['#c0392b', '#2e6fd8', '#e0a21b', '#2f9e6b', '#7a7f87', '#e8e8ea', '#d46a1e'];
      pts.forEach((p, i) => { const ang = Math.floor(R() * 4) * Math.PI / 2 * 0 + Math.round(R()) * Math.PI / 2; e.set(0, ang, 0); q.setFromEuler(e); const stack = 1 + Math.floor(R() * 3);
        m4.compose(new T3.Vector3(p[0], p[1] + 1.3 + (stack - 1) * 1.3, p[2]), q, new T3.Vector3(1, stack, 1)); im.setMatrixAt(i, m4); c.set(col(pal[Math.floor(R() * pal.length)])); im.setColorAt(i, c); });
      veg.push(im); group.add(im); disposables.push(cg, im);
      const crane = new T3.Group(); const cm = new T3.MeshStandardMaterial({ color: col('#e0702a'), roughness: 0.6 });
      for (const [px, pz] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) { const l = new T3.Mesh(new T3.BoxGeometry(0.7, 40, 0.7), cm); l.position.set(px, 20, pz); crane.add(l); }
      const bm = new T3.Mesh(new T3.BoxGeometry(9, 2.4, 70), cm); bm.position.set(0, 41, -22); crane.add(bm);
      const cp = scatter(5, T.barrierOff + 60, 300, null); cp.forEach(p => { const c2 = crane.clone(); c2.position.set(p[0], p[1], p[2]); c2.rotation.y = R() * 3; group.add(c2); });
    }

    // ---- start straight furniture: pit building, grandstands, gantry
    const s0 = T.at(0), hd = Math.atan2(s0.ty, s0.tx);
    const alongPos = (s, off) => { const a = T.at(s); return [a.x + a.nx * off, -(a.y + a.ny * off), a]; };
    const mWin = mat(new T3.MeshStandardMaterial({ map: tex.windows, roughness: 0.5, metalness: 0.1 })); tex.windows.repeat.set(10, 1);
    const mConc = FX.surf(mat(new T3.MeshStandardMaterial({ color: col('#b9bcc3'), roughness: 0.8 })), 'conc', { kind: 'concrete' }), mBrick = FX.surf(mat(new T3.MeshStandardMaterial({ color: col('#9a5a45'), roughness: 0.88 })), 'brick', { kind: 'brick' });
    const furn = new T3.Group(); group.add(furn);
    if (!T.pit) { // pit building (left side, set back)
      const off = T.halfW + 20, len = 240; const [px, pz] = alongPos(40, off);
      const b = new T3.Mesh(new T3.BoxGeometry(len, 8, 14), [mConc, mConc, mConc, mConc, mWin, mWin]); b.position.set(px, 4, pz); b.rotation.y = hd; b.castShadow = true; b.receiveShadow = true; furn.add(b);
      { const fd = new T3.Mesh(new T3.BoxGeometry(len, 9, 14), mConc); fd.position.set(px, -4.5, pz); fd.rotation.y = hd; furn.add(fd); }
      const roof = new T3.Mesh(new T3.BoxGeometry(len + 2, 0.8, 18), new T3.MeshStandardMaterial({ color: col('#4a4f59'), roughness: 0.6 })); roof.position.set(px, 8.4, pz); roof.rotation.y = hd; roof.castShadow = true; furn.add(roof);
      // pit-wall frontage panel
      const panel = new T3.Mesh(new T3.BoxGeometry(len, 0.5, 0.4), new T3.MeshStandardMaterial({ color: col('#2a2d35') })); const [wx, wz] = alongPos(40, T.halfW + 7); panel.position.set(wx, 1.0, wz); panel.rotation.y = hd; furn.add(panel);
    }
    // ---- bleachers: a raked seating bank on a concrete base, set well back from the barriers (local +x along the track, +z away from it)
    const mSeats = FX.surf(mat(new T3.MeshStandardMaterial({ map: tex.crowd, roughness: 0.9, side: T3.DoubleSide })), 'seats', { relief: [tex.crowd, 'crowd', 3.5], n: 1, grain: 0.16 }), mStandC = FX.surf(mat(new T3.MeshStandardMaterial({ color: col('#9ea3ad'), roughness: 0.9, side: T3.DoubleSide })), 'standc', { kind: 'concrete' });
    const mBrick2 = FX.surf(mat(new T3.MeshStandardMaterial({ color: col('#a36650'), roughness: 0.88, side: T3.DoubleSide })), 'brick2', { kind: 'brick' });
    const mStandRoof = mat(new T3.MeshStandardMaterial({ color: col('#d6d9df'), roughness: 0.5 })), mStandFrame = mat(new T3.MeshStandardMaterial({ color: col('#59606d'), roughness: 0.6, metalness: 0.4 }));
    const standPts = (x, z, rot, len, depth) => { const c = Math.cos(rot), sn = Math.sin(rot), out = []; for (const lx of [-len / 2, -len / 4, 0, len / 4, len / 2]) for (const lz of [-3, 0, depth / 2, depth, depth + 6]) out.push([x + lx * c + lz * sn, z - lx * sn + lz * c]); return out; };
    const standClear = (x, z, rot, len, depth) => standPts(x, z, rot, len, depth).every(([px, pz]) => Math.abs(T.nearestGlobal(px, -pz).d) > T.barrierOff + 12);
    function bleacher(x, z, rot, len, depth, rise, roof) {
      const pts = standPts(x, z, rot, len, depth); let base = -1e9; for (const [px, pz] of pts) base = Math.max(base, meshH(px, pz));
      stands.push([x, z, Math.cos(rot), Math.sin(rot), len / 2 + 2, depth]); const g = new T3.Group(); g.position.set(x, base, z); g.rotation.y = rot; g.userData.noLift = true; furn.add(g);
      const Y0 = 0.5, sl = Math.hypot(depth, rise);
      const add = (geo, m, px, py, pz, shadow) => { const o = new T3.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = !!shadow; o.receiveShadow = true; g.add(o); disposables.push(geo); return o; };
      const ramp = new T3.BufferGeometry(); // the seating plane
      ramp.setAttribute('position', new T3.BufferAttribute(new Float32Array([-len / 2, Y0, 0, len / 2, Y0, 0, len / 2, Y0 + rise, depth, -len / 2, Y0 + rise, depth]), 3));
      ramp.setAttribute('uv', new T3.BufferAttribute(new Float32Array([0, 0, len / 8, 0, len / 8, sl / 4, 0, sl / 4]), 2));
      const nz = -rise / sl, ny = depth / sl; ramp.setAttribute('normal', new T3.BufferAttribute(new Float32Array([0, ny, nz, 0, ny, nz, 0, ny, nz, 0, ny, nz]), 3)); ramp.setIndex([0, 2, 1, 0, 3, 2]); add(ramp, mSeats, 0, 0, 0, false);
      const ends = new T3.BufferGeometry(), ex = len / 2; // side walls and back wall
      ends.setAttribute('position', new T3.BufferAttribute(new Float32Array([-ex, Y0, 0, -ex, Y0, depth, -ex, Y0 + rise, depth, ex, Y0, 0, ex, Y0 + rise, depth, ex, Y0, depth, -ex, Y0, depth, ex, Y0, depth, ex, Y0 + rise, depth, -ex, Y0, depth, ex, Y0 + rise, depth, -ex, Y0 + rise, depth]), 3));
      ends.setAttribute('normal', new T3.BufferAttribute(new Float32Array([-1, 0, 0, -1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
      ends.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]); add(ends, mBrick2, 0, 0, 0, true);
      add(new T3.BoxGeometry(len + 1, 9, depth + 1.2), mStandC, 0, Y0 - 4.5, depth / 2, false); // foundation, reaches down into the ground whatever the slope
      add(new T3.BoxGeometry(len, 1.0, 0.35), mStandC, 0, Y0 + 0.5, -0.2, true); // front wall
      if (roof) {
        add(new T3.BoxGeometry(len + 2, 0.35, depth + 3.5), mStandRoof, 0, Y0 + rise + 3.6, depth / 2 + 0.6, true);
        for (let k = 0; k <= 4; k++) add(new T3.BoxGeometry(0.5, rise + 3.6, 0.5), mStandFrame, -len / 2 + k * len / 4, Y0 + (rise + 3.6) / 2, depth + 1.4, true);
      }
      return g;
    }
    { // start-straight stands, on the side away from the pits
      const gs = T.pit ? -T.pit.side : -1, depth = 14, rise = 6.5;
      const placed = [];
      for (const [s0, len] of [[-20, 90], [140, 70], [-170, 60], [290, 60]]) {
        let done = false;
        for (const L of [len, len * 0.75, len * 0.55]) { for (const dl of [0, 25, -25, 50, -50, 80, 110, 150]) {
          const s = s0 + dl, [px, pz, a] = alongPos(s, gs * (T.barrierOff + 17)), rot = Math.atan2(a.ty, a.tx) + (gs > 0 ? Math.PI : 0);
          if (L < 28 || placed.some(q => Math.abs(q[0] - s) < (q[1] + L) / 2 + 8) || !standClear(px, pz, rot, L, depth)) continue;
          bleacher(px, pz, rot, L, depth, rise, true); placed.push([s, L]); done = true; break; } if (done) break; }
      }
    }
    // pit lane, garages and crew (pit.js)
    world.pit = AX.buildPitWorld ? AX.buildPitWorld({ T, group, furn, col, mat, ribbon, tex, canvasTex, applyWet, wetMats: world.wetMats, N, ds, disposables }) : null;
    // gantry with start lights (local x along the track, local z across it)
    const lampMats = [];
    {
      const gm = new T3.MeshStandardMaterial({ color: col('#23262e'), roughness: 0.5, metalness: 0.6 });
      const gantry = new T3.Group(); gantry.position.set(s0.x, 0, -s0.y); gantry.rotation.y = hd; furn.add(gantry);
      for (const sg of [-1, 1]) { const p = new T3.Mesh(new T3.BoxGeometry(1.2, 15, 1.2), gm); p.position.set(0, 2.5, sg * (T.halfW + 3.5)); p.castShadow = true; gantry.add(p); }
      const beam = new T3.Mesh(new T3.BoxGeometry(1.8, 1.8, T.w + 7), gm); beam.position.set(0, 9.4, 0); beam.castShadow = true; gantry.add(beam);
      const panel = new T3.Mesh(new T3.BoxGeometry(0.3, 1.7, 11), new T3.MeshStandardMaterial({ color: 0x050506, roughness: 0.4 })); panel.position.set(-0.95, 9.4, 0); gantry.add(panel);
      for (let k = 0; k < 5; k++) {
        const lm = FX.lamp(new T3.MeshStandardMaterial({ color: 0x3a0503, emissive: 0xff1a10, emissiveIntensity: 0, roughness: 0.3 })); lampMats.push(lm);
        for (const rr of [0, 1]) {
          const d = new T3.Mesh(new T3.CylinderGeometry(0.34, 0.34, 0.1, 18), lm); d.rotation.z = Math.PI / 2;
          d.position.set(-1.12, 9.4 + (rr ? -0.4 : 0.4), (k - 2) * 1.9); gantry.add(d);
        }
      }
    }
    // marshal posts and braking boards along the circuit
    {
      const mBoard = new T3.MeshStandardMaterial({ color: col('#f1f1f1'), roughness: 0.5 });
      const geo = new T3.BoxGeometry(0.2, 2.4, 1.8); const n = Math.floor(N / 90);
      const im = new T3.InstancedMesh(geo, mBoard, n), m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(); let c = 0;
      for (let k = 0; k < n; k++) { const i = k * 90 + 20; const sgn = T.ks[i] > 0 ? -1 : 1; const p = Wp(i, sgn * (T.barAt(i, sgn) + (T.barAt(i, sgn) < T.barrierOff - 1 ? -0.5 : 1.5)), 1.2); e.set(0, Math.atan2(T.ty[i], T.tx[i]), 0); q.setFromEuler(e); m4.compose(new T3.Vector3(p[0], p[1], p[2]), q, new T3.Vector3(1, 1, 1)); im.setMatrixAt(c++, m4); }
      im.count = c; group.add(im); disposables.push(geo, im);
    }


    // ====================================================================== v2 detail layer
    const nightMats = [];
    // ---- DRS zones: green chevron overlay, bright edge strips, start/end lines and signs
    const drsFx = { over: null, edge: null };
    if (T.drs && T.drs.length) {
      const mOver = mat(new T3.MeshBasicMaterial({ map: tex.drs, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, opacity: 0.55 }));
      const mEdge = mat(new T3.MeshBasicMaterial({ color: 0x35f08a, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2.25, polygonOffsetUnits: -9 }));
      const mBarS = mat(new T3.MeshBasicMaterial({ color: 0x35f08a, polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -10 }));
      const mBarE = mat(new T3.MeshBasicMaterial({ color: 0xf2f2f2, polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -10 }));
      drsFx.over = mOver; drsFx.edge = mEdge;
      for (const z of T.drs) {
        const cnt = (z.i1 - z.i0 + N) % N, i1 = z.i0 + cnt;
        const ov = new T3.Mesh(ribbon(z.i0, i1, -T.halfW, T.halfW, 0.034, 20, 12), mOver); ov.renderOrder = 4; group.add(ov);
        for (const sg of [-1, 1]) { const ed = new T3.Mesh(ribbon(z.i0, i1, sg < 0 ? -T.halfW + 0.3 : T.halfW - 1.1, sg < 0 ? -T.halfW + 1.1 : T.halfW - 0.3, 0.036, 8), mEdge); ed.renderOrder = 5; group.add(ed); }
        for (const [s, mm] of [[z.s0, mBarS], [z.s1, mBarE]]) {
          const a = T.at(s), m = new T3.Mesh(crossQuad(a, T.halfW - 0.4, 0.45, 0.04, 1), mm); m.renderOrder = 6; group.add(m);
        }
        for (const [s, tx] of [[z.s0, tex.sign], [z.s1, tex.signEnd]]) {
          const a = T.at(s - 6), sg = 1, off = sg * (T.barrierOff - 1.2), px = a.x + a.nx * off, pz = -(a.y + a.ny * off);
          const holder = new T3.Group(); holder.position.set(px, 0, pz); holder.rotation.y = Math.atan2(a.ty, a.tx) + Math.PI; furn.add(holder);
          const post = new T3.Mesh(new T3.BoxGeometry(0.16, 4.6, 0.16), new T3.MeshStandardMaterial({ color: col('#2a2d35'), roughness: 0.6 })); post.position.y = 0.3; holder.add(post);
          const board = new T3.Mesh(new T3.BoxGeometry(0.08, 1.1, 2.2), mat(new T3.MeshBasicMaterial({ map: tx }))); board.position.y = 2.7; holder.add(board);
          // the board face is its local +x/-x side: turn it to face oncoming traffic
          board.rotation.y = 0;
        }
      }
    }
    world.setDrsState = (inZone, open) => { if (!drsFx.over) return; drsFx.over.opacity = open ? 0.62 : inZone ? 0.44 : 0.28; drsFx.edge.opacity = open ? 1 : inZone ? 0.95 : 0.7; };

    // ---- mown grass stripes beside the circuit (soft outer edge), and rubbered-in racing line
    {
      const gc = th.harbour ? [150, 152, 156] : th.sand ? [201, 164, 108] : (() => { const c = new T3.Color(th.grass); return [c.r * 255, c.g * 255, c.b * 255]; })();
      const mowTex = canvasTex(128, 128, (g, w, h) => {
        const img = g.createImageData(w, h), d = img.data, r = rng(9);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4, band = y < h / 2 ? 1.07 : 0.9, n = (r() - 0.5) * 14, fade = x / w < 0.68 ? 1 : 1 - smooth(0.68, 1, x / w);
          const k = th.harbour ? (y % 64 < 2 || x % 64 < 1 ? 0.82 : 1) : (th.sand ? 1 + (band - 1) * 0.35 : band);
          d[i] = gc[0] * k + n; d[i + 1] = gc[1] * k + n; d[i + 2] = gc[2] * k + n; d[i + 3] = 255 * fade;
        }
        g.putImageData(img, 0, 0);
      }, true);
      const mMow = applyWet(mat(new T3.MeshStandardMaterial({ map: mowTex, transparent: true, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -0.25, polygonOffsetUnits: -1, depthWrite: false })), 'mow', { kind: gKind, ground: true, dark: 0.55, puddle: 0, wetRough: 0.6 });
      const i0 = T.kerbW + T.runoff + T.halfW - 0.1;
      const mowTexL = mowTex.clone(); mowTexL.needsUpdate = true; mowTexL.wrapS = mowTexL.wrapT = T3.RepeatWrapping; mowTexL.repeat.set(-1, 1); mowTexL.offset.set(1, 0);
      const mMowL = applyWet(mat(new T3.MeshStandardMaterial({ map: mowTexL, transparent: true, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -0.25, polygonOffsetUnits: -1, depthWrite: false })), 'mow', { kind: gKind, ground: true, dark: 0.55, puddle: 0, wetRough: 0.6 });
      const strip = (sg, a0, a1, vScale) => { // follows the real ground and drops any piece that would fall on another part of the circuit
        const cnt = N + 1, M = 6, pos = new Float32Array(cnt * M * 3), uv = new Float32Array(cnt * M * 2), ok = new Uint8Array(cnt * M), nr = new Float32Array(cnt * M * 3), idx = [];
        for (let k = 0; k < cnt; k++) for (let j = 0; j < M; j++) {
          const i = k % N, u = j / (M - 1), a = a0 + (a1 - a0) * u * u, x = T.x[i] + T.nx[i] * sg * a, y = T.y[i] + T.ny[i] * sg * a, q = T.nearestGlobal(x, y), n = k * M + j;
          ok[n] = Math.abs(q.d) >= a - 0.8 && T.barAt(i, sg) > T.barrierOff - 1 ? 1 : 0; pos.set([x, meshH(x, -y) + 0.05, -y], n * 3); uv[n * 2] = u * u; uv[n * 2 + 1] = k * ds / vScale; nr[n * 3 + 1] = 1;
        }
        for (let k = 0; k < cnt - 1; k++) for (let j = 0; j < M - 1; j++) { const a = k * M + j, b = a + 1, c = a + M, d = c + 1; if (ok[a] && ok[b] && ok[c] && ok[d]) { if (sg > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); } }
        const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.BufferAttribute(uv, 2)); g.setAttribute('normal', new T3.BufferAttribute(nr, 3)); g.setIndex(idx); disposables.push(g); return g;
      };
      for (const sg of [-1, 1]) { // the verge between the paved run-off and the barrier, level with the road
        const e0 = i => Math.min(i0, T.barAt(i, sg)), e1 = i => T.barAt(i, sg) + 0.1, g = ribbon(0, N, sg > 0 ? e0 : i => -e1(i), sg > 0 ? e1 : i => -e0(i), 0.004, 24, 2), u = g.attributes.uv; for (let q = 0; q < u.count; q++) u.setX(q, (sg > 0 ? u.getX(q) : 1 - u.getX(q)) * 0.06);
        const m = new T3.Mesh(g, mMow); m.receiveShadow = true; m.renderOrder = 1; group.add(m); }
      for (const sg of [-1, 1]) { const m = new T3.Mesh(strip(sg, i0, i0 + 46, 24), mMow); m.receiveShadow = true; m.renderOrder = 1; group.add(m); }
      world.wetMats.push(mMow, mMowL);
    }

    // ---- catch fencing above the barriers + posts
    {
      const mFence = mat(new T3.MeshBasicMaterial({ map: tex.fence, transparent: true, side: T3.DoubleSide, depthWrite: false, opacity: 0.6, color: 0xc9ced8 }));
      tex.fence.repeat.set(1, 1);
      for (const sg of [-1, 1]) {
        const cnt = N + 1, pos = new Float32Array(cnt * 6), uv = new Float32Array(cnt * 4), idx = [];
        for (let k = 0; k < cnt; k++) {
          const i = k % N, fo = sg * (T.barAt(i, sg) + 0.05), b = Wp(i, fo, 1.25), t = Wp(i, fo, 5.2); pos.set(b, k * 6); pos.set(t, k * 6 + 3);
          const v = k * ds / 4; uv[k * 4] = v; uv[k * 4 + 1] = 0; uv[k * 4 + 2] = v; uv[k * 4 + 3] = 0.99;
          if (k < cnt - 1) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        }
        const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.BufferAttribute(uv, 2)); g.setIndex(idx); disposables.push(g);
        const m = new T3.Mesh(g, mFence); m.renderOrder = 7; group.add(m);
      }
      const pg = new T3.BoxGeometry(0.12, 5.2, 0.12); const step = Math.round(7 / ds), n = Math.floor(N / step) * 2;
      const im = new T3.InstancedMesh(pg, new T3.MeshStandardMaterial({ color: col('#4a4f59'), roughness: 0.6, metalness: 0.5 }), n), m4 = new T3.Matrix4(); let c = 0;
      for (let i = 0; i < N; i += step) for (const sg of [-1, 1]) { const p = Wp(i, sg * (T.barAt(i, sg) + 0.05), 2.6); m4.makeTranslation(p[0], p[1], p[2]); im.setMatrixAt(c++, m4); }
      im.count = c; group.add(im); disposables.push(pg, im);
    }

    // ---- floodlight poles (glow at night), footbridges, corner grandstands, pit garage doors
    {
      const poleG = colored(new T3.CylinderGeometry(0.13, 0.2, 15, 8), '#6a707c', 0.1); placed(poleG, 0, 7.5, 0);
      const headG = new T3.BoxGeometry(2.4, 0.28, 0.7);
      const step = Math.round(150 / ds), spots = [], lampAt = []; for (let i = 20, k = 0; i < N; i += step, k++) spots.push([i, k % 2 ? -1 : 1]);
      const poles = new T3.InstancedMesh(poleG, new T3.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.5 }), spots.length);
      const lampM = FX.lamp(new T3.MeshStandardMaterial({ color: 0x8a8678, emissive: 0xfff0c8, emissiveIntensity: 0, roughness: 0.35 })); nightMats.push(lampM);
      const heads = new T3.InstancedMesh(headG, lampM, spots.length), m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler();
      spots.forEach(([i, sg], k) => {
        const nar = T.barAt(i, sg) < T.barrierOff - 1, lo = nar ? T.barAt(i, sg) : T.barrierOff + 6, p = Wp(i, sg * lo, 0); ground.push([p[0], p[2], 1.3]); lampAt.push([i, sg, lo - 1.4]); e.set(0, Math.atan2(T.ty[i], T.tx[i]), 0); q.setFromEuler(e);
        m4.compose(new T3.Vector3(p[0], p[1], p[2]), q, new T3.Vector3(1, 1, 1)); poles.setMatrixAt(k, m4);
        const hp = Wp(i, sg * (lo - 1.4), 15.1); e.set(0, Math.atan2(T.ty[i], T.tx[i]), 0); q.setFromEuler(e);
        m4.compose(new T3.Vector3(hp[0], hp[1], hp[2]), q, new T3.Vector3(1, 1, 1)); heads.setMatrixAt(k, m4);
      });
      group.add(poles, heads); disposables.push(poleG, headG, poles, heads);
      // halo around each lamp and the pool of light it throws on the ground
      const hp = new Float32Array(lampAt.length * 3); lampAt.forEach(([i, sg, o], k) => hp.set(Wp(i, sg * o, 15), k * 3));
      const hg = new T3.BufferGeometry(); hg.setAttribute('position', new T3.BufferAttribute(hp, 3));
      const hm = new T3.PointsMaterial({ map: FX.dotTex(), color: 0xffe2b0, size: 11, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: T3.AdditiveBlending }), halo = new T3.Points(hg, hm); halo.frustumCulled = false; halo.visible = false; halo.renderOrder = 8; halo.userData.noAO = true; group.add(halo); disposables.push(hg, hm);
      const pools = discs(lampAt.map(([i, sg, o]) => { const q = Wp(i, sg * (o - 5), 0); return [q[0], q[2], 26, q[1]]; }), new T3.MeshBasicMaterial({ map: FX.dotTex(), color: 0xffdba6, transparent: true, opacity: 0, depthWrite: false, blending: T3.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2.75, polygonOffsetUnits: -11 })); pools.visible = false; pools.renderOrder = 6;
      world.lampGlow = k => { halo.visible = pools.visible = k > 0.02; hm.opacity = 0.85 * k; pools.material.opacity = 0.42 * k; };
    }
    for (const fr of [0.31, 0.68]) { // footbridges
      const s = fr * T.L, a = T.at(s), hdb = Math.atan2(a.ty, a.tx), br = new T3.Group(); br.position.set(a.x, 0, -a.y); br.rotation.y = hdb; furn.add(br);
      const span = (T.barrierOff + 3) * 2, mB = new T3.MeshStandardMaterial({ color: col('#c4c8d0'), roughness: 0.6, metalness: 0.3 });
      const deck = new T3.Mesh(new T3.BoxGeometry(3.2, 0.5, span), mB); deck.position.y = 8.2; deck.castShadow = true; br.add(deck);
      for (const sg of [-1, 1]) { const leg = new T3.Mesh(new T3.BoxGeometry(2.2, 14.2, 1.1), mB); leg.position.set(0, 1.1, sg * (T.barrierOff + 3)); leg.castShadow = true; br.add(leg); }
      const banner = new T3.Mesh(new T3.BoxGeometry(0.2, 1.5, span * 0.7), mat(new T3.MeshStandardMaterial({ map: tex.barrier, roughness: 0.6 }))); banner.position.set(-1.65, 9.3, 0); br.add(banner);
      const rail = new T3.Mesh(new T3.BoxGeometry(0.1, 0.9, span), mB); rail.position.set(1.5, 8.9, 0); br.add(rail);
    }
    { // stands on the outside of the biggest corners, set back and only where nothing else of the circuit runs close
      const cand = []; for (let i = 0; i < N; i += 6) if (Math.abs(T.ks[i]) > 0.007) cand.push(i); cand.sort((p, q) => Math.abs(T.ks[q]) - Math.abs(T.ks[p]));
      const chosen = []; for (const i of cand) { if (chosen.length >= 4) break; if (chosen.every(j => Math.min(Math.abs(i - j), N - Math.abs(i - j)) * ds > 500) && Math.min(i, N - i) * ds > 300) chosen.push(i); }
      for (const i of chosen) {
        const sg = T.ks[i] > 0 ? -1 : 1, rot = Math.atan2(T.ty[i], T.tx[i]) + (sg < 0 ? 0 : Math.PI);
        for (const extra of [20, 30, 42]) {
          const p = Wp(i, sg * (T.barrierOff + extra), 0), len = 54;
          if (standClear(p[0], p[2], rot, len, 12)) { bleacher(p[0], p[2], rot, len, 12, 5.5, true); break; }
        }
      }
    }
    if (!T.pit) { // pit garage doors on the pit building frontage
      const n = 14, dg = new T3.BoxGeometry(7.5, 3.4, 0.25), im = new T3.InstancedMesh(dg, new T3.MeshStandardMaterial({ roughness: 0.6, metalness: 0.2 }), n), m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(), c = new T3.Color();
      const pal = ['#d8261f', '#1f6fe0', '#f2b705', '#17a864', '#8c3fe6', '#e8e8e8', '#ff7a1a', '#0fb5c8', '#c0392b', '#2e6fd8'];
      for (let k = 0; k < n; k++) { const [px, pz] = alongPos(40 - 110 + k * 16, T.halfW + 20 - 7.15); e.set(0, hd, 0); q.setFromEuler(e); m4.compose(new T3.Vector3(px, 1.9, pz), q, new T3.Vector3(1, 1, 1)); im.setMatrixAt(k, m4); c.set(col(pal[k % pal.length])); im.setColorAt(k, c); }
      furn.add(im); disposables.push(dg, im);
    }
    world.setNight = (k) => { for (const m of nightMats) m.emissiveIntensity = 3.6 * k; if (world.lampGlow) world.lampGlow(k); };

    world.setStartLights = (n, go) => { lampMats.forEach((m, k) => { m.emissiveIntensity = (!go && k < n) ? 5 : 0; }); };
    world.update = (dt) => { timeU.value += dt; };
    world.dispose = () => {
      scene.remove(group);
      group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      for (const d of disposables) { if (d.dispose) d.dispose(); }
    };
    // where the circuit crosses over itself the upper road runs on a bridge: a thin deck over the lower road, solid brickwork either side of it
    for (const [p, q] of T.cross) {
      if (Math.abs(T.h[p] - T.h[q]) < 3) continue; const up = T.h[p] > T.h[q] ? p : q, lo = up === p ? q : p, hw = T.barrierOff + 0.4;
      for (let k = -34; k <= 34; k += 2) {
        const i = (up + k + N) % N; let near = 1e9; for (const o of [-hw, -hw / 2, 0, hw / 2, hw]) { const x = T.x[i] + T.nx[i] * o, y = T.y[i] + T.ny[i] * o, r = T.nearestLocal(x, y, lo, 70); near = Math.min(near, Math.abs(r.d)); }
        const over = near < T.barrierOff + 2.2, ht = over ? 0.55 : 11, m = new T3.Mesh(new T3.BoxGeometry(ds * 2.15, ht, hw * 2), over ? mConc : mBrick);
        m.position.set(T.x[i], T.h[i] - 0.10 - ht / 2, -T.y[i]); m.rotation.set(0, Math.atan2(T.ty[i], T.tx[i]), Math.atan(T.grade[i])); m.castShadow = m.receiveShadow = true; group.add(m);
      }
    }
    { const P = T.pit, m4 = new T3.Matrix4(), e = m4.elements; if (P) for (const r of P.boxes) { const a = T.at(r), o = P.side * (P.dOut + 6); stands.push([a.x + a.nx * o, -(a.y + a.ny * o), a.tx, a.ty, P.spacing, 8, -8]); }
      const inside = (x, z, r) => stands.some(([sx, sz, c, s, hl, d, d0]) => { const dx = x - sx, dz = z - sz, u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) < hl + r && v > (d0 || -4) - r && v < d + 4 + r; });
      for (const im of veg) { im.geometry.computeBoundingSphere(); const R0 = im.geometry.boundingSphere.radius; for (let k = 0; k < im.count; k++) { im.getMatrixAt(k, m4); const r = Math.min(R0 * Math.hypot(e[0], e[1], e[2]), 16); if (inside(e[12], e[14], r * 0.8) || Math.abs(T.nearestGlobal(e[12], -e[14]).d) < T.barrierOff + 1.5 + r) { m4.makeScale(1e-4, 1e-4, 1e-4); m4.setPosition(e[12], -500, e[14]); im.setMatrixAt(k, m4); } } im.instanceMatrix.needsUpdate = true; }
      for (let k = ground.length - 1; k >= 0; k--) if (ground[k][2] > 1.35 && inside(ground[k][0], ground[k][1], 0)) ground.splice(k, 1); }
    if (mq && ground.length) discs(ground, new T3.MeshBasicMaterial({ map: FX.dotTex(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -2 })).renderOrder = 2;
    // what the reflection pass and the shading pass can leave out
    world.noReflect = []; world.noAO = veg.slice();
    group.traverse(o => { if (o.userData.noRefl) world.noReflect.push(o); if (!o.material) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m.polygonOffset || o.userData.ground) world.noReflect.push(o); if ((m.transparent && !m.polygonOffset) || o.userData.noAO) world.noAO.push(o); });
    world.theme = th;
    // lift the props (grandstands, gantries, bridges, signs) onto the hills
    { const lift = o => { if (o.userData && o.userData.noLift) return; if (o.isInstancedMesh) { const m4 = new T3.Matrix4(); for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); const e = m4.elements; e[13] += elevInfo(e[12], e[14])[0]; o.setMatrixAt(k, m4); } o.instanceMatrix.needsUpdate = true; } else o.position.y += elevInfo(o.position.x, o.position.z)[0]; };
      furn.children.forEach(lift); }
    return world;
  }

  AX.buildWorld = buildWorld; AX.THEMES = THEMES; AX.noise = { fbm, vnoise, rng };
})(typeof window !== 'undefined' ? window : globalThis);
