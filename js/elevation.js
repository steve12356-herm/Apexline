/* APEXLINE — hills and banking. Real circuits use road heights sampled every 2% of a lap from public car position data
   (def.hgt, see circuits.js); the fictional ones get seeded rolling hills. */
(function (root) {
  const AX = root.AX = root.AX || {};
  // banked corners: [lap fraction from, to, degrees]. The bank follows the bend and is higher on the outside.
  const BANKS = { zandvoort: [[.16, .20, 18], [.835, .905, 18]] };
  const smooth01 = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function noise(seed, u, oct) { let s = 0, amp = 1, tot = 0; for (let o = 0; o < oct; o++) { const f = 2 + o * 2, ph = (seed * 0.137 + o * 1.7) % 6.283; s += amp * (Math.sin(6.283 * f * u + ph) * 0.6 + Math.sin(6.283 * (f + 1) * u + ph * 1.9) * 0.4); tot += amp; amp *= 0.55; } return s / tot; }
  AX.makeElevation = function (T, def, best) {
    const N = T.N, ds = T.ds, h = new Float64Array(N);
    const H = def.hgt, prof = H && H.length > 3, nH = prof ? H.length : 0;
    const cr = u => { const f = u * nH, i = Math.floor(f), t = f - i, a = H[(i - 1 + nH) % nH], b = H[i % nH], c = H[(i + 1) % nH], d = H[(i + 2) % nH]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); };
    const amp = def.real ? 0 : 5 + (def.seed % 7) * 2.2; // fictional circuits: 5 to 18 m of rolling hills
    for (let i = 0; i < N; i++) {
      const u = ((i + best) % N) / N;
      h[i] = prof ? cr(i / N) : def.real ? noise(def.seed, u, 2) * 3 : noise(def.seed, u, 3) * amp;
    }
    // close the loop (remove any linear drift), then flatten the start straight so the pit lane sits on level ground
    const drift = h[N - 1] - h[0];
    for (let i = 0; i < N; i++) h[i] -= drift * (i / N);
    const h0 = h[0], hh = new Float64Array(N);
    // level where the pit buildings stand, then blend into the real slope
    const P = T.pit, flatA = P ? P.sX0 + 25 : 300, flatB = P ? -P.sE1 + 25 : 300, blend = def.real ? 200 : 280;
    for (let i = 0; i < N; i++) { const fw = i * ds, bw = (N - i) * ds, w = Math.min(smooth01((fw - flatA) / blend), smooth01((bw - flatB) / blend)); hh[i] = h0 + (h[i] - h0) * w; }
    { // never steeper than about 13%: spread a climb out instead of building a wall
      const g = 0.125 * ds, up = Float64Array.from(hh), dn = Float64Array.from(hh);
      for (let r = 0; r < 2; r++) for (let i = 0; i < N; i++) { const a = (i - 1 + N) % N; up[i] = Math.min(up[i], up[a] + g); dn[i] = Math.max(dn[i], dn[a] - g); }
      for (let r = 0; r < 2; r++) for (let i = N - 1; i >= 0; i--) { const b = (i + 1) % N; up[i] = Math.min(up[i], up[b] + g); dn[i] = Math.max(dn[i], dn[b] - g); }
      for (let i = 0; i < N; i++) hh[i] = (up[i] + dn[i]) / 2;
    }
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
      for (let i = 0; i < N; i++) { const u = i / N; if (u >= f0 && u <= f1 && Math.abs(T.ks[i]) > 0.0035) bank[i] = deg * Math.PI / 180 * (T.ks[i] > 0 ? -1 : 1); }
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
