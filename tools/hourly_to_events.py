#!/usr/bin/env python3
"""Derive estimated high/low events from hourly heights (zigzag, swing>=T m,
parabolic time refinement). Library + CLI:
  hourly_to_events.py in_hourly.json out_events.json [T]"""
import json, sys, datetime
def derive(hourly, T=0.25):
    ks = sorted(hourly); s = []; t0 = datetime.date.fromisoformat(ks[0])
    for k in ks: s += hourly[k]
    n = len(s); ext = []  # (idx_float, h, kind)
    # zigzag over samples, plateau = centre
    lo_i = hi_i = 0; direction = 0; cand = 0
    pivots = []; last = 0; mx = mn = s[0]; mxi = mni = 0
    d = 0
    for i in range(1, n):
        if d >= 0 and s[i] >= mx: mx, mxi = s[i], i
        if d <= 0 and s[i] <= mn: mn, mni = s[i], i
        if d == 0:
            if mx - s[i] >= T: pivots.append(('H', mxi)); d = -1; mn, mni = s[i], i
            elif s[i] - mn >= T: pivots.append(('L', mni)); d = 1; mx, mxi = s[i], i
        elif d == 1:
            if mx - s[i] >= T: pivots.append(('H', mxi)); d = -1; mn, mni = s[i], i
        else:
            if s[i] - mn >= T: pivots.append(('L', mni)); d = 1; mx, mxi = s[i], i
    out = []
    for kind, i in pivots:
        if i == 0 or i == n-1: continue
        v = s[i]; a = i; b = i
        while a > 0 and s[a-1] == v: a -= 1
        while b < n-1 and s[b+1] == v: b += 1
        if a == 0 or b == n-1: continue
        c = (a + b) / 2
        if a == b:   # parabola through 3 pts
            y0, y1, y2 = s[i-1], s[i], s[i+1]; den = y0 - 2*y1 + y2
            off = 0.5*(y0 - y2)/den if den else 0; c = i + max(-.5, min(.5, off))
            hh = y1 - 0.25*(y0 - y2)*off if den else y1
        else:
            hh = v
        out.append((c, round(hh, 2), kind))
    ev = {}
    for c, h, kind in out:
        m = round(c*60); dt = datetime.datetime(t0.year, t0.month, t0.day) + datetime.timedelta(minutes=m)
        ev.setdefault(dt.date().isoformat(), []).append([dt.strftime("%H:%M"), h, kind])
    return ev
if __name__ == "__main__":
    T = float(sys.argv[3]) if len(sys.argv) > 3 else 0.25
    H = json.load(open(sys.argv[1])); ev = derive(H["hourly"], T)
    json.dump({"year": H["year"], "events": {k: [[a, b] for a, b, _ in v] for k, v in ev.items()}, "estimated": True, "T": T}, open(sys.argv[2], "w"), separators=(",", ":"))
    print("days", len(ev), "events", sum(len(v) for v in ev.values()))
