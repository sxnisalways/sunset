#!/usr/bin/env python3
"""Parse Navy hourly tide table (Ko Si Chang P.61) from pdftotext -layout output.
usage: parse_tide_hourly.py sc.txt out.json YEAR
Output: {"year":Y,"hourly":{"YYYY-MM-DD":[24 floats]}}"""
import re, sys, json, datetime, calendar
src, out, year = sys.argv[1], sys.argv[2], int(sys.argv[3])
MON = ["January","February","March","April","May","June","July","August","September","October","November","December"]
lines = open(src, encoding="utf-8").read().split("\n")
# find Ko Si Chang P.61 pages: header 'Ko Si Chang' then month line
res = {}; cur = None; ok_site = False
for i, ln in enumerate(lines):
    if "Ko Si Chang (Chon Buri)" in ln and i > 340:
        ok_site = True; cur = None; continue
    m = re.search(r"(%s) %d\s*$" % ("|".join(MON), year), ln)
    if m and ok_site:
        cur = MON.index(m.group(1)) + 1; ok_site = False; continue
    if cur:
        r = re.match(r"^\s*(\d{1,2})\s+((?:\d+\.\d\s*){24})\s*$", ln)
        if r:
            d = int(r.group(1)); v = [float(x) for x in r.group(2).split()]
            res[datetime.date(year, cur, d).isoformat()] = v
        elif "HEIGHTS OF WATER PREDICTED" in ln:
            cur = None
# validate
errs = []
dates = [datetime.date(year,1,1)+datetime.timedelta(n) for n in range(365 + calendar.isleap(year))]
for d in dates:
    k = d.isoformat()
    if k not in res: errs.append("missing "+k); continue
    v = res[k]
    if len(v) != 24 or min(v) < -0.5 or max(v) > 5: errs.append("range "+k)
extra = set(res) - {d.isoformat() for d in dates}
if extra: errs.append("extra %s" % sorted(extra))
print("days parsed:", len(res), "errors:", errs[:10])
allv = [x for v in res.values() for x in v]
print("min %.1f max %.1f" % (min(allv), max(allv)))
if errs: sys.exit(1)
json.dump({"year": year, "hourly": res}, open(out, "w"), separators=(",", ":"))
