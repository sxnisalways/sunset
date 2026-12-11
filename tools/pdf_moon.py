#!/usr/bin/env python3
"""Extract moon-phase icon dates from the Navy tide PDF (icons placed beside day numbers). Prints JSON {date: imageName}."""
import sys,re,json,calendar,pdfplumber
pdf,year=sys.argv[1],int(sys.argv[2]); DAY=re.compile(r'^\d{1,2}$'); res={}
with pdfplumber.open(pdf) as P:
    for page in P.pages:
        W=page.extract_words(); T=sorted([w for w in W if w['text']=='TIME'],key=lambda w:w['x0'])
        names=[m.upper() for m in calendar.month_name if m]
        ML=sorted([w for w in W if w['text'].upper() in names],key=lambda w:w['x0']); mons=[names.index(w['text'].upper())+1 for w in ML]
        xs=[t['x0'] for t in T]; bounds=[(xs[i]+xs[i+1])/2 for i in range(5)]
        grp=lambda x:sum(x>b for b in bounds)
        days=[(grp(w['x0']),w['top'],int(w['text'])) for w in W if DAY.match(w['text']) and w['top']>T[0]['bottom'] and w['x0']<xs[grp(w['x0'])]-8 and 1<=int(w['text'])<=31]
        for im in page.images:
            g=grp(im['x0']); c=[d for d in days if d[0]==g and d[1]<=im['top']+2]
            d=max(c,key=lambda d:d[1]); res[f"{year}-{mons[g//2]:02d}-{d[2]:02d}"]=im['name']
print(json.dumps(dict(sorted(res.items())),ensure_ascii=False))
