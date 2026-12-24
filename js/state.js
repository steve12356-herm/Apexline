/* APEXLINE — settings, persistence and key bindings. */
(function (root) {
  'use strict';
  const AX = root.AX = root.AX || {};
  const DEFAULT_BINDS = {
    throttle: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
    shiftUp: ['KeyE', ''], shiftDown: ['KeyQ', ''], lookBack: ['KeyB', 'KeyV'], lookLeft: ['KeyZ', ''], lookRight: ['KeyX', ''],
    camera: ['KeyC', ''], camPrev: ['', ''], reset: ['KeyR', ''], restart: ['KeyT', ''], line: ['KeyL', ''], ghost: ['KeyG', ''],
    analysis: ['KeyN', ''], hud: ['KeyH', ''], pause: ['Escape', 'KeyP'],
    item: ['KeyJ', 'KeyU'], drs: ['Space', 'KeyF'], ers: ['KeyE', 'ShiftRight'], tyreNext: ['KeyY', ''], pit: ['KeyI', '']
  };
  const ACTIONS = [
    ['throttle', 'Accelerate'], ['brake', 'Brake / reverse'], ['left', 'Steer left'], ['right', 'Steer right'], ['shiftUp', 'Shift up (manual)'], ['shiftDown', 'Shift down (manual)'],
    ['lookBack', 'Look behind'], ['lookLeft', 'Look left'], ['lookRight', 'Look right'], ['camera', 'Next camera'], ['camPrev', 'Previous camera'], ['reset', 'Recover to track (press twice: restart session)'],
    ['restart', 'Restart session'], ['line', 'Racing line on/off'], ['ghost', 'Cycle ghost'], ['analysis', 'Lap analysis'], ['hud', 'Show / hide HUD'], ['drs', 'DRS (open / close rear wing)'], ['ers', 'Battery boost (hold)'], ['tyreNext', 'Next tyre compound'], ['pit', 'Box this lap (stop in your pit box)'], ['item', 'Use power-up'], ['pause', 'Menu / pause']
  ];
  const DEFAULTS = {
    mode: 'tt', circuit: 0, laps: 5, ghost: 'best', weather: 'clear', hour: 14, flow: 0,
    car: { primary: '#d8261f', secondary: '#f2f2f2', style: 0, number: 7, tyre: 'medium' },
    assist: 'standard', manual: false, gfx: 'high', fxRefl: true, fxAO: true, sound: 'car', vol: 0.6, units: 'kmh', shake: true, mirror: false, lookMode: 'hold', line: true, drsMode: 'toggle', wear: true, damage: true, powerups: false, mpName: '',
    season: 2026, fieldMax: 22, driver: '', setup: { preset: 'balanced', fw: 0.5, rw: 0.5, fwType: 'loaded', rwType: 'conv', drsAct: 'trail', fd: 0, g: [0, 0, 0, 0, 0, 0, 0, 0], bb: 0.58, bp: 1.0 }, radar: true,
    cam: 0, hud: { timing: true, map: true, weather: true, gauge: true, pedals: true, delta: true, tower: true, hints: true }, hudScale: 1
  };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function merge(dst, src) { for (const k in src) { if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object') merge(dst[k], src[k]); else dst[k] = src[k]; } return dst; }
  const S = clone(DEFAULTS); S.binds = clone(DEFAULT_BINDS);
  try { const raw = localStorage.getItem('apexline.v1'); if (raw) { const o = JSON.parse(raw); merge(S, o); for (const k in DEFAULT_BINDS) if (!Array.isArray(S.binds[k])) S.binds[k] = DEFAULT_BINDS[k].slice(); } } catch (e) { }
  if (S.car.tyre === 'slick') S.car.tyre = 'medium';
  if (['soft', 'medium', 'hard', 'inter', 'wet'].indexOf(S.car.tyre) < 0) S.car.tyre = 'medium';
  if (!(S.circuit >= 0 && S.circuit < 34)) S.circuit = 0;
  AX.S = S; AX.DEFAULTS = DEFAULTS; AX.DEFAULT_BINDS = DEFAULT_BINDS; AX.ACTIONS = ACTIONS;
  AX.save = function () { try { localStorage.setItem('apexline.v1', JSON.stringify(S)); } catch (e) { } };
  AX.resetBinds = function () { S.binds = clone(DEFAULT_BINDS); AX.save(); };
  AX.keyLabel = function (c) {
    if (!c) return '—';
    const m = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Escape: 'Esc', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', Enter: 'Enter', Backspace: 'Bksp', Tab: 'Tab', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\' };
    if (m[c]) return m[c]; if (c.startsWith('Key')) return c.slice(3); if (c.startsWith('Digit')) return c.slice(5); if (c.startsWith('Numpad')) return 'Num' + c.slice(6); return c;
  };
  // best-lap storage per circuit. Real circuits moved to their true start line in update 7, so older laps there no longer compare
  const bestKey = id => 'apexline.' + ((AX.REAL_CIRCUITS || []).some(c => c.id === id) ? 'best3.' : 'best2.') + id;
  AX.loadBest = function (id) { try { const r = localStorage.getItem(bestKey(id)); return r ? JSON.parse(r) : null; } catch (e) { return null; } };
  AX.saveBest = function (id, obj) { try { localStorage.setItem(bestKey(id), JSON.stringify(obj)); } catch (e) { } };
})(typeof window !== 'undefined' ? window : globalThis);
