// Colour science for Pocket Gaffer web: Kelvin and tint (Duv) from linear sRGB.
const Colour = (() => {
  // Planckian locus in CIE 1931 xy (Kim et al. cubic spline, 1667–25000 K)
  function planckXY(T) {
    T = Math.min(Math.max(T, 1667), 25000);
    const t = 1e3 / T, t2 = t * t, t3 = t2 * t;
    const x = T <= 4000
      ? -0.2661239 * t3 - 0.2343589 * t2 + 0.8776956 * t + 0.179910
      : -3.0258469 * t3 + 2.1070379 * t2 + 0.2226347 * t + 0.240390;
    const x2 = x * x, x3 = x2 * x;
    const y = T <= 2222 ? -1.1063814 * x3 - 1.34811020 * x2 + 2.18555832 * x - 0.20219683
      : T <= 4000 ? -0.9549476 * x3 - 1.37418593 * x2 + 2.09137015 * x - 0.16748867
      : 3.0817580 * x3 - 5.87338670 * x2 + 3.75112997 * x - 0.37001483;
    return [x, y];
  }
  const xyToUV = ([x, y]) => { const d = -2 * x + 12 * y + 3; return [4 * x / d, 6 * y / d]; };
  const uvToXY = ([u, v]) => { const d = 2 * u - 8 * v + 4; return [3 * u / d, 2 * v / d]; };

  // linear sRGB (D65) <-> XYZ
  const toXYZ = ([r, g, b]) => [
    0.4124 * r + 0.3576 * g + 0.1805 * b,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    0.0193 * r + 0.1192 * g + 0.9505 * b];
  const fromXYZ = ([X, Y, Z]) => [
    3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    0.0557 * X - 0.2040 * Y + 1.0570 * Z];
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

  // CCT and Duv from uv (search along the locus in mired steps, then refine)
  function cctDuv(uv) {
    const dist = T => { const p = xyToUV(planckXY(T)); return Math.hypot(uv[0] - p[0], uv[1] - p[1]); };
    let best = 1e6 / 600, bd = Infinity;
    for (let m = 40; m <= 600; m += 2) { const d = dist(1e6 / m); if (d < bd) { bd = d; best = m; } }
    let lo = Math.max(best - 2, 40), hi = Math.min(best + 2, 600);
    for (let i = 0; i < 40; i++) {
      const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3;
      if (dist(1e6 / a) < dist(1e6 / b)) hi = b; else lo = a;
    }
    const T = 1e6 / ((lo + hi) / 2);
    const p = xyToUV(planckXY(T));
    // Duv: positive above the locus (greener), negative below (magenta)
    const p2 = xyToUV(planckXY(T * 1.01));
    const tx = p2[0] - p[0], ty = p2[1] - p[1];
    const cross = tx * (uv[1] - p[1]) - ty * (uv[0] - p[0]);
    const duv = Math.sign(cross) * Math.hypot(uv[0] - p[0], uv[1] - p[1]);
    // The locus runs right-to-left as T rises, so flip the sign so "above" is positive
    return { kelvin: T, duv: -duv };
  }

  // Linear sRGB of a light at T K on the locus (and Duv offset), green = 1
  function sourceRGB(T, duv = 0) {
    let uv = xyToUV(planckXY(T));
    if (duv) {
      const p2 = xyToUV(planckXY(T * 1.01));
      let nx = -(p2[1] - uv[1]), ny = p2[0] - uv[0];
      const n = Math.hypot(nx, ny); nx /= n; ny /= n;
      // choose the normal that points to higher v (towards green)
      if (ny < 0) { nx = -nx; ny = -ny; }
      uv = [uv[0] + nx * duv, uv[1] + ny * duv];
    }
    const [x, y] = uvToXY(uv);
    const rgb = fromXYZ([x / y, 1, (1 - x - y) / y]);
    return rgb.map(c => c / rgb[1]);
  }

  // Reading from a measured linear RGB patch, after calibration gains
  function read(rgbLin, gains) {
    const c = rgbLin.map((v, i) => v * gains[i]);
    const XYZ = toXYZ(c);
    const s = XYZ[0] + XYZ[1] + XYZ[2];
    if (!(s > 0)) return null;
    return cctDuv(xyToUV([XYZ[0] / s, XYZ[1] / s]));
  }
  // Gains that make a reference patch read as reference K (Duv 0)
  function calibrate(rgbLin, refK) {
    const want = sourceRGB(refK);
    const g = rgbLin.map((v, i) => want[i] / Math.max(v, 1e-6));
    return g.map(x => x / g[1]);
  }

  // Gels: mired shift to go from a source to a target
  const GELS = [
    ['Full CTO', 159], ['3/4 CTO', 124], ['1/2 CTO', 81], ['1/4 CTO', 42], ['1/8 CTO', 20],
    ['1/8 CTB', -12], ['1/4 CTB', -30], ['1/2 CTB', -68], ['3/4 CTB', -100], ['Full CTB', -131]];
  const PLUSGREEN = [['1/8 Plus Green', 1.5], ['1/4 Plus Green', 3], ['1/2 Plus Green', 5], ['Full Plus Green', 10]];
  const MINUSGREEN = [['1/8 Minus Green', -1.5], ['1/4 Minus Green', -3], ['1/2 Minus Green', -5], ['Full Minus Green', -10]];
  function gelFor(sourceK, targetK) {
    const shift = 1e6 / targetK - 1e6 / sourceK;
    if (Math.abs(shift) < 8) return null;
    let best = GELS[0];
    for (const gl of GELS) if (Math.abs(gl[1] - shift) < Math.abs(best[1] - shift)) best = gl;
    return { name: best[0], shift, gelShift: best[1] };
  }
  // tint in Duv×1000 units (+ = green). To cancel green, add minus green, and back.
  function tintGel(tint) {
    if (Math.abs(tint) < 1) return null;
    const list = tint > 0 ? MINUSGREEN : PLUSGREEN;
    let best = list[0];
    for (const gl of list) if (Math.abs(gl[1] + tint) < Math.abs(best[1] + tint)) best = gl;
    return best[0];
  }

  return { planckXY, xyToUV, toXYZ, fromXYZ, lin, cctDuv, sourceRGB, read, calibrate, gelFor, tintGel };
})();
if (typeof module !== 'undefined') module.exports = Colour;
