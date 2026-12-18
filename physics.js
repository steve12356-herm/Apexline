/* APEXLINE — vehicle dynamics, racing line and reference speed profile (no three.js needed) */
(function (root) {
  'use strict';
  const G = 9.81, TAU = Math.PI * 2;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  const CAR = {
    m: 800, Iz: 1150, a: 2.0, b: 1.6, hcg: 0.32, rwF: 0.33, rwR: 0.36,
    gears: [20.3, 14.5, 11.0, 8.7, 7.2, 6.1, 5.6, 5.2], eff: 0.94, idle: 4500, redline: 13000,
    ClA: 4.6, CdA: 1.18, aeroFront: 0.41, brakeBias: 0.58, mu0: 2.0, drsCl: 0.20, drsCd: 0.30, drsBal: 0.07,
    halfWidth: 1.0, length: 5.5, hcgBias: 1.04
  };
  const torque = rpm => { const x = (rpm - 11000) / 9000; return 640 * Math.max(0.3, 1 - 0.9 * x * x); };

  // Tyre compounds. base = dry peak grip, life = seconds of hard driving to wear out (soft wears fastest)
  const COMPOUNDS = {
    soft:   { name: 'SOFT',   base: 1.000, life: 380, col: '#e8212b', letter: 'S' },
    medium: { name: 'MEDIUM', base: 0.962, life: 640, col: '#f6c51b', letter: 'M' },
    hard:   { name: 'HARD',   base: 0.925, life: 980, col: '#f2f2f2', letter: 'H' },
    inter:  { name: 'INTER',  base: 0.880, life: 700, col: '#2fbf4f', letter: 'I' },
    wet:    { name: 'WET',    base: 0.800, life: 800, col: '#2d7dff', letter: 'W' }
  };
  const norm = c => c === 'slick' ? 'medium' : c;
  const isSlick = c => c === 'soft' || c === 'medium' || c === 'hard';
  // grip multiplier for a compound on a surface with water level w (0 dry .. 1 flooded), fresh tyre
  function tyreGrip(comp, w) {
    comp = norm(comp); const C = COMPOUNDS[comp] || COMPOUNDS.medium; w = clamp(w, 0, 1);
    if (comp === 'wet') return 0.68 + 0.08 * smooth(0.3, 1, w) + 0.0 * C.base;
    if (comp === 'inter') return 0.88 * (0.97 + 0.03 * smooth(0.05, 0.3, w)) * (1 - 0.45 * smooth(0.35, 0.95, w));
    return C.base * (1 - 0.8 * Math.pow(w, 0.8)); // slicks: fall off a cliff in the wet
  }
  // grip left after wear (0 new .. 1 gone) incl. the "cliff"; wet/inters overheat badly on dry track
  function wearFactor(wear) { return 1 - 0.17 * wear - 0.55 * Math.max(0, wear - 0.82); }
  function wearRate(comp, w) { // multiplier on wear speed
    comp = norm(comp);
    if (comp === 'wet') return w < 0.5 ? 1 + 5 * (1 - w / 0.5) : 1;
    if (comp === 'inter') return w < 0.25 ? 1 + 3.2 * (1 - w / 0.25) : 1;
    return 1 - 0.6 * smooth(0.1, 0.6, w); // slicks barely wear in the wet
  }

  function newCar() {
    return { x: 0, y: 0, psi: 0, u: 0, v: 0, r: 0, steer: 0, thr: 0, brk: 0, gear: 1, rpm: CAR.idle, axs: 0, ays: 0,
      shiftT: 0, wF: 0, wR: 0, slipF: 0, slipR: 0, lockF: false, spinR: false, impact: 0, rough: 0, vx: 0, vy: 0, absOn: false, tcOn: false,
      wearF: 0, wearR: 0, drs: 0, engine: 1, FzF: 0, FzR: 0, loadF: 0, loadR: 0, over: 0 };
  }

  const NODMG = { fl: 0, fr: 0, rl: 0, rr: 0, front: 0, rear: 0, aero: 0, engine: 0 };
  const PB = 13, PC = 1.5, PE = 0.2;
  function tyreFy(alpha, cap) {
    const x = PB * alpha, arg = x - PE * (x - Math.atan(x));
    return -cap * Math.sin(PC * Math.atan(arg));
  }

  function combine(cap, Fx, Fy, assist) {
    const ax = Math.abs(Fx), sg = Fx < 0 ? -1 : 1;
    const rem = Math.sqrt(Math.max(cap * cap - Fy * Fy, 0.0225 * cap * cap));
    if (assist) return [sg * Math.min(ax, rem * 0.98), Fy, false];
    if (ax <= rem) return [Fx, Fy, false];
    const f = Math.min(1, (ax - rem) / (0.35 * cap));
    return [sg * Math.min(ax, cap * 0.9), Fy * (1 - 0.72 * f), true];
  }

  // env: {gripMul, surfF, surfR, dragF, dragR, assist:{tc,abs,stab}, manual}
  function stepCar(c, inp, env, dt) {
    const C = CAR, W = C.m * G, L = C.a + C.b, as = env.assist;
    // pedals and steering
    c.thr += (inp.thr - c.thr) * Math.min(1, (inp.thr > c.thr ? 10 : 18) * dt);
    c.brk += (inp.brk - c.brk) * Math.min(1, (inp.brk > c.brk ? 14 : 22) * dt);
    const spd = Math.abs(c.u);
    // steering authority follows the grip available (kinematic angle for ~88% of the lateral g the tyres+downforce can give):
    // full lock on a keyboard can never ask for more than the car can do, and it automatically shrinks in the wet.
    const gAvg = (env.gripF != null ? (env.gripF + env.gripR) * 0.5 : env.gripMul) * (env.surfF + env.surfR) * 0.5;
    const clA0 = C.ClA * (1 - C.drsCl * (c.drs || 0));
    const ayMax = C.mu0 * gAvg * (G + 0.5 * 1.2 * clA0 * c.u * c.u / C.m);
    const lim = clamp((C.a + C.b) * 0.88 * ayMax / Math.max(spd * spd, 25) + 0.013, 0.013, 0.34) * (1 - 0.62 * c.brk * clamp(spd / 35, 0, 1) * (as.abs || as.tc ? 1 : 0.4));
    const dmg0 = env.dmg || NODMG;
    const st = clamp(inp.steer * lim + (dmg0.fl - dmg0.fr) * 0.035 * clamp(spd / 20, 0, 1), -0.36, 0.36);
    c.steer += (st - c.steer) * Math.min(1, (Math.abs(st) > Math.abs(c.steer) ? 6.5 : 11) * dt);

    // aero (DRS opens the rear wing: less drag and less rear downforce); damage lowers downforce
    const dm = env.dmg || NODMG, drs = c.drs || 0;
    const clA = C.ClA * (1 - C.drsCl * drs) * (1 - 0.30 * dm.aero), cdA = C.CdA * (1 - C.drsCd * drs) * (1 + 0.12 * dm.aero);
    const aeroFront = clamp(C.aeroFront + C.drsBal * drs - 0.12 * dm.front + 0.10 * dm.rear, 0.25, 0.6);
    const df = 0.5 * 1.2 * clA * c.u * c.u;
    const FzF = Math.max(500, W * C.b / L + df * aeroFront - C.m * c.axs * C.hcg / L);
    const FzR = Math.max(500, W * C.a / L + df * (1 - aeroFront) + C.m * c.axs * C.hcg / L);
    c.FzF = FzF; c.FzR = FzR;
    const ua = c.u >= 0 ? Math.max(c.u, 2.5) : Math.min(c.u, -2.5);
    const aF = Math.atan2(c.v + C.a * c.r, Math.abs(ua)) - c.steer * (ua >= 0 ? 1 : -1);
    const aR = Math.atan2(c.v - C.b * c.r, Math.abs(ua));
    const gF = (env.gripF != null ? env.gripF : env.gripMul), gR = (env.gripR != null ? env.gripR : env.gripMul);
    const muF = C.mu0 * 0.965 * gF * env.surfF * (1 - 0.10 * dm.fl * 0.5 - 0.10 * dm.fr * 0.5), muR = C.mu0 * 1.075 * gR * env.surfR * (1 - 0.10 * dm.rl * 0.5 - 0.10 * dm.rr * 0.5);
    const capF = muF * FzF, capR = muR * FzR;
    const fadeLow = Math.min(1, spd / 1.2 + 0.15);
    const FyF0 = tyreFy(aF, capF) * fadeLow, FyR0 = tyreFy(aR, capR) * fadeLow;

    // drivetrain
    let ratio = C.gears[c.gear - 1];
    const wOm = spd / C.rwR;
    let rpm = wOm * ratio * 60 / TAU;
    if (c.gear === 1 || rpm < C.idle + 400) rpm = Math.max(rpm, c.thr > 0.05 ? 8000 : C.idle);
    c.rpm += (rpm - c.rpm) * Math.min(1, 22 * dt);
    c.shiftT = Math.max(0, c.shiftT - dt);
    const lim_r = clamp((C.redline + 250 - c.rpm) / 250, 0, 1);
    let Fdrive = c.shiftT > 0 ? 0 : c.thr * torque(c.rpm) * (0.92 + 0.08 * (c.engine == null ? 1 : c.engine)) * (1 - 0.22 * dm.engine) * ratio * C.eff / C.rwR * lim_r;
    if (c.u < -0.5) Fdrive = 0;
    // gearbox
    if (c.shiftT <= 0) {
      const up = env.manual ? inp.shiftUp : (c.rpm > 12350 && c.thr > 0.25);
      const dn = env.manual ? inp.shiftDown : (c.rpm < 7000 && c.gear > 1);
      if (up && c.gear < 8) { c.gear++; c.shiftT = 0.09; }
      else if (dn && c.gear > 1) { c.gear--; c.shiftT = 0.07; }
      else if (env.manual && c.rpm < 4900 && c.gear > 1 && spd > 3) { c.gear--; c.shiftT = 0.07; }
    }
    // braking: brake-by-wire. Force is split by the ACTUAL axle loads (so rear never locks first), a little biased forwards,
    // and the rear is always held inside its remaining friction-circle so heavy braking cannot spin the car.
    const sg = clamp(c.u / 0.6, -1, 1);
    const Fbt = c.brk * 1.08 * (capF + capR) * (env.brakePower || 1);
    const shareF = clamp(FzF * C.hcgBias / (FzF * C.hcgBias + FzR) + 0.035, 0.45, 0.72);
    const FbF = Fbt * shareF, FbR = Fbt * (1 - shareF);
    const remR = Math.sqrt(Math.max(capR * capR - FyR0 * FyR0, 0.04 * capR * capR));
    let [FxF, FyF, lockF] = combine(capF, -sg * FbF, FyF0, as.abs);
    let FxRreq = Fdrive - sg * Math.min(FbR, remR * 0.93 + (as.abs ? 0 : 0.0));
    let [FxR, FyR, spinR] = combine(capR, FxRreq, FyR0, (as.tc && Fdrive > 0) || (FbR > 1));
    if (as.tc && Fdrive > 0) spinR = false;
    c.lockF = lockF && FbF > 800; c.spinR = spinR && Fdrive > capR * 0.9;
    c.absOn = as.abs && FbF > capF * 0.9;
    c.tcOn = as.tc && Fdrive > capR * 0.95;
    // wear load: how hard each axle is working (friction use + brake/drive share)
    c.loadF = clamp(Math.pow(Math.abs(FyF) / capF, 2) * 0.9 + Math.abs(FxF) / capF * 0.5 + 0.06, 0, 1.6);
    c.loadR = clamp(Math.pow(Math.abs(FyR) / capR, 2) * 0.9 + Math.abs(FxR) / capR * 0.55 + (c.spinR ? 0.6 : 0) + 0.06, 0, 1.6);
    if (c.rpm > C.redline + 150 && c.thr > 0.2) c.over += dt;

    const cd = Math.cos(c.steer), sd = Math.sin(c.steer);
    const FxFb = FxF * cd - FyF * sd, FyFb = FyF * cd + FxF * sd;
    const Fdr = 0.5 * 1.2 * cdA * c.u * Math.abs(c.u);
    const Froll = sg * (110 + 0.013 * df + (env.dragF + env.dragR) * 0.5 * W);
    const du = (FxFb + FxR - Fdr - Froll) / C.m + c.r * c.v;
    const dv = (FyFb + FyR) / C.m - c.r * c.u;
    let Mz = C.a * FyFb - C.b * FyR;
    if (as.stab > 0) {
      const rRef = c.u * Math.tan(c.steer) / L, err = c.r - rRef;
      Mz += -C.Iz * as.stab * 13.0 * err * clamp(spd / 18, 0, 1);
    }
    const dr = Mz / C.Iz;
    c.u += du * dt; c.v += dv * dt; c.r += dr * dt;
    if (spd < 0.8 && c.thr < 0.02) { c.v *= (1 - 6 * dt); c.r *= (1 - 6 * dt); }
    const axRaw = du - c.r * c.v, ayRaw = dv + c.r * c.u;
    c.axs += (axRaw - c.axs) * Math.min(1, 12 * dt);
    c.ays += (ayRaw - c.ays) * Math.min(1, 12 * dt);
    const cs = Math.cos(c.psi), sn = Math.sin(c.psi);
    c.vx = c.u * cs - c.v * sn; c.vy = c.u * sn + c.v * cs;
    c.x += c.vx * dt; c.y += c.vy * dt; c.psi += c.r * dt;
    if (c.psi > Math.PI) c.psi -= TAU; else if (c.psi < -Math.PI) c.psi += TAU;
    c.wF += c.u / C.rwF * dt; c.wR += (c.spinR ? c.u / C.rwR * 1.6 + 30 * c.thr : c.u / C.rwR) * dt;
    c.slipF = aF; c.slipR = aR;
  }

  // ------------------------------------------------------------------ racing line + profile
  function buildLine(T) {
    const N = T.N, off = new Float64Array(N);
    const px = new Float64Array(N), py = new Float64Array(N);
    for (let i = 0; i < N; i++) { px[i] = T.x[i]; py[i] = T.y[i]; }
    const lim = T.halfW - 1.7;
    for (let it = 0; it < 500; it++) {
      for (let i = 0; i < N; i++) {
        const a = (i - 1 + N) % N, b = (i + 1) % N;
        const mx = (px[a] + px[b]) * 0.5, my = (py[a] + py[b]) * 0.5;
        let o = (mx - T.x[i]) * T.nx[i] + (my - T.y[i]) * T.ny[i];
        o = clamp(o, -lim, lim);
        off[i] = lerp(off[i], o, 0.9);
        px[i] = T.x[i] + T.nx[i] * off[i]; py[i] = T.y[i] + T.ny[i] * off[i];
      }
    }
    // light final smoothing
    for (let pass = 0; pass < 8; pass++) {
      const no = new Float64Array(N);
      for (let i = 0; i < N; i++) no[i] = (off[(i - 1 + N) % N] + 2 * off[i] + off[(i + 1) % N]) / 4;
      off.set(no);
    }
    const line = { off, x: new Float64Array(N), y: new Float64Array(N), tx: new Float64Array(N), ty: new Float64Array(N), k: new Float64Array(N), dsL: new Float64Array(N), v: new Float64Array(N), sl: new Float64Array(N + 1), act: new Int8Array(N) };
    for (let i = 0; i < N; i++) { line.x[i] = T.x[i] + T.nx[i] * off[i]; line.y[i] = T.y[i] + T.ny[i] * off[i]; }
    let tot = 0;
    for (let i = 0; i < N; i++) {
      const b = (i + 1) % N; line.dsL[i] = Math.hypot(line.x[b] - line.x[i], line.y[b] - line.y[i]); line.sl[i] = tot; tot += line.dsL[i];
    }
    line.sl[N] = tot; line.L = tot;
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N, dx = line.x[b] - line.x[a], dy = line.y[b] - line.y[a], l = Math.hypot(dx, dy);
      line.tx[i] = dx / l; line.ty[i] = dy / l;
    }
    const th = new Float64Array(N);
    for (let i = 0; i < N; i++) th[i] = Math.atan2(line.ty[i], line.tx[i]);
    const kr = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 3 + N) % N, b = (i + 3) % N; let d = th[b] - th[a];
      while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
      kr[i] = d / (line.dsL[i] * 6);
    }
    for (let i = 0; i < N; i++) { let s = 0; for (let q = -3; q <= 3; q++) s += kr[(i + q + N) % N]; line.k[i] = s / 7; }
    profile(line, N);
    return line;
  }

  function profile(line, N) {
    const mu = 1.9, c = 0.5 * 1.2 * CAR.ClA / CAR.m, cd = 0.5 * 1.2 * CAR.CdA / CAR.m, Pw = 700000, Vtop = 93;
    const vmax = new Float64Array(N), v = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const k = Math.abs(line.k[i]), den = k - mu * c;
      vmax[i] = den > 1e-6 ? Math.min(Vtop, Math.sqrt(mu * G / den)) : Vtop;
      v[i] = vmax[i];
    }
    const latUse = (vv, k) => Math.min(0.995, vv * vv * k / (mu * (G + c * vv * vv)));
    for (let pass = 0; pass < 3; pass++) {
      // forward (acceleration)
      for (let n = 0; n < 2 * N; n++) {
        const i = n % N, j = (i + 1) % N, vi = Math.max(v[i], 8);
        const aPow = Pw / (CAR.m * vi) - cd * vi * vi;
        const aTr = 1.95 * 0.56 * (G + c * vi * vi);
        const lu = latUse(vi, Math.abs(line.k[i]));
        const a = Math.min(aPow, aTr) * Math.sqrt(1 - lu * lu);
        const v2 = vi * vi + 2 * line.dsL[i] * Math.max(a, 0.5);
        v[j] = Math.min(v[j], Math.sqrt(v2));
      }
      // backward (braking)
      for (let n = 0; n < 2 * N; n++) {
        const i = ((N - 1 - n) % N + N) % N, j = (i + 1) % N, vj = v[j];
        const lu = latUse(vj, Math.abs(line.k[j]));
        const a = mu * 0.97 * (G + c * vj * vj) * Math.sqrt(1 - lu * lu) + cd * vj * vj;
        const v2 = vj * vj + 2 * line.dsL[i] * a;
        v[i] = Math.min(v[i], Math.sqrt(v2));
      }
    }
    let t = 0;
    for (let i = 0; i < N; i++) {
      line.v[i] = v[i];
      const j = (i + 1) % N, vm = (v[i] + v[j]) * 0.5; t += line.dsL[i] / vm;
      const dv = v[j] - v[i];
      line.act[i] = dv > 0.04 ? 1 : dv < -0.07 ? -1 : 0; // +1 throttle, -1 brake
    }
    line.lapTime = t;
  }

  const api = { CAR, G, torque, tyreGrip, COMPOUNDS, norm, isSlick, wearFactor, wearRate, newCar, stepCar, buildLine, clamp, lerp, smooth };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AX = Object.assign(root.AX || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
