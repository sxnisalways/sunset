/* Moon position: Schlyter low-precision elements + main perturbations (error ~ a few arcmin).
   Phase from elongation; rise/set from altitude crossing (h0 = 0.7275*parallax - 0.5667 deg). */
const Moon2 = (() => {
  const rad = Math.PI / 180, DAY = 86400000;
  const rev = x => { x %= 360; return x < 0 ? x + 360 : x; };
  const sin = d => Math.sin(d * rad), cos = d => Math.cos(d * rad);
  const jd = ms => ms / DAY + 2440587.5;
  function ecl(ms) {
    const d = jd(ms) - 2451543.5;
    const N = 125.1228 - 0.0529538083 * d, i = 5.1454, w = 318.0634 + 0.1643573223 * d, a = 60.2666, e = 0.0549;
    const M = rev(115.3654 + 13.0649929509 * d);
    let E = M + e / rad * sin(M) * (1 + e * cos(M));
    for (let k = 0; k < 5; k++) E = E - (E - e / rad * sin(E) - M) / (1 - e * cos(E));
    const xv = a * (cos(E) - e), yv = a * Math.sqrt(1 - e * e) * sin(E);
    const v = Math.atan2(yv, xv) / rad, r = Math.hypot(xv, yv);
    const xh = r * (cos(N) * cos(v + w) - sin(N) * sin(v + w) * cos(i));
    const yh = r * (sin(N) * cos(v + w) + cos(N) * sin(v + w) * cos(i));
    const zh = r * sin(v + w) * sin(i);
    let lon = Math.atan2(yh, xh) / rad, lat = Math.atan2(zh, Math.hypot(xh, yh)) / rad;
    // sun
    const ws = 282.9404 + 4.70935e-5 * d, Ms = rev(356.047 + 0.9856002585 * d);
    const Ls = rev(ws + Ms), lonSun = rev(Ls + 1.915 * sin(Ms) + 0.02 * sin(2 * Ms));
    const Lm = rev(N + w + M), D = rev(Lm - Ls), F = rev(Lm - N);
    lon += -1.274 * sin(M - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms) - 0.059 * sin(2 * M - 2 * D) - 0.057 * sin(M - 2 * D + Ms)
         + 0.053 * sin(M + 2 * D) + 0.046 * sin(2 * D - Ms) + 0.041 * sin(M - Ms) - 0.035 * sin(D) - 0.031 * sin(M + Ms)
         - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(M - 4 * D);
    lat += -0.173 * sin(F - 2 * D) - 0.055 * sin(M - F - 2 * D) - 0.046 * sin(M + F - 2 * D) + 0.033 * sin(F + 2 * D) + 0.017 * sin(2 * M + F);
    const dist = r - 0.58 * cos(M - 2 * D) - 0.46 * cos(2 * D);
    return { lon: rev(lon), lat, dist, lonSun, d };
  }
  const elong = ms => { const p = ecl(ms); return rev(p.lon - p.lonSun); };
  function radec(ms) {
    const p = ecl(ms), eps = 23.4393 - 3.563e-7 * p.d;
    const x = cos(p.lon) * cos(p.lat), y = sin(p.lon) * cos(p.lat) * cos(eps) - sin(p.lat) * sin(eps), z = sin(p.lon) * cos(p.lat) * sin(eps) + sin(p.lat) * cos(eps);
    return { ra: rev(Math.atan2(y, x) / rad), dec: Math.asin(z) / rad, dist: p.dist };
  }
  function altitude(ms, lat, lon) {
    const q = radec(ms), gmst = rev(280.46061837 + 360.98564736629 * (jd(ms) - 2451545.0)), ha = (gmst + lon - q.ra) * rad;
    return Math.asin(sin(lat) * sin(q.dec) + cos(lat) * cos(q.dec) * Math.cos(ha)) / rad;
  }
  function phase(ms) {
    const e = elong(ms), frac = (1 - cos(e)) / 2;            // illuminated fraction (approx.)
    return { elong: e, frac, waxing: e < 180 };
  }
  /* local-day (UTC+offset) rise/set: scan 10-min steps, refine by bisection */
  function riseSet(y, m, d, lat, lon, offsetH) {
    const t0 = Date.UTC(y, m - 1, d) - offsetH * 3600000, STEP = 600000, rises = [], sets = [];
    const parallax = Math.asin(6378.14 / (dist => dist * 6378.14)(radec(t0 + 12 * 3600000).dist)) / rad;
    const h0 = 0.7275 * parallax - 0.5667;
    let prev = altitude(t0, lat, lon) - h0;
    for (let t = t0 + STEP; t <= t0 + DAY; t += STEP) {
      const cur = altitude(t, lat, lon) - h0;
      if ((prev < 0) !== (cur < 0)) {
        let a = t - STEP, b = t; const up = cur > 0;
        for (let k = 0; k < 30; k++) { const m2 = (a + b) / 2; ((altitude(m2, lat, lon) - h0 > 0) === up) ? (b = m2) : (a = m2); }
        (up ? rises : sets).push((a + b) / 2);
      }
      prev = cur;
    }
    return { rises, sets };
  }
  /* next principal phase after ms: 0=new 90=first quarter 180=full 270=last quarter */
  function nextPhase(ms) {
    const STEP = 3600000; let prev = elong(ms), t = ms;
    for (let i = 0; i < 24 * 31; i++) {
      t += STEP; const cur = elong(t);
      for (const target of [0, 90, 180, 270]) {
        const a0 = rev(prev - target + 180), a1 = rev(cur - target + 180);   // crossing target <=> value passes 180
        if (a0 < 180 && a1 >= 180 && a1 - a0 < 90) {
          let lo = t - STEP, hi = t;
          for (let k = 0; k < 30; k++) { const m2 = (lo + hi) / 2; (rev(elong(m2) - target + 180) >= 180) ? (hi = m2) : (lo = m2); }
          return { t: (lo + hi) / 2, deg: target };
        }
      }
      prev = cur;
    }
    return null;
  }
  return { elong, phase, riseSet, nextPhase, altitude };
})();
if (typeof module !== 'undefined') module.exports = Moon2;
