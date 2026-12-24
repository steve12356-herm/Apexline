/* APEXLINE — circuit definitions and centreline generator (pure maths, no three.js) */
(function (root) {
  'use strict';

  // Control points are in units of 100 m. X right, Y up (sim plane). Loops are closed automatically.
  const NEW_CIRCUITS = [
 { id:'brenta', blurb:"Temple of speed: huge straights, tight chicanes, a long final-corner loop. Low downforce wins.", name:'Brenta Autodrome', scale:0.40, width:15, theme:'temperate', seed:81,
   pts:[[-8,0],[0,0],[10,0],[19,0],[22.5,-1.3],[25,0.5],[28.5,1.6],[33,4],[36,8],[36,12],[34.8,15],[36.2,17.4],[35,19.8],[31,22.5],[26,23],[21,21.2],[18.5,17.8],[14,14.5],[9,12.8],[4.5,12.2],[2.2,10.8],[0,12.2],[-2.5,10.8],[-8,10.2],[-16,10],[-22,9],[-25,5.5],[-24,1.5],[-19,-0.3]] },
 { id:'cascade', blurb:"A big forest road course: hairpin start, fast esses, a very long flat-out straight and sweeping final curves.", name:'Cascade Forest', scale:0.42, width:14, theme:'forest', seed:97,
   pts:[[-6,0],[2,0],[11,0],[16,0.2],[19.5,-1.5],[20,-5],[17,-7.5],[12.5,-7],[9,-8.5],[7,-11.5],[8.5,-14],[12,-16.5],[18,-18],[26,-19.5],[34,-19.5],[42,-18],[44,-15.5],[42.5,-13],[44.5,-10.5],[47,-6],[47,0],[44.5,5],[40,8.5],[33,10.5],[25,12.5],[17,15],[9,16],[1,14.5],[-5,11.5],[-9,7],[-11,3],[-9.5,0.5]] },
 { id:'silverline', blurb:"Old airfield flow: fast sweeps, a rapid esses sequence and a long back straight into heavy braking.", name:'Silverline Park', scale:0.5, width:14.5, theme:'temperate', seed:113,
   pts:[[-8,0],[0,0],[9,0],[16,0.2],[20.5,-1.7],[22,-5],[20.5,-8.5],[24,-11.5],[20.8,-14.5],[24,-17.5],[20.5,-20.2],[15,-22.2],[8,-23.2],[0,-23.2],[-8,-22.5],[-14.5,-20.2],[-17,-15.5],[-15,-11],[-10.8,-8.5],[-9.5,-4.5],[-11.5,-1.8]] },
 { id:'castle', blurb:"A narrow waterfront street circuit with a massive straight and a twisting old-town section.", name:'Castle Quay', scale:0.36, width:12, theme:'harbour', seed:131,
   pts:[[-10,0],[0,0],[10,0],[20,0],[30,0],[38,0],[41,2.5],[41,6],[38,8],[36,11],[38,13.5],[36,16.5],[31.5,17],[29.5,14],[26,13],[24,16],[26,19.5],[22,22],[17,20.5],[15,17],[10,16],[7,18.5],[2,18.5],[-1,15.5],[-6,14],[-10,10.5],[-12,5.5]] },
 { id:'dune', blurb:"Floodlit desert grand prix track: long straights, slow hairpins and plenty of overtaking.", name:'Dune Crown', scale:0.37, width:15, theme:'desert', seed:149,
   pts:[[-8,0],[0,0],[10,0],[20,0],[30,0],[36,1.5],[39,5],[37.5,9],[33,10.5],[30,8],[27,9.5],[26,13.5],[29,17],[27,21],[21,22],[17,19],[12,17.5],[6,19.5],[0,19],[-4,15.5],[-3,11],[-7.5,8],[-12.5,9.5],[-17,7],[-16.5,2.5],[-13,-0.3]] }
];
  const CIRCUITS = [
    {
      id: 'marlow', name: 'Marlow Park', blurb: 'Fast parkland flow with a long main straight and a late hairpin.',
      width: 14, theme: 'temperate', seed: 11,
      pts: [[-4,0],[4,0],[11,0],[17,0.5],[21.5,3],[23,7.5],[20.5,11.5],[16,13],[12.5,11],[10.5,13.5],[7,16],[2,16.5],[-3,15],[-6.5,11.5],[-5.5,8],[-8.5,5.5],[-12,6],[-14.5,3],[-13.5,-1.5],[-10,-3],[-7,-1.5]]
    },
    {
      id: 'sandstone', name: 'Sandstone Mesa', blurb: 'Open desert layout: big braking zones, wide sweepers and a technical middle sector.',
      width: 15, theme: 'desert', seed: 23,
      pts: [[0,0],[8,0],[16,0],[22,1],[26,5],[25,10],[20,12.5],[16,10.5],[14,6.5],[10,5.5],[7,8.5],[8.5,12.5],[6,16.5],[0,18],[-6,16],[-8,11],[-4,8],[-5,3.5]]
    },
    {
      id: 'pinewood', name: 'Pinewood Ring', blurb: 'Tight forest circuit — flowing esses, short straights, unforgiving walls.',
      width: 12.5, theme: 'forest', seed: 37,
      pts: [[0,0],[5,0],[10,0.3],[14,2],[15.5,5.5],[13,8.5],[9,8],[7,11],[9.5,14],[13,16],[12,19.5],[7,20.5],[2.5,18.5],[1,14.5],[-2.5,12.5],[-6.5,14],[-10,12],[-10,7.5],[-6.5,5],[-7,1.5],[-4,-0.5]]
    },
    {
      id: 'harbour', name: 'Harbour Docks', blurb: 'A stop-start waterfront street course. Right angles, little run-off.',
      width: 12, theme: 'harbour', seed: 53,
      pts: [[0,0],[6,0],[12,0],[17,0],[19,2.5],[17,5.5],[13,5.5],[11.5,8.5],[14.5,11],[19,11],[21,14],[18.5,17.5],[13,17.5],[9,15],[5,17.5],[0,17.5],[-4,15],[-4.5,10],[-8,7.5],[-8.5,3],[-5,0.5]]
    },
    {
      id: 'glacier', name: 'Glacier Loop', blurb: 'High-altitude lap of sweeping cambered corners, a huge back straight and a snow-line chicane.',
      width: 14, theme: 'alpine', seed: 71,
      pts: [[0,0],[7,0],[14,0],[20,-0.5],[26,1.5],[29.5,5.5],[28,10],[23.5,12],[19,10.5],[16,13.5],[17.5,18],[13,21],[6.5,20],[2,16.5],[-3,17.5],[-8,15],[-9.5,9.5],[-6,5.5],[-6.5,1.5]]
    }
  ].concat(NEW_CIRCUITS, (root.AX && root.AX.REAL_CIRCUITS) || []);

  function crCentripetal(p0, p1, p2, p3, u) {
    const kn = (t, a, b) => t + Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5);
    const t0 = 0, t1 = kn(t0, p0, p1), t2 = kn(t1, p1, p2), t3 = kn(t2, p2, p3);
    const t = t1 + (t2 - t1) * u;
    const lerp = (a, b, ta, tb) => [(tb - t) / (tb - ta) * a[0] + (t - ta) / (tb - ta) * b[0], (tb - t) / (tb - ta) * a[1] + (t - ta) / (tb - ta) * b[1]];
    const A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
    const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
    return lerp(B1, B2, t1, t2);
  }

  function buildTrack(def) {
    const sc = 100 * (def.scale || 0.5); const P = def.pts.map(p => [p[0] * sc, p[1] * sc]);
    const n = P.length, dense = [];
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      for (let k = 0; k < 80; k++) dense.push(crCentripetal(p0, p1, p2, p3, k / 80));
    }
    // arc length resample
    const M = dense.length, cum = [0];
    for (let i = 1; i <= M; i++) { const a = dense[i - 1], b = dense[i % M]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const Lraw = cum[M];
    const N = Math.round(Lraw / 2.5), ds = Lraw / N;
    let X = new Float64Array(N), Y = new Float64Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      while (cum[j + 1] < s) j++;
      const a = dense[j], b = dense[(j + 1) % M], f = (s - cum[j]) / (cum[j + 1] - cum[j]);
      X[i] = a[0] + (b[0] - a[0]) * f; Y[i] = a[1] + (b[1] - a[1]) * f;
    }
    // light smoothing of the polyline to soften control-point kinks
    for (let pass = 0; pass < 6; pass++) {
      const nx = new Float64Array(N), ny = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const a = (i - 1 + N) % N, b = (i + 1) % N;
        nx[i] = (X[a] + 2 * X[i] + X[b]) / 4; ny[i] = (Y[a] + 2 * Y[i] + Y[b]) / 4;
      }
      X = nx; Y = ny;
    }
    // two parts of a circuit that run side by side need room for both roads: push them apart
    if (def.real) {
      const D = def.width + 7, DX = new Float64Array(N), DY = new Float64Array(N), gapN = Math.round(200 / ds);
      for (let it = 0; it < 60; it++) {
        DX.fill(0); DY.fill(0); let worst = 0;
        const grid = new Map(), C = 40; for (let i = 0; i < N; i++) { const k = Math.floor(X[i] / C) + ',' + Math.floor(Y[i] / C); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); }
        for (let i = 0; i < N; i++) {
          let bd = D, bj = -1; const gx = Math.floor(X[i] / C), gy = Math.floor(Y[i] / C);
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const arr = grid.get((gx + a) + ',' + (gy + b)); if (arr) for (const j of arr) { const sep = Math.abs(i - j); if (Math.min(sep, N - sep) < gapN) continue; const d = Math.hypot(X[i] - X[j], Y[i] - Y[j]); if (d < bd) { bd = d; bj = j; } } }
          if (bj < 0) continue;
          const ia = (i + 1) % N, ib = (i - 1 + N) % N, ja = (bj + 1) % N, jb = (bj - 1 + N) % N, ax = X[ia] - X[ib], ay = Y[ia] - Y[ib], bx = X[ja] - X[jb], by = Y[ja] - Y[jb];
          if (Math.abs(ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by)) < 0.7) continue; // a real crossing, not a neighbour
          const m = (D - bd) * 0.5 / Math.max(bd, 0.5); DX[i] = (X[i] - X[bj]) * m; DY[i] = (Y[i] - Y[bj]) * m; worst = Math.max(worst, D - bd);
        }
        if (worst < 0.4) break;
        for (let p = 0; p < 2; p++) for (const A of [DX, DY]) { const w = 12, t = new Float64Array(N); let s = 0; for (let q = -w; q <= w; q++) s += A[(q + N) % N]; for (let i = 0; i < N; i++) { t[i] = s / (2 * w + 1); s += A[(i + w + 1) % N] - A[(i - w + N) % N]; } A.set(t); }
        for (let i = 0; i < N; i++) { X[i] += DX[i]; Y[i] += DY[i]; }
      }
    }
    // choose start index: middle of the longest straight
    let tmpK = curvature(X, Y, N, ds);
    let best = 0, bestLen = -1;
    for (let i = 0; i < N; i += 4) {
      let f = 0, b = 0;
      while (f < N / 2 && Math.abs(tmpK[(i + f) % N]) < 0.0011) f++;
      while (b < N / 2 && Math.abs(tmpK[(i - b + N) % N]) < 0.0011) b++;
      const len = Math.min(f, b);
      if (len > bestLen) { bestLen = len; best = i; }
    }
    if (def.start != null) best = Math.round((((def.start % 1) + 1) % 1) * N) % N; // real circuits: the measured start/finish line
    const rot = (arr) => { const o = new Float64Array(N); for (let i = 0; i < N; i++) o[i] = arr[(i + best) % N]; return o; };
    X = rot(X); Y = rot(Y);

    const T = { id: def.id, name: def.name, real: !!def.real, loc: def.loc || '', km: def.km || 0, blurb: def.blurb, theme: def.theme, seed: def.seed, N, ds, L: N * ds, w: def.width, halfW: def.width / 2 };
    T.x = X; T.y = Y;
    T.tx = new Float64Array(N); T.ty = new Float64Array(N); T.nx = new Float64Array(N); T.ny = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      let dx = X[b] - X[a], dy = Y[b] - Y[a]; const l = Math.hypot(dx, dy); dx /= l; dy /= l;
      T.tx[i] = dx; T.ty[i] = dy; T.nx[i] = -dy; T.ny[i] = dx; // left normal
    }
    T.k = curvature(X, Y, N, ds);
    // smooth curvature a little for kerb / line logic
    const ks = new Float64Array(N);
    for (let i = 0; i < N; i++) { let s = 0; for (let q = -4; q <= 4; q++) s += T.k[(i + q + N) % N]; ks[i] = s / 9; }
    T.ks = ks;
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (let i = 0; i < N; i++) { minx = Math.min(minx, X[i]); maxx = Math.max(maxx, X[i]); miny = Math.min(miny, Y[i]); maxy = Math.max(maxy, Y[i]); }
    T.bounds = { minx, maxx, miny, maxy };
    T.kerbW = 1.3; T.runoff = 5.5;
    // kerbs: on the inside of corners
    T.kerbW = 1.3; T.kerbL = new Float32Array(N); T.kerbR = new Float32Array(N);
    { const rawL = new Float32Array(N), rawR = new Float32Array(N);
      for (let i = 0; i < N; i++) { rawL[i] = ks[i] > 0.0065 ? 1 : 0; rawR[i] = ks[i] < -0.0065 ? 1 : 0; }
      for (let i = 0; i < N; i++) { let a = 0, b = 0; for (let q = -6; q <= 6; q++) { a += rawL[(i + q + N) % N]; b += rawR[(i + q + N) % N]; } T.kerbL[i] = (a / 13 > 0.55) ? T.kerbW : 0; T.kerbR[i] = (b / 13 > 0.55) ? T.kerbW : 0; }
      for (let pass = 0; pass < 2; pass++) { for (let i = 0; i < N; i++) { T.kerbL[i] = Math.max(T.kerbL[i], T.kerbL[(i + 1) % N] * 0.999 * 0 + T.kerbL[i]); } } }
    T.barrierOff = T.halfW + 10;   // barrier distance from centreline
    T.runoff = 5.5;                // paved run-off width beyond the kerb
    T.kerbW = 1.3;

    // where another part of the circuit runs close by, the barrier moves in to the halfway line instead of standing on the other road
    T.cross = []; // places where the circuit crosses itself: [sample, sample]
    if (def.real) for (let i = 0; i < N; i++) for (let j = i + 40; j < N; j++) {
      if (N - j + i < 40 || Math.abs(X[i] - X[j]) > 3 || Math.abs(Y[i] - Y[j]) > 3) continue;
      const a = (i + 1) % N, b = (j + 1) % N, o = (p, q, r) => (X[q] - X[p]) * (Y[r] - Y[p]) - (Y[q] - Y[p]) * (X[r] - X[p]);
      if (o(i, a, j) * o(i, a, b) <= 0 && o(j, b, i) * o(j, b, a) <= 0) T.cross.push([i, j]);
    }
    const nearCross = (i, j) => T.cross.some(c => { const f = (p, q) => { const d = Math.abs(p - q); return Math.min(d, N - d) * ds < 90; }; return (f(i, c[0]) && f(j, c[1])) || (f(i, c[1]) && f(j, c[0])); });
    T.barL = new Float32Array(N).fill(T.barrierOff); T.barR = new Float32Array(N).fill(T.barrierOff); T.narrow = false;
    if (def.real) {
      const lim = 2 * T.barrierOff + 2, C = 40, gapN = Math.round(120 / ds), grid = new Map(); for (let i = 0; i < N; i++) { const k = Math.floor(X[i] / C) + ',' + Math.floor(Y[i] / C); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); }
      for (let i = 0; i < N; i++) { const gx = Math.floor(X[i] / C), gy = Math.floor(Y[i] / C);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const arr = grid.get((gx + a) + ',' + (gy + b)); if (!arr) continue; for (const j of arr) {
          const sep = Math.abs(i - j); if (Math.min(sep, N - sep) < gapN) continue; const dx = X[j] - X[i], dy = Y[j] - Y[i], d = Math.hypot(dx, dy); if (d > lim) continue;
          if (nearCross(i, j)) continue;
          const lat = dx * T.nx[i] + dy * T.ny[i], lon = dx * T.tx[i] + dy * T.ty[i]; if (Math.abs(lon) > 4) continue;
          const arrB = lat > 0 ? T.barL : T.barR, v = Math.max(T.halfW + 1.6, d / 2 - 0.35); if (v < arrB[i]) { arrB[i] = v; T.narrow = true; }
        } } }
      for (const A of [T.barL, T.barR]) { const w = 10, m = new Float32Array(N); for (let i = 0; i < N; i++) { let v = 1e9; for (let q = -w; q <= w; q++) v = Math.min(v, A[(i + q + N) % N]); m[i] = v; } for (let i = 0; i < N; i++) { let s = 0; for (let q = -w; q <= w; q++) s += m[(i + q + N) % N]; A[i] = Math.min(A[i], s / (2 * w + 1)); } }
    }
    T.barAt = (i, side) => side > 0 ? T.barL[i] : T.barR[i];

    // spatial hash for fast nearest lookups
    const cell = 60, hash = new Map();
    T.cell = cell; T.hash = hash;
    for (let i = 0; i < N; i++) {
      const key = Math.floor(X[i] / cell) + ',' + Math.floor(Y[i] / cell);
      let arr = hash.get(key); if (!arr) { arr = []; hash.set(key, arr); } arr.push(i);
    }
    T.nearestLocal = function (px, py, hint, win) {
      let bi = -1, bd = 1e18;
      const w = win || 60;
      for (let q = -w; q <= w; q++) {
        const i = (hint + q + N * 4) % N, dx = px - X[i], dy = py - Y[i], d = dx * dx + dy * dy;
        if (d < bd) { bd = d; bi = i; }
      }
      return T.project(px, py, bi);
    };
    T.nearestGlobal = function (px, py) {
      const cx = Math.floor(px / cell), cy = Math.floor(py / cell);
      let bi = -1, bd = 1e18;
      for (let r = 1; r < 40 && bi < 0; r++) {
        for (let gx = cx - r; gx <= cx + r; gx++) for (let gy = cy - r; gy <= cy + r; gy++) {
          const arr = hash.get(gx + ',' + gy); if (!arr) continue;
          for (const i of arr) { const dx = px - X[i], dy = py - Y[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; } }
        }
      }
      if (bi < 0) { for (let i = 0; i < N; i++) { const dx = px - X[i], dy = py - Y[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; } } }
      return T.project(px, py, bi);
    };
    // project onto the polyline around index i, returns s (m), signed lateral offset d (left +), heading
    T.project = function (px, py, i) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      let best = null;
      for (const [p, q, base] of [[a, i, a], [i, b, i]]) {
        const sx = X[q] - X[p], sy = Y[q] - Y[p], l2 = sx * sx + sy * sy;
        let f = ((px - X[p]) * sx + (py - Y[p]) * sy) / l2; f = Math.max(0, Math.min(1, f));
        const cx = X[p] + sx * f, cy = Y[p] + sy * f, dx = px - cx, dy = py - cy, d2 = dx * dx + dy * dy;
        if (!best || d2 < best.d2) best = { d2, f, base, cx, cy, dx, dy };
      }
      const idx = best.base, idx2 = (idx + 1) % N;
      const tx = T.tx[idx] * (1 - best.f) + T.tx[idx2] * best.f, ty = T.ty[idx] * (1 - best.f) + T.ty[idx2] * best.f;
      const tl = Math.hypot(tx, ty), ttx = tx / tl, tty = ty / tl;
      const side = (-tty) * best.dx + ttx * best.dy; // left normal dot offset
      let s = (idx + best.f) * ds; if (s >= T.L) s -= T.L;
      return { i: idx, s, d: side, tx: ttx, ty: tty, k: T.k[idx] };
    };
    T.at = function (s) { // interpolated centreline at distance s
      s = ((s % T.L) + T.L) % T.L;
      const f0 = s / ds, i = Math.floor(f0) % N, j = (i + 1) % N, f = f0 - Math.floor(f0);
      const x = X[i] + (X[j] - X[i]) * f, y = Y[i] + (Y[j] - Y[i]) * f;
      let tx = T.tx[i] + (T.tx[j] - T.tx[i]) * f, ty = T.ty[i] + (T.ty[j] - T.ty[i]) * f;
      const l = Math.hypot(tx, ty); tx /= l; ty /= l;
      return { x, y, tx, ty, nx: -ty, ny: tx, i };
    };
    // ---- DRS zones: the long straights, from just after the previous corner to just before the next one
    { const sm = 12, kk = new Float64Array(N);
      for (let i = 0; i < N; i++) { let s = 0; for (let q = -sm; q <= sm; q++) s += Math.abs(T.k[(i + q + N) % N]); kk[i] = s / (2 * sm + 1); }
      const detect = (th, minM) => {
        const st = new Uint8Array(N); for (let i = 0; i < N; i++) st[i] = kk[i] < th ? 1 : 0;
        let i0 = 0; while (i0 < N && st[i0]) i0++;
        const runs = [];
        if (i0 < N) { let i = 0; while (i < N) { const a = (i0 + i) % N; if (st[a]) { let j = i; while (j < N && st[(i0 + j) % N]) j++; runs.push({ a: a, len: j - i }); i = j; } else i++; } }
        const minLen = Math.round(minM / ds), out = [];
        for (const r of runs) { if (r.len < minLen) continue; const pad0 = Math.round(18 / ds), pad1 = Math.round(34 / ds); out.push({ i0: (r.a + pad0) % N, i1: (r.a + r.len - pad1 + N) % N, len: (r.len - pad0 - pad1) * ds, run: r.len * ds }); }
        return out;
      };
      let zones = detect(0.0011, 300);
      if (zones.length < 2) { // older / twisty layouts: also accept the next-best straight
        const loose = detect(0.0019, 230), sep = (p, q) => { const d = Math.abs(p.i0 - q.i0); return Math.min(d, N - d) * ds > 350; };
        for (const z of loose) if (zones.length < 2 && zones.every(q => sep(z, q))) zones.push(z);
      }
      zones.sort((p, q) => q.len - p.len); const keep = zones.slice(0, 3).sort((p, q) => p.i0 - q.i0);
      T.drs = keep.map((z, n) => ({ n, s0: z.i0 * ds, s1: z.i1 * ds, len: z.len, i0: z.i0, i1: z.i1 }));
      T.drsAt = function (s) { for (const z of T.drs) { if (z.s0 <= z.s1 ? (s >= z.s0 && s <= z.s1) : (s >= z.s0 || s <= z.s1)) return z.n; } return -1; };
    }
    // ------------------------------------------------------------ pit lane (procedural: side, length, boxes and limit differ per circuit)
    {
      let sd = 0; for (let q = 0; q < T.id.length; q++) sd = (Math.imul(sd, 31) + T.id.charCodeAt(q)) | 0;
      const r = k => { let h = Math.imul(sd ^ Math.imul(k + 1, 0x9E3779B1), 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D); h ^= h >>> 12; return (h >>> 0) / 4294967295; };
      const th = 0.004; let Bk = 0; while (Bk < N / 2 && Math.abs(T.ks[(N - 1 - Bk) % N]) < th) Bk++; let Fw = 0; while (Fw < N / 2 && Math.abs(T.ks[Fw % N]) < th) Fw++;
      Bk *= ds; Fw *= ds;
      const P = { side: r(1) < 0.5 ? 1 : -1 };
      const minSE = def.real ? 230 : 0; // real circuits can have short start straights: the pit lane still needs room
      P.sE0 = -Math.max(Math.min(Bk * 0.92, 300 + r(2) * 170), minSE); P.sE1 = P.sE0 + 70;
      P.sX1 = Math.max(Math.min(Fw * 0.9, 280 + r(3) * 190), minSE); P.sX0 = P.sX1 - 70;
      if (def.real) { // put the lane on the outside of whatever bend it runs past, so it never folds over itself
        let sk = 0; for (let q = Math.round(P.sE0 / ds); q <= Math.round(P.sX1 / ds); q++) sk += T.ks[((q % N) + N) % N];
        P.side = sk > 0 ? -1 : 1;
      }
      const mid = P.sX0 - P.sE1; P.nBox = mid > 200 ? 10 + Math.floor(r(4) * 3) : 8;
      P.spacing = Math.min(16.5, (mid - 50) / P.nBox);
      const sB0 = P.sE1 + (mid - P.nBox * P.spacing) * (0.25 + 0.5 * r(5)) + P.spacing / 2;
      P.boxes = []; for (let k = 0; k < P.nBox; k++) P.boxes.push(sB0 + k * P.spacing);
      P.myBox = 2 + Math.floor(r(6) * (P.nBox - 4)); P.stopRel = P.boxes[P.myBox];
      P.dW = T.halfW + 1.5; P.dIn = T.halfW + 2.2; P.laneW = 5.4 + r(7) * 0.9; P.dOut = P.dIn + P.laneW; P.dC = P.dIn + 1.9;
      P.limit = r(8) < 0.2 ? 16.7 : 22.2; P.hue = Math.floor(r(9) * 360); P.wallH = 0.9 + r(10) * 0.35; P.style = Math.floor(r(11) * 3);
      T.pit = P;
      const half = T.L / 2;
      T.relOf = s => { let x = s % T.L; if (x < 0) x += T.L; return x > half ? x - T.L : x; };
      P.outerAt = rel => rel < P.sE0 || rel > P.sX1 ? 0 : rel < P.sE1 ? T.halfW + 0.4 + (P.dOut - T.halfW - 0.4) * (rel - P.sE0) / (P.sE1 - P.sE0) : rel > P.sX0 ? P.dOut + (T.halfW + 0.4 - P.dOut) * (rel - P.sX0) / (P.sX1 - P.sX0) : P.dOut;
      P.wallAt = rel => rel >= P.sE1 && rel <= P.sX0;
      T.pitRoad = (i, d) => { const dd = d * P.side; if (dd < T.halfW) return false; const o = P.outerAt(T.relOf(i * ds)); return o > 0 && dd <= o; };
    }

    // hills and banking come last: the pit lane decides how much of the start straight has to be level
    if (root.AX && root.AX.makeElevation) root.AX.makeElevation(T, def, best); else { T.h = new Float32Array(N); T.grade = new Float32Array(N); T.bank = new Float32Array(N); T.tanB = new Float32Array(N); T.h0 = 0; T.hAt = () => 0; T.surfH = () => 0; T.slopeAt = () => [0, 0]; T.edgeD = 20; }

    T.validate = function () {
      // minimum separation between distant parts of the circuit, and tightest radius
      let minSep = 1e9, minR = 1e9;
      const step = 3;
      for (let i = 0; i < N; i += step) {
        minR = Math.min(minR, 1 / Math.max(Math.abs(T.ks[i]), 1e-5));
        for (let j = i + 1; j < N; j += step) {
          const arc = Math.min(j - i, N - (j - i)) * ds;
          if (arc < 250) continue;
          const d = Math.hypot(X[i] - X[j], Y[i] - Y[j]);
          if (d < minSep) minSep = d;
        }
      }
      return { minSep, minR, length: T.L };
    };
    return T;
  }

  function curvature(X, Y, N, ds) {
    const k = new Float64Array(N), th = new Float64Array(N);
    for (let i = 0; i < N; i++) { const b = (i + 1) % N, a = (i - 1 + N) % N; th[i] = Math.atan2(Y[b] - Y[a], X[b] - X[a]); }
    for (let i = 0; i < N; i++) {
      const b = (i + 2) % N, a = (i - 2 + N) % N;
      let d = th[b] - th[a]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      k[i] = d / (4 * ds);
    }
    return k;
  }

  const api = { CIRCUITS, buildTrack };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AX = Object.assign(root.AX || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
