/* APEXLINE — sky dome (moving sun, drifting clouds, stars), weather state machine, rain and spray. Needs THREE. */
(function (root) {
  'use strict';
  const T3 = root.THREE;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const col = hex => new T3.Color(hex).convertSRGBToLinear();

  // ------------------------------------------------------------------ weather state
  const STATES = {
    clear:    { cover: 0.08, rain: 0.0, storm: 0.0, label: 'Clear' },
    partly:   { cover: 0.42, rain: 0.0, storm: 0.0, label: 'Partly cloudy' },
    overcast: { cover: 0.88, rain: 0.0, storm: 0.0, label: 'Overcast' },
    drizzle:  { cover: 0.92, rain: 0.28, storm: 0.0, label: 'Light rain' },
    rain:     { cover: 0.97, rain: 0.65, storm: 0.0, label: 'Heavy rain' },
    storm:    { cover: 1.0, rain: 1.0, storm: 1.0, label: 'Thunderstorm' }
  };
  const ORDER = ['clear', 'partly', 'overcast', 'drizzle', 'rain', 'storm'];

  class Weather {
    constructor() {
      this.mode = 'clear'; this.idx = 0; this.cover = 0.08; this.rain = 0; this.storm = 0; this.wet = 0;
      this.wind = 3; this.windDir = 0.7; this.flash = 0; this.nextBolt = 6; this.timer = 0; this.nextChange = 140;
      this.onThunder = null; this.pending = []; this.cells = []; this.trackT = 30; this.fT = 0; this.cellI = 0;
    }
    set(mode, instant) {
      this.mode = mode;
      if (mode === 'front') { this.idx = 0; this.cells = this.makeFront(); this.fT = 0; this.trackT = 38; }
      else if (mode === 'dynamic') { this.idx = [0, 0, 1, 1, 2, 3][Math.floor(Math.random() * 6)]; this.nextChange = 90 + Math.random() * 90; }
      else this.idx = ORDER.indexOf(mode);
      if (instant) {
        const s = STATES[ORDER[this.idx]];
        this.cover = s.cover; this.rain = s.rain; this.storm = s.storm;
        this.wet = s.rain > 0.02 ? Math.min(1, 0.25 + s.rain * 0.7) : 0;
        this.wind = 2 + 5 * s.cover + 7 * s.storm;
      }
    }
    // a scripted storm front for 'Dry to storm' races: a big cell plus a few lighter ones drift across the circuit (positions in km from the track)
    makeFront() {
      const rnd = (a, b) => a + Math.random() * (b - a), cells = [], dir = rnd(0, 6.283);
      const mk = (I, r, sp, tFringe, miss) => {
        const d0 = r + sp * tFringe, ax = Math.cos(dir), ay = Math.sin(dir), px = -ay, py = ax, off = rnd(-miss, miss);
        return { x: ax * d0 + px * off, y: ay * d0 + py * off, vx: -ax * sp, vy: -ay * sp, r, I, base: I };
      };
      cells.push(mk(0.55, 3.8, rnd(0.016, 0.026), rnd(95, 170), 2.4));      // a lighter shower arrives first
      cells.push(mk(1.0, 7.5, rnd(0.022, 0.034), rnd(270, 420), 1.8));       // the main storm
      if (Math.random() < 0.6) cells.push(mk(0.5, 4.5, rnd(0.02, 0.03), rnd(700, 950), 3));
      return cells;
    }
    // cells for the radar display; other modes show a flat blob that matches the present weather
    radarCells() {
      if (this.mode === 'front') return this.cells;
      const k = this.rain > 0.03 ? Math.min(1, 0.25 + this.rain * 0.8) : 0; return k > 0 ? [{ x: 0, y: 0, vx: 0, vy: 0, r: 11, I: k, base: k }] : [];
    }
    radarText() {
      if (this.mode !== 'front') return this.rain > 0.05 ? (this.storm > 0.5 ? 'STORM OVERHEAD' : 'RAIN OVERHEAD') : 'NO RAIN IN RANGE';
      let eta = 1e9, away = false;
      for (const c of this.cells) {
        const d = Math.hypot(c.x, c.y) || 1e-3, vr = -(c.x * c.vx + c.y * c.vy) / d;
        if (c.base < 0.3) continue;
        if (d < c.r * 0.75) away = away || vr < 0; else if (vr > 0.002) eta = Math.min(eta, (d - c.r * 0.7) / vr);
      }
      const mmss = e => Math.floor(e / 60) + ':' + String(Math.floor(e % 60)).padStart(2, '0');
      if (this.cellI > 0.12) return (this.storm > 0.5 ? 'STORM OVERHEAD' : 'RAIN OVERHEAD') + (eta < 1e8 ? ' · NEXT CELL ' + mmss(eta) : away ? ' · CLEARING' : '');
      if (eta < 1e8) return 'RAIN IN ' + mmss(eta);
      return this.fT > 60 ? 'RADAR CLEAR' : 'SCANNING…';
    }
    get target() { return STATES[ORDER[this.idx]]; }
    get stateName() { return STATES[ORDER[this.idx]].label; }
    get wetLabel() { return this.wet < 0.06 ? 'Dry' : this.wet < 0.3 ? 'Damp' : this.wet < 0.65 ? 'Wet' : 'Flooded'; }
    update(dt, sunStrength) {
      // track temperature follows sun, cloud and wetness slowly
      const ttg = 16 + 30 * sunStrength * (1 - 0.75 * this.cover) - 13 * this.wet + (this.mode === 'front' && this.fT < 200 ? 4 : 0);
      this.trackT += (ttg - this.trackT) * Math.min(1, dt / 70);
      if (this.mode === 'front') {
        this.fT += dt; let m = 0;
        for (const c of this.cells) {
          c.x += c.vx * dt; c.y += c.vy * dt; const d = Math.hypot(c.x, c.y) / c.r, f = d >= 1 ? 0 : d <= 0.35 ? 1 : (1 - d) / 0.65;
          c.I = c.base * f * f * (3 - 2 * f) ; if (c.I > m) m = c.I;
        }
        this.cellI = m; this.idx = m < 0.06 ? 0 : m < 0.14 ? 1 : m < 0.26 ? 2 : m < 0.42 ? 3 : m < 0.78 ? 4 : 5;
      }
      if (this.mode === 'dynamic') {
        this.timer += dt;
        if (this.timer > this.nextChange) {
          this.timer = 0; this.nextChange = 80 + Math.random() * 110;
          const r = Math.random();
          this.idx = clamp(this.idx + (r < 0.38 ? -1 : r < 0.76 ? 1 : 0), 0, 5);
        }
      }
      const s = this.target;
      this.cover += (s.cover - this.cover) * Math.min(1, dt / 38);
      this.rain += (s.rain - this.rain) * Math.min(1, dt / 26);
      this.storm += (s.storm - this.storm) * Math.min(1, dt / 18);
      const wt = 2 + 5 * this.cover + 7 * this.storm;
      this.wind += (wt - this.wind) * Math.min(1, dt / 20);
      this.windDir += Math.sin(performance.now() / 60000) * 0.002 * dt;
      if (this.rain > 0.03) {
        const wt2 = Math.min(1, 0.22 + this.rain * 0.8);
        this.wet += (wt2 - this.wet) * Math.min(1, dt / (this.wet < wt2 ? 16 : 40));
      } else {
        this.wet = Math.max(0, this.wet - dt * (0.004 + 0.010 * sunStrength * (1 - this.cover * 0.8)));
      }
      // lightning
      this.flash = Math.max(0, this.flash - dt * 3.2);
      if (this.storm > 0.6) {
        this.nextBolt -= dt;
        if (this.nextBolt < 0) {
          this.nextBolt = 5 + Math.random() * 12;
          this.flash = 1; this.pending.push({ t: 0.11, f: 0.85 }, { t: 0.26, f: 1 });
          const dist = 0.6 + Math.random() * 3.5;
          setTimeout(() => this.onThunder && this.onThunder(1 / (0.6 + dist)), dist * 1000);
        }
      }
      for (let i = this.pending.length - 1; i >= 0; i--) { this.pending[i].t -= dt; if (this.pending[i].t <= 0) { this.flash = this.pending[i].f; this.pending.splice(i, 1); } }
    }
  }

  // ------------------------------------------------------------------ sky
  const KEYS = [
    [-18, '#01030a', '#04070f'], [-9, '#040918', '#10162b'], [-3, '#121c44', '#4a3552'], [1.5, '#2a4a8e', '#ff9150'],
    [7, '#3874c0', '#ffc690'], [18, '#2f6fca', '#b4d3f2'], [60, '#1d5cc4', '#a2c6ee']
  ];
  const KEYC = KEYS.map(k => [k[0], col(k[1]), col(k[2])]);

  const SKY_VERT = `
    varying vec3 vDir;
    void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }`;
  const SKY_FRAG = `
    precision highp float;
    varying vec3 vDir;
    uniform vec3 uZenith, uHorizon, uSunDir, uSunCol, uMoonDir, uCloudLit, uCloudShade;
    uniform float uCover, uStars, uSunVis, uFlash, uStorm, uTime, uMoonVis;
    uniform vec2 uWind;
    float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
    float hash3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<FBM_OCT;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.1,9.7); a*=.5; } return s; }
    void main(){
      vec3 d = normalize(vDir);
      float h = d.y;
      float hp = clamp(h, 0., 1.);
      vec3 col = mix(uHorizon, uZenith, pow(hp, 0.42));
      if(h < 0.) col = mix(uHorizon, uHorizon*0.55, smoothstep(0., -0.3, h));
      float cl = 1.0 - 0.8*uCover;
      float sd = max(dot(d, uSunDir), 0.);
      col += uSunCol * (pow(sd, 6.)*0.18 + pow(sd, 48.)*0.55) * cl * uSunVis;
      col += uSunCol * smoothstep(0.99965, 0.99985, sd) * 14. * cl * uSunVis;
      // stars and moon
      if(uStars > 0.01 && h > 0.){
        vec3 sp = floor(d*220.); float st = hash3(sp);
        float tw = 0.6+0.4*sin(uTime*2.+st*40.);
        col += vec3(.9,.95,1.) * step(0.9965, st) * tw * uStars * smoothstep(0.02,0.2,h) * (1.-uCover);
      }
      float md = max(dot(d, uMoonDir), 0.);
      col += vec3(.75,.82,1.) * (smoothstep(0.99935, 0.9996, md)*2.2 + pow(md,90.)*0.08) * uMoonVis * (1.-uCover*.9);
      // clouds
      if(h > 0.0){
        vec2 p = d.xz / (h + 0.16) * 1.15 + uWind;
        vec2 q = vec2(fbm(p*0.6 + uTime*0.004), fbm(p*0.6 + 7.3 - uTime*0.003));
        float n = fbm(p + (q-0.5)*0.9);
        float thr = 1.02 - uCover*0.78;
        float dens = smoothstep(thr, thr + 0.2 + 0.1*uCover, n);
        vec2 sdir = normalize(uSunDir.xz + 1e-4) * 0.07;
        float n2 = fbm(p + sdir + (q-0.5)*0.9);
        float lit = clamp(0.62 + (n - n2) * 5.5 + (1.-dens)*0.15, 0., 1.);
        vec3 cc = mix(uCloudShade, uCloudLit, lit);
        cc = mix(cc, uCloudShade*0.7, smoothstep(0.55, 1.0, n)*0.35*uCover);
        float edge = smoothstep(0.0, 0.14, h);
        col = mix(col, cc, dens * edge * (0.96));
        // high thin cirrus
        vec2 p2 = d.xz/(h+0.3)*vec2(0.5,1.8) + uWind*0.5 + 31.;
        float ci = smoothstep(0.52, 0.86, fbm(p2)) * 0.32 * (1.-uCover) * edge;
        col = mix(col, uCloudLit, ci);
      }
      col += vec3(0.75,0.82,1.0) * uFlash * (0.35 + 0.65*hp) * 0.9;
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }`;

  class Sky {
    constructor(renderer, scene, opts) {
      this.renderer = renderer; this.scene = scene; this.q = opts.quality;
      this.uniforms = {
        uZenith: { value: new T3.Color() }, uHorizon: { value: new T3.Color() }, uSunDir: { value: new T3.Vector3(0, 1, 0) },
        uSunCol: { value: new T3.Color() }, uMoonDir: { value: new T3.Vector3(0, -1, 0) }, uCloudLit: { value: new T3.Color() },
        uCloudShade: { value: new T3.Color() }, uCover: { value: 0.2 }, uStars: { value: 0 }, uSunVis: { value: 1 }, uFlash: { value: 0 },
        uStorm: { value: 0 }, uTime: { value: 0 }, uMoonVis: { value: 0 }, uWind: { value: new T3.Vector2() }
      };
      const mat = new T3.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: T3.BackSide, depthWrite: false, depthTest: false, fog: false,
        defines: { FBM_OCT: this.q === 'low' ? 3 : this.q === 'medium' ? 4 : 5 }
      });
      this.mat = mat;
      this.dome = new T3.Mesh(new T3.SphereGeometry(1500, 48, 24), mat);
      this.dome.frustumCulled = false; this.dome.renderOrder = -10;
      scene.add(this.dome);
      this.fogColor = new T3.Color();
      scene.fog = new T3.Fog(0xaaccee, 500, 6000);
      this.sun = new T3.DirectionalLight(0xffffff, 3);
      this.sun.castShadow = this.q !== 'low';
      this.moon = new T3.DirectionalLight(0x8fa8ff, 0);
      this.hemi = new T3.HemisphereLight(0xaaccff, 0x554433, 0.3);
      scene.add(this.sun, this.sun.target, this.moon, this.hemi);
      this.setupShadow();
      // environment capture
      this.envScene = new T3.Scene();
      this.envDome = new T3.Mesh(this.dome.geometry, mat); this.envDome.frustumCulled = false; this.envScene.add(this.envDome);
      this.pmrem = new T3.PMREMGenerator(renderer);
      this.envTex = null; this.envTimer = 99; this.lastEnvKey = '';
      this.hour = 14; this.windOff = new T3.Vector2(Math.random() * 20, Math.random() * 20);
      this.elev = 40; this.az = 3.14; this.sunDir = new T3.Vector3(0, 1, 0); this.sunStrength = 1; this.dayB = 1; this.exposure = 0.9;
      this.lightMul = 1;
    }
    setupShadow() {
      const s = this.sun.shadow, size = this.q === 'high' ? 4096 : 2048;
      s.mapSize.set(size, size);
      const r = this.shR = this.q === 'high' ? 85 : 60; this.shT = 2 * r / size; s.camera.left = -r; s.camera.right = r; s.camera.top = r; s.camera.bottom = -r; s.camera.near = 1; s.camera.far = 400;
      s.bias = -0.00012; s.normalBias = 0.035;
    }
    solar(hour) {
      const lat = 45 * Math.PI / 180, dec = 10 * Math.PI / 180, H = (hour - 12) * 15 * Math.PI / 180;
      const sinE = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
      const E = Math.asin(clamp(sinE, -1, 1));
      const aS = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat));
      const aN = aS + Math.PI; // azimuth from north, clockwise
      return { E, aN };
    }
    update(dt, hour, w, camPos, focus, camVelLen, ahead) {
      this.hour = hour;
      const { E, aN } = this.solar(hour);
      const eDeg = E * 180 / Math.PI; this.elev = eDeg;
      this.sunDir.set(Math.sin(aN) * Math.cos(E), Math.sin(E), -Math.cos(aN) * Math.cos(E)).normalize();
      // palette by elevation
      let k = 0; while (k < KEYC.length - 2 && eDeg > KEYC[k + 1][0]) k++;
      const k0 = KEYC[k], k1 = KEYC[k + 1], f = clamp((eDeg - k0[0]) / (k1[0] - k0[0]), 0, 1);
      const zen = k0[1].clone().lerp(k1[1], f), hor = k0[2].clone().lerp(k1[2], f);
      const cover = w.cover, rainDark = 1 - 0.45 * w.rain - 0.25 * w.storm;
      const dayB = smooth(-7, 12, eDeg); this.dayB = dayB;
      const lum = c => c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      const grZ = new T3.Color().setScalar(lum(zen) * 0.75 * rainDark + 0.004), grH = new T3.Color().setScalar(lum(hor) * 0.85 * rainDark + 0.006);
      const oc = Math.pow(cover, 0.8) * 0.88;
      zen.lerp(grZ, oc); hor.lerp(grH, oc * 0.9);
      this.uniforms.uZenith.value.copy(zen); this.uniforms.uHorizon.value.copy(hor);
      // sun colour
      const sunC = new T3.Color(1, 0.97, 0.9);
      const warm = new T3.Color(1, 0.52, 0.22);
      sunC.lerp(warm, 1 - smooth(1, 22, eDeg));
      const sunVis = smooth(-4, 1, eDeg);
      this.uniforms.uSunCol.value.copy(sunC).multiplyScalar(sunVis * 1.0);
      this.uniforms.uSunVis.value = sunVis;
      this.uniforms.uSunDir.value.copy(this.sunDir);
      const md = new T3.Vector3(-this.sunDir.x * 0.8 + 0.2, Math.max(0.25, -this.sunDir.y * 0.9 + 0.1), -this.sunDir.z * 0.8 + 0.1).normalize();
      this.uniforms.uMoonDir.value.copy(md);
      this.uniforms.uMoonVis.value = smooth(-2, -10, eDeg) * 1;
      this.uniforms.uStars.value = smooth(-4, -13, eDeg);
      // clouds
      const lit = sunC.clone().multiplyScalar(0.55 + 0.5 * sunVis).lerp(new T3.Color(0.85, 0.88, 0.95), 0.35).multiplyScalar(dayB * (1 - 0.35 * cover) * rainDark + 0.012);
      const shade = hor.clone().multiplyScalar(0.55).lerp(lit.clone().multiplyScalar(0.42), 0.5).multiplyScalar(1 - 0.45 * w.storm - 0.15 * cover);
      this.uniforms.uCloudLit.value.copy(lit); this.uniforms.uCloudShade.value.copy(shade);
      this.uniforms.uCover.value = cover; this.uniforms.uStorm.value = w.storm;
      this.uniforms.uFlash.value = w.flash * 0.9;
      // wind drift
      const wv = w.wind * 0.0042 * dt;
      this.windOff.x += Math.sin(w.windDir) * wv; this.windOff.y += Math.cos(w.windDir) * wv;
      this.uniforms.uWind.value.copy(this.windOff);
      this.uniforms.uTime.value += dt;
      this.dome.position.copy(camPos);
      // lights
      this.sunStrength = sunVis * (1 - 0.82 * Math.pow(cover, 1.4));
      const sunI = 3.4 * smooth(-1.5, 9, eDeg) * (1 - 0.84 * Math.pow(cover, 1.3)) * (1 - 0.15 * w.storm);
      this.sun.intensity = sunI;
      this.sun.color.copy(sunC);
      const moonI = 0.55 * smooth(0, -9, eDeg) * (1 - 0.55 * cover);
      this.moon.intensity = moonI;
      { // aim the shadow area ahead of the car, and move it in whole shadow-map pixels so the edges do not crawl
        const f = this.shF = this.shF || new T3.Vector3(), a = this.shA = this.shA || new T3.Vector3(), b = this.shB = this.shB || new T3.Vector3(), L = this.sunDir; f.copy(focus); if (ahead) f.addScaledVector(ahead, this.shR * 0.55);
        a.set(0, 1, 0).cross(L); if (a.lengthSq() < 1e-6) a.set(1, 0, 0); a.normalize(); b.copy(L).cross(a); const ua = f.dot(a), ub = f.dot(b); f.addScaledVector(a, Math.round(ua / this.shT) * this.shT - ua).addScaledVector(b, Math.round(ub / this.shT) * this.shT - ub);
        this.sun.position.copy(f).addScaledVector(L, 200); this.sun.target.position.copy(f); }
      this.moon.position.copy(focus).addScaledVector(md, 160); this.moon.target.position.copy(focus);
      this.sun.castShadow = this.q !== 'low' && sunI > 0.15;
      const flash = w.flash;
      this.hemi.color.copy(zen).lerp(new T3.Color(1, 1, 1), 0.3);
      this.hemi.groundColor.set(0x3a3126).multiplyScalar(0.4 + dayB * 0.8);
      this.hemi.intensity = 0.18 + 0.32 * dayB + 0.15 * cover + flash * 2.2 + (1 - dayB) * 0.1;
      // fog
      const fogC = hor.clone().multiplyScalar(0.97);
      if (flash > 0) fogC.lerp(new T3.Color(0.8, 0.85, 1), flash * 0.4);
      this.fogColor.copy(fogC);
      const fog = this.scene.fog;
      fog.color.copy(fogC);
      const vis = 1 - 0.72 * w.rain - 0.22 * w.storm - 0.15 * cover;
      fog.near = lerp(520, 14, 1 - vis * vis * vis); fog.far = lerp(6500, 330, 1 - vis * vis);
      this.exposure = lerp(1.9, 0.82, dayB) * (1 + (flash > 0 ? 0.0 : 0));
      this.renderer.toneMappingExposure = this.exposure;
      this.lightMul = clamp(dayB * (1 - 0.4 * cover) + 0.12, 0.12, 1.2);
      // environment map refresh
      this.envTimer += dt;
      const key = Math.round(eDeg / 2) + '|' + Math.round(cover * 8) + '|' + Math.round(w.storm * 3);
      if ((this.envTimer > 5 && key !== this.lastEnvKey) || !this.envTex || this.envTimer > 40) this.refreshEnv(key);
      return sunI;
    }
    refreshEnv(key) {
      this.envTimer = 0; this.lastEnvKey = key;
      const saveFog = this.scene.fog;
      const rt = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 4000);
      if (this.envTex) this.envTex.dispose();
      this.envTex = rt.texture;
      this.scene.environment = this.envTex;
    }
  }

  // ------------------------------------------------------------------ rain
  class Rain {
    constructor(scene, quality) {
      this.count = quality === 'high' ? 9000 : quality === 'medium' ? 5000 : 2500;
      const n = this.count, pos = new Float32Array(n * 2 * 3), end = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const x = Math.random(), y = Math.random(), z = Math.random();
        for (let j = 0; j < 2; j++) { const o = (i * 2 + j) * 3; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; end[i * 2 + j] = j; }
      }
      const g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('aEnd', new T3.BufferAttribute(end, 1));
      this.uniforms = {
        uCam: { value: new T3.Vector3() }, uCamVel: { value: new T3.Vector3() }, uBox: { value: new T3.Vector3(46, 30, 46) },
        uTime: { value: 0 }, uWind: { value: new T3.Vector2() }, uFall: { value: 13 }, uLen: { value: 0.9 },
        uOpacity: { value: 0.4 }, uColor: { value: new T3.Color(0.72, 0.78, 0.9) }
      };
      this.mat = new T3.ShaderMaterial({
        uniforms: this.uniforms, transparent: true, depthWrite: false, fog: false,
        vertexShader: `
          attribute float aEnd; uniform vec3 uCam, uCamVel, uBox; uniform vec2 uWind; uniform float uTime, uFall, uLen;
          varying float vA;
          void main(){
            vec3 base = position * uBox;
            vec3 rv = vec3(uWind.x, -uFall, uWind.y);
            vec3 p = mod(base + rv*uTime - uCam, uBox) - uBox*0.5;
            vec3 rel = rv - uCamVel;
            float sp = length(rel);
            p -= (rel/sp) * uLen * aEnd * (sp/uFall);
            vA = (1.0 - aEnd*0.85) * smoothstep(1.2, 5.0, length(p)) * (1.0 - smoothstep(uBox.x*0.28, uBox.x*0.5, length(p.xz)));
            gl_Position = projectionMatrix * viewMatrix * vec4(p + uCam, 1.0);
          }`,
        fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vA; void main(){ gl_FragColor = vec4(uColor, uOpacity*vA); }`
      });
      this.mesh = new T3.LineSegments(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
      scene.add(this.mesh);
      this.t = 0; this.prevCam = new T3.Vector3(); this.camVel = new T3.Vector3(); this.first = true;
    }
    update(dt, cam, w, light) {
      this.t += dt;
      if (this.first) { this.prevCam.copy(cam.position); this.first = false; }
      const v = this.camVel.copy(cam.position).sub(this.prevCam).multiplyScalar(1 / Math.max(dt, 1e-3));
      this.prevCam.copy(cam.position);
      this.uniforms.uCam.value.copy(cam.position);
      this.uniforms.uCamVel.value.lerp(v, 0.3);
      this.uniforms.uTime.value = this.t % 600;
      this.uniforms.uWind.value.set(Math.sin(w.windDir) * w.wind * 0.45, Math.cos(w.windDir) * w.wind * 0.45);
      this.uniforms.uFall.value = 11 + 6 * w.rain;
      this.uniforms.uOpacity.value = 0.22 + 0.3 * w.rain;
      this.uniforms.uColor.value.setScalar(0.35 + 0.65 * light).multiply(new T3.Color(0.9, 0.95, 1.05));
      const k = clamp((w.rain - 0.02) / 0.98, 0, 1);
      this.mesh.visible = k > 0.01;
      this.mesh.geometry.setDrawRange(0, Math.floor(this.count * (0.12 + 0.88 * k)) * 2);
    }
  }

  // ------------------------------------------------------------------ spray / smoke / dust particles
  class Particles {
    constructor(scene, n) {
      this.n = n; this.i = 0;
      this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.maxLife = new Float32Array(n);
      this.fl = new Float32Array(n).fill(0.05); this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.color = new Float32Array(n * 3); this.grow = new Float32Array(n); this.s0 = new Float32Array(n);
      const g = new T3.BufferGeometry();
      this.aPos = new T3.BufferAttribute(this.pos, 3); this.aSize = new T3.BufferAttribute(this.size, 1); this.aAlpha = new T3.BufferAttribute(this.alpha, 1); this.aCol = new T3.BufferAttribute(this.color, 3);
      for (const a of [this.aPos, this.aSize, this.aAlpha, this.aCol]) a.setUsage(T3.DynamicDrawUsage);
      g.setAttribute('position', this.aPos); g.setAttribute('aSize', this.aSize); g.setAttribute('aAlpha', this.aAlpha); g.setAttribute('aCol', this.aCol);
      this.uniforms = { uScale: { value: 600 }, uLight: { value: 1 } };
      this.mat = new T3.ShaderMaterial({
        uniforms: this.uniforms, transparent: true, depthWrite: false, fog: false,
        vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aCol; uniform float uScale; varying float vA; varying vec3 vC;
          void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(aSize*uScale/max(-mv.z,0.5), 1.0, 420.); vA=aAlpha; vC=aCol; }`,
        fragmentShader: `uniform float uLight; varying float vA; varying vec3 vC;
          void main(){ float d = length(gl_PointCoord-0.5)*2.; float a = (1.-smoothstep(0.15,1.0,d))*vA; if(a<0.003) discard; gl_FragColor = vec4(vC*uLight, a); }`
      });
      this.mesh = new T3.Points(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 15;
      scene.add(this.mesh);
    }
    emit(x, y, z, vx, vy, vz, size, grow, life, alpha, r, g, b, floorY) {
      const i = this.i; this.i = (this.i + 1) % this.n; const o = i * 3;
      this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z; this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
      this.life[i] = life; this.maxLife[i] = life; this.s0[i] = size; this.grow[i] = grow; this.alpha[i] = alpha; this.size[i] = size;
      this.color[o] = r; this.color[o + 1] = g; this.color[o + 2] = b; this.fl[i] = floorY == null ? 0.05 : floorY;
    }
    update(dt, light, scaleY) {
      const n = this.n;
      for (let i = 0; i < n; i++) {
        if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
        this.life[i] -= dt; const o = i * 3, t = 1 - this.life[i] / this.maxLife[i];
        this.vel[o + 1] -= 3.0 * dt; const damp = Math.exp(-1.6 * dt);
        this.vel[o] *= damp; this.vel[o + 2] *= damp;
        if (this.vel[o + 1] < -1.5) this.vel[o + 1] = -1.5;
        this.pos[o] += this.vel[o] * dt; this.pos[o + 1] = Math.max(this.fl[i], this.pos[o + 1] + this.vel[o + 1] * dt); this.pos[o + 2] += this.vel[o + 2] * dt;
        this.size[i] = this.s0[i] + this.grow[i] * t;
        this.alpha[i] = this.alpha[i] * (1 - Math.min(1, dt * 1.4 * (0.3 + t)));
      }
      this.aPos.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = this.aCol.needsUpdate = true;
      this.uniforms.uLight.value = light; this.uniforms.uScale.value = scaleY;
    }
  }

  Object.assign(root.AX = root.AX || {}, { col, Weather, Sky, Rain, Particles, WEATHER_ORDER: ORDER, WEATHER_STATES: STATES });
})(typeof window !== 'undefined' ? window : globalThis);
