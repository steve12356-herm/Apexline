/* APEXLINE — menu, HUD helpers, analysis chart, key-binding editor. */
(function (root) {
  'use strict';
  const AX = root.AX, S = AX.S, $ = id => document.getElementById(id);
  const UI = AX.UI = {};
  const refreshers = [];
  const G = (fn, ...a) => { try { AX.G && AX.G[fn] && AX.G[fn](...a); } catch (e) { console.error(e); } };

  UI.fmt = function (t) { if (t == null || !isFinite(t)) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3); };
  UI.fmtShort = function (t) { return t == null ? '—' : (t < 0 ? '-' : '+') + Math.abs(t).toFixed(3); };

  function chips(id, items, get, set) {
    const el = $(id); el.innerHTML = '';
    items.forEach(it => {
      const b = document.createElement('button'); b.className = 'chip'; b.innerHTML = it.label + (it.sub ? '<small>' + it.sub + '</small>' : ''); b._v = it.v;
      b.onclick = () => { set(it.v); AX.save(); refresh(); }; el.appendChild(b);
    });
    const refresh = () => [...el.children].forEach(b => b.classList.toggle('on', get() === b._v));
    refresh(); refreshers.push(refresh); return refresh;
  }

  UI.drawTrackMini = function (cv, T, o) {
    o = o || {}; const g = cv.getContext('2d'), W = cv.width, H = cv.height, pad = o.pad || 14, b = T.bounds;
    const sc = Math.min((W - pad * 2) / (b.maxx - b.minx), (H - pad * 2) / (b.maxy - b.miny));
    const ox = (W - (b.maxx - b.minx) * sc) / 2, oy = (H - (b.maxy - b.miny) * sc) / 2;
    const X = x => ox + (x - b.minx) * sc, Y = y => H - (oy + (y - b.miny) * sc);
    g.clearRect(0, 0, W, H); g.lineJoin = 'round'; g.lineCap = 'round';
    for (const [lw, c] of [[o.w1 || 9, 'rgba(255,255,255,.14)'], [o.w2 || 4, o.color || '#e8ecf4']]) {
      g.lineWidth = lw; g.strokeStyle = c; g.beginPath(); for (let i = 0; i <= T.N; i += 3) { const k = i % T.N; i ? g.lineTo(X(T.x[k]), Y(T.y[k])) : g.moveTo(X(T.x[k]), Y(T.y[k])); } g.closePath(); g.stroke();
    }
    if (T.drs && o.drs !== false) { // DRS zones in green
      g.strokeStyle = '#38e08a'; g.lineWidth = (o.w2 || 4) * 0.95;
      for (const z of T.drs) { g.beginPath(); let k = z.i0, first = true, guard = 0; while (guard++ < T.N) { first ? g.moveTo(X(T.x[k]), Y(T.y[k])) : g.lineTo(X(T.x[k]), Y(T.y[k])); first = false; if (k === z.i1) break; k = (k + 1) % T.N; } g.stroke(); }
    }
    // start line
    g.fillStyle = '#ff5a2c'; g.beginPath(); g.arc(X(T.x[0]), Y(T.y[0]), (o.w2 || 4) * 0.9, 0, 6.3); g.fill();
    return { X, Y };
  };

  UI.init = function () {
    // ---------------- tabs
    const tabs = [['session', 'SESSION'], ['conditions', 'CONDITIONS'], ['car', 'CAR'], ['settings', 'SETTINGS'], ['controls', 'CONTROLS'], ['help', 'HELP']];
    const nav = $('tabs'); nav.innerHTML = '';
    tabs.forEach(([id, label], i) => {
      const b = document.createElement('button'); b.textContent = label; b.dataset.tab = id; b.onclick = () => UI.tab(id); nav.appendChild(b);
    });
    UI.tab = (id) => { document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === id)); document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === id)); $('tabBody').scrollTop = 0; };
    UI.tab('session');

    // ---------------- session
    chips('modes', [{ v: 'tt', label: '<b>TIME TRIAL</b>', sub: 'Chase lap times' }, { v: 'race', label: '<b>RACE</b>', sub: 'Grid start vs AI' }, { v: 'free', label: '<b>FREE DRIVE</b>', sub: 'No timing' }], () => S.mode, v => { S.mode = v; UI.syncSession(); });
    chips('lapsChips', [3, 5, 10, 20].map(n => ({ v: n, label: n + ' laps' })), () => S.laps, v => S.laps = v);
    chips('ghostChips', [{ v: 'best', label: 'Your best', sub: 'Replay of your fastest lap' }, { v: 'ref', label: 'Reference', sub: 'Pace car on the ideal line' }, { v: 'off', label: 'Off' }], () => S.ghost, v => S.ghost = v);
    UI.syncSession = () => { $('lapsRow').classList.toggle('hide', S.mode !== 'race'); $('ghostRow').classList.toggle('hide', S.mode !== 'tt'); };
    const cc = $('circuits'); cc.innerHTML = '';
    AX.TRACKS.forEach((T, i) => {
      const d = document.createElement('div'); d.className = 'cc'; const cv = document.createElement('canvas'); cv.width = 300; cv.height = 140;
      d.appendChild(cv); d.insertAdjacentHTML('beforeend', `<b>${T.name.toUpperCase()}</b><em>${(T.L / 1000).toFixed(2)} KM · ${T.drs.length} DRS ZONE${T.drs.length > 1 ? 'S' : ''}</em><span>${T.blurb}</span>`);
      d.onclick = () => { S.circuit = i; AX.save(); refreshC(); }; cc.appendChild(d); UI.drawTrackMini(cv, T, { color: '#e8ecf4', w1: 12, w2: 5 });
    });
    const refreshC = () => [...cc.children].forEach((d, i) => d.classList.toggle('on', i === S.circuit)); refreshC(); refreshers.push(refreshC);

    // ---------------- conditions
    chips('wxChips', [['clear', 'Clear'], ['partly', 'Partly cloudy'], ['overcast', 'Overcast'], ['drizzle', 'Light rain'], ['rain', 'Heavy rain'], ['storm', 'Thunderstorm'], ['dynamic', 'Dynamic']].map(([v, label]) => ({ v, label })), () => S.weather, v => { S.weather = v; G('applyConditions', true); });
    const hr = $('hourR'), fmtH = h => { const hh = Math.floor(h) % 24, mm = Math.floor((h - Math.floor(h)) * 60); return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); };
    hr.value = S.hour; $('hourV').textContent = fmtH(S.hour);
    hr.oninput = () => { S.hour = parseFloat(hr.value); $('hourV').textContent = fmtH(S.hour); G('setHour', S.hour); };
    hr.onchange = () => AX.save();
    UI.syncHour = () => { hr.value = ((S.hour % 24) + 24) % 24; $('hourV').textContent = fmtH(S.hour); };
    chips('hourChips', [[6.2, 'Sunrise'], [9, 'Morning'], [12.5, 'Midday'], [16, 'Afternoon'], [18.4, 'Golden hour'], [19.3, 'Dusk'], [23, 'Night']].map(([v, label]) => ({ v, label })), () => -1, v => { S.hour = v; UI.syncHour(); G('setHour', v); });
    chips('flowChips', [[0, 'Frozen'], [1, 'Real time'], [30, '30×'], [120, '120×'], [600, '600×']].map(([v, label]) => ({ v, label })), () => S.flow, v => S.flow = v);

    // ---------------- car
    const cp = $('colP'), cs = $('colS'), no = $('carNo'); cp.value = S.car.primary; cs.value = S.car.secondary; no.value = S.car.number;
    cp.oninput = () => { S.car.primary = cp.value; G('applyLivery'); }; cs.oninput = () => { S.car.secondary = cs.value; G('applyLivery'); };
    no.onchange = () => { S.car.number = Math.max(0, Math.min(99, parseInt(no.value) || 0)); G('applyLivery'); AX.save(); }; cp.onchange = cs.onchange = () => AX.save();
    chips('styleChips', [['Stripe', 0], ['Split', 1], ['Chevron', 2], ['Solid', 3]].map(([label, v]) => ({ v, label })), () => S.car.style, v => { S.car.style = v; G('applyLivery'); });
    chips('tyreChips', [{ v: 'soft', label: '<b style="color:#ff5964">SOFT</b>', sub: 'Most grip · wears fastest' }, { v: 'medium', label: '<b style="color:#f6c51b">MEDIUM</b>', sub: 'Balanced' }, { v: 'hard', label: '<b style="color:#f2f2f2">HARD</b>', sub: 'Least grip · lasts longest' }, { v: 'inter', label: '<b style="color:#38e08a">INTERMEDIATE</b>', sub: 'Damp / light rain' }, { v: 'wet', label: '<b style="color:#5b9bff">FULL WET</b>', sub: 'Heavy rain' }], () => S.car.tyre, v => { S.car.tyre = v; G('applyLivery'); G('fitTyres', true); });
    chips('wearChips', [{ v: true, label: 'On' }, { v: false, label: 'Off' }], () => S.wear, v => { S.wear = v; });
    chips('dmgChips', [{ v: true, label: 'On' }, { v: false, label: 'Off' }], () => S.damage, v => { S.damage = v; });
    $('btnFit').onclick = () => G('fitTyres', false, true);
    chips('drsChips', [{ v: 'toggle', label: 'Press to toggle' }, { v: 'hold', label: 'Hold to keep open' }], () => S.drsMode, v => S.drsMode = v);
    chips('assistChips', [{ v: 'pro', label: 'Pro', sub: 'No aids' }, { v: 'standard', label: 'Standard', sub: 'TC + ABS' }, { v: 'full', label: 'Full', sub: 'TC + ABS + stability' }], () => S.assist, v => S.assist = v);
    chips('gearChips', [{ v: false, label: 'Automatic' }, { v: true, label: 'Manual', sub: 'Paddles' }], () => S.manual, v => S.manual = v);

    // ---------------- settings
    chips('gfxChips', [{ v: 'high', label: 'High', sub: 'Shadows, dense scenery' }, { v: 'medium', label: 'Medium' }, { v: 'low', label: 'Low · Chromebook', sub: 'No shadows' }], () => S.gfx, v => { S.gfx = v; G('applyGfx'); });
    chips('sndChips', [{ v: 'off', label: 'Off' }, { v: 'car', label: 'Car sounds' }, { v: 'music', label: 'Music' }, { v: 'both', label: 'Car + music' }], () => S.sound, v => { S.sound = v; G('applySound'); });
    const vol = $('volR'); vol.value = S.vol; $('volV').textContent = Math.round(S.vol * 100) + '%';
    vol.oninput = () => { S.vol = parseFloat(vol.value); $('volV').textContent = Math.round(S.vol * 100) + '%'; G('applySound'); }; vol.onchange = () => AX.save();
    chips('unitChips', [{ v: 'kmh', label: 'km/h' }, { v: 'mph', label: 'mph' }], () => S.units, v => S.units = v);
    chips('shakeChips', [{ v: true, label: 'On' }, { v: false, label: 'Off' }], () => S.shake, v => S.shake = v);
    chips('mirChips', [{ v: false, label: 'Off' }, { v: true, label: 'On' }], () => S.mirror, v => S.mirror = v);
    chips('lbChips', [{ v: 'hold', label: 'Hold key' }, { v: 'toggle', label: 'Toggle' }], () => S.lookMode, v => S.lookMode = v);
    chips('lineChips', [{ v: true, label: 'On' }, { v: false, label: 'Off' }], () => S.line, v => { S.line = v; G('applyLine'); });
    const hudEl = $('hudChips'); hudEl.innerHTML = '';
    [['timing', 'Timing'], ['delta', 'Delta'], ['gauge', 'Speed & gear'], ['pedals', 'Pedals'], ['map', 'Mini-map'], ['weather', 'Weather'], ['tower', 'Race tower'], ['hints', 'Key hints']].forEach(([k, label]) => {
      const b = document.createElement('button'); b.className = 'chip'; b.textContent = label; b.onclick = () => { S.hud[k] = !S.hud[k]; AX.save(); rf(); UI.applyHud(); }; hudEl.appendChild(b);
      const rf = () => b.classList.toggle('on', !!S.hud[k]); rf(); refreshers.push(rf);
    });
    const hs = $('hudScale'); hs.value = S.hudScale; $('hudScaleV').textContent = Math.round(S.hudScale * 100) + '%';
    hs.oninput = () => { S.hudScale = parseFloat(hs.value); $('hudScaleV').textContent = Math.round(S.hudScale * 100) + '%'; UI.applyHud(); }; hs.onchange = () => AX.save();

    // ---------------- controls table
    UI.buildBinds();
    $('btnResetBinds').onclick = () => { AX.resetBinds(); UI.buildBinds(); UI.hints(); };
    UI.syncSession(); UI.applyHud(); UI.hints();
    $('btnResume').onclick = () => G('resume');
    $('btnStart').onclick = () => G('start');
  };

  // ---------------- key binding editor
  let listening = null;
  UI.buildBinds = function () {
    const t = $('binds'); t.innerHTML = '';
    AX.ACTIONS.forEach(([id, label]) => {
      const tr = document.createElement('tr'); tr.innerHTML = `<td>${label}</td><td></td>`; const td = tr.children[1];
      for (let slot = 0; slot < 2; slot++) {
        const b = document.createElement('span'); b.className = 'kb'; b.textContent = AX.keyLabel(S.binds[id][slot]); b.title = 'Click, then press a key · right-click to clear';
        b.onclick = () => { if (listening) listening.el.classList.remove('listen'); listening = { id, slot, el: b }; b.classList.add('listen'); b.textContent = 'press key…'; };
        b.oncontextmenu = e => { e.preventDefault(); S.binds[id][slot] = ''; AX.save(); UI.buildBinds(); UI.hints(); };
        td.appendChild(b);
      }
      t.appendChild(tr);
    });
  };
  root.addEventListener('keydown', e => {
    if (!listening) return;
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape' && listening.id !== 'pause') { listening = null; UI.buildBinds(); return; }
    const { id, slot } = listening; listening = null;
    for (const k in S.binds) for (let s = 0; s < 2; s++) if (S.binds[k][s] === e.code) S.binds[k][s] = '';
    S.binds[id][slot] = e.code; AX.save(); UI.buildBinds(); UI.hints();
  }, true);
  UI.isBinding = () => !!listening;

  // ---------------- HUD helpers
  UI.applyHud = function () {
    document.querySelectorAll('[data-hud]').forEach(el => el.classList.toggle('off', S.hud[el.dataset.hud] === false));
    $('hud').style.setProperty('--hs', S.hudScale);
    if (UI.onHud) UI.onHud();
  };
  UI.hints = function () {
    const k = a => '<b>' + AX.keyLabel(S.binds[a][0] || S.binds[a][1]) + '</b>';
    $('hints').innerHTML = `${k('throttle')}${k('brake')} gas/brake &nbsp; ${k('left')}${k('right')} steer<br>${k('camera')} camera &nbsp; ${k('lookBack')} look behind<br>${k('reset')} reset &nbsp; ${k('line')} line &nbsp; ${k('ghost')} ghost<br>${k('drs')} DRS &nbsp; ${k('analysis')} analysis &nbsp; ${k('pause')} menu`;
  };
  UI.toast = function (text, cls, ms) {
    const d = document.createElement('div'); d.className = 'toast ' + (cls || ''); d.textContent = text; $('toasts').appendChild(d);
    while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
    setTimeout(() => { d.style.transition = 'opacity .4s'; d.style.opacity = 0; setTimeout(() => d.remove(), 450); }, ms || 2600);
  };
  let msgTimer = 0;
  UI.msg = function (big, sub, cls, ms) {
    const m = $('msg'); m.textContent = big || ''; m.className = cls || ''; $('sub').textContent = sub || ''; clearTimeout(msgTimer);
    if (ms) msgTimer = setTimeout(() => { m.textContent = ''; $('sub').textContent = ''; }, ms);
  };
  UI.refreshAll = () => refreshers.forEach(f => f());

  // ---------------- lap analysis chart
  UI.drawAnalysis = function (cur, best, bins, L, fmtSpeed, sectors) {
    const cv = $('anaChart'), g = cv.getContext('2d'), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    const arr = a => a ? Array.from(a) : null, vMax = 100;
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1; g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '20px Rajdhani, sans-serif';
    for (let k = 0; k <= 4; k++) { const y = H - 20 - (H - 40) * k / 4; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.fillText(Math.round(fmtSpeed(vMax * k / 4)), 6, y - 4); }
    for (let k = 1; k < 3; k++) { const x = W * k / 3; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    const plot = (a, color) => {
      if (!a) return; g.strokeStyle = color; g.lineWidth = 3; g.beginPath(); let st = false;
      for (let i = 0; i < bins; i++) { if (!(a[i] > 0)) continue; const x = i / (bins - 1) * W, y = H - 20 - (H - 40) * Math.min(1, a[i] / vMax); st ? g.lineTo(x, y) : g.moveTo(x, y); st = true; } g.stroke();
    };
    plot(arr(best), '#b46bff'); plot(arr(cur), '#ff5a2c');
    g.fillStyle = '#ff5a2c'; g.fillRect(W - 250, 10, 14, 4); g.fillStyle = '#e8ecf4'; g.fillText('This lap', W - 228, 18);
    g.fillStyle = '#b46bff'; g.fillRect(W - 130, 10, 14, 4); g.fillStyle = '#e8ecf4'; g.fillText('Best', W - 108, 18);
  };
  UI.showResults = function (title, rows, meIdx) {
    $('resTitle').textContent = title;
    $('resList').innerHTML = rows.map((r, i) => `<div class="row ${i === meIdx ? 'me' : ''}"><em>${i + 1}</em>${r.name}<u>${r.t}</u></div>`).join('');
    $('results').classList.remove('hide');
  };
  document.addEventListener('click', e => { const c = e.target.closest && e.target.closest('[data-close]'); if (c) $(c.dataset.close).classList.add('hide'); });
})(typeof window !== 'undefined' ? window : globalThis);
