/* APEXLINE — game core: scene, sessions, loop, cameras, timing, AI, effects, HUD. */
(function (root) {
  'use strict';
  const THREE = root.THREE, AX = root.AX, S = AX.S, UI = AX.UI;
  const $ = id => document.getElementById(id);
  const clamp = AX.clamp, lerp = AX.lerp, TAU = Math.PI * 2;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
  const G = AX.G = { paused: true };
  const bootMsg = t => { const e = $('bootMsg'); if (e) e.textContent = t; };

  try {
    // ------------------------------------------------------------------ renderer
    const canvas = $('gl');
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { bootMsg('WebGL is not available in this browser.'); throw e; }
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.autoClear = true;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.15, 9000); scene.add(camera);
    const mirrorCam = new THREE.PerspectiveCamera(58, 2.3, 0.2, 6000);
    const dropsCv = $('drops'), dctx = dropsCv.getContext('2d');
    let W = 1, H = 1, PR = 1;
    function resize() {
      const cap = S.gfx === 'high' ? 2 : S.gfx === 'medium' ? 1.25 : 0.8;
      PR = Math.min(root.devicePixelRatio || 1, cap); W = root.innerWidth; H = root.innerHeight;
      renderer.setPixelRatio(PR); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
      dropsCv.width = W; dropsCv.height = H;
    }
    root.addEventListener('resize', resize);

    // ------------------------------------------------------------------ data
    AX.TRACKS = AX.CIRCUITS.map(c => AX.buildTrack(c));
    const LINES = {};
    const getLine = T => LINES[T.id] || (LINES[T.id] = AX.buildLine(T));
    UI.init();

    let T = null, line = null, world = null, sky = null, rain = null, parts = null, builtKey = '';
    const weather = new AX.Weather(); weather.set(S.weather, true);
    const sound = new AX.Sound(); sound.mode = S.sound; sound.vol = S.vol;
    weather.onThunder = k => sound.thunder(k);
    let hour = S.hour;

    const player = AX.buildCar({ primary: S.car.primary, secondary: S.car.secondary, style: S.car.style, number: S.car.number });
    scene.add(player.group); player.setTyre(S.car.tyre);
    const ghostCar = AX.buildCar({ primary: '#9a6bff', secondary: '#ffffff', style: 3, lite: true, baked: true }); ghostCar.setGhost(true, '#8a5bff'); ghostCar.group.visible = false; scene.add(ghostCar.group);
    const head = new THREE.SpotLight(0xfff1d6, 0, 150, 0.55, 0.6, 1.0); head.position.set(2.7, 0.45, 0); head.target.position.set(40, -2, 0); player.group.add(head, head.target);
    const car = AX.newCar();
    const aiCars = [];
    const AI_NAMES = ['ARC', 'BOLT', 'CRUX', 'DUNE', 'EMBER', 'FLUX', 'GALE'];
    const AI_COLS = [['#1f6fe0', '#f4f4f4', 0], ['#f2b705', '#111111', 1], ['#17a864', '#f4f4f4', 2], ['#8c3fe6', '#f4f4f4', 0], ['#e5e5e5', '#d8261f', 3], ['#ff7a1a', '#101010', 1], ['#0fb5c8', '#f4f4f4', 2]];

    const clone = o => JSON.parse(JSON.stringify(o));
    // the race field: the fictional cars, or a real season's grid with per-driver ratings. The player's own seat is taken out.
    function buildField() {
      ses.myRank = null;
      if (S.season === 'fiction' || !AX.SEASONS || !AX.SEASONS[S.season]) return AI_NAMES.map((n, i) => ({ name: n, c1: AI_COLS[i][0], c2: AI_COLS[i][1], style: AI_COLS[i][2], no: 10 + i * 7, pace: 0.915 + Math.random() * 0.07, smooth: 0.55 + Math.random() * 0.3, wet: 70, agg: 60, rating: 80 - i, wings: null }));
      const out = [], teams = AX.SEASONS[S.season];
      teams.forEach((t, ti) => t.drivers.forEach((dr, di) => {
        if (dr.c === S.driver) return;
        out.push({ name: dr.c, c1: t.c1, c2: t.c2, style: (ti + di) % 4, no: dr.no, pace: AX.driverPace(t, dr) + (Math.random() - 0.5) * 0.008, smooth: AX.driverSmooth(dr), wet: dr.wet, agg: dr.agg, rating: AX.driverRating(t, dr), wings: { fwType: t.fw, rwType: t.rw, drsAct: t.drs } });
      }));
      out.sort((a, b) => b.rating - a.rating);
      const me = S.driver && AX.findDriver(S.season, S.driver); ses.myRank = me ? out.filter(o => o.rating > AX.driverRating(me.team, me.dr)).length : null;
      out.length = Math.min(out.length, S.fieldMax || 22, S.gfx === 'low' ? 11 : 22);
      return out;
    }

    // ------------------------------------------------------------------ scene (re)build
    function disposeEffects() {
      if (sky) { scene.remove(sky.dome, sky.sun, sky.sun.target, sky.moon, sky.hemi); sky.mat.dispose(); sky.dome.geometry.dispose(); if (sky.envTex) sky.envTex.dispose(); sky.pmrem.dispose(); scene.environment = null; sky = null; }
      if (rain) { scene.remove(rain.mesh); rain.mesh.geometry.dispose(); rain.mat.dispose(); rain = null; }
      if (parts) { scene.remove(parts.mesh); parts.mesh.geometry.dispose(); parts.mat.dispose(); parts = null; }
    }
    function buildScene() {
      if (world) { world.dispose(); world = null; }
      disposeEffects();
      T = AX.TRACKS[S.circuit]; line = getLine(T);
      renderer.shadowMap.enabled = S.gfx !== 'low';
      sky = new AX.Sky(renderer, scene, { quality: S.gfx });
      rain = new AX.Rain(scene, S.gfx); parts = new AX.Particles(scene, S.gfx === 'low' ? 250 : 700);
      world = AX.buildWorld(T, scene, S.gfx, 0, line);
      builtKey = S.circuit + '|' + S.gfx;
      prepMini(); buildTvCams(); resize();
    }
    let miniCv = null, miniXY = null;
    function prepMini() {
      miniCv = document.createElement('canvas'); miniCv.width = 380; miniCv.height = 300;
      miniXY = UI.drawTrackMini(miniCv, T, { color: '#e8ecf4', w1: 14, w2: 6, pad: 22 });
    }
    // trackside TV cameras
    let tvCams = [], tvIdx = 0;
    function buildTvCams() {
      tvCams = []; const n = 18;
      for (let k = 0; k < n; k++) {
        const i = Math.floor(k / n * T.N), kk = T.ks[(i + 40) % T.N], side = kk > 0 ? -1 : 1, off = side * (T.barrierOff + 6 + (k % 3) * 3);
        tvCams.push(new THREE.Vector3(T.x[i] + T.nx[i] * off, 2.6 + (k % 4) * 0.9, -(T.y[i] + T.ny[i] * off)));
      }
    }

    // ------------------------------------------------------------------ session state
    const ses = { phase: 'menu', t: 0, mode: 'tt', started: false, lapStart: null, lapNo: 0, best: null, last: null, valid: true, distP: 0, prevS: 0, secIdx: 0, secStart: 0, secTimes: [], bestSecs: null,
      curTB: null, bestTB: null, curTrace: null, bestTrace: null, rec: [], recAcc: 0, bestData: null, laps: 5, finish: null, grid: 0, goT: 0, offT: 0, wallT: 0, wrongT: 0, maxV: 0, minV: 999, sumV: 0, nV: 0, maxG: 0, lapsDone: 0, results: null, refJ: 0, refV: 0, refTarget: 0, hintC: 0, hintF: 0, hintR: 0, lastCross: -9, contactT: 0, pitT: 0, drsZone: -1, wearWarn: 0, bat: 0.6, deploy: false, inPit: false };
    const dmg = { fwL: 0, fwR: 0, rw: 0, rwSide: 1, fl: 0, fr: 0, rl: 0, rr: 0, body: 0, eng: 0 };
    const dmgEnv = { fl: 0, fr: 0, rl: 0, rr: 0, front: 0, rear: 0, aero: 0, engine: 0 };
    let dmgDirty = true, drsWant = false;
    const TBN = 10; // metres per time-bin
    const TR = 200; // trace bins
    G.state = ses;

    function gridSlot(k) { return { s: T.L - 10 - k * 8.5, lat: (k % 2 === 0 ? -3.0 : 3.0) }; }
    function placeCar(c, s, lat) {
      const p = T.at(s); c.x = p.x + p.nx * lat; c.y = p.y + p.ny * lat; c.psi = Math.atan2(p.ty, p.tx); c.u = c.v = c.r = 0; c.vx = c.vy = 0; c.steer = c.thr = c.brk = 0; c.gear = 1; c.rpm = AX.CAR.idle; c.axs = c.ays = 0; c.shiftT = 0;
      const pr = T.nearestGlobal(c.x, c.y); ses.hintC = ses.hintF = ses.hintR = pr.i; ses.prevS = pr.s; return pr;
    }
    // ---- car set-up (wings, gears, brakes). The chosen set-up becomes active at the start and after each pit stop.
    function applySetup(silent) {
      ses.setupA = clone(S.setup); env.sp = AX.setupParams(ses.setupA); if (player && player.setWings) player.setWings(ses.setupA);
      if (!silent) UI.toast('Set-up fitted: ' + (AX.PRESETS[ses.setupA.preset] ? AX.PRESETS[ses.setupA.preset].name : 'CUSTOM'), '', 2200);
      refreshPitMenu(true);
    }
    const setupDirty = () => !ses.setupA || JSON.stringify(ses.setupA) !== JSON.stringify(S.setup);
    G.applyPreset = function (k) { const P = AX.PRESETS[k]; if (!P) return; Object.assign(S.setup, { preset: k, fw: P.fw, rw: P.rw, fwType: P.fwType, rwType: P.rwType, fd: P.fd }); AX.save(); if (ses.phase !== 'run' || ses.t < 3) applySetup(true); else refreshPitMenu(true); };
    G.setupChanged = function () { AX.save(); if (ses.phase !== 'run' || ses.t < 3) applySetup(true); else refreshPitMenu(true); };
    function bestGripNow() { const w = weather.wet; return Math.max(AX.tyreGrip('soft', w) * 0.97, AX.tyreGrip('inter', w), AX.tyreGrip('wet', w)); }

    function setupAI() {
      aiCars.forEach(a => scene.remove(a.car.group)); aiCars.length = 0;
      if (ses.mode !== 'race') return;
      const field = ses.field; let fi = 0;
      for (let k = 0; k < field.length + 1; k++) {
        if (k === ses.grid) continue;
        const f = field[fi++]; if (!f) break;
        const idx = aiCars.length;
        const car3d = AX.buildCar({ primary: f.c1, secondary: f.c2, style: f.style, number: f.no, lite: true, baked: true }); car3d.setTyre(weather.wet > 0.55 ? 'wet' : weather.wet > 0.18 ? 'inter' : (idx % 3 === 0 ? 'soft' : idx % 3 === 1 ? 'medium' : 'hard'));
        if (f.wings && car3d.setWings) car3d.setWings({ fw: 0.5, rw: 0.5, fwType: f.wings.fwType, rwType: f.wings.rwType, drsAct: f.wings.drsAct }); scene.add(car3d.group);
        const sl = gridSlot(k), dist0 = sl.s - T.L;
        aiCars.push({ car: car3d, name: f.name, color: f.c1, smooth: f.smooth, wetSk: f.wet, agg: f.agg, ph: Math.random() * 6.28, ph2: Math.random() * 6.28, j: dist0 / T.ds, v: 0, pace: f.pace, lane: (Math.random() - 0.5) * 2.0, lat: sl.lat - line.off[0], react: 0.1 + Math.random() * 0.45, dist: dist0, finished: null, wF: 0, st: { x: 0, y: 0, psi: 0, u: 0, v: 0, r: 0, steer: 0, wF: 0, wR: 0, brk: 0, axs: 0, ays: 0 } });
      }
    }

    function startSession() {
      ses.mode = S.mode; ses.laps = S.laps; ses.phase = 'run'; ses.t = 0; ses.started = false; ses.lapStart = null; ses.lapNo = 0; ses.last = null; ses.valid = true; ses.finish = null; ses.results = null;
      ses.secIdx = 0; ses.secTimes = []; ses.offT = 0; ses.wallT = 0; ses.rec = []; ses.recAcc = 0; ses.lapsDone = 0; ses.lastCross = -9; ses.refJ = 0; ses.contactT = 0;
      const saved = AX.loadBest(T.id);
      ses.best = saved ? saved.time : null; ses.bestData = saved ? Float32Array.from(saved.data) : null; ses.bestTB = saved ? Float32Array.from(saved.tb) : null; ses.bestTrace = saved ? Float32Array.from(saved.trace) : null; ses.bestSecs = saved ? saved.secs : null;
      ses.curTB = new Float32Array(Math.ceil(T.L / TBN) + 2); ses.curTrace = new Float32Array(TR);
      ses.field = ses.mode === 'race' ? buildField() : []; ses.myName = (S.season !== 'fiction' && S.driver) || 'YOU';
      ses.grid = ses.mode === 'race' ? Math.min(ses.field.length, ses.myRank != null ? Math.min(ses.myRank, 14) : (ses.field.length > 8 ? 9 : 5)) : 0;
      const sl = gridSlot(ses.grid); placeCar(car, sl.s, ses.mode === 'race' ? sl.lat : 0);
      ses.distP = sl.s - T.L; ses.prevS = sl.s; ses.lapsDone = Math.floor(ses.distP / T.L);
      if (ses.mode === 'race') { ses.phase = 'grid'; ses.goT = 0; ses.offT = 2.5 + Math.random() * 1.8; ses.lightN = 0; }
      setupAI();
      ghostCar.group.visible = false; ses.refJ = 0; ses.pitT = 0; drsWant = false; car.drs = 0; ses.bat = 0.6; ses.inPit = false; ses.pitIntent = false; ses.limiter = false; ses.stops = 0; crewIdle(); applySetup(true); car.tT = [1, 2, 3, 4].map(() => ses.mode === 'race' ? 84 : 66); // tyre warmers on the grid
      G.fitTyres(false, true, true);
      $('results').classList.add('hide'); $('analysis').classList.add('hide');
      UI.msg(''); $('lights').classList.toggle('hide', ses.mode !== 'race');
      document.querySelectorAll('#lights i').forEach(i => i.classList.remove('on')); world.setStartLights(0, true);
      $('tower').classList.toggle('hide', ses.mode !== 'race');
      camState.lb = 0; camState.yaw = car.psi; G.paused = false;
      if (ses.mode === 'tt') UI.msg('OUT LAP', 'Cross the line to start timing', '', 3500);
      else if (ses.mode === 'free') UI.msg('FREE DRIVE', '', '', 1800);
      else UI.msg('GRID', 'Lights out and away we go', '', 2500);
    }

    // ------------------------------------------------------------------ input
    const keys = new Set(); const pressedOnce = {};
    const gp = { steer: 0, thr: 0, brk: 0, lb: false, look: 0 };
    const touch = { l: false, r: false, g: false, b: false, lb: false, e: false, d: false };
    const down = a => { const b = S.binds[a]; return (b[0] && keys.has(b[0])) || (b[1] && keys.has(b[1])); };
    let lookBackToggled = false;
    function actionKey(code) { for (const a in S.binds) if (S.binds[a][0] === code || S.binds[a][1] === code) return a; return null; }
    root.addEventListener('keydown', e => {
      if (UI.isBinding && UI.isBinding()) return;
      const a = actionKey(e.code);
      if (G.paused) { if (a === 'pause' && !e.repeat && ses.phase !== 'menu') { e.preventDefault(); G.resume(); } return; }
      if (a) { e.preventDefault(); }
      if (e.repeat) return;
      keys.add(e.code);
      if (ses.svc && ses.svc.st !== 'out' && (a === 'drs' || e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); svcPress(); return; }
      switch (a) {
        case 'pause': G.openMenu(); break;
        case 'camera': cycleCam(1); break;
        case 'camPrev': cycleCam(-1); break;
        case 'reset': resetToTrack(); break;
        case 'restart': startSession(); break;
        case 'line': S.line = !S.line; G.applyLine(); UI.toast('Racing line ' + (S.line ? 'on' : 'off')); UI.refreshAll(); AX.save(); break;
        case 'ghost': { const order = ['best', 'ref', 'off']; S.ghost = order[(order.indexOf(S.ghost) + 1) % 3]; UI.toast('Ghost: ' + { best: 'your best lap', ref: 'reference pace', off: 'off' }[S.ghost]); UI.refreshAll(); AX.save(); break; }
        case 'analysis': toggleAnalysis(); break;
        case 'hud': S.hud.timing = !S.hud.timing; for (const k in S.hud) S.hud[k] = S.hud.timing; UI.applyHud(); UI.refreshAll(); AX.save(); break;
        case 'lookBack': if (S.lookMode === 'toggle') lookBackToggled = !lookBackToggled; break;
        case 'drs': if (S.drsMode === 'toggle') toggleDrs(); break;
        case 'tyreNext': nextTyre(); break;
        case 'pit': togglePitIntent(); break;
      }
    });
    root.addEventListener('keyup', e => keys.delete(e.code));
    root.addEventListener('blur', () => { keys.clear(); if (!G.paused && ses.phase !== 'menu') G.openMenu(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !G.paused && ses.phase !== 'menu') G.openMenu(); });
    // mouse orbit (chase views)
    const orbit = { yaw: 0, pitch: 0, drag: false, lx: 0, ly: 0 };
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { orbit.drag = true; orbit.lx = e.clientX; orbit.ly = e.clientY; canvas.setPointerCapture(e.pointerId); } });
    canvas.addEventListener('pointermove', e => { if (!orbit.drag) return; orbit.yaw -= (e.clientX - orbit.lx) * 0.006; orbit.pitch = clamp(orbit.pitch + (e.clientY - orbit.ly) * 0.004, -0.5, 0.8); orbit.lx = e.clientX; orbit.ly = e.clientY; });
    canvas.addEventListener('pointerup', () => orbit.drag = false);
    // touch buttons
    const isTouch = ('ontouchstart' in root) || navigator.maxTouchPoints > 0;
    const bindBtn = (id, k) => { const b = $(id); const on = e => { e.preventDefault(); touch[k] = true; b.classList.add('dn'); }, off = e => { e.preventDefault(); touch[k] = false; b.classList.remove('dn'); }; b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off); };
    bindBtn('tL', 'l'); bindBtn('tR', 'r'); bindBtn('tG', 'g'); bindBtn('tB', 'b'); bindBtn('tK', 'lb'); bindBtn('tE', 'e'); $('tD').onclick = () => toggleDrs();
    $('tC').onclick = () => cycleCam(1); $('tM').onclick = () => G.openMenu();
    function pollGamepad() {
      const pads = navigator.getGamepads ? navigator.getGamepads() : []; let p = null; for (const q of pads) if (q && q.connected) { p = q; break; }
      if (!p) { gp.steer = gp.thr = gp.brk = 0; gp.lb = false; gp.look = 0; return; }
      const ax = p.axes[0] || 0; gp.steer = Math.abs(ax) < 0.09 ? 0 : -Math.sign(ax) * Math.pow((Math.abs(ax) - 0.09) / 0.91, 1.4);
      gp.thr = p.buttons[7] ? p.buttons[7].value : 0; gp.brk = p.buttons[6] ? p.buttons[6].value : 0; gp.lb = !!(p.buttons[4] && p.buttons[4].pressed); const rx = p.axes[2] || 0; gp.look = Math.abs(rx) > 0.3 ? -rx : 0;
      const edge = (i, fn) => { const k = 'gp' + i, v = p.buttons[i] && p.buttons[i].pressed; if (v && !pressedOnce[k]) fn(); pressedOnce[k] = v; };
      edge(3, () => cycleCam(1)); edge(1, () => resetToTrack()); edge(9, () => G.openMenu()); edge(5, () => { S.line = !S.line; G.applyLine(); });
      gp.up = !!(p.buttons[0] && p.buttons[0].pressed); gp.dn = !!(p.buttons[2] && p.buttons[2].pressed);
    }
    function readInput() {
      const left = down('left') || touch.l, right = down('right') || touch.r;
      let steer = (left ? 1 : 0) - (right ? 1 : 0); if (Math.abs(gp.steer) > Math.abs(steer)) steer = gp.steer;
      const thr = Math.max(down('throttle') || touch.g ? 1 : 0, gp.thr), brk = Math.max(down('brake') || touch.b ? 1 : 0, gp.brk);
      const up = down('shiftUp') || gp.up, dn = down('shiftDown') || gp.dn;
      const inp = { steer, thr, brk, shiftUp: false, shiftDown: false };
      if (up && !readInput.up) inp.shiftUp = true; if (dn && !readInput.dn) inp.shiftDown = true; readInput.up = up; readInput.dn = dn;
      return inp;
    }
    function lookBackActive() { return S.lookMode === 'toggle' ? lookBackToggled : (down('lookBack') || touch.lb || gp.lb); }

    // ------------------------------------------------------------------ cameras
    const CAMS = [
      { n: 'Chase', t: 'chase', d: 6.6, h: 2.3, fov: 68, look: 7 }, { n: 'Far chase', t: 'chase', d: 11.5, h: 4.0, fov: 62, look: 10 }, { n: 'Drone', t: 'drone', fov: 62 },
      { n: 'Cockpit', t: 'local', pos: [0.32, 0.71, 0], fov: 88, hide: true, near: 0.05 }, { n: 'Airbox', t: 'local', pos: [-0.55, 1.3, 0], fov: 78, near: 0.1 },
      { n: 'Nose', t: 'local', pos: [2.5, 0.36, 0], fov: 96, near: 0.05 }, { n: 'Trackside TV', t: 'tv', fov: 50 }
    ];
    const camState = { yaw: 0, lb: 0, look: 0, pos: new THREE.Vector3(), tgt: new THREE.Vector3(), tvTgt: new THREE.Vector3(), shake: 0, fov: 70, rp: 0, rr: 0 };
    S.cam = clamp(S.cam | 0, 0, CAMS.length - 1);
    function cycleCam(d) { S.cam = (S.cam + d + CAMS.length) % CAMS.length; $('camTxt').textContent = CAMS[S.cam].n; UI.toast('Camera: ' + CAMS[S.cam].n); AX.save(); }
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
    const dirOf = (y, out) => out.set(Math.cos(y), 0, -Math.sin(y));
    function updateCamera(dt, menuMode) {
      const cs = CAMS[S.cam]; const px = car.x, pz = -car.y; const spd = Math.hypot(car.u, car.v);
      if (menuMode) { // slow orbit around the car, car framed to the right of the menu
        menuAngle += dt * 0.15; const r = 8.2; camera.position.set(px + Math.cos(menuAngle) * r, 1.9 + Math.sin(menuAngle * 0.5) * 0.4, pz + Math.sin(menuAngle) * r); camera.lookAt(px, 0.55, pz);
        camera.fov = 48; camera.near = 0.2; camera.setViewOffset(W, H, -W * 0.2, 0, W, H); camera.updateProjectionMatrix(); return;
      }
      if (camera.view && camera.view.enabled) { camera.clearViewOffset(); }
      const lbT = lookBackActive() ? 1 : 0; camState.lb += (lbT - camState.lb) * (1 - Math.exp(-dt * 13));
      const e = camState.lb * camState.lb * (3 - 2 * camState.lb);
      let lookT = (down('lookLeft') ? 1 : 0) - (down('lookRight') ? 1 : 0); if (Math.abs(gp.look) > 0.3) lookT = gp.look; camState.look += (lookT * 1.25 - camState.look) * (1 - Math.exp(-dt * 10));
      if (!orbit.drag) { orbit.yaw *= Math.exp(-dt * 2.2); orbit.pitch *= Math.exp(-dt * 2.2); }
      const vh = spd > 8 ? Math.atan2(car.vy, car.vx) : car.psi;
      const targetYaw = car.psi + angDiff(vh, car.psi) * 0.35;
      camState.yaw += angDiff(targetYaw, camState.yaw) * (1 - Math.exp(-dt * 6.5));
      const rearPos = v3.set(px, 0, pz).addScaledVector(dirOf(car.psi, v1), -2.9); rearPos.y = 1.1;
      const rearTgt = new THREE.Vector3(px, 1.0, pz).addScaledVector(dirOf(car.psi, v1), -45);
      let fovBase = cs.fov || 70, near = cs.near || 0.2;
      player.driver.visible = !(cs.hide && e < 0.5); if (player.haloStrut) player.haloStrut.visible = !(cs.hide && e < 0.5);
      if (cs.t === 'chase' || cs.t === 'drone') {
        const y = camState.yaw + camState.look + orbit.yaw, d = cs.t === 'drone' ? 11 : cs.d, h = cs.t === 'drone' ? 17 : cs.h + orbit.pitch * 4;
        const back = dirOf(y, v1).multiplyScalar(-d); const pos = new THREE.Vector3(px + back.x, h, pz + back.z);
        const tgt = new THREE.Vector3(px, 0.9, pz).addScaledVector(dirOf(y, v2), cs.t === 'drone' ? 7 : cs.look); if (cs.t === 'drone') tgt.y = 0.2;
        camState.pos.copy(pos).lerp(rearPos, e); camState.tgt.copy(tgt).lerp(rearTgt, e);
        // dont let the camera dive under the road
        camState.pos.y = Math.max(camState.pos.y, 0.45);
        camera.position.copy(camState.pos); camera.lookAt(camState.tgt);
      } else if (cs.t === 'local') {
        const lp = new THREE.Vector3(cs.pos[0], cs.pos[1], cs.pos[2]).lerp(new THREE.Vector3(-2.75, 0.95, 0), e);
        let roll = player.chassis.rotation.x, pitch = player.chassis.rotation.z;
        if (cs.hide) { // halo view: low-pass the body motion so kerbs and bumps do not shake the picture
          const kf = 1 - Math.exp(-dt * 5); camState.rp += (pitch - camState.rp) * kf; camState.rr += (roll - camState.rr) * kf;
          pitch = camState.rp * 0.55; roll = camState.rr * 0.45;
          const fw = dirOf(car.psi, v1), rt = v2.set(-fw.z, 0, fw.x);
          camera.position.set(px + fw.x * lp.x + rt.x * lp.z, lp.y + player.group.position.y, pz + fw.z * lp.x + rt.z * lp.z);
        } else camera.position.copy(player.chassis.localToWorld(lp));
        camera.rotation.set(pitch * 0.8 - 0.015, car.psi - Math.PI / 2 + camState.look + e * Math.PI + orbit.yaw * 0.6, -roll * 0.7, 'YXZ');
        fovBase = lerp(fovBase, 72, e);
      } else { // trackside TV
        const cp = new THREE.Vector3(px, 0.8, pz), fwd = dirOf(car.psi, v1);
        let cur = tvCams[tvIdx]; const toCar = v2.copy(cp).sub(cur), dCur = toCar.length(), passed = toCar.dot(fwd) > 0 && dCur > 70;
        if (dCur > 320 || passed) {
          let best = -1, bd = 1e9; tvCams.forEach((c, i) => { const rel = v2.copy(c).sub(cp), d = rel.length(), ahead = rel.dot(fwd); if (ahead > 25 && d < bd && d > 25) { bd = d; best = i; } });
          if (best >= 0) { tvIdx = best; cur = tvCams[tvIdx]; }
        }
        camera.position.copy(cur); camState.tvTgt.lerp(cp, 1 - Math.exp(-dt * 8)); camera.lookAt(camState.tvTgt);
        const dist = cur.distanceTo(cp); fovBase = clamp(70 * 38 / Math.max(dist, 20), 14, 62);
      }
      // speed fov + shake
      const wantFov = fovBase + (cs.t === 'tv' ? 0 : 10 * smooth(35, 90, spd)) * (1 - e * 0.7);
      camState.fov += (wantFov - camState.fov) * (1 - Math.exp(-dt * 6));
      if (S.shake && cs.t !== 'tv' && !cs.hide) {
        const k = (0.004 + 0.006 * clamp(spd / 90, 0, 1)) * (1 + 5 * car.rough) + car.impact * 0.012; camState.shake = k;
        camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; camera.position.z += (Math.random() - 0.5) * k;
      }
      if (Math.abs(camera.fov - camState.fov) > 0.01 || camera.near !== near) { camera.fov = camState.fov; camera.near = near; camera.updateProjectionMatrix(); }
    }
    let menuAngle = 0.6;

    // ------------------------------------------------------------------ driving physics + rules
    const env = { gripMul: 1, surfF: 1, surfR: 1, dragF: 0, dragR: 0, assist: { tc: true, abs: true, stab: 0.4 }, manual: false };
    function surfaceOf(p, w, tyreG) {
      const ad = Math.abs(p.d), kw = p.d > 0 ? T.kerbL[p.i] : T.kerbR[p.i];
      if (ad <= T.halfW) return { k: 'road', mu: 1, drag: 0, rough: 0 };
      if (T.pitRoad && T.pitRoad(p.i, p.d)) return { k: 'road', mu: 1, drag: 0, rough: 0 };
      if (ad <= T.halfW + kw) return { k: 'kerb', mu: 0.93 * (1 - 0.4 * w), drag: 0.006, rough: 1 };
      if (ad <= T.halfW + T.kerbW + T.runoff) return { k: 'run', mu: 0.9 * (1 - 0.12 * w), drag: 0.02, rough: 0.12 };
      return { k: 'grass', mu: 0.34 * (1 - 0.3 * w) / Math.max(tyreG, 0.25), drag: 0.22, rough: 0.55 };
    }
    let lastSurf = 'road';
    const impacts = [];
    function wallCollide(c) {
      const cs = Math.cos(c.psi), sn = Math.sin(c.psi), lim = T.barrierOff - 1.05, P = T.pit;
      const pts = [[c.x, c.y, 0], [c.x + cs * 2.6, c.y + sn * 2.6, 2.6], [c.x - cs * 2.4, c.y - sn * 2.4, -2.4]];
      for (const [px, py, plon] of pts) {
        const p = T.nearestLocal(px, py, ses.hintC, 60), ad = Math.abs(p.d);
        let nx = 0, ny = 0, pen = 0; // wall normal (from the car into the wall) and penetration
        if (ad > lim) { const sg = p.d > 0 ? 1 : -1; nx = -p.ty * sg; ny = p.tx * sg; pen = ad - lim; }
        if (P) { // pit wall: separates the pit lane from the track along the working section
          const rel = T.relOf(p.s);
          if (rel >= P.sE1 && rel <= P.sX0) {
            const dd = p.d * P.side, lx = -p.ty * P.side, ly = p.tx * P.side; // lx,ly: away from the track, towards the garages
            if (ses.inPit) {
              if (dd < P.dW + 1.3) { nx = -lx; ny = -ly; pen = P.dW + 1.3 - dd; }
              else if (dd > P.dOut - 0.5) { nx = lx; ny = ly; pen = dd - (P.dOut - 0.5); }
            } else if (dd > P.dW - 1.3 && dd < P.dW + 1.0) { nx = lx; ny = ly; pen = dd - (P.dW - 1.3); }
          }
        }
        if (pen <= 0) continue;
        c.x -= nx * pen; c.y -= ny * pen;
        const rx = px - c.x, ry = py - c.y, vcx = c.vx - c.r * ry, vcy = c.vy + c.r * rx, vn = vcx * nx + vcy * ny;
        if (vn > 0) {
          const e = 0.22, m = AX.CAR.m, Iz = AX.CAR.Iz, rn = rx * ny - ry * nx, j = (1 + e) * vn / (1 / m + rn * rn / Iz);
          c.vx -= j / m * nx; c.vy -= j / m * ny; c.r -= rn * j / Iz * 0.8;
          const tx = -ny, ty = nx, vt = c.vx * tx + c.vy * ty; c.vx -= vt * 0.16 * tx; c.vy -= vt * 0.16 * ty;
          c.u = c.vx * cs + c.vy * sn; c.v = -c.vx * sn + c.vy * cs;
          c.impact = Math.max(c.impact, vn); impacts.push({ x: px, y: py, v: vn });
          { const nf = nx * cs + ny * sn, nl = -nx * sn + ny * cs; addDamage(plon === 0 ? 0 : plon * 1, nl, vn * (plon === 0 ? 1 : 0.4 + 0.6 * Math.abs(nf))); }
          if (vn > 4) { sound.impact(vn); }
        }
      }
    }
    function resetToTrack() {
      if (ses.phase === 'menu' || ses.phase === 'grid') return;
      if (ses.svc) crewIdle(); ses.inPit = false; ses.pitIntent = false;
      const p = T.nearestGlobal(car.x, car.y), a = T.at(p.s), spd = 0; placeCar(car, p.s, clamp(p.d, -T.halfW + 3, T.halfW - 3) * 0.3);
      ses.distP = Math.floor(ses.distP / T.L) * T.L + p.s; ses.prevS = p.s; car.u = spd;
      if (ses.mode === 'tt' && ses.lapStart != null && ses.valid) { ses.valid = false; UI.toast('Lap invalidated: reset to track', 'bad'); }
    }
    function bestRefTime(bin) { // reference time-at-distance, scaled to target
      const i = Math.min(T.N - 1, Math.floor(bin * TBN / T.ds)); return refCum[i] * refScale;
    }
    let refCum = null, refScale = 1;
    function prepRef() { refCum = new Float32Array(T.N + 1); let t = 0; for (let i = 0; i < T.N; i++) { refCum[i] = t; const j = (i + 1) % T.N; t += line.dsL[i] / ((line.v[i] + line.v[j]) / 2); } refCum[T.N] = t; }

    function onCross() { // player crossed the start/finish line going forward
      const now = ses.t;
      if (ses.mode === 'race') {
        ses.lapNo = ses.lapsDone;
        if (ses.lapsDone >= 1 && ses.lapsDone < ses.laps) UI.toast('Lap ' + (ses.lapsDone + 1) + ' / ' + ses.laps);
        if (ses.lapsDone >= ses.laps && !ses.finish) finishRace();
        return;
      }
      if (ses.mode !== 'tt') return;
      if (ses.lapStart == null) { startLap(now); UI.msg('LAP 1', 'Timing started', '', 1400); return; }
      const lapT = now - ses.lapStart; ses.secTimes[2] = lapT - (ses.secTimes[0] || 0) - (ses.secTimes[1] || 0);
      const wasValid = ses.valid; ses.last = lapT;
      const anaData = { time: lapT, valid: wasValid, secs: ses.secTimes.slice(), trace: ses.curTrace, maxV: ses.maxV, minV: ses.minV, avgV: ses.sumV / Math.max(1, ses.nV), maxG: ses.maxG };
      if (wasValid && (ses.best == null || lapT < ses.best)) {
        const pb = ses.best != null; const diff = pb ? ses.best - lapT : 0;
        ses.best = lapT; ses.bestSecs = ses.secTimes.slice(); ses.bestTB = ses.curTB; ses.bestTrace = ses.curTrace; ses.bestData = Float32Array.from(ses.rec);
        AX.saveBest(T.id, { time: lapT, secs: ses.secTimes, tb: Array.from(ses.curTB, v => +v.toFixed(3)), trace: Array.from(ses.curTrace, v => +v.toFixed(1)), data: Array.from(ses.rec, v => +v.toFixed(2)) });
        UI.msg(UI.fmt(lapT), pb ? 'NEW BEST  ' + (-diff).toFixed(3) : 'FIRST LAP', 'pb', 3500); sound.beep(880, 0.2); setTimeout(() => sound.beep(1320, 0.3), 150);
      } else if (wasValid) UI.msg(UI.fmt(lapT), ses.best != null ? UI.fmtShort(lapT - ses.best) : '', ses.best != null && lapT > ses.best ? 'warn' : 'good', 3000);
      else UI.msg(UI.fmt(lapT), 'LAP INVALID', 'warn', 3000);
      lastAna = anaData; startLap(now);
      if (S.hud.timing !== false) setTimeout(() => { if (!G.paused && lastAna) { showAnalysis(true); } }, 300);
    }
    let lastAna = null;
    function startLap(now) {
      ses.lapStart = now; ses.lapNo++; ses.valid = true; ses.secIdx = 0; ses.secStart = now; ses.secTimes = []; ses.rec = []; ses.recAcc = 0; ses.offT = 0;
      ses.curTB = new Float32Array(Math.ceil(T.L / TBN) + 2); ses.curTrace = new Float32Array(TR); ses.maxV = 0; ses.minV = 999; ses.sumV = 0; ses.nV = 0; ses.maxG = 0; ses.refJ = 0;
      const gf = Math.sqrt(Math.max(0.55, bestGripNow())); ses.refTarget = line.lapTime * 1.055 / gf; refScale = ses.refTarget / refCum[T.N];
    }
    function finishRace() {
      ses.finish = ses.t; ses.phase = 'finished'; UI.msg('CHEQUERED FLAG', '', 'good', 4000);
      const all = [{ name: ses.myName || 'YOU', me: true, dist: ses.distP, t: ses.t }].concat(aiCars.map(a => ({ name: a.name, dist: a.dist, t: a.finished })));
      setTimeout(() => {
        const rows = [{ name: ses.myName || 'YOU', t: ses.t, dist: 1e9, me: true }].concat(aiCars.map(a => ({ name: a.name, t: a.finished, dist: a.dist, me: false })));
        rows.sort((a, b) => (b.dist >= ses.laps * T.L ? 1 : 0) - (a.dist >= ses.laps * T.L ? 1 : 0) || ((a.t != null && b.t != null) ? a.t - b.t : (b.dist - a.dist)));
        const leaderT = rows[0].t;
        UI.showResults('RACE RESULT · ' + T.name.toUpperCase(), rows.map(r => ({ name: r.me ? 'YOU' : r.name, t: r.t != null && r.dist >= ses.laps * T.L - 1 ? (r === rows[0] ? UI.fmt(r.t) : '+' + (r.t - leaderT).toFixed(3)) : 'running' })), rows.findIndex(r => r.me));
      }, 2200);
    }
    let anaTimer = 0, anaTimer2 = 0;
    function toggleAnalysis() { const el = $('analysis'); if (!el.classList.contains('hide')) { clearTimeout(anaTimer); clearTimeout(anaTimer2); el.classList.add('hide'); return; } showAnalysis(false); }
    function showAnalysis(auto) {
      if (!lastAna) { if (!auto) UI.toast('Complete a lap first'); return; }
      const a = lastAna, sp = v => S.units === 'mph' ? v * 2.23694 : v * 3.6, u = S.units === 'mph' ? 'mph' : 'km/h';
      const sec = i => a.secs[i] != null ? UI.fmt(a.secs[i]).replace(/^0:/, '') : '—';
      const dl = (i) => { if (!ses.bestSecs || a.secs[i] == null) return ''; const d = a.secs[i] - ses.bestSecs[i]; return `<span class="${d > 0 ? 'neg' : 'pos'}" style="font-size:13px"> ${UI.fmtShort(d)}</span>`; };
      $('anaStats').innerHTML = `<div>LAP TIME<b>${UI.fmt(a.time)}</b></div><div>SECTOR 1<b>${sec(0)}${dl(0)}</b></div><div>SECTOR 2<b>${sec(1)}${dl(1)}</b></div><div>SECTOR 3<b>${sec(2)}${dl(2)}</b></div><div>TOP SPEED<b>${Math.round(sp(a.maxV))} ${u}</b></div><div>MIN SPEED<b>${Math.round(sp(a.minV))} ${u}</b></div><div>AVG SPEED<b>${Math.round(sp(a.avgV))} ${u}</b></div><div>PEAK LATERAL<b>${a.maxG.toFixed(1)} g</b></div>`;
      UI.drawAnalysis(a.trace, ses.bestTrace === a.trace ? null : ses.bestTrace, TR, T.L, sp, null);
      const el = $('analysis'); clearTimeout(anaTimer); clearTimeout(anaTimer2); el.classList.remove('hide'); el.classList.remove('fade');
      if (auto) { anaTimer = setTimeout(() => el.classList.add('fade'), 6500); anaTimer2 = setTimeout(() => el.classList.add('hide'), 7000); } // gone a few seconds into the next lap
    }

    // ------------------------------------------------------------------ tyres, wear, damage, DRS, pit
    const COMP_ORDER = ['soft', 'medium', 'hard', 'inter', 'wet'];
    let lastOver = 0;
    const fitted = () => ses.fitted || AX.norm(S.car.tyre);
    function drsAllowedNow() { return ses.phase === 'run' && ses.s != null && T.drsAt && T.drsAt(ses.s) >= 0 && weather.wet < 0.35 && dmg.rw < 0.5 && !ses.inPit; }
    function toggleDrs() {
      if (G.paused || ses.phase === 'menu') return;
      if (drsWant) { drsWant = false; return; }
      if (drsAllowedNow()) { drsWant = true; sound.beep(1500, 0.05, 0.08); }
      else if (weather.wet >= 0.35) UI.toast('DRS disabled in the wet', 'bad', 1100);
      else if (dmg.rw >= 0.5) UI.toast('DRS actuator damaged', 'bad', 1100);
      else UI.toast('DRS only in the green zones', '', 1000);
    }
    function nextTyre() {
      if (G.paused || ses.phase === 'menu') return;
      const i = COMP_ORDER.indexOf(AX.norm(S.car.tyre)); S.car.tyre = COMP_ORDER[(i + 1) % COMP_ORDER.length];
      const C = AX.COMPOUNDS[S.car.tyre]; UI.toast('Next tyres: ' + C.name + (S.car.tyre === fitted() ? '' : ' · pick it before the pit lane'), '', 1800); AX.save();
    }
    // ------------------------------------------------------------------ pit lane: limiter, auto-park, 3-tap service
    const sm01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    const tri = x => 1 - Math.abs((x % 2) - 1);
    const qWord = q => q >= 0.9 ? 'PERFECT' : q >= 0.7 ? 'GREAT' : q >= 0.4 ? 'OK' : 'MISSED';
    function syncCrewComps() { if (world && world.pit) world.pit.setCompounds(fitted(), AX.norm(S.car.tyre)); }
    function togglePitIntent() {
      if (G.paused || ses.phase !== 'run' || !T.pit || ses.svc) return;
      ses.pitIntent = !ses.pitIntent; syncCrewComps();
      UI.toast(ses.pitIntent ? 'BOX BOX · stopping for ' + AX.COMPOUNDS[AX.norm(S.car.tyre)].name : 'Staying out', ses.pitIntent ? 'good' : '', 1600);
      refreshPitMenu(true);
    }
    function crewIdle() {
      ses.svc = null; ses.crewP = null; $('pitgame').classList.add('hide');
      if (player) for (const k in player.wheels) player.wheels[k].pivot.visible = true;
      if (world && world.pit) { world.pit.update(0, 0); world.pit.setLight('off'); }
    }
    function enterPit() {
      ses.inPit = true; drsWant = false;
      UI.msg('PIT LANE', 'Limiter ' + Math.round(T.pit.limit * 3.6) + ' km/h' + (ses.pitIntent ? ' · you will stop at your box' : ' · driving through'), '', 1900);
      if (ses.mode === 'tt' && ses.lapStart != null && ses.valid) { ses.valid = false; UI.toast('Pit lane: this lap is not timed', 'bad', 2200); }
    }
    function leavePit() { ses.inPit = false; ses.pitIntent = false; refreshPitMenu(true); }
    function startService() {
      const wp = world && world.pit; if (!wp) { ses.pitIntent = false; return; }
      const worst = S.damage ? Math.max(dmg.fwL, dmg.fwR, dmg.rw, dmg.fl, dmg.fr, dmg.rl, dmg.rr, dmg.body * 0.6, dmg.eng * 0.6) : 0;
      ses.svc = { st: 'park', t: 0, tStat: 0, q: [0, 0, 0], m: 0, mt: 0, zc: 0.5, zh: 0.06, p: 0, tA: 0.8, tB: 1.5, rep: worst > 0.05 ? worst * 3.2 : 0, nw: AX.norm(S.car.tyre), swapped: false, pen: 0, redT: 0, gt: 0, rt: 0 };
      drsWant = false; syncCrewComps(); wp.setLight('off'); sound.beep(700, 0.08, 0.1);
      $('pitgame').classList.remove('hide'); svcGui();
    }
    function svcGo(st) { const v = ses.svc; v.st = st; v.t = 0; v.mt = 0; svcGui(); }
    function svcGui() {
      const v = ses.svc; if (!v) return; const nm = AX.COMPOUNDS[v.nw].name.toUpperCase(), bar = v.st === 'sweep1' || v.st === 'sweep2', lt = v.st === 'red' || v.st === 'green';
      $('pgTitle').textContent = 'PIT STOP · ' + nm + (v.rep > 0.3 ? ' · REPAIRS' : '');
      $('pgBar').style.visibility = bar ? 'visible' : 'hidden'; $('pgLight').className = lt ? v.st : '';
      if (bar) { $('pgZone').style.left = (v.zc - v.zh) * 100 + '%'; $('pgZone').style.width = v.zh * 200 + '%'; }
      $('pgPrompt').textContent = { park: 'Crew coming out…', sweep1: 'JACKS · hit SPACE in the green', jack: qWord(v.q[0]) + ' · jacks up…', sweep2: 'WHEELS · hit SPACE in the green', swap: qWord(v.q[1]) + (v.rep > 0.3 ? ' · wheels and repairs…' : ' · changing wheels…'), lower: 'Jacks down…', red: 'HOLD · wait for green', green: 'GO! · SPACE', out: '' }[v.st] || '';
    }
    function svcPress() {
      const v = ses.svc; if (!v) return;
      if (v.st === 'sweep1' || v.st === 'sweep2') {
        const d = Math.abs(v.m - v.zc), q = d <= v.zh ? 1 - (d / v.zh) * 0.25 : clamp(0.75 - (d - v.zh) / (v.zh * 3.2) * 0.75, 0, 0.75), i = v.st === 'sweep1' ? 0 : 1;
        v.q[i] = q; sound.beep(q > 0.7 ? 1300 : 600, 0.06, 0.12);
        if (i === 0) { v.tA = 0.45 + (1 - q) * 0.8; svcGo('jack'); } else { v.tB = 1.25 + (1 - q) * 1.0 + v.rep; svcGo('swap'); }
      } else if (v.st === 'red') { v.pen += 0.8; v.redT += 0.8; UI.toast('Jumped the light · +0.8 s', 'bad', 1400); sound.beep(300, 0.2, 0.15); }
      else if (v.st === 'green') { v.rt = v.gt; v.q[2] = clamp(1 - (v.gt - 0.12) / 0.5, 0, 1); svcRelease(); }
    }
    function svcRelease() {
      const v = ses.svc, tot = v.tStat + v.pen, score = (v.q[0] + v.q[1] + v.q[2]) / 3, label = score >= 0.88 ? 'PERFECT STOP' : score >= 0.7 ? 'GREAT STOP' : score >= 0.45 ? 'GOOD STOP' : 'SLOW STOP';
      svcGo('out'); world.pit.setLight('green'); G.fitTyres(false, true, true); { const ch = setupDirty(); applySetup(!ch); } ses.stops = (ses.stops || 0) + 1; ses.bat = Math.min(1, ses.bat + 0.12);
      UI.msg(label, 'Stationary ' + tot.toFixed(2) + ' s' + (v.rt ? ' · reaction ' + v.rt.toFixed(2) + ' s' : ''), score >= 0.7 ? 'good' : '', 3200); sound.beep(1100, 0.12, 0.16);
    }
    // runs every frame before physics: limiter, auto-park and the service state machine (edits the inputs)
    function pitLogic(dt, inp) {
      const P = T.pit; if (!P || ses.phase !== 'run' || ses.s == null) return;
      const rel = T.relOf(ses.s), dd = ses.d * P.side, u = car.u;
      if (!ses.inPit) { if (rel >= P.sE1 && rel <= P.sX0 && dd > P.dW + 0.2) enterPit(); }
      else if (!ses.svc && ((rel > P.sX0 && dd < T.halfW + 0.6) || rel > P.sX1 + 8 || rel < P.sE0 - 10)) leavePit();
      // pit limiter (from the entry line to the end-of-limit line)
      const onRamp = !ses.inPit && rel >= P.sE0 && rel < P.sE1 && dd > T.halfW + 0.3;
      if ((ses.inPit && rel <= P.sX0) || onRamp) {
        let vA = P.limit; if (!ses.inPit) { const dEnd = P.sE1 + 3 - rel; if (dEnd > 0) vA = Math.sqrt(P.limit * P.limit + 2 * 32 * dEnd); }
        if (u > vA) { inp.thr = 0; inp.brk = Math.max(inp.brk, clamp((u - vA) / 3, 0.15, 0.9)); if (!ses.limMsg || ses.t - ses.limMsg > 4) { ses.limMsg = ses.t; UI.toast('PIT LIMITER · brake before the entry line', 'bad', 1600); } }
        else inp.thr = Math.min(inp.thr, clamp((vA - u) * 0.7, 0, 1));
        ses.limiter = true;
      } else ses.limiter = false;
      if (ses.svc) { svcUpdate(dt, inp); return; }
      // auto-park in the player's box
      if (ses.pitIntent && ses.inPit && rel >= P.sE1 && rel <= P.sX0 && dd > P.dW + 0.5) {
        const dist = P.stopRel - rel;
        if (dist < -2.5) { ses.pitIntent = false; UI.toast('Missed your box · driving through', 'bad', 1800); refreshPitMenu(true); }
        else if (dist < 90) {
          const vA = dist > 0.5 ? Math.max(1.8, Math.sqrt(2 * 7.5 * (dist - 0.3))) : 0;
          if (u > vA + 0.2) { inp.thr = 0; inp.brk = Math.max(inp.brk, clamp((u - vA) / 2.5, 0.2, 1)); }
          else { inp.thr = clamp((vA - u) * 0.5, 0, 0.4); inp.brk = Math.min(inp.brk, 0.2); }
          if (dist < 0.9 && u < 0.5) startService();
        }
      }
    }
    function svcUpdate(dt, inp) {
      const v = ses.svc, wp = world.pit; v.t += dt;
      if (v.st !== 'out') { inp.thr = 0; inp.brk = 1; inp.steer = 0; v.tStat += dt; }
      let p = v.p;
      switch (v.st) {
        case 'park': { const sp = wp.spot, f = 1 - Math.exp(-dt * 9); car.x += (sp.x - car.x) * f; car.y += (sp.y - car.y) * f; let da = sp.psi - car.psi; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; car.psi += da * f; p = 0.10 * sm01(v.t / 0.5); if (v.t > 0.5) { v.zc = 0.62; v.zh = 0.075; svcGo('sweep1'); } break; }
        case 'sweep1': case 'sweep2': p = v.st === 'sweep1' ? 0.10 : 0.335; v.mt += dt; v.m = tri(v.mt * 0.9); $('pgMark').style.left = v.m * 100 + '%'; if (v.mt > 4.6) svcPress(); break;
        case 'jack': p = 0.10 + 0.235 * clamp(v.t / v.tA, 0, 1); if (v.t >= v.tA) { v.zc = 0.5; v.zh = 0.06; svcGo('sweep2'); } break;
        case 'swap': p = 0.335 + 0.525 * clamp(v.t / v.tB, 0, 1); if (p >= 0.62 && !v.swapped) { v.swapped = true; player.setTyre(v.nw); } if (v.t >= v.tB) svcGo('lower'); break;
        case 'lower': p = 0.86 + 0.08 * clamp(v.t / 0.4, 0, 1); if (v.t >= 0.4) { v.redT = 0.5 + Math.random() * 0.8; wp.setLight('red'); svcGo('red'); } break;
        case 'red': p = 0.94; v.redT -= dt; if (v.redT <= 0) { v.gt = 0; wp.setLight('green'); sound.beep(1000, 0.1, 0.12); svcGo('green'); } break;
        case 'green': p = 0.94; v.gt += dt; if (v.gt > 3) { v.q[2] = 0; v.rt = 0; svcRelease(); } break;
        case 'out': p = 0.94 + 0.06 * clamp(v.t / 0.55, 0, 1); if (v.t > 0.55) { crewIdle(); ses.pitIntent = false; refreshPitMenu(true); return; } break;
      }
      v.p = p;
    }
    function pitPost() { // after physics: keep the car perfectly still while the crew works
      const v = ses.svc; if (!v || v.st === 'out') return;
      car.u = car.v = car.r = car.vx = car.vy = 0;
    }
    function crewPresent(dt) {
      const wp = world && world.pit, v = ses.svc; if (!wp || !v) return;
      wp.update(v.p, ses.t); ses.crewP = v.p;
      const hid = wp.wheelHidden; ['fl', 'fr', 'rl', 'rr'].forEach((k, i) => { player.wheels[k].pivot.visible = !hid[i]; });
      player.group.position.y += wp.lift * 0.16;
    }
    // tyre menu (bottom right): compound chips and a BOX button
    function buildPitMenu() {
      const box = $('pmChips'); box.innerHTML = '';
      COMP_ORDER.forEach(k => {
        const C = AX.COMPOUNDS[k], b = document.createElement('button'); b.className = 'chip'; b.dataset.k = k; b.innerHTML = '<i style="background:' + C.col + '"></i>' + C.letter; b.title = C.name;
        b.onclick = () => { if (ses.svc) return; S.car.tyre = k; syncCrewComps(); AX.save(); UI.toast('Next tyres: ' + C.name, '', 1200); refreshPitMenu(true); }; box.appendChild(b);
      });
      const wb = $('pmWings'); wb.innerHTML = '';
      Object.keys(AX.PRESETS).forEach(k => { const P = AX.PRESETS[k], b = document.createElement('button'); b.className = 'chip wing'; b.dataset.k = k; b.textContent = P.name === 'MAX DF' ? 'MAX' : P.name.slice(0, 3); b.title = P.name + ' · ' + P.sub; b.onclick = () => { if (ses.svc) return; G.applyPreset(k); UI.toast('Next wings: ' + P.name + ' (fitted at your stop)', '', 1500); refreshPitMenu(true); }; wb.appendChild(b); });
      $('pmBox').onclick = togglePitIntent; $('pitgame').onclick = () => svcPress();
      if (isTouch) $('pitmenu').style.bottom = '300px';
    }
    function refreshPitMenu(force) {
      const P = T && T.pit, el = $('pitmenu'); if (!P || ses.phase !== 'run' || ses.s == null || G.paused) { el.classList.add('hide'); return; }
      const rel = T.relOf(ses.s); let dEntry = P.sE0 - rel; if (dEntry < 0) dEntry += T.L;
      const show = ses.inPit || ses.pitIntent || dEntry < 1600 || !!ses.svc;
      el.classList.toggle('hide', !show); if (!show) return;
      const sel = AX.norm(S.car.tyre), cur = fitted(), key = sel + cur + S.setup.preset + (ses.setupA ? ses.setupA.preset : '') + (ses.pitIntent ? 1 : 0) + (ses.svc ? 1 : 0) + (ses.inPit ? 1 : 0) + Math.round(dEntry / 20);
      if (!force && key === refreshPitMenu.key) return; refreshPitMenu.key = key;
      el.querySelectorAll('#pmChips .chip').forEach(c => { c.classList.toggle('sel', c.dataset.k === sel); c.classList.toggle('cur', c.dataset.k === cur); });
      el.querySelectorAll('#pmWings .chip').forEach(c => { c.classList.toggle('sel', c.dataset.k === S.setup.preset); c.classList.toggle('cur', !!ses.setupA && c.dataset.k === ses.setupA.preset); });
      $('pmDist').textContent = ses.svc ? 'IN SERVICE' : ses.inPit ? 'PIT LANE' : 'ENTRY ' + (dEntry < 1000 ? Math.round(dEntry / 10) * 10 + ' m' : (dEntry / 1000).toFixed(1) + ' km');
      const b = $('pmBox'); b.textContent = ses.pitIntent ? 'BOXING · CANCEL' : 'BOX THIS LAP'; b.classList.toggle('on', !!ses.pitIntent); b.disabled = !!ses.svc;
    }
    function syncDamage() {
      dmgEnv.front = (dmg.fwL + dmg.fwR) / 2; dmgEnv.rear = dmg.rw; dmgEnv.aero = clamp((dmg.fwL + dmg.fwR) * 0.3 + dmg.rw * 0.5 + dmg.body * 0.12, 0, 1);
      dmgEnv.fl = dmg.fl; dmgEnv.fr = dmg.fr; dmgEnv.rl = dmg.rl; dmgEnv.rr = dmg.rr; dmgEnv.engine = dmg.eng; car.engine = 1 - 0.6 * dmg.eng;
      player.setDamage(dmg);
    }
    // lon: + front / - rear of the car; lat: + left / - right; vn: impact speed (m/s)
    function addDamage(lon, lat, vn) {
      if (!S.damage || vn < 3) return;
      const a = clamp((vn - 3) / 20, 0, 1) * 0.85 + 0.06;
      if (lon > 1.2) {
        dmg.fwL += a * (lat >= -0.4 ? 1.15 : 0.4); dmg.fwR += a * (lat <= 0.4 ? 1.15 : 0.4); dmg.body += a * 0.18; if (vn > 14) dmg.eng += a * 0.15;
        if (vn > 18) { dmg.fl += a * 0.3 * (lat >= 0 ? 1 : 0.4); dmg.fr += a * 0.3 * (lat <= 0 ? 1 : 0.4); }
      } else if (lon < -1.2) {
        dmg.rw += a * 1.1; dmg.body += a * 0.18; dmg.rwSide = lat > 0 ? -1 : 1; dmg.eng += a * (vn > 10 ? 0.3 : 0.08);
        if (vn > 18) { dmg.rl += a * 0.3; dmg.rr += a * 0.3; }
      } else {
        const L = lat >= 0; dmg.body += a * 0.3;
        if (L) { dmg.fl += a * 0.7; dmg.rl += a * 0.55; } else { dmg.fr += a * 0.7; dmg.rr += a * 0.55; }
        if (vn > 12) dmg.eng += a * 0.1;
      }
      for (const k in dmg) if (k !== 'rwSide') dmg[k] = clamp(dmg[k], 0, 1);
      syncDamage();
    }

    function physicsFrame(dt, inp) {
      const c = car, cs = Math.cos(c.psi), sn = Math.sin(c.psi);
      const pc = T.nearestLocal(c.x, c.y, ses.hintC, 50); ses.hintC = pc.i;
      const pf = T.nearestLocal(c.x + cs * 2, c.y + sn * 2, ses.hintC, 50), pr = T.nearestLocal(c.x - cs * 1.6, c.y - sn * 1.6, ses.hintC, 50);
      const w = weather.wet, comp = fitted(), tyreG = AX.tyreGrip(comp, w) * (AX.isSlick(comp) && w > 0.7 && c.u > 70 ? 0.88 : 1);
      const wF = S.wear ? AX.wearFactor(c.wearF) : 1, wR = S.wear ? AX.wearFactor(c.wearR) : 1;
      if (!car.tT) car.tT = [80, 80, 80, 80];
      const tgF = (AX.tempGrip(car.tT[0], comp) + AX.tempGrip(car.tT[1], comp)) * 0.5, tgR = (AX.tempGrip(car.tT[2], comp) + AX.tempGrip(car.tT[3], comp)) * 0.5;
      const coldF = Math.max(AX.tempState(car.tT[0], comp).cold, AX.tempState(car.tT[1], comp).cold), coldR = Math.max(AX.tempState(car.tT[2], comp).cold, AX.tempState(car.tT[3], comp).cold);
      const skipF = coldF > 0.15 ? (Math.sin(ses.t * 13.1) * 0.5 + 0.5) * coldF * 0.07 : 0, skipR = coldR > 0.15 ? (Math.sin(ses.t * 11.3 + 1.7) * 0.5 + 0.5) * coldR * 0.07 : 0;
      env.gripF = tyreG * wF * (tgF - skipF); env.gripR = tyreG * wR * (tgR - skipR); env.gripMul = (env.gripF + env.gripR) * 0.5; env.dmg = S.damage ? dmgEnv : null;
      // DRS: driver-armed, only in a zone, dry, never under braking
      if (S.drsMode === 'hold') drsWant = !!(down('drs') || touch.d);
      if (drsWant && (!drsAllowedNow() || inp.brk > 0.1)) drsWant = false;
      c.drs += ((drsWant ? 1 : 0) - c.drs) * Math.min(1, dt / 0.16);
      // battery (ERS): hold the boost key to deploy; it drains while deployed and recharges under braking and lift-off
      const deploy = !!((down('ers') || touch.e) && ses.bat > 0.003 && ses.phase === 'run' && inp.thr > 0.3 && !ses.inPit);
      env.ers = deploy ? 1 : 0; ses.deploy = deploy;
      const sf = surfaceOf(pf, w, tyreG), sr = surfaceOf(pr, w, tyreG), sc = surfaceOf(pc, w, tyreG);
      env.surfF = sf.mu; env.surfR = sr.mu; env.dragF = sf.drag; env.dragR = sr.drag; env.manual = S.manual;
      const as = env.assist; as.tc = S.assist !== 'pro'; as.abs = S.assist !== 'pro'; as.stab = S.assist === 'full' ? 1 : S.assist === 'standard' ? 0.35 : 0;
      lastSurf = sc.k; c.rough += (Math.max(sf.rough, sr.rough, sc.rough) - c.rough) * Math.min(1, dt * 12);
      c.impact *= Math.exp(-dt * 5);
      const steps = Math.max(1, Math.ceil(dt * 240)), h = dt / steps;
      for (let i = 0; i < steps; i++) AX.stepCar(c, inp, env, h);
      AX.stepTemps(car.tT, c, dt, weather.trackT, weather.wet);
      { const vv = Math.hypot(c.u, c.v);
        if (deploy) ses.bat -= dt * 0.036;
        else if (inp.brk > 0.2 && vv > 15) ses.bat += dt * 0.075 * inp.brk * clamp(vv / 60, 0.3, 1.2);
        else if (inp.thr < 0.05 && inp.brk < 0.05 && vv > 30) ses.bat += dt * 0.012;
        ses.bat = clamp(ses.bat, 0, 1); }
      if (S.wear && ses.phase === 'run') {
        const C = AX.COMPOUNDS[AX.norm(comp)], hotK = Math.max(AX.tempState(car.tT[0], comp).hot, AX.tempState(car.tT[2], comp).hot), k = dt * 2 * AX.wearRate(comp, w) / C.life * (sc.k === 'grass' ? 1.6 : 1) * (1 + 0.7 * hotK);
        c.wearF = Math.min(1, c.wearF + k * (0.08 + 0.9 * c.loadF)); c.wearR = Math.min(1, c.wearR + k * (0.08 + 0.9 * c.loadR));
        if (!ses.wearWarn && Math.max(c.wearF, c.wearR) > 0.8) { ses.wearWarn = 1; UI.toast('Tyres worn out · stop and pit', 'bad', 2200); }
      }
      if (S.damage && c.over > lastOver) { dmg.eng = Math.min(1, dmg.eng + (c.over - lastOver) * 0.012); lastOver = c.over; dmgDirty = true; } else lastOver = c.over;
      if (dmgDirty) { dmgDirty = false; syncDamage(); }
      wallCollide(c);
      // progress
      const pn = T.nearestLocal(c.x, c.y, pc.i, 40); ses.hintC = pn.i;
      let d = pn.s - ses.prevS; if (d < -T.L / 2) d += T.L; else if (d > T.L / 2) d -= T.L; ses.distP += d; ses.prevS = pn.s;
      const done = Math.floor(ses.distP / T.L);
      if (done > ses.lapsDone) { ses.lapsDone = done; if (ses.t - ses.lastCross > 3) { ses.lastCross = ses.t; onCross(); } } else if (done < ses.lapsDone) { ses.lapsDone = done; }
      ses.s = pn.s; ses.d = pn.d;
      const spd = Math.hypot(c.u, c.v);
      // wrong way
      const along = c.vx * pn.tx + c.vy * pn.ty; if (along < -6) { ses.wrongT += dt; if (ses.wrongT > 2) { UI.msg('WRONG WAY', '', 'warn', 900); ses.wrongT = 1.6; } } else ses.wrongT = 0;
      // track limits (time trial)
      const ad = Math.abs(pn.d), kw = pn.d > 0 ? T.kerbL[pn.i] : T.kerbR[pn.i];
      if (ad > T.halfW + kw + 0.9 && spd > 8 && !(T.pitRoad && T.pitRoad(pn.i, pn.d))) { ses.offT += dt; if (ses.offT > 0.35 && ses.mode === 'tt' && ses.lapStart != null && ses.valid) { ses.valid = false; UI.toast('TRACK LIMITS · lap invalidated', 'bad'); sound.beep(300, 0.25, 0.2); } } else ses.offT = Math.max(0, ses.offT - dt);
      if (ses.lapStart != null && ses.mode === 'tt') {
        const bin = Math.floor(pn.s / TBN); if (!ses.curTB[bin] && ses.t > ses.lapStart + 1) ses.curTB[bin] = ses.t - ses.lapStart;
        const tb = Math.min(TR - 1, Math.floor(pn.s / T.L * TR)); ses.curTrace[tb] = spd;
        ses.maxV = Math.max(ses.maxV, spd); ses.minV = Math.min(ses.minV, spd); ses.sumV += spd; ses.nV++; ses.maxG = Math.max(ses.maxG, Math.abs(c.ays) / 9.81);
        const si = Math.min(2, Math.floor(pn.s / (T.L / 3))); if (si > ses.secIdx && si - ses.secIdx === 1) { ses.secTimes[ses.secIdx] = ses.t - ses.secStart; ses.secStart = ses.t; ses.secIdx = si; sectorFlash(si - 1); }
        ses.recAcc += dt; while (ses.recAcc >= 0.05) { ses.recAcc -= 0.05; ses.rec.push(c.x, c.y, c.psi); }
      }
    }
    function sectorFlash(i) {
      const t = ses.secTimes[i]; let cls = 'done';
      if (ses.bestSecs && ses.bestSecs[i] != null) cls = t < ses.bestSecs[i] ? 'pb' : 'slow';
      const el = $('hSec').children[i]; if (el) el.className = cls;
    }

    // ------------------------------------------------------------------ AI + ghosts
    function updateAI(dt) {
      if (!aiCars.length) return;
      const gf = Math.sqrt(Math.max(0.55, bestGripNow())), N = T.N, playerOff = ses.d || 0;
      for (const a of aiCars) {
        const i = ((Math.floor(a.j) % N) + N) % N;
        if (ses.phase === 'run' || ses.phase === 'finished') {
          if (ses.t > a.react) {
            const fj = a.j - Math.floor(a.j), i2v = (i + 1) % N, sk = a.smooth == null ? 0.6 : a.smooth, wetK = 1 - (1 - (a.wetSk || 75) / 100) * 0.09 * smooth(0.1, 0.7, weather.wet), vRaw = lerp(line.v[i], line.v[i2v], fj) * a.pace * gf * wetK * (1 + (1 - sk) * 0.016 * Math.sin(ses.t * 0.9 + a.ph)), acc = 12.5 * (1 - Math.pow(a.v / 98, 1.5)) + 1.2;
            if (a.vt == null) a.vt = vRaw; a.vt += (vRaw - a.vt) * Math.min(1, dt * 9); const vt = a.vt; // smoothed target: no step changes between 2.5 m samples
            a.v = a.v < vt ? Math.min(vt, a.v + acc * dt) : Math.max(vt, a.v - 34 * dt);
            if (a.dist >= ses.laps * T.L) { a.v *= Math.exp(-dt * 0.3); if (!a.finished) a.finished = ses.t; }
            a.j += a.v * dt / line.dsL[i]; a.dist = a.j * T.ds;
          }
        }
        // lane choice: step aside for cars closing from behind, steer around cars ahead
        const lo = -T.halfW + 2.4 - line.off[i], hi = T.halfW - 2.4 - line.off[i];
        let want = clamp(a.lane, lo, hi);
        const others = [{ dist: ses.distP, lat: playerOff - line.off[i] }];
        for (const o of aiCars) if (o !== a) others.push({ dist: o.dist, lat: o.lat });
        for (const o of others) {
          const gap = a.dist - o.dist; // >0: o is behind us
          if (Math.abs(o.lat - a.lat) < 3.0 && ((gap > 0 && gap < 22) || (gap < 0 && gap > -20))) {
            const away = a.lat >= o.lat ? 1 : -1; want = clamp(o.lat + away * 3.4, lo, hi);
            if (Math.abs(want - o.lat) < 2.4) want = clamp(o.lat - away * 3.4, lo, hi);
          }
        }
        { const sk2 = a.smooth == null ? 0.6 : a.smooth; want += (1 - sk2) * 0.55 * Math.sin(ses.t * (0.8 + 0.5 * (1 - sk2)) + a.ph2) * clamp(a.v / 40, 0, 1); }
        a.lat += (want - a.lat) * Math.min(1, dt * 1.7);
        const i2 = (i + 1) % N, f = a.j - Math.floor(a.j);
        const lx = lerp(line.x[i], line.x[i2], f), ly = lerp(line.y[i], line.y[i2], f), tx = lerp(line.tx[i], line.tx[i2], f), ty = lerp(line.ty[i], line.ty[i2], f);
        const nl = Math.hypot(tx, ty) || 1, nx = -ty / nl, ny = tx / nl, st = a.st;
        st.x = lx + nx * a.lat; st.y = ly + ny * a.lat; st.u = a.v;
        const psiT = Math.atan2(ty, tx); if (a.psiS == null) a.psiS = psiT; a.psiS += angDiff(psiT, a.psiS) * Math.min(1, dt * 22); st.psi = a.psiS;
        const k = lerp(line.k[i], line.k[i2], f), steerT = clamp(Math.atan(3.6 * k) * 1.1, -0.35, 0.35) + clamp((want - a.lat) * 0.02, -0.04, 0.04);
        st.steer += (steerT - st.steer) * Math.min(1, dt * 12); st.ays += (a.v * a.v * k - st.ays) * Math.min(1, dt * 10);
        const actT = lerp(line.act[i], line.act[i2], f);
        st.axs += ((actT < 0 ? -22 : actT > 0 ? 8 : 0) - st.axs) * Math.min(1, dt * 4);
        st.brk += ((actT < 0 ? 1 : 0) - st.brk) * Math.min(1, dt * 14); st.wF += a.v / 0.33 * dt; st.wR += a.v / 0.36 * dt;
        const sA = ((a.dist % T.L) + T.L) % T.L, dz = (T.drsAt && T.drsAt(sA) >= 0 && weather.wet < 0.3 && line.act[i] >= 0 && a.v > 30) ? 1 : 0;
        a.drsv = (a.drsv || 0) + (dz - (a.drsv || 0)) * Math.min(1, dt * 6); st.drs = a.drsv;
        a.car.pose(st, { rainOn: weather.wet > 0.25 });
      }
    }
    function updateGhost(dt) {
      const gcar = ghostCar; let show = false;
      if (ses.mode === 'tt' && ses.lapStart != null && S.ghost !== 'off') {
        const tl = ses.t - ses.lapStart;
        if (S.ghost === 'best' && ses.bestData && ses.bestData.length > 6) {
          const f = tl / 0.05, i = Math.floor(f), n = ses.bestData.length / 3;
          if (i + 1 < n) {
            const a = f - i, d = ses.bestData, st = ghostSt; st.x = lerp(d[i * 3], d[i * 3 + 3], a); st.y = lerp(d[i * 3 + 1], d[i * 3 + 4], a); st.psi = d[i * 3 + 2] + angDiff(d[i * 3 + 5], d[i * 3 + 2]) * a;
            const sp = Math.hypot(d[i * 3 + 3] - d[i * 3], d[i * 3 + 4] - d[i * 3 + 1]) / 0.05; st.u = sp; st.wF += sp / 0.33 * dt; st.wR += sp / 0.36 * dt; show = true; ghostSt.ays = 0; ghostSt.axs = 0;
          }
        } else if (S.ghost === 'ref') {
          const N = T.N, i = ((Math.floor(ses.refJ) % N) + N) % N, i2 = (i + 1) % N, f = ses.refJ - Math.floor(ses.refJ), st = ghostSt;
          const v = line.v[i] / (ses.refTarget ? (ses.refTarget / line.lapTime) : 1.06); ses.refJ += v * dt / line.dsL[i];
          st.x = lerp(line.x[i], line.x[i2], f); st.y = lerp(line.y[i], line.y[i2], f); st.psi = Math.atan2(lerp(line.ty[i], line.ty[i2], f), lerp(line.tx[i], line.tx[i2], f)); st.u = v; st.wF += v / 0.33 * dt; st.wR += v / 0.36 * dt;
          st.steer = clamp(Math.atan(3.6 * line.k[i]), -0.35, 0.35); st.ays = v * v * line.k[i]; st.brk = line.act[i] < 0 ? 1 : 0; show = true;
        }
      }
      gcar.group.visible = show; if (show) gcar.pose(ghostSt, {});
    }
    const ghostSt = { x: 0, y: 0, psi: 0, u: 0, v: 0, r: 0, steer: 0, wF: 0, wR: 0, brk: 0, axs: 0, ays: 0 };

    // ------------------------------------------------------------------ effects
    const wheelW = new THREE.Vector3();
    function emitEffects(dt) {
      if (!parts) return;
      const spd = Math.hypot(car.u, car.v), cs = Math.cos(car.psi), sn = Math.sin(car.psi), w = weather.wet;
      for (const side of [-1, 1]) {
        // sim lateral: left = (-sn, cs); wheel on the right (side=+1 in model Z) => -left
        const lx = -1.6, lat = -side * 0.86, px = car.x + cs * lx - sn * lat, py = car.y + sn * lx + cs * lat;
        if (w > 0.12 && spd > 14) { // water spray rooster tails
          const n = w * spd / 25 * dt * 60 * 0.9; let k = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
          while (k-- > 0) parts.emit(px + (Math.random() - 0.5) * 0.3, 0.18, -py + (Math.random() - 0.5) * 0.3, car.vx * 0.55 - cs * spd * 0.12 + (Math.random() - 0.5) * 2, 1.2 + Math.random() * 3.5 + spd * 0.025, -car.vy * 0.55 + sn * spd * 0.12 + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 0.4, 2.4 + Math.random() * 1.6, 0.8 + Math.random() * 0.7, 0.13 + 0.12 * w, 0.82, 0.86, 0.92);
        }
        const slipping = car.lockF || car.spinR || (Math.abs(car.slipR) > 0.19 && spd > 12);
        if (slipping && lastSurf !== 'grass') { if (Math.random() < dt * 40) parts.emit(px, 0.1, -py, car.vx * 0.3, 0.6, -car.vy * 0.3, 0.35, 2.2, 0.9, 0.3, 0.72, 0.72, 0.74); }
        if (lastSurf === 'grass' && spd > 10 && Math.random() < dt * 50) parts.emit(px, 0.15, -py, car.vx * 0.4 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2, -car.vy * 0.4 + (Math.random() - 0.5) * 3, 0.4, 2, 1.0, 0.35, 0.45, 0.4, 0.28);
      }
      while (impacts.length) { const im = impacts.pop(); for (let i = 0; i < 18; i++) parts.emit(im.x, 0.5 + Math.random() * 0.5, -im.y, (Math.random() - 0.5) * 12, 2 + Math.random() * 5, (Math.random() - 0.5) * 12, 0.12, 0.1, 0.5 + Math.random() * 0.4, 1, 1, 0.65, 0.2); for (let i = 0; i < 6; i++) parts.emit(im.x, 0.4, -im.y, (Math.random() - 0.5) * 4, 1 + Math.random() * 2, (Math.random() - 0.5) * 4, 0.6, 3, 1.3, 0.4, 0.6, 0.6, 0.62); }
    }
    // lens droplets
    const drops = [];
    function updateDrops(dt) {
      const cs = CAMS[S.cam]; const onboard = cs.t === 'local'; const rainK = weather.rain;
      dctx.clearRect(0, 0, W, H);
      if (!onboard || rainK < 0.04 || G.paused) { if (!onboard) drops.length = 0; return; }
      const spd = Math.hypot(car.u, car.v);
      const rate = rainK * 26 * dt; let n = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
      while (n-- > 0 && drops.length < 120) drops.push({ x: Math.random() * W, y: Math.random() * H, r: 2 + Math.random() * 5.5, vx: 0, vy: 0, life: 2.5 + Math.random() * 4 });
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i]; d.life -= dt; if (d.life <= 0) { drops.splice(i, 1); continue; }
        const push = smooth(12, 60, spd) * 260 * (d.r / 6);
        d.vy += ((-push) * 0.4 + (d.r > 4.5 ? 60 : 0) - d.vy) * Math.min(1, dt * 3); d.vx += ((H / 2 - d.y) * 0.0 + (d.x - W / 2) * 0.0008 * push - d.vx) * Math.min(1, dt * 3);
        d.x += d.vx * dt; d.y += d.vy * dt; if (d.y < -20 || d.y > H + 20) { drops.splice(i, 1); continue; }
        const a = Math.min(1, d.life) * 0.9;
        const gr = dctx.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.1, d.x, d.y, d.r);
        gr.addColorStop(0, `rgba(255,255,255,${0.5 * a})`); gr.addColorStop(0.55, `rgba(190,210,235,${0.10 * a})`); gr.addColorStop(1, `rgba(240,248,255,${0.38 * a})`);
        dctx.fillStyle = gr; dctx.beginPath(); dctx.ellipse(d.x, d.y, d.r, d.r * 1.25, 0, 0, TAU); dctx.fill();
      }
    }

    // ------------------------------------------------------------------ HUD
    const cache = {}; const setT = (id, t) => { if (cache[id] !== t) { cache[id] = t; $(id).textContent = t; } };
    const RPM_K = 19000 / 13000; // display and engine-sound scale: the 2006-style V8 revs to 19 000
    const ledEls = []; { const L = $('leds'); const cls = ['g', 'g', 'g', 'g', 'g', 'r', 'r', 'r', 'r', 'r', 'b', 'b', 'b', 'b', 'b']; cls.forEach(c => { const i = document.createElement('i'); i.className = c; L.appendChild(i); ledEls.push(i); }); }
    const miniCtx = $('mini').getContext('2d');
    function updateHud(dt) {
      const spd = Math.hypot(car.u, car.v), cvt = S.units === 'mph' ? 2.23694 : 3.6;
      setT('gSpeed', String(Math.round(spd * cvt))); setT('gUnit', S.units === 'mph' ? 'MPH' : 'KM/H');
      setT('gGear', (car.u < 0.8 && car.thr < 0.05) ? 'N' : String(car.gear)); setT('gRpm', Math.round(car.rpm * RPM_K / 100) * 100 + ' RPM' + (S.manual ? ' · MANUAL' : ''));
      const rp = car.rpm; ledEls.forEach((el, i) => el.classList.toggle('on', rp > 9800 + i * 230 && (rp < 12900 || Math.sin(performance.now() / 55) > 0))); // LEDs use the physics rpm (the 2006-style V8 display is scaled to 19 000)
      $('pThr').style.width = (car.thr * 100).toFixed(0) + '%'; $('pBrk').style.width = (car.brk * 100).toFixed(0) + '%';
      const fc = fitted(), FC = AX.COMPOUNDS[AX.norm(fc)], NC = AX.COMPOUNDS[AX.norm(S.car.tyre)], nxt = AX.norm(S.car.tyre) !== AX.norm(fc);
      setT('bTyre', FC.name); $('bTyre').style.color = FC.col; setT('tyreName', FC.name + (nxt ? '  → ' + NC.letter : '')); $('tyreDot').style.background = FC.col;
      const wbar = (id, v) => { const el = $(id), p = S.wear ? Math.round((1 - v) * 100) : 100; el.style.width = p + '%'; el.style.background = p > 50 ? '#38e08a' : p > 22 ? '#f6c51b' : '#ff4d5e'; };
      wbar('wearF', car.wearF); wbar('wearR', car.wearR);
      const dcol = v => v < 0.12 ? '#38e08a' : v < 0.4 ? '#f6c51b' : v < 0.75 ? '#ff8a2c' : '#ff4d5e', ds = $('dmgSvg');
      ds.parentNode.style.display = S.damage ? '' : 'none';
      if (S.damage) {
        const dv = { dFW: Math.max(dmg.fwL, dmg.fwR), dNose: dmg.body * 0.8, dFL: dmg.fl, dFR: dmg.fr, dBody: dmg.body, dEng: dmg.eng, dRL: dmg.rl, dRR: dmg.rr, dRW: dmg.rw };
        for (const k in dv) { const col = dcol(dv[k]); if (cache['d' + k] !== col) { cache['d' + k] = col; $(k).style.fill = col; } }
        const tot = clamp(Math.max(dmg.fwL, dmg.fwR) * 0.2 + dmg.rw * 0.2 + dmg.fl * 0.1 + dmg.fr * 0.1 + dmg.rl * 0.1 + dmg.rr * 0.1 + dmg.body * 0.1 + dmg.eng * 0.1, 0, 1);
        setT('dmgPct', Math.round(tot * 100) + '%');
      }
      if (car.tT) { const ids = ['tFL', 'tFR', 'tRL', 'tRR']; for (let i = 0; i < 4; i++) { const t = car.tT[i], st = AX.tempState(t, fitted()), c = st.cold > 0.12 ? 'hsl(205,90%,' + Math.round(72 - st.cold * 14) + '%)' : st.hot > 0.12 ? 'hsl(' + Math.round(30 - st.hot * 30) + ',95%,60%)' : '#38e08a', txt = Math.round(t) + '°'; if (cache['tt' + i] !== txt) { cache['tt' + i] = txt; $(ids[i]).textContent = txt; } if (cache['tc' + i] !== c) { cache['tc' + i] = c; $(ids[i]).style.color = c; } } }
      if (S.hud.weather && (radarN++ % 6 === 0)) drawRadar();
      { const bb = $('batbox'), pc = Math.round(ses.bat * 100); if (cache.bat !== pc) { cache.bat = pc; $('batFill').style.width = pc + '%'; setT('batPct', pc + '%'); } bb.classList.toggle('on', !!ses.deploy); }
      { const lb = $('limbadge'); lb.classList.toggle('hide', !ses.limiter); if (ses.limiter) setT('limV', Math.round(T.pit.limit * 3.6)); }
      refreshPitMenu(false);
      const dzone = ses.s != null && T.drsAt && T.drsAt(ses.s) >= 0, dok = drsAllowedNow(), dbox = $('drsbox');
      dbox.classList.toggle('open', car.drs > 0.5); dbox.classList.toggle('avail', dok && car.drs <= 0.5); dbox.classList.toggle('off2', !dzone && car.drs <= 0.5);
      $('bDRS').className = car.drs > 0.5 ? 'on' : dok ? 'warn' : ''; $('tD').classList.toggle('hide', false);
      if (world.setDrsState) world.setDrsState(dzone, car.drs > 0.5);
      $('bTC').className = S.assist === 'pro' ? '' : (car.tcOn ? 'warn' : 'on'); $('bABS').className = S.assist === 'pro' ? '' : (car.absOn ? 'warn' : 'on'); $('bLine').className = S.line ? 'on' : '';
      // timing
      const live = ses.mode === 'tt' ? (ses.lapStart != null ? ses.t - ses.lapStart : null) : ses.mode === 'race' ? (ses.phase === 'grid' ? 0 : (ses.finish != null ? ses.finish : ses.t)) : null;
      setT('hLapLbl', ses.mode === 'tt' ? (ses.lapStart == null ? 'OUT LAP' : 'LAP ' + ses.lapNo + (ses.valid ? '' : ' · INVALID')) : ses.mode === 'race' ? 'LAP ' + Math.min(Math.max(ses.lapsDone, 0) + 1, ses.laps) + ' / ' + ses.laps : 'FREE DRIVE');
      setT('hTime', live == null ? (ses.mode === 'free' ? '—' : '0:00.000') : UI.fmt(live));
      setT('hBest', UI.fmt(ses.best)); setT('hLast', UI.fmt(ses.last)); setT('hTarget', ses.mode === 'tt' ? UI.fmt(ses.refTarget || line.lapTime * 1.055 / Math.sqrt(Math.max(0.55, bestGripNow()))) : '—');
      const dEl = $('hDelta');
      if (ses.mode === 'tt' && ses.lapStart != null && ses.s != null) {
        const bin = ses.s / TBN, i0 = Math.floor(bin), tl = ses.t - ses.lapStart; let ref = null;
        if (ses.bestTB && ses.bestTB[i0] > 0) ref = ses.bestTB[i0]; else if (refCum) ref = bestRefTime(bin);
        if (ref != null && tl > 1) { const dd = tl - ref; setT('hDelta', UI.fmtShort(dd)); dEl.className = dd > 0 ? 'neg' : 'pos'; } else setT('hDelta', '');
      } else setT('hDelta', '');
      if (ses.mode === 'tt' && ses.lapStart != null) { [...$('hSec').children].forEach((el, i) => { if (i > ses.secIdx) el.className = ''; else if (i === ses.secIdx) el.className = 'cur'; }); } else [...$('hSec').children].forEach(el => el.className = '');
      // weather box
      setT('wxState', weather.stateName); setT('wxTrack', weather.wetLabel);
      const hh = Math.floor(hour) % 24, mm = Math.floor((hour % 1) * 60); setT('wxClock', String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'));
      setT('wxSurf', Math.round(weather.trackT) + ' °C');
      setT('wxTemp', Math.round(4 + 18 * sky.dayB * (1 - 0.35 * weather.cover) - 2 * weather.storm) + ' °C');
      // mini-map
      miniCtx.clearRect(0, 0, 380, 300); miniCtx.drawImage(miniCv, 0, 0);
      const dot = (x, y, r, c) => { miniCtx.fillStyle = c; miniCtx.beginPath(); miniCtx.arc(miniXY.X(x), miniXY.Y(y), r, 0, TAU); miniCtx.fill(); };
      aiCars.forEach(a => dot(a.st.x, a.st.y, 6, a.color)); if (ghostCar.group.visible) dot(ghostSt.x, ghostSt.y, 6, '#b46bff');
      miniCtx.strokeStyle = '#fff'; miniCtx.lineWidth = 2.5; dot(car.x, car.y, 8, '#ff5a2c'); miniCtx.beginPath(); miniCtx.arc(miniXY.X(car.x), miniXY.Y(car.y), 8, 0, TAU); miniCtx.stroke();
      // race tower
      if (ses.mode === 'race') {
        const list = [{ name: ses.myName || 'YOU', dist: ses.distP, me: true, c: '#ff5a2c' }].concat(aiCars.map(a => ({ name: a.name, dist: a.dist, c: a.color }))); list.sort((a, b) => b.dist - a.dist);
        const key = list.map(l => l.name).join(',') + Math.floor(ses.t * 2);
        if (cache.tower !== key) { cache.tower = key; const lead = list[0].dist; $('tower').innerHTML = list.map((l, i) => `<div class="row ${l.me ? 'me' : ''}"><em>${i + 1}</em><i style="background:${l.c}"></i>${l.name}<u>${i ? '-' + (Math.max(0, lead - l.dist) / Math.max(20, spd) ).toFixed(1) + 's' : ''}</u></div>`).join(''); }
        ses.place = list.findIndex(l => l.me) + 1;
      }
    }

    // ------------------------------------------------------------------ main loop
    let last = performance.now(), fpsAcc = 0, frames = 0, quality = 1;
    const tmpInp = { steer: 0, thr: 0, brk: 0, shiftUp: false, shiftDown: false };
    const dtHist = [];
    // weather radar: 15 km range, the circuit at the centre, cells coloured by intensity
    const radarR = 15; let radarN = 0;
    function drawRadar() {
      const cv = $('radar'); if (S.radar === false) { if (cv.style.display !== 'none') { cv.style.display = 'none'; $('radarTxt').style.display = 'none'; } return; } if (cv.style.display === 'none') { cv.style.display = ''; $('radarTxt').style.display = ''; }
      const g = cv.getContext('2d'), W = cv.width, c = W / 2, R = c - 4, tt = performance.now() / 1000;
      g.clearRect(0, 0, W, W); g.fillStyle = 'rgba(6,12,20,.92)'; g.beginPath(); g.arc(c, c, R, 0, 6.283); g.fill();
      g.save(); g.beginPath(); g.arc(c, c, R, 0, 6.283); g.clip();
      for (const cell of weather.radarCells()) {
        const px = c + cell.x / radarR * R, py = c - cell.y / radarR * R, rr = Math.max(4, cell.r / radarR * R), I = clamp(cell.I, 0, 1); if (I < 0.02) continue;
        const gr = g.createRadialGradient(px, py, 0, px, py, rr);
        const core = I > 0.75 ? '255,60,140' : I > 0.5 ? '255,70,40' : I > 0.3 ? '255,170,40' : '70,220,90';
        gr.addColorStop(0, 'rgba(' + core + ',' + (0.35 + 0.6 * I).toFixed(2) + ')'); gr.addColorStop(0.45, 'rgba(' + (I > 0.45 ? '255,190,50' : '60,210,90') + ',' + (0.25 + 0.4 * I).toFixed(2) + ')'); gr.addColorStop(1, 'rgba(40,160,90,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(px, py, rr, 0, 6.283); g.fill();
        if (cell.vx || cell.vy) { const m = Math.hypot(cell.vx, cell.vy), ax = cell.vx / m, ay = cell.vy / m; g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, py); g.lineTo(px + ax * 14, py - ay * 14); g.stroke(); }
      }
      g.strokeStyle = 'rgba(160,200,230,.22)'; g.lineWidth = 1; for (const k of [5, 10, 15]) { g.beginPath(); g.arc(c, c, k / radarR * R, 0, 6.283); g.stroke(); }
      g.beginPath(); g.moveTo(c - R, c); g.lineTo(c + R, c); g.moveTo(c, c - R); g.lineTo(c, c + R); g.stroke();
      const sw = tt % 4 / 4 * 6.283; g.strokeStyle = 'rgba(120,255,190,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(sw) * R, c + Math.sin(sw) * R); g.stroke();
      g.restore(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(c, c, 3, 0, 6.283); g.fill(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(c, c, R, 0, 6.283); g.stroke();
      const tx = weather.radarText(); if (cache.rt !== tx) { cache.rt = tx; $('radarTxt').textContent = tx; $('radarTxt').className = /OVERHEAD/.test(tx) ? 'bad' : /RAIN IN/.test(tx) ? 'warn' : ''; }
    }
    function frame(now) {
      requestAnimationFrame(frame);
      let dt = Math.min(0.05, (now - last) / 1000); last = now; if (dt <= 0) return;
      dtHist.push(dt); if (dtHist.length > 5) dtHist.shift(); dt = dtHist.reduce((s, x) => s + x, 0) / dtHist.length; // averaged frame time: removes visible stutter from uneven timestamps
      const menuMode = G.paused;
      // time of day + weather
      hour = (hour + S.flow / 3600 * dt) % 24; if (hour < 0) hour += 24; S.hour = hour;
      if (S.flow > 0 && ((frame.n = (frame.n || 0) + 1) % 20 === 0)) UI.syncHour();
      weather.update(dt, sky.sunStrength);
      const spdNow = Math.hypot(car.u, car.v);
      sky.update(dt, hour, weather, camera.position, v1.set(car.x, 0, -car.y), spdNow);
      AX.wetU.value = weather.wet; AX.windU.value = weather.wind;
      const ev = 1 + 1.7 * smooth(0, 0.6, weather.wet); world.wetMats.forEach(m => m.envMapIntensity = ev);
      // gameplay
      let inp = tmpInp;
      if (!menuMode) {
        pollGamepad();
        if (ses.phase === 'grid') {
          const raw = readInput(); inp = { steer: 0, thr: 0, brk: 1, shiftUp: false, shiftDown: false }; ses.t += dt; car.rpm += ((AX.CAR.idle + 6500 * raw.thr) - car.rpm) * Math.min(1, dt * 5);
          car.thr = raw.thr; gridSequence(dt);
        } else {
          inp = readInput(); if (ses.phase === 'finished') { inp.thr *= 0.3; inp.brk = Math.max(inp.brk, 0.35); }
          ses.t += dt; pitLogic(dt, inp); physicsFrame(dt, inp); pitPost();
        }
        updateAI(dt); updateGhost(dt);
        // contact with AI cars (collisions are part of the damage option)
        if (aiCars.length && S.damage && ses.phase !== 'menu') {
          const cs = Math.cos(car.psi), sn = Math.sin(car.psi);
          for (const a of aiCars) {
            const dx = a.st.x - car.x, dy = a.st.y - car.y; if (dx * dx + dy * dy > 40) continue;
            const lon = dx * cs + dy * sn, lat = -dx * sn + dy * cs, ox = 4.9 - Math.abs(lon), oy = 1.95 - Math.abs(lat);
            if (ox <= 0 || oy <= 0) continue;
            const acs = Math.cos(a.st.psi), asn = Math.sin(a.st.psi), rvx = car.vx - a.v * acs, rvy = car.vy - a.v * asn;
            let vn = 0;
            if (ox / 4.9 < oy / 1.95) { // nose to tail
              const dir = lon >= 0 ? 1 : -1, closing = (rvx * cs + rvy * sn) * dir;
              car.x -= cs * dir * ox * 0.6; car.y -= sn * dir * ox * 0.6;
              if (closing > 0) { const j = closing * 1.1; car.vx -= cs * dir * j; car.vy -= sn * dir * j; vn = closing; addDamage(dir * 2.6, lat, closing); }
            } else { // side by side
              const dir = lat >= 0 ? 1 : -1, closing = (rvx * -sn + rvy * cs) * dir;
              car.x += sn * dir * oy * 0.55; car.y -= cs * dir * oy * 0.55;
              if (closing > 0) { const j = closing * 1.25; car.vx += sn * dir * j; car.vy -= cs * dir * j; vn = closing; addDamage(0, dir, closing + 2.5); }
              if (S.damage) { if (dir > 0) { dmg.fl = Math.min(1, dmg.fl + dt * 0.04); dmg.rl = Math.min(1, dmg.rl + dt * 0.04); } else { dmg.fr = Math.min(1, dmg.fr + dt * 0.04); dmg.rr = Math.min(1, dmg.rr + dt * 0.04); } dmgDirty = true; }
              car.vx *= Math.exp(-dt * 0.5); car.vy *= Math.exp(-dt * 0.5);
            }
            car.u = car.vx * cs + car.vy * sn; car.v = -car.vx * sn + car.vy * cs; car.impact = Math.max(car.impact, 2 + vn * 0.5);
            if (ses.t - ses.contactT > 1.2) { ses.contactT = ses.t; UI.toast('Contact', 'bad', 1100); sound.impact(6 + vn * 1.5); }
          }
        }
      } else { car.rpm += (AX.CAR.idle + 1200 + Math.sin(now / 900) * 300 - car.rpm) * 0.05; car.thr = 0; car.brk = 0; }
      // present
      player.pose(car, { heave: Math.sin(ses.t * 64) * 0.012 * car.rough, rainOn: weather.wet > 0.25 || weather.rain > 0.1, night: sky.dayB < 0.45 });
      crewPresent(dt);
      player.group.updateMatrixWorld(true);
      const nightK = smooth(0.55, 0.2, sky.dayB); head.intensity = nightK * 7; if (world.setNight) world.setNight(nightK);
      if (!menuMode && S.line && world.updateLine && ses.s != null) world.updateLine(Math.floor(ses.s / T.ds) % T.N, Math.hypot(car.u, car.v), Math.sqrt(Math.max(0.55, bestGripNow())), dt);
      emitEffects(dt); updateCamera(dt, menuMode);
      parts.update(dt, sky.lightMul, H * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360)));
      rain.update(dt, camera, weather, sky.lightMul);
      world.update(dt);
      sound.update({ rpm: car.rpm * RPM_K, thr: car.thr, speed: spdNow, slip: Math.max(Math.abs(car.slipF), Math.abs(car.slipR)), grass: lastSurf === 'grass', rain: weather.rain, rough: car.rough, active: !menuMode, inside: CAMS[S.cam].t === 'local' });
      renderer.render(scene, camera);
      if (S.mirror && !menuMode && CAMS[S.cam].t !== 'tv') renderMirror();
      $('mirror').classList.toggle('hide', !(S.mirror && !menuMode && CAMS[S.cam].t !== 'tv'));
      if (!menuMode) { updateDrops(dt); updateHud(dt); }
      $('vig').style.opacity = String(0.4 + 0.45 * smooth(50, 95, spdNow));
      // adaptive resolution safety on slow machines
      fpsAcc += dt; frames++; if (fpsAcc > 3) { const fps = frames / fpsAcc; fpsAcc = 0; frames = 0; if (fps < 26 && quality > 0.55 && S.gfx !== 'low') { quality -= 0.12; renderer.setPixelRatio(Math.max(0.6, PR * quality)); } else if (fps > 56 && quality < 1) { quality = Math.min(1, quality + 0.08); renderer.setPixelRatio(PR * quality); } }
    }
    function renderMirror() {
      const mw = Math.max(240, W * 0.3), mh = Math.max(90, H * 0.13), mx = (W - mw) / 2, my = H - 12 - mh;
      const cs = Math.cos(car.psi), sn = Math.sin(car.psi);
      mirrorCam.position.set(car.x - cs * 2.8, 1.15, -(car.y - sn * 2.8)); mirrorCam.lookAt(car.x - cs * 60, 1.0, -(car.y - sn * 60)); mirrorCam.aspect = mw / mh; mirrorCam.updateProjectionMatrix();
      renderer.autoClear = false; renderer.clearDepth(); renderer.setScissorTest(true); renderer.setViewport(mx, my, mw, mh); renderer.setScissor(mx, my, mw, mh);
      const was = player.driver.visible; renderer.render(scene, mirrorCam); renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.autoClear = true; player.driver.visible = was;
    }
    function gridSequence(dt) {
      ses.goT += dt; const n = Math.min(5, Math.floor(ses.goT / 0.9));
      if (n !== ses.lightN) { ses.lightN = n; [...$('lights').children].forEach((el, i) => el.classList.toggle('on', i < n)); world.setStartLights(n, false); if (n > 0) sound.beep(520, 0.1, 0.12); }
      if (ses.goT > 5 * 0.9 + ses.offT) { ses.phase = 'run'; ses.t = 0; [...$('lights').children].forEach(el => el.classList.remove('on')); world.setStartLights(0, true); UI.msg('GO!', '', 'good', 1100); sound.beep(880, 0.35, 0.2); setTimeout(() => $('lights').classList.add('hide'), 700); }
    }

    // ------------------------------------------------------------------ API used by the UI
    G.openMenu = function () { G.paused = true; $('menu').classList.remove('hide'); $('hud').classList.add('hide'); $('touch').classList.add('hide'); $('mirror').classList.add('hide'); $('analysis').classList.add('hide'); const inS = ses.phase !== 'menu'; $('btnResume').classList.toggle('hide', !inS); $('btnStart').textContent = inS ? 'RESTART' : 'START'; keys.clear(); dctx.clearRect(0, 0, W, H); };
    G.resume = function () { G.paused = false; $('menu').classList.add('hide'); $('hud').classList.remove('hide'); if (isTouch) $('touch').classList.remove('hide'); last = performance.now(); sound.init(); UI.applyHud(); G.applySound(); };
    G.start = function () {
      sound.init(); $('loadmsg').textContent = 'Preparing circuit…'; $('btnStart').disabled = true;
      setTimeout(() => {
        try {
          if (builtKey !== S.circuit + '|' + S.gfx) buildScene(); prepRef();
          G.applyConditions(true); G.applyLivery(); startSession(); $('menu').classList.add('hide'); $('hud').classList.remove('hide'); if (isTouch) $('touch').classList.remove('hide'); UI.applyHud(); $('camTxt').textContent = CAMS[S.cam].n; G.applySound(); G.applyLine(); last = performance.now(); AX.save();
        } catch (e) { console.error(e); $('loadmsg').textContent = 'Error: ' + e.message; }
        $('loadmsg').textContent = ''; $('btnStart').disabled = false;
      }, 40);
    };
    G.applyConditions = function (instant) { weather.set(S.weather, !!instant || true); hour = S.hour; };
    G.setHour = h => { hour = h; S.hour = h; };
    G.applyLivery = function () { player.setLivery(S.car.primary, S.car.secondary, S.car.style, S.car.number); player.setTyre(ses.fitted || AX.norm(S.car.tyre)); AX.save(); };
    G.fitTyres = function (auto, repair, silent) {
      S.car.tyre = AX.norm(S.car.tyre); ses.fitted = S.car.tyre; car.wearF = car.wearR = 0; ses.wearWarn = 0; car.tT = [80, 80, 80, 80]; // new set out of the tyre blankets
      if (repair) { for (const k in dmg) if (k !== 'rwSide') dmg[k] = 0; car.engine = 1; lastOver = car.over; }
      syncDamage(); player.setTyre(ses.fitted); AX.save();
      if (!silent && !auto) UI.toast('Fitted new ' + AX.COMPOUNDS[ses.fitted].name + ' tyres' + (repair ? ' · car repaired' : ''), '', 1800);
    };
    G.applyGfx = function () { if (G.paused) { $('loadmsg').textContent = 'Graphics apply when you start'; setTimeout(() => $('loadmsg').textContent = '', 2500); } resize(); AX.save(); };
    G.applySound = function () { sound.setVolume(S.vol); sound.setMode(S.sound); AX.save(); };
    G.applyLine = function () { if (world && world.setLine) world.setLine(S.line); AX.save(); };

    // ------------------------------------------------------------------ boot
    UI.onHud = () => { };
    $('btnAgain').onclick = () => { $('results').classList.add('hide'); startSession(); };
    $('btnResMenu').onclick = () => { $('results').classList.add('hide'); G.openMenu(); };
    bootMsg('BUILDING CIRCUIT…');
    setTimeout(() => {
      try {
        resize(); buildScene(); buildPitMenu(); prepRef(); G.applyLivery(); G.applyConditions(true);
        ses.mode = 'free'; placeCar(car, T.L - 10, 0); ses.phase = 'menu'; car.psi = Math.atan2(T.ty[0], T.tx[0]);
        player.pose(car, {}); G.openMenu(); $('btnResume').classList.add('hide'); $('btnStart').textContent = 'START';
        requestAnimationFrame(frame);
        const b = $('boot'); b.style.opacity = 0; setTimeout(() => b.remove(), 600);
      } catch (e) { console.error(e); bootMsg('Error: ' + e.message); }
    }, 30);
    root.addEventListener('error', ev => { console.error(ev.message); });
  } catch (err) { console.error(err); bootMsg('Failed to start: ' + (err && err.message)); }
})(window);
