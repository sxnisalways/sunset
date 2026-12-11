/* Sun position, NOAA/Meeus low-precision algorithm. Accuracy ~±1 min for rise/set at tropical latitudes.
   All times returned as UTC ms. */
const SunCalc2 = (() => {
  const rad = Math.PI / 180, DAY = 86400000, J1970 = 2440588, J2000 = 2451545;
  const toJD = ms => ms / DAY - 0.5 + J1970;
  const fromJD = j => (j + 0.5 - J1970) * DAY;
  // sun's declination & equation of time at Julian date jd
  function pos(jd) {
    const T = (jd - J2000) / 36525;
    const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = Math.sin(M * rad) * (1.914602 - T * (0.004817 + 0.000014 * T))
            + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * rad) * 0.000289;
    const trueLon = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const lambda = trueLon - 0.00569 - 0.00478 * Math.sin(omega * rad);
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(omega * rad);
    const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lambda * rad)) / rad;
    const y = Math.tan(eps * rad / 2) ** 2;
    const eqt = 4 / rad * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad)
      + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad)
      - 0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad)); // minutes
    return { decl, eqt };
  }
  function altitude(ms, lat, lon) {
    const { decl, eqt } = pos(toJD(ms));
    const utcMin = (ms % DAY) / 60000;
    const tst = (utcMin + eqt + 4 * lon) % 1440;
    const ha = (tst / 4 - 180) * rad;
    const la = lat * rad, d = decl * rad;
    return Math.asin(Math.sin(la) * Math.sin(d) + Math.cos(la) * Math.cos(d) * Math.cos(ha)) / rad;
  }
  /* time (UTC ms) when sun crosses `alt` degrees; rising=true for morning; search within window by bisection */
  function crossing(startMs, endMs, alt, rising, lat, lon) {
    let a = startMs, b = endMs;
    const f = t => altitude(t, lat, lon) - alt;
    if (rising ? !(f(a) < 0 && f(b) > 0) : !(f(a) > 0 && f(b) < 0)) return null;
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2;
      ((f(m) > 0) === rising) ? (b = m) : (a = m);
    }
    return (a + b) / 2;
  }
  /* y,m,d = local civil date at UTC+offsetH. Returns times as UTC ms (or null). */
  function times(y, m, d, lat, lon, offsetH) {
    const midnight = Date.UTC(y, m - 1, d) - offsetH * 3600000;   // local 00:00
    const noonWin = [midnight + 6 * 3600000, midnight + 18 * 3600000];
    // solar noon: maximize altitude (ternary search)
    let a = midnight + 8 * 3600000, b = midnight + 16 * 3600000;
    for (let i = 0; i < 60; i++) {
      const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3;
      altitude(m1, lat, lon) < altitude(m2, lat, lon) ? (a = m1) : (b = m2);
    }
    const noon = (a + b) / 2;
    const h0 = -0.833;           // standard refraction + solar semidiameter
    const GOLD = 6;              // golden-hour upper edge (deg) — a convention, see UI note
    const out = { solarNoon: noon, noonAlt: altitude(noon, lat, lon) };
    out.sunrise = crossing(midnight, noon, h0, true, lat, lon);
    out.sunset = crossing(noon, midnight + DAY, h0, false, lat, lon);
    out.goldenMorningEnd = crossing(midnight, noon, GOLD, true, lat, lon);
    out.goldenEveningStart = crossing(noon, midnight + DAY, GOLD, false, lat, lon);
    out.dawn18 = crossing(midnight, noon, -18, true, lat, lon);
    out.dusk18 = crossing(noon, midnight + DAY, -18, false, lat, lon);
    out.dawn6 = crossing(midnight, noon, -6, true, lat, lon);
    out.dusk6 = crossing(noon, midnight + DAY, -6, false, lat, lon);
    out.dayLenMin = out.sunrise && out.sunset ? (out.sunset - out.sunrise) / 60000 : null;
    return out;
  }
  return { times, altitude };
})();
if (typeof module !== 'undefined') module.exports = SunCalc2;
