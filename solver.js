// Exposure maths, same as ExposureMath.swift in the iPhone app.
const Gaffer = (() => {
  const T = [1.0, 1.1, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.5, 2.8, 3.2, 3.5, 4.0, 4.5, 5.0, 5.6, 6.3, 7.1, 8.0, 9.0, 10, 11, 13, 14, 16, 18, 20, 22];
  const ISO = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1280, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 16000, 20000, 25600];
  const ANGLE = [11.25, 22.5, 45, 72, 90, 120, 144, 172.8, 180, 216, 270, 360];
  const ND = [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0];
  const FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120];

  const nearest = (list, v) => {
    let best = 0, diff = Infinity;
    list.forEach((x, i) => { const d = Math.abs(x - v); if (d < diff) { diff = d; best = i; } });
    return best;
  };
  const step = (list, v, by) => list[Math.min(Math.max(nearest(list, v) + by, 0), list.length - 1)];

  // Stops over (+) or under (-) for a scene of ev100.
  const offset = (s, ev100) =>
    ev100 - s.nd / 0.3 + Math.log2(s.iso / 100) - Math.log2(s.t * s.t / (s.angle / 360 / s.fps));

  // Too bright: ND, then stop down, then lower ISO, then narrower shutter. Too dark: the reverse.
  function solve(ev100, start, locks, fastestT = 1.4, slowestT = 22) {
    let tl = T.filter(t => t >= fastestT - 0.001 && t <= slowestT + 0.001);
    if (!tl.length) tl = [start.t];
    let idx = { t: nearest(tl, start.t), iso: nearest(ISO, start.iso), angle: nearest(ANGLE, start.angle), nd: nearest(ND, start.nd) };
    const make = x => ({
      iso: locks.iso ? start.iso : ISO[x.iso],
      t: locks.t ? start.t : tl[x.t],
      angle: locks.angle ? start.angle : ANGLE[x.angle],
      fps: start.fps,
      nd: locks.nd ? start.nd : ND[x.nd]
    });
    const knobs = ['nd', 't', 'iso', 'angle'];
    const lens = { nd: ND.length, t: tl.length, iso: ISO.length, angle: ANGLE.length };
    for (let n = 0; n < 200; n++) {
      const off = offset(make(idx), ev100);
      if (Math.abs(off) < 1 / 6) break;
      const dir = off > 0 ? 1 : -1;
      let moved = false;
      for (const k of knobs) {
        if (locks[k]) continue;
        const nx = { ...idx };
        nx[k] += (k === 'iso' || k === 'angle') ? -dir : dir;
        if (nx[k] < 0 || nx[k] >= lens[k]) continue;
        const after = offset(make(nx), ev100);
        if (k === 'nd' && after * dir < -1 / 6 && !(locks.t && locks.iso && locks.angle)) continue;
        if (Math.abs(after) < Math.abs(off) - 0.01) { idx = nx; moved = true; break; }
      }
      if (!moved) break;
    }
    const s = make(idx);
    return { settings: s, residual: offset(s, ev100) };
  }

  return { T, ISO, ANGLE, ND, FPS, nearest, step, offset, solve };
})();
if (typeof module !== 'undefined') module.exports = Gaffer;
