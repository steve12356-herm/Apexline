/* APEXLINE — procedural audio: engine, wind, tyres, rain, thunder, impacts and a small generative music loop. */
(function (root) {
  'use strict';
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

  class Sound {
    constructor() { this.ac = null; this.mode = 'car'; this.vol = 0.6; this.ready = false; this.musicOn = false; this.step = 0; this.nextT = 0; this.timer = null; }
    init() {
      if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
      try { this.ac = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { return; }
      const ac = this.ac;
      this.master = ac.createGain(); this.master.gain.value = this.vol; this.master.connect(ac.destination);
      this.carBus = ac.createGain(); this.carBus.connect(this.master);
      this.musBus = ac.createGain(); this.musBus.gain.value = 0.0; this.musBus.connect(this.master);
      // noise buffer
      const len = ac.sampleRate * 2, nb = ac.createBuffer(1, len, ac.sampleRate), d = nb.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
      this.noiseBuf = nb;
      const noise = (type, f, q, gain) => {
        const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; const flt = ac.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q || 0.7;
        const g = ac.createGain(); g.gain.value = gain || 0; s.connect(flt); flt.connect(g); g.connect(this.carBus); s.start(0, Math.random()); return { s, flt, g };
      };
      this.wind = noise('bandpass', 700, 0.5, 0); this.tyre = noise('bandpass', 1900, 3.5, 0); this.rainN = noise('highpass', 2200, 0.5, 0);
      this.rough = noise('lowpass', 420, 0.8, 0);
      // engine — modelled on the supplied recording: strong firing-rate fundamental with a bright, raspy upper spectrum,
      // a second slightly detuned bank (the beating seen between ~441/460 Hz), half-order roughness and a noisy 1-5 kHz band.
      const N = 48, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
      for (let n = 1; n <= N; n++) { const w = (n === 1 ? 1.0 : n === 2 ? 0.66 : n === 3 ? 0.5 : n === 4 ? 0.52 : 0.70 / Math.pow(n - 3, 0.5)); im[n] = w * (n % 8 === 0 ? 1.25 : 1); re[n] = 0; }
      this.wave = ac.createPeriodicWave(re, im);
      const mkW = (g) => { const o = ac.createOscillator(); o.setPeriodicWave(this.wave); const og = ac.createGain(); og.gain.value = g; o.connect(og); return { o, og }; };
      this.e1 = mkW(0.55); this.e2 = mkW(0.42); this.e3 = mkW(0.0);
      this.e3.o.setPeriodicWave(ac.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0]), new Float32Array([0, 1, 0.35, 0.5, 0.2])));
      this.e3.og.gain.value = 0.3;
      this.eNoise = noise('bandpass', 2400, 0.55, 0);
      this.eNoise.g.disconnect(); this.engMix = ac.createGain(); this.engMix.gain.value = 1;
      for (const e of [this.e1, this.e2, this.e3]) { e.og.connect(this.engMix); e.o.start(); }
      // amplitude roughness (30-60 Hz flutter seen in the recording's envelope)
      this.flut = ac.createOscillator(); this.flut.frequency.value = 42; this.flutG = ac.createGain(); this.flutG.gain.value = 0.16;
      this.roughGain = ac.createGain(); this.roughGain.gain.value = 0.84; this.flut.connect(this.flutG); this.flutG.connect(this.roughGain.gain); this.flut.start();
      const sh = ac.createWaveShaper(), curve = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const x = i / 1024 - 1; curve[i] = Math.tanh(x * 1.9) * 0.95 + Math.sin(x * 3.1) * 0.04; } sh.curve = curve;
      this.engHP = ac.createBiquadFilter(); this.engHP.type = 'highpass'; this.engHP.frequency.value = 120; this.engHP.Q.value = 0.6;
      this.engLP = ac.createBiquadFilter(); this.engLP.type = 'lowpass'; this.engLP.frequency.value = 9000; this.engLP.Q.value = 0.7;
      this.engBP = ac.createBiquadFilter(); this.engBP.type = 'peaking'; this.engBP.frequency.value = 650; this.engBP.gain.value = 6; this.engBP.Q.value = 0.8;
      this.engBP2 = ac.createBiquadFilter(); this.engBP2.type = 'peaking'; this.engBP2.frequency.value = 2100; this.engBP2.gain.value = 4; this.engBP2.Q.value = 0.9;
      this.engGain = ac.createGain(); this.engGain.gain.value = 0;
      this.engMix.connect(this.roughGain); this.roughGain.connect(sh); sh.connect(this.engHP); this.engHP.connect(this.engBP); this.engBP.connect(this.engBP2); this.engBP2.connect(this.engLP); this.engLP.connect(this.engGain);
      this.eNoise.g.connect(this.engGain); this.engGain.connect(this.carBus);
      this.whine = ac.createOscillator(); this.whine.type = 'sine'; this.whineG = ac.createGain(); this.whineG.gain.value = 0; this.whine.connect(this.whineG); this.whineG.connect(this.carBus); this.whine.start();
      this.lastThr = 0; this.popT = 0;
      this.ready = true; this.setMode(this.mode); this.setVolume(this.vol);
    }
    setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ac.currentTime, 0.05); }
    setMode(m) {
      this.mode = m; if (!this.ready) return; const t = this.ac.currentTime;
      const car = m === 'car' || m === 'both', mus = m === 'music' || m === 'both';
      this.carBus.gain.setTargetAtTime(car ? 1 : 0, t, 0.1);
      this.musBus.gain.setTargetAtTime(mus ? 0.5 : 0, t, 0.3);
      if (mus && !this.musicOn) this.startMusic(); else if (!mus && this.musicOn) this.stopMusic();
    }
    update(st) {
      if (!this.ready || !(this.mode === 'car' || this.mode === 'both')) return;
      const ac = this.ac, t = ac.currentTime, tc = 0.035;
      const rpm = clamp(st.rpm, 6000, 19400), f = rpm / 60 * 4; // V8: four firing pulses per revolution (about 1270 Hz at 19 000 rpm)
      this.e1.o.frequency.setTargetAtTime(f, t, tc); this.e2.o.frequency.setTargetAtTime(f * 1.011, t, tc); this.e3.o.frequency.setTargetAtTime(f * 0.5, t, tc);
      this.flut.frequency.setTargetAtTime(30 + rpm / 19000 * 55, t, 0.1);
      const run = st.active ? 1 : 0.35, rr = rpm / 19000;
      this.engGain.gain.setTargetAtTime((0.05 + 0.16 * st.thr + 0.05 * rr) * run * 0.8, t, 0.05);
      this.engLP.frequency.setTargetAtTime(3600 + rpm * 0.34 + st.thr * 3400, t, 0.05);
      this.engBP.frequency.setTargetAtTime(520 + rpm * 0.045, t, 0.1); this.engBP2.frequency.setTargetAtTime(1500 + rpm * 0.16, t, 0.1);
      this.eNoise.g.gain.setTargetAtTime((0.012 + 0.07 * st.thr * rr) * run, t, 0.05); this.eNoise.flt.frequency.setTargetAtTime(2200 + rpm * 0.28, t, 0.06);
      this.e3.og.gain.setTargetAtTime(0.18 + 0.2 * (1 - st.thr), t, 0.08);
      this.whine.frequency.setTargetAtTime(f * 6, t, tc); this.whineG.gain.setTargetAtTime((0.002 + 0.018 * st.thr * rr * rr) * run, t, 0.06); // thin scream on top of the firing note
      // overrun crackle on lift-off
      if (this.lastThr > 0.5 && st.thr < 0.15 && rpm > 9000 && st.active) this.popT = t + 0.9; this.lastThr = st.thr;
      if (t < this.popT && Math.random() < 0.28) this.pop(rpm);
      this.wind.g.gain.setTargetAtTime(Math.pow(st.speed / 95, 2) * 0.2 + 0.004, t, 0.1); this.wind.flt.frequency.setTargetAtTime(400 + st.speed * 9, t, 0.1);
      this.tyre.g.gain.setTargetAtTime(clamp((Math.abs(st.slip) - 0.07) * 1.8, 0, 0.16) * clamp(st.speed / 20, 0, 1) * (st.grass ? 0 : 1), t, 0.04);
      this.tyre.flt.frequency.setTargetAtTime(1500 + Math.abs(st.slip) * 1500 + st.speed * 3, t, 0.08);
      this.rainN.g.gain.setTargetAtTime(st.rain * 0.09 * (st.inside ? 0.7 : 1), t, 0.3);
      this.rough.g.gain.setTargetAtTime(clamp(st.rough, 0, 1) * clamp(st.speed / 40, 0, 1) * 0.28, t, 0.05);
    }
    pop(rpm) {
      const ac = this.ac, t = ac.currentTime, s = ac.createBufferSource(); s.buffer = this.noiseBuf; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500 + Math.random() * 900; f.Q.value = 1.2; const g = ac.createGain();
      g.gain.setValueAtTime(0.28 + Math.random() * 0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07 + Math.random() * 0.05); s.connect(f); f.connect(g); g.connect(this.carBus); s.start(t, Math.random()); s.stop(t + 0.14);
    }
    thunder(k) {
      if (!this.ready || this.mode === 'off' || this.mode === 'music') return;
      const ac = this.ac, t = ac.currentTime, s = ac.createBufferSource(); s.buffer = this.noiseBuf; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 280; const g = ac.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9 * k, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
      f.frequency.exponentialRampToValueAtTime(70, t + 3); s.connect(f); f.connect(g); g.connect(this.carBus); s.start(t, Math.random()); s.stop(t + 3.4);
    }
    impact(v) {
      if (!this.ready || this.mode === 'off' || this.mode === 'music') return;
      const ac = this.ac, t = ac.currentTime, s = ac.createBufferSource(); s.buffer = this.noiseBuf; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; const g = ac.createGain();
      const a = clamp(v / 40, 0.12, 1); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); s.connect(f); f.connect(g); g.connect(this.carBus); s.start(t, Math.random()); s.stop(t + 0.55);
    }
    beep(freq, dur, vol) {
      if (!this.ready) return; const ac = this.ac, t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + (dur || 0.15)); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + (dur || 0.15) + 0.02);
    }
    // ---- music: simple minor-key electronic loop, scheduled ahead of time
    startMusic() { if (!this.ready || this.musicOn) return; this.musicOn = true; this.step = 0; this.nextT = this.ac.currentTime + 0.1; this.timer = setInterval(() => this.schedule(), 40); }
    stopMusic() { this.musicOn = false; clearInterval(this.timer); }
    schedule() {
      const ac = this.ac; if (!ac) return; const spb = 60 / 118, sx = spb / 4;
      while (this.nextT < ac.currentTime + 0.25) {
        const st = this.step, t = this.nextT, bar = Math.floor(st / 16) % 4, s16 = st % 16;
        const roots = [57, 53, 48, 55], root = roots[bar];
        if (s16 % 4 === 0) this.kick(t);
        if (s16 % 4 === 2) this.hat(t, 0.5); else if (s16 % 2 === 1) this.hat(t, 0.18);
        if (s16 === 4 || s16 === 12) this.snare(t);
        const bass = [0, 0, 12, 0, 0, 7, 0, 12, 0, 0, 12, 0, 5, 0, 7, 0][s16];
        if ([0, 3, 6, 7, 10, 12, 14].includes(s16)) this.bassNote(t, root - 24 + bass, sx * 1.8);
        if (s16 === 0) this.pad(t, root, bar, spb * 4);
        if ([0, 3, 6, 8, 11, 14].includes(s16) && (Math.floor(st / 64) % 2 === 1)) this.lead(t, root + 12 + [0, 3, 7, 10, 7, 3][([0, 3, 6, 8, 11, 14].indexOf(s16)) % 6], sx * 1.5);
        this.step++; this.nextT += sx;
      }
    }
    _env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
    kick(t) { const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); o.connect(g); g.connect(this.musBus); o.start(t); o.stop(t + 0.3); }
    hat(t, v) { const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noiseBuf; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = ac.createGain(); g.gain.setValueAtTime(0.22 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); s.connect(f); f.connect(g); g.connect(this.musBus); s.start(t, Math.random()); s.stop(t + 0.06); }
    snare(t) { const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noiseBuf; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; const g = ac.createGain(); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); s.connect(f); f.connect(g); g.connect(this.musBus); s.start(t, Math.random()); s.stop(t + 0.2); }
    bassNote(t, n, d) { const ac = this.ac, o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = 440 * Math.pow(2, (n - 69) / 12); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(180, t + d); this._env(g, t, 0.005, d, 0.28); o.connect(f); f.connect(g); g.connect(this.musBus); o.start(t); o.stop(t + d + 0.05); }
    pad(t, root, bar, d) { const ac = this.ac, chord = bar % 2 ? [0, 3, 7, 10] : [0, 3, 7, 12]; for (const iv of chord) for (const det of [-6, 6]) { const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = 440 * Math.pow(2, (root + iv - 69) / 12); o.detune.value = det; f.type = 'lowpass'; f.frequency.value = 1100; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.04, t + d * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + d); o.connect(f); f.connect(g); g.connect(this.musBus); o.start(t); o.stop(t + d + 0.05); } }
    lead(t, n, d) { const ac = this.ac, o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'square'; o.frequency.value = 440 * Math.pow(2, (n - 69) / 12); f.type = 'lowpass'; f.frequency.value = 2400; this._env(g, t, 0.005, d, 0.07); o.connect(f); f.connect(g); g.connect(this.musBus); o.start(t); o.stop(t + d + 0.05); }
  }
  (root.AX = root.AX || {}).Sound = Sound;
})(typeof window !== 'undefined' ? window : globalThis);
