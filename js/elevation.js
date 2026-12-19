/* APEXLINE — hills and banking. Height profiles are rough hand-made approximations (they are NOT survey data):
   real circuits get a few control points in fractions of a lap, the fictional ones get seeded rolling hills. */
(function (root) {
  const AX = root.AX = root.AX || {};
  // [lap fraction from the map data's first point, relative height in metres]
  const PROFILES = {
    spa: [[0, 0], [.06, -8], [.13, -24], [.16, -6], [.25, 12], [.33, 30], [.42, 22], [.5, 5], [.6, -20], [.68, -18], [.76, -8], [.85, -2], [.95, 2]],
    suzuka: [[0, 0], [.08, 4], [.18, 12], [.3, 22], [.4, 26], [.52, 18], [.64, 10], [.74, 5], [.86, 2]],
    austin: [[0, 0], [.04, 14], [.08, 36], [.12, 28], [.2, 18], [.3, 14], [.45, 10], [.6, 6], [.8, 2]],
    interlagos: [[0, 0], [.06, -10], [.14, -22], [.22, -26], [.34, -12], [.5, -4], [.64, -14], [.78, -6], [.9, 8], [.97, 4]],
    spielberg: [[0, 0], [.07, 12], [.15, 20], [.26, 10], [.36, 24], [.5, 18], [.6, 6], [.74, -6], [.88, -8]],
    monaco: [[0, 0], [.04, 6], [.09, 16], [.16, 30], [.22, 36], [.32, 34], [.4, 20], [.5, 8], [.62, 4], [.76, 2], [.9, 0]],
    baku: [[0, 0], [.1, -2], [.3, -4], [.46, 4], [.54, 18], [.6, 28], [.66, 20], [.72, 10], [.86, 2]],
    hungaroring: [[0, 0], [.1, -6], [.2, -12], [.32, -4], [.45, 8], [.58, 4], [.7, -6], [.82, -2]],
    barcelona: [[0, 0], [.08, 5], [.2, 12], [.34, 8], [.5, 14], [.66, 8], [.8, 3]],
    silverstone: [[0, 0], [.12, -3], [.28, 3], [.44, -2], [.62, 4], [.78, 0]],
    zandvoort: [[0, 0], [.07, 5], [.12, 8], [.25, 4], [.38, 7], [.5, 2], [.65, 6], [.82, 3]],
    madrid: [[0, 0], [.14, 6], [.3, 12], [.48, 6], [.62, 10], [.8, 4]],
    mexicocity: [[0, 0], [.2, 1], [.5, 2], [.8, 1]],
    montreal: [[0, 0], [.5, 1]], sakhir: [[0, 0], [.12, 3], [.3, 7], [.5, 4], [.7, 2]],
    albertpark: [[0, 0], [.3, 1.5], [.6, 0]], shanghai: [[0, 0], [.4, 1.5], [.7, 0.5]], jeddah: [[0, 0], [.5, 1]], miami: [[0, 0], [.5, 1]],
    monza: [[0, 0], [.2, 2], [.4, 4], [.6, 3], [.8, 1]], marinabay: [[0, 0], [.5, 1]], lasvegas: [[0, 0], [.4, 2], [.8, 1]],
    lusail: [[0, 0], [.25, 3], [.55, 6], [.8, 2]], yasmarina: [[0, 0], [.4, 2], [.7, 1]]
  };
  // banked corners: [lap fraction from, to, degrees]. The bank follows the bend and is higher on the outside.
  const BANKS = { zandvoort: [[.06, .12, 18], [.93, .995, 18]] };
  const smooth01 = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function periodic(pts, u) { // smooth periodic interpolation through control points (cosine blend)
    const n = pts.length; u = ((u % 1) + 1) % 1; let k = n - 1;
    for (let i = 0; i < n; i++) if (pts[i][0] > u) { k = i - 1; break; }
    const a = k < 0 ? [pts[n - 1][0] - 1, pts[n - 1][1]] : pts[k], b = k + 1 >= n ? [pts[0][0] + 1, pts[0][1]] : pts[k + 1];
    const f = smooth01((u - a[0]) / Math.max(1e-6, b[0] - a[0])); return a[1] + (b[1] - a[1]) * f;
  }
  function noise(seed, u, oct) { let s = 0, amp = 1, tot = 0; for (let o = 0; o < oct; o++) { const f = 2 + o * 2, ph = (seed * 0.137 + o * 1.7) % 6.283; s += amp * (Math.sin(6.283 * f * u + ph) * 0.6 + Math.sin(6.283 * (f + 1) * u + ph * 1.9) * 0.4); tot += amp; amp *= 0.55; } return s / tot; }
  AX.makeElevation = function (T, def, best) {
    const N = T.N, ds = T.ds, h = new Float64Array(N);
    const prof = def.real && PROFILES[def.id];
    const amp = def.real ? 0 : 5 + (def.seed % 7) * 2.2; // fictional circuits: 5 to 18 m of rolling hills
    for (let i = 0; i < N; i++) {
      const u = ((i + best) % N) / N;
      h[i] = prof ? periodic(prof, u) : def.real ? noise(def.seed, u, 2) * 3 : noise(def.seed, u, 3) * amp;
    }
    // close the loop (remove any linear drift), then flatten the start straight so the pit lane sits on level ground
    const drift = h[N - 1] - h[0];
    for (let i = 0; i < N; i++) h[i] -= drift * (i / N);
    const h0 = h[0], hh = new Float64Array(N);
    for (let i = 0; i < N; i++) { const s = Math.min(i, N - i) * ds; hh[i] = h0 + (h[i] - h0) * smooth01((s - 520) / 280); }
    for (let pass = 0; pass < 5; pass++) { const t = new Float64Array(N); for (let i = 0; i < N; i++) t[i] = (hh[(i - 2 + N) % N] + 2 * hh[(i - 1 + N) % N] + 3 * hh[i] + 2 * hh[(i + 1) % N] + hh[(i + 2) % N]) / 9; for (let i = 0; i < N; i++) hh[i] = t[i]; }
    const base = hh[0]; for (let i = 0; i < N; i++) hh[i] -= base;
    // cap the steepest gradient (about 14%)
    T.h = Float32Array.from(hh); T.grade = new Float32Array(N);
    for (let i = 0; i < N; i++) T.grade[i] = Math.max(-0.14, Math.min(0.14, (hh[(i + 1) % N] - hh[(i - 1 + N) % N]) / (2 * ds)));
    // banking
    const bank = new Float32Array(N), list = def.real ? (BANKS[def.id] || []) : (def.seed % 3 === 0 ? [] : [[-1, -1, 6 + (def.seed % 5)]]);
    for (const [f0, f1, deg] of list) {
      if (f0 < 0) { // fictional: bank the tightest corner
        let bi = 0, bk = 0; for (let i = 0; i < N; i++) if (Math.abs(T.ks[i]) > bk) { bk = Math.abs(T.ks[i]); bi = i; }
        for (let q = -90; q <= 90; q++) { const i = (bi + q + N) % N, w = smooth01(1 - Math.abs(q) / 90) * 1.6; if (Math.abs(T.ks[i]) > 0.004) bank[i] = Math.max(Math.abs(bank[i]), Math.min(1, w)) * deg * Math.PI / 180 * (T.ks[i] > 0 ? -1 : 1) * 1; }
        continue;
      }
      for (let i = 0; i < N; i++) { const u = ((i + best) % N) / N; if (u >= f0 && u <= f1 && Math.abs(T.ks[i]) > 0.0035) bank[i] = deg * Math.PI / 180 * (T.ks[i] > 0 ? -1 : 1); }
    }
    for (let pass = 0; pass < 12; pass++) { const t = new Float32Array(N); for (let i = 0; i < N; i++) t[i] = (bank[(i - 2 + N) % N] + bank[(i - 1 + N) % N] + bank[i] + bank[(i + 1) % N] + bank[(i + 2) % N]) / 5; bank.set(t); }
    T.bank = bank; T.tanB = Float32Array.from(bank, b => Math.tan(b)); T.h0 = T.h[0];
    let mx = -1e9, mn = 1e9, mb = 0; for (let i = 0; i < N; i++) { mx = Math.max(mx, T.h[i]); mn = Math.min(mn, T.h[i]); mb = Math.max(mb, Math.abs(bank[i])); }
    T.elevRange = mx - mn; T.maxBank = mb * 180 / Math.PI;
    const lim = T.halfW + T.kerbW + T.runoff; T.edgeD = lim;
    // height of the road surface at sample i and lateral offset d (left positive); the tilt carries on over the paved run-off, then holds
    T.hAt = (i, d) => T.h[i] + T.tanB[i] * Math.max(-lim, Math.min(lim, d));
    // surface gradient in world axes (x, y) at sample i: along the tangent plus across the normal
    const sm = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    // smooth surface height for a car at fractional sample index fi and lateral offset d; fades like the terrain does away from the road
    T.surfH = (fi, d) => { const i0 = Math.floor(fi), f = fi - i0, a = ((i0 % N) + N) % N, b = (a + 1) % N, e = T.edgeD, dd = Math.max(-e, Math.min(e, d));
      return (T.h[a] * (1 - f) + T.h[b] * f + (T.tanB[a] * (1 - f) + T.tanB[b] * f) * dd) * (1 - sm(e + 4, e + 300, Math.abs(d))); };
    T.slopeAt = (i) => { const g = T.grade[i], tb = T.tanB[i]; return [T.tx[i] * g + T.nx[i] * tb, T.ty[i] * g + T.ny[i] * tb]; };
  };
})(typeof window !== 'undefined' ? window : globalThis);
