/* APEXLINE — real-world team and driver names as a data set for the AI field, with skill ratings.
   Names are used only as labels. There are no logos or likenesses, and the colours are generic.
   Ratings (0-100) and the car-strength numbers are my own gameplay approximations, not official data. */
(function (root) {
  'use strict';
  const AX = root.AX = root.AX || {};
  // d(name, code, number, pace, consistency, wet, aggression, experience-years)
  const d = (n, c, no, pace, cons, wet, agg, exp) => ({ n, c, no, pace, cons, wet, agg, exp });
  const T = (id, name, short, c1, c2, car, drs, fw, rw, drivers) => ({ id, name, short, c1, c2, car, drs, fw, rw, drivers });

  const D = {
    NOR: d('Lando Norris', 'NOR', 4, 95, 90, 88, 72, 7), PIA: d('Oscar Piastri', 'PIA', 81, 94, 93, 86, 70, 3),
    LEC: d('Charles Leclerc', 'LEC', 16, 95, 84, 90, 76, 8), HAM: d('Lewis Hamilton', 'HAM', 44, 91, 94, 97, 70, 19),
    VER: d('Max Verstappen', 'VER', 33, 99, 97, 98, 84, 11), TSU: d('Yuki Tsunoda', 'TSU', 22, 84, 72, 78, 76, 5), HAD: d('Isack Hadjar', 'HAD', 6, 83, 79, 78, 70, 2),
    RUS: d('George Russell', 'RUS', 63, 92, 92, 88, 70, 7), ANT: d('Kimi Antonelli', 'ANT', 12, 86, 78, 82, 72, 2),
    ALO: d('Fernando Alonso', 'ALO', 14, 91, 96, 95, 80, 23), STR: d('Lance Stroll', 'STR', 76, 72, 74, 76, 62, 9),
    GAS: d('Pierre Gasly', 'GAS', 10, 86, 88, 85, 68, 9), COL: d('Franco Colapinto', 'COL', 43, 78, 68, 72, 70, 2),
    ALB: d('Alexander Albon', 'ALB', 23, 87, 91, 86, 65, 6), SAI: d('Carlos Sainz', 'SAI', 55, 88, 93, 87, 66, 11),
    LAW: d('Liam Lawson', 'LAW', 30, 80, 70, 75, 73, 2), LIN: d('Arvid Lindblad', 'LIN', 41, 76, 66, 68, 70, 0),
    HUL: d('Nico Hulkenberg', 'HUL', 27, 85, 91, 92, 62, 14), BOR: d('Gabriel Bortoleto', 'BOR', 5, 79, 73, 72, 66, 1),
    OCO: d('Esteban Ocon', 'OCO', 31, 84, 82, 83, 74, 9), BEA: d('Oliver Bearman', 'BEA', 87, 82, 78, 77, 72, 1),
    PER: d('Sergio Perez', 'PER', 11, 82, 76, 86, 64, 14), BOT: d('Valtteri Bottas', 'BOT', 77, 83, 86, 80, 62, 13)
  };

  AX.SEASONS = {
    2025: [
      T('mcl', 'McLaren', 'MCL', '#ff8000', '#101216', 99, 'trail', 'outwash', 'conv', [D.NOR, D.PIA]),
      T('fer', 'Ferrari', 'FER', '#d8121c', '#f4f4f4', 96, 'center', 'loaded', 'spoon', [D.LEC, D.HAM]),
      T('rbr', 'Red Bull Racing', 'RBR', '#17285f', '#e10a1c', 96, 'trail', 'outwash', 'conv', [D.VER, D.TSU]),
      T('mer', 'Mercedes', 'MER', '#c9ced6', '#00c7b2', 95, 'trail', 'outwash', 'conv', [D.RUS, D.ANT]),
      T('wil', 'Williams', 'WIL', '#0a4fe0', '#f4f4f4', 88, 'trail', 'loaded', 'conv', [D.ALB, D.SAI]),
      T('rb', 'Racing Bulls', 'RB', '#5b86f2', '#f4f4f4', 84, 'trail', 'inwash', 'spoon', [D.LAW, D.HAD]),
      T('ast', 'Aston Martin', 'AMR', '#0a6b5c', '#c6d83a', 84, 'trail', 'inwash', 'barn', [D.ALO, D.STR]),
      T('haa', 'Haas', 'HAA', '#f2f2f2', '#c8202a', 82, 'trail', 'loaded', 'conv', [D.OCO, D.BEA]),
      T('alp', 'Alpine', 'ALP', '#1590d6', '#f58ab8', 80, 'drop', 'inwash', 'conv', [D.GAS, D.COL]),
      T('sau', 'Kick Sauber', 'SAU', '#4be04b', '#0c0f0c', 79, 'trail', 'loaded', 'conv', [D.HUL, D.BOR])
    ],
    2026: [
      T('mer', 'Mercedes', 'MER', '#c9ced6', '#00c7b2', 99, 'trail', 'outwash', 'conv', [D.RUS, D.ANT]),
      T('fer', 'Ferrari', 'FER', '#d8121c', '#f4f4f4', 97, 'center', 'loaded', 'spoon', [D.LEC, D.HAM]),
      T('mcl', 'McLaren', 'MCL', '#ff8000', '#101216', 96, 'trail', 'outwash', 'conv', [D.NOR, D.PIA]),
      T('rbr', 'Red Bull Racing', 'RBR', '#17285f', '#e10a1c', 94, 'trail', 'outwash', 'conv', [D.VER, D.HAD]),
      T('wil', 'Williams', 'WIL', '#0a4fe0', '#f4f4f4', 86, 'trail', 'loaded', 'conv', [D.ALB, D.SAI]),
      T('alp', 'Alpine', 'ALP', '#1590d6', '#f58ab8', 85, 'drop', 'inwash', 'conv', [D.GAS, D.COL]),
      T('aud', 'Audi', 'AUD', '#b9bec6', '#d4202c', 83, 'center', 'inwash', 'conv', [D.HUL, D.BOR]),
      T('ast', 'Aston Martin', 'AMR', '#0a6b5c', '#c6d83a', 83, 'trail', 'inwash', 'barn', [D.ALO, D.STR]),
      T('haa', 'Haas', 'HAA', '#f2f2f2', '#c8202a', 82, 'trail', 'loaded', 'conv', [D.OCO, D.BEA]),
      T('rb', 'Racing Bulls', 'RB', '#5b86f2', '#f4f4f4', 80, 'trail', 'inwash', 'spoon', [D.LAW, D.LIN]),
      T('cad', 'Cadillac', 'CAD', '#14181f', '#c4c9d0', 76, 'trail', 'loaded', 'conv', [D.PER, D.BOT])
    ]
  };
  AX.DRIVER_STYLE = ['Stripe', 'Split', 'Chevron', 'Solid'];

  // overall rating used for pace (0-100)
  AX.driverRating = (team, dr) => 0.5 * dr.pace + 0.5 * team.car;
  // lap-time multiplier for an AI driver on the reference line (before wet and noise): about 0.90 .. 0.985
  AX.driverPace = (team, dr) => Math.max(0.89, Math.min(0.99, 0.90 + 0.085 * (AX.driverRating(team, dr) - 72) / 27));
  // smoothness 0..1: calmer, cleaner driving for consistent and experienced drivers
  AX.driverSmooth = dr => Math.max(0.15, Math.min(1, 0.65 * dr.cons / 100 + 0.35 * Math.min(1, dr.exp / 14)));
  AX.findDriver = (season, code) => { for (const t of AX.SEASONS[season] || []) for (const x of t.drivers) if (x.c === code) return { team: t, dr: x }; return null; };
})(typeof window !== 'undefined' ? window : globalThis);
