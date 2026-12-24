/* APEXLINE — pit lane scenery, garages and the animated pit crew. Needs THREE, AX.tracks (T.pit) and the helpers handed in by world.js. */
(function (root) {
  'use strict';
  const T3 = root.THREE, AX = root.AX = root.AX || {};
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const rt = (t, a, b) => clamp((t - a) / (b - a), 0, 1);               // 0..1 progress of t inside [a, b]
  const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const compCol = k => { const C = AX.COMPOUNDS && AX.COMPOUNDS[AX.norm ? AX.norm(k) : k]; return new T3.Color(C ? C.col : '#f6c51b'); };

  AX.buildPitWorld = function (c) {
    const { T, group, furn, col, mat, ribbon, tex, canvasTex, applyWet, wetMats, N, ds, disposables } = c;
    const P = T.pit; if (!P) return null;
    const side = P.side, gdir = -side, L = T.L;       // gdir: sign of the car-local +Z axis pointing from the track towards the garages
    const relIdx = rel => ((Math.round(rel / ds) % N) + N) % N;
    const frame = (rel, dd) => { const a = T.at(((rel % L) + L) % L); return { x: a.x + a.nx * side * dd, wz: -(a.y + a.ny * side * dd), psi: Math.atan2(a.ty, a.tx) }; };
    const own = (obj, ...extra) => { disposables.push(...extra); return obj; };
    const teamCol = new T3.Color().setHSL(P.hue / 360, 0.72, 0.46);

    // ------------------------------------------------------------------ lane surface
    const mLane = applyWet(mat(new T3.MeshStandardMaterial({ map: tex.asphalt, roughness: 0.9, color: 0xdfe2e8, polygonOffset: true, polygonOffsetFactor: -0.75, polygonOffsetUnits: -3 })), 'pitlane', { kind: 'asphalt', ground: true, dark: 0.45, puddle: 0.6, wetRough: 0.3 });
    if (wetMats) wetMats.push(mLane);
    const rib = (r0, r1, fin, fout, y, vs, m, order) => {
      const i0 = relIdx(r0), cnt = Math.max(1, Math.round((r1 - r0) / ds)), i1 = i0 + cnt, relI = i => T.relOf(i * ds);
      const fa = side > 0 ? (i => fin(relI(i))) : (i => -fout(relI(i))), fb = side > 0 ? (i => fout(relI(i))) : (i => -fin(relI(i)));
      const mesh = new T3.Mesh(ribbon(i0, i1, fa, fb, y, vs), m); mesh.receiveShadow = true; if (order) mesh.renderOrder = order; group.add(mesh); return mesh;
    };
    rib(P.sE0, P.sE1, () => T.halfW + 0.02, r => P.outerAt(r), 0.02, 9, mLane, 2);
    rib(P.sE1, P.sX0, () => P.dW, () => P.dOut, 0.02, 9, mLane, 2);
    rib(P.sX0, P.sX1, () => T.halfW + 0.02, r => P.outerAt(r), 0.02, 9, mLane, 2);

    // ------------------------------------------------------------------ painted markings
    const flat = (m, w, h) => { const g = new T3.PlaneGeometry(w, h); g.rotateX(-Math.PI / 2); disposables.push(g); return new T3.Mesh(g, m); };
    const mkBasic = (colr, op) => mat(new T3.MeshBasicMaterial({ color: colr, transparent: op != null, opacity: op == null ? 1 : op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -6 }));
    const mWhite = mkBasic(0xf0f0f0), mRed = mkBasic(0xd8262a), mSpot = mkBasic(0x35f08a, 0.55), mYellow = mkBasic(0xf2c230);
    rib(P.sE1, P.sX0, () => P.dIn, () => P.dIn + 0.14, 0.03, 9, mWhite, 3);              // fast-lane edge (wall side)
    rib(P.sE1, P.sX0, () => P.dIn + 3.05, () => P.dIn + 3.2, 0.03, 9, mWhite, 3);        // fast lane / working lane divider
    rib(P.sE1, P.sX0, () => P.dOut - 0.3, () => P.dOut - 0.16, 0.03, 9, mWhite, 3);      // garage side edge
    const put = (mesh, rel, dd, y, rot) => { const f = frame(rel, dd); mesh.position.set(f.x, y, f.wz); mesh.rotation.y = f.psi + (rot || 0); mesh.renderOrder = 4; group.add(mesh); return mesh; };
    for (const r of [P.sE1 + 3, P.sX0 - 3]) { put(flat(mRed, 2.2, P.dOut - P.dW), r, (P.dW + P.dOut) / 2, 0.035); put(flat(mWhite, 0.9, P.dOut - P.dW), r + 1.6, (P.dW + P.dOut) / 2, 0.035); } // speed-limit lines
    P.boxes.forEach((r, k) => {
      for (const e of [-0.5, 0.5]) put(flat(mWhite, 0.16, P.dOut - P.dIn - 3.4), r + e * P.spacing, (P.dIn + 3.2 + P.dOut - 0.3) / 2, 0.032);
      if (k === P.myBox) put(flat(mSpot, 3.6, 2.6), r, P.dC, 0.04);
      else put(flat(mYellow, 3.2, 0.18), r, P.dC, 0.035);
    });

    // ------------------------------------------------------------------ pit wall (instanced, follows the lane), gantry masts and screens
    {
      const nW = Math.max(1, Math.floor((P.sX0 - P.sE1) / 8));
      const wg = new T3.BoxGeometry(8.1, P.wallH, 0.46), wm = AX.FX.surf(new T3.MeshStandardMaterial({ map: tex.barrier, roughness: 0.75 }), 'pitwall', { relief: [tex.barrier, 'bar', 1.6], n: 0.5, grain: 0.14 });
      const wall = new T3.InstancedMesh(wg, wm, nW), m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler();
      for (let k = 0; k < nW; k++) { const f = frame(P.sE1 + 4 + k * 8, P.dW); e.set(0, f.psi, 0); q.setFromEuler(e); m4.compose(new T3.Vector3(f.x, P.wallH / 2, f.wz), q, new T3.Vector3(1, 1, 1)); wall.setMatrixAt(k, m4); }
      wall.castShadow = true; wall.receiveShadow = true; furn.add(wall); disposables.push(wg, wm, wall);
      const mastG = new T3.BoxGeometry(0.1, 2.6, 0.1), mastM = new T3.MeshStandardMaterial({ color: 0x2a2d35, roughness: 0.5, metalness: 0.5 });
      const scrG = new T3.BoxGeometry(0.08, 0.7, 1.3), scrM = new T3.MeshBasicMaterial({ color: 0x1a6dd8 });
      const masts = new T3.InstancedMesh(mastG, mastM, P.nBox), scr = new T3.InstancedMesh(scrG, scrM, P.nBox);
      P.boxes.forEach((r, k) => { const f = frame(r, P.dW); e.set(0, f.psi, 0); q.setFromEuler(e); m4.compose(new T3.Vector3(f.x, P.wallH + 1.3, f.wz), q, new T3.Vector3(1, 1, 1)); masts.setMatrixAt(k, m4); m4.compose(new T3.Vector3(f.x, P.wallH + 2.7, f.wz), q, new T3.Vector3(1, 1, 1)); scr.setMatrixAt(k, m4); });
      furn.add(masts, scr); disposables.push(mastG, mastM, scrG, scrM, masts, scr);
    }

    // ------------------------------------------------------------------ garages: one block per box so the row follows the curve of the straight
    {
      const depth = 12, frontD = P.dOut + 0.3, bw = P.spacing + 0.06;
      const gg = new T3.BoxGeometry(bw, 7.2, depth), toTrack = gdir < 0 ? 4 : 5; // box face index that looks at the track
      const mBody = AX.FX.surf(new T3.MeshStandardMaterial({ color: col('#b98a76'), roughness: 0.85 }), 'pitbrick', { kind: 'brick' }), mWin = new T3.MeshStandardMaterial({ map: tex.windows, roughness: 0.5, metalness: 0.1 });
      const faces = [mBody, mBody, new T3.MeshStandardMaterial({ color: col('#40454f'), roughness: 0.6 }), mBody, mBody, mBody]; faces[toTrack] = mWin;
      const dg = new T3.BoxGeometry(bw - 1.5, 3.7, 0.25), dm = new T3.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.15 });
      const doors = new T3.InstancedMesh(dg, dm, P.nBox), m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(), cc = new T3.Color();
      const pal = ['#d8261f', '#1f6fe0', '#14a09a', '#f2b705', '#8c3fe6', '#e8e8e8', '#ff7a1a', '#17a864', '#0fb5c8', '#c0392b', '#2e6fd8', '#4b5563'];
      P.boxes.forEach((r, k) => {
        const fb = frame(r, frontD + depth / 2), fd = frame(r, frontD - 0.12); e.set(0, fb.psi, 0); q.setFromEuler(e);
        const blk = new T3.Mesh(gg, faces); blk.position.set(fb.x, 3.6, fb.wz); blk.rotation.y = fb.psi; blk.castShadow = true; blk.receiveShadow = true; furn.add(blk);
        m4.compose(new T3.Vector3(fd.x, 1.85, fd.wz), q, new T3.Vector3(1, 1, 1)); doors.setMatrixAt(k, m4);
        cc.set(col(k === P.myBox ? '#' + teamCol.getHexString() : pal[(k * 5 + P.hue) % pal.length])); doors.setColorAt(k, cc);
      });
      furn.add(doors); disposables.push(gg, dg, mBody, mWin, dm, doors);
      // team canopy over the player's working area
      const f = frame(P.stopRel, P.dOut - 0.9), cg = new T3.BoxGeometry(P.spacing - 1, 0.25, 2.6), cm = new T3.MeshStandardMaterial({ color: teamCol, roughness: 0.5 });
      const can = new T3.Mesh(cg, cm); can.position.set(f.x, 4.1, f.wz); can.rotation.y = f.psi; furn.add(can); disposables.push(cg, cm);
    }

    // ------------------------------------------------------------------ signs
    const signTex = (txt, bg, fg, sub) => canvasTex(512, 256, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 ' + (sub ? 96 : 120) + 'px Rajdhani, Arial Narrow, Arial, sans-serif'; g.fillText(txt, w / 2, sub ? h * 0.38 : h / 2); if (sub) { g.font = '700 70px Rajdhani, Arial Narrow, Arial, sans-serif'; g.fillText(sub, w / 2, h * 0.74); } });
    const limTxt = Math.round(P.limit * 3.6) + '';
    const mkSign = (rel, dd, tx, wd, ht) => {
      const f = frame(rel, dd), post = new T3.Mesh(new T3.BoxGeometry(0.14, 3.0, 0.14), new T3.MeshStandardMaterial({ color: 0x2a2d35 })); post.position.set(f.x, 1.5, f.wz); furn.add(post);
      const mt = mat(new T3.MeshBasicMaterial({ map: tx })), pm = new T3.Mesh(new T3.BoxGeometry(0.1, ht, wd), [mt, mt, mt, mt, mt, mt].map((m, i) => i === 0 || i === 1 ? m : new T3.MeshBasicMaterial({ color: 0x20242c }))); // faces +/-x carry the picture
      pm.position.set(f.x, 3.3, f.wz); pm.rotation.y = f.psi; furn.add(pm); disposables.push(post.geometry, pm.geometry);
    };
    mkSign(P.sE0 + 6, P.dOut + 1.2, signTex('PIT ENTRY', '#0a3d91', '#ffffff', 'LANE →'), 3.4, 1.7);
    mkSign(P.sX1 - 6, P.dOut + 1.2, signTex('PIT EXIT', '#14161b', '#38e08a', '→ TRACK'), 3.4, 1.7);
    mkSign(P.sE1 + 2, P.dOut + 0.8, signTex(limTxt, '#ffffff', '#d8261f', 'KM/H'), 1.8, 1.8);
    mkSign(P.sX0 + 2, P.dOut + 0.8, signTex('END', '#ffffff', '#222222', 'LIMIT'), 1.8, 1.8);

    // ------------------------------------------------------------------ pit crew
    const spot = frame(P.stopRel, P.dC);
    const crewG = new T3.Group(); crewG.userData.noRefl = true; crewG.position.set(spot.x, 0, spot.wz); crewG.rotation.y = spot.psi; furn.add(crewG);   // local +X along the track, +Z to the right of the car
    const mOver = new T3.MeshStandardMaterial({ color: teamCol, roughness: 0.7 }), mOver2 = new T3.MeshStandardMaterial({ color: teamCol.clone().multiplyScalar(0.55), roughness: 0.7 });
    const mDark = new T3.MeshStandardMaterial({ color: 0x14161b, roughness: 0.6 }), mHelm = new T3.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.35 }), mVisor = new T3.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.15, metalness: 0.5 });
    const mGlove = new T3.MeshStandardMaterial({ color: 0x23262e, roughness: 0.8 }), mMetal = new T3.MeshStandardMaterial({ color: 0x8e949f, roughness: 0.35, metalness: 0.8 }), mYel = new T3.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.5 }), mRedM = new T3.MeshStandardMaterial({ color: 0xcc2222, roughness: 0.5 });
    const gLeg = new T3.BoxGeometry(0.15, 0.84, 0.15), gTor = new T3.BoxGeometry(0.3, 0.62, 0.46), gHead = new T3.SphereGeometry(0.135, 14, 10), gVis = new T3.BoxGeometry(0.06, 0.075, 0.17), gArm = new T3.CylinderGeometry(0.055, 0.048, 0.54, 8), gGlove = new T3.SphereGeometry(0.065, 8, 6);
    disposables.push(gLeg, gTor, gHead, gVis, gArm, gGlove);
    const figures = [];
    function figure(helmCol) {
      const g = new T3.Group(), ud = { arms: [], legs: [] };
      for (const s of [-1, 1]) { const l = new T3.Mesh(gLeg, mOver2); l.position.set(0, 0.42, s * 0.1); g.add(l); ud.legs.push(l); }
      const tor = new T3.Mesh(gTor, mOver); tor.position.y = 1.08; g.add(tor); ud.torso = tor;
      const head = new T3.Mesh(gHead, helmCol ? new T3.MeshStandardMaterial({ color: helmCol, roughness: 0.35 }) : mHelm); head.position.y = 1.56; g.add(head); ud.head = head;
      const vis = new T3.Mesh(gVis, mVisor); vis.position.set(0.1, 1.58, 0); g.add(vis);
      for (const s of [-1, 1]) { const a = new T3.Group(); a.position.set(0, 1.32, s * 0.26); const u = new T3.Mesh(gArm, mOver); u.position.y = -0.27; a.add(u); const gl = new T3.Mesh(gGlove, mGlove); gl.position.y = -0.58; a.add(gl); g.add(a); ud.arms.push(a); }
      g.userData = ud; crewG.add(g); figures.push(g); return g;
    }
    const face = (f, x, z, tx, tz) => { f.position.x = x; f.position.z = z; f.rotation.y = Math.atan2(-(tz - z), tx - x); };
    const armsTo = (f, a, b) => { f.userData.arms[0].rotation.z = a; f.userData.arms[1].rotation.z = b == null ? a : b; };
    // tools
    const gunG = new T3.CylinderGeometry(0.055, 0.06, 0.5, 10), gripG = new T3.BoxGeometry(0.07, 0.2, 0.06), tipG = new T3.CylinderGeometry(0.075, 0.075, 0.09, 10), hoseG = new T3.CylinderGeometry(0.014, 0.014, 0.9, 6);
    disposables.push(gunG, gripG, tipG, hoseG);
    function wheelGun() {
      const g = new T3.Group(), b = new T3.Mesh(gunG, mDark); b.rotation.z = Math.PI / 2; g.add(b);
      const gr = new T3.Mesh(gripG, mDark); gr.position.set(-0.1, -0.13, 0); g.add(gr);
      const ring = new T3.Mesh(new T3.CylinderGeometry(0.066, 0.066, 0.05, 10), mYel); ring.rotation.z = Math.PI / 2; ring.position.x = 0.12; g.add(ring);
      const tip = new T3.Mesh(tipG, mMetal); tip.rotation.z = Math.PI / 2; tip.position.x = 0.29; g.add(tip);
      const hose = new T3.Mesh(hoseG, mDark); hose.rotation.z = Math.PI / 2; hose.position.set(-0.65, -0.03, 0); g.add(hose);
      return g;
    }
    // wheels (props that get carried around)
    const tyreG = new T3.CylinderGeometry(0.36, 0.36, 0.4, 22), faceG = new T3.RingGeometry(0.23, 0.31, 22), rimG = new T3.CircleGeometry(0.22, 20); disposables.push(tyreG, faceG, rimG);
    const mTyre = new T3.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.95 }), mRim = new T3.MeshStandardMaterial({ color: 0x9aa0ab, roughness: 0.3, metalness: 0.8, side: T3.DoubleSide });
    function wheelProp(compMat) {
      const g = new T3.Group(), t = new T3.Mesh(tyreG, mTyre); t.rotation.x = Math.PI / 2; g.add(t);
      for (const s of [-1, 1]) {
        const r1 = new T3.Mesh(faceG, compMat); r1.position.z = s * 0.202; r1.rotation.y = s > 0 ? 0 : Math.PI; g.add(r1);
        const r2 = new T3.Mesh(rimG, mRim); r2.position.z = s * 0.203; r2.rotation.y = s > 0 ? 0 : Math.PI; g.add(r2);
      }
      crewG.add(g); return g;
    }
    const mNewComp = new T3.MeshStandardMaterial({ color: 0xf6c51b, roughness: 0.6, side: T3.DoubleSide }), mOldComp = new T3.MeshStandardMaterial({ color: 0xf6c51b, roughness: 0.6, side: T3.DoubleSide });
    disposables.push(mNewComp, mOldComp);
    // jacks
    function jack(x) {
      const g = new T3.Group(), base = new T3.Mesh(new T3.BoxGeometry(0.55, 0.07, 0.4), mYel); base.position.y = 0.035; g.add(base);
      const post = new T3.Mesh(new T3.CylinderGeometry(0.045, 0.045, 1, 8), mMetal); post.position.y = 0.08; g.add(post);
      const sad = new T3.Mesh(new T3.BoxGeometry(0.22, 0.04, 0.3), mDark); g.add(sad);
      const handle = new T3.Mesh(new T3.CylinderGeometry(0.018, 0.018, 1.7, 6), mMetal); handle.rotation.z = 1.2; handle.position.set(-0.45 * Math.sign(x), 0.65, 0); g.add(handle);
      g.userData = { post, sad, handle }; g.position.set(x, 0, 0); crewG.add(g); return g;
    }
    const jackF = jack(2.45), jackR = jack(-2.45);
    const setJack = (j, lift) => { const h = 0.1 + lift * 0.17; j.userData.post.scale.y = h; j.userData.post.position.y = 0.07 + h / 2; j.userData.sad.position.y = 0.075 + h; };
    // wing tool, extinguisher, release lights
    const rod = new T3.Mesh(new T3.CylinderGeometry(0.02, 0.02, 1.0, 6), mMetal); rod.rotation.z = Math.PI / 2; crewG.add(rod);
    const ext = new T3.Group(); { const b = new T3.Mesh(new T3.CylinderGeometry(0.1, 0.1, 0.5, 12), mRedM); ext.add(b); const n = new T3.Mesh(new T3.CylinderGeometry(0.03, 0.03, 0.18, 8), mDark); n.position.y = 0.34; ext.add(n); const h = new T3.Mesh(new T3.BoxGeometry(0.04, 0.35, 0.04), mDark); h.position.set(0.12, 0.2, 0); h.rotation.z = 0.6; ext.add(h); } crewG.add(ext);
    const lightPole = new T3.Group(); lightPole.position.set(4.7, 0, gdir * 2.5); crewG.add(lightPole);
    { const p = new T3.Mesh(new T3.BoxGeometry(0.1, 2.9, 0.1), mDark); p.position.y = 1.45; lightPole.add(p); const hs = new T3.Mesh(new T3.BoxGeometry(0.16, 0.75, 0.34), mDark); hs.position.set(0, 2.85, 0); lightPole.add(hs); }
    const lampR = new T3.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a10, emissiveIntensity: 0, roughness: 0.3 }), lampG = new T3.MeshStandardMaterial({ color: 0x002a10, emissive: 0x20ff6a, emissiveIntensity: 0, roughness: 0.3 });
    { const a = new T3.Mesh(new T3.SphereGeometry(0.1, 12, 8), lampR); a.position.set(-0.1, 3.04, 0); lightPole.add(a); const b = new T3.Mesh(new T3.SphereGeometry(0.1, 12, 8), lampG); b.position.set(-0.1, 2.68, 0); lightPole.add(b); }
    lightPole.rotation.y = 0;

    // roles
    const W = [];
    const hubs = [['fl', 2.0, -0.92], ['fr', 2.0, 0.92], ['rl', -1.6, -0.86], ['rr', -1.6, 0.86]];
    hubs.forEach(([key, hx, hz]) => {
      const o = Math.sign(hz), garage = o === gdir, xs = hx > 0 ? 1 : -1;
      const w = { key, hx, hz, o, garage, gun: wheelGun(), gunner: figure(P.style === 1 ? 0xf2c230 : teamCol.getHex()), carrier: figure(0xf4f4f6), oldP: wheelProp(mOldComp), newP: wheelProp(mNewComp) };
      w.gunner.add(w.gun); w.gun.position.set(0.42, 1.0, 0.0);
      w.stageG = { x: hx + xs * 0.2, z: garage ? gdir * 3.5 : o * 2.2 };    // crew waiting positions
      w.readyG = { x: hx, z: o * 2.3 }; w.engG = { x: hx, z: o * 1.98 };
      w.stageC = { x: hx + xs * 1.1, z: garage ? gdir * 3.3 : o * 2.2 }; w.readyC = { x: hx + xs * 0.8, z: o * 2.0 };
      w.drop = { x: hx + xs * 1.6, z: garage ? gdir * 3.0 : o * 2.15 }; w.newAt = { x: hx + xs * 1.4, z: garage ? gdir * 3.2 : o * 2.15 };
      W.push(w);
    });
    const fJ = figure(0xf2c230), rJ = figure(0xf2c230), fWing = figure(teamCol.getHex()), rStab = figure(0xf4f4f6), fire = figure(0xcc2222);
    fJ.add(new T3.Mesh(new T3.BoxGeometry(0.01, 0.01, 0.01), mDark)); // placeholder so the group has a child to hang tools on
    const jPos = { fJ: [{ x: 3.7, z: gdir * 3.2 }, { x: 3.0, z: gdir * 0.75 }], rJ: [{ x: -3.6, z: gdir * 3.2 }, { x: -3.0, z: gdir * 0.75 }], fW: [{ x: 3.7, z: gdir * 3.7 }, { x: 3.25, z: gdir * 1.0 }], rS: [{ x: -3.9, z: gdir * 3.7 }, { x: -3.45, z: gdir * 0.55 }], fire: [{ x: -4.3, z: gdir * 3.6 }, { x: -4.3, z: gdir * 3.0 }] };
    const cur = {};
    const lerpPos = (a, b, t) => ({ x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t) });

    // current animation state (also read by the game)
    const api = { group: crewG, lift: 0, wheelHidden: [false, false, false, false], compSwapped: false };
    const tmpV = new T3.Vector3();
    api.update = function (t01, time) {
      const tt = clamp(t01, 0, 1), approach = sm(rt(tt, 0, 0.10)), retreat = sm(rt(tt, 0.94, 1));
      const present = approach * (1 - retreat);            // 0 = waiting in the garage, 1 = at the car
      const jackUp = sm(rt(tt, 0.10, 0.18)) * (1 - sm(rt(tt, 0.86, 0.94)));
      api.lift = jackUp; setJack(jackF, jackUp); setJack(jackR, jackUp);
      const eng = sm(rt(tt, 0.18, 0.26)) * (1 - sm(rt(tt, 0.78, 0.86))), vib = Math.sin((time || 0) * 190) * 0.012;
      const off1 = rt(tt, 0.34, 0.44), toNew = rt(tt, 0.44, 0.50), back = rt(tt, 0.50, 0.62), loose = tt >= 0.34 && tt < 0.62;
      const tighten = sm(rt(tt, 0.62, 0.68)) * (1 - sm(rt(tt, 0.78, 0.86))), handsUp = sm(rt(tt, 0.80, 0.86)) * (1 - sm(rt(tt, 0.94, 0.99)));
      W.forEach((w, k) => {
        const gP = lerpPos(w.stageG, w.readyG, present), gE = lerpPos(gP, w.engG, Math.max(eng, 0));
        face(w.gunner, gE.x, gE.z, w.hx, w.hz); const gx = (tt > 0.18 && tt < 0.34) || (tt > 0.62 && tt < 0.78) ? vib : 0; w.gun.position.x = 0.42 + gx;
        armsTo(w.gunner, 0.35 + eng * 0.85, 0.35 + eng * 0.9); if (handsUp > 0.01) armsTo(w.gunner, lerp(0.35, 2.7, handsUp));
        // wheel carrier route: ready -> drop (old wheel) -> new wheel stack -> ready
        let cP;
        if (tt < 0.34) cP = lerpPos(w.stageC, w.readyC, present);
        else if (tt < 0.44) cP = lerpPos(w.readyC, w.drop, sm(off1));
        else if (tt < 0.50) cP = lerpPos(w.drop, w.newAt, sm(toNew));
        else if (tt < 0.62) cP = lerpPos(w.newAt, w.readyC, sm(back));
        else cP = lerpPos(w.readyC, w.stageC, 1 - present);
        face(w.carrier, cP.x, cP.z, tt < 0.44 || tt >= 0.5 ? w.hx : w.drop.x, tt < 0.44 || tt >= 0.5 ? w.hz : w.drop.z);
        const carryingOld = tt >= 0.34 && tt < 0.44, carryingNew = tt >= 0.50 && tt < 0.62;
        armsTo(w.carrier, carryingOld || carryingNew ? 1.35 : 0.3 + 0.7 * eng);
        // props
        w.oldP.visible = tt >= 0.34 && tt < 0.97; w.newP.visible = tt < 0.62 || false;
        const hubPos = { x: w.hx, y: 0.34, z: w.hz };
        if (tt >= 0.34 && tt < 0.44) { w.oldP.position.set(lerp(hubPos.x, cP.x + 0.15, sm(off1)), lerp(hubPos.y, 0.95, sm(off1)), lerp(hubPos.z, cP.z - w.o * 0.4, sm(off1))); }
        else if (tt >= 0.44) { w.oldP.position.set(w.drop.x, 0.36, w.drop.z); }
        if (tt < 0.44) w.newP.position.set(w.newAt.x, 0.36, w.newAt.z);
        else if (tt < 0.50) w.newP.position.set(w.newAt.x, 0.36, w.newAt.z);
        else w.newP.position.set(lerp(cP.x + 0.15, hubPos.x, sm(rt(tt, 0.58, 0.62))), lerp(0.95, hubPos.y, sm(rt(tt, 0.58, 0.62))), lerp(cP.z - w.o * 0.4, hubPos.z, sm(rt(tt, 0.58, 0.62))));
        api.wheelHidden[k] = loose;
      });
      face(fJ, ...Object.values(lerpPos(jPos.fJ[0], jPos.fJ[1], present)), 2.45, 0); fJ.position.y = -0.12 * jackUp; armsTo(fJ, 1.3 - 0.3 * jackUp, 1.35);
      face(rJ, ...Object.values(lerpPos(jPos.rJ[0], jPos.rJ[1], present)), -2.45, 0); rJ.position.y = -0.12 * jackUp; armsTo(rJ, 1.3 - 0.3 * jackUp, 1.35);
      const fw = lerpPos(jPos.fW[0], jPos.fW[1], present); face(fWing, fw.x, fw.z, 2.9, 0); armsTo(fWing, 1.1 + 0.2 * Math.sin((time || 0) * 3) * sm(rt(tt, 0.78, 0.86)), 1.2);
      rod.visible = true; rod.position.set(fw.x + 0.5, 0.95, fw.z - gdir * 0.15); rod.rotation.y = gdir * 0.4;
      const rs = lerpPos(jPos.rS[0], jPos.rS[1], present); face(rStab, rs.x, rs.z, -2.9, 0); armsTo(rStab, 1.5, 1.4);
      const fr = lerpPos(jPos.fire[0], jPos.fire[1], present * 0.7); face(fire, fr.x, fr.z, -2.6, 0); armsTo(fire, 0.6, 0.9); ext.position.set(fr.x - 0.3, 0.95, fr.z - gdir * 0.12); ext.rotation.z = 0;
      // equipment reading the lights
      return api;
    };
    api.setLight = s => { lampR.emissiveIntensity = s === 'red' ? 3 : 0; lampG.emissiveIntensity = s === 'green' ? 3 : 0; };
    api.setCompounds = (from, to) => { mOldComp.color.copy(compCol(from)); mNewComp.color.copy(compCol(to)); };
    api.spot = { x: spot.x, y: -spot.wz, psi: spot.psi };
    api.update(0, 0); api.setLight('off');
    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);
